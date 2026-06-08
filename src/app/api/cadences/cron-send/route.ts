import { NextRequest, NextResponse } from 'next/server'
import { logError } from '@/lib/logger'
import {
  isWorkingWindow,
  getDueExecutionsByWorkspace,
  computeWindowBatch,
  executeSingleSend,
  postSendCleanup,
  renewGraphSubscriptions,
} from '@/lib/cadence-send-utils'

export const maxDuration = 300 // 5 minutes

/**
 * Manual/debug trigger — same logic as Inngest cadence-dispatcher + worker,
 * but runs synchronously in a single request.
 * Keep as fallback during migration period.
 */
export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    return NextResponse.json({ error: 'CRON_SECRET not configured' }, { status: 500 })
  }
  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const window = isWorkingWindow()
    if (!window.ok) {
      return NextResponse.json({ success: true, skipped: window.reason })
    }

    // Random initial delay (0-15 sec)
    const jitterMs = Math.floor(Math.random() * 15000)
    await new Promise((r) => setTimeout(r, jitterMs))

    const stats = { sent: 0, failed: 0, skipped: 0 }

    const byWorkspace = await getDueExecutionsByWorkspace()

    for (const [workspaceId, execs] of byWorkspace) {
      const batch = await computeWindowBatch(
        workspaceId,
        execs.map((e) => e.id),
      )

      for (let i = 0; i < batch.length; i++) {
        const result = await executeSingleSend(batch[i])
        if (result.success) stats.sent++
        else if (result.skipped) stats.skipped++
        else stats.failed++

        // Random delay between sends (10-45 seconds)
        if (i < batch.length - 1) {
          const delay = 10000 + Math.random() * 35000
          await new Promise((r) => setTimeout(r, delay))
        }
      }
    }

    await postSendCleanup()
    await renewGraphSubscriptions()

    console.log(`[cron-send] Done: ${JSON.stringify(stats)}`)
    return NextResponse.json({ success: true, ...stats })
  } catch (error) {
    logError('cron-send', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
