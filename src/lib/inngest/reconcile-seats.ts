import { inngest } from '@/lib/inngest'
import { prisma } from '@/lib/prisma'

/**
 * Daily safety net for per-seat billing.
 *
 * For every workspace with an active Stripe subscription, re-emit
 * `billing/sync-seats`. The sync is idempotent (a no-op when the Stripe
 * quantity already matches the active user count), so this simply catches any
 * drift an earlier sync failed to apply — a missed `billing/sync-seats`, a
 * manual DB edit, a restored backup. Without this, a silently-failed sync
 * would never be corrected.
 */
export const reconcileSeats = inngest.createFunction(
  { id: 'billing-reconcile-seats', retries: 1, triggers: [{ cron: '0 4 * * *' }] },
  async ({ step }) => {
    const workspaceIds = await step.run('list-subscribed-workspaces', async () => {
      const subs = await prisma.workspaceSubscription.findMany({
        where: { stripe_subscription_id: { not: null } },
        select: { workspace_id: true },
      })
      return subs.map((s) => s.workspace_id)
    })

    if (workspaceIds.length > 0) {
      await step.sendEvent(
        'queue-seat-syncs',
        workspaceIds.map((workspaceId) => ({
          name: 'billing/sync-seats' as const,
          data: { workspaceId },
        })),
      )
    }

    return { queued: workspaceIds.length }
  },
)
