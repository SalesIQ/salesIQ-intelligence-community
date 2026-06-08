import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { DEFAULT_PIPELINE_CONFIG } from '@/lib/pipeline-config-defaults'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const config = await prisma.pipelineConfig.findUnique({
      where: { workspace_id: workspaceId },
    })
    return NextResponse.json(config ?? { ...DEFAULT_PIPELINE_CONFIG, workspace_id: workspaceId })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const body = (await req.json()) as {
      signal_types?: string[]
      job_titles?: string[]
      locations?: string[]
      sectors?: string[]
      max_results?: number
    }

    const config = await prisma.pipelineConfig.upsert({
      where: { workspace_id: workspaceId },
      create: {
        workspace_id: workspaceId,
        signal_types: body.signal_types ?? DEFAULT_PIPELINE_CONFIG.signal_types,
        job_titles: body.job_titles ?? DEFAULT_PIPELINE_CONFIG.job_titles,
        locations: body.locations ?? DEFAULT_PIPELINE_CONFIG.locations,
        sectors: body.sectors ?? DEFAULT_PIPELINE_CONFIG.sectors,
        max_results: body.max_results ?? DEFAULT_PIPELINE_CONFIG.max_results,
      },
      update: {
        signal_types: body.signal_types ?? DEFAULT_PIPELINE_CONFIG.signal_types,
        job_titles: body.job_titles ?? DEFAULT_PIPELINE_CONFIG.job_titles,
        locations: body.locations ?? DEFAULT_PIPELINE_CONFIG.locations,
        sectors: body.sectors ?? DEFAULT_PIPELINE_CONFIG.sectors,
        max_results: body.max_results ?? DEFAULT_PIPELINE_CONFIG.max_results,
      },
    })

    return NextResponse.json(config)
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
