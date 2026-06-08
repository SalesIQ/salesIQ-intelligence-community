import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { logError } from '@/lib/logger'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'

export async function POST(req: NextRequest) {
  try {
    const { people } = await req.json()
    const workspaceId = await requireWorkspaceId()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    let imported = 0
    let duplicates = 0
    const importedContacts: Record<string, string> = {} // person id → contactId
    const leadCache = new Map<string, string>()

    for (const person of people) {
      const companyName = person.companyName?.trim()
      const fullName = person.name?.trim()
      if (!fullName || !companyName) {
        console.log(
          `[Import People] Skipped: name="${fullName || '?'}", company="${companyName || '?'}"`,
        )
        continue
      }

      try {
        // Find or create lead (company)
        const cacheKey = companyName.toLowerCase()
        let leadId = leadCache.get(cacheKey)

        if (!leadId) {
          let existing = null

          if (person.companyLinkedinUrl) {
            existing = await prisma.lead.findFirst({
              where: { workspace_id: workspaceId, linkedin_company: person.companyLinkedinUrl },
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
            // Use all available company data from LinkedIn current_positions
            const companyId = person.companyId ? String(person.companyId) : null
            const companyLinkedinUrl =
              person.companyLinkedinUrl ||
              (companyId ? `https://www.linkedin.com/company/${companyId}` : null)
            const firmographics = {
              company_name: companyName,
              linkedin_company: companyLinkedinUrl,
              linkedin_company_id: companyId,
              industry: person.companyIndustry || null,
              address: person.companyLocation || null,
              description: person.companyDescription || null,
            }

            const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
              firmographics,
              'UNIPILE_LINKEDIN',
            )
            // description goes to GlobalCompany only, not Lead
            const { description: _, ...leadFirmographics } = firmographics
            const lead = await prisma.lead.create({
              data: {
                workspace_id: workspaceId,
                ...seededFields,
                ...leadFirmographics,
                global_company_id,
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
            if (person.id) importedContacts[person.id] = existingContact.id
            continue
          }
        }

        const existingByName = await prisma.contact.findFirst({
          where: { workspace_id: workspaceId, lead_id: leadId, full_name: fullName },
          select: { id: true },
        })
        if (existingByName) {
          duplicates++
          if (person.id) importedContacts[person.id] = existingByName.id
          continue
        }

        const nameParts = fullName.split(' ')
        const firstName = person.firstName || nameParts[0] || null
        const lastName = person.lastName || nameParts.slice(1).join(' ') || null

        const contact = await prisma.contact.create({
          data: {
            workspace_id: workspaceId,
            lead_id: leadId,
            first_name: firstName,
            last_name: lastName,
            full_name: fullName,
            job_title: person.jobTitle || null,
            linkedin_url: person.linkedinUrl || null,
            company_name: companyName,
            linkedin_search_status: 'found',
          },
        })

        imported++
        if (person.id) importedContacts[person.id] = contact.id
      } catch (error) {
        console.error(
          `[Import People] Error for ${fullName}:`,
          error instanceof Error ? error.message : error,
        )
      }
    }

    return NextResponse.json({ imported, duplicates, importedContacts })
  } catch (error) {
    logError('linkedin-import-people', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
