import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'
import {
  assertCredits,
  consumeCredits,
  grantMonthlyCredits,
  revokeMonthlyCredits,
  addTopupCredits,
  getCreditBalance,
  InsufficientCreditsError,
} from '@/lib/credits/service'
import { checkCredits } from '@/lib/credits/guard'

const TABLES = ['credit_ledger', 'workspace_credits', 'workspace_subscriptions', 'workspaces']

/** Run `fn` with the Cloud edition flag temporarily off, then restore it. */
async function withSelfHosted(fn: () => Promise<void>) {
  vi.stubEnv('SALESIQ_CLOUD', '')
  try {
    await fn()
  } finally {
    vi.stubEnv('SALESIQ_CLOUD', 'true')
  }
}

/**
 * Give a workspace an active subscription so the trial/subscription access gate
 * in `assertCredits` lets it through — isolating the credit-balance behaviour.
 * (In production, `included` credits only exist alongside a subscription.)
 */
function activateSubscription(workspaceId: string) {
  return getTestPrisma().workspaceSubscription.create({
    data: {
      workspace_id: workspaceId,
      stripe_customer_id: 'cus_test',
      stripe_subscription_id: 'sub_test',
      status: 'active',
    },
  })
}

describe('credit ledger service', () => {
  // Every function in the service is a no-op unless the Cloud edition is on.
  beforeAll(() => vi.stubEnv('SALESIQ_CLOUD', 'true'))
  afterAll(() => {
    vi.unstubAllEnvs()
    return disconnectTestPrisma()
  })
  beforeEach(() => truncate(TABLES))

  describe('grantMonthlyCredits', () => {
    it('seeds the allowance at seats × per-seat allocation', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 2, new Date('2026-06-01'))

      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row).toMatchObject({ ai_included: 2000, enrich_included: 120 })

      const ledger = await getTestPrisma().creditLedger.findMany({ where: { workspace_id: ws.id } })
      expect(ledger).toHaveLength(2)
      expect(ledger.every((l) => l.reason === 'monthly-grant')).toBe(true)
    })

    it('resets the included allowance on renewal but preserves purchased top-up', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await addTopupCredits(ws.id, 'ai', 500)
      // Consume part of the first month so a reset is observable.
      await consumeCredits(ws.id, 'ai', 300, 'brainstorm')

      await grantMonthlyCredits(ws.id, 2, new Date('2026-07-01'))

      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row?.ai_included).toBe(2000) // reset to 2 seats × 1000
      expect(row?.ai_topup).toBe(500) // purchased credit untouched
    })

    it('is idempotent within the same billing period', async () => {
      const ws = await factories.workspace()
      const period = new Date('2026-06-01')
      await grantMonthlyCredits(ws.id, 1, period)
      await consumeCredits(ws.id, 'ai', 400, 'brainstorm')
      // Same period (re-delivered webhook / overlapping events) — must NOT reset.
      await grantMonthlyCredits(ws.id, 1, period)

      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row?.ai_included).toBe(600) // usage preserved, not reset to 1000
    })
  })

  describe('revokeMonthlyCredits', () => {
    it('zeroes the included allowance but keeps purchased top-up', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 2, new Date('2026-06-01'))
      await addTopupCredits(ws.id, 'ai', 300)
      await revokeMonthlyCredits(ws.id)

      const balance = await getCreditBalance(ws.id)
      expect(balance.ai).toMatchObject({ included: 0, topup: 300 })
      expect(balance.enrichment.included).toBe(0)

      const ledger = await getTestPrisma().creditLedger.findFirst({
        where: { workspace_id: ws.id, reason: 'subscription-canceled', type: 'ai' },
      })
      expect(ledger?.delta).toBe(-2000)
      expect(ledger?.balance_after).toBe(300)
    })
  })

  describe('addTopupCredits', () => {
    it('increments the top-up balance and records a topup ledger row', async () => {
      const ws = await factories.workspace()
      await addTopupCredits(ws.id, 'ai', 500)
      await addTopupCredits(ws.id, 'ai', 200)

      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row?.ai_topup).toBe(700)

      const ledger = await getTestPrisma().creditLedger.findMany({
        where: { workspace_id: ws.id, reason: 'topup' },
      })
      expect(ledger).toHaveLength(2)
      expect(ledger.every((l) => l.delta > 0)).toBe(true)
    })

    it('is a no-op for a non-positive amount', async () => {
      const ws = await factories.workspace()
      await addTopupCredits(ws.id, 'enrichment', 0)
      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row).toBeNull()
    })
  })

  describe('getCreditBalance', () => {
    it('returns zero balances for a workspace with no credits row', async () => {
      const ws = await factories.workspace()
      const balance = await getCreditBalance(ws.id)
      expect(balance.ai.total).toBe(0)
      expect(balance.enrichment.total).toBe(0)
      expect(balance.periodEnd).toBeNull()
    })

    it('reports total as included + top-up', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await addTopupCredits(ws.id, 'ai', 250)

      const balance = await getCreditBalance(ws.id)
      expect(balance.ai).toMatchObject({ included: 1000, topup: 250, total: 1250 })
      expect(balance.enrichment.total).toBe(60)
    })
  })

  describe('assertCredits', () => {
    it('throws InsufficientCreditsError when the balance is too low', async () => {
      const ws = await factories.workspace()
      await activateSubscription(ws.id)
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await expect(assertCredits(ws.id, 'enrichment', 100)).rejects.toBeInstanceOf(
        InsufficientCreditsError,
      )
    })

    it('carries the credit type on the thrown error', async () => {
      const ws = await factories.workspace()
      await activateSubscription(ws.id)
      await assertCredits(ws.id, 'ai', 5).catch((e: unknown) => {
        expect(e).toBeInstanceOf(InsufficientCreditsError)
        expect((e as InsufficientCreditsError).creditType).toBe('ai')
      })
      expect.assertions(2)
    })

    it('passes when the balance covers the amount', async () => {
      const ws = await factories.workspace()
      await activateSubscription(ws.id)
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await expect(assertCredits(ws.id, 'ai', 1000)).resolves.toBeUndefined()
    })

    it('is a no-op outside the Cloud edition', async () => {
      const ws = await factories.workspace()
      await withSelfHosted(async () => {
        // No credits row at all, yet the check must not throw self-hosted.
        await expect(assertCredits(ws.id, 'ai', 999_999)).resolves.toBeUndefined()
      })
    })
  })

  describe('consumeCredits', () => {
    it('draws down the monthly allowance first', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await consumeCredits(ws.id, 'ai', 5, 'brainstorm')

      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row?.ai_included).toBe(995)
      expect(row?.ai_topup).toBe(0)
    })

    it('overflows into purchased top-up once the allowance is exhausted', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await addTopupCredits(ws.id, 'ai', 50)
      await consumeCredits(ws.id, 'ai', 1000, 'monthly-grant') // exact allowance
      await consumeCredits(ws.id, 'ai', 30, 'brainstorm') // spills into top-up

      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row?.ai_included).toBe(0)
      expect(row?.ai_topup).toBe(20)
    })

    it('clamps at zero — never deducts more than the balance', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await consumeCredits(ws.id, 'enrichment', 1000, 'over-spend') // only 60 available

      const balance = await getCreditBalance(ws.id)
      expect(balance.enrichment.total).toBe(0)

      const ledger = await getTestPrisma().creditLedger.findFirst({
        where: { workspace_id: ws.id, type: 'enrichment', reason: 'over-spend' },
      })
      expect(ledger?.delta).toBe(-60) // clamped to what existed
      expect(ledger?.balance_after).toBe(0)
    })

    it('records consumption as a negative ledger delta', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await consumeCredits(ws.id, 'ai', 5, 'brainstorm')

      const ledger = await getTestPrisma().creditLedger.findFirst({
        where: { workspace_id: ws.id, reason: 'brainstorm' },
      })
      expect(ledger?.delta).toBe(-5)
      expect(ledger?.balance_after).toBe(995)
    })

    it('never throws for an unknown workspace (metering must not break the action)', async () => {
      await expect(
        consumeCredits('nonexistent-workspace-id', 'ai', 5, 'brainstorm'),
      ).resolves.toBeUndefined()
    })

    it('is a no-op outside the Cloud edition', async () => {
      const ws = await factories.workspace()
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      await withSelfHosted(async () => {
        await consumeCredits(ws.id, 'ai', 100, 'brainstorm')
      })
      const row = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(row?.ai_included).toBe(1000) // untouched
    })
  })

  describe('checkCredits route guard', () => {
    it('returns a 402 response when the workspace is out of credits', async () => {
      const ws = await factories.workspace()
      await activateSubscription(ws.id)
      const res = await checkCredits(ws.id, 'ai', 5)
      expect(res).not.toBeNull()
      expect(res?.status).toBe(402)
      const body = await res!.json()
      expect(body).toMatchObject({ error: 'insufficient_credits', creditType: 'ai' })
    })

    it('returns null when the workspace can afford the action', async () => {
      const ws = await factories.workspace()
      await activateSubscription(ws.id)
      await grantMonthlyCredits(ws.id, 1, new Date('2026-06-01'))
      const res = await checkCredits(ws.id, 'ai', 5)
      expect(res).toBeNull()
    })
  })
})
