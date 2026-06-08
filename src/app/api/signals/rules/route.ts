import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { SIGNAL_RULE_TEMPLATES } from '@/lib/signals/templates'
import { buildCustomRssUrl } from '@/lib/signals/custom-rss-builder'
import { rebuildRoutingForWorkspace } from '@/lib/signals/routing-manager'
import type { CustomParams } from '@/lib/signals/types'
import type {
  DetectedSignalType,
  SignalSource,
  SignalRuleMode,
  SignalFrequency,
} from '@prisma/client'

// GET — list all signal rules of the current workspace
export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const rules = await prisma.signalRule.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { detectedSignals: true } },
      },
    })
    return NextResponse.json({ success: true, rules })
  } catch (error) {
    logError('signal-rules-list', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

const createRuleSchema = z.object({
  templateId: z.string().optional(),
  name: z.string().min(1).max(255).optional(),
  description: z.string().max(1000).nullish(),
  mode: z.enum(['SURVEILLANCE', 'DISCOVERY']).optional(),
  signalType: z
    .enum([
      'FUNDING',
      'HIRING_KEY_ROLE',
      'NEW_EXECUTIVE',
      'EXPANSION_SIGNAL',
      'MERGER_ACQUISITION',
      'JOB_CHANGE',
      'CUSTOM',
      'DATA_BREACH',
      'REGULATORY_SANCTION',
      'PROFIT_WARNING',
      'PARTNERSHIP',
      'PUBLIC_TENDER',
    ])
    .optional(),
  sourceType: z.enum(['GOOGLE_NEWS_RSS', 'UNIPILE', 'TENDER_API']).optional(),
  parameters: z.record(z.string(), z.unknown()).optional(),
  icpFilter: z.record(z.string(), z.unknown()).nullish(),
  scoreWeight: z.number().int().min(1).max(100).optional(),
  frequency: z.enum(['EVERY_6H', 'DAILY', 'WEEKLY']).optional(),
  notifyUser: z.boolean().optional(),
})

// POST — create a new signal rule (from template or custom)
export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const raw = await req.json()
    const parsed = createRuleSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 },
      )
    }
    const input = parsed.data

    // Merge template + overrides
    let base: {
      name: string
      description?: string | null
      mode: SignalRuleMode
      signalType: DetectedSignalType
      sourceType: SignalSource
      parameters: Record<string, unknown>
      scoreWeight: number
      frequency: SignalFrequency
    }

    if (input.templateId) {
      const template = SIGNAL_RULE_TEMPLATES.find((t) => t.id === input.templateId)
      if (!template) {
        return NextResponse.json({ success: false, error: 'Template introuvable' }, { status: 404 })
      }
      base = {
        name: input.name ?? template.name,
        description: input.description ?? template.description,
        mode: template.mode,
        signalType: template.signalType,
        sourceType: template.sourceType,
        parameters: { ...template.defaultParameters, ...(input.parameters ?? {}) },
        scoreWeight: input.scoreWeight ?? template.scoreWeight,
        frequency: input.frequency ?? template.frequency,
      }
    } else {
      if (!input.name || !input.signalType || !input.sourceType || !input.mode) {
        return NextResponse.json(
          { success: false, error: 'name, signalType, sourceType et mode requis sans templateId' },
          { status: 400 },
        )
      }
      base = {
        name: input.name,
        description: input.description ?? null,
        mode: input.mode,
        signalType: input.signalType,
        sourceType: input.sourceType,
        parameters: input.parameters ?? {},
        scoreWeight: input.scoreWeight ?? 20,
        frequency: input.frequency ?? 'DAILY',
      }
    }

    // CUSTOM: enforce one-per-workspace limit + generate RSS URL
    let generatedRssUrl: string | null = null
    if (base.signalType === 'CUSTOM') {
      const existing = await prisma.signalRule.findFirst({
        where: { workspaceId, signalType: 'CUSTOM', isActive: true },
        select: { id: true },
      })
      if (existing) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Une seule règle CUSTOM active est autorisée par workspace. Supprime ou désactive l'existante d'abord.",
          },
          { status: 409 },
        )
      }
      try {
        generatedRssUrl = buildCustomRssUrl(base.parameters as unknown as CustomParams)
      } catch (e) {
        return NextResponse.json(
          { success: false, error: e instanceof Error ? e.message : 'Paramètres CUSTOM invalides' },
          { status: 400 },
        )
      }
    }

    const rule = await prisma.signalRule.create({
      data: {
        workspaceId,
        name: base.name,
        description: base.description,
        mode: base.mode,
        signalType: base.signalType,
        sourceType: base.sourceType,
        parameters: base.parameters as object,
        icpFilter: (input.icpFilter ?? undefined) as object | undefined,
        scoreWeight: base.scoreWeight,
        frequency: base.frequency,
        generatedRssUrl,
        notifyUser: input.notifyUser ?? true,
      },
    })

    await rebuildRoutingForWorkspace(workspaceId)

    return NextResponse.json({ success: true, rule })
  } catch (error) {
    logError('signal-rules-create', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
