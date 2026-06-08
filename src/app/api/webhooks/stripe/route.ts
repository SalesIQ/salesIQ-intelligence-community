import { NextRequest, NextResponse } from 'next/server'
import type Stripe from 'stripe'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { handleEvent } from '@/lib/billing/webhook'
import { logError } from '@/lib/logger'

/** Stripe webhook payloads are small; cap the body to reject memory-pressure
 *  abuse on this unauthenticated endpoint before buffering it. */
const MAX_BODY_BYTES = 1_000_000

export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret) return NextResponse.json({ error: 'webhook not configured' }, { status: 500 })

  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'payload too large' }, { status: 413 })
  }

  const body = await req.text()
  const sig = req.headers.get('stripe-signature')
  if (!sig) return NextResponse.json({ error: 'missing signature' }, { status: 400 })

  let event: Stripe.Event
  try {
    event = getStripe().webhooks.constructEvent(body, sig, secret)
  } catch (e) {
    logError('stripe-webhook-verify', e)
    return NextResponse.json({ error: 'invalid signature' }, { status: 400 })
  }

  // Idempotency — claim the event by inserting its id BEFORE processing. A
  // duplicate delivery hits the primary key and is acknowledged without
  // reprocessing. If the handler then throws, the claim is rolled back so
  // Stripe's retry reprocesses the event.
  try {
    await prisma.processedStripeEvent.create({ data: { id: event.id } })
  } catch {
    const seen = await prisma.processedStripeEvent
      .findUnique({ where: { id: event.id } })
      .catch(() => null)
    if (seen) return NextResponse.json({ received: true, duplicate: true })
    // The claim write failed for a non-duplicate reason — make Stripe retry.
    logError('stripe-webhook-claim', new Error('idempotency write failed'))
    return NextResponse.json({ error: 'idempotency write failed' }, { status: 500 })
  }

  try {
    await handleEvent(event)
  } catch (e) {
    await prisma.processedStripeEvent.delete({ where: { id: event.id } }).catch(() => {})
    logError(`stripe-webhook-${event.type}`, e)
    return NextResponse.json({ error: 'handler failed' }, { status: 500 })
  }

  return NextResponse.json({ received: true })
}
