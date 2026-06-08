import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import Anthropic from '@anthropic-ai/sdk'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import { getFirmographics } from '@/lib/global-companies/read-helpers'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

export const maxDuration = 30

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const lead = await prisma.lead.findUnique({
      where: { id },
      include: { signals: true, global_company: true },
    })
    if (!lead)
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })

    const firm = getFirmographics(lead)

    // Fetch workspace profile for dynamic ICP criteria
    const workspaceId = await requireWorkspaceId()

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['icp-rescore'])
    if (denied) return denied

    const profile = await prisma.workspaceProfile.findFirst({
      where: { workspace_id: workspaceId },
    })

    // Build ICP context from profile or fallback to generic
    const icpContext =
      profile?.description || profile?.value_prop
        ? `PROFIL DE TON ENTREPRISE :
${profile.company_name ? `Entreprise : ${profile.company_name}` : ''}
${profile.description ? `Ce que tu fais : ${profile.description}` : ''}
${profile.value_prop ? `Proposition de valeur : ${profile.value_prop}` : ''}

Score cette entreprise en fonction de sa compatibilité avec TON offre. Un bon prospect est une entreprise qui pourrait bénéficier de tes services/produits.`
        : `Score cette entreprise en fonction de sa compatibilité avec un profil client idéal B2B générique.`

    const client = new Anthropic()
    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 200,
      system: `Tu es un assistant de scoring B2B.

${icpContext}

Calcule deux scores de 0 à 100 :
- icp_score : à quel point cette entreprise correspond au profil client idéal de l'utilisateur
- timing_score : à quel point le timing est bon pour les contacter (basé sur les signaux récents)

Retourne UNIQUEMENT du JSON : { "icp_score": 72, "timing_score": 55 }`,
      messages: [
        {
          role: 'user',
          content: `Score cette entreprise :
Nom : ${firm.company_name}
Secteur : ${firm.industry || 'inconnu'}
Pays : ${firm.country || 'inconnu'}
Employés : ${firm.employee_count || 'inconnu'}
Domaine : ${firm.domain || 'inconnu'}
Résumé IA : ${lead.ai_summary || 'aucun'}
Signaux : ${lead.signals.length > 0 ? lead.signals.map((s) => `${s.type}: ${s.title}`).join(', ') : 'aucun signal'}`,
        },
      ],
    })
    await recordClaudeCall(workspaceId, 'lead-icp-score', response)

    const text = response.content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((b: any) => b.type === 'text')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text)
      .join('')

    const start = text.indexOf('{')
    const end = text.lastIndexOf('}')
    if (start === -1 || end === -1) {
      return NextResponse.json({ success: false, error: 'Réponse IA invalide' }, { status: 500 })
    }

    const parsed = JSON.parse(text.slice(start, end + 1))
    const icpScore = Math.min(100, Math.max(0, Number(parsed.icp_score) || 0))
    const timingScore = Math.min(100, Math.max(0, Number(parsed.timing_score) || 0))

    await prisma.lead.update({
      where: { id },
      data: {
        icp_score: icpScore,
        timing_score: timingScore,
        has_icp_score: true,
        last_scored_at: new Date(),
      },
    })

    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['icp-rescore'], 'icp-rescore')

    return NextResponse.json({
      success: true,
      icp_score: icpScore,
      timing_score: timingScore,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    logError('generate-icp-score', error)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
