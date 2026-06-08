/**
 * Google Gmail API helpers.
 * Token refresh + authenticated API calls.
 * Mirrors the pattern of microsoft-graph.ts.
 */

import { prisma } from '@/lib/prisma'
import { encrypt, decrypt } from '@/lib/encryption'
import { requireUser } from '@/lib/auth'

const GMAIL_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me'

// Debounce concurrent token refreshes: one refresh at a time per connection
const pendingRefreshes = new Map<string, Promise<string | null>>()

/**
 * Get a valid Google access token for the current user.
 * Refreshes automatically if expired. Concurrent requests share the same refresh.
 */
export async function getGoogleToken(userId?: string): Promise<string | null> {
  const uid = userId || (await requireUser()).userId

  const connection = await prisma.oAuthConnection.findFirst({
    where: { user_id: uid, provider: 'google', is_active: true },
  })

  if (!connection) return null

  // Check if token is expired (with 5 min buffer)
  const isExpired =
    connection.expires_at && new Date(connection.expires_at).getTime() < Date.now() + 5 * 60 * 1000

  if (isExpired && connection.refresh_token) {
    const existing = pendingRefreshes.get(connection.id)
    if (existing) return existing

    const refreshPromise = refreshGoogleToken(
      connection.id,
      decrypt(connection.refresh_token),
    ).finally(() => pendingRefreshes.delete(connection.id))
    pendingRefreshes.set(connection.id, refreshPromise)

    const newToken = await refreshPromise
    if (newToken) return newToken
  }

  try {
    return decrypt(connection.access_token)
  } catch {
    return null
  }
}

/**
 * Refresh a Google OAuth token using the refresh_token grant.
 */
async function refreshGoogleToken(
  connectionId: string,
  refreshToken: string,
): Promise<string | null> {
  const clientId = process.env.GOOGLE_CLIENT_ID
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET

  if (!clientId || !clientSecret) return null

  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
      }),
    })

    if (!res.ok) {
      console.error('[google] Token refresh failed:', res.status, await res.text())
      return null
    }

    const tokens = await res.json()

    await prisma.oAuthConnection.update({
      where: { id: connectionId },
      data: {
        access_token: encrypt(tokens.access_token),
        // Google may or may not return a new refresh token
        refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : undefined,
        expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : undefined,
      },
    })

    console.log('[google] Token refreshed successfully')
    return tokens.access_token
  } catch (e) {
    console.error('[google] Token refresh error:', e instanceof Error ? e.message : e)
    return null
  }
}

/**
 * Make an authenticated GET request to Gmail API.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function gmailGet(path: string, userId?: string): Promise<any> {
  const token = await getGoogleToken(userId)
  if (!token) throw new Error('Gmail non connecté')

  const res = await fetch(`${GMAIL_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Gmail API ${res.status}: ${text}`)
  }

  return res.json()
}

/**
 * Make an authenticated POST request to Gmail API.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function gmailPost(path: string, body: any, userId?: string): Promise<any> {
  const token = await getGoogleToken(userId)
  if (!token) throw new Error('Gmail non connecté')

  const res = await fetch(`${GMAIL_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Gmail API ${res.status}: ${text}`)
  }

  return res.json()
}

/**
 * Send an email via Gmail API.
 * Gmail requires a base64url-encoded RFC 2822 MIME message.
 */
export async function gmailSend(
  to: string,
  subject: string,
  htmlBody: string,
  userId?: string,
): Promise<{ messageId: string }> {
  // Build RFC 2822 MIME message
  const mime = [
    'Content-Type: text/html; charset="UTF-8"',
    'MIME-Version: 1.0',
    `To: ${to}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString('base64')}?=`,
    '',
    htmlBody,
  ].join('\r\n')

  // Base64url encode (replace +/= with URL-safe chars)
  const encoded = Buffer.from(mime)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')

  const result = await gmailPost('/messages/send', { raw: encoded }, userId)

  return { messageId: result.id || `gmail-${Date.now()}` }
}

/**
 * List messages matching a Gmail search query.
 */
export async function gmailListMessages(
  query: string,
  maxResults: number = 50,
  userId?: string,
): Promise<{ id: string; threadId: string }[]> {
  const params = new URLSearchParams({
    q: query,
    maxResults: String(maxResults),
  })

  const data = await gmailGet(`/messages?${params}`, userId)
  return data.messages || []
}

/**
 * Get a full message by ID with headers and body.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function gmailGetMessage(messageId: string, userId?: string): Promise<any> {
  return gmailGet(`/messages/${messageId}?format=full`, userId)
}

/**
 * Extract header value from a Gmail message.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getHeader(message: any, name: string): string | null {
  const headers = message.payload?.headers || []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const header = headers.find((h: any) => h.name.toLowerCase() === name.toLowerCase())
  return header?.value || null
}

/**
 * Extract plain text body preview from a Gmail message.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function getBodyPreview(message: any): string {
  return message.snippet || ''
}

// ── Gmail Watch (push notifications) ─────────────────────────────────────────

/**
 * Subscribe to Gmail inbox notifications via Google Cloud Pub/Sub.
 * Gmail watch() tells Google to push notifications to our Pub/Sub topic
 * whenever new emails arrive in the inbox.
 *
 * Requires:
 * - GOOGLE_PUBSUB_TOPIC env var (e.g. "projects/salesiq-123/topics/gmail-notifications")
 * - Pub/Sub topic with gmail-api-push@system.gserviceaccount.com as publisher
 * - Push subscription on the topic pointing to /api/webhooks/google
 *
 * Watch expires after ~7 days — must be renewed by cron.
 */
export async function subscribeToGmailNotifications(userId?: string): Promise<string | null> {
  const topicName = process.env.GOOGLE_PUBSUB_TOPIC
  if (!topicName) {
    console.warn('[google] GOOGLE_PUBSUB_TOPIC not configured — skipping Gmail watch')
    return null
  }

  try {
    const result = await gmailPost(
      '/watch',
      {
        topicName,
        labelIds: ['INBOX'],
      },
      userId,
    )

    const historyId = result.historyId
    const expiration = result.expiration

    console.log(
      `[google] Gmail watch subscribed: historyId=${historyId}, expires=${new Date(Number(expiration)).toISOString()}`,
    )

    // Store historyId in account_id for use by the webhook
    const uid = userId || (await requireUser()).userId
    await prisma.oAuthConnection.updateMany({
      where: { user_id: uid, provider: 'google' },
      data: { account_id: String(historyId) },
    })

    return historyId
  } catch (error) {
    console.error('[google] Gmail watch failed:', error instanceof Error ? error.message : error)
    return null
  }
}

// ── Google Calendar ──────────────────────────────────────────────────────────

const GCAL_BASE = 'https://www.googleapis.com/calendar/v3'

/**
 * Make an authenticated GET request to Google Calendar API.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function gcalGet(path: string, userId?: string): Promise<any> {
  const token = await getGoogleToken(userId)
  if (!token) throw new Error('Google Calendar non connecté')

  const res = await fetch(`${GCAL_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Google Calendar API ${res.status}: ${text}`)
  }

  return res.json()
}

/**
 * Make an authenticated POST request to Google Calendar API.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function gcalPost(path: string, body: any, userId?: string): Promise<any> {
  const token = await getGoogleToken(userId)
  if (!token) throw new Error('Google Calendar non connecté')

  const res = await fetch(`${GCAL_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Google Calendar API ${res.status}: ${text}`)
  }

  return res.json()
}

/**
 * Make an authenticated PATCH request to Google Calendar API.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function gcalPatch(path: string, body: any, userId?: string): Promise<any> {
  const token = await getGoogleToken(userId)
  if (!token) throw new Error('Google Calendar non connecté')

  const res = await fetch(`${GCAL_BASE}${path}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Google Calendar API ${res.status}: ${text}`)
  }

  return res.json()
}

/**
 * Make an authenticated DELETE request to Google Calendar API.
 */
export async function gcalDelete(path: string, userId?: string): Promise<void> {
  const token = await getGoogleToken(userId)
  if (!token) throw new Error('Google Calendar non connecté')

  const res = await fetch(`${GCAL_BASE}${path}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!res.ok && res.status !== 204) {
    const text = await res.text()
    throw new Error(`Google Calendar API ${res.status}: ${text}`)
  }
}
