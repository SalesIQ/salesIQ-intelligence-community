import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { enrichFromLinkedIn } from '@/lib/enrichment/linkedin'
import { syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { isSourceFresh, stampSourceRun } from '@/lib/global-companies/freshness'
import { logError } from '@/lib/logger'

export const maxDuration = 300 // 5 minutes max

const DAILY_LIMIT = 100

/**
 * POST /api/leads/bulk-enrich
 *
 * Enriches a single lead with LinkedIn data (step in a bulk process).
 * The client calls this sequentially, one lead at a time, with the analysis
 * running between calls to naturally space LinkedIn requests.
 *
 * Body: { leadId: string }
 *
 * Returns the enriched fields or skip reason.
 * Also returns `dailyCount` so the client can enforce the 100/day limit.
 */
export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { leadId } = await req.json()

    if (!leadId) {
      return NextResponse.json({ success: false, error: 'leadId requis' }, { status: 400 })
    }

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    // Check daily limit — count LinkedIn enrichments done today for this workspace
    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)

    const todayCount = await prisma.lead.count({
      where: {
        workspace_id: workspaceId,
        last_scored_at: { gte: todayStart },
        linkedin_company_id: { not: null },
      },
    })

    if (todayCount >= DAILY_LIMIT) {
      return NextResponse.json({
        success: false,
        error: `Limite quotidienne atteinte (${DAILY_LIMIT} enrichissements/jour)`,
        dailyCount: todayCount,
        dailyLimit: DAILY_LIMIT,
      })
    }

    const lead = await prisma.lead.findFirst({
      where: { id: leadId, workspace_id: workspaceId },
      select: {
        id: true,
        company_name: true,
        country: true,
        domain: true,
        phone: true,
        employee_count: true,
        linkedin_company: true,
        linkedin_company_id: true,
        global_company_id: true,
      },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    // Skip if LinkedIn was already run recently for this lead
    const needsProfile =
      !lead.domain || !lead.linkedin_company_id || !lead.phone || !lead.employee_count
    if (!needsProfile && lead.linkedin_company) {
      return NextResponse.json({
        success: true,
        skipped: 'already_complete',
        enriched: {},
        dailyCount: todayCount,
      })
    }

    const missingFields = [
      !lead.domain && 'domain',
      !lead.phone && 'phone',
      !lead.employee_count && 'employee_count',
    ].filter(Boolean) as string[]

    if (await isSourceFresh(lead.global_company_id, 'UNIPILE_LINKEDIN', missingFields)) {
      return NextResponse.json({
        success: true,
        skipped: 'already_fresh',
        enriched: {},
        dailyCount: todayCount,
      })
    }

    // Run LinkedIn enrichment
    const enriched = await enrichFromLinkedIn({
      name: lead.company_name,
      country: lead.country,
      existingLinkedinUrl: lead.linkedin_company,
      existingLinkedinCompanyId: lead.linkedin_company_id,
    })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allUpdates: Record<string, any> = {}
    const hasNumericUrl = lead.linkedin_company && /\/company\/\d+$/.test(lead.linkedin_company)
    if (enriched.linkedinUrl && (!lead.linkedin_company || hasNumericUrl))
      allUpdates.linkedin_company = enriched.linkedinUrl
    if (enriched.linkedinCompanyId && !lead.linkedin_company_id)
      allUpdates.linkedin_company_id = enriched.linkedinCompanyId
    if (enriched.domain && enriched.domain !== lead.domain) allUpdates.domain = enriched.domain
    if (enriched.phone && !lead.phone) allUpdates.phone = enriched.phone
    if (enriched.employeeCount && !lead.employee_count)
      allUpdates.employee_count = enriched.employeeCount

    // Only stamp as fresh if we found something — otherwise allow retry
    if (lead.global_company_id && Object.keys(allUpdates).length > 0) {
      await stampSourceRun(lead.global_company_id, 'UNIPILE_LINKEDIN')
    }

    if (Object.keys(allUpdates).length > 0) {
      const firmographicUpdates: Record<string, unknown> = {}
      const leadOnlyUpdates: Record<string, unknown> = {}

      for (const [key, value] of Object.entries(allUpdates)) {
        if (['domain', 'phone', 'employee_count', 'linkedin_company'].includes(key)) {
          firmographicUpdates[key] = value
        } else {
          leadOnlyUpdates[key] = value
        }
      }

      if (Object.keys(firmographicUpdates).length > 0) {
        await syncLeadEnrichment({
          leadId,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          newFields: firmographicUpdates as any,
          source: 'UNIPILE_LINKEDIN',
        })
      }

      if (Object.keys(leadOnlyUpdates).length > 0) {
        await prisma.lead.update({ where: { id: leadId }, data: leadOnlyUpdates })
      }
    }

    return NextResponse.json({
      success: true,
      enriched: allUpdates,
      dailyCount: todayCount + 1,
      dailyLimit: DAILY_LIMIT,
    })
  } catch (error) {
    logError('bulk-enrich', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
