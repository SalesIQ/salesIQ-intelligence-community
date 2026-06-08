import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt } from '@/lib/encryption'
import { logError } from '@/lib/logger'
import { requireUser } from '@/lib/auth'
import { subscribeToInboxNotifications } from '@/lib/microsoft-graph'
import { backfillMicrosoftInbox } from '@/lib/email-backfill'

export async function GET(req: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

  try {
    const code = req.nextUrl.searchParams.get('code')
    if (!code) {
      return NextResponse.redirect(`${appUrl}/settings/connections?error=microsoft`)
    }

    // Exchange code for tokens
    const tokenRes = await fetch(
      `https://login.microsoftonline.com/${process.env.MICROSOFT_TENANT_ID || 'common'}/oauth2/v2.0/token`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: process.env.MICROSOFT_CLIENT_ID!,
          client_secret: process.env.MICROSOFT_CLIENT_SECRET!,
          code,
          redirect_uri: process.env.MICROSOFT_REDIRECT_URI!,
          grant_type: 'authorization_code',
        }),
      },
    )

    const tokens = await tokenRes.json()
    if (tokens.error) throw new Error(tokens.error_description || tokens.error)

    // Get user email
    const userRes = await fetch('https://graph.microsoft.com/v1.0/me', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    const user = await userRes.json()

    // Upsert — replaces any existing Microsoft connection
    const { userId, workspaceId } = await requireUser()
    await prisma.oAuthConnection.upsert({
      where: { user_id_provider: { user_id: userId, provider: 'microsoft' } },
      update: {
        access_token: encrypt(tokens.access_token),
        refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
        expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
        email: user.mail || user.userPrincipalName || null,
        is_active: true,
      },
      create: {
        user_id: userId,
        workspace_id: workspaceId,
        provider: 'microsoft',
        access_token: encrypt(tokens.access_token),
        refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
        expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
        email: user.mail || user.userPrincipalName || null,
      },
    })

    // Subscribe to inbox notifications for real-time email detection
    // The subscription ID is stored automatically in the connection by subscribeToInboxNotifications
    subscribeToInboxNotifications(userId).catch((e) =>
      console.error('[microsoft] Inbox subscription failed:', e instanceof Error ? e.message : e),
    )

    // Backfill recent inbox so the user sees content immediately, especially
    // useful in localhost setups where Graph subscriptions can't reach the server.
    backfillMicrosoftInbox(userId, workspaceId).catch((e) =>
      console.error(
        '[email-backfill] Microsoft backfill failed:',
        e instanceof Error ? e.message : e,
      ),
    )

    return NextResponse.redirect(`${appUrl}/settings/connections?success=microsoft`)
  } catch (error) {
    logError('microsoft-oauth-callback', error)
    return NextResponse.redirect(`${appUrl}/settings/connections?error=microsoft`)
  }
}
