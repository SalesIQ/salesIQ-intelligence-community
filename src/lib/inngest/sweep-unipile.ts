/**
 * Daily safety-net sweep: release every LinkedIn Unipile seat whose workspace
 * is no longer entitled to one (trial expired, subscription canceled, etc.).
 *
 * The event-driven path (webhook + admin toggle) handles the common cases in
 * real time. This sweeper catches edge cases the event path missed — a webhook
 * dropped by Stripe, a manual DB edit, a workspace whose card-less trial
 * lapsed silently when its 14 days elapsed.
 */
import { inngest } from '@/lib/inngest'
import { prisma } from '@/lib/prisma'
import { canWorkspaceConnectUnipile, disconnectUnipileForWorkspace } from '@/lib/unipile-disconnect'
import { isCloud } from '@/lib/edition'

export const sweepUnipile = inngest.createFunction(
  { id: 'sweep-unipile-orphans', retries: 1, triggers: [{ cron: '15 4 * * *' }] },
  async ({ step }) => {
    if (!isCloud()) return { skipped: 'not_cloud' }

    const workspaceIds = await step.run('list-workspaces-with-active-linkedin', async () => {
      const rows = await prisma.oAuthConnection.findMany({
        where: { provider: 'linkedin_unipile', is_active: true },
        select: { workspace_id: true },
        distinct: ['workspace_id'],
      })
      return rows.map((r) => r.workspace_id)
    })

    let inspected = 0
    let released = 0

    for (const workspaceId of workspaceIds) {
      const result = await step.run(`reconcile-${workspaceId}`, async () => {
        inspected++
        const allowed = await canWorkspaceConnectUnipile(workspaceId)
        if (allowed) return { workspaceId, released: 0 }
        const count = await disconnectUnipileForWorkspace(workspaceId)
        return { workspaceId, released: count }
      })
      released += result.released
    }

    return { inspected, released }
  },
)
