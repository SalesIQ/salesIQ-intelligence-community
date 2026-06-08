import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import Anthropic from '@anthropic-ai/sdk'
import { getFirmographics } from '@/lib/global-companies/read-helpers'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params

    const lead = await prisma.lead.findUnique({
      where: { id },
      include: { signals: true, contacts: true, global_company: true },
    })

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    const firm = getFirmographics(lead)

    // Idempotency — already contacted
    if (lead.status !== 'discovered') {
      return NextResponse.json({
        success: true,
        ai_suggestion: null,
        already_contacted: true,
      })
    }

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['contact-message'])
    if (denied) return denied

    // 1. Update lead status
    await prisma.lead.update({
      where: { id },
      data: {
        status: 'contacted',
        updated_at: new Date(),
      },
    })

    // 3. Generate Claude outreach suggestion
    const signalsSummary = lead.signals.map((s) => `- ${s.type}: ${s.title}`).join('\n')

    const message = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 500,
      messages: [
        {
          role: 'user',
          content: `Génère un message d'accroche court (3-4 phrases max) pour contacter ${firm.company_name}. Base-toi sur ces signaux :\n${signalsSummary || 'Aucun signal spécifique'}\n\nContexte : ${lead.ai_summary ?? 'Entreprise B2B'}\nSecteur : ${firm.industry ?? 'inconnu'}, ${firm.employee_count ? `${firm.employee_count} employés` : 'taille inconnue'}.\n\nTon style : direct, sans fioriture, orienté valeur business. Ne commence pas par "Bonjour".`,
        },
      ],
    })
    await recordClaudeCall(workspaceId, 'lead-contact-message', message)
    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['contact-message'], 'contact-message')

    const aiSuggestion = message.content[0]?.type === 'text' ? message.content[0].text : null

    // 3. Save action
    await prisma.leadAction.create({
      data: {
        lead_id: id,
        type: 'CONTACTED',
        title: 'Contacted',
        description: aiSuggestion ?? undefined,
      },
    })

    return NextResponse.json({ success: true, ai_suggestion: aiSuggestion })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    console.error('[Contact API]', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
