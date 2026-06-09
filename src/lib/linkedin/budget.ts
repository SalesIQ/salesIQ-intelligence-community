/**
 * Per-user daily counter for outbound LinkedIn (Unipile) actions.
 *
 * Tracks the actions that are NOT already cadred by the cadence pipeline:
 * searches, profile views, company views, reply checks, imports. Cadence
 * sends (sendLinkedInInvite, sendLinkedInMessage) are intentionally excluded
 * because they're already gated by DAILY_LIMITS + HOURLY_LINKEDIN_CAP in
 * cadence-send-utils.ts.
 *
 * This module provides **visibility and soft warnings**, not a hard cap. The
 * user remains free to exceed the recommendation; the goal is to surface the
 * total so they can self-regulate before LinkedIn restricts their account.
 *
 * Reset window: UTC midnight.
 */
import { prisma } from '@/lib/prisma'
import { hasSalesNavigator } from '@/lib/unipile'
import { logError } from '@/lib/logger'

/** Daily recommended ceilings, conservative w.r.t. LinkedIn's own limits. */
export const RECOMMENDED_DAILY_CLASSIC = 150
export const RECOMMENDED_DAILY_SALES_NAV = 300

/** Threshold above which the client is asked to show a "slow down" toast. */
export const WARN_THRESHOLD = 0.8

export type LinkedInActionType =
  | 'search'
  | 'profile_view'
  | 'company_view'
  | 'reply_check'
  | 'import'
  | 'invite_ad_hoc'
  | 'message_ad_hoc'

export interface DailyBreakdown {
  search: number
  profile_view: number
  company_view: number
  reply_check: number
  import: number
}

export interface LinkedInUsage {
  usedToday: number
  recommended: number
  salesNav: boolean
  breakdown: DailyBreakdown
  warn: boolean
}

/**
 * Log one outbound LinkedIn action. Fire-and-forget — never throws and never
 * blocks the caller. Mirrors `recordProviderCall` from usage/record.ts.
 */
export async function recordLinkedInAction(
  userId: string,
  workspaceId: string,
  actionType: LinkedInActionType,
  source: string,
): Promise<void> {
  try {
    await prisma.linkedInActionLog.create({
      data: {
        user_id: userId,
        workspace_id: workspaceId,
        action_type: actionType,
        source,
      },
    })
  } catch (e) {
    logError('linkedin-action-record', e)
  }
}

/**
 * Convenience wrapper for instrumenting `unipile.ts` exports: takes only the
 * userId, resolves the workspace, and logs the action. Silent on every failure
 * (missing user, DB error) — instrumentation must never break a Unipile call.
 */
export async function recordLinkedInActionForUser(
  userId: string | null | undefined,
  actionType: LinkedInActionType,
  source: string,
): Promise<void> {
  if (!userId) return
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { workspace_id: true },
    })
    if (!user) return
    await recordLinkedInAction(userId, user.workspace_id, actionType, source)
  } catch (e) {
    logError('linkedin-action-record-by-user', e)
  }
}

/** Returns the number of LinkedIn actions this user has logged since UTC midnight. */
export async function getDailyActionTotal(userId: string): Promise<number> {
  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)
  return prisma.linkedInActionLog.count({
    where: {
      user_id: userId,
      created_at: { gte: startOfDay },
    },
  })
}

/** Returns per-type counts for today (UTC). Unknown types fall under 'import'. */
export async function getDailyBreakdown(userId: string): Promise<DailyBreakdown> {
  const startOfDay = new Date()
  startOfDay.setUTCHours(0, 0, 0, 0)
  const rows = await prisma.linkedInActionLog.groupBy({
    by: ['action_type'],
    where: {
      user_id: userId,
      created_at: { gte: startOfDay },
    },
    _count: { _all: true },
  })
  const out: DailyBreakdown = {
    search: 0,
    profile_view: 0,
    company_view: 0,
    reply_check: 0,
    import: 0,
  }
  for (const r of rows) {
    // Only the 5 breakdown buckets are counted here — ad-hoc invites/messages
    // are tracked separately by `cap-check.ts` for the cadence-shared budget.
    if (r.action_type in out) {
      out[r.action_type as keyof DailyBreakdown] = r._count._all
    }
  }
  return out
}

/**
 * Resolve the recommended daily ceiling for this user, based on whether their
 * LinkedIn connection includes Sales Navigator.
 */
export async function getRecommendedDailyTotal(userId: string): Promise<number> {
  const salesNav = await hasSalesNavigator(userId)
  return salesNav ? RECOMMENDED_DAILY_SALES_NAV : RECOMMENDED_DAILY_CLASSIC
}

/** Snapshot bundle for the UI: total + breakdown + recommended + warn flag. */
export async function getLinkedInUsage(userId: string): Promise<LinkedInUsage> {
  const [usedToday, breakdown, salesNav] = await Promise.all([
    getDailyActionTotal(userId),
    getDailyBreakdown(userId),
    hasSalesNavigator(userId),
  ])
  const recommended = salesNav ? RECOMMENDED_DAILY_SALES_NAV : RECOMMENDED_DAILY_CLASSIC
  return {
    usedToday,
    recommended,
    salesNav,
    breakdown,
    warn: usedToday >= recommended * WARN_THRESHOLD,
  }
}
