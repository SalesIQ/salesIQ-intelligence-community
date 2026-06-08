import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { dropcontactEnrich, type DropcontactResult } from '@/lib/dropcontact'
import { logError } from '@/lib/logger'
import { createNotification } from '@/lib/notifications'
import { syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { logLeadActivity } from '@/lib/lead-activity'
import { checkCredits } from '@/lib/credits/guard'
import { ENRICH_CREDIT_COST } from '@/lib/credits/cost'

export const maxDuration = 60

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as { type?: 'email' | 'phone' }
    const type = body.type || 'email'

    const contact = await prisma.contact.findUnique({
      where: { id },
      include: {
        lead: {
          select: {
            id: true,
            domain: true,
            country: true,
            linkedin_company: true,
            global_company: {
              select: { siren: true, siret: true, linkedinUrl: true, country: true, domain: true },
            },
          },
        },
      },
    })
    if (!contact) {
      return NextResponse.json({ success: false, error: 'Contact introuvable' }, { status: 404 })
    }

    const firstName = contact.first_name || ''
    const lastName = contact.last_name || ''
    const companyName = contact.company_name || ''

    if (!firstName || !lastName || !companyName) {
      return NextResponse.json(
        { success: false, error: 'Prenom, nom ou societe manquant' },
        { status: 400 },
      )
    }

    const leadDomain = contact.lead?.domain
    const gc = contact.lead?.global_company

    // ── Phone lookup ────────────────────────────────────────────────────────
    if (type === 'phone') {
      if (contact.phone && contact.personal_phone) {
        return NextResponse.json({
          success: true,
          cached: true,
          phone: contact.phone,
          personal_phone: contact.personal_phone,
        })
      }

      const deniedPhone = await checkCredits(workspaceId, 'enrichment', ENRICH_CREDIT_COST)
      if (deniedPhone) return deniedPhone

      console.log(`[enrich] Phone lookup: "${firstName}" "${lastName}" @ "${companyName}"`)
      const dcResult = await dropcontactEnrich(
        {
          firstName,
          lastName,
          companyName,
          email: contact.email,
          linkedin: contact.linkedin_url,
          website: leadDomain || gc?.domain ? `https://${leadDomain || gc?.domain}` : undefined,
          jobTitle: contact.job_title,
          companyLinkedin: contact.lead?.linkedin_company || gc?.linkedinUrl,
          siren: gc?.siren,
          siret: gc?.siret,
        },
        workspaceId,
      )

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const phoneUpdates: Record<string, any> = {}
      if (dcResult?.phone && !contact.phone) phoneUpdates.phone = dcResult.phone
      if (dcResult?.mobilePhone && !contact.personal_phone)
        phoneUpdates.personal_phone = dcResult.mobilePhone
      if (Object.keys(phoneUpdates).length > 0) {
        await prisma.contact.update({ where: { id }, data: phoneUpdates })
        console.log(`[enrich] Phones from Dropcontact:`, phoneUpdates)
      }

      if (contact.lead_id && Object.keys(phoneUpdates).length > 0) {
        logLeadActivity({
          leadId: contact.lead_id,
          contactId: id,
          type: 'CONTACT_ENRICHED',
          title: `Téléphone enrichi — ${contact.full_name || firstName + ' ' + lastName}`,
          description: Object.keys(phoneUpdates).join(', '),
        })
      }

      return NextResponse.json({
        success: true,
        phone: dcResult?.phone ?? contact.phone ?? null,
        personal_phone: dcResult?.mobilePhone ?? contact.personal_phone ?? null,
        source: 'dropcontact',
      })
    }

    // ── Email lookup ────────────────────────────────────────────────────────

    // Skip if already has a direct email
    if (contact.direct_email) {
      return NextResponse.json({ success: true, cached: true, email: contact.direct_email })
    }

    // ── Dropcontact ─────────────────────────────────────────────────────────
    const deniedEmail = await checkCredits(workspaceId, 'enrichment', ENRICH_CREDIT_COST)
    if (deniedEmail) return deniedEmail

    console.log(
      `[enrich] Email lookup via Dropcontact: "${firstName}" "${lastName}" @ "${companyName}"`,
    )
    const dcResult = await dropcontactEnrich(
      {
        firstName,
        lastName,
        companyName,
        email: contact.email,
        linkedin: contact.linkedin_url,
        website: leadDomain || gc?.domain ? `https://${leadDomain || gc?.domain}` : undefined,
        jobTitle: contact.job_title,
        companyLinkedin: contact.lead?.linkedin_company || gc?.linkedinUrl,
        siren: gc?.siren,
        siret: gc?.siret,
      },
      workspaceId,
    )

    if (dcResult?.email) {
      await prisma.contact.update({ where: { id }, data: { direct_email: dcResult.email } })

      // Save phones on contact if missing
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const phoneData: Record<string, any> = {}
      if (dcResult.phone && !contact.phone) phoneData.phone = dcResult.phone
      if (dcResult.mobilePhone && !contact.personal_phone)
        phoneData.personal_phone = dcResult.mobilePhone
      if (Object.keys(phoneData).length > 0) {
        await prisma.contact.update({ where: { id }, data: phoneData })
      }

      // Update job title/level/linkedin if found
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const contactUpdates: Record<string, any> = {}
      if (dcResult.jobTitle && !contact.job_title) contactUpdates.job_title = dcResult.jobTitle
      if (dcResult.jobLevel && !contact.job_level) contactUpdates.job_level = dcResult.jobLevel
      if (dcResult.linkedin && !contact.linkedin_url)
        contactUpdates.linkedin_url = dcResult.linkedin.startsWith('http')
          ? dcResult.linkedin
          : `https://${dcResult.linkedin}`
      if (Object.keys(contactUpdates).length > 0) {
        await prisma.contact.update({ where: { id }, data: contactUpdates })
      }

      // Enrich company data from Dropcontact
      if (contact.lead_id) {
        await enrichCompanyFromDropcontact(dcResult, contact.lead_id, contact.email)
      }

      createNotification({
        workspaceId: contact.workspace_id,
        type: 'enrichment_done',
        title: `Email trouve — ${contact.full_name || firstName + ' ' + lastName}`,
        message: dcResult.email,
        href: `/crm/companies/${contact.lead_id}?tab=contacts`,
      })

      if (contact.lead_id) {
        const enrichedParts = [
          dcResult.email ? 'email' : null,
          dcResult.phone ? 'phone' : null,
          dcResult.mobilePhone ? 'mobile' : null,
        ].filter(Boolean)
        logLeadActivity({
          leadId: contact.lead_id,
          contactId: id,
          type: 'CONTACT_ENRICHED',
          title: `Contact enrichi — ${contact.full_name || firstName + ' ' + lastName}`,
          description: `Trouvé : ${enrichedParts.join(', ')}`,
        })
      }

      return NextResponse.json({
        success: true,
        email: dcResult.email,
        phone: dcResult.phone ?? contact.phone ?? null,
        personalPhone: dcResult.mobilePhone ?? contact.personal_phone ?? null,
        jobTitle: dcResult.jobTitle ?? contact.job_title ?? null,
        linkedinUrl: dcResult.linkedin
          ? dcResult.linkedin.startsWith('http')
            ? dcResult.linkedin
            : `https://${dcResult.linkedin}`
          : (contact.linkedin_url ?? null),
        source: 'dropcontact',
      })
    }

    // Dropcontact didn't find the email but may have found other data
    if (dcResult) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const fallbackUpdates: Record<string, any> = {}
      if (dcResult.phone && !contact.phone) fallbackUpdates.phone = dcResult.phone
      if (dcResult.mobilePhone && !contact.personal_phone)
        fallbackUpdates.personal_phone = dcResult.mobilePhone
      if (Object.keys(fallbackUpdates).length > 0) {
        await prisma.contact.update({ where: { id }, data: fallbackUpdates })
      }
      if (contact.lead_id) {
        await enrichCompanyFromDropcontact(dcResult, contact.lead_id, contact.email)
      }
    }

    return NextResponse.json({
      success: true,
      email: null,
      phone: dcResult?.phone ?? contact.phone ?? null,
      personalPhone: dcResult?.mobilePhone ?? contact.personal_phone ?? null,
      source: 'dropcontact',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    logError('enrich-contact', error)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

/**
 * Enrich the company (lead + GlobalCompany) with data from Dropcontact.
 * - Address from SIRET → confidence 10 (official government source)
 * - Phone → confidence 10
 * - Other fields (employees, industry, LinkedIn) → confidence 7
 * - Generic email → only if the lead doesn't already have one
 */
async function enrichCompanyFromDropcontact(
  dc: DropcontactResult,
  leadId: string,
  existingEmail: string | null,
) {
  try {
    // Build address from SIRET fields
    const addressParts = [dc.siretAddress, dc.siretZip, dc.siretCity].filter(Boolean)
    const fullAddress = addressParts.length >= 2 ? addressParts.join(', ') : null

    // High confidence fields (SIRET = government source)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const highConfFields: Record<string, any> = {}
    if (fullAddress) highConfFields.address = fullAddress
    if (dc.phone) highConfFields.phone = dc.phone

    if (Object.keys(highConfFields).length > 0) {
      await syncLeadEnrichment({
        leadId,
        newFields: highConfFields,
        source: 'SIRENE',
      })
    }

    // Medium confidence fields
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mediumFields: Record<string, any> = {}
    if (dc.website) {
      const domain = dc.website
        .replace(/^https?:\/\//, '')
        .replace(/^www\./, '')
        .split('/')[0]
      if (domain) mediumFields.domain = domain
    }
    if (dc.nbEmployees) {
      const empCount = parseInt(dc.nbEmployees.replace(/[^0-9]/g, ''))
      if (!isNaN(empCount)) mediumFields.employee_count = empCount
    }
    if (dc.naf5Description) mediumFields.industry = dc.naf5Description
    if (dc.companyLinkedin) {
      const url = dc.companyLinkedin.startsWith('http')
        ? dc.companyLinkedin
        : `https://${dc.companyLinkedin}`
      mediumFields.linkedin_company = url
    }
    if (dc.country) mediumFields.country = dc.country

    if (Object.keys(mediumFields).length > 0) {
      await syncLeadEnrichment({
        leadId,
        newFields: mediumFields,
        source: 'GOOGLE_PLACES',
      })
    }

    // Direct lead updates (SIREN/SIRET not in GlobalCompany sync)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const leadDirectUpdates: Record<string, any> = {}

    // Generic email → lead + contacts without email
    if (dc.genericEmail) {
      const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { email: true } })
      if (!lead?.email) {
        leadDirectUpdates.email = dc.genericEmail
        console.log(`[enrich] Generic email on lead from Dropcontact: ${dc.genericEmail}`)
      }
      if (!existingEmail) {
        await prisma.contact.updateMany({
          where: { lead_id: leadId, email: null },
          data: { email: dc.genericEmail },
        })
      }
    }

    if (Object.keys(leadDirectUpdates).length > 0) {
      await prisma.lead.update({ where: { id: leadId }, data: leadDirectUpdates })
    }

    const enrichedFields = [
      ...Object.keys(highConfFields),
      ...Object.keys(mediumFields),
      ...Object.keys(leadDirectUpdates),
    ]
    if (enrichedFields.length > 0) {
      console.log(`[enrich] Company enriched from Dropcontact: ${enrichedFields.join(', ')}`)
    }
  } catch (error) {
    console.error(
      '[enrich] Company enrichment from Dropcontact failed:',
      error instanceof Error ? error.message : error,
    )
  }
}
