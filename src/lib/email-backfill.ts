import { prisma } from '@/lib/prisma'
import { graphGet } from '@/lib/microsoft-graph'
import { gmailGet, gmailGetMessage, getHeader, getBodyPreview } from '@/lib/google-gmail'
import { logDebug, logError } from '@/lib/logger'

/**
 * Backfill recent received emails from the provider into the local Message
 * table. Used:
 *
 *   1. At OAuth connection time (callback for Microsoft / Google) so the user
 *      immediately sees their inbox populated rather than an empty list.
 *   2. From the manual "Sync inbox now" button in the follow-up UI, which is
 *      the only way to refresh in localhost-only setups where the provider
 *      webhooks (Graph subscriptions / Gmail Pub/Sub) cannot reach the dev
 *      server.
 *
 * GDPR posture: only metadata + body_preview + provider message id are stored,
 * exactly like the webhook handlers. Full bodies are fetched on demand by
 * src/lib/email-body.ts.
 *
 * Idempotent: skips messages whose `graph_message_id` already exists for this
 * user (Microsoft + Gmail both use the `graph_message_id` column).
 */

const DEFAULT_DAYS = 7
const MAX_MESSAGES = 50

interface BackfillResult {
  scanned: number
  inserted: number
  skipped: number
  failed: number
  reason?: string
}

export async function backfillMicrosoftInbox(
  userId: string,
  workspaceId: string,
  days: number = DEFAULT_DAYS,
): Promise<BackfillResult> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
  const sinceIso = since.toISOString()
  const result: BackfillResult = { scanned: 0, inserted: 0, skipped: 0, failed: 0 }

  try {
    const path =
      `/me/messages?$top=${MAX_MESSAGES}` +
      `&$select=id,subject,bodyPreview,from,receivedDateTime` +
      `&$orderby=receivedDateTime desc` +
      `&$filter=${encodeURIComponent(`receivedDateTime ge ${sinceIso}`)}`

    const data = await graphGet(path, userId)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const items: any[] = Array.isArray(data?.value) ? data.value : []
    result.scanned = items.length

    for (const item of items) {
      try {
        const graphId: string | undefined = item.id
        if (!graphId) continue

        const exists = await prisma.message.findFirst({
          where: { user_id: userId, graph_message_id: graphId },
          select: { id: true },
        })
        if (exists) {
          result.skipped++
          continue
        }

        const fromEmail: string = item.from?.emailAddress?.address ?? ''
        const fromName: string | null = item.from?.emailAddress?.name ?? null

        const contact = fromEmail
          ? await prisma.contact.findFirst({
              where: {
                email: fromEmail,
                lead: { workspace_id: workspaceId },
              },
              select: { id: true, lead_id: true },
            })
          : null

        await prisma.message.create({
          data: {
            workspace_id: workspaceId,
            user_id: userId,
            lead_id: contact?.lead_id || null,
            contact_id: contact?.id || null,
            channel: 'email',
            direction: 'received',
            provider: 'microsoft',
            subject: item.subject || null,
            body: '',
            body_preview: (item.bodyPreview || '').slice(0, 200),
            graph_message_id: graphId,
            from_email: fromEmail || null,
            from_name: fromName,
            created_at: item.receivedDateTime ? new Date(item.receivedDateTime) : undefined,
          },
        })
        result.inserted++
      } catch (e) {
        result.failed++
        logError('email-backfill-microsoft', e)
      }
    }

    logDebug(
      'email-backfill',
      `microsoft: scanned=${result.scanned} inserted=${result.inserted} skipped=${result.skipped} failed=${result.failed}`,
    )
    return result
  } catch (e) {
    logError('email-backfill-microsoft', e)
    return { ...result, reason: e instanceof Error ? e.message : 'unknown' }
  }
}

export async function backfillGmailInbox(
  userId: string,
  workspaceId: string,
  days: number = DEFAULT_DAYS,
): Promise<BackfillResult> {
  const result: BackfillResult = { scanned: 0, inserted: 0, skipped: 0, failed: 0 }

  try {
    // Gmail search query: emails newer than N days, in inbox, excluding drafts/sent.
    const q = encodeURIComponent(`newer_than:${days}d in:inbox -in:drafts`)
    const list = await gmailGet(`/messages?maxResults=${MAX_MESSAGES}&q=${q}`, userId)
    const items: Array<{ id: string }> = Array.isArray(list?.messages) ? list.messages : []
    result.scanned = items.length

    for (const item of items) {
      try {
        const msgId = item.id
        if (!msgId) continue

        const exists = await prisma.message.findFirst({
          where: { user_id: userId, graph_message_id: msgId },
          select: { id: true },
        })
        if (exists) {
          result.skipped++
          continue
        }

        const msg = await gmailGetMessage(msgId, userId)
        const subject = getHeader(msg, 'Subject') || null
        const fromRaw = getHeader(msg, 'From') || ''
        const fromEmail =
          fromRaw.match(/<([^>]+)>/)?.[1] ||
          fromRaw.match(/[\w.+-]+@[\w.-]+/)?.[0] ||
          fromRaw.trim()
        const fromName =
          fromRaw
            .replace(/<[^>]+>/, '')
            .replace(/["]/g, '')
            .trim() || null

        const contact = fromEmail
          ? await prisma.contact.findFirst({
              where: {
                email: fromEmail,
                lead: { workspace_id: workspaceId },
              },
              select: { id: true, lead_id: true },
            })
          : null

        // internalDate is a string milliseconds timestamp
        const receivedAt = msg?.internalDate ? new Date(Number(msg.internalDate)) : undefined

        await prisma.message.create({
          data: {
            workspace_id: workspaceId,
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
            from_email: fromEmail || null,
            from_name: fromName,
            created_at: receivedAt,
          },
        })
        result.inserted++
      } catch (e) {
        result.failed++
        logError('email-backfill-gmail', e)
      }
    }

    logDebug(
      'email-backfill',
      `gmail: scanned=${result.scanned} inserted=${result.inserted} skipped=${result.skipped} failed=${result.failed}`,
    )
    return result
  } catch (e) {
    logError('email-backfill-gmail', e)
    return { ...result, reason: e instanceof Error ? e.message : 'unknown' }
  }
}

/**
 * Dispatches to the right backfill based on the user's currently-active
 * email OAuth connection. Used by the manual /api/emails/sync endpoint.
 */
export async function backfillActiveEmailProvider(
  userId: string,
  workspaceId: string,
  days: number = DEFAULT_DAYS,
): Promise<BackfillResult & { provider: 'microsoft' | 'google' | null }> {
  const conn = await prisma.oAuthConnection.findFirst({
    where: {
      user_id: userId,
      is_active: true,
      provider: { in: ['microsoft', 'google'] },
    },
    select: { provider: true },
  })

  if (!conn) {
    return {
      provider: null,
      scanned: 0,
      inserted: 0,
      skipped: 0,
      failed: 0,
      reason: 'no_active_provider',
    }
  }

  if (conn.provider === 'microsoft') {
    return { provider: 'microsoft', ...(await backfillMicrosoftInbox(userId, workspaceId, days)) }
  }
  return { provider: 'google', ...(await backfillGmailInbox(userId, workspaceId, days)) }
}
