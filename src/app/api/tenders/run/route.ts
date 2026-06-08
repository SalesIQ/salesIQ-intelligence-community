import { NextRequest, NextResponse } from 'next/server'
import { runTenderCollection } from '@/lib/tenders/runner'
import { validateCronAuth } from '@/lib/cron-auth'

/**
 * GET and POST /api/tenders/run
 * Cron endpoint — fetches BOAMP + simap and upserts into PublicTender.
 *
 * Two ways to call it:
 *   1. Vercel Cron (automatic, uses GET) — Vercel injects Authorization: Bearer $CRON_SECRET
 *   2. Manual curl test:
 *      curl -X POST https://[url]/api/tenders/run \
 *        -H "Authorization: Bearer $SIGNAL_CRON_SECRET"
 *
 * Vercel Cron config (vercel.json):
 *   { "path": "/api/tenders/run", "schedule": "0 5 * * *" }
 */
async function handler(req: NextRequest) {
  const auth = validateCronAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.reason }, { status: 401 })
  }

  try {
    const result = await runTenderCollection()
    return NextResponse.json({ success: true, result })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[tender-run] Error:', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export const GET = handler
export const POST = handler

// Tenders collection can take 1-3 minutes depending on BOAMP daily volume
export const maxDuration = 300
