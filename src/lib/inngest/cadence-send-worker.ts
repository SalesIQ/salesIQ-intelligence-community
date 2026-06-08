import { inngest } from '@/lib/inngest'
import { computeWindowBatch, executeSingleSend } from '@/lib/cadence-send-utils'

export const cadenceSendWorker = inngest.createFunction(
  {
    id: 'cadence-send-worker',
    concurrency: {
      limit: 1,
      key: 'event.data.workspaceId',
    },
    retries: 0,
    triggers: [{ event: 'cadence/send-batch' }],
  },
  async ({ event, step }) => {
    const { workspaceId, executionIds } = event.data as {
      workspaceId: string
      executionIds: string[]
    }

    // 1. Jitter initial (0-15s) — anti-pattern detection
    const jitter = Math.floor(Math.random() * 15000)
    await step.sleep('jitter', `${jitter}ms`)

    // 2. Compute batch with limits and slicing per-window
    const batch = await step.run('compute-batch', () =>
      computeWindowBatch(workspaceId, executionIds),
    )

    if (!batch || batch.length === 0) return { workspaceId, sent: 0, failed: 0, skipped: 0 }

    // 3. Send each execution with delay between each
    let sent = 0
    let failed = 0
    let skipped = 0

    for (let i = 0; i < batch.length; i++) {
      const execId = batch[i]

      const result = await step.run(`send-${i}-${execId}`, () => executeSingleSend(execId))

      if (result.success) sent++
      else if (result.skipped) skipped++
      else failed++

      // Delay anti-ban between sends (30-90s) — durable sleep, no compute.
      // Wider, more human-paced gap than the old 10-45s window.
      if (i < batch.length - 1) {
        const delay = 30 + Math.floor(Math.random() * 60)
        await step.sleep(`delay-${i}`, `${delay}s`)
      }
    }

    return { workspaceId, sent, failed, skipped }
  },
)
