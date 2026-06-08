import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { computeFollowUpDecision } from '@/lib/follow-up-engine'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'

export async function POST() {
  try {
    const workspaceId = await requireWorkspaceId()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const leads = await prisma.lead.findMany({
      where: {
        status: { in: ['contacted', 'following_up'] },
        workspace_id: workspaceId,
      },
      include: {
        signals: true,
        actions: { orderBy: { created_at: 'desc' }, take: 1 },
      },
    })

    const now = new Date()
    const results = []

    for (const lead of leads) {
      const lastAction = lead.actions[0]
      const lastActionDate = lastAction?.created_at ?? lead.updated_at
      const daysSinceLastAction = Math.floor(
        (now.getTime() - lastActionDate.getTime()) / (1000 * 60 * 60 * 24),
      )

      const decision = computeFollowUpDecision({
        followUpCount: lead.follow_up_count,
        daysSinceLastAction,
        status: lead.status,
        hasSignals: lead.signals.length > 0,
      })

      const nextFollowUpAt = new Date(now)
      nextFollowUpAt.setDate(now.getDate() + decision.recommendedDelay - daysSinceLastAction)

      await prisma.lead.update({
        where: { id: lead.id },
        data: {
          next_follow_up_at: nextFollowUpAt,
          follow_up_urgency: decision.urgency,
          suggested_approach: decision.suggestedApproach,
        },
      })

      results.push({ id: lead.id, company_name: lead.company_name, decision })
    }

    return NextResponse.json({ success: true, computed: results.length, results })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    console.error('[Follow-up Compute]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
