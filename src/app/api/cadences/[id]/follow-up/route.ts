import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { getLinkedInConversation, sendLinkedInMessage, ConversationMessage } from '@/lib/unipile'
import { sendEmail } from '@/lib/email'
import { fetchFullEmailBody } from '@/lib/email-body'
import { requireUser } from '@/lib/auth'
import Anthropic from '@anthropic-ai/sdk'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

export const maxDuration = 30

/**
 * GET — Fetch conversation history + execution status for a contact in a cadence.
 * Query: ?contactId=xxx
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { userId, workspaceId } = await requireUser()
    const contactId = req.nextUrl.searchParams.get('contactId')
    if (!contactId) {
      return NextResponse.json({ success: false, error: 'contactId requis' }, { status: 400 })
    }

    // Verify cadence belongs to workspace
    const cadence = await prisma.cadence.findFirst({ where: { id, workspace_id: workspaceId } })
    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    // Get all executions for this contact in this cadence
    const executions = await prisma.cadenceExecution.findMany({
      where: { cadence_id: id, contact_id: contactId },
      include: { step: true },
      orderBy: { scheduled_at: 'asc' },
    })

    // Fetch conversation history from Unipile for each sent execution
    const allMessages: ConversationMessage[] = []
    const seenChats = new Set<string>()

    for (const exec of executions) {
      if (exec.status !== 'sent' && exec.status !== 'replied') continue

      const channel = exec.step.channel

      if (
        (channel === 'linkedin_message' || channel === 'linkedin_invite') &&
        exec.unipile_chat_id
      ) {
        if (seenChats.has(exec.unipile_chat_id)) continue
        seenChats.add(exec.unipile_chat_id)
        const messages = await getLinkedInConversation(exec.unipile_chat_id)
        allMessages.push(...messages)
      }
    }

    // Load email conversations from local database
    const emailMessages = await prisma.message.findMany({
      where: { contact_id: contactId, channel: 'email' },
      orderBy: { created_at: 'asc' },
    })
    for (const msg of emailMessages) {
      allMessages.push({
        id: msg.id,
        sender: msg.direction === 'sent' ? 'me' : 'contact',
        channel: 'email',
        subject: msg.subject || undefined,
        body: msg.body,
        date: msg.created_at.toISOString(),
      })
    }

    // Sort by date
    allMessages.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

    // Build status summary
    const sent = executions.filter((e) => e.status === 'sent' || e.status === 'replied')
    const hasReply = executions.some((e) => e.status === 'replied')
    const lastSent = sent.length > 0 ? sent[sent.length - 1] : null
    const daysSinceLastSend = lastSent?.sent_at
      ? Math.floor((Date.now() - new Date(lastSent.sent_at).getTime()) / (1000 * 60 * 60 * 24))
      : null

    return NextResponse.json({
      success: true,
      conversation: allMessages,
      status: {
        totalSteps: executions.length,
        sent: sent.length,
        hasReply,
        daysSinceLastSend,
        needsFollowUp: !hasReply && daysSinceLastSend !== null && daysSinceLastSend >= 2,
      },
    })
  } catch (error) {
    logError('follow-up-get', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

/**
 * POST — Generate a follow-up message with Claude OR send a follow-up.
 * Body: { contactId, action: 'generate' | 'send', channel: 'email' | 'linkedin', message?, subject? }
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const { userId, workspaceId } = await requireUser()
    const { contactId, action, channel, message, subject } = await req.json()

    if (!contactId || !action) {
      return NextResponse.json(
        { success: false, error: 'contactId et action requis' },
        { status: 400 },
      )
    }

    // Verify cadence belongs to workspace
    const cadenceCheck = await prisma.cadence.findFirst({
      where: { id, workspace_id: workspaceId },
    })
    if (!cadenceCheck) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    const contact = await prisma.contact.findUnique({
      where: { id: contactId },
      include: {
        lead: {
          select: { company_name: true, industry: true, ai_summary: true, ai_reason: true },
        },
      },
    })

    if (!contact) {
      return NextResponse.json({ success: false, error: 'Contact introuvable' }, { status: 404 })
    }

    // ── Generate follow-up with Claude ────────────────────────────────────
    if (action === 'generate') {
      const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['cadence-follow-up'])
      if (denied) return denied

      // Fetch conversation context
      const executions = await prisma.cadenceExecution.findMany({
        where: { cadence_id: id, contact_id: contactId, status: { in: ['sent', 'replied'] } },
        include: { step: true },
        orderBy: { scheduled_at: 'asc' },
      })

      const allMessages: ConversationMessage[] = []
      const seenChats = new Set<string>()

      for (const exec of executions) {
        const ch = exec.step.channel
        if ((ch === 'linkedin_message' || ch === 'linkedin_invite') && exec.unipile_chat_id) {
          if (seenChats.has(exec.unipile_chat_id)) continue
          seenChats.add(exec.unipile_chat_id)
          const msgs = await getLinkedInConversation(exec.unipile_chat_id)
          allMessages.push(...msgs)
        }
      }

      // Load email conversations from local database. Bodies are intentionally
      // not persisted at webhook time (GDPR) — we fetch them on-demand from
      // the provider via fetchFullEmailBody for each row.
      const emailMsgs = await prisma.message.findMany({
        where: { contact_id: contactId, channel: 'email' },
        orderBy: { created_at: 'asc' },
      })
      const emailMsgsWithBody = await Promise.all(
        emailMsgs.map(async (msg) => ({ ...msg, fullBody: await fetchFullEmailBody(msg) })),
      )
      for (const msg of emailMsgsWithBody) {
        allMessages.push({
          id: msg.id,
          sender: msg.direction === 'sent' ? 'me' : 'contact',
          channel: 'email',
          subject: msg.subject || undefined,
          body: msg.fullBody,
          date: msg.created_at.toISOString(),
        })
      }

      allMessages.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())

      // Get sender profile
      const profile = await prisma.workspaceProfile.findFirst({
        where: { workspace_id: workspaceId },
      })

      const conversationHistory =
        allMessages.length > 0
          ? allMessages
              .map(
                (m) =>
                  `[${m.sender === 'me' ? 'MOI' : 'CONTACT'}] (${m.channel}) ${m.subject ? `Objet: ${m.subject} — ` : ''}${m.body}`,
              )
              .join('\n\n')
          : 'Aucun historique de conversation disponible'

      const targetChannel = channel || 'email'

      const client = new Anthropic()
      const response = await client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 500,
        system: `Tu es un expert en prospection B2B. Tu génères un message de relance personnalisé basé sur l'historique de la conversation.

${profile?.company_name ? `TU REPRÉSENTES : ${profile.company_name}` : ''}
${profile?.description ? `CE QUE TU FAIS : ${profile.description}` : ''}
${profile?.value_prop ? `PROPOSITION DE VALEUR : ${profile.value_prop}` : ''}
${profile?.tone ? `TON SOUHAITÉ : ${profile.tone}` : ''}

Règles :
- Vouvoiement uniquement
- Message court et percutant (max 80 mots pour email, max 40 mots pour LinkedIn)
- Référence l'historique de conversation — ne répète pas ce qui a déjà été dit
- Apporte un nouvel angle ou une nouvelle valeur
- Ton naturel, pas de corporate bullshit
${targetChannel === 'email' ? '- Inclure un objet (subject) accrocheur' : ''}

Retourne UNIQUEMENT du JSON valide :
{ "subject": "objet ou null", "message": "corps du message" }`,
        messages: [
          {
            role: 'user',
            content: `Génère une relance ${targetChannel === 'email' ? 'email' : 'LinkedIn'} pour ce contact.

CONTACT : ${contact.full_name || '—'} (${contact.job_title || '—'})
ENTREPRISE : ${contact.lead.company_name}
${contact.lead.industry ? `SECTEUR : ${contact.lead.industry}` : ''}
${contact.lead.ai_summary ? `RÉSUMÉ : ${contact.lead.ai_summary}` : ''}

HISTORIQUE DE CONVERSATION :
${conversationHistory}

Le contact n'a pas répondu. Génère un message de relance qui apporte un nouvel angle.`,
          },
        ],
      })
      await recordClaudeCall(workspaceId, 'cadence-follow-up', response)
      await consumeCredits(
        workspaceId,
        'ai',
        AI_CREDIT_COST['cadence-follow-up'],
        'cadence-follow-up',
      )

      const text = response.content
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .filter((b: any) => b.type === 'text')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((b: any) => b.text)
        .join('')

      const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '')
      const start = cleaned.indexOf('{')
      const end = cleaned.lastIndexOf('}')

      let generated = { subject: null as string | null, message: '' }
      if (start !== -1 && end !== -1) {
        try {
          generated = JSON.parse(cleaned.slice(start, end + 1))
        } catch {
          /* ignore */
        }
      }

      return NextResponse.json({
        success: true,
        followUp: {
          channel: targetChannel,
          subject: generated.subject || null,
          message: generated.message || '',
        },
      })
    }

    // ── Send follow-up ────────────────────────────────────────────────────
    if (action === 'send') {
      if (!message || !channel) {
        return NextResponse.json(
          { success: false, error: 'message et channel requis' },
          { status: 400 },
        )
      }

      let result:
        | { messageId: string; chatId?: string }
        | { restricted: true; reason: string }
        | null = null

      if (channel === 'linkedin') {
        if (!contact.linkedin_url) {
          return NextResponse.json(
            { success: false, error: 'LinkedIn URL manquante' },
            { status: 400 },
          )
        }
        result = await sendLinkedInMessage(contact.linkedin_url, message, userId)
      } else if (channel === 'email') {
        if (!contact.email) {
          return NextResponse.json({ success: false, error: 'Email manquant' }, { status: 400 })
        }
        result = await sendEmail(contact.email, subject || 'Relance', message, userId)
      }

      if (result && 'restricted' in result) {
        return NextResponse.json(
          { success: false, error: `Compte LinkedIn restreint : ${result.reason}` },
          { status: 429 },
        )
      }

      if (!result) {
        return NextResponse.json({ success: false, error: "Échec de l'envoi" }, { status: 500 })
      }

      // Log the follow-up as a lead action
      await prisma.leadAction.create({
        data: {
          lead_id: contact.lead_id,
          contact_id: contact.id,
          type: channel === 'email' ? 'EMAIL_SENT' : 'LINKEDIN_MESSAGE_SENT',
          title: `Relance manuelle — ${contact.full_name}`,
          description: message,
          metadata: {
            cadence_id: id,
            unipile_message_id: result.messageId,
            is_follow_up: true,
          },
        },
      })

      return NextResponse.json({
        success: true,
        messageId: result.messageId,
      })
    }

    return NextResponse.json(
      { success: false, error: 'Action invalide (generate | send)' },
      { status: 400 },
    )
  } catch (error) {
    logError('follow-up-post', error)
    const msg = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
