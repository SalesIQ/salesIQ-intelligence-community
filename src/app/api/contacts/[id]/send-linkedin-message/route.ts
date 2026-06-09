import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import {
  sendLinkedInMessage,
  extractLinkedInIdentifier,
  getLinkedInAccountIdExported,
} from '@/lib/unipile'
import { canSendLinkedInAdHoc } from '@/lib/linkedin/cap-check'
import { recordLinkedInAction } from '@/lib/linkedin/budget'
import { logLeadActivity } from '@/lib/lead-activity'
import { logError } from '@/lib/logger'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId, workspaceId } = await requireUser()
    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const { id } = await params
    const { message } = (await req.json()) as { message?: string }
    if (!message?.trim()) {
      return NextResponse.json({ success: false, error: 'Message requis' }, { status: 400 })
    }

    const contact = await prisma.contact.findFirst({
      where: { id, workspace_id: workspaceId },
      select: {
        id: true,
        full_name: true,
        linkedin_url: true,
        lead_id: true,
        linkedin_connection_status: true,
      },
    })
    if (!contact) {
      return NextResponse.json({ success: false, error: 'Contact introuvable' }, { status: 404 })
    }
    if (!contact.linkedin_url) {
      return NextResponse.json(
        { success: false, error: 'LinkedIn URL manquante sur ce contact' },
        { status: 400 },
      )
    }
    if (contact.linkedin_connection_status !== 'connected') {
      return NextResponse.json(
        {
          success: false,
          error:
            'Tu dois être connecté à ce contact sur LinkedIn pour lui envoyer un message. Envoie-lui d’abord une invitation.',
          reason: 'not_connected',
        },
        { status: 403 },
      )
    }

    // Pre-flight: same checks as the invite endpoint so failures surface with
    // a clear reason instead of bubbling up Unipile's generic refusal.
    const accountId = await getLinkedInAccountIdExported(userId)
    if (!accountId) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Ton compte LinkedIn n’est pas connecté à Sales IQ. Va dans Paramètres → Connexions.',
          reason: 'no_linkedin_account',
        },
        { status: 400 },
      )
    }
    const identifier = extractLinkedInIdentifier(contact.linkedin_url)
    if (!identifier) {
      return NextResponse.json(
        {
          success: false,
          error: `URL LinkedIn non reconnue (${contact.linkedin_url}). Format attendu : linkedin.com/in/<handle>.`,
          reason: 'bad_url',
        },
        { status: 400 },
      )
    }

    const decision = await canSendLinkedInAdHoc(userId, workspaceId, 'linkedin_message')
    if (!decision.ok) {
      const msg =
        decision.reason === 'restricted'
          ? 'Ton compte LinkedIn est temporairement restreint. Réessaie après le cooldown.'
          : decision.reason === 'daily'
            ? 'Cap quotidien LinkedIn atteint. Réessaie demain.'
            : 'Cap horaire LinkedIn atteint. Réessaie dans 30-60 minutes.'
      return NextResponse.json(
        { success: false, error: msg, reason: decision.reason },
        {
          status: 429,
        },
      )
    }

    const result = await sendLinkedInMessage(contact.linkedin_url, message.trim(), userId)
    if (!result) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Unipile a refusé l’envoi du message (souvent : conversation impossible côté LinkedIn ou compte temporairement bloqué). Consulte les logs Vercel pour le détail.',
          reason: 'unipile_rejected',
        },
        { status: 502 },
      )
    }
    if ('restricted' in result) {
      return NextResponse.json(
        {
          success: false,
          error: `LinkedIn a refusé l’envoi : ${result.reason}`,
          reason: 'restricted',
        },
        { status: 403 },
      )
    }

    await recordLinkedInAction(userId, workspaceId, 'message_ad_hoc', 'contact-card')
    if (contact.lead_id) {
      logLeadActivity({
        leadId: contact.lead_id,
        contactId: contact.id,
        userId,
        type: 'LINKEDIN_MESSAGE_SENT',
        title: `Message LinkedIn envoyé à ${contact.full_name || 'contact'}`,
      })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('contact.send-linkedin-message', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
