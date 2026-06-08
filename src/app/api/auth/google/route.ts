import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'

export async function DELETE() {
  const { userId } = await requireUser()
  await prisma.oAuthConnection.updateMany({
    where: { user_id: userId, provider: 'google' },
    data: { is_active: false },
  })
  return NextResponse.json({ success: true })
}

export async function GET() {
  const { userId } = await requireUser()
  const clientId = process.env.GOOGLE_CLIENT_ID
  const redirectUri = process.env.GOOGLE_REDIRECT_URI

  if (!clientId || !redirectUri) {
    return NextResponse.redirect(
      `${process.env.NEXT_PUBLIC_APP_URL}/settings/connections?error=google_not_configured`,
    )
  }

  // Block if another email provider is already connected
  const existing = await prisma.oAuthConnection.findFirst({
    where: { user_id: userId, is_active: true, provider: { in: ['microsoft'] } },
  })
  if (existing) {
    return NextResponse.redirect(
      `${process.env.NEXT_PUBLIC_APP_URL}/settings/connections?error=email_already_connected`,
    )
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope:
      'openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/calendar',
    access_type: 'offline',
    prompt: 'consent', // Force consent to always get refresh_token
  })

  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
}
