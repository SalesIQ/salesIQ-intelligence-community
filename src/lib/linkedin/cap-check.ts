/**
 * Shared LinkedIn cap-check used by both the cadence dispatcher and the
 * ad-hoc per-contact endpoints, so the two paths can never exceed each
 * other's quota and combined never breach LinkedIn's safe thresholds.
 *
 * Counts both sources:
 *   - `cadenceExecution.sent_at` from active cadences created by `userId`
 *   - `linkedInActionLog` rows of type `invite_ad_hoc` / `message_ad_hoc`
 *     emitted by `userId`
 *
 * Three guards apply, mirroring the dispatcher's existing logic:
 *   - per-channel daily cap (from `getRandomDailyLimits()`)
 *   - per-account rolling-hour anti-burst cap (`HOURLY_LINKEDIN_CAP`)
 *   - circuit breaker: an account whose `oAuthConnection.cooldown_until` is in
 *     the future gets zero slots until the restriction window passes.
 */
import { prisma } from '@/lib/prisma'
import { HOURLY_LINKEDIN_CAP, getRandomDailyLimits } from '@/lib/unipile'

export type LinkedInChannel = 'linkedin_invite' | 'linkedin_message'

export type CapDecision =
  | { ok: true; remaining: number }
  | { ok: false; reason: 'daily' | 'hourly' | 'restricted'; remaining: 0 }

export async function canSendLinkedInAdHoc(
  userId: string,
  workspaceId: string,
  channel: LinkedInChannel,
): Promise<CapDecision> {
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const todayEnd = new Date(todayStart)
  todayEnd.setDate(todayEnd.getDate() + 1)
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000)

  // Circuit breaker: any active LinkedIn cooldown blocks the send outright.
  const conn = await prisma.oAuthConnection.findFirst({
    where: { user_id: userId, provider: 'linkedin_unipile' },
    select: { cooldown_until: true },
  })
  if (conn?.cooldown_until && conn.cooldown_until > now) {
    return { ok: false, reason: 'restricted', remaining: 0 }
  }

  const [cadenceSends, adHocSends] = await Promise.all([
    prisma.cadenceExecution.findMany({
      where: {
        cadence: { workspace_id: workspaceId, created_by: userId },
        OR: [
          {
            sent_at: { gte: todayStart, lt: todayEnd },
            status: { in: ['sent', 'replied'] },
          },
          { status: 'sending', sending_lease_until: { gt: now } },
        ],
      },
      select: { sent_at: true, status: true, step: { select: { channel: true } } },
    }),
    prisma.linkedInActionLog.findMany({
      where: {
        user_id: userId,
        workspace_id: workspaceId,
        action_type: { in: ['invite_ad_hoc', 'message_ad_hoc'] },
        created_at: { gte: todayStart, lt: todayEnd },
      },
      select: { action_type: true, created_at: true },
    }),
  ])

  let invitesUsed = 0
  let messagesUsed = 0
  let hourlyUsed = 0

  for (const exec of cadenceSends) {
    const ch = exec.step.channel
    if (ch === 'linkedin_invite') invitesUsed++
    else if (ch === 'linkedin_message') messagesUsed++
    const isLinkedIn = ch === 'linkedin_invite' || ch === 'linkedin_message'
    const recent = exec.status === 'sending' || (exec.sent_at != null && exec.sent_at >= hourAgo)
    if (isLinkedIn && recent) hourlyUsed++
  }
  for (const row of adHocSends) {
    if (row.action_type === 'invite_ad_hoc') invitesUsed++
    else if (row.action_type === 'message_ad_hoc') messagesUsed++
    if (row.created_at >= hourAgo) hourlyUsed++
  }

  const limits = getRandomDailyLimits()
  const dailyCap = channel === 'linkedin_invite' ? limits.linkedin_invite : limits.linkedin_message
  const dailyUsed = channel === 'linkedin_invite' ? invitesUsed : messagesUsed

  if (dailyUsed >= dailyCap) return { ok: false, reason: 'daily', remaining: 0 }
  if (hourlyUsed >= HOURLY_LINKEDIN_CAP) return { ok: false, reason: 'hourly', remaining: 0 }

  return { ok: true, remaining: Math.min(dailyCap - dailyUsed, HOURLY_LINKEDIN_CAP - hourlyUsed) }
}
