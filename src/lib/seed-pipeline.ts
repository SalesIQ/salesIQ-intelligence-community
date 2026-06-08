import { prisma } from '@/lib/prisma'

export async function seedDefaultStages(workspaceId: string) {
  try {
    const existing = await prisma.pipelineStage.count({
      where: { workspace_id: workspaceId },
    })
    if (existing > 0) return

    const stages = [
      { name: 'Prospect', order: 1, color: '#6366f1', probability: 10 },
      { name: 'Opportunité', order: 2, color: '#3b82f6', probability: 20 },
      { name: 'Qualification & Démo', order: 3, color: '#f59e0b', probability: 40 },
      { name: 'Proposition', order: 4, color: '#f97316', probability: 50 },
      { name: 'Négociation', order: 5, color: '#8b5cf6', probability: 80 },
      { name: 'Gagné', order: 6, color: '#10b981', probability: 100 },
    ]

    for (const stage of stages) {
      await prisma.pipelineStage.create({
        data: { ...stage, workspace_id: workspaceId },
      })
    }
    console.log(
      '[seed-pipeline] Created',
      stages.length,
      'default stages for workspace',
      workspaceId,
    )
  } catch (error) {
    console.error('[seed-pipeline] Error:', error instanceof Error ? error.message : error)
  }
}
