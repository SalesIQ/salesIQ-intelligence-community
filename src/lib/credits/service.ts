/**
 * Credit balance enforcement for SalesIQ Cloud.
 *
 * - `assertCredits` is the gate: call it before an expensive action to reject
 *   early (HTTP 402) when the workspace is out of credits.
 * - `consumeCredits` is the settlement: call it after the action succeeds. It
 *   is atomic (advisory-locked transaction), clamps at zero and never throws —
 *   a completed action must never fail because of metering.
 * - `grantMonthlyCredits` / `addTopupCredits` are written by the Stripe webhook.
 *
 * Every function is a no-op outside the Cloud edition (`isCloud()` false).
 */
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { isCloud } from '@/lib/edition'
import { getWorkspaceAccess } from '@/lib/billing/trial'
import { ALLOCATION_PER_SEAT } from './cost'

export type CreditType = 'ai' | 'enrichment'

/** Thrown by `assertCredits` when a workspace lacks the requested credits. */
export class InsufficientCreditsError extends Error {
  readonly creditType: CreditType
  constructor(creditType: CreditType) {
    super(`Insufficient ${creditType} credits`)
    this.name = 'InsufficientCreditsError'
    this.creditType = creditType
  }
}

/** Thrown by `assertCredits` when the workspace's card-less trial has ended
 *  (14 days elapsed or trial AI credits exhausted) and it has no subscription. */
export class TrialEndedError extends Error {
  constructor() {
    super('Trial ended')
    this.name = 'TrialEndedError'
  }
}

interface CreditsRow {
  ai_included: number
  ai_topup: number
  enrich_included: number
  enrich_topup: number
}

function included(row: CreditsRow, type: CreditType): number {
  return type === 'ai' ? row.ai_included : row.enrich_included
}

function topup(row: CreditsRow, type: CreditType): number {
  return type === 'ai' ? row.ai_topup : row.enrich_topup
}

/** Current balances for a workspace (total = monthly allowance + purchased). */
export async function getCreditBalance(workspaceId: string) {
  const row = await prisma.workspaceCredits.findUnique({ where: { workspace_id: workspaceId } })
  const ai = { included: row?.ai_included ?? 0, topup: row?.ai_topup ?? 0 }
  const enrichment = { included: row?.enrich_included ?? 0, topup: row?.enrich_topup ?? 0 }
  return {
    ai: { ...ai, total: ai.included + ai.topup },
    enrichment: { ...enrichment, total: enrichment.included + enrichment.topup },
    periodEnd: row?.period_end ?? null,
  }
}

/**
 * Reject early if the workspace cannot afford `amount` credits of `type`.
 * No-op outside the Cloud edition.
 */
export async function assertCredits(
  workspaceId: string,
  type: CreditType,
  amount: number,
): Promise<void> {
  if (!isCloud() || amount <= 0) return
  // A workspace whose trial has ended (or that has no trial/subscription) may
  // not run productive actions at all — reject before checking the balance.
  const access = await getWorkspaceAccess(workspaceId)
  if (!access.productive) throw new TrialEndedError()
  const row = await prisma.workspaceCredits.findUnique({ where: { workspace_id: workspaceId } })
  const available = row ? included(row, type) + topup(row, type) : 0
  if (available < amount) throw new InsufficientCreditsError(type)
}

/**
 * Atomically deduct credits (monthly allowance first, then purchased top-up)
 * and append a ledger row. Clamps at zero, never throws — the action it bills
 * has already happened. No-op outside the Cloud edition.
 */
export async function consumeCredits(
  workspaceId: string,
  type: CreditType,
  amount: number,
  reason: string,
): Promise<void> {
  if (!isCloud() || amount <= 0) return
  try {
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`
      const row = await tx.workspaceCredits.findUnique({ where: { workspace_id: workspaceId } })
      if (!row) return
      const inc = included(row, type)
      const top = topup(row, type)
      const toDeduct = Math.min(amount, inc + top)
      if (toDeduct <= 0) return
      const fromIncluded = Math.min(inc, toDeduct)
      const fromTopup = toDeduct - fromIncluded
      await tx.workspaceCredits.update({
        where: { workspace_id: workspaceId },
        data:
          type === 'ai'
            ? { ai_included: inc - fromIncluded, ai_topup: top - fromTopup }
            : { enrich_included: inc - fromIncluded, enrich_topup: top - fromTopup },
      })
      await tx.creditLedger.create({
        data: {
          workspace_id: workspaceId,
          type,
          delta: -toDeduct,
          reason,
          balance_after: inc + top - toDeduct,
        },
      })
    })
  } catch (e) {
    logError('credits-consume', e)
  }
}

/**
 * Reset the monthly allowance to `seats × allocation`. Purchased top-up credits
 * are left untouched. Called by the Stripe webhook on each renewal.
 *
 * Idempotent per billing period: if the allowance for `periodEnd` was already
 * granted, this is a no-op. That makes it safe to call from several webhook
 * events (`subscription.created`, `subscription.updated`, `invoice.paid`) —
 * whichever fires first wins, the rest skip.
 */
export async function grantMonthlyCredits(
  workspaceId: string,
  seats: number,
  periodEnd: Date,
): Promise<void> {
  const ai = seats * ALLOCATION_PER_SEAT.ai
  const enrich = seats * ALLOCATION_PER_SEAT.enrichment
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`
    const existing = await tx.workspaceCredits.findUnique({ where: { workspace_id: workspaceId } })
    // Already granted for this period — skip so a re-delivered webhook or a
    // mid-cycle event never wipes the customer's accumulated usage.
    if (existing?.period_end && existing.period_end.getTime() === periodEnd.getTime()) {
      return
    }
    await tx.workspaceCredits.upsert({
      where: { workspace_id: workspaceId },
      create: {
        workspace_id: workspaceId,
        ai_included: ai,
        enrich_included: enrich,
        period_end: periodEnd,
      },
      update: { ai_included: ai, enrich_included: enrich, period_end: periodEnd },
    })
    await tx.creditLedger.createMany({
      data: [
        {
          workspace_id: workspaceId,
          type: 'ai',
          delta: ai,
          reason: 'monthly-grant',
          balance_after: ai + (existing?.ai_topup ?? 0),
        },
        {
          workspace_id: workspaceId,
          type: 'enrichment',
          delta: enrich,
          reason: 'monthly-grant',
          balance_after: enrich + (existing?.enrich_topup ?? 0),
        },
      ],
    })
  })
}

/** Add purchased top-up credits (called by the Stripe webhook on pack purchase). */
export async function addTopupCredits(
  workspaceId: string,
  type: CreditType,
  amount: number,
): Promise<void> {
  if (amount <= 0) return
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`
    const row = await tx.workspaceCredits.upsert({
      where: { workspace_id: workspaceId },
      create: {
        workspace_id: workspaceId,
        ai_topup: type === 'ai' ? amount : 0,
        enrich_topup: type === 'enrichment' ? amount : 0,
      },
      update:
        type === 'ai'
          ? { ai_topup: { increment: amount } }
          : { enrich_topup: { increment: amount } },
    })
    await tx.creditLedger.create({
      data: {
        workspace_id: workspaceId,
        type,
        delta: amount,
        reason: 'topup',
        balance_after:
          type === 'ai' ? row.ai_included + row.ai_topup : row.enrich_included + row.enrich_topup,
      },
    })
  })
}

/**
 * Zero the monthly allowance. Purchased top-up credits are kept — the customer
 * paid for those. Called by the Stripe webhook when a subscription is canceled,
 * so a churned workspace can no longer spend its included allowance.
 */
export async function revokeMonthlyCredits(workspaceId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${workspaceId}))`
    const row = await tx.workspaceCredits.findUnique({ where: { workspace_id: workspaceId } })
    if (!row || (row.ai_included === 0 && row.enrich_included === 0)) return
    await tx.workspaceCredits.update({
      where: { workspace_id: workspaceId },
      data: { ai_included: 0, enrich_included: 0, period_end: null },
    })
    await tx.creditLedger.createMany({
      data: [
        {
          workspace_id: workspaceId,
          type: 'ai',
          delta: -row.ai_included,
          reason: 'subscription-canceled',
          balance_after: row.ai_topup,
        },
        {
          workspace_id: workspaceId,
          type: 'enrichment',
          delta: -row.enrich_included,
          reason: 'subscription-canceled',
          balance_after: row.enrich_topup,
        },
      ],
    })
  })
}
