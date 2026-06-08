import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'
import { scanSentEmails } from '@/lib/email'

export const maxDuration = 15

/**
 * GET — Scan the user's sent emails via Microsoft Graph / Gmail API.
 * Query: ?limit=50
 */
export async function GET(req: NextRequest) {
  try {
    await requireWorkspaceId()
    const limit = parseInt(req.nextUrl.searchParams.get('limit') || '50')
    const emails = await scanSentEmails(limit)
    return NextResponse.json({ success: true, emails })
  } catch (error) {
    logError('email-scan', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
