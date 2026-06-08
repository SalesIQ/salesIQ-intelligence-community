import { NextRequest, NextResponse } from 'next/server'
import { runSignalDetection } from '@/lib/signals/runner'
import { validateCronAuth } from '@/lib/cron-auth'

/**
 * GET and POST /api/signals/run
 * Runs one full signal detection cycle (collect → extract → match → distribute).
 *
 * Two ways to call it:
 *   1. Vercel Cron (automatic, uses GET) — Vercel injects Authorization: Bearer $CRON_SECRET
 *   2. Manual curl test (POST or GET):
 *      curl -X POST https://[url]/api/signals/run \
 *        -H "Authorization: Bearer $SIGNAL_CRON_SECRET"
 *
 * Vercel Cron config (vercel.json):
 *   { "path": "/api/signals/run", "schedule": "0 6 * * *" }
 */
async function handler(req: NextRequest) {
  const auth = validateCronAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.reason }, { status: 401 })
  }

  try {
    const result = await runSignalDetection()
    return NextResponse.json({ success: true, result })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[signal-run] Error:', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export const GET = handler
export const POST = handler

// Signal detection can take 2-5 minutes depending on feed count + Haiku calls
export const maxDuration = 300
