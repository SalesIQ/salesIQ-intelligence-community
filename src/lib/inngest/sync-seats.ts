import { inngest } from '@/lib/inngest'
import { syncSeatsOrThrow } from '@/lib/billing/seats'

/**
 * Durable per-seat billing sync.
 *
 * Triggered by `billing/sync-seats` whenever a workspace's active user count
 * may have changed (an invite was accepted, a user was (de)activated). Inngest
 * retries transient Stripe failures; if the last retry still fails, the owner
 * is alerted via `owner/seat-sync-failed` so a missed charge never goes
 * unnoticed. `syncSeatsOrThrow` is idempotent — a no-op when Stripe is already
 * in sync — so re-running it (incl. from the daily reconciliation) is safe.
 */
export const syncSeatsFn = inngest.createFunction(
  {
    id: 'billing-sync-seats',
    retries: 3,
    concurrency: { limit: 1, key: 'event.data.workspaceId' },
    triggers: [{ event: 'billing/sync-seats' }],
  },
  async ({ event, step, attempt }) => {
    const workspaceId = event.data.workspaceId as string
    try {
      await step.run('sync-stripe-quantity', () => syncSeatsOrThrow(workspaceId))
    } catch (err) {
      // Last retry exhausted — alert the owner before giving up so an
      // unbilled seat is visible instead of silent.
      if (attempt >= 3) {
        await step.sendEvent('owner-alert', {
          name: 'owner/seat-sync-failed',
          data: {
            workspaceId,
            error: err instanceof Error ? err.message : String(err),
          },
        })
      }
      throw err
    }
  },
)
