import { NextRequest, NextResponse } from 'next/server'
import { backfillFromLeads } from '@/lib/global-companies/backfill-from-leads'
import { validateCronAuth } from '@/lib/cron-auth'

/**
 * POST /api/global-companies/backfill-from-leads
 *
 * One-shot migration endpoint: reads all existing leads, upserts them into
 * global_companies, and fills lead.global_company_id on each matched lead.
 *
 * Safe to run multiple times (idempotent). Typical first run takes 1-3 min
 * depending on lead count.
 *
 * Protected by SIGNAL_CRON_SECRET (reused, same purpose = privileged maintenance).
 *
 * Manual invocation:
 *   curl -X POST https://<url>/api/global-companies/backfill-from-leads \
 *     -H "Authorization: Bearer $SIGNAL_CRON_SECRET"
 */
async function handler(req: NextRequest) {
  const auth = validateCronAuth(req)
  if (!auth.ok) {
    return NextResponse.json({ success: false, error: auth.reason }, { status: 401 })
  }

  try {
    const result = await backfillFromLeads()
    return NextResponse.json({ success: true, result })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('[backfill-from-leads] Error:', message)
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export const GET = handler
export const POST = handler

// Backfill can take several minutes on larger workspaces
export const maxDuration = 300
