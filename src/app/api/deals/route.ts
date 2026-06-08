import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { z } from 'zod'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const deals = await prisma.deal.findMany({
      where: { workspace_id: workspaceId },
      include: {
        lead: {
          select: {
            id: true,
            company_name: true,
            primary_contact_id: true,
            primary_contact: { select: { full_name: true, email: true } },
          },
        },
        stage: { select: { id: true, name: true } },
      },
      orderBy: { created_at: 'desc' },
    })

    // Enrich with engagement scores
    const enriched = await Promise.all(
      deals.map(async (deal) => {
        let engagementScore: 'cold' | 'hot' = 'cold'
        if (deal.lead_id) {
          const executions = await prisma.cadenceExecution.findMany({
            where: { contact: { lead_id: deal.lead_id }, status: { in: ['sent', 'replied'] } },
            select: { status: true },
            take: 50,
          })
          const replies = executions.filter((e) => e.status === 'replied').length
          if (replies > 0) engagementScore = 'hot'
        }

        const daysInStage = Math.floor(
          (Date.now() - new Date(deal.stage_entered_at).getTime()) / (1000 * 60 * 60 * 24),
        )

        return { ...deal, engagementScore, daysInStage }
      }),
    )

    return NextResponse.json({ deals: enriched })
  } catch (error) {
    logError('deals-list', error)
    return NextResponse.json({ deals: [] }, { status: 500 })
  }
}

const dealSchema = z.object({
  name: z.string().min(1, 'Nom requis').max(255),
  stageId: z.string().min(1, 'Stage requis'),
  leadId: z.string().optional().nullable(),
  amount: z.number().optional().nullable(),
  currency: z.string().max(10).optional(),
  closeDate: z.string().optional().nullable(),
  owner: z.string().max(255).optional().nullable(),
  priority: z.string().max(50).optional().nullable(),
  notes: z.string().max(5000).optional().nullable(),
  dealSource: z.string().max(100).optional().nullable(),
  nextAction: z.string().max(500).optional().nullable(),
  nextActionDate: z.string().optional().nullable(),
})

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const raw = await req.json()
    const parsed = dealSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
    }
    const body = parsed.data

    const deal = await prisma.deal.create({
      data: {
        workspace_id: workspaceId,
        name: body.name.trim(),
        stage_id: body.stageId,
        lead_id: body.leadId || null,
        amount: body.amount || null,
        currency: body.currency || 'CHF',
        close_date: body.closeDate ? new Date(body.closeDate) : null,
        owner: body.owner || null,
        priority: body.priority || null,
        notes: body.notes || null,
        deal_source: body.dealSource || null,
        next_action: body.nextAction || null,
        next_action_date: body.nextActionDate ? new Date(body.nextActionDate) : null,
      },
      include: {
        lead: { select: { id: true, company_name: true } },
        stage: { select: { id: true, name: true } },
      },
    })

    await prisma.dealAction.create({
      data: {
        deal_id: deal.id,
        type: 'STAGE_CHANGED',
        title: `Transaction créée dans ${deal.stage.name}`,
      },
    })

    return NextResponse.json({ success: true, deal })
  } catch (error) {
    logError('deals-create', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
