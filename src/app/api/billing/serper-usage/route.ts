import { NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { getSerperUsageToday, SERPER_DAILY_CAP } from '@/lib/serper/budget'
import { logError } from '@/lib/logger'

/**
 * GET /api/billing/serper-usage — number of Serper calls used today by the
 * caller's workspace, plus the daily limit. Used by the billing page to show
 * a live "Recherches web aujourd'hui : X / N" counter.
 */
export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const usedToday = await getSerperUsageToday(workspaceId)
    return NextResponse.json({ usedToday, limit: SERPER_DAILY_CAP })
  } catch (e) {
    logError('serper-usage', e)
    return NextResponse.json({ error: 'Erreur' }, { status: 500 })
  }
}
