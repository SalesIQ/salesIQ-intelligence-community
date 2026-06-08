import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { enrichFromWebsite } from '@/lib/enrichment/website'
import { logError } from '@/lib/logger'
import { syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { isSourceFresh, stampSourceRun } from '@/lib/global-companies/freshness'

/**
 * POST — Enrich lead with contact info scraped from the company website.
 * Uses per-source freshness: only checks WEBSITE_SCRAPING cooldown,
 * independent from LinkedIn or any other source.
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
        domain: true,
        phone: true,
        email: true,
        address: true,
        global_company_id: true,
      },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    if (!lead.domain) {
      return NextResponse.json({ success: true, skipped: 'no_domain' })
    }

    // Only skip if ALL website-relevant fields are already filled
    if (lead.phone && lead.email && lead.address) {
      return NextResponse.json({ success: true, skipped: 'already_complete' })
    }

    // Per-source freshness: only skip if WEBSITE_SCRAPING was run recently
    const missingFields = [
      !lead.phone && 'phone',
      !lead.email && 'email',
      !lead.address && 'address',
    ].filter(Boolean) as string[]

    if (await isSourceFresh(lead.global_company_id, 'WEBSITE_SCRAPING', missingFields)) {
      return NextResponse.json({ success: true, skipped: 'already_fresh' })
    }

    const enriched = await enrichFromWebsite({ domain: lead.domain })

    // Stamp this source's run — does NOT block other sources
    if (lead.global_company_id) {
      await stampSourceRun(lead.global_company_id, 'WEBSITE_SCRAPING')
    }

    if (enriched.botProtected) {
      return NextResponse.json({
        success: true,
        enriched: {},
        botProtected: true,
      })
    }

    // Only set fields that are still empty on the lead
    const updateData: { phone?: string; address?: string } = {}
    if (enriched.phone && !lead.phone) updateData.phone = enriched.phone
    if (enriched.address && !lead.address) updateData.address = enriched.address

    const email = enriched.email && !lead.email ? enriched.email : undefined

    if (Object.keys(updateData).length > 0) {
      await syncLeadEnrichment({
        leadId: id,
        newFields: updateData,
        source: 'WEBSITE_SCRAPING',
      })
      console.log(`[enrich-website] Lead ${id}: enriched with`, updateData)
    }

    if (email) {
      await prisma.lead.update({ where: { id }, data: { email } })
    }

    return NextResponse.json({
      success: true,
      enriched: { ...updateData, ...(email ? { email } : {}) },
    })
  } catch (error) {
    logError('enrich-website', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
