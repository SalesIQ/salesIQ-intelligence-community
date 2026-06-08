import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { getFirmographics } from '@/lib/global-companies/read-helpers'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
    const deal = await prisma.deal.findFirst({
      where: { id, workspace_id: workspaceId },
      include: {
        stage: true,
        lead: {
          include: {
            contacts: true,
            signals: { orderBy: { detected_at: 'desc' }, take: 5 },
            primary_contact: true,
            global_company: true,
          },
        },
        actions: { orderBy: { created_at: 'desc' } },
      },
    })
    if (!deal) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    // Calculate time in stage
    const daysInStage = Math.floor(
      (Date.now() - new Date(deal.stage_entered_at).getTime()) / (1000 * 60 * 60 * 24),
    )

    // Calculate engagement score from cadence executions (if lead exists)
    let engagementScore: 'cold' | 'hot' = 'cold'
    if (deal.lead_id) {
      const executions = await prisma.cadenceExecution.findMany({
        where: { contact: { lead_id: deal.lead_id }, status: { in: ['sent', 'replied'] } },
        select: { status: true, replied_at: true },
      })
      const replies = executions.filter((e) => e.status === 'replied').length
      if (replies > 0) engagementScore = 'hot'
    }

    // Map firmographic fields from GlobalCompany when available
    let mappedDeal = deal
    if (deal.lead) {
      const firm = getFirmographics(deal.lead)
      mappedDeal = {
        ...deal,
        lead: {
          ...deal.lead,
          company_name: firm.company_name,
          country: firm.country,
          industry: firm.industry,
        },
      }
    }

    return NextResponse.json({ deal: mappedDeal, daysInStage, engagementScore })
  } catch (error) {
    logError('deal-get', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
    const body = await req.json()

    // Verify deal belongs to workspace
    const existing = await prisma.deal.findFirst({ where: { id, workspace_id: workspaceId } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })

    // If stage is changing, update stage_entered_at
    const stageData = body.stageId ? { stage_id: body.stageId, stage_entered_at: new Date() } : {}

    const deal = await prisma.deal.update({
      where: { id },
      data: {
        ...stageData,
        ...(body.name ? { name: body.name } : {}),
        ...(body.amount !== undefined ? { amount: body.amount } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
        ...(body.priority !== undefined ? { priority: body.priority } : {}),
        ...(body.owner !== undefined ? { owner: body.owner } : {}),
        ...(body.leadId !== undefined ? { lead_id: body.leadId || null } : {}),
        ...(body.closeDate !== undefined
          ? { close_date: body.closeDate ? new Date(body.closeDate) : null }
          : {}),
        ...(body.nextAction !== undefined ? { next_action: body.nextAction || null } : {}),
        ...(body.nextActionDate !== undefined
          ? { next_action_date: body.nextActionDate ? new Date(body.nextActionDate) : null }
          : {}),
        ...(body.blockingStatus !== undefined
          ? { blocking_status: body.blockingStatus || null }
          : {}),
        ...(body.dealSource !== undefined ? { deal_source: body.dealSource || null } : {}),
      },
      include: { stage: { select: { name: true } } },
    })

    if (body.stageId) {
      await prisma.dealAction.create({
        data: {
          deal_id: id,
          type: 'STAGE_CHANGED',
          title: `Déplacé vers ${deal.stage.name}`,
        },
      })
    }

    return NextResponse.json({ success: true, deal })
  } catch (error) {
    logError('deal-update', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
    const existing = await prisma.deal.findFirst({ where: { id, workspace_id: workspaceId } })
    if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    await prisma.deal.delete({ where: { id } })
    return NextResponse.json({ success: true })
  } catch (error) {
    logError('deal-delete', error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}
