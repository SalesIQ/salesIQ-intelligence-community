import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { logLeadActivity } from '@/lib/lead-activity'
import { verifyUnipileWebhook, UnipileWebhookNotConfiguredError } from '@/lib/unipile-webhook-auth'
import { autoCreateDeal } from '@/lib/auto-create-deal'

/**
 * POST — Unipile webhook receiver.
 * Handles: message_received (LinkedIn reply), mail_received (email reply),
 * tracking (email open), new_relation (LinkedIn invite accepted).
 *
 * Must return 200 within 30s — Unipile retries 5 times if not.
 */
export async function POST(req: NextRequest) {
  try {
    // Verify the webhook secret BEFORE parsing the body. Fail-closed: a
    // missing UNIPILE_WEBHOOK_SECRET is a misconfig, not a license to skip
    // the check, so we return 503 in that case.
    try {
      if (!verifyUnipileWebhook(req.headers)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    } catch (e) {
      if (e instanceof UnipileWebhookNotConfiguredError) {
        logError('webhook-unipile-auth', e)
        return NextResponse.json({ error: 'Webhook verification not configured' }, { status: 503 })
      }
      throw e
    }

    const payload = await req.json()
    const event = payload.event || ''

    console.log(`[webhook] Received: ${event}`, JSON.stringify(payload).slice(0, 300))

    // ── LinkedIn message received → check if it's a reply to a cadence ────
    if (event === 'message_received' && payload.chat_id) {
      await handleLinkedInReply(payload)
    }

    // Email handling removed — now via Microsoft Graph / Gmail API

    // ── New relation → LinkedIn invite accepted ───────────────────────────
    if (event === 'new_relation' || event === 'relation_created') {
      await handleRelationAccepted(payload)
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('webhook-unipile', error)
    // Still return 200 to prevent retries on our processing errors
    return NextResponse.json({ success: false })
  }
}

/**
 * LinkedIn message received — if it's a reply in a cadence chat,
 * mark as replied and skip remaining steps.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handleLinkedInReply(payload: any) {
  const chatId = payload.chat_id
  const senderId = payload.sender?.attendee_provider_id
  const accountUserId = payload.account_info?.user_id

  // Ignore messages sent by us
  if (senderId && accountUserId && senderId === accountUserId) return

  // Store the received message
  try {
    const senderProfileUrl = payload.sender?.attendee_profile_url || ''
    const senderName = payload.sender?.attendee_name || ''
    const identifier = senderProfileUrl.match(/linkedin\.com\/in\/([^/?]+)/)?.[1] || senderId || ''

    let contact = null
    if (identifier) {
      contact = await prisma.contact.findFirst({
        where: { linkedin_url: { contains: identifier } },
        select: { id: true, lead_id: true, workspace_id: true },
      })
    }

    if (contact?.workspace_id) {
      // Find user_id from the LinkedIn Unipile connection for this workspace
      const linkedinConn = await prisma.oAuthConnection.findFirst({
        where: {
          provider: 'linkedin_unipile',
          is_active: true,
          workspace_id: contact.workspace_id,
        },
        select: { user_id: true },
      })
      await prisma.message.create({
        data: {
          workspace_id: contact.workspace_id,
          user_id: linkedinConn?.user_id || null,
          lead_id: contact.lead_id || null,
          contact_id: contact.id || null,
          channel: 'linkedin_message',
          direction: 'received',
          body: payload.message || '',
          unipile_message_id: payload.message_id || null,
          unipile_chat_id: chatId,
        },
      })

      if (contact.lead_id) {
        logLeadActivity({
          leadId: contact.lead_id,
          contactId: contact.id,
          userId: linkedinConn?.user_id || null,
          type: 'LINKEDIN_REPLY_RECEIVED',
          title: `Message LinkedIn reçu de ${senderName || 'contact'}`,
          description: (payload.message || '').slice(0, 200) || null,
        })
      }
    }
  } catch {
    /* don't fail */
  }

  // Find cadence executions that used this chat
  const executions = await prisma.cadenceExecution.findMany({
    where: {
      unipile_chat_id: chatId,
      status: 'sent',
    },
  })

  for (const exec of executions) {
    await markReplied(exec.cadence_id, exec.contact_id, exec.id)
  }

  if (executions.length > 0) {
    console.log(
      `[webhook] LinkedIn reply detected in chat ${chatId} — ${executions.length} execution(s) marked`,
    )
  }
}

// Email handlers removed — emails now handled via Microsoft Graph / Gmail API

/**
 * LinkedIn invitation accepted — the contact accepted our connection request.
 * Payload from Unipile (source: users, event: new_relation):
 * { event, account_id, account_type, user_full_name, user_provider_id,
 *   user_public_identifier, user_profile_url, user_picture_url }
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function handleRelationAccepted(payload: any) {
  const profileUrl = payload.user_profile_url || ''
  const publicId = payload.user_public_identifier || ''

  if (!profileUrl && !publicId) return

  // Find the contact by LinkedIn URL
  let contact = null
  if (profileUrl) {
    contact = await prisma.contact.findFirst({
      where: { linkedin_url: { contains: profileUrl.split('?')[0] } },
    })
  }
  if (!contact && publicId) {
    contact = await prisma.contact.findFirst({
      where: { linkedin_url: { contains: publicId } },
    })
  }

  if (contact) {
    console.log(
      `[webhook] LinkedIn invite accepted by ${payload.user_full_name || contact.full_name} (${contact.id})`,
    )

    // Promote the cached connection status to `connected` so the contact card
    // immediately offers the "Envoyer message" action without waiting for a
    // manual refresh. Unipile polls LinkedIn at random intervals (up to ~8h)
    // so this is the moment we know the relationship flipped.
    await prisma.contact.update({
      where: { id: contact.id },
      data: {
        linkedin_connection_status: 'connected',
        linkedin_connection_checked_at: new Date(),
      },
    })

    // The cron-send will now see the connection is accepted and send pending messages

    if (contact.lead_id) {
      logLeadActivity({
        leadId: contact.lead_id,
        contactId: contact.id,
        type: 'LINKEDIN_CONNECTED',
        title: `Invitation LinkedIn acceptée par ${payload.user_full_name || contact.full_name || 'contact'}`,
      })
    }
  }
}

/**
 * Mark an execution as replied and skip all remaining scheduled steps
 * for this contact in this cadence.
 */
async function markReplied(cadenceId: string, contactId: string, executionId: string) {
  await prisma.cadenceExecution.update({
    where: { id: executionId },
    data: { status: 'replied', replied_at: new Date() },
  })

  await prisma.cadenceExecution.updateMany({
    where: {
      cadence_id: cadenceId,
      contact_id: contactId,
      status: 'scheduled',
    },
    data: { status: 'skipped' },
  })

  console.log(
    `[webhook] Contact ${contactId} replied — skipped remaining steps in cadence ${cadenceId}`,
  )

  // Auto-create a deal in the pipeline
  await autoCreateDeal(cadenceId, contactId)
}
