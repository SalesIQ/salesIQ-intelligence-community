import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { sendEmail } from '@/lib/email'
import { fetchFullEmailBody } from '@/lib/email-body'
import { logError } from '@/lib/logger'
import Anthropic from '@anthropic-ai/sdk'
import { recordClaudeCall } from '@/lib/usage/record'
import { checkCredits } from '@/lib/credits/guard'
import { consumeCredits } from '@/lib/credits/service'
import { AI_CREDIT_COST } from '@/lib/credits/cost'

export const maxDuration = 30

/**
 * POST — Generate AI reply or send reply to a received email.
 *
 * Body:
 *   action: 'generate' | 'send'
 *   email: { from, fromName, subject, body, companyName? }
 *   replySubject?: string   (for send)
 *   replyMessage?: string   (for send)
 */
export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const body = await req.json()
    const { action, messageId, email, replySubject, replyMessage } = body as {
      action: 'generate' | 'send'
      messageId?: string
      email: {
        from: string
        fromName: string | null
        subject: string
        body: string
        companyName: string | null
        leadId: string | null
      }
      replySubject?: string
      replyMessage?: string
    }

    // When the caller passes a messageId (Prisma Message row), fetch the full
    // body on-demand from the provider. The inbox listing only ships a 200-char
    // preview to the client; without this step, Claude would only see that
    // preview and generate generic replies.
    let resolvedBody = email.body
    if (messageId && action === 'generate') {
      const dbMessage = await prisma.message.findFirst({
        where: { id: messageId, workspace_id: workspaceId },
        select: { body: true, body_preview: true, graph_message_id: true, user_id: true },
      })
      if (dbMessage) {
        resolvedBody = await fetchFullEmailBody(dbMessage)
      }
    }

    // ── Generate AI reply ─────────────────────────────────────────────────
    if (action === 'generate') {
      const denied = await checkCredits(workspaceId, 'ai', AI_CREDIT_COST['email-reply'])
      if (denied) return denied

      // Load sender profile (my company)
      const profile = await prisma.workspaceProfile.findUnique({
        where: { workspace_id: workspaceId },
        select: {
          company_name: true,
          description: true,
          value_prop: true,
          tone: true,
          default_language: true,
        },
      })

      // Load sender company info if available
      let senderCompanyContext = ''
      if (email.leadId) {
        const lead = await prisma.lead.findUnique({
          where: { id: email.leadId },
          select: { company_name: true, industry: true, ai_summary: true, domain: true },
        })
        if (lead) {
          const parts = []
          if (lead.company_name) parts.push(`Entreprise : ${lead.company_name}`)
          if (lead.industry) parts.push(`Secteur : ${lead.industry}`)
          if (lead.ai_summary) parts.push(`Résumé : ${lead.ai_summary}`)
          senderCompanyContext = parts.join('\n')
        }
      }

      const myCompanyContext = [
        profile?.company_name ? `Mon entreprise : ${profile.company_name}` : '',
        profile?.description ? `Description : ${profile.description}` : '',
        profile?.value_prop ? `Proposition de valeur : ${profile.value_prop}` : '',
      ]
        .filter(Boolean)
        .join('\n')

      const tone = profile?.tone || 'direct'
      const language = profile?.default_language || 'FR'

      const client = new Anthropic()
      const response = await client.messages.create({
        model: 'claude-sonnet-4-6',
        max_tokens: 1000,
        system: `Tu es un assistant commercial qui rédige des réponses d'email professionnelles.

RÈGLES IMPORTANTES :
- Réponds DIRECTEMENT au contenu du mail reçu. C'est la priorité absolue.
- Si on te demande un RDV, propose un créneau. Si on te pose une question, réponds.
- Ne fais PAS de pitch commercial sauf si c'est pertinent dans le contexte.
- Ne mentionne PAS ton entreprise sauf si c'est utile pour répondre.
- Sois ${tone === 'formal' ? 'formel et professionnel' : tone === 'friendly' ? 'chaleureux et amical' : 'direct et concis'}.
- Langue : ${language === 'FR' ? 'français' : language === 'EN' ? 'anglais' : language === 'DE' ? 'allemand' : 'français'}.
- Pas de formule d'introduction type "Merci pour votre email" sauf si pertinent.
- Format : texte brut, pas de HTML.

Retourne UNIQUEMENT un JSON : {"subject": "Re: ...", "message": "..."}`,
        messages: [
          {
            role: 'user',
            content: `EMAIL REÇU :
De : ${email.fromName || email.from}
Sujet : ${email.subject}
Message : ${resolvedBody}

${senderCompanyContext ? `\nCONTEXTE SUR L'EXPÉDITEUR :\n${senderCompanyContext}` : ''}
${myCompanyContext ? `\nMON ENTREPRISE (utilise seulement si pertinent) :\n${myCompanyContext}` : ''}

Génère une réponse appropriée.`,
          },
        ],
      })
      await recordClaudeCall(workspaceId, 'email-reply', response)
      await consumeCredits(workspaceId, 'ai', AI_CREDIT_COST['email-reply'], 'email-reply')

      const text = response.content
        .filter((b) => b.type === 'text')
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        .map((b: any) => b.text)
        .join('')

      try {
        const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '')
        const start = cleaned.indexOf('{')
        const end = cleaned.lastIndexOf('}')
        if (start !== -1 && end !== -1) {
          const parsed = JSON.parse(cleaned.slice(start, end + 1))
          return NextResponse.json({
            success: true,
            reply: {
              subject: parsed.subject || `Re: ${email.subject}`,
              message: parsed.message || '',
            },
          })
        }
      } catch {
        /* parsing failed */
      }

      return NextResponse.json({
        success: true,
        reply: {
          subject: `Re: ${email.subject}`,
          message: text,
        },
      })
    }

    // ── Send reply ────────────────────────────────────────────────────────
    if (action === 'send') {
      if (!replyMessage?.trim()) {
        return NextResponse.json({ success: false, error: 'Message vide' }, { status: 400 })
      }

      const subject = replySubject || `Re: ${email.subject}`
      const htmlBody = replyMessage.replace(/\n/g, '<br/>')

      const result = await sendEmail(email.from, subject, htmlBody, userId)

      if (!result) {
        return NextResponse.json(
          { success: false, error: 'Envoi échoué — vérifiez votre connexion email' },
          { status: 500 },
        )
      }

      return NextResponse.json({ success: true, messageId: result.messageId })
    }

    return NextResponse.json({ success: false, error: 'Action invalide' }, { status: 400 })
  } catch (error) {
    logError('email-reply', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
