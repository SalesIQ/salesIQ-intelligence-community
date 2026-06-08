import { NextRequest, NextResponse } from 'next/server'
import { searchLeadsWithClaude } from '@/lib/claude-search'
import type { ProspectSignal } from '@/lib/claude-search'
import { prisma } from '@/lib/prisma'
import { SignalType, LeadSource } from '@prisma/client'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { prepareLeadWithGlobalCompany, syncLeadEnrichment } from '@/lib/global-companies/lead-sync'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'
import { checkSerperBudget } from '@/lib/serper/guard'

export const maxDuration = 120

/**
 * GET /api/search — Fetch the last 5 web search results with their data.
 */
export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()

    const history = await prisma.searchHistory.findMany({
      where: { workspace_id: workspaceId, type: 'web' },
      orderBy: { created_at: 'desc' },
      take: 5,
      select: {
        id: true,
        query: true,
        results_count: true,
        result_data: true,
        created_at: true,
      },
    })

    return NextResponse.json({
      success: true,
      history: history.map((h) => ({
        id: h.id,
        query: h.query,
        resultsCount: h.results_count,
        resultData: h.result_data,
        createdAt: h.created_at.toISOString(),
      })),
    })
  } catch (error) {
    logError('search-history', error)
    return NextResponse.json({ success: false, error: 'Erreur' }, { status: 500 })
  }
}

const VALID_SIGNAL_TYPES = new Set(['HIRING', 'FUNDRAISING', 'EXPANSION', 'NEWS'])

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { query?: string }
    const { query } = body

    if (!query?.trim()) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 })
    }

    const workspaceId = await requireWorkspaceId()

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['signal-search'])
    if (denied) return denied

    const serperBlocked = await checkSerperBudget(workspaceId)
    if (serperBlocked) return serperBlocked

    // Fetch previous searches + workspace signals config
    const [previousSearches, workspaceProfile] = await Promise.all([
      prisma.searchHistory.findMany({
        where: { workspace_id: workspaceId },
        orderBy: { created_at: 'desc' },
        take: 10,
        select: { query: true },
      }),
      prisma.workspaceProfile.findUnique({
        where: { workspace_id: workspaceId },
        select: { prospect_signals: true },
      }),
    ])

    // Parse prospect signals from workspace profile
    let prospectSignals: ProspectSignal[] | undefined
    if (workspaceProfile?.prospect_signals) {
      try {
        prospectSignals = JSON.parse(workspaceProfile.prospect_signals) as ProspectSignal[]
      } catch {
        console.warn('[Search] Invalid prospect_signals JSON in workspace profile')
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const result: any = await searchLeadsWithClaude(
      query,
      previousSearches.map((s) => s.query),
      undefined,
      prospectSignals,
      workspaceId,
    )

    // Check if query was detected as local
    if (result?.isLocal) {
      return NextResponse.json({
        success: false,
        isLocal: true,
        error:
          "Cette recherche est locale. Utilisez l'onglet Google Maps dans Recherche LinkedIn pour de meilleurs résultats.",
      })
    }

    const leads = Array.isArray(result) ? result : result?.leads || []

    const upsertedLeads = []

    for (const lead of leads) {
      const {
        company_name,
        domain,
        country,
        industry,
        employee_count,
        signals,
        icp_score,
        timing_score,
        ai_summary,
        ai_reason,
      } = lead

      if (!company_name) continue

      const existing = domain
        ? await prisma.lead.findFirst({ where: { domain, workspace_id: workspaceId } })
        : await prisma.lead.findFirst({ where: { company_name, workspace_id: workspaceId } })

      const firmographics = {
        company_name,
        domain: domain || null,
        country: country || null,
        industry: industry || null,
        employee_count: employee_count ?? null,
      }

      let upsertedLead
      if (existing) {
        // Enrichment path: sync new firmographics into global_companies
        await syncLeadEnrichment({
          leadId: existing.id,
          newFields: firmographics,
          source: 'DISCOVERY_AI_HAIKU',
        })
        upsertedLead = await prisma.lead.update({
          where: { id: existing.id },
          data: {
            icp_score,
            timing_score,
            ai_summary,
            ai_reason,
            last_scored_at: new Date(),
            updated_at: new Date(),
          },
        })
      } else {
        // Creation path: upsert global first, link lead to it
        const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
          firmographics,
          'DISCOVERY_AI_HAIKU',
        )
        upsertedLead = await prisma.lead.create({
          data: {
            workspace_id: workspaceId,
            ...seededFields,
            ...firmographics,
            global_company_id,
            icp_score,
            timing_score,
            ai_summary,
            ai_reason,
            last_scored_at: new Date(),
            status: 'discovered',
            source: LeadSource.DISCOVERY,
            crm_status: null,
          },
        })
      }

      for (const signal of signals) {
        const signalType = VALID_SIGNAL_TYPES.has(signal.type) ? signal.type : 'NEWS'
        const existingSignal = await prisma.signal.findFirst({
          where: { lead_id: upsertedLead.id, title: signal.title },
        })
        if (!existingSignal) {
          await prisma.signal.create({
            data: {
              lead_id: upsertedLead.id,
              type: signalType as SignalType,
              title: signal.title,
              description: signal.description,
              source_url: signal.source_url,
            },
          })
        }
      }

      upsertedLeads.push(upsertedLead)
    }

    // Build result data for history display
    const resultLeads = leads.map((lead: Record<string, unknown>) => ({
      company_name: lead.company_name as string,
      domain: (lead.domain as string) || null,
      industry: (lead.industry as string) || null,
      country: (lead.country as string) || null,
      icp_score: (lead.icp_score as number) ?? null,
      timing_score: (lead.timing_score as number) ?? null,
      ai_summary: (lead.ai_summary as string) || null,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      signals: ((lead.signals as any[]) || []).map((s: any) => ({
        type: s.type,
        title: s.title,
      })),
    }))

    await prisma.searchHistory.create({
      data: {
        workspace_id: workspaceId,
        query,
        type: 'web',
        results_count: leads.length,
        result_data: { leads: resultLeads },
      },
    })

    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['signal-search'], 'signal-search')

    return NextResponse.json({
      success: true,
      count: leads.length,
      leads: upsertedLeads,
      resultData: { leads: resultLeads },
    })
  } catch (error) {
    logError('search', error)
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
