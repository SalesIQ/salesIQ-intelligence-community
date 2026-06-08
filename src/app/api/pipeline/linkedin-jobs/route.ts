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
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'

export const maxDuration = 300 // 5 min — Vercel Pro

export async function POST(req: NextRequest) {
  let runConfig: Pick<PipelineRunConfig, 'job_titles' | 'locations'> = {
    job_titles: DEFAULT_PIPELINE_CONFIG.job_titles,
    locations: DEFAULT_PIPELINE_CONFIG.locations,
  }
  let maxResults = DEFAULT_PIPELINE_CONFIG.max_results

  try {
    const body = (await req.json().catch(() => ({}))) as Partial<PipelineRunConfig> & {
      maxResults?: number
    }
    if (body?.job_titles || body?.locations) {
      runConfig = {
        job_titles: body.job_titles ?? DEFAULT_PIPELINE_CONFIG.job_titles,
        locations: body.locations ?? DEFAULT_PIPELINE_CONFIG.locations,
      }
    }
    if (body?.maxResults) maxResults = body.maxResults
  } catch {
    // No body or invalid JSON — use default config
  }

  console.log(
    '[linkedin-jobs] Starting with job_titles:',
    runConfig.job_titles,
    '| maxResults:',
    maxResults,
  )

  try {
    const workspaceId = await requireWorkspaceId()

    // Clear previous LinkedIn jobs leads (HIRING only)
    const hiringLeads = await prisma.lead.findMany({
      where: {
        source: LeadSource.PIPELINE,
        workspace_id: workspaceId,
        signals: { some: { type: 'HIRING' } },
      },
      select: { id: true },
    })
    const hiringIds = hiringLeads.map((l) => l.id)
    if (hiringIds.length > 0) {
      await prisma.signal.deleteMany({ where: { lead_id: { in: hiringIds } } })
      await prisma.lead.deleteMany({ where: { id: { in: hiringIds } } })
    }

    // Search jobs via Unipile for each job title
    const allJobs: UnipileJobResult[] = []
    const maxPerSearch = Math.max(1, Math.ceil(maxResults / runConfig.job_titles.length))

    for (const title of runConfig.job_titles) {
      if (allJobs.length >= maxResults) break
      const remaining = maxResults - allJobs.length
      const jobs = await searchLinkedInJobs(title, Math.min(maxPerSearch, remaining))
      allJobs.push(...jobs)
      if (runConfig.job_titles.indexOf(title) < runConfig.job_titles.length - 1) {
        await new Promise((r) => setTimeout(r, 1000))
      }
    }

    const jobs = allJobs.slice(0, maxResults)
    console.log(`[linkedin-jobs] Found ${jobs.length} jobs via Unipile`)

    const linkedInLeads = processLinkedInJobs(jobs)
    const deduped = deduplicateLeads(linkedInLeads)
    let leadsCreated = 0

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
      }
      leadsCreated++
    }

    console.log(`[linkedin-jobs] Done — ${leadsCreated} leads from ${jobs.length} jobs`)
    return NextResponse.json({ success: true, leadsCreated, jobsScraped: jobs.length })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    logError('linkedin-jobs', error)
    return NextResponse.json({ success: false, error: message, leadsCreated: 0 }, { status: 500 })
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
      byDomain.get(domainKey)!.signals.push(...lead.signals)
      continue
    }
    if (byName.has(nameKey)) {
      byName.get(nameKey)!.signals.push(...lead.signals)
      continue
    }

    if (domainKey) byDomain.set(domainKey, lead)
    byName.set(nameKey, lead)
    result.push(lead)
  }

  return result
}
