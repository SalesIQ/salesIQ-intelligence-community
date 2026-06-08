import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { seedDefaultStages } from '@/lib/seed-pipeline'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    console.log('[pipeline-stages] GET called')

    await seedDefaultStages(workspaceId)

    const stages = await prisma.pipelineStage.findMany({
      where: { workspace_id: workspaceId },
      orderBy: { order: 'asc' },
    })

    console.log('[pipeline-stages] Found:', stages.length)

    return NextResponse.json({ stages })
  } catch (error) {
    console.error('[pipeline-stages] Error:', error instanceof Error ? error.message : error)
    return NextResponse.json({
      stages: [],
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { name, color, probability } = await req.json()
    const maxOrder = await prisma.pipelineStage.count({ where: { workspace_id: workspaceId } })
    const stage = await prisma.pipelineStage.create({
      data: {
        workspace_id: workspaceId,
        name,
        color: color || '#6366f1',
        probability: probability ?? 0,
        order: maxOrder + 1,
      },
    })
    return NextResponse.json({ stage })
  } catch (error) {
    console.error('[pipeline-stages] POST Error:', error instanceof Error ? error.message : error)
    return NextResponse.json({ error: 'Erreur création' }, { status: 500 })
  }
}
