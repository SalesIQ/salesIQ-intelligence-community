import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { searchLinkedInJobs } from '@/lib/unipile'
import { prisma } from '@/lib/prisma'
import { LeadSource, SignalType } from '@prisma/client'
import { logError } from '@/lib/logger'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'

export const maxDuration = 30

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { keywords, mode, jobs, locationIds, industryIds } = (await req.json()) as {
      keywords?: string
      mode?: 'search' | 'import'
      jobs?: {
        title: string
        location: string
        company_name: string
        company_url: string | null
        company_id: string | null
        url: string
      }[]
      locationIds?: string[]
      industryIds?: string[]
    }

    // ── Import mode ────────────────────────────────────────────────────────
    if (mode === 'import' && jobs?.length) {
      const imported: string[] = []
      const duplicates: string[] = []

      for (const job of jobs) {
        if (!job.company_name) continue
        const existing = await prisma.lead.findFirst({
          where: { company_name: job.company_name, workspace_id: workspaceId },
        })
        if (existing) {
          duplicates.push(job.company_name)
          continue
        }

        const firmographics = {
          company_name: job.company_name,
          linkedin_company: job.company_url || null,
          linkedin_company_id: job.company_id || null,
        }
        const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
          firmographics,
          'UNIPILE_LINKEDIN',
        )
        const lead = await prisma.lead.create({
          data: {
            workspace_id: workspaceId,
            ...seededFields,
            ...firmographics,
            global_company_id,
            source: LeadSource.PIPELINE,
            status: 'discovered',
            crm_status: 'new',
          },
        })

        // Create HIRING signal from the job posting
        await prisma.signal.create({
          data: {
            lead_id: lead.id,
            type: SignalType.HIRING,
            title: `Recrute : ${job.title}`,
            description: job.location || null,
            source_url: job.url || null,
          },
        })

        imported.push(job.company_name)
      }

      return NextResponse.json({
        success: true,
        imported: imported.length,
        duplicates: duplicates.length,
      })
    }

    // ── Search mode ────────────────────────────────────────────────────────
    if (!keywords?.trim()) {
      return NextResponse.json({ error: 'Keywords requis' }, { status: 400 })
    }

    const results = await searchLinkedInJobs(keywords.trim(), 20, undefined, {
      locationIds: locationIds?.length ? locationIds : undefined,
      industryIds: industryIds?.length ? industryIds : undefined,
    })

    return NextResponse.json({
      success: true,
      jobs: results,
      total: results.length,
    })
  } catch (error) {
    logError('search-jobs', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
