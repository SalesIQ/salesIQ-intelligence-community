import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import type Stripe from 'stripe'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'
import { handleEvent } from '@/lib/billing/webhook'

// `invoice.paid` re-fetches the subscription from Stripe — mock that one call.
const { retrieveMock } = vi.hoisted(() => ({ retrieveMock: vi.fn() }))
vi.mock('@/lib/stripe', () => ({
  getStripe: () => ({ subscriptions: { retrieve: retrieveMock } }),
}))

// The handler emits owner-alert events best-effort; stub the client so tests
// don't hit a (missing) Inngest dev server and burn time on retry backoff.
vi.mock('@/lib/inngest', () => ({
  inngest: { send: vi.fn().mockResolvedValue(undefined) },
}))

const TABLES = ['credit_ledger', 'workspace_credits', 'workspace_subscriptions', 'workspaces']

const PERIOD_1 = 1893456000 // 2030-01-01
const PERIOD_2 = 1896134400 // 2030-02-01

/** Minimal Stripe.Subscription shaped enough for the webhook handler. */
function makeSub(
  over: Record<string, unknown> = {},
  seats = 1,
  periodEnd: number = PERIOD_1,
): Stripe.Subscription {
  return {
    id: 'sub_test',
    customer: 'cus_test',
    status: 'active',
    currency: 'eur',
    metadata: {},
    items: { data: [{ id: 'si_1', quantity: seats, current_period_end: periodEnd }] },
    ...over,
  } as unknown as Stripe.Subscription
}

function event(type: string, object: unknown): Stripe.Event {
  return { id: `evt_${Math.random()}`, type, data: { object } } as unknown as Stripe.Event
}

describe('Stripe webhook — handleEvent', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  describe('customer.subscription.created', () => {
    it('mirrors the subscription, sets plan to pro and grants the seat allowance', async () => {
      const ws = await factories.workspace()
      await handleEvent(
        event('customer.subscription.created', makeSub({ metadata: { workspaceId: ws.id } })),
      )

      const sub = await getTestPrisma().workspaceSubscription.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(sub).toMatchObject({ status: 'active', seats: 1, stripe_subscription_id: 'sub_test' })

      const workspace = await getTestPrisma().workspace.findUnique({ where: { id: ws.id } })
      expect(workspace?.plan).toBe('pro')

      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits).toMatchObject({ ai_included: 1000, enrich_included: 60 })
    })

    it('sets plan to trial for a trialing subscription and still grants credits', async () => {
      const ws = await factories.workspace()
      await handleEvent(
        event(
          'customer.subscription.created',
          makeSub({ metadata: { workspaceId: ws.id }, status: 'trialing' }),
        ),
      )

      const workspace = await getTestPrisma().workspace.findUnique({ where: { id: ws.id } })
      expect(workspace?.plan).toBe('trial')
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits?.ai_included).toBe(1000)
    })

    it('scales the allowance by seat count', async () => {
      const ws = await factories.workspace()
      await handleEvent(
        event('customer.subscription.created', makeSub({ metadata: { workspaceId: ws.id } }, 3)),
      )
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits).toMatchObject({ ai_included: 3000, enrich_included: 180 })
    })

    it('resolves the workspace by customer id when metadata is absent', async () => {
      const ws = await factories.workspace()
      await getTestPrisma().workspaceSubscription.create({
        data: { workspace_id: ws.id, stripe_customer_id: 'cus_fallback' },
      })
      await handleEvent(
        event('customer.subscription.created', makeSub({ customer: 'cus_fallback', metadata: {} })),
      )
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits?.ai_included).toBe(1000)
    })
  })

  describe('customer.subscription.updated', () => {
    it('updates seats but does not re-grant within the same billing period', async () => {
      const ws = await factories.workspace()
      await handleEvent(
        event('customer.subscription.created', makeSub({ metadata: { workspaceId: ws.id } }, 1)),
      )
      // Mid-cycle seat change — same period, more seats.
      await handleEvent(
        event('customer.subscription.updated', makeSub({ metadata: { workspaceId: ws.id } }, 5)),
      )

      const sub = await getTestPrisma().workspaceSubscription.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(sub?.seats).toBe(5)
      // Allowance untouched — still the single-seat grant from creation.
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits?.ai_included).toBe(1000)
    })

    it('re-grants the allowance when the billing period advances (renewal)', async () => {
      const ws = await factories.workspace()
      await handleEvent(
        event(
          'customer.subscription.created',
          makeSub({ metadata: { workspaceId: ws.id } }, 1, PERIOD_1),
        ),
      )
      // Renewal — new period boundary.
      await handleEvent(
        event(
          'customer.subscription.updated',
          makeSub({ metadata: { workspaceId: ws.id } }, 1, PERIOD_2),
        ),
      )
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits?.ai_included).toBe(1000) // reset for the new period
      expect(credits?.period_end?.getTime()).toBe(PERIOD_2 * 1000)
    })
  })

  describe('customer.subscription.deleted', () => {
    it('sets the plan back to free and revokes the monthly allowance', async () => {
      const ws = await factories.workspace()
      await handleEvent(
        event('customer.subscription.created', makeSub({ metadata: { workspaceId: ws.id } })),
      )
      await handleEvent(
        event(
          'customer.subscription.deleted',
          makeSub({ metadata: { workspaceId: ws.id }, status: 'canceled' }),
        ),
      )
      const workspace = await getTestPrisma().workspace.findUnique({ where: { id: ws.id } })
      expect(workspace?.plan).toBe('free')
      // Included allowance is zeroed so a churned workspace can't keep spending.
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits?.ai_included).toBe(0)
      expect(credits?.enrich_included).toBe(0)
    })
  })

  describe('checkout.session.completed', () => {
    it('adds top-up credits for a one-time pack purchase', async () => {
      const ws = await factories.workspace()
      await handleEvent(
        event('checkout.session.completed', {
          mode: 'payment',
          metadata: { workspaceId: ws.id, creditType: 'ai', creditAmount: '500' },
        }),
      )
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits?.ai_topup).toBe(500)
    })

    it('ignores a session that is not a credit-pack payment', async () => {
      const ws = await factories.workspace()
      await handleEvent(event('checkout.session.completed', { mode: 'subscription', metadata: {} }))
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits).toBeNull()
    })
  })

  describe('invoice.paid', () => {
    it('re-fetches the subscription and grants for the period', async () => {
      const ws = await factories.workspace()
      retrieveMock.mockResolvedValue(makeSub({ metadata: { workspaceId: ws.id } }))

      // Stripe API 2025+ nests the subscription link under `parent`.
      await handleEvent(
        event('invoice.paid', {
          parent: { subscription_details: { subscription: 'sub_test' } },
        }),
      )

      expect(retrieveMock).toHaveBeenCalledWith('sub_test')
      const credits = await getTestPrisma().workspaceCredits.findUnique({
        where: { workspace_id: ws.id },
      })
      expect(credits?.ai_included).toBe(1000)
    })
  })
})
