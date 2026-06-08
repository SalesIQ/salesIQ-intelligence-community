import { NextRequest, NextResponse } from 'next/server'
import { requireAdmin } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import {
  STRIPE_PRICES,
  getCreditPack,
  currencyForCountry,
  type Currency,
} from '@/lib/billing/config'
import { getWorkspaceAccess } from '@/lib/billing/trial'
import { logError } from '@/lib/logger'

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'

/** Return the workspace's Stripe customer id, creating the customer if needed. */
async function getOrCreateCustomer(workspaceId: string, email: string | null): Promise<string> {
  const sub = await prisma.workspaceSubscription.findUnique({
    where: { workspace_id: workspaceId },
  })
  if (sub?.stripe_customer_id) return sub.stripe_customer_id

  const customer = await getStripe().customers.create({
    email: email ?? undefined,
    metadata: { workspaceId },
  })
  await prisma.workspaceSubscription.upsert({
    where: { workspace_id: workspaceId },
    create: { workspace_id: workspaceId, stripe_customer_id: customer.id },
    update: { stripe_customer_id: customer.id },
  })
  return customer.id
}

/**
 * Create a Stripe Checkout Session.
 * Body: `{ mode: 'subscription', country }` or `{ mode: 'topup', packId }`.
 */
export async function POST(req: NextRequest) {
  try {
    const { workspaceId, userId } = await requireAdmin()
    const body = await req.json()
    const stripe = getStripe()

    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    })
    const customerId = await getOrCreateCustomer(workspaceId, user?.email ?? null)

    if (body.mode === 'subscription') {
      if (!STRIPE_PRICES.proSeat) {
        logError('billing-checkout', new Error('STRIPE_PRICE_PRO_SEAT not configured'))
        return NextResponse.json({ error: 'Facturation non configurée' }, { status: 500 })
      }
      const currency: Currency = currencyForCountry(body.country)
      const seats = await prisma.user.count({
        where: { workspace_id: workspaceId, is_active: true },
      })
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        customer: customerId,
        currency,
        line_items: [{ price: STRIPE_PRICES.proSeat, quantity: Math.max(1, seats) }],
        // No Stripe trial: the 14-day trial is handled card-free in-app
        // (see src/lib/billing/trial.ts). Subscribing means paying now.
        subscription_data: {
          metadata: { workspaceId },
        },
        metadata: { workspaceId },
        success_url: `${APP_URL}/settings/billing?success=1`,
        cancel_url: `${APP_URL}/settings/billing?canceled=1`,
      })
      return NextResponse.json({ url: session.url })
    }

    if (body.mode === 'topup') {
      // Credit packs are a subscriber-only add-on. Selling à la carte credits
      // to non-subscribers bypasses the recurring seat revenue that covers
      // fixed costs — and an ended-trial workspace could not even use them.
      const access = await getWorkspaceAccess(workspaceId)
      if (access.state !== 'subscribed') {
        return NextResponse.json({ error: 'subscription_required' }, { status: 403 })
      }
      const pack = getCreditPack(body.packId)
      if (!pack) return NextResponse.json({ error: 'Pack invalide' }, { status: 400 })
      if (!pack.priceId) {
        logError('billing-checkout', new Error(`Stripe price not configured for pack ${pack.id}`))
        return NextResponse.json({ error: 'Facturation non configurée' }, { status: 500 })
      }
      const sub = await prisma.workspaceSubscription.findUnique({
        where: { workspace_id: workspaceId },
      })
      const currency = (sub?.currency as Currency) || 'eur'
      const session = await stripe.checkout.sessions.create({
        mode: 'payment',
        customer: customerId,
        currency,
        line_items: [{ price: pack.priceId, quantity: 1 }],
        metadata: {
          workspaceId,
          creditType: pack.creditType,
          creditAmount: String(pack.amount),
        },
        success_url: `${APP_URL}/settings/billing?topup=1`,
        cancel_url: `${APP_URL}/settings/billing?canceled=1`,
      })
      return NextResponse.json({ url: session.url })
    }

    return NextResponse.json({ error: 'Mode invalide' }, { status: 400 })
  } catch (e) {
    const message = e instanceof Error ? e.message : 'Erreur'
    if (message === 'Unauthorized') return NextResponse.json({ error: message }, { status: 401 })
    if (message === 'Forbidden') return NextResponse.json({ error: message }, { status: 403 })
    logError('billing-checkout', e)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
