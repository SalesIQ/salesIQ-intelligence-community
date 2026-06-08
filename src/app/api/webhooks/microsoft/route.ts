import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { graphGet } from '@/lib/microsoft-graph'
import { logError } from '@/lib/logger'
import { logLeadActivity } from '@/lib/lead-activity'

/**
 * Microsoft Graph webhook receiver.
 *
 * POST — receives change notifications for new emails in inbox.
 * GET — used by Graph for subscription validation (returns validationToken).
 */

export async function GET(req: NextRequest) {
  const validationToken = req.nextUrl.searchParams.get('validationToken')
  if (validationToken) {
    return new NextResponse(validationToken, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    })
  }
  return NextResponse.json({ status: 'ok' })
}

export async function POST(req: NextRequest) {
  try {
    const url = new URL(req.url)
    const validationToken = url.searchParams.get('validationToken')
    if (validationToken) {
      return new NextResponse(validationToken, {
        status: 200,
        headers: { 'Content-Type': 'text/plain' },
      })
    }

    const body = await req.json()
    const notifications = body.value || []

    console.log(`[webhook-microsoft] Received ${notifications.length} notification(s)`)

    for (const notification of notifications) {
      const resourceId = notification.resourceData?.id
      const changeType = notification.changeType
      const subscriptionId = notification.subscriptionId

      if (changeType !== 'created' || !resourceId) continue

      // Find which workspace this subscription belongs to — match by subscription ID for isolation
      const connection = subscriptionId
        ? await prisma.oAuthConnection.findFirst({
            where: {
              provider: 'microsoft',
              is_active: true,
              graph_subscription_id: subscriptionId,
            },
            select: { workspace_id: true, user_id: true },
          })
        : null

      // Fallback: if no subscription ID match, try any active Microsoft connection
      const subscription =
        connection ||
        (await prisma.oAuthConnection.findFirst({
          where: { provider: 'microsoft', is_active: true },
          select: { workspace_id: true, user_id: true },
        }))

      if (!subscription) {
        console.log('[webhook-microsoft] No matching workspace found')
        continue
      }

      try {
        const email = await graphGet(
          `/me/messages/${resourceId}?$select=id,subject,from,toRecipients,bodyPreview,receivedDateTime,conversationId`,
          subscription.user_id ?? undefined,
        )

        const fromEmail = email.from?.emailAddress?.address?.toLowerCase()
        const fromName = email.from?.emailAddress?.name || null
        if (!fromEmail) continue

        // Dedup: skip if we already stored this email (webhook retries)
        const existing = await prisma.message.findFirst({
          where: {
            workspace_id: subscription.workspace_id,
            from_email: fromEmail,
            subject: email.subject || null,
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
            lead: { workspace_id: subscription.workspace_id },
          },
          select: { id: true, lead_id: true, full_name: true },
        })

        // Store only metadata + preview (GDPR: no full body, fetch on demand via Graph)
        await prisma.message.create({
          data: {
            workspace_id: subscription.workspace_id,
            user_id: subscription.user_id,
            lead_id: contact?.lead_id || null,
            contact_id: contact?.id || null,
            channel: 'email',
            direction: 'received',
            provider: 'microsoft',
            subject: email.subject || null,
            body: '',
            body_preview: (email.bodyPreview || '').slice(0, 200),
            graph_message_id: resourceId,
            from_email: fromEmail,
            from_name: fromName,
          },
        })

        console.log(
          `[webhook-microsoft] Email stored from ${fromEmail}${contact ? ` (${contact.full_name})` : ''}`,
        )

        if (contact?.lead_id) {
          logLeadActivity({
            leadId: contact.lead_id,
            contactId: contact.id,
            userId: subscription.user_id,
            type: 'EMAIL_RECEIVED',
            title: `Email reçu de ${fromEmail}`,
            description: email.subject || null,
          })
        }

        // Check if this is a reply to a cadence → mark as replied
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
            console.log(
              `[webhook-microsoft] Cadence reply detected from ${fromEmail} — skipped remaining steps`,
            )

            // Auto-create deal if none exists
            const existingDeal = await prisma.deal.findFirst({
              where: { lead_id: contact.lead_id! },
            })
            if (!existingDeal && contact.lead_id) {
              const firstStage = await prisma.pipelineStage.findFirst({ orderBy: { order: 'asc' } })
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
                console.log(`[webhook-microsoft] Auto-created deal for ${lead?.company_name}`)
              }
            }
          }
        }
      } catch (e) {
        console.error(
          `[webhook-microsoft] Error processing email ${resourceId}:`,
          e instanceof Error ? e.message : e,
        )
      }
    }

    return NextResponse.json({ status: 'ok' })
  } catch (error) {
    logError('webhook-microsoft', error)
    return NextResponse.json({ status: 'ok' })
  }
}
