import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { logError } from '@/lib/logger'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'
import { cleanLinkedInName } from '@/lib/clean-linkedin-name'

export const maxDuration = 30

/**
 * Import a single person from LinkedIn search.
 * 1. Search LinkedIn by name to find the person with company data
 * 2. Match by publicIdentifier to ensure it's the right person
 * 3. Create/find the company (lead)
 * 4. Create the contact
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const {
      linkedinIdentifier,
      name,
      headline,
      location,
      companyId: inputCompanyId,
      companyLinkedinUrl: inputCompanyUrl,
    } = await req.json()

    if (!linkedinIdentifier || !name) {
      return NextResponse.json({ error: 'Identifiant LinkedIn ou nom manquant' }, { status: 400 })
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const { getLinkedInAccountIdExported } = await import('@/lib/unipile')
    const accountId = await getLinkedInAccountIdExported(userId)
    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY

    if (!accountId || !dsn || !apiKey) {
      return NextResponse.json({ error: 'LinkedIn non connecté' }, { status: 400 })
    }

    // Step 1: Fetch full profile via Unipile with linkedin_sections=* for work_experience
    const profileUrl = `https://${dsn}/api/v1/users/${encodeURIComponent(linkedinIdentifier)}?account_id=${accountId}&linkedin_sections=experience&notify=false`
    const profileRes = await fetch(profileUrl, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    })

    if (!profileRes.ok) {
      console.error(`[import-person] Profile fetch failed: ${profileRes.status}`)
      return NextResponse.json(
        { error: 'Impossible de récupérer le profil LinkedIn' },
        { status: 400 },
      )
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const profile: any = await profileRes.json()

    // DEBUG: return full Unipile profile response
    if (req.nextUrl.searchParams.get('debug') === '1') {
      return NextResponse.json({ debug: true, profile, linkedinIdentifier })
    }

    // Extract person data
    const firstName = cleanLinkedInName(profile.first_name || name.split(' ')[0] || '')
    const lastName = cleanLinkedInName(
      profile.last_name || name.split(' ').slice(1).join(' ') || '',
    )
    const fullName = [firstName, lastName].filter(Boolean).join(' ') || cleanLinkedInName(name)
    const linkedinUrl = profile.public_profile_url
      ? profile.public_profile_url.split('?')[0]
      : `https://www.linkedin.com/in/${linkedinIdentifier}`
    const personLocation = profile.location || location || null

    // Extract company from work_experience (first = current position)
    const pos = profile.work_experience?.[0]
    const companyName = pos?.company || null
    const companyId = pos?.company_id
      ? String(pos.company_id)
      : inputCompanyId
        ? String(inputCompanyId)
        : null
    const companyUrl =
      pos?.company_url ||
      inputCompanyUrl ||
      (companyId ? `https://www.linkedin.com/company/${companyId}` : null)
    const companyLocation = pos?.location || null
    const companyIndustry = Array.isArray(pos?.industry) ? pos.industry[0] : pos?.industry || null
    let jobTitle = pos?.position || null

    // Headline fallback if no work_experience
    if (!companyName && profile.headline) {
      const parsed = parseHeadlineCompany(profile.headline)
      if (!jobTitle && parsed.title) jobTitle = parsed.title
    }

    console.log(
      `[import-person] ${fullName} — company: "${companyName}", jobTitle: "${jobTitle}", companyId: ${companyId}`,
    )

    if (!fullName) {
      return NextResponse.json({ error: 'Nom introuvable' }, { status: 400 })
    }

    // Check duplicate contact by LinkedIn URL
    const cleanUrl = linkedinUrl.split('?')[0]
    const existingContact = await prisma.contact.findFirst({
      where: { workspace_id: workspaceId, linkedin_url: cleanUrl },
      select: { id: true, lead_id: true },
    })
    if (existingContact) {
      return NextResponse.json({
        success: true,
        contactId: existingContact.id,
        leadId: existingContact.lead_id,
        duplicate: true,
      })
    }

    // Step 3: Find or create company
    let leadId: string

    if (companyName) {
      let existingLead = null

      if (companyUrl) {
        existingLead = await prisma.lead.findFirst({
          where: { workspace_id: workspaceId, linkedin_company: companyUrl },
          select: { id: true },
        })
      }
      if (!existingLead && companyId) {
        existingLead = await prisma.lead.findFirst({
          where: { workspace_id: workspaceId, linkedin_company_id: String(companyId) },
          select: { id: true },
        })
      }
      if (!existingLead) {
        existingLead = await prisma.lead.findFirst({
          where: { workspace_id: workspaceId, company_name: companyName },
          select: { id: true },
        })
      }

      if (existingLead) {
        leadId = existingLead.id
      } else {
        const firmographics = {
          company_name: companyName,
          linkedin_company: companyUrl || null,
          linkedin_company_id: companyId || null,
          industry: companyIndustry,
          address: companyLocation,
        }
        const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
          firmographics,
          'UNIPILE_LINKEDIN',
        )
        const lead = await prisma.lead.create({
          data: {
            workspace_id: workspaceId,
            ...seededFields,
            ...firmographics,
            global_company_id,
            crm_status: 'new',
            source: LeadSource.PIPELINE,
            status: 'discovered',
          },
        })
        leadId = lead.id
      }
    } else {
      // No company found — create placeholder
      const lead = await prisma.lead.create({
        data: {
          workspace_id: workspaceId,
          company_name: `Contact: ${fullName}`,
          crm_status: 'new',
          source: LeadSource.PIPELINE,
          status: 'discovered',
        },
      })
      leadId = lead.id
    }

    // Step 4: Create contact
    const contact = await prisma.contact.create({
      data: {
        workspace_id: workspaceId,
        lead_id: leadId,
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
        job_title: jobTitle,
        linkedin_url: cleanUrl,
        company_name: companyName,
        country: personLocation || null,
        linkedin_search_status: 'found',
      },
    })

    return NextResponse.json({
      success: true,
      contactId: contact.id,
      leadId,
      duplicate: false,
      companyName,
    })
  } catch (error) {
    logError('import-person', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

/**
 * Try to extract company name and title from LinkedIn headline.
 * Only used as fallback when search doesn't return structured data.
 */
function parseHeadlineCompany(headline: string): { title: string | null; company: string | null } {
  const separators = [' at ', ' chez ', ' @ ', ' | ', ' - ', ' – ', ' · ']
  for (const sep of separators) {
    const idx = headline.indexOf(sep)
    if (idx > 0) {
      const title = headline.slice(0, idx).trim()
      const company = headline
        .slice(idx + sep.length)
        .trim()
        .split(',')[0]
        .trim()
      if (company.length > 1 && company.length < 80) {
        return { title: title || null, company }
      }
    }
  }
  return { title: null, company: null }
}
