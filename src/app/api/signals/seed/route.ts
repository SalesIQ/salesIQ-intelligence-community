import { NextRequest, NextResponse } from 'next/server'
import { seedFeedSources } from '@/lib/signals/seed-feed-sources'

/**
 * POST /api/signals/seed
 * Seeds the SignalFeedSource table with fixed RSS feeds.
 * Protected by SIGNAL_CRON_SECRET.
 * Call once to initialize, safe to re-run (upserts).
 */
export async function POST(req: NextRequest) {
  const secret = process.env.SIGNAL_CRON_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'SIGNAL_CRON_SECRET not configured' }, { status: 500 })
  }

  const authHeader = req.headers.get('authorization')
  if (authHeader !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const result = await seedFeedSources()
    return NextResponse.json({ success: true, ...result })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[Seed] Error:', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
