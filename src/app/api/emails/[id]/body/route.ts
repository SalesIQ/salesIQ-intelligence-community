import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { graphGet } from '@/lib/microsoft-graph'
import { gmailGetMessage } from '@/lib/google-gmail'
import { logError } from '@/lib/logger'

/**
 * GET — Fetch the full email body on demand from Microsoft Graph or Gmail.
 * GDPR: We only store metadata + preview locally. Full content is fetched
 * live from the user's mailbox when they explicitly open an email.
 */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { workspaceId, userId } = await requireUser()
    const { id } = await params

    // Find the message — must belong to this workspace
    const message = await prisma.message.findFirst({
      where: { id, workspace_id: workspaceId },
      select: { graph_message_id: true, body: true, body_preview: true },
    })

    if (!message) {
      return NextResponse.json({ success: false, error: 'Message non trouve' }, { status: 404 })
    }

    // If no remote message ID, return what we have
    if (!message.graph_message_id) {
      return NextResponse.json({ success: true, body: message.body || message.body_preview || '' })
    }

    // Detect provider: check if user has Microsoft or Google connection
    const msConnection = await prisma.oAuthConnection.findFirst({
      where: { user_id: userId, provider: 'microsoft', is_active: true },
      select: { id: true },
    })

    if (msConnection) {
      // Fetch from Microsoft Graph
      const email = await graphGet(`/me/messages/${message.graph_message_id}?$select=body`, userId)
      return NextResponse.json({
        success: true,
        body: email.body?.content || '',
        contentType: email.body?.contentType || 'text',
      })
    }

    // Try Gmail
    const googleConnection = await prisma.oAuthConnection.findFirst({
      where: { user_id: userId, provider: 'google', is_active: true },
      select: { id: true },
    })

    if (googleConnection) {
      // Fetch from Gmail
      const msg = await gmailGetMessage(message.graph_message_id, userId)
      // Extract body from Gmail message payload
      const payload = msg.payload
      let bodyContent = ''

      if (payload?.body?.data) {
        bodyContent = Buffer.from(payload.body.data, 'base64url').toString('utf-8')
      } else if (payload?.parts) {
        // Multipart — find text/plain or text/html
        const htmlPart = payload.parts.find((p: { mimeType: string }) => p.mimeType === 'text/html')
        const textPart = payload.parts.find(
          (p: { mimeType: string }) => p.mimeType === 'text/plain',
        )
        const part = htmlPart || textPart
        if (part?.body?.data) {
          bodyContent = Buffer.from(part.body.data, 'base64url').toString('utf-8')
        }
      }

      return NextResponse.json({
        success: true,
        body: bodyContent,
        contentType: bodyContent.includes('<') ? 'html' : 'text',
      })
    }

    return NextResponse.json(
      { success: false, error: 'Aucun provider email connecte' },
      { status: 400 },
    )
  } catch (error) {
    logError('email-body-fetch', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
