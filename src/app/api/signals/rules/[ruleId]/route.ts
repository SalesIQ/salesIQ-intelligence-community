import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { buildCustomRssUrl } from '@/lib/signals/custom-rss-builder'
import { rebuildRoutingForWorkspace } from '@/lib/signals/routing-manager'
import type { CustomParams } from '@/lib/signals/types'

// GET — one rule
export async function GET(_req: NextRequest, { params }: { params: Promise<{ ruleId: string }> }) {
  try {
    const { ruleId } = await params
    const workspaceId = await requireWorkspaceId()
    const rule = await prisma.signalRule.findFirst({
      where: { id: ruleId, workspaceId },
      include: { _count: { select: { detectedSignals: true } } },
    })
    if (!rule) {
      return NextResponse.json({ success: false, error: 'Règle introuvable' }, { status: 404 })
    }
    return NextResponse.json({ success: true, rule })
  } catch (error) {
    logError('signal-rule-get', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

const patchSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).nullish(),
  isActive: z.boolean().optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
  icpFilter: z.record(z.string(), z.unknown()).nullish(),
  scoreWeight: z.number().int().min(1).max(100).optional(),
  frequency: z.enum(['EVERY_6H', 'DAILY', 'WEEKLY']).optional(),
  notifyUser: z.boolean().optional(),
})

// PATCH — update
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ ruleId: string }> }) {
  try {
    const { ruleId } = await params
    const workspaceId = await requireWorkspaceId()
    const raw = await req.json()
    const parsed = patchSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 },
      )
    }

    const existing = await prisma.signalRule.findFirst({
      where: { id: ruleId, workspaceId },
    })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Règle introuvable' }, { status: 404 })
    }

    const data: Record<string, unknown> = { ...parsed.data }

    // If CUSTOM and parameters changed → regenerate RSS URL
    if (existing.signalType === 'CUSTOM' && parsed.data.parameters) {
      try {
        data.generatedRssUrl = buildCustomRssUrl(parsed.data.parameters as unknown as CustomParams)
      } catch (e) {
        return NextResponse.json(
          { success: false, error: e instanceof Error ? e.message : 'Paramètres CUSTOM invalides' },
          { status: 400 },
        )
      }
    }

    const rule = await prisma.signalRule.update({
      where: { id: ruleId },
      data,
    })

    await rebuildRoutingForWorkspace(workspaceId)

    return NextResponse.json({ success: true, rule })
  } catch (error) {
    logError('signal-rule-patch', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

// DELETE — hard delete
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ ruleId: string }> },
) {
  try {
    const { ruleId } = await params
    const workspaceId = await requireWorkspaceId()
    const existing = await prisma.signalRule.findFirst({
      where: { id: ruleId, workspaceId },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Règle introuvable' }, { status: 404 })
    }
    await prisma.signalRule.delete({ where: { id: ruleId } })
    await rebuildRoutingForWorkspace(workspaceId)
    return NextResponse.json({ success: true })
  } catch (error) {
    logError('signal-rule-delete', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
