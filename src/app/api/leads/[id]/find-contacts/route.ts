import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { searchLinkedInPeople, extractJobTitle, getLinkedInCompanyProfile } from '@/lib/unipile'
import type { UnipilePersonResult } from '@/lib/unipile'
import { logError } from '@/lib/logger'
import { getFirmographics } from '@/lib/global-companies/read-helpers'

export const maxDuration = 60

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const body = (await req.json().catch(() => ({}))) as {
      refresh?: boolean
      source?: 'linkedin'
      mode?: 'decision_makers' | 'all_employees' | 'specific_title'
      specificTitle?: string
      cursor?: string
    }

    const lead = await prisma.lead.findUnique({
      where: { id },
      include: { contacts: { orderBy: { enriched_at: 'desc' } }, global_company: true },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    const firm = getFirmographics(lead)

    // Return cached contacts unless a fresh search was explicitly requested
    if (lead.contacts.length > 0 && !body.refresh && !body.mode && !body.source && !body.cursor) {
      return NextResponse.json({
        success: true,
        contacts: lead.contacts,
        found: lead.contacts.length,
        fromCache: true,
      })
    }

    const companyName = firm.company_name ?? ''
    const country = firm.country ?? ''

    // Build dedup sets
    const existingContacts = await prisma.contact.findMany({
      where: { lead_id: id },
      select: {
        id: true,
        full_name: true,
        first_name: true,
        last_name: true,
        email: true,
        linkedin_url: true,
      },
    })
    const existingNames = new Set(
      existingContacts
        .map((c) =>
          (c.full_name || `${c.first_name || ''} ${c.last_name || ''}`.trim()).toLowerCase(),
        )
        .filter(Boolean),
    )

    // ── LinkedIn Search (Unipile, 3 modes + double passe si pas de company_id) ──
    if (body.source === 'linkedin') {
      const searchMode = body.mode || 'decision_makers'
      let linkedinCompanyId = lead.linkedin_company_id ?? undefined
      let resultCursor: string | null = null

      // Resolve linkedin_company URL → company_id if missing
      // This makes people search much more accurate (filter by company instead of keywords)
      if (!linkedinCompanyId && (firm.linkedin_company || lead.linkedin_company)) {
        const linkedinUrl = firm.linkedin_company || lead.linkedin_company
        if (linkedinUrl) {
          console.log(`[find-contacts] Resolving company_id from URL: ${linkedinUrl}`)
          const profile = await getLinkedInCompanyProfile(linkedinUrl)
          if (profile?.id) {
            linkedinCompanyId = profile.id
            // Save it on lead for next time
            await prisma.lead.update({
              where: { id },
              data: { linkedin_company_id: profile.id },
            })
            // Sync to GlobalCompany
            if (lead.global_company_id) {
              await prisma.globalCompany.update({
                where: { id: lead.global_company_id },
                data: { linkedinCompanyId: profile.id },
              })
            }
            console.log(`[find-contacts] Resolved company_id: ${linkedinCompanyId}`)
          }
        }
      }

      // Helper to save people as contacts
      async function savePeople(people: UnipilePersonResult[]) {
        const newPeople = people.filter((p) => !existingNames.has(p.name.toLowerCase().trim()))
        for (const p of newPeople) {
          // Use role (from LinkedIn) as job_title, fallback to headline extraction
          const jobTitle = p.role || extractJobTitle(p.headline, companyName) || null

          await prisma.contact.create({
            data: {
              lead_id: id,
              workspace_id: lead!.workspace_id,
              first_name: p.firstName,
              last_name: p.lastName,
              full_name: p.name,
              job_title: jobTitle,
              linkedin_url: p.linkedinUrl,
              email: lead!.email || null,
              phone: lead!.phone || null,
              country: p.location ?? country ?? null,
              company_name: companyName,
              linkedin_search_status: p.linkedinUrl ? 'found' : 'not_found',
            },
          })
          existingNames.add(p.name.toLowerCase().trim())
        }

        // Enrich lead with company info from first result (if missing)
        const firstWithCompany = people.find((p) => p.companyId || p.companyUrl)
        if (firstWithCompany) {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const leadUpdate: Record<string, any> = {}
          if (firstWithCompany.companyId && !lead!.linkedin_company_id) {
            leadUpdate.linkedin_company_id = firstWithCompany.companyId
            linkedinCompanyId = firstWithCompany.companyId
          }
          if (firstWithCompany.companyUrl && !lead!.linkedin_company) {
            leadUpdate.linkedin_company = firstWithCompany.companyUrl
          }
          if (Object.keys(leadUpdate).length > 0) {
            await prisma.lead.update({ where: { id }, data: leadUpdate })
            console.log(`[find-contacts] Lead enriched with company info:`, leadUpdate)
          }
        }

        return newPeople.length
      }

      console.log(
        `[find-contacts] LinkedIn search: mode=${searchMode}${linkedinCompanyId ? `, company_id=${linkedinCompanyId}` : ''}`,
      )

      // First pass
      let result = await searchLinkedInPeople(companyName, {
        mode: searchMode,
        specificTitle: body.specificTitle,
        maxResults: searchMode === 'all_employees' ? 20 : 5,
        linkedinCompanyId,
        cursor: body.cursor,
      })

      let totalNew = await savePeople(result.people)
      resultCursor = result.cursor

      // Double passe: if we didn't have company_id before but got it from first pass, re-search with it
      if (!body.cursor && !lead.linkedin_company_id && linkedinCompanyId) {
        console.log(
          `[find-contacts] Double passe: re-searching with company_id=${linkedinCompanyId}`,
        )
        result = await searchLinkedInPeople(companyName, {
          mode: searchMode,
          specificTitle: body.specificTitle,
          maxResults: searchMode === 'all_employees' ? 20 : 5,
          linkedinCompanyId,
        })
        totalNew += await savePeople(result.people)
        resultCursor = result.cursor
      }

      const allContacts = await prisma.contact.findMany({
        where: { lead_id: id },
        orderBy: { enriched_at: 'desc' },
      })

      // Fetch updated lead data to send back to UI
      const updatedLead = await prisma.lead.findUnique({
        where: { id },
        select: { linkedin_company: true, linkedin_company_id: true, domain: true, phone: true },
      })

      return NextResponse.json({
        success: true,
        contacts: allContacts,
        found: allContacts.length,
        newFromLinkedIn: totalNew,
        source: 'linkedin',
        cursor: resultCursor,
        leadUpdates: updatedLead,
      })
    }

    // No specific search requested — return existing contacts
    const allContacts = await prisma.contact.findMany({
      where: { lead_id: id },
      orderBy: { enriched_at: 'desc' },
    })

    return NextResponse.json({
      success: true,
      contacts: allContacts,
      found: allContacts.length,
    })
  } catch (error) {
    logError('find-contacts', error)
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params
    const contacts = await prisma.contact.findMany({
      where: { lead_id: id },
      orderBy: { enriched_at: 'desc' },
    })
    return NextResponse.json({ success: true, contacts, found: contacts.length })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
