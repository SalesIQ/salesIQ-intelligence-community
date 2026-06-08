/**
 * Microsoft Graph API helpers.
 * Token refresh + authenticated API calls.
 */

import { prisma } from '@/lib/prisma'
import { encrypt, decrypt } from '@/lib/encryption'
import { requireUser } from '@/lib/auth'

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0'

// Debounce concurrent token refreshes: one refresh at a time per connection
const pendingRefreshes = new Map<string, Promise<string | null>>()

/**
 * Get a valid Microsoft Graph access token for the current workspace.
 * Refreshes automatically if expired. Concurrent requests share the same refresh.
 */
export async function getMicrosoftToken(userId?: string): Promise<string | null> {
  const uid = userId || (await requireUser()).userId

  const connection = await prisma.oAuthConnection.findFirst({
    where: { user_id: uid, provider: 'microsoft', is_active: true },
  })

  if (!connection) return null

  // Check if token is expired (with 5 min buffer)
  const isExpired =
    connection.expires_at && new Date(connection.expires_at).getTime() < Date.now() + 5 * 60 * 1000

  if (isExpired && connection.refresh_token) {
    // Debounce: if a refresh is already in progress for this connection, wait for it
    const existing = pendingRefreshes.get(connection.id)
    if (existing) return existing

    const refreshPromise = refreshToken(connection.id, decrypt(connection.refresh_token)).finally(
      () => pendingRefreshes.delete(connection.id),
    )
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
 * Refresh a Microsoft OAuth token using the refresh_token grant.
 */
async function refreshToken(connectionId: string, refreshToken: string): Promise<string | null> {
  const clientId = process.env.MICROSOFT_CLIENT_ID
  const clientSecret = process.env.MICROSOFT_CLIENT_SECRET
  const tenantId = process.env.MICROSOFT_TENANT_ID || 'common'

  if (!clientId || !clientSecret) return null

  try {
    const res = await fetch(`https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token',
        scope:
          'offline_access Mail.Send Mail.Read User.Read Calendars.ReadWrite OnlineMeetings.ReadWrite',
      }),
    })

    if (!res.ok) {
      console.error('[microsoft] Token refresh failed:', res.status, await res.text())
      return null
    }

    const tokens = await res.json()

    // Update stored tokens
    await prisma.oAuthConnection.update({
      where: { id: connectionId },
      data: {
        access_token: encrypt(tokens.access_token),
        refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : undefined,
        expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : undefined,
      },
    })

    console.log('[microsoft] Token refreshed successfully')
    return tokens.access_token
  } catch (e) {
    console.error('[microsoft] Token refresh error:', e instanceof Error ? e.message : e)
    return null
  }
}

/**
 * Make an authenticated GET request to Microsoft Graph.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function graphGet(path: string, userId?: string): Promise<any> {
  const token = await getMicrosoftToken(userId)
  if (!token) throw new Error('Microsoft non connecté')

  const res = await fetch(`${GRAPH_BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Graph API ${res.status}: ${text}`)
  }

  return res.json()
}

/**
 * Make an authenticated POST request to Microsoft Graph.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function graphPost(path: string, body: any, userId?: string): Promise<any> {
  const token = await getMicrosoftToken(userId)
  if (!token) throw new Error('Microsoft non connecté')

  const res = await fetch(`${GRAPH_BASE}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Graph API ${res.status}: ${text}`)
  }

  // Some endpoints (e.g. sendMail) return 202 with no body
  const contentLength = res.headers.get('content-length')
  if (res.status === 202 || contentLength === '0') return {}

  return res.json()
}

/**
 * Make an authenticated PATCH request to Microsoft Graph.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function graphPatch(path: string, body: any, userId?: string): Promise<any> {
  const token = await getMicrosoftToken(userId)
  if (!token) throw new Error('Microsoft non connecté')

  const res = await fetch(`${GRAPH_BASE}${path}`, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Graph API ${res.status}: ${text}`)
  }

  return res.json()
}

/**
 * Make an authenticated DELETE request to Microsoft Graph.
 */
/**
 * Subscribe to inbox email notifications via Microsoft Graph.
 * Subscription expires after 3 days — must be renewed.
 */
export async function subscribeToInboxNotifications(userId?: string): Promise<string | null> {
  const strip = (url: string) => url.replace(/\/+$/, '')
  const baseUrl = strip(
    process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '') ||
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : '') ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '') ||
      'http://localhost:3000',
  )

  const notificationUrl = `${baseUrl}/api/webhooks/microsoft`
  const expirationDateTime = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 - 60000).toISOString()

  const uid = userId || (await requireUser()).userId

  // Check if we already have a subscription — try to renew it first
  const connection = await prisma.oAuthConnection.findFirst({
    where: { user_id: uid, provider: 'microsoft', is_active: true },
    select: { id: true, graph_subscription_id: true },
  })

  if (connection?.graph_subscription_id) {
    const renewed = await renewSubscription(connection.graph_subscription_id, userId)
    if (renewed) {
      console.log(`[microsoft] Subscription renewed: ${connection.graph_subscription_id}`)
      return connection.graph_subscription_id
    }
    // Renewal failed (expired or deleted) — create a new one
    console.log(
      `[microsoft] Renewal failed for ${connection.graph_subscription_id}, creating new subscription`,
    )
  }

  try {
    const result = await graphPost(
      '/subscriptions',
      {
        changeType: 'created',
        notificationUrl,
        resource: "me/mailFolders('Inbox')/messages",
        expirationDateTime,
        clientState: process.env.CRON_SECRET || 'salesiq-webhook',
      },
      userId,
    )

    // Store subscription ID in the connection for renewal and webhook matching
    if (connection) {
      await prisma.oAuthConnection.update({
        where: { id: connection.id },
        data: { graph_subscription_id: result.id },
      })
    }

    console.log(`[microsoft] Subscription created: ${result.id} expires ${expirationDateTime}`)
    return result.id
  } catch (error) {
    console.error('[microsoft] Subscribe failed:', error instanceof Error ? error.message : error)
    return null
  }
}

/**
 * Renew an existing Graph subscription.
 */
export async function renewSubscription(subscriptionId: string, userId?: string): Promise<boolean> {
  const expirationDateTime = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000 - 60000).toISOString()

  try {
    await graphPatch(
      `/subscriptions/${subscriptionId}`,
      {
        expirationDateTime,
      },
      userId,
    )

    console.log(`[microsoft] Subscription renewed: ${subscriptionId}`)
    return true
  } catch {
    return false
  }
}

export async function graphDelete(path: string, userId?: string): Promise<void> {
  const token = await getMicrosoftToken(userId)
  if (!token) throw new Error('Microsoft non connecté')

  const res = await fetch(`${GRAPH_BASE}${path}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  })

  if (!res.ok) {
    const text = await res.text()
    throw new Error(`Graph API ${res.status}: ${text}`)
  }
}
