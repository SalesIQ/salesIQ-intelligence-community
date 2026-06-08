import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { enrichGlobalCompany } from '@/lib/global-companies/enrich'
import { logError } from '@/lib/logger'

/**
 * POST /api/global-companies/[companyId]/enrich
 *
 * Thin HTTP wrapper around enrichGlobalCompany(). Called by the company
 * detail page on mount. The actual enrichment logic lives in
 * src/lib/global-companies/enrich.ts so it can also be called by
 * crons, batch jobs, or mode Michelle without going through HTTP.
 */
export const maxDuration = 30

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ companyId: string }> },
) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { companyId } = await params

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const result = await enrichGlobalCompany(companyId)

    if (!result.success && result.skipped === 'not_found') {
      return NextResponse.json({ success: false, error: result.error }, { status: 404 })
    }

    return NextResponse.json(result)
  } catch (error) {
    logError('global-companies-enrich', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
