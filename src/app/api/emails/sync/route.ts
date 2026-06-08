import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { backfillActiveEmailProvider } from '@/lib/email-backfill'
import { checkEmailReplies } from '@/lib/email'
import { logError } from '@/lib/logger'

export const maxDuration = 60

/**
 * POST — Manually pull recent inbox messages from the user's currently-active
 * email provider (Microsoft or Google), insert them into the local Message
 * table, and run cadence reply detection on the calling user's inbox.
 *
 * In localhost this is the canonical "refresh everything email-related"
 * action — provider webhooks can't reach the dev server, so one click here
 * does both the inbox backfill and the cadence reply matching.
 *
 * In production the real-time webhooks normally cover both; this endpoint
 * remains as a manual safety net.
 */
export async function POST() {
  try {
    const { userId, workspaceId } = await requireUser()
    const backfill = await backfillActiveEmailProvider(userId, workspaceId, 7)
    const replies = await checkEmailReplies(userId).catch((e) => {
      logError('emails-sync-reply-check', e)
      return { replies: 0 }
    })
    return NextResponse.json({ success: true, ...backfill, replies: replies.replies })
  } catch (e) {
    logError('emails-sync', e)
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : 'unknown' },
      { status: 500 },
    )
  }
}
