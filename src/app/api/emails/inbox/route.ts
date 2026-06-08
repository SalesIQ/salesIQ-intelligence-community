import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'

export const maxDuration = 15

/**
 * GET — Fetch received emails from the local messages table.
 * These are stored by webhooks (Microsoft Graph / Google Pub/Sub)
 * in real-time as they arrive.
 *
 * GDPR: Only metadata + preview stored locally.
 * Full body fetched on demand via /api/emails/[id]/body.
 *
 * Query: ?limit=50&days=7
 */
export async function GET(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const limit = Math.min(100, parseInt(req.nextUrl.searchParams.get('limit') || '50'))
    const days = parseInt(req.nextUrl.searchParams.get('days') || '7')

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)

    // Only one email provider can be active at a time (enforced at OAuth
    // connect — see microsoft/route.ts:27 and google/route.ts equivalent).
    // The inbox shows only messages produced by the currently-active provider,
    // so disconnecting Outlook hides its emails without deleting them.
    const activeEmailConn = await prisma.oAuthConnection.findFirst({
      where: {
        user_id: userId,
        is_active: true,
        provider: { in: ['microsoft', 'google'] },
      },
      select: { provider: true },
    })

    if (!activeEmailConn) {
      return NextResponse.json({ success: true, emails: [] })
    }

    const messages = await prisma.message.findMany({
      where: {
        workspace_id: workspaceId,
        user_id: userId,
        direction: 'received',
        channel: 'email',
        provider: activeEmailConn.provider,
        created_at: { gte: since },
      },
      include: {
        contact: {
          select: {
            id: true,
            full_name: true,
            lead_id: true,
            lead: { select: { company_name: true } },
          },
        },
      },
      orderBy: { created_at: 'desc' },
      take: limit,
    })

    const emails = messages.map((m) => ({
      id: m.id,
      subject: m.subject || '(sans objet)',
      from: m.from_email || '',
      fromName: m.from_name || null,
      body: m.body_preview || m.body || '',
      date: m.created_at.toISOString(),
      contactId: m.contact?.id || null,
      contactName: m.contact?.full_name || null,
      leadId: m.contact?.lead_id || null,
      companyName: m.contact?.lead?.company_name || null,
      hasFullBody: !!m.graph_message_id,
      graphMessageId: m.graph_message_id || null,
    }))

    return NextResponse.json({ success: true, emails })
  } catch (error) {
    logError('email-inbox', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
