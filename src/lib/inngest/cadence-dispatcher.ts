import { inngest } from '@/lib/inngest'
import {
  isWorkingWindow,
  getDueExecutionsByWorkspace,
  postSendCleanup,
  renewGraphSubscriptions,
} from '@/lib/cadence-send-utils'

export const cadenceDispatcher = inngest.createFunction(
  {
    id: 'cadence-dispatcher',
    retries: 0,
    triggers: [{ cron: '*/15 * * * *' }],
  },
  async ({ step }) => {
    // 1. Check working window (weekend + 8h-18h)
    const window = await step.run('check-window', () => isWorkingWindow())
    if (!window.ok) return { skipped: window.reason }

    // 2. Get due executions grouped by workspace
    const workspaceEntries = await step.run('get-due', async () => {
      const byWorkspace = await getDueExecutionsByWorkspace()
      return Array.from(byWorkspace.entries()).map(([wsId, execs]) => ({
        workspaceId: wsId,
        executionIds: execs.map((e) => e.id),
      }))
    })

    // 3. Fan-out: send one event per workspace
    if (workspaceEntries.length > 0) {
      await step.sendEvent(
        'dispatch-workspaces',
        workspaceEntries.map((entry: { workspaceId: string; executionIds: string[] }) => ({
          name: 'cadence/send-batch' as const,
          data: {
            workspaceId: entry.workspaceId,
            executionIds: entry.executionIds,
          },
        })),
      )
    }

    // 4. Cleanup + Graph renewal
    await step.run('cleanup', () => postSendCleanup())
    await step.run('renew-graph', () => renewGraphSubscriptions())

    return { dispatched: workspaceEntries.length }
  },
)
