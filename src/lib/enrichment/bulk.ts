/**
 * Shared bulk enrichment logic.
 * Used by both the bulk-enrich API and the job queue processor.
 */

import { prisma } from '@/lib/prisma'
import { enrichFromLinkedIn } from './linkedin'
import { syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { isSourceFresh, stampSourceRun } from '@/lib/global-companies/freshness'

const DAILY_LIMIT = 100

/**
 * Enrich a single lead with LinkedIn data.
 * Returns enriched fields and daily count.
 */
export async function enrichLeadLinkedIn(
  leadId: string,
  workspaceId: string,
  userId?: string,
): Promise<{ enriched: Record<string, unknown>; skipped?: string; dailyLimitReached?: boolean }> {
  // Check daily limit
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
    return { enriched: {}, dailyLimitReached: true }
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
  if (!lead) return { enriched: {}, skipped: 'not_found' }

  // Skip if domain already exists (bulk optimization)
  if (lead.domain) return { enriched: {}, skipped: 'has_domain' }

  // Skip if already complete
  const needsProfile =
    !lead.domain || !lead.linkedin_company_id || !lead.phone || !lead.employee_count
  if (!needsProfile && lead.linkedin_company) return { enriched: {}, skipped: 'already_complete' }

  // Skip if fresh
  const missingFields = [
    !lead.domain && 'domain',
    !lead.phone && 'phone',
    !lead.employee_count && 'employee_count',
  ].filter(Boolean) as string[]
  if (await isSourceFresh(lead.global_company_id, 'UNIPILE_LINKEDIN', missingFields)) {
    return { enriched: {}, skipped: 'already_fresh' }
  }

  const enriched = await enrichFromLinkedIn({
    name: lead.company_name,
    country: lead.country,
    existingLinkedinUrl: lead.linkedin_company,
    existingLinkedinCompanyId: lead.linkedin_company_id,
    userId,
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

  // Only stamp as fresh if we actually found something — otherwise allow retry
  if (lead.global_company_id && Object.keys(allUpdates).length > 0) {
    await stampSourceRun(lead.global_company_id, 'UNIPILE_LINKEDIN')
  }

  if (Object.keys(allUpdates).length > 0) {
    const firmographicUpdates: Record<string, unknown> = {}
    const leadOnlyUpdates: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(allUpdates)) {
      if (['domain', 'phone', 'employee_count', 'linkedin_company'].includes(key))
        firmographicUpdates[key] = value
      else leadOnlyUpdates[key] = value
    }
    if (Object.keys(firmographicUpdates).length > 0) {
      await syncLeadEnrichment({
        leadId,
        newFields: firmographicUpdates as any,
        source: 'UNIPILE_LINKEDIN',
      })
    }
    if (Object.keys(leadOnlyUpdates).length > 0) {
      await prisma.lead.update({ where: { id: leadId }, data: leadOnlyUpdates })
    }
  }

  return { enriched: allUpdates }
}
