import { prisma } from '@/lib/prisma'
import {
  getRandomDailyLimits,
  HOURLY_LINKEDIN_CAP,
  sendLinkedInInvite,
  sendLinkedInMessage,
} from '@/lib/unipile'
import { isContactConnected } from '@/lib/linkedin/connection'
import { sendEmail } from '@/lib/email'
import { subscribeToInboxNotifications } from '@/lib/microsoft-graph'
import { logLeadActivity } from '@/lib/lead-activity'
import { logDebug } from '@/lib/logger'
import { getWorkspaceAccess } from '@/lib/billing/trial'

// ── Types ───────────────────────────────────────────────────────────────────

export type DueExecution = Awaited<ReturnType<typeof getDueExecutions>>[number]

export type SendResult = {
  success: boolean
  skipped?: boolean
  error?: string
}

// ── Working Window ──────────────────────────────────────────────────────────

export function isWorkingWindow(): { ok: boolean; reason?: string } {
  const now = new Date()
  const day = now.getDay()
  if (day === 0 || day === 6) return { ok: false, reason: 'weekend' }

  const hour = now.getHours()
  if (hour < 8 || hour >= 18) return { ok: false, reason: `outside_hours_${hour}h` }

  return { ok: true }
}

// ── Get Due Executions ──────────────────────────────────────────────────────

async function getDueExecutions() {
  return prisma.cadenceExecution.findMany({
    where: {
      scheduled_at: { lte: new Date() },
      status: 'scheduled',
      cadence: { status: 'active' },
    },
    include: {
      step: true,
      cadence: { select: { workspace_id: true, created_by: true } },
      contact: {
        select: {
          id: true,
          full_name: true,
          email: true,
          linkedin_url: true,
          company_name: true,
          lead_id: true,
          // Used by isContactConnected to short-circuit Unipile when the
          // cached relationship is fresh.
          linkedin_connection_status: true,
          linkedin_connection_checked_at: true,
        },
      },
    },
  })
}

export async function getDueExecutionsByWorkspace(): Promise<Map<string, DueExecution[]>> {
  const execs = await getDueExecutions()
  const byWorkspace = new Map<string, DueExecution[]>()
  for (const exec of execs) {
    const wsId = exec.cadence.workspace_id
    if (!byWorkspace.has(wsId)) byWorkspace.set(wsId, [])
    byWorkspace.get(wsId)!.push(exec)
  }
  return byWorkspace
}

// ── Compute Window Batch ────────────────────────────────────────────────────

const SEND_LEASE_MS = 5 * 60 * 1000

/** Group key for per-account limits — the LinkedIn/email account is the
 *  cadence creator. Legacy cadences with no creator share a single key. */
function accountKey(createdBy: string | null | undefined): string {
  return createdBy ?? '__no_user__'
}

/**
 * Compute the next batch of executions to send and atomically claim them.
 *
 * Runs inside a transaction that takes a workspace-scoped Postgres advisory
 * lock, so two concurrent dispatchers for the same workspace serialize.
 *
 * Limits are enforced **per sending account** (the cadence creator), not per
 * workspace — LinkedIn restricts the account, so two users in one workspace
 * each get their own daily caps. Three caps apply:
 *   - per-channel daily cap (invites / messages / email)
 *   - a per-account rolling-hour anti-burst cap on LinkedIn actions
 *   - a circuit breaker: accounts with cooldown_until in the future get zero
 *     LinkedIn slots until the restriction window passes.
 *
 * The "already used" count includes both `sent` rows from today AND active
 * `sending` rows (lease still in the future), so concurrent dispatchers
 * respect each other's claims.
 */
export async function computeWindowBatch(
  workspaceId: string,
  executionIds: string[],
): Promise<string[]> {
  if (executionIds.length === 0) return []

  // Card-less trial: a workspace whose trial has ended (or that has no
  // subscription) sends nothing — covers both the cron and Inngest dispatchers.
  const access = await getWorkspaceAccess(workspaceId)
  if (!access.productive) return []

  return prisma.$transaction(async (tx) => {
    // Workspace-scoped advisory lock. Releases when the transaction commits.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`

    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const todayEnd = new Date(todayStart)
    todayEnd.setDate(todayEnd.getDate() + 1)
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000)

    const limits = getRandomDailyLimits()

    // "Already used" = sent/replied today OR currently being sent with a
    // non-expired lease — counted per account so concurrent dispatchers and
    // multi-user workspaces respect each account's cap.
    const todayCounted = await tx.cadenceExecution.findMany({
      where: {
        cadence: { workspace_id: workspaceId },
        OR: [
          { sent_at: { gte: todayStart, lt: todayEnd }, status: { in: ['sent', 'replied'] } },
          { status: 'sending', sending_lease_until: { gt: now } },
        ],
      },
      select: {
        status: true,
        sent_at: true,
        step: { select: { channel: true } },
        cadence: { select: { created_by: true } },
      },
    })

    type ChannelCount = { linkedin_invite: number; linkedin_message: number; email: number }
    const dailyUsed = new Map<string, ChannelCount>()
    const hourlyUsed = new Map<string, number>() // LinkedIn actions in the last hour
    for (const exec of todayCounted) {
      const key = accountKey(exec.cadence.created_by)
      const d = dailyUsed.get(key) ?? { linkedin_invite: 0, linkedin_message: 0, email: 0 }
      const ch = exec.step.channel
      if (ch === 'linkedin_invite' || ch === 'linkedin_message' || ch === 'email') d[ch]++
      dailyUsed.set(key, d)
      const isLinkedIn = ch === 'linkedin_invite' || ch === 'linkedin_message'
      const recent = exec.status === 'sending' || (exec.sent_at != null && exec.sent_at >= hourAgo)
      if (isLinkedIn && recent) hourlyUsed.set(key, (hourlyUsed.get(key) ?? 0) + 1)
    }

    // Ad-hoc per-contact LinkedIn sends count against the same caps so the
    // cadence dispatcher can't issue a slot the ad-hoc path already consumed
    // (and vice-versa). Source: `linkedin_action_log` rows with the ad-hoc
    // action types emitted by the contact-card endpoints.
    const adHocCounted = await tx.linkedInActionLog.findMany({
      where: {
        workspace_id: workspaceId,
        action_type: { in: ['invite_ad_hoc', 'message_ad_hoc'] },
        created_at: { gte: todayStart, lt: todayEnd },
      },
      select: { user_id: true, action_type: true, created_at: true },
    })
    for (const row of adHocCounted) {
      const key = accountKey(row.user_id)
      const d = dailyUsed.get(key) ?? { linkedin_invite: 0, linkedin_message: 0, email: 0 }
      if (row.action_type === 'invite_ad_hoc') d.linkedin_invite++
      else if (row.action_type === 'message_ad_hoc') d.linkedin_message++
      dailyUsed.set(key, d)
      if (row.created_at >= hourAgo) hourlyUsed.set(key, (hourlyUsed.get(key) ?? 0) + 1)
    }

    const dueExecutions = await tx.cadenceExecution.findMany({
      where: {
        id: { in: executionIds },
        status: 'scheduled',
        scheduled_at: { lte: now },
        cadence: { status: 'active', workspace_id: workspaceId },
      },
      include: {
        step: { select: { channel: true } },
        cadence: { select: { created_by: true } },
      },
    })
    if (dueExecutions.length === 0) return []
    dueExecutions.sort(() => Math.random() - 0.5)

    // Accounts whose LinkedIn connection is in a restriction cooldown.
    const accountUserIds = [
      ...new Set(dueExecutions.map((e) => e.cadence.created_by).filter((v): v is string => !!v)),
    ]
    const cooled = new Set<string>()
    if (accountUserIds.length > 0) {
      const restricted = await tx.oAuthConnection.findMany({
        where: {
          user_id: { in: accountUserIds },
          provider: 'linkedin_unipile',
          cooldown_until: { gt: now },
        },
        select: { user_id: true },
      })
      for (const r of restricted) if (r.user_id) cooled.add(r.user_id)
    }

    const perWindowEmail = Math.max(1, Math.ceil(limits.email / 40))
    const perWindowMsg = Math.max(1, Math.ceil(limits.linkedin_message / 40))
    const perWindowInvite = Math.max(1, Math.ceil(limits.linkedin_invite / 40))

    // Group the due executions by sending account and apply caps per group.
    const byAccount = new Map<string, typeof dueExecutions>()
    for (const e of dueExecutions) {
      const key = accountKey(e.cadence.created_by)
      if (!byAccount.has(key)) byAccount.set(key, [])
      byAccount.get(key)!.push(e)
    }

    const chosen: typeof dueExecutions = []
    for (const [key, execs] of byAccount) {
      const used = dailyUsed.get(key) ?? { linkedin_invite: 0, linkedin_message: 0, email: 0 }
      const inCooldown = key !== '__no_user__' && cooled.has(key)

      const emailQueue = execs.filter((e) => e.step.channel === 'email')
      const msgQueue = execs.filter((e) => e.step.channel === 'linkedin_message')
      const inviteQueue = execs.filter((e) => e.step.channel === 'linkedin_invite')

      const emailSlots = Math.max(0, limits.email - used.email)
      const msgSlots = inCooldown ? 0 : Math.max(0, limits.linkedin_message - used.linkedin_message)
      const inviteSlots = inCooldown
        ? 0
        : Math.max(0, limits.linkedin_invite - used.linkedin_invite)
      const hourlyRemaining = inCooldown
        ? 0
        : Math.max(0, HOURLY_LINKEDIN_CAP - (hourlyUsed.get(key) ?? 0))

      const pickedEmail = emailQueue.slice(0, Math.min(emailSlots, perWindowEmail))
      const pickedInvite = inviteQueue.slice(0, Math.min(inviteSlots, perWindowInvite))
      const pickedMsg = msgQueue.slice(0, Math.min(msgSlots, perWindowMsg))
      // The hourly cap is a shared anti-burst budget across LinkedIn channels.
      const pickedLinkedIn = [...pickedInvite, ...pickedMsg].slice(0, hourlyRemaining)

      chosen.push(...pickedEmail, ...pickedLinkedIn)
    }

    if (chosen.length === 0) return []

    // Atomic claim: flip status to 'sending' with a fresh lease for the
    // chosen IDs. Only rows still in 'scheduled' are claimed — anything else
    // (a concurrent claim won the race despite the lock, or status changed
    // since the read) is silently dropped from the returned batch.
    const lease = new Date(Date.now() + SEND_LEASE_MS)
    const claimed = await tx.$queryRaw<Array<{ id: string }>>`
      UPDATE cadence_executions
      SET status = 'sending', sending_lease_until = ${lease}
      WHERE id = ANY(${chosen.map((e) => e.id)}::text[])
        AND status = 'scheduled'
      RETURNING id
    `
    return claimed.map((r) => r.id)
  })
}

// ── Execute Single Send ─────────────────────────────────────────────────────

async function fetchExecution(executionId: string) {
  return prisma.cadenceExecution.findUnique({
    where: { id: executionId },
    include: {
      step: true,
      cadence: { select: { workspace_id: true, created_by: true } },
      contact: {
        select: {
          id: true,
          full_name: true,
          email: true,
          linkedin_url: true,
          company_name: true,
          lead_id: true,
          // Used by isContactConnected to short-circuit Unipile when the
          // cached relationship is fresh.
          linkedin_connection_status: true,
          linkedin_connection_checked_at: true,
        },
      },
    },
  })
}

/**
 * Circuit breaker: when Unipile reports a LinkedIn restriction, put the
 * sending account into an escalating cooldown (2h → 6h → 24h) and notify the
 * workspace. computeWindowBatch then gives that account zero LinkedIn slots
 * until the cooldown passes.
 */
async function tripLinkedInCooldown(
  userId: string | undefined,
  workspaceId: string,
  reason: string,
): Promise<void> {
  if (!userId) return
  const conn = await prisma.oAuthConnection.findFirst({
    where: { user_id: userId, provider: 'linkedin_unipile' },
    select: { id: true, consecutive_failures: true },
  })
  if (!conn) return
  const failures = conn.consecutive_failures + 1
  const hours = failures >= 3 ? 24 : failures === 2 ? 6 : 2
  await prisma.oAuthConnection.update({
    where: { id: conn.id },
    data: {
      cooldown_until: new Date(Date.now() + hours * 60 * 60 * 1000),
      consecutive_failures: failures,
      restriction_reason: reason.slice(0, 300),
    },
  })
  await prisma.notification.create({
    data: {
      workspace_id: workspaceId,
      type: 'account_restricted',
      title: 'Compte LinkedIn restreint — envois en pause',
      message: `Cadences LinkedIn en pause ${hours}h. Raison : ${reason.slice(0, 140)}`,
    },
  })
  logDebug('cadence-send', `LinkedIn cooldown ${hours}h for user ${userId}: ${reason}`)
}

export async function executeSingleSend(executionId: string): Promise<SendResult> {
  const exec = await fetchExecution(executionId)
  if (!exec) return { success: false, skipped: true }

  const channel = exec.step.channel
  const senderUserId = exec.cadence.created_by ?? undefined

  // Check if contact already replied → skip
  const hasReply = await prisma.cadenceExecution.findFirst({
    where: {
      cadence_id: exec.cadence_id,
      contact_id: exec.contact_id,
      status: 'replied',
    },
  })

  if (hasReply) {
    await prisma.cadenceExecution.update({
      where: { id: exec.id },
      data: { status: 'skipped' },
    })
    return { success: false, skipped: true }
  }

  // LinkedIn message: check invite accepted first
  if (channel === 'linkedin_message') {
    const inviteExec = await prisma.cadenceExecution.findFirst({
      where: {
        cadence_id: exec.cadence_id,
        contact_id: exec.contact_id,
        step: { channel: 'linkedin_invite' },
        status: 'sent',
      },
    })
    if (inviteExec && exec.contact.linkedin_url) {
      const accepted = await isContactConnected(exec.contact, senderUserId)
      if (!accepted) {
        return { success: false, skipped: true } // stays scheduled, retried next window
      }
    }
  }

  // Two valid entry states:
  //   - 'scheduled': the caller didn't pre-claim (e.g. admin endpoint, tests).
  //                   We claim it here with a fresh lease.
  //   - 'sending':   the dispatcher already claimed it in computeWindowBatch.
  //                   We just refresh the lease so a slow send doesn't get
  //                   reaped by postSendCleanup.
  // Anything else (sent / failed / replied / skipped) → skip cleanly.
  const lease = new Date(Date.now() + SEND_LEASE_MS)
  if (exec.status === 'scheduled') {
    const locked = await prisma.cadenceExecution.updateMany({
      where: { id: exec.id, status: 'scheduled' },
      data: { status: 'sending', sending_lease_until: lease },
    })
    if (locked.count === 0) return { success: false, skipped: true }
  } else if (exec.status === 'sending') {
    await prisma.cadenceExecution.update({
      where: { id: exec.id },
      data: { sending_lease_until: lease },
    })
  } else {
    return { success: false, skipped: true }
  }

  // ── Send ──────────────────────────────────────────────────────────
  let result: { messageId: string; chatId?: string } | { restricted: true; reason: string } | null =
    null
  let error: string | null = null

  try {
    if (channel === 'linkedin_invite') {
      if (!exec.contact.linkedin_url) {
        error = 'LinkedIn URL manquante'
      } else {
        const alreadyConnected = await isContactConnected(exec.contact, senderUserId)
        if (alreadyConnected) {
          await prisma.cadenceExecution.update({
            where: { id: exec.id },
            data: { status: 'sent', sent_at: new Date() },
          })
          logDebug(
            'cadence-send',
            `Already connected with ${exec.contact.full_name} — skipped invite`,
          )
          return { success: true }
        }
        result = await sendLinkedInInvite(exec.contact.linkedin_url, senderUserId)
      }
    } else if (channel === 'linkedin_message') {
      if (!exec.contact.linkedin_url) {
        error = 'LinkedIn URL manquante'
      } else {
        result = await sendLinkedInMessage(
          exec.contact.linkedin_url,
          exec.step.message,
          senderUserId,
        )
      }
    } else if (channel === 'email') {
      if (!exec.contact.email) {
        error = 'Email manquant'
      } else {
        result = await sendEmail(
          exec.contact.email,
          exec.step.subject || 'Message',
          exec.step.message,
          senderUserId,
        )
      }
    }
  } catch (e) {
    error = e instanceof Error ? e.message : 'Erreur inconnue'
  }

  // LinkedIn restriction → trip the circuit breaker, leave the execution
  // scheduled so it retries once the account's cooldown has passed.
  if (result && 'restricted' in result) {
    await tripLinkedInCooldown(senderUserId, exec.cadence.workspace_id, result.reason)
    await prisma.cadenceExecution.update({
      where: { id: exec.id },
      data: { status: 'scheduled', sending_lease_until: null },
    })
    return { success: false, skipped: true, error: `account_restricted: ${result.reason}` }
  }

  if (result) {
    await prisma.cadenceExecution.update({
      where: { id: exec.id },
      data: {
        status: 'sent',
        sent_at: new Date(),
        sending_lease_until: null,
        unipile_message_id: result.messageId || null,
        unipile_chat_id: result.chatId || null,
      },
    })

    // A successful LinkedIn send clears any prior restriction streak.
    if (channel === 'linkedin_invite' || channel === 'linkedin_message') {
      if (senderUserId) {
        await prisma.oAuthConnection
          .updateMany({
            where: {
              user_id: senderUserId,
              provider: 'linkedin_unipile',
              consecutive_failures: { gt: 0 },
            },
            data: { consecutive_failures: 0, cooldown_until: null, restriction_reason: null },
          })
          .catch(() => {})
      }
    }

    // Log activity (fire-and-forget)
    if (exec.contact.lead_id) {
      const activityType =
        channel === 'email'
          ? 'EMAIL_SENT'
          : channel === 'linkedin_invite'
            ? 'LINKEDIN_INVITE_SENT'
            : ('LINKEDIN_MESSAGE_SENT' as const)
      const activityTitle =
        channel === 'email'
          ? exec.step.subject || 'Email envoyé'
          : channel === 'linkedin_invite'
            ? `Invitation LinkedIn envoyée à ${exec.contact.full_name || 'contact'}`
            : `Message LinkedIn envoyé à ${exec.contact.full_name || 'contact'}`
      logLeadActivity({
        leadId: exec.contact.lead_id,
        contactId: exec.contact.id,
        userId: senderUserId || null,
        type: activityType,
        title: activityTitle,
      })
    }

    return { success: true }
  }

  await prisma.cadenceExecution.update({
    where: { id: exec.id },
    data: { status: 'failed', error: error || 'Envoi échoué', sending_lease_until: null },
  })
  return { success: false, error: error || 'Envoi échoué' }
}

// ── Mark Replied ────────────────────────────────────────────────────────────

export async function markReplied(
  cadenceId: string,
  contactId: string,
  executionId: string,
): Promise<void> {
  await prisma.cadenceExecution.update({
    where: { id: executionId },
    data: { status: 'replied', replied_at: new Date() },
  })
  await prisma.cadenceExecution.updateMany({
    where: {
      cadence_id: cadenceId,
      contact_id: contactId,
      status: 'scheduled',
    },
    data: { status: 'skipped' },
  })
  logDebug('cadence', `Contact ${contactId} replied — skipped remaining steps`)
}

// ── Post-Send Cleanup ───────────────────────────────────────────────────────

export async function postSendCleanup(): Promise<void> {
  // Unlock 'sending' rows whose lease has expired. Rows without a lease
  // (legacy or pre-fix) get a one-time grace window relative to scheduled_at
  // so existing data doesn't strand. New code always sets the lease at lock time.
  const now = new Date()
  const fallbackBoundary = new Date(now.getTime() - 5 * 60 * 1000)
  await prisma.cadenceExecution.updateMany({
    where: {
      status: 'sending',
      OR: [
        { sending_lease_until: { lt: now } },
        { sending_lease_until: null, scheduled_at: { lte: fallbackBoundary } },
      ],
    },
    data: { status: 'scheduled', sending_lease_until: null },
  })

  // Check if any cadences are now complete
  const activeCadences = await prisma.cadence.findMany({
    where: { status: 'active' },
    select: { id: true },
  })

  for (const cadence of activeCadences) {
    const remaining = await prisma.cadenceExecution.count({
      where: { cadence_id: cadence.id, status: 'scheduled' },
    })
    if (remaining === 0) {
      await prisma.cadence.update({
        where: { id: cadence.id },
        data: { status: 'completed' },
      })
      logDebug('cadence', `Cadence ${cadence.id} completed`)
    }
  }
}

// ── Renew Graph Subscriptions ───────────────────────────────────────────────

export async function renewGraphSubscriptions(): Promise<void> {
  const hour = new Date().getHours()
  if (hour !== 8) return // only at 8am

  try {
    const msConnections = await prisma.oAuthConnection.findMany({
      where: { provider: 'microsoft', is_active: true },
      select: { user_id: true },
    })
    for (const conn of msConnections) {
      if (conn.user_id) await subscribeToInboxNotifications(conn.user_id)
    }
    if (msConnections.length > 0) {
      logDebug('cadence', `Renewed Graph subscriptions for ${msConnections.length} connection(s)`)
    }
  } catch {
    // don't fail the cron
  }
}
