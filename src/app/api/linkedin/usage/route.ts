import { NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { getLinkedInUsage } from '@/lib/linkedin/budget'
import { logError } from '@/lib/logger'

/**
 * GET /api/linkedin/usage — the caller's daily LinkedIn action counter,
 * recommended ceiling (Sales Nav-aware), per-type breakdown, and a `warn`
 * flag (true when ≥80% of the recommendation). Used by the sidebar
 * `LinkedInIndicator` and by the pre-flight import modal.
 */
export async function GET() {
  try {
    const { userId } = await requireUser()
    const usage = await getLinkedInUsage(userId)
    return NextResponse.json(usage)
  } catch (e) {
    logError('linkedin-usage', e)
    return NextResponse.json({ error: 'Erreur' }, { status: 500 })
  }
}
