/**
 * Card-less trial for SalesIQ Cloud.
 *
 * A new workspace starts a 14-day trial at signup with a small starter credit
 * package — no credit card, no Stripe object. The trial ends when the 14 days
 * elapse OR the starter AI credits are exhausted; either way every productive
 * feature is blocked until the workspace subscribes.
 *
 * Everything here is a no-op outside the Cloud edition (`isCloud()` false) —
 * self-hosters run unlimited and never enter a trial state.
 */
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { isCloud } from '@/lib/edition'
import { logError } from '@/lib/logger'

/** Starter package granted at signup — flat per workspace, not per seat. */
export const TRIAL_AI_CREDITS = 15
export const TRIAL_ENRICH_CREDITS = 1
export const TRIAL_LENGTH_DAYS = 14

/**
 * Start a card-less 14-day trial for a brand-new workspace: sets plan='trial',
 * trial_ends_at = now + 14d, seeds WorkspaceCredits with the flat starter
 * package and writes the ledger rows. No Stripe involvement.
 *
 * No-op outside Cloud. Best-effort — never throws, so a failed trial seed can
 * never break signup.
 */
export async function startTrial(workspaceId: string): Promise<void> {
  if (!isCloud()) return
  try {
    const trialEndsAt = new Date(Date.now() + TRIAL_LENGTH_DAYS * 24 * 60 * 60 * 1000)
    await prisma.$transaction(async (tx) => {
      await tx.workspace.update({
        where: { id: workspaceId },
        data: { plan: 'trial', trial_ends_at: trialEndsAt },
      })
      await tx.workspaceCredits.upsert({
        where: { workspace_id: workspaceId },
        create: {
          workspace_id: workspaceId,
          ai_included: TRIAL_AI_CREDITS,
          enrich_included: TRIAL_ENRICH_CREDITS,
          period_end: null, // a trial is not a paid billing period
        },
        update: {
          ai_included: TRIAL_AI_CREDITS,
          enrich_included: TRIAL_ENRICH_CREDITS,
        },
      })
      await tx.creditLedger.createMany({
        data: [
          {
            workspace_id: workspaceId,
            type: 'ai',
            delta: TRIAL_AI_CREDITS,
            reason: 'trial-grant',
            balance_after: TRIAL_AI_CREDITS,
          },
          {
            workspace_id: workspaceId,
            type: 'enrichment',
            delta: TRIAL_ENRICH_CREDITS,
            reason: 'trial-grant',
            balance_after: TRIAL_ENRICH_CREDITS,
          },
        ],
      })
    })
  } catch (e) {
    logError('trial-start', e)
  }
}

export type WorkspaceAccessState =
  | 'self_hosted' // !isCloud() — unlimited
  | 'trial_active' // on trial, time left AND AI credits left
  | 'trial_ended' // on trial, time elapsed OR AI credits exhausted
  | 'subscribed' // active paid subscription
  | 'canceled' // subscription canceled — blocked like trial_ended
  | 'needs_subscription' // legacy workspace: never had a trial, no subscription

export interface WorkspaceAccess {
  state: WorkspaceAccessState
  /** May the workspace run productive actions (AI, enrichment, cadences, ...)? */
  productive: boolean
  trialEndsAt: Date | null
  /** Whole days left in the trial (0 once ended); null when not on a trial. */
  daysRemaining: number | null
}

/** Stripe subscription statuses that keep a workspace fully unlocked. */
const PRODUCTIVE_SUB_STATUSES = new Set(['active', 'trialing', 'past_due'])

/**
 * Compute a workspace's access state from its plan, trial date and
 * subscription. The single source of truth for "can this workspace act?".
 */
export async function getWorkspaceAccess(workspaceId: string): Promise<WorkspaceAccess> {
  if (!isCloud()) {
    return { state: 'self_hosted', productive: true, trialEndsAt: null, daysRemaining: null }
  }

  const [workspace, sub, credits] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { plan: true, trial_ends_at: true },
    }),
    prisma.workspaceSubscription.findUnique({ where: { workspace_id: workspaceId } }),
    prisma.workspaceCredits.findUnique({ where: { workspace_id: workspaceId } }),
  ])

  // A paid subscription unlocks everything (don't lock a payer on a retry).
  if (sub?.status && PRODUCTIVE_SUB_STATUSES.has(sub.status)) {
    return { state: 'subscribed', productive: true, trialEndsAt: null, daysRemaining: null }
  }
  if (sub?.stripe_subscription_id) {
    // Has a subscription row but not in a productive status → canceled/unpaid.
    return { state: 'canceled', productive: false, trialEndsAt: null, daysRemaining: null }
  }

  // Card-less trial.
  if (workspace?.plan === 'trial' && workspace.trial_ends_at) {
    const aiLeft = (credits?.ai_included ?? 0) + (credits?.ai_topup ?? 0)
    const expiredByTime = Date.now() >= workspace.trial_ends_at.getTime()
    const exhausted = aiLeft <= 0
    const ended = expiredByTime || exhausted
    const daysRemaining = Math.max(
      0,
      Math.ceil((workspace.trial_ends_at.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
    )
    return {
      state: ended ? 'trial_ended' : 'trial_active',
      productive: !ended,
      trialEndsAt: workspace.trial_ends_at,
      daysRemaining,
    }
  }

  // Legacy workspace: no trial ever started, no subscription.
  return { state: 'needs_subscription', productive: false, trialEndsAt: null, daysRemaining: null }
}

/**
 * Route guard for productive endpoints that are NOT credit-gated (email sends,
 * cadence launches, imports, ...). Returns a ready 402 response when the
 * workspace may not act, or null when it may proceed.
 *
 * Usage: `const gate = await assertWorkspaceActive(wsId); if (gate) return gate`
 */
export async function assertWorkspaceActive(workspaceId: string): Promise<NextResponse | null> {
  const access = await getWorkspaceAccess(workspaceId)
  if (access.productive) return null
  return NextResponse.json({ error: 'trial_ended' }, { status: 402 })
}
