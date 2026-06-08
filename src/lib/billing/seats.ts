import { prisma } from '@/lib/prisma'
import { getStripe } from '@/lib/stripe'
import { isCloud } from '@/lib/edition'

/**
 * Align the Stripe subscription quantity with the workspace's active seat
 * count (per-seat billing). No-op outside Cloud or when there is no active
 * subscription.
 *
 * Throws on Stripe failure on purpose: the only caller is the
 * `billing/sync-seats` Inngest function, which retries durably and alerts the
 * owner if every retry fails. A swallowed error here would mean a paid seat
 * silently never gets billed.
 */
export async function syncSeatsOrThrow(workspaceId: string): Promise<void> {
  if (!isCloud()) return

  const sub = await prisma.workspaceSubscription.findUnique({
    where: { workspace_id: workspaceId },
  })
  if (!sub?.stripe_subscription_id) return

  const seats = await prisma.user.count({
    where: { workspace_id: workspaceId, is_active: true },
  })
  if (seats < 1) return

  const stripe = getStripe()
  const stripeSub = await stripe.subscriptions.retrieve(sub.stripe_subscription_id)
  const item = stripeSub.items.data[0]
  if (!item || item.quantity === seats) return

  await stripe.subscriptions.update(sub.stripe_subscription_id, {
    items: [{ id: item.id, quantity: seats }],
    proration_behavior: 'create_prorations',
  })
}
