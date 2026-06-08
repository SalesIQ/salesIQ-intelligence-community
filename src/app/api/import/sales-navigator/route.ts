import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { logError } from '@/lib/logger'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { searchSalesNavigator, extractJobTitle } from '@/lib/unipile'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'
import { cleanLinkedInName } from '@/lib/clean-linkedin-name'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const { url, savedSearchId, debug } = await req.json()

    if (!savedSearchId && (!url || !url.includes('linkedin.com/sales/'))) {
      return NextResponse.json(
        { error: 'Selectionnez une saved search ou collez une URL Sales Navigator.' },
        { status: 400 },
      )
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // Paginate through Sales Navigator results (no limit for saved searches)
    let cursor: string | null = null
    let imported = 0
    let duplicates = 0
    const errors: string[] = []
    const leadCache = new Map<string, string>() // normalized company name → leadId
    const seenLinkedIn = new Set<string>()

    for (let page = 0; page < 100; page++) {
      // paginate until no more results

      const result = await searchSalesNavigator(savedSearchId ? { savedSearchId } : { url }, {
        cursor: cursor || undefined,
        userId,
      })

      // Debug mode: return raw data without importing
      if (debug) {
        return NextResponse.json({
          debug: true,
          people: result.people,
          totalCount: result.totalCount,
          cursor: result.cursor,
        })
      }

      if (result.people.length === 0) break

      for (const person of result.people) {
        // Extract company from first position or headline
        const position = person.positions[0]
        const companyName =
          position?.companyName ||
          (person.headline ? extractCompanyFromHeadline(person.headline) : null)

        if (!companyName) {
          errors.push(`${person.name}: pas d'entreprise trouvee`)
          continue
        }

        const rawName = person.name || [person.firstName, person.lastName].filter(Boolean).join(' ')
        const fullName = cleanLinkedInName(rawName)
        if (!fullName && !person.linkedinUrl) continue

        // Dedup by LinkedIn URL
        if (person.linkedinUrl) {
          const cleanUrl = person.linkedinUrl.split('?')[0].toLowerCase()
          if (seenLinkedIn.has(cleanUrl)) {
            duplicates++
            continue
          }
          seenLinkedIn.add(cleanUrl)
        }

        try {
          // Find or create lead (company)
          const cacheKey = companyName.toLowerCase()
          let leadId = leadCache.get(cacheKey)

          if (!leadId) {
            // Try to find existing lead
            let existing = null

            if (position?.companyLinkedinUrl) {
              existing = await prisma.lead.findFirst({
                where: { workspace_id: workspaceId, linkedin_company: position.companyLinkedinUrl },
                select: { id: true },
              })
            }

            if (!existing) {
              existing = await prisma.lead.findFirst({
                where: { workspace_id: workspaceId, company_name: companyName },
                select: { id: true },
              })
            }

            if (existing) {
              leadId = existing.id
            } else {
              const firmographics = {
                company_name: companyName,
                linkedin_company: position?.companyLinkedinUrl || null,
                industry: position?.companyIndustry || null,
                address: position?.companyLocation || null,
                description: position?.companyDescription || null,
              }
              const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
                firmographics,
                'CSV_IMPORT',
              )
              // description goes to GlobalCompany only, not Lead
              const { description: _, ...leadFirmographics } = firmographics
              const lead = await prisma.lead.create({
                data: {
                  workspace_id: workspaceId,
                  ...seededFields,
                  ...leadFirmographics,
                  global_company_id,
                  linkedin_company_id: position?.companyId || null,
                  crm_status: 'new',
                  source: LeadSource.PIPELINE,
                  status: 'discovered',
                },
              })
              leadId = lead.id
            }

            leadCache.set(cacheKey, leadId)
          }

          // Check duplicate contact
          if (person.linkedinUrl) {
            const existingContact = await prisma.contact.findFirst({
              where: { workspace_id: workspaceId, linkedin_url: person.linkedinUrl },
              select: { id: true },
            })
            if (existingContact) {
              duplicates++
              continue
            }
          }
          if (fullName) {
            const existingByName = await prisma.contact.findFirst({
              where: { workspace_id: workspaceId, lead_id: leadId, full_name: fullName },
              select: { id: true },
            })
            if (existingByName) {
              duplicates++
              continue
            }
          }

          const jobTitle = position?.role || extractJobTitle(person.headline, companyName) || null

          await prisma.contact.create({
            data: {
              workspace_id: workspaceId,
              lead_id: leadId,
              first_name: person.firstName
                ? cleanLinkedInName(person.firstName)
                : fullName.split(' ')[0] || null,
              last_name: person.lastName
                ? cleanLinkedInName(person.lastName)
                : fullName.split(' ').slice(1).join(' ') || null,
              full_name: fullName || null,
              job_title: jobTitle,
              linkedin_url: person.linkedinUrl,
              company_name: companyName,
              linkedin_search_status: 'sales_navigator',
            },
          })

          imported++
        } catch (error) {
          const msg = error instanceof Error ? error.message : 'Erreur'
          errors.push(`${fullName} (${companyName}): ${msg}`)
        }
      }

      cursor = result.cursor
      if (!cursor) break
    }

    return NextResponse.json({
      imported,
      duplicates,
      errors: errors.slice(0, 10),
    })
  } catch (error) {
    logError('import-sales-navigator', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

function extractCompanyFromHeadline(headline: string): string | null {
  const patterns = [' at ', ' chez ', ' @ ', ' | ', ' - ', ' – ']
  for (const sep of patterns) {
    const idx = headline.indexOf(sep)
    if (idx > 0) {
      return (
        headline
          .slice(idx + sep.length)
          .trim()
          .split(',')[0]
          .trim() || null
      )
    }
  }
  return null
}
