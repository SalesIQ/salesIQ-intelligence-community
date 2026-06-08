import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'
import {
  startTrial,
  getWorkspaceAccess,
  assertWorkspaceActive,
  TRIAL_AI_CREDITS,
  TRIAL_ENRICH_CREDITS,
} from '@/lib/billing/trial'
import { assertCredits, TrialEndedError, InsufficientCreditsError } from '@/lib/credits/service'
import { checkCredits } from '@/lib/credits/guard'

const TABLES = ['credit_ledger', 'workspace_credits', 'workspace_subscriptions', 'workspaces']

const DAY = 24 * 60 * 60 * 1000

/** Seed a workspace credits row directly (bypasses the Stripe webhook). */
function seedCredits(
  workspaceId: string,
  ai: number,
  enrich: number,
  periodEnd: Date | null = null,
) {
  return getTestPrisma().workspaceCredits.create({
    data: {
      workspace_id: workspaceId,
      ai_included: ai,
      enrich_included: enrich,
      period_end: periodEnd,
    },
  })
}

describe('card-less trial', () => {
  beforeAll(() => vi.stubEnv('SALESIQ_CLOUD', 'true'))
  afterAll(() => {
    vi.unstubAllEnvs()
    return disconnectTestPrisma()
  })
  beforeEach(() => truncate(TABLES))

  describe('startTrial', () => {
    it('sets plan, trial date and the flat starter package', async () => {
      const ws = await factories.workspace({ plan: 'starter' })
      await startTrial(ws.id)

      const row = await getTestPrisma().workspace.findUnique({ where: { id: ws.id } })
      expect(row?.plan).toBe('trial')
      expect(row?.trial_ends_at).toBeInstanceOf(Date)
      // ~14 days out (allow a minute of test runtime drift).
      const days = (row!.trial_ends_at!.getTime() - Date.now()) / DAY
      expect(days).toBeGreaterThan(13.9)
      expect(days).toBeLessThan(14.1)

      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits).toMatchObject({
        ai_included: TRIAL_AI_CREDITS,
        enrich_included: TRIAL_ENRICH_CREDITS,
        period_end: null,
      })

      const ledger = await getTestPrisma().creditLedger.findMany({ where: { workspace_id: ws.id } })
      expect(ledger).toHaveLength(2)
      expect(ledger.every((l) => l.reason === 'trial-grant')).toBe(true)
    })

    it('is a no-op outside the Cloud edition', async () => {
      vi.stubEnv('SALESIQ_CLOUD', '')
      try {
        const ws = await factories.workspace({ plan: 'starter' })
        await startTrial(ws.id)
        const row = await getTestPrisma().workspace.findUnique({ where: { id: ws.id } })
        expect(row?.plan).toBe('starter')
        expect(row?.trial_ends_at).toBeNull()
        const credits = await getTestPrisma().workspaceCredits.findUnique({
          where: { workspace_id: ws.id },
        })
        expect(credits).toBeNull()
      } finally {
        vi.stubEnv('SALESIQ_CLOUD', 'true')
      }
    })
  })

  describe('getWorkspaceAccess', () => {
    it('is trial_active for a fresh trial', async () => {
      const ws = await factories.workspace({ plan: 'starter' })
      await startTrial(ws.id)

      const access = await getWorkspaceAccess(ws.id)
      expect(access.state).toBe('trial_active')
      expect(access.productive).toBe(true)
      expect(access.daysRemaining).toBe(14)
    })

    it('is trial_ended once the trial date has passed', async () => {
      const ws = await factories.workspace({
        plan: 'trial',
        trial_ends_at: new Date(Date.now() - DAY),
      })
      await seedCredits(ws.id, TRIAL_AI_CREDITS, TRIAL_ENRICH_CREDITS)

      const access = await getWorkspaceAccess(ws.id)
      expect(access.state).toBe('trial_ended')
      expect(access.productive).toBe(false)
    })

    it('is trial_ended once AI credits are exhausted, even with days left', async () => {
      const ws = await factories.workspace({
        plan: 'trial',
        trial_ends_at: new Date(Date.now() + 10 * DAY),
      })
      await seedCredits(ws.id, 0, TRIAL_ENRICH_CREDITS)

      const access = await getWorkspaceAccess(ws.id)
      expect(access.state).toBe('trial_ended')
      expect(access.productive).toBe(false)
    })

    it('is subscribed when an active subscription exists, regardless of trial date', async () => {
      const ws = await factories.workspace({
        plan: 'trial',
        trial_ends_at: new Date(Date.now() - DAY),
      })
      await getTestPrisma().workspaceSubscription.create({
        data: {
          workspace_id: ws.id,
          stripe_customer_id: 'cus_test',
          stripe_subscription_id: 'sub_test',
          status: 'active',
        },
      })

      const access = await getWorkspaceAccess(ws.id)
      expect(access.state).toBe('subscribed')
      expect(access.productive).toBe(true)
    })

    it('is needs_subscription for a legacy workspace (no trial, no subscription)', async () => {
      const ws = await factories.workspace({ plan: 'starter' })
      const access = await getWorkspaceAccess(ws.id)
      expect(access.state).toBe('needs_subscription')
      expect(access.productive).toBe(false)
    })

    it('is self_hosted (unlimited) outside the Cloud edition', async () => {
      vi.stubEnv('SALESIQ_CLOUD', '')
      try {
        const ws = await factories.workspace({ plan: 'starter' })
        const access = await getWorkspaceAccess(ws.id)
        expect(access.state).toBe('self_hosted')
        expect(access.productive).toBe(true)
      } finally {
        vi.stubEnv('SALESIQ_CLOUD', 'true')
      }
    })
  })

  describe('enforcement', () => {
    it('assertCredits throws TrialEndedError when the trial has ended', async () => {
      const ws = await factories.workspace({
        plan: 'trial',
        trial_ends_at: new Date(Date.now() - DAY),
      })
      await seedCredits(ws.id, TRIAL_AI_CREDITS, TRIAL_ENRICH_CREDITS)

      await expect(assertCredits(ws.id, 'ai', 1)).rejects.toBeInstanceOf(TrialEndedError)
    })

    it('assertCredits throws InsufficientCreditsError when the trial is active but short', async () => {
      const ws = await factories.workspace({ plan: 'starter' })
      await startTrial(ws.id)

      // Trial is active (15 AI credits) but the request exceeds the balance.
      await expect(assertCredits(ws.id, 'ai', 100)).rejects.toBeInstanceOf(InsufficientCreditsError)
    })

    it('assertCredits passes when the trial is active and credits suffice', async () => {
      const ws = await factories.workspace({ plan: 'starter' })
      await startTrial(ws.id)
      await expect(assertCredits(ws.id, 'ai', 5)).resolves.toBeUndefined()
    })

    it('checkCredits returns a 402 trial_ended response for an ended trial', async () => {
      const ws = await factories.workspace({
        plan: 'trial',
        trial_ends_at: new Date(Date.now() - DAY),
      })
      await seedCredits(ws.id, TRIAL_AI_CREDITS, TRIAL_ENRICH_CREDITS)

      const res = await checkCredits(ws.id, 'ai', 1)
      expect(res?.status).toBe(402)
      expect(await res?.json()).toEqual({ error: 'trial_ended' })
    })

    it('assertWorkspaceActive returns 402 for an ended trial and null when active', async () => {
      const ended = await factories.workspace({
        plan: 'trial',
        trial_ends_at: new Date(Date.now() - DAY),
      })
      await seedCredits(ended.id, TRIAL_AI_CREDITS, TRIAL_ENRICH_CREDITS)
      const blocked = await assertWorkspaceActive(ended.id)
      expect(blocked?.status).toBe(402)
      expect(await blocked?.json()).toEqual({ error: 'trial_ended' })

      const active = await factories.workspace({ plan: 'starter' })
      await startTrial(active.id)
      expect(await assertWorkspaceActive(active.id)).toBeNull()
    })
  })
})
