import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { searchLinkedInProfile, extractJobTitle } from '@/lib/unipile'
import { refreshConnectionStatus } from '@/lib/linkedin/connection'
import { logError } from '@/lib/logger'

/**
 * POST — Find LinkedIn profile for a single contact.
 * Used when contacts were imported without auto-LinkedIn (e.g. "all employees" mode).
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId, workspaceId } = await requireUser()
    const { id } = await params

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const contact = await prisma.contact.findUnique({
      where: { id },
      select: {
        id: true,
        lead_id: true,
        full_name: true,
        company_name: true,
        linkedin_url: true,
        job_title: true,
      },
    })

    if (!contact) {
      return NextResponse.json({ success: false, error: 'Contact introuvable' }, { status: 404 })
    }

    if (contact.linkedin_url) {
      return NextResponse.json({
        success: true,
        skipped: 'already_has_linkedin',
        linkedin_url: contact.linkedin_url,
      })
    }

    const name = contact.full_name || ''
    const company = contact.company_name || ''

    if (!name) {
      return NextResponse.json(
        { success: false, error: 'Nom du contact manquant' },
        { status: 400 },
      )
    }

    console.log(`[find-linkedin] Searching LinkedIn for "${name}" @ "${company}"`)
    const result = await searchLinkedInProfile(name, company)

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const updateData: Record<string, any> = {
      linkedin_url: result.url,
      linkedin_search_status: result.url ? 'found' : 'not_found',
    }
    // Use role (official title) first, fallback to headline extraction
    if (result.role && (!contact.job_title || contact.job_title === company)) {
      updateData.job_title = result.role
    } else if (result.headline && company) {
      const extractedTitle = extractJobTitle(result.headline, company)
      if (extractedTitle && (!contact.job_title || contact.job_title === company)) {
        updateData.job_title = extractedTitle
      }
    }

    await prisma.contact.update({
      where: { id },
      data: updateData,
    })

    // Enrich lead with company info if missing
    if (contact.lead_id && (result.companyId || result.companyUrl)) {
      const lead = await prisma.lead.findUnique({
        where: { id: contact.lead_id },
        select: { linkedin_company_id: true, linkedin_company: true },
      })
      if (lead) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const leadUpdate: Record<string, any> = {}
        if (result.companyId && !lead.linkedin_company_id)
          leadUpdate.linkedin_company_id = result.companyId
        if (result.companyUrl && !lead.linkedin_company)
          leadUpdate.linkedin_company = result.companyUrl
        if (Object.keys(leadUpdate).length > 0) {
          await prisma.lead.update({ where: { id: contact.lead_id }, data: leadUpdate })
          console.log(`[find-linkedin] Lead enriched:`, leadUpdate)
        }
      }
    }

    // Warm the connection-status cache so the UI can show the right action
    // button (invite vs message) without an extra user click. Fire-and-forget
    // — never blocks the find response and is a no-op without a LinkedIn URL.
    if (result.url) {
      refreshConnectionStatus(id, userId).catch((err) =>
        logError('find-linkedin.refresh-connection', err),
      )
    }

    return NextResponse.json({
      success: true,
      linkedin_url: result.url,
      job_title: updateData.job_title || contact.job_title,
      found: !!result.url,
    })
  } catch (error) {
    logError('find-linkedin', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
