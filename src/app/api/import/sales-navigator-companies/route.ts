import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { logError } from '@/lib/logger'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'

export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const { savedSearchId, debug } = await req.json()

    if (!savedSearchId) {
      return NextResponse.json({ error: 'Selectionnez une saved search.' }, { status: 400 })
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // Get Unipile account
    const { getLinkedInAccountIdExported } = await import('@/lib/unipile')
    const accountId = await getLinkedInAccountIdExported(userId)
    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY

    if (!accountId || !dsn || !apiKey) {
      return NextResponse.json({ error: 'LinkedIn non connecté' }, { status: 400 })
    }

    let cursor: string | null = null
    let imported = 0
    let duplicates = 0
    const errors: string[] = []

    for (let page = 0; page < 100; page++) {
      // Search Sales Navigator companies
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const body: Record<string, any> = {
        api: 'sales_navigator',
        category: 'companies',
        saved_search_id: savedSearchId,
      }
      if (cursor) body.cursor = cursor

      const res = await fetch(`https://${dsn}/api/v1/linkedin/search?account_id=${accountId}`, {
        method: 'POST',
        headers: {
          'X-API-KEY': apiKey,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
      })

      if (!res.ok) {
        const text = await res.text()
        console.error(`[import-sn-companies] Unipile error ${res.status}: ${text}`)
        break
      }

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data: any = await res.json()
      const items = data.items || []

      // Debug mode: return raw Unipile response
      if (debug) {
        return NextResponse.json({
          debug: true,
          raw: items.slice(0, 3),
          total: data.paging?.total_count,
        })
      }

      if (items.length === 0) break

      for (const company of items) {
        const companyName = company.name?.trim()
        if (!companyName) continue

        try {
          // Check duplicate by LinkedIn URL or name
          // Build classic LinkedIn URL from company ID (avoid Sales Navigator URLs)
          const linkedinCompany = company.id
            ? `https://www.linkedin.com/company/${company.id}`
            : company.profile_url?.includes('/sales/')
              ? null
              : company.profile_url || null
          const linkedinCompanyId = company.id ? String(company.id) : null

          let existing = null
          if (linkedinCompany) {
            existing = await prisma.lead.findFirst({
              where: { workspace_id: workspaceId, linkedin_company: linkedinCompany },
              select: { id: true },
            })
          }
          if (!existing && linkedinCompanyId) {
            existing = await prisma.lead.findFirst({
              where: { workspace_id: workspaceId, linkedin_company_id: linkedinCompanyId },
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
            duplicates++
            continue
          }

          // Parse headcount
          let employeeCount: number | null = null
          if (company.headcount) {
            const parsed = parseInt(String(company.headcount).replace(/[^0-9]/g, ''))
            if (!isNaN(parsed)) employeeCount = parsed
          }

          // Parse location
          const location = company.location || null

          const firmographics = {
            company_name: companyName,
            linkedin_company: linkedinCompany,
            industry: company.industry || null,
            address: location,
            employee_count: employeeCount,
            description: company.summary || null,
          }

          const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
            firmographics,
            'CSV_IMPORT',
          )

          // description goes to GlobalCompany only, not Lead
          const { description: _, ...leadFirmographics } = firmographics

          await prisma.lead.create({
            data: {
              workspace_id: workspaceId,
              ...seededFields,
              ...leadFirmographics,
              global_company_id,
              linkedin_company_id: linkedinCompanyId,
              crm_status: 'new',
              source: LeadSource.PIPELINE,
              status: 'discovered',
            },
          })

          imported++
        } catch (error) {
          const msg = error instanceof Error ? error.message : 'Erreur'
          errors.push(`${companyName}: ${msg}`)
        }
      }

      cursor = data.cursor || null
      if (!cursor) break
    }

    return NextResponse.json({
      imported,
      duplicates,
      errors: errors.slice(0, 10),
    })
  } catch (error) {
    logError('import-sales-navigator-companies', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
