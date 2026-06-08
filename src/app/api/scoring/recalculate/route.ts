import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { buildSuccessProfile, computeSimilarityScore } from '@/lib/learning'
import { requireWorkspaceId } from '@/lib/auth'

export async function POST() {
  try {
    const workspaceId = await requireWorkspaceId()

    const profile = await buildSuccessProfile(workspaceId)

    const leads = await prisma.lead.findMany({
      where: { workspace_id: workspaceId, status: 'discovered' },
      include: { signals: true },
    })

    let updated = 0
    for (const lead of leads) {
      const score = computeSimilarityScore(lead, profile)
      await prisma.lead.update({
        where: { id: lead.id },
        data: { similarity_score: score },
      })
      updated++
    }

    return NextResponse.json({ success: true, updated, profile })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    console.error('[Recalculate]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
