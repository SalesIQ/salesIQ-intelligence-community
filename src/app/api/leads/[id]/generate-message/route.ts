import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import Anthropic from '@anthropic-ai/sdk'
import { getFirmographics } from '@/lib/global-companies/read-helpers'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId, workspaceId } = await requireUser()

    const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-message'])
    if (denied) return denied

    const { id } = await params
    const body = (await req.json()) as {
      approach: string
      contact?: { fullName: string; jobTitle: string; department: string }
      userContext?: string
      userObjective?: string
    }
    const { approach, contact, userContext, userObjective } = body

    const [lead, profile] = await Promise.all([
      prisma.lead.findUnique({
        where: { id },
        include: {
          signals: true,
          actions: { orderBy: { created_at: 'desc' }, take: 5 },
          global_company: true,
        },
      }),
      prisma.workspaceProfile.findFirst({ where: { workspace_id: workspaceId } }),
    ])

    if (!lead) {
      return NextResponse.json({ success: false, error: 'Lead introuvable' }, { status: 404 })
    }

    const firm = getFirmographics(lead)
    const signalsList = lead.signals.map((s) => `- ${s.type}: ${s.title}`).join('\n') || '—'
    const personaHint = lead.target_persona ? `\nCible recommandee : ${lead.target_persona}` : ''
    const contextBlock = userContext?.trim()
      ? `\nContexte personnel fourni par l'utilisateur (IMPORTANT — utilise-le pour ecrire une phrase de contexte apres le "Bonjour [prenom]") : ${userContext.trim()}`
      : ''
    const objectiveBlock = userObjective?.trim()
      ? `\nObjectif du message (IMPORTANT — le call-to-action final doit proposer cet objectif) : ${userObjective.trim()}`
      : ''

    // Build sender context from workspace profile
    const senderParts: string[] = []
    if (profile?.company_name) senderParts.push(`Tu representes ${profile.company_name}.`)
    if (profile?.description) senderParts.push(`Ce que tu fais : ${profile.description}`)
    if (profile?.value_prop) senderParts.push(`Proposition de valeur : ${profile.value_prop}`)
    if (profile?.tone) senderParts.push(`Ton souhaite : ${profile.tone}`)
    if (profile?.avoid_words) senderParts.push(`Mots a eviter : ${profile.avoid_words}`)
    const senderContext =
      senderParts.length > 0 ? senderParts.join('\n') : 'Tu es un expert en prospection B2B.'

    const firstName = contact ? contact.fullName.split(' ')[0] : null

    let stepNum = 1
    const structureSteps: string[] = []
    structureSteps.push(`${stepNum++}. "Bonjour ${firstName || '[prenom]'},"`)
    if (userContext?.trim()) {
      structureSteps.push(
        `${stepNum++}. Une TRES courte reference au contexte (max 10 mots). Reprends les mots exacts du contexte fourni, N'INVENTE RIEN, N'AJOUTE RIEN, ne suppose pas ce qui s'est passe. Exemple : si le contexte dit "ensemble aux Assises de Monaco" ecris juste "Suite a notre croisement aux Assises de Monaco."`,
      )
    }
    structureSteps.push(`${stepNum++}. 2 a 3 phrases courtes orientees valeur business`)
    if (userObjective?.trim()) {
      structureSteps.push(
        `${stepNum++}. Un call-to-action qui propose naturellement : ${userObjective.trim()}. NE mentionne PAS le mot "${userObjective.trim()}" comme accroche ou sujet — c'est ce que tu PROPOSES, pas ce dont tu parles.`,
      )
    } else {
      structureSteps.push(`${stepNum++}. Une question pour proposer un echange (optionnel)`)
    }

    const response = await client.messages.create({
      model: 'claude-sonnet-4-6',
      max_tokens: 300,
      system: `${senderContext}
Genere un email de prospection court et naturel.

Structure exacte :
${structureSteps.join('\n')}

Termine par "Cordialement," uniquement. NE GENERE PAS de signature apres (pas de nom, "L'equipe X", etc). La signature est ajoutee automatiquement par le systeme.

Interdictions strictes :
- Pas de tiret long (—)
- Pas de suppositions sur ce qui s'est passe ou dit
- Pas de "j'espere que", "ravi d'avoir pu", "je me permets"
- Pas de "solutions innovantes", "dans ce contexte", "a ce titre"
- Chaque phrase doit etre courte (max 20 mots)

Respecte le ton defini ci-dessus.

Genere aussi un objet d'email court (max 6 mots).

Reponds UNIQUEMENT dans ce format :
OBJET: [objet]
---
[corps du message]`,
      messages: [
        {
          role: 'user',
          content: contact
            ? `Genere un email pour ${contact.fullName}, ${contact.jobTitle} chez ${firm.company_name}.
Contexte entreprise : ${lead.ai_summary ?? '—'}
Signaux : ${signalsList}${personaHint}${contextBlock}${objectiveBlock}
Approche : ${approach}

Adresse-toi directement a ${contact.fullName} (prenom: ${firstName}) en tenant compte de son role de ${contact.jobTitle}.`
            : `Entreprise : ${firm.company_name}
Secteur : ${firm.industry ?? '—'}
Signaux detectes :
${signalsList}
Resume IA : ${lead.ai_summary ?? '—'}${personaHint}${contextBlock}${objectiveBlock}
Approche : ${approach}
Nombre de relances precedentes : ${lead.follow_up_count}`,
        },
      ],
    })

    await recordClaudeCall(workspaceId, 'lead-message', response)
    await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['lead-message'], 'lead-message')

    const rawText = response.content[0]?.type === 'text' ? response.content[0].text : ''
    const tokensUsed = response.usage.output_tokens

    // Parse subject and body from response
    let subject = ''
    let message = rawText

    if (rawText.includes('OBJET:') && rawText.includes('---')) {
      const parts = rawText.split('---')
      subject = parts[0].replace('OBJET:', '').trim()
      message = parts.slice(1).join('---').trim()
    }

    await prisma.leadAction.create({
      data: {
        lead_id: id,
        user_id: userId,
        type: 'GENERATED_MESSAGE',
        title: approach,
        description: message,
      },
    })

    return NextResponse.json({ success: true, message, subject, tokensUsed })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Erreur inconnue'
    console.error('[Generate Message]', msg)
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
