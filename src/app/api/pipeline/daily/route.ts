import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { searchLinkedInJobs } from '@/lib/unipile'
import { processLinkedInJobs } from '@/lib/signal-processor'
import type { ProcessedLead } from '@/lib/signal-processor'
import type { UnipileJobResult } from '@/lib/unipile'
import { DEFAULT_PIPELINE_CONFIG, type PipelineRunConfig } from '@/lib/pipeline-config-defaults'
import { LeadSource } from '@prisma/client'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'

export const maxDuration = 300 // 5 min — Vercel Pro

export async function POST(req: NextRequest) {
  // Accept config from request body (manual run) or fall back to DB-saved config
  let runConfig: PipelineRunConfig = { ...DEFAULT_PIPELINE_CONFIG }

  try {
    const body = (await req.json()) as Partial<PipelineRunConfig>
    if (body?.signal_types || body?.job_titles || body?.locations || body?.sectors) {
      runConfig = {
        signal_types: body.signal_types ?? DEFAULT_PIPELINE_CONFIG.signal_types,
        job_titles: body.job_titles ?? DEFAULT_PIPELINE_CONFIG.job_titles,
        locations: body.locations ?? DEFAULT_PIPELINE_CONFIG.locations,
        sectors: body.sectors ?? DEFAULT_PIPELINE_CONFIG.sectors,
        max_results: body.max_results ?? DEFAULT_PIPELINE_CONFIG.max_results,
      }
    }
  } catch {
    // No body or invalid JSON — use default config
  }

  console.log('[Pipeline] Starting daily pipeline run with config:', JSON.stringify(runConfig))

  const unipileConfigured = !!(
    process.env.UNIPILE_DSN &&
    process.env.UNIPILE_API_KEY &&
    process.env.UNIPILE_ACCOUNT_ID
  )

  // Accept workspaceId from body (cron) or from auth (manual)
  let workspaceId: string
  let bodyWorkspaceId: string | null = null
  try {
    const raw = await req.clone().json()
    if (raw?.workspaceId) bodyWorkspaceId = raw.workspaceId
  } catch {}
  if (bodyWorkspaceId && req.headers.get('x-cron-secret') === process.env.CRON_SECRET) {
    workspaceId = bodyWorkspaceId
  } else {
    workspaceId = await requireWorkspaceId()
  }

  // Card-less trial: an ended-trial workspace cannot run the pipeline.
  const trialGate = await assertWorkspaceActive(workspaceId)
  if (trialGate) return trialGate

  // ── Clean previous pipeline data before fresh insert ──────────────────────
  console.log('[Pipeline] Deleting previous PIPELINE data...')
  await prisma.signal.deleteMany({
    where: { lead: { source: LeadSource.PIPELINE, workspace_id: workspaceId } },
  })
  const deletedLeads = await prisma.lead.deleteMany({
    where: { source: LeadSource.PIPELINE, workspace_id: workspaceId },
  })
  console.log(`[Pipeline] Deleted ${deletedLeads.count} previous PIPELINE leads`)

  // Create pipeline run record
  const pipelineRun = await prisma.pipelineRun.create({
    data: { workspace_id: workspaceId, status: 'running' },
  })

  let leadsCreated = 0
  let signalsCreated = 0
  let jobsProcessed = 0

  try {
    if (!unipileConfigured) {
      console.warn('[Pipeline] Unipile not configured — skipping LinkedIn jobs search')
    }

    // Search LinkedIn jobs via Unipile for each job title
    const allJobs: UnipileJobResult[] = []
    const maxPerSearch = Math.max(1, Math.ceil(runConfig.max_results / runConfig.job_titles.length))

    for (const title of runConfig.job_titles) {
      if (allJobs.length >= runConfig.max_results) break

      const remaining = runConfig.max_results - allJobs.length
      const jobs = await searchLinkedInJobs(title, Math.min(maxPerSearch, remaining))
      allJobs.push(...jobs)

      // Small delay between searches to respect rate limits
      if (runConfig.job_titles.indexOf(title) < runConfig.job_titles.length - 1) {
        await new Promise((r) => setTimeout(r, 1000))
      }
    }

    // Trim to max_results
    const jobs = allJobs.slice(0, runConfig.max_results)
    console.log(`[Pipeline] Total jobs found: ${jobs.length}`)

    jobsProcessed = jobs.length

    const linkedInLeads = processLinkedInJobs(jobs)
    console.log(`[Pipeline] ${linkedInLeads.length} leads from LinkedIn Jobs`)

    const allLeads: ProcessedLead[] = linkedInLeads

    // Deduplicate by domain, then by company name
    const deduped = deduplicateLeads(allLeads)
    console.log(`[Pipeline] After dedup — ${deduped.length} unique leads to insert`)

    // Fresh inserts — previous data already wiped above
    for (const lead of deduped) {
      const firmographics = {
        company_name: lead.company_name,
        domain: lead.domain,
        country: lead.country,
        industry: lead.industry,
        employee_count: lead.employee_count,
      }
      const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
        firmographics,
        'UNIPILE_LINKEDIN',
      )
      const newLead = await prisma.lead.create({
        data: {
          workspace_id: workspaceId,
          ...seededFields,
          ...firmographics,
          global_company_id,
          icp_score: lead.icp_score,
          timing_score: lead.timing_score,
          ai_summary: lead.ai_summary,
          status: 'discovered',
          source: LeadSource.PIPELINE,
          crm_status: null,
        },
      })

      for (const signal of lead.signals) {
        await prisma.signal.create({
          data: {
            lead_id: newLead.id,
            type: signal.type,
            title: signal.title,
            description: signal.description,
            source_url: signal.source_url,
          },
        })
        signalsCreated++
      }
      leadsCreated++
    }

    console.log(`[Pipeline] Done — ${leadsCreated} created, ${signalsCreated} signals`)

    // Mark pipeline run as success
    await prisma.pipelineRun.update({
      where: { id: pipelineRun.id },
      data: {
        status: 'success',
        finished_at: new Date(),
        leads_created: leadsCreated,
        leads_updated: 0,
        signals_created: signalsCreated,
        jobs_processed: jobsProcessed,
      },
    })

    return NextResponse.json({
      success: true,
      leadsCreated,
      leadsUpdated: 0,
      jobsProcessed,
      unipileConfigured,
    })
  } catch (error) {
    logError('pipeline-daily', error)
    const message = error instanceof Error ? error.message : 'Unknown error'

    await prisma.pipelineRun.update({
      where: { id: pipelineRun.id },
      data: {
        status: 'error',
        finished_at: new Date(),
        leads_created: leadsCreated,
        leads_updated: 0,
        signals_created: signalsCreated,
        jobs_processed: jobsProcessed,
        error_message: message,
      },
    })

    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

function deduplicateLeads(leads: ProcessedLead[]): ProcessedLead[] {
  const byDomain = new Map<string, ProcessedLead>()
  const byName = new Map<string, ProcessedLead>()
  const result: ProcessedLead[] = []

  for (const lead of leads) {
    const domainKey = lead.domain?.toLowerCase().trim()
    const nameKey = lead.company_name.toLowerCase().trim()

    if (domainKey && byDomain.has(domainKey)) {
      const existing = byDomain.get(domainKey)!
      existing.signals.push(...lead.signals)
      continue
    }

    if (byName.has(nameKey)) {
      const existing = byName.get(nameKey)!
      existing.signals.push(...lead.signals)
      continue
    }

    if (domainKey) byDomain.set(domainKey, lead)
    byName.set(nameKey, lead)
    result.push(lead)
  }

  return result
}
