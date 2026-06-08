import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource, SignalType } from '@prisma/client'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'
import { isPlatformDomain } from '@/lib/global-companies/platform-domains'

export async function POST(req: NextRequest) {
  try {
    const { companies } = await req.json()

    const workspaceId = await requireWorkspaceId()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    let imported = 0
    const errors: string[] = []

    for (const company of companies) {
      if (!company.company_name?.trim()) continue

      try {
        // Check duplicates by domain or name
        let existingLead = null
        if (company.domain) {
          existingLead = await prisma.lead.findFirst({
            where: { domain: company.domain.toLowerCase().trim(), workspace_id: workspaceId },
            select: { id: true },
          })
        }
        if (!existingLead) {
          existingLead = await prisma.lead.findFirst({
            where: { company_name: company.company_name.trim(), workspace_id: workspaceId },
            select: { id: true },
          })
        }

        // If exists, still add signal if provided, then skip
        if (existingLead) {
          if (company.news?.trim()) {
            const signalTitle = company.news.trim().slice(0, 100)
            const existingSignal = await prisma.signal.findFirst({
              where: { lead_id: existingLead.id, title: signalTitle },
            })
            if (!existingSignal) {
              await prisma.signal.create({
                data: {
                  lead_id: existingLead.id,
                  type: SignalType.NEWS,
                  title: signalTitle,
                  description: company.news.trim().length > 100 ? company.news.trim() : null,
                },
              })
            }
          }
          continue
        }

        const validStatuses = ['new', 'contacted', 'in_discussion', 'won', 'lost']
        const crmStatus = validStatuses.includes(company.crm_status) ? company.crm_status : 'new'

        // Parse employee_count as number
        let employeeCount: number | null = null
        if (company.employee_count) {
          const parsed = parseInt(String(company.employee_count).replace(/[^0-9]/g, ''))
          if (!isNaN(parsed)) employeeCount = parsed
        }

        let domain = company.domain?.toLowerCase().trim() || null
        if (domain && isPlatformDomain(domain, company.company_name)) {
          domain = null
        }

        const firmographics = {
          company_name: company.company_name.trim(),
          domain,
          industry: company.industry || null,
          country: company.country || null,
          employee_count: employeeCount,
          linkedin_company: company.linkedin_company || null,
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
            funding_total: company.funding_total || null,
            crm_status: crmStatus,
            source: LeadSource.CRM,
            status: 'discovered',
          },
        })

        // Create NEWS signal if news column is provided
        if (company.news?.trim()) {
          await prisma.signal.create({
            data: {
              lead_id: lead.id,
              type: SignalType.NEWS,
              title: company.news.trim().slice(0, 100),
              description: company.news.trim().length > 100 ? company.news.trim() : null,
            },
          })
        }

        imported++
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Erreur inconnue'
        errors.push(`${company.company_name}: ${msg}`)
      }
    }

    return NextResponse.json({ imported, errors })
  } catch (error) {
    logError('import-companies', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ imported: 0, errors: [message] }, { status: 500 })
  }
}
