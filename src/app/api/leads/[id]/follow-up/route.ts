import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { generateFollowUpSuggestion, parseTimingToDays } from '@/lib/learning'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params

    const lead = await prisma.lead.findUnique({
      where: { id },
      include: {
        signals: true,
        actions: { orderBy: { created_at: 'desc' } },
      },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    const suggestion = await generateFollowUpSuggestion(lead, lead.actions, workspaceId)

    const days = parseTimingToDays(suggestion.timing)
    const nextFollowUpAt = new Date()
    nextFollowUpAt.setDate(nextFollowUpAt.getDate() + days)

    await prisma.lead.update({
      where: { id },
      data: { next_follow_up_at: nextFollowUpAt },
    })

    await prisma.leadAction.create({
      data: {
        lead_id: id,
        type: 'FOLLOW_UP_SUGGESTION',
        title: 'Follow-up suggestion',
        description: `${suggestion.message}\n\n${suggestion.timing} — ${suggestion.reason}`,
      },
    })

    return NextResponse.json({ success: true, suggestion })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    console.error('[Follow-up]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
