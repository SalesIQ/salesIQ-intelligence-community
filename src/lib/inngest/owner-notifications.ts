import { inngest } from '@/lib/inngest'
import { prisma } from '@/lib/prisma'
import { getResend } from '@/lib/resend'
import { logWarn } from '@/lib/logger'
import type { CreditType } from '@/lib/credits/service'

/**
 * Owner business alerts for SalesIQ Cloud: an email to the product owner each
 * time someone starts a free trial, subscribes, or buys a credit pack.
 *
 * Delivery runs through Inngest so a transient Resend failure is retried
 * durably and replayable from the dashboard. Everything is gated on env: with
 * no RESEND_API_KEY / OWNER_NOTIFICATION_EMAIL / RESEND_FROM_EMAIL configured —
 * i.e. every self-hosted deployment — each function is a silent no-op.
 */

/** Send a plain-text email to the product owner. Throws on Resend errors so
 *  Inngest retries; returns silently when the channel is not configured. */
async function sendOwnerEmail(subject: string, lines: string[]): Promise<void> {
  const to = process.env.OWNER_NOTIFICATION_EMAIL
  const from = process.env.RESEND_FROM_EMAIL
  if (!process.env.RESEND_API_KEY || !to || !from) {
    logWarn(
      'owner-notify',
      'email skipped — RESEND_API_KEY / OWNER_NOTIFICATION_EMAIL / RESEND_FROM_EMAIL not configured',
    )
    return
  }
  const { error } = await getResend().emails.send({
    from,
    to,
    subject,
    text: lines.join('\n'),
  })
  if (error) throw new Error(`Resend send failed: ${error.message}`)
}

/** Workspace name + admin email, for a readable message body. */
async function workspaceContext(
  workspaceId: string,
): Promise<{ name: string; adminEmail: string }> {
  const [workspace, admin] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { name: true },
    }),
    prisma.user.findFirst({
      where: { workspace_id: workspaceId, role: 'admin' },
      select: { email: true },
    }),
  ])
  return { name: workspace?.name ?? workspaceId, adminEmail: admin?.email ?? '—' }
}

/** A new user signed up and started the card-less 14-day free trial. */
export const ownerNotifyTrialStarted = inngest.createFunction(
  { id: 'owner-notify-trial-started', retries: 3, triggers: [{ event: 'owner/trial-started' }] },
  async ({ event, step }) => {
    const workspaceId = event.data.workspaceId as string
    const email = event.data.email as string
    await step.run('send-email', async () => {
      const { name } = await workspaceContext(workspaceId)
      await sendOwnerEmail(`🎉 Nouvel essai gratuit — ${name}`, [
        'Un nouvel utilisateur vient de démarrer un essai gratuit de 14 jours.',
        '',
        `Workspace : ${name}`,
        `Email : ${email}`,
        `Date : ${new Date().toLocaleString('fr-FR')}`,
      ])
    })
  },
)

/** A workspace converted to a paid subscription. */
export const ownerNotifySubscriptionStarted = inngest.createFunction(
  {
    id: 'owner-notify-subscription-started',
    retries: 3,
    triggers: [{ event: 'owner/subscription-started' }],
  },
  async ({ event, step }) => {
    const workspaceId = event.data.workspaceId as string
    const seats = (event.data.seats as number | undefined) ?? 1
    const currency = (event.data.currency as string | undefined) ?? ''
    await step.run('send-email', async () => {
      const { name, adminEmail } = await workspaceContext(workspaceId)
      await sendOwnerEmail(`💳 Nouvel abonnement — ${name}`, [
        'Un workspace vient de passer sur un abonnement payant.',
        '',
        `Workspace : ${name}`,
        `Admin : ${adminEmail}`,
        `Sièges : ${seats}`,
        `Devise : ${currency.toUpperCase()}`,
      ])
    })
  },
)

/** A workspace bought a one-time credit pack (top-up). */
export const ownerNotifyCreditsPurchased = inngest.createFunction(
  {
    id: 'owner-notify-credits-purchased',
    retries: 3,
    triggers: [{ event: 'owner/credits-purchased' }],
  },
  async ({ event, step }) => {
    const workspaceId = event.data.workspaceId as string
    const creditType = event.data.creditType as CreditType
    const amount = event.data.amount as number
    const amountPaid = event.data.amountPaid as number | null | undefined
    const currency = (event.data.currency as string | undefined) ?? ''
    await step.run('send-email', async () => {
      const { name, adminEmail } = await workspaceContext(workspaceId)
      const label = creditType === 'ai' ? 'crédits IA' : "crédits d'enrichissement"
      const price =
        amountPaid != null ? `${(amountPaid / 100).toFixed(2)} ${currency.toUpperCase()}` : '—'
      await sendOwnerEmail(`🪙 Achat de crédits — ${name}`, [
        "Un workspace vient d'acheter un pack de crédits.",
        '',
        `Workspace : ${name}`,
        `Admin : ${adminEmail}`,
        `Pack : ${amount} ${label}`,
        `Montant : ${price}`,
      ])
    })
  },
)

/** A durable seat-billing sync exhausted its retries — a paid seat may be unbilled. */
export const ownerNotifySeatSyncFailed = inngest.createFunction(
  {
    id: 'owner-notify-seat-sync-failed',
    retries: 3,
    triggers: [{ event: 'owner/seat-sync-failed' }],
  },
  async ({ event, step }) => {
    const workspaceId = event.data.workspaceId as string
    const error = (event.data.error as string | undefined) ?? 'inconnue'
    await step.run('send-email', async () => {
      const { name, adminEmail } = await workspaceContext(workspaceId)
      await sendOwnerEmail(`⚠️ Échec de synchronisation des sièges — ${name}`, [
        'La synchronisation du nombre de sièges avec Stripe a échoué après plusieurs',
        'tentatives. Un siège payant est peut-être facturé en dessous du réel —',
        'à vérifier et corriger manuellement dans Stripe.',
        '',
        `Workspace : ${name}`,
        `Admin : ${adminEmail}`,
        `Erreur : ${error}`,
      ])
    })
  },
)
