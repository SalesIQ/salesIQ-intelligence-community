import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import Anthropic from '@anthropic-ai/sdk'
import { getFirmographics } from '@/lib/global-companies/read-helpers'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'
import { logError } from '@/lib/logger'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

/**
 * Generate a short LinkedIn message body for an ad-hoc send from the contact
 * card. Mirrors `/api/leads/[id]/generate-message` but tuned for LinkedIn:
 * shorter (LinkedIn surfaces ~3 lines in the inbox preview), no subject,
 * less formal opening, no signature.
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId } = await requireUser()

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-message'])
    if (denied) return denied

    const { id } = await params
    const body = (await req.json().catch(() => ({}))) as {
      userContext?: string
      userObjective?: string
    }

    const contact = await prisma.contact.findFirst({
      where: { id, workspace_id: workspaceId },
      select: {
        id: true,
        full_name: true,
        job_title: true,
        department: true,
        lead_id: true,
      },
    })
    if (!contact) {
      return NextResponse.json({ success: false, error: 'Contact introuvable' }, { status: 404 })
    }

    const [lead, profile] = await Promise.all([
      contact.lead_id
        ? prisma.lead.findUnique({
            where: { id: contact.lead_id },
            include: { signals: true, global_company: true },
          })
        : Promise.resolve(null),
      prisma.workspaceProfile.findFirst({ where: { workspace_id: workspaceId } }),
    ])

    const firm = lead ? getFirmographics(lead) : null
    const signalsList = lead?.signals.map((s) => `- ${s.type}: ${s.title}`).join('\n') || '—'
    const contextBlock = body.userContext?.trim()
      ? `\nContexte personnel fourni par l'utilisateur (à reprendre tel quel, sans inventer) : ${body.userContext.trim()}`
      : ''
    const objectiveBlock = body.userObjective?.trim()
      ? `\nObjectif du message (le mini-CTA final propose cet objectif) : ${body.userObjective.trim()}`
      : ''

    const senderParts: string[] = []
    if (profile?.company_name) senderParts.push(`Tu représentes ${profile.company_name}.`)
    if (profile?.description) senderParts.push(`Ce que tu fais : ${profile.description}`)
    if (profile?.value_prop) senderParts.push(`Proposition de valeur : ${profile.value_prop}`)
    if (profile?.tone) senderParts.push(`Ton souhaité : ${profile.tone}`)
    if (profile?.avoid_words) senderParts.push(`Mots à éviter : ${profile.avoid_words}`)
    const senderContext =
      senderParts.length > 0 ? senderParts.join('\n') : 'Tu es un expert en prospection B2B.'

    const firstName = (contact.full_name || '').split(' ')[0] || '[prénom]'

    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 220,
      system: `${senderContext}

Génère un message LinkedIn court (max 4 phrases, idéalement 2-3 ; max 400 caractères au total). Format attendu :
1. "${firstName}," — pas de "Bonjour", LinkedIn est plus direct.
2. Une accroche ultra-courte qui montre que ce n'est pas un message générique (référence à un signal ou contexte).
3. Une phrase qui propose de la valeur.
4. Une question simple ou un CTA léger.

Pas de signature à la fin (LinkedIn affiche déjà ton nom).
Interdictions strictes :
- Pas de tiret long (—)
- Pas de "j'espère que tu vas bien", "ravi de te contacter", "je me permets"
- Pas de "solutions innovantes", "à ce titre", "dans ce contexte"
- Chaque phrase doit être courte (max 18 mots)

Réponds UNIQUEMENT le corps du message, rien d'autre.`,
      messages: [
        {
          role: 'user',
          content: lead
            ? `Destinataire : ${contact.full_name || 'contact'}, ${contact.job_title || 'role inconnu'} chez ${firm?.company_name || 'son entreprise'}.
Résumé entreprise : ${lead.ai_summary ?? '—'}
Signaux : ${signalsList}${contextBlock}${objectiveBlock}`
            : `Destinataire : ${contact.full_name || 'contact'}${contact.job_title ? `, ${contact.job_title}` : ''}.${contextBlock}${objectiveBlock}`,
        },
      ],
    })

    await recordClaudeCall(workspaceId, 'lead-message', response)
    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-message'], 'linkedin-message')

    const message = (response.content[0]?.type === 'text' ? response.content[0].text : '').trim()
    const tokensUsed = response.usage.output_tokens
    return NextResponse.json({ success: true, message, tokensUsed })
  } catch (error) {
    logError('contact.generate-linkedin-message', error)
    const msg = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
