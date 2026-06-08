import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { gmailGet, gmailGetMessage, getHeader, getBodyPreview } from '@/lib/google-gmail'
import { logError } from '@/lib/logger'
import { logLeadActivity } from '@/lib/lead-activity'

/**
 * Google Pub/Sub webhook receiver for Gmail push notifications.
 *
 * Gmail watch() sends notifications to a Pub/Sub topic. A push subscription
 * on that topic forwards them here as POST requests.
 *
 * Payload: { message: { data: base64(JSON), messageId }, subscription }
 * Decoded data: { emailAddress: "user@gmail.com", historyId: "12345" }
 *
 * We then use the Gmail History API to fetch new messages since last check.
 */

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()

    // Decode Pub/Sub message
    const pubsubMessage = body.message
    if (!pubsubMessage?.data) {
      return NextResponse.json({ status: 'ok' })
    }

    const decoded = JSON.parse(Buffer.from(pubsubMessage.data, 'base64').toString('utf-8'))
    const emailAddress = decoded.emailAddress?.toLowerCase()
    const historyId = decoded.historyId

    if (!emailAddress || !historyId) {
      console.log('[webhook-google] Missing emailAddress or historyId')
      return NextResponse.json({ status: 'ok' })
    }

    console.log(`[webhook-google] Notification for ${emailAddress}, historyId: ${historyId}`)

    // Find the Google connection for this email
    const connection = await prisma.oAuthConnection.findFirst({
      where: { provider: 'google', is_active: true, email: emailAddress },
      select: { user_id: true, workspace_id: true, account_id: true },
    })

    if (!connection) {
      console.log(`[webhook-google] No connection found for ${emailAddress}`)
      return NextResponse.json({ status: 'ok' })
    }

    const userId = connection.user_id!
    const lastHistoryId = connection.account_id

    // Fetch new messages using History API
    try {
      const historyUrl = `/history?startHistoryId=${lastHistoryId || historyId}&historyTypes=messageAdded&labelId=INBOX`
      const newMessageIds: string[] = []

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const historyData: any = await gmailGet(historyUrl, userId)

      if (historyData.history) {
        for (const entry of historyData.history) {
          for (const added of entry.messagesAdded || []) {
            if (added.message?.id) {
              newMessageIds.push(added.message.id)
            }
          }
        }
      }

      // Update stored historyId for next time
      await prisma.oAuthConnection.updateMany({
        where: { user_id: userId, provider: 'google' },
        data: { account_id: historyId },
      })

      if (newMessageIds.length === 0) {
        return NextResponse.json({ status: 'ok' })
      }

      console.log(`[webhook-google] ${newMessageIds.length} new inbox message(s)`)

      // Process each new message (cap at 10 to avoid timeout)
      for (const msgId of newMessageIds.slice(0, 10)) {
        try {
          const msg = await gmailGetMessage(msgId, userId)

          // Only process received emails (not sent)
          const labelIds = msg.labelIds || []
          if (!labelIds.includes('INBOX')) continue

          const fromRaw = getHeader(msg, 'From') || ''
          const emailMatch = fromRaw.match(/<([^>]+)>/)
          const nameMatch = fromRaw.match(/^([^<]+)\s*</)
          const fromEmail = (emailMatch?.[1] || fromRaw).toLowerCase().trim()
          const fromName = nameMatch?.[1]?.trim() || null
          const subject = getHeader(msg, 'Subject') || null

          if (!fromEmail) continue

          // Dedup: skip if we already stored this email recently
          const existing = await prisma.message.findFirst({
            where: {
              workspace_id: connection.workspace_id,
              from_email: fromEmail,
              subject,
              direction: 'received',
              created_at: { gte: new Date(Date.now() - 60000) },
            },
            select: { id: true },
          })
          if (existing) continue

          // Find the contact — scoped to this workspace for isolation
          const contact = await prisma.contact.findFirst({
            where: {
              email: fromEmail,
              lead: { workspace_id: connection.workspace_id },
            },
            select: { id: true, lead_id: true, full_name: true },
          })

          // Store only metadata + preview (GDPR: no full body, fetch on demand)
          await prisma.message.create({
            data: {
              workspace_id: connection.workspace_id,
              user_id: userId,
              lead_id: contact?.lead_id || null,
              contact_id: contact?.id || null,
              channel: 'email',
              direction: 'received',
              provider: 'google',
              subject,
              body: '',
              body_preview: getBodyPreview(msg).slice(0, 200),
              graph_message_id: msgId,
              from_email: fromEmail,
              from_name: fromName,
            },
          })

          console.log(
            `[webhook-google] Email stored from ${fromEmail}${contact ? ` (${contact.full_name})` : ''}`,
          )

          if (contact?.lead_id) {
            logLeadActivity({
              leadId: contact.lead_id,
              contactId: contact.id,
              userId,
              type: 'EMAIL_RECEIVED',
              title: `Email reçu de ${fromEmail}`,
              description: subject || null,
            })
          }

          // Check if this is a reply to a cadence
          if (contact) {
            const exec = await prisma.cadenceExecution.findFirst({
              where: {
                contact_id: contact.id,
                status: 'sent',
                step: { channel: 'email' },
              },
              orderBy: { sent_at: 'desc' },
            })

            if (exec) {
              await prisma.cadenceExecution.update({
                where: { id: exec.id },
                data: { status: 'replied', replied_at: new Date() },
              })
              await prisma.cadenceExecution.updateMany({
                where: {
                  cadence_id: exec.cadence_id,
                  contact_id: contact.id,
                  status: 'scheduled',
                },
                data: { status: 'skipped' },
              })
              console.log(`[webhook-google] Cadence reply detected from ${fromEmail}`)

              // Auto-create deal if none exists
              const existingDeal = await prisma.deal.findFirst({
                where: { lead_id: contact.lead_id! },
              })
              if (!existingDeal && contact.lead_id) {
                const firstStage = await prisma.pipelineStage.findFirst({
                  orderBy: { order: 'asc' },
                })
                if (firstStage) {
                  const lead = await prisma.lead.findUnique({
                    where: { id: contact.lead_id },
                    select: { company_name: true, workspace_id: true },
                  })
                  const deal = await prisma.deal.create({
                    data: {
                      workspace_id: lead!.workspace_id,
                      name: lead?.company_name || 'Nouveau deal',
                      stage_id: firstStage.id,
                      lead_id: contact.lead_id,
                      deal_source: 'cold_email',
                      next_action: 'Repondre au prospect',
                      next_action_date: new Date(),
                      blocking_status: 'action_needed',
                    },
                  })
                  await prisma.dealAction.create({
                    data: {
                      deal_id: deal.id,
                      type: 'STAGE_CHANGED',
                      title: `Deal cree automatiquement — ${contact.full_name || 'contact'} a repondu par email`,
                    },
                  })
                  console.log(`[webhook-google] Auto-created deal for ${lead?.company_name}`)
                }
              }
            }
          }
        } catch (e) {
          console.error(
            `[webhook-google] Error processing message ${msgId}:`,
            e instanceof Error ? e.message : e,
          )
        }
      }
    } catch (e) {
      // History API can fail if historyId is too old — just update and move on
      console.error('[webhook-google] History fetch failed:', e instanceof Error ? e.message : e)
      await prisma.oAuthConnection.updateMany({
        where: { user_id: userId, provider: 'google' },
        data: { account_id: historyId },
      })
    }

    return NextResponse.json({ status: 'ok' })
  } catch (error) {
    logError('webhook-google', error)
    return NextResponse.json({ status: 'ok' })
  }
}
