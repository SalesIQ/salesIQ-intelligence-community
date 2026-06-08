/**
 * Stripe webhook event handling for SalesIQ Cloud.
 *
 * `handleEvent` is the pure dispatch: given a verified Stripe event it mirrors
 * subscription state into the database and grants/tops-up credits. Signature
 * verification and idempotency live in the route — this module is the part
 * worth testing in isolation.
 */
import type Stripe from 'stripe'
import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { inngest } from '@/lib/inngest'
import { logError } from '@/lib/logger'
import {
  grantMonthlyCredits,
  addTopupCredits,
  revokeMonthlyCredits,
  type CreditType,
} from '@/lib/credits/service'
import { disconnectUnipileForWorkspace } from '@/lib/unipile-disconnect'

/** Stripe subscription → workspace id (set as metadata at checkout, with a
 *  customer-id fallback). */
async function resolveWorkspaceId(sub: Stripe.Subscription): Promise<string | null> {
  if (sub.metadata?.workspaceId) return sub.metadata.workspaceId
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id
  const row = await prisma.workspaceSubscription.findFirst({
    where: { stripe_customer_id: customerId },
  })
  return row?.workspace_id ?? null
}

/** `current_period_end` moved onto the subscription item in recent API
 *  versions; fall back to the subscription level for older ones. */
function periodEndOf(sub: Stripe.Subscription): Date | null {
  const item = sub.items.data[0]
  const unix: number | null =
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (item as any)?.current_period_end ?? (sub as any).current_period_end ?? null
  return unix ? new Date(unix * 1000) : null
}

/** Mirror a Stripe subscription into WorkspaceSubscription + Workspace.plan. */
async function syncSubscription(sub: Stripe.Subscription): Promise<string | null> {
  const workspaceId = await resolveWorkspaceId(sub)
  if (!workspaceId) return null

  const seats = sub.items.data[0]?.quantity ?? 1
  const periodEnd = periodEndOf(sub)
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id

  await prisma.workspaceSubscription.upsert({
    where: { workspace_id: workspaceId },
    create: {
      workspace_id: workspaceId,
      stripe_customer_id: customerId,
      stripe_subscription_id: sub.id,
      status: sub.status,
      seats,
      currency: sub.currency,
      current_period_end: periodEnd,
    },
    update: {
      stripe_subscription_id: sub.id,
      status: sub.status,
      seats,
      currency: sub.currency,
      current_period_end: periodEnd,
    },
  })

  await prisma.workspace.update({
    where: { id: workspaceId },
    data: {
      plan:
        sub.status === 'trialing'
          ? 'trial'
          : sub.status === 'active'
            ? 'pro'
            : sub.status === 'canceled'
              ? 'free'
              : undefined,
      // A paid subscription supersedes any card-less trial — clear the date.
      trial_ends_at: sub.status === 'active' ? null : undefined,
    },
  })

  return workspaceId
}

/**
 * Reset the monthly allowance for the subscription's current period.
 * `grantMonthlyCredits` is idempotent per period, so this is safe to call from
 * `subscription.created`, `subscription.updated` (renewal) and `invoice.paid`.
 */
async function grantForPeriod(sub: Stripe.Subscription): Promise<void> {
  if (sub.status !== 'active' && sub.status !== 'trialing') return
  const periodEnd = periodEndOf(sub)
  if (!periodEnd) return // no period boundary — don't grant against a guessed date
  const workspaceId = await resolveWorkspaceId(sub)
  if (!workspaceId) return
  const seats = sub.items.data[0]?.quantity ?? 1
  await grantMonthlyCredits(workspaceId, seats, periodEnd)
}

/** Stripe API 2025+ moved the invoice→subscription link under `parent`. */
function subscriptionIdOfInvoice(invoice: Stripe.Invoice): string | null {
  const ref = invoice.parent?.subscription_details?.subscription
  if (ref) return typeof ref === 'string' ? ref : ref.id
  // Fallback for older API versions that still carry the top-level field.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const legacy = (invoice as any).subscription
  return typeof legacy === 'string' ? legacy : null
}

/** Apply the effects of a verified Stripe event. */
export async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session
      // One-time credit pack purchase.
      if (session.mode === 'payment' && session.metadata?.creditType) {
        const workspaceId = session.metadata.workspaceId
        const creditType = session.metadata.creditType as CreditType
        const amount = parseInt(session.metadata.creditAmount ?? '0', 10)
        if (workspaceId && amount > 0) {
          await addTopupCredits(workspaceId, creditType, amount)
          // Alert the product owner (no-op when Resend env vars are unset).
          await inngest
            .send({
              name: 'owner/credits-purchased',
              data: {
                workspaceId,
                creditType,
                amount,
                amountPaid: session.amount_total,
                currency: session.currency,
              },
            })
            .catch((err) => logError('billing.webhook', err))
        }
      }
      break
    }
    // Initial subscription (incl. trial start) — sync + grant the allowance.
    case 'customer.subscription.created': {
      const sub = event.data.object as Stripe.Subscription
      const workspaceId = await syncSubscription(sub)
      await grantForPeriod(sub)
      // Alert the product owner of the new paying workspace (no-op when Resend
      // env vars are unset). Not emitted on `subscription.updated` — that fires
      // for renewals and seat changes, not a brand-new customer.
      if (workspaceId) {
        await inngest
          .send({
            name: 'owner/subscription-started',
            data: {
              workspaceId,
              seats: sub.items.data[0]?.quantity ?? 1,
              currency: sub.currency,
            },
          })
          .catch((err) => logError('billing.webhook', err))
      }
      break
    }
    // Mid-cycle changes (seats, status) AND renewals — sync, then grant.
    // grantForPeriod is period-idempotent: a seat change is a no-op, a renewal
    // (period advanced) resets the allowance.
    case 'customer.subscription.updated': {
      const sub = event.data.object as Stripe.Subscription
      await syncSubscription(sub)
      await grantForPeriod(sub)
      break
    }
    // Cancellation — sync to `free`, revoke the included allowance, and release
    // every LinkedIn Unipile seat so we stop paying Unipile for a workspace
    // that no longer pays us.
    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription
      const workspaceId = await syncSubscription(sub)
      if (workspaceId) {
        await revokeMonthlyCredits(workspaceId)
        await disconnectUnipileForWorkspace(workspaceId).catch((err) =>
          logError('billing.webhook.disconnect-unipile', err),
        )
      }
      break
    }
    // Renewal — backup grant path (subscription.updated also covers this).
    case 'invoice.paid': {
      const invoice = event.data.object as Stripe.Invoice
      const subId = subscriptionIdOfInvoice(invoice)
      if (subId) {
        const sub = await getStripe().subscriptions.retrieve(subId)
        await syncSubscription(sub)
        await grantForPeriod(sub)
      }
      break
    }
  }
}
