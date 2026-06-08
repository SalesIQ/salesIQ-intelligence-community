import { prisma } from '@/lib/prisma'
import { graphGet } from '@/lib/microsoft-graph'
import { gmailGetMessage } from '@/lib/google-gmail'
import { logDebug, logError } from '@/lib/logger'

/**
 * Maximum characters of email body fed to an LLM in a single message.
 * Anything larger is truncated with a marker so the prompt window stays bounded.
 */
const MAX_BODY_CHARS = 10_000

interface EmailMessageRef {
  body: string
  body_preview: string | null
  graph_message_id: string | null
  user_id: string | null
}

/**
 * Resolves the full text body of an email Message for downstream LLM use,
 * fetching from the provider on-demand if the DB only has a preview.
 *
 * The platform intentionally does NOT persist full email bodies (PII / GDPR).
 * Webhooks store `body: ''` plus a 200-char `body_preview` plus the provider's
 * message id. When generating cadence follow-ups or AI replies, this helper
 * resolves the real body via Microsoft Graph or Gmail.
 *
 * Resolution order:
 *   1. message.body if non-empty and > 200 chars (an older row that did
 *      persist the body — keep using it)
 *   2. Fetch via Microsoft Graph if the user has an active microsoft OAuth
 *      connection
 *   3. Fetch via Gmail if the user has an active google OAuth connection
 *   4. Fall back to body_preview (200 chars)
 *
 * Errors (token expired, message deleted, transient network) are caught and
 * the function degrades to body_preview rather than propagating the error.
 */
export async function fetchFullEmailBody(message: EmailMessageRef): Promise<string> {
  const preview = (message.body_preview ?? '').trim()

  // Pre-existing row that already stored a full body — use it as-is.
  if (message.body && message.body.length > 200) {
    return cap(message.body)
  }

  if (!message.graph_message_id || !message.user_id) {
    return cap(message.body || preview)
  }

  const conn = await prisma.oAuthConnection.findFirst({
    where: {
      user_id: message.user_id,
      is_active: true,
      provider: { in: ['microsoft', 'google'] },
    },
    select: { provider: true },
  })

  if (!conn) return cap(message.body || preview)

  try {
    if (conn.provider === 'microsoft') {
      logDebug('email-body', `Fetching message ${message.graph_message_id} via Microsoft Graph`)
      const data = await graphGet(
        `/me/messages/${message.graph_message_id}?$select=body`,
        message.user_id,
      )
      const raw: string = data?.body?.content ?? ''
      const contentType: string = data?.body?.contentType ?? 'text'
      const text = contentType === 'html' ? htmlToText(raw) : raw.trim()
      return cap(text || preview)
    }

    if (conn.provider === 'google') {
      logDebug('email-body', `Fetching message ${message.graph_message_id} via Gmail`)
      const msg = await gmailGetMessage(message.graph_message_id, message.user_id)
      return cap(extractGmailText(msg) || preview)
    }
  } catch (e) {
    logError('email-body', e)
  }

  return cap(preview)
}

function cap(s: string): string {
  if (s.length <= MAX_BODY_CHARS) return s
  return s.slice(0, MAX_BODY_CHARS) + '\n…[truncated]'
}

/**
 * Strip HTML tags + common entities. Good enough for LLM consumption — we don't
 * need a perfect renderer, just readable text.
 */
function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Walk a Gmail message's MIME tree and return the best-effort text body.
 * Prefers text/plain, falls back to text/html (stripped).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function extractGmailText(msg: any): string {
  const payload = msg?.payload
  if (!payload) return ''

  const plain = findPart(payload, 'text/plain')
  if (plain) return decodeBase64Url(plain).trim()

  const html = findPart(payload, 'text/html')
  if (html) return htmlToText(decodeBase64Url(html))

  // Single-part message: payload itself carries the body.
  if (payload.body?.data) {
    const decoded = decodeBase64Url(payload.body.data)
    return payload.mimeType === 'text/html' ? htmlToText(decoded) : decoded.trim()
  }

  return ''
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function findPart(node: any, mimeType: string): string | null {
  if (!node) return null
  if (node.mimeType === mimeType && node.body?.data) return node.body.data
  if (Array.isArray(node.parts)) {
    for (const child of node.parts) {
      const found = findPart(child, mimeType)
      if (found) return found
    }
  }
  return null
}

function decodeBase64Url(data: string): string {
  // Gmail base64url encoding: "-" → "+", "_" → "/"
  const normalized = data.replace(/-/g, '+').replace(/_/g, '/')
  try {
    return Buffer.from(normalized, 'base64').toString('utf8')
  } catch {
    return ''
  }
}
