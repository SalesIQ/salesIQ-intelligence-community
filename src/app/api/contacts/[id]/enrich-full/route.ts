import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { searchLinkedInProfile } from '@/lib/unipile'
import { dropcontactEnrich } from '@/lib/dropcontact'
import { checkCredits } from '@/lib/credits/guard'
import { ENRICH_CREDIT_COST } from '@/lib/credits/cost'
import { logError } from '@/lib/logger'

export const maxDuration = 60

// Enriches a contact: LinkedIn (URL) + Dropcontact (email, phone, company data)
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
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
    if (!contact)
      return NextResponse.json({ success: false, error: 'Contact introuvable' }, { status: 404 })

    const firstName = contact.first_name || ''
    const lastName = contact.last_name || ''
    const companyName = contact.company_name || ''
    let linkedinUrl = contact.linkedin_url
    let email = contact.direct_email
    let linkedinFound = false
    let emailFound = false

    // Step 1 — Find LinkedIn URL if missing
    if (!linkedinUrl && firstName && lastName && companyName) {
      const fullName = `${firstName} ${lastName}`
      console.log(`[enrich-full] LinkedIn search: "${fullName}" @ "${companyName}"`)
      const linkedinResult = await searchLinkedInProfile(fullName, companyName)
      if (linkedinResult.url) {
        linkedinUrl = linkedinResult.url
        linkedinFound = true
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const contactUpdate: Record<string, any> = {
          linkedin_url: linkedinResult.url,
          linkedin_search_status: 'found',
        }
        if (linkedinResult.role) contactUpdate.job_title = linkedinResult.role
        await prisma.contact.update({ where: { id }, data: contactUpdate })
      }
    }

    // Step 2 — Find email via Dropcontact
    if (!email && firstName && lastName && companyName) {
      const denied = await checkCredits(workspaceId, 'enrichment', ENRICH_CREDIT_COST)
      if (denied) return denied

      const leadDomain = contact.lead?.domain
      const gc = contact.lead?.global_company

      console.log(
        `[enrich-full] Trying Dropcontact: "${firstName}" "${lastName}" @ "${companyName}"`,
      )
      const dcResult = await dropcontactEnrich(
        {
          firstName,
          lastName,
          companyName,
          email: contact.email,
          linkedin: linkedinUrl,
          website: leadDomain || gc?.domain ? `https://${leadDomain || gc?.domain}` : undefined,
          jobTitle: contact.job_title,
          companyLinkedin: contact.lead?.linkedin_company || gc?.linkedinUrl,
          siren: gc?.siren,
          siret: gc?.siret,
        },
        workspaceId,
      )

      if (dcResult?.email) {
        email = dcResult.email
        emailFound = true
        await prisma.contact.update({ where: { id }, data: { direct_email: dcResult.email } })
      }

      if (dcResult) {
        // Bonus: phones, job title, linkedin
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const bonusPhones: Record<string, any> = {}
        if (dcResult.phone && !contact.phone) bonusPhones.phone = dcResult.phone
        if (dcResult.mobilePhone && !contact.personal_phone)
          bonusPhones.personal_phone = dcResult.mobilePhone
        if (Object.keys(bonusPhones).length > 0) {
          await prisma.contact.update({ where: { id }, data: bonusPhones })
        }
        if (dcResult.jobTitle && !contact.job_title) {
          await prisma.contact.update({ where: { id }, data: { job_title: dcResult.jobTitle } })
        }
        if (dcResult.linkedin && !linkedinUrl) {
          linkedinUrl = dcResult.linkedin.startsWith('http')
            ? dcResult.linkedin
            : `https://${dcResult.linkedin}`
          linkedinFound = true
          await prisma.contact.update({ where: { id }, data: { linkedin_url: linkedinUrl } })
        }
      }
    }

    return NextResponse.json({
      success: true,
      linkedin_url: linkedinUrl,
      email,
      linkedinFound,
      emailFound,
    })
  } catch (error) {
    logError('enrich-full', error)
    const message = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
