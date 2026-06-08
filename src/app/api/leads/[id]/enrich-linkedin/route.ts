import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { enrichFromLinkedIn } from '@/lib/enrichment/linkedin'
import { logError } from '@/lib/logger'
import { syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { isSourceFresh, stampSourceRun } from '@/lib/global-companies/freshness'

/**
 * POST — Enrich lead with LinkedIn data (Unipile search + profile fetch).
 * Uses per-source freshness: only checks UNIPILE_LINKEDIN cooldown,
 * not a global lastEnrichedAt that would block other sources.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const lead = await prisma.lead.findFirst({
      where: { id, workspace_id: workspaceId },
      select: {
        id: true,
        company_name: true,
        country: true,
        linkedin_company: true,
        linkedin_company_id: true,
        domain: true,
        phone: true,
        employee_count: true,
        industry: true,
        global_company_id: true,
      },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    // Skip if every discoverable field is already filled
    const needsProfile =
      !lead.domain || !lead.linkedin_company_id || !lead.phone || !lead.employee_count
    if (!needsProfile && lead.linkedin_company) {
      return NextResponse.json({ success: true, skipped: 'already_complete', enriched: {} })
    }

    // Per-source freshness: only skip if UNIPILE_LINKEDIN was run recently
    const missingFields = [
      !lead.domain && 'domain',
      !lead.phone && 'phone',
      !lead.employee_count && 'employee_count',
      !lead.linkedin_company_id && 'linkedin_company_id',
    ].filter(Boolean) as string[]

    if (await isSourceFresh(lead.global_company_id, 'UNIPILE_LINKEDIN', missingFields)) {
      return NextResponse.json({ success: true, skipped: 'already_fresh', enriched: {} })
    }

    const enriched = await enrichFromLinkedIn({
      name: lead.company_name,
      country: lead.country,
      existingLinkedinUrl: lead.linkedin_company,
      existingLinkedinCompanyId: lead.linkedin_company_id,
    })

    // Map output to lead fields
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const allUpdates: Record<string, any> = {}
    // Update linkedin URL if missing or if current one is a numeric ID (not a real slug)
    const hasNumericUrl = lead.linkedin_company && /\/company\/\d+$/.test(lead.linkedin_company)
    if (enriched.linkedinUrl && (!lead.linkedin_company || hasNumericUrl))
      allUpdates.linkedin_company = enriched.linkedinUrl
    if (enriched.linkedinCompanyId && !lead.linkedin_company_id)
      allUpdates.linkedin_company_id = enriched.linkedinCompanyId
    if (enriched.domain && enriched.domain !== lead.domain) allUpdates.domain = enriched.domain
    if (enriched.phone && !lead.phone) allUpdates.phone = enriched.phone
    if (enriched.employeeCount && !lead.employee_count)
      allUpdates.employee_count = enriched.employeeCount
    if (enriched.industry && !lead.industry) allUpdates.industry = enriched.industry

    // Only stamp as fresh if we found something — otherwise allow retry
    if (lead.global_company_id && Object.keys(allUpdates).length > 0) {
      await stampSourceRun(lead.global_company_id, 'UNIPILE_LINKEDIN')
    }

    if (Object.keys(allUpdates).length === 0) {
      return NextResponse.json({ success: true, enriched: {} })
    }

    // Split: firmographic fields go through global sync, LinkedIn-only stays on lead
    const firmographicUpdates: Record<string, unknown> = {}
    const leadOnlyUpdates: Record<string, unknown> = {}

    for (const [key, value] of Object.entries(allUpdates)) {
      if (['domain', 'phone', 'employee_count', 'linkedin_company', 'industry'].includes(key)) {
        firmographicUpdates[key] = value
      } else {
        leadOnlyUpdates[key] = value
      }
    }

    if (Object.keys(firmographicUpdates).length > 0) {
      await syncLeadEnrichment({
        leadId: id,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        newFields: firmographicUpdates as any,
        source: 'UNIPILE_LINKEDIN',
      })
    }

    if (Object.keys(leadOnlyUpdates).length > 0) {
      await prisma.lead.update({
        where: { id },
        data: leadOnlyUpdates,
      })
    }

    console.log(`[enrich-linkedin] Lead ${id}: enriched with`, allUpdates)

    return NextResponse.json({ success: true, enriched: allUpdates })
  } catch (error) {
    logError('enrich-linkedin', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
