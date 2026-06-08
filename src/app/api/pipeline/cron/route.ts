import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { DEFAULT_PIPELINE_CONFIG } from '@/lib/pipeline-config-defaults'
import { getWorkspaceAccess } from '@/lib/billing/trial'

/**
 * GET /api/pipeline/cron
 * Called by Vercel cron at 06:00 UTC every day (see vercel.json).
 * Authenticated via CRON_SECRET header to prevent unauthorized triggers.
 * Runs pipeline for ALL active workspaces.
 */
export async function GET(req: NextRequest) {
  const secret = req.headers.get('authorization')?.replace('Bearer ', '')

  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  // Get all active workspaces
  const workspaces = await prisma.workspace.findMany({
    where: { is_active: true },
    select: { id: true },
  })

  const results = []

  for (const ws of workspaces) {
    const workspaceId = ws.id

    // Card-less trial: skip workspaces whose trial has ended (or unsubscribed).
    const access = await getWorkspaceAccess(workspaceId)
    if (!access.productive) {
      results.push({ workspaceId, skipped: 'trial_ended' })
      continue
    }

    const savedConfig = await prisma.pipelineConfig.findUnique({
      where: { workspace_id: workspaceId },
    })

    const config = savedConfig
      ? {
          signal_types: savedConfig.signal_types,
          job_titles: savedConfig.job_titles,
          locations: savedConfig.locations,
          sectors: savedConfig.sectors,
        }
      : { ...DEFAULT_PIPELINE_CONFIG }

    console.log(`[Cron] Workspace ${workspaceId} — config:`, JSON.stringify(config))

    // Delegate to the daily pipeline handler with config + workspaceId
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? `https://${req.headers.get('host')}`
    try {
      const response = await fetch(`${baseUrl}/api/pipeline/daily`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-cron-secret': process.env.CRON_SECRET || '',
        },
        body: JSON.stringify({ ...config, workspaceId }),
      })
      const data = await response.json()
      results.push({ workspaceId, status: response.status, ...data })
    } catch (e) {
      results.push({ workspaceId, error: e instanceof Error ? e.message : 'Error' })
    }
  }

  return NextResponse.json({ success: true, workspaces: results })
}
