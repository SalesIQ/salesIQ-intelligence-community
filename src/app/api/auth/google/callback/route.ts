import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt } from '@/lib/encryption'
import { logError } from '@/lib/logger'
import { requireUser } from '@/lib/auth'
import { subscribeToGmailNotifications } from '@/lib/google-gmail'
import { backfillGmailInbox } from '@/lib/email-backfill'

export async function GET(req: NextRequest) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'

  try {
    const code = req.nextUrl.searchParams.get('code')
    if (!code) {
      return NextResponse.redirect(`${appUrl}/settings/connections?error=google`)
    }

    // Exchange code for tokens
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
        code,
        redirect_uri: process.env.GOOGLE_REDIRECT_URI!,
        grant_type: 'authorization_code',
      }),
    })

    const tokens = await tokenRes.json()
    if (tokens.error) throw new Error(tokens.error_description || tokens.error)

    // Get user email from Google userinfo
    const userRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    })
    const user = await userRes.json()

    // Upsert — replaces any existing Google connection
    const { userId, workspaceId } = await requireUser()
    await prisma.oAuthConnection.upsert({
      where: { user_id_provider: { user_id: userId, provider: 'google' } },
      update: {
        access_token: encrypt(tokens.access_token),
        refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
        expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
        email: user.email || null,
        is_active: true,
      },
      create: {
        user_id: userId,
        workspace_id: workspaceId,
        provider: 'google',
        access_token: encrypt(tokens.access_token),
        refresh_token: tokens.refresh_token ? encrypt(tokens.refresh_token) : null,
        expires_at: tokens.expires_in ? new Date(Date.now() + tokens.expires_in * 1000) : null,
        email: user.email || null,
      },
    })

    // Subscribe to Gmail inbox notifications (fire-and-forget)
    subscribeToGmailNotifications(userId).catch((e) =>
      console.error(
        '[google] Gmail watch subscription failed:',
        e instanceof Error ? e.message : e,
      ),
    )

    // Backfill recent inbox so the user sees content immediately, especially
    // useful in localhost setups where Pub/Sub webhooks can't reach the server.
    backfillGmailInbox(userId, workspaceId).catch((e) =>
      console.error('[email-backfill] Google backfill failed:', e instanceof Error ? e.message : e),
    )

    return NextResponse.redirect(`${appUrl}/settings/connections?success=google`)
  } catch (error) {
    logError('google-oauth-callback', error)
    return NextResponse.redirect(`${appUrl}/settings/connections?error=google`)
  }
}
