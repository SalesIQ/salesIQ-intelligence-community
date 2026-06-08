import { inngest } from '@/lib/inngest'
import { runTenderCollection } from '@/lib/tenders/runner'

/**
 * Daily collection of public tenders (BOAMP for France + simap.ch for Switzerland)
 * into the shared `PublicTender` table.
 *
 * Migrated from a Vercel cron at `/api/tenders/run` because Inngest gives us
 * durable retries on transient HTTP failures, step-by-step replay from the
 * dashboard, and no 60s serverless timeout (collection can take 1-3 min).
 *
 * The HTTP route `/api/tenders/run` is kept as a manual trigger for ad-hoc runs.
 *
 * Signal distribution (Phase F of `runSignalDetection`) is NOT chained here on
 * purpose: the wider signal runner still runs on its own Vercel cron at
 * 06:00 UTC and handles tender → DetectedSignal matching alongside the other
 * phases (FUNDING, HIRING, etc.).
 */
export const tenderCollection = inngest.createFunction(
  {
    id: 'tender-collection',
    concurrency: { limit: 1 },
    retries: 2,
    triggers: [{ cron: '0 5 * * *' }],
  },
  async ({ step }) => {
    return step.run('run-collection', () => runTenderCollection())
  },
)
