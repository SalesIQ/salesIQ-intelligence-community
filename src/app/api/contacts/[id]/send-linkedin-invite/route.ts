import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import {
  sendLinkedInInvite,
  extractLinkedInIdentifier,
  getLinkedInAccountIdExported,
} from '@/lib/unipile'
import { canSendLinkedInAdHoc } from '@/lib/linkedin/cap-check'
import { recordLinkedInAction } from '@/lib/linkedin/budget'
import { markPending } from '@/lib/linkedin/connection'
import { logLeadActivity } from '@/lib/lead-activity'
import { logError } from '@/lib/logger'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { userId, workspaceId } = await requireUser()
    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const { id } = await params

    const contact = await prisma.contact.findFirst({
      where: { id, workspace_id: workspaceId },
      select: { id: true, full_name: true, linkedin_url: true, lead_id: true },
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

    // Pre-flight: surface the most common failure modes with clear messages
    // before hitting Unipile (whose generic 4xx would otherwise bubble up as
    // "Échec côté Unipile").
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

    const decision = await canSendLinkedInAdHoc(userId, workspaceId, 'linkedin_invite')
    if (!decision.ok) {
      const message =
        decision.reason === 'restricted'
          ? 'Ton compte LinkedIn est temporairement restreint. Réessaie après le cooldown.'
          : decision.reason === 'daily'
            ? 'Cap quotidien LinkedIn atteint. Réessaie demain.'
            : 'Cap horaire LinkedIn atteint. Réessaie dans 30-60 minutes.'
      return NextResponse.json(
        { success: false, error: message, reason: decision.reason },
        {
          status: 429,
        },
      )
    }

    const result = await sendLinkedInInvite(contact.linkedin_url, userId)
    if (!result) {
      return NextResponse.json(
        {
          success: false,
          error:
            'Unipile a refusé l’invitation (probablement déjà envoyée, profil privé, ou compte LinkedIn temporairement bloqué). Consulte les logs Vercel pour le détail.',
          reason: 'unipile_rejected',
        },
        { status: 502 },
      )
    }
    if ('restricted' in result) {
      const friendly =
        result.reason === 'already_invited_recently'
          ? 'LinkedIn refuse une nouvelle invitation pour ce contact — une invitation a déjà été envoyée récemment. Attends quelques semaines avant de réessayer.'
          : result.reason === 'already_connected'
            ? 'Vous êtes déjà connecté à ce contact sur LinkedIn.'
            : result.reason === 'cannot_resend_yet'
              ? 'LinkedIn impose un délai avant de pouvoir renvoyer une invitation à ce contact.'
              : `LinkedIn a refusé l’envoi : ${result.reason}`
      return NextResponse.json(
        { success: false, error: friendly, reason: result.reason },
        { status: 403 },
      )
    }

    await Promise.all([
      markPending(contact.id),
      recordLinkedInAction(userId, workspaceId, 'invite_ad_hoc', 'contact-card'),
    ])
    if (contact.lead_id) {
      logLeadActivity({
        leadId: contact.lead_id,
        contactId: contact.id,
        userId,
        type: 'LINKEDIN_INVITE_SENT',
        title: `Invitation LinkedIn envoyée à ${contact.full_name || 'contact'}`,
      })
    }

    return NextResponse.json({ success: true, status: 'pending' })
  } catch (error) {
    logError('contact.send-linkedin-invite', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
