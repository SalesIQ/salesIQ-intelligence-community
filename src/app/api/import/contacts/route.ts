import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource, SignalType } from '@prisma/client'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'
import { isPlatformDomain } from '@/lib/global-companies/platform-domains'
import {
  normalizeCompanyName,
  normalizeEmail,
  normalizeDomain,
  normalizeFullName,
} from '@/lib/import-contacts-utils'

export async function POST(req: NextRequest) {
  try {
    const { contacts } = await req.json()
    const workspaceId = await requireWorkspaceId()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    let imported = 0
    const errors: string[] = []

    // Cache leads by company name to avoid repeated lookups
    const leadCache = new Map<string, string>() // normalized company name → leadId

    for (const contact of contacts) {
      const companyName = normalizeCompanyName(contact.company_name)
      if (!companyName) {
        errors.push(`Contact ignoré : pas de nom d'entreprise`)
        continue
      }

      // Need at least a name or email
      const fullName =
        normalizeFullName(contact.full_name) ||
        normalizeFullName([contact.first_name, contact.last_name].filter(Boolean).join(' '))
      const email = normalizeEmail(contact.email)

      if (!fullName && !email) {
        errors.push(`Contact ignoré pour ${companyName} : ni nom ni email`)
        continue
      }

      try {
        // Cache key — case- and unicode-normalized so "Acme Corp", "ACME CORP",
        // "Acme Corp" (NFD), and "  acme   corp " all collapse to one key.
        const cacheKey = companyName.toLowerCase()
        let leadId = leadCache.get(cacheKey)

        if (!leadId) {
          // Try to find existing lead by domain, LinkedIn, or name
          let existing = null

          if (contact.company_domain) {
            const domain = normalizeDomain(contact.company_domain)
            if (domain && !isPlatformDomain(domain, companyName)) {
              existing = await prisma.lead.findFirst({
                where: { workspace_id: workspaceId, domain },
                select: { id: true },
              })
            }
          }

          if (!existing && contact.company_linkedin) {
            existing = await prisma.lead.findFirst({
              where: { workspace_id: workspaceId, linkedin_company: contact.company_linkedin },
              select: { id: true },
            })
          }

          if (!existing) {
            // Case-insensitive lookup so re-imports with different casing
            // hit the existing lead instead of creating a duplicate.
            existing = await prisma.lead.findFirst({
              where: {
                workspace_id: workspaceId,
                company_name: { equals: companyName, mode: 'insensitive' },
              },
              select: { id: true },
            })
          }

          if (existing) {
            leadId = existing.id
          } else {
            // Create the company
            let domain: string | null = normalizeDomain(contact.company_domain) || null
            if (domain && isPlatformDomain(domain, companyName)) domain = null

            const firmographics = {
              company_name: companyName,
              domain,
              linkedin_company: contact.company_linkedin || null,
            }
            const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
              firmographics,
              'CSV_IMPORT',
            )
            const lead = await prisma.lead.create({
              data: {
                workspace_id: workspaceId,
                ...seededFields,
                ...firmographics,
                global_company_id,
                crm_status: 'new',
                source: LeadSource.CRM,
                status: 'discovered',
              },
            })
            leadId = lead.id
          }

          leadCache.set(cacheKey, leadId)

          // Create NEWS signal if news column is provided (even if company already existed)
          if (contact.company_news?.trim() && leadId) {
            const signalTitle = contact.company_news.trim().slice(0, 100)
            const existing = await prisma.signal.findFirst({
              where: { lead_id: leadId, title: signalTitle },
            })
            if (!existing) {
              await prisma.signal.create({
                data: {
                  lead_id: leadId,
                  type: SignalType.NEWS,
                  title: signalTitle,
                  description:
                    contact.company_news.trim().length > 100 ? contact.company_news.trim() : null,
                },
              })
            }
          }
        }

        // Check duplicate contact — case-insensitive on both fields so
        // "Foo@Acme.com" and "foo@acme.com" don't both get inserted across runs.
        if (email) {
          const existingContact = await prisma.contact.findFirst({
            where: {
              workspace_id: workspaceId,
              lead_id: leadId,
              email: { equals: email, mode: 'insensitive' },
            },
          })
          if (existingContact) continue
        }
        if (fullName) {
          const existingByName = await prisma.contact.findFirst({
            where: {
              workspace_id: workspaceId,
              lead_id: leadId,
              full_name: { equals: fullName, mode: 'insensitive' },
            },
          })
          if (existingByName) continue
        }

        // Split name
        const firstName = contact.first_name?.trim() || fullName?.split(' ')[0] || null
        const lastName =
          contact.last_name?.trim() || fullName?.split(' ').slice(1).join(' ') || null

        await prisma.contact.create({
          data: {
            workspace_id: workspaceId,
            lead_id: leadId,
            first_name: firstName,
            last_name: lastName,
            full_name: fullName || null,
            email: email || null,
            phone: contact.phone?.trim() || null,
            job_title: contact.job_title?.trim() || null,
            linkedin_url: contact.linkedin_url?.trim() || null,
            company_name: companyName,
          },
        })

        imported++
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Erreur inconnue'
        errors.push(`${fullName || email} (${companyName}): ${msg}`)
      }
    }

    return NextResponse.json({ imported, errors })
  } catch (error) {
    logError('import-contacts', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ imported: 0, errors: [message] }, { status: 500 })
  }
}
