import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'

export async function DELETE() {
  const { userId } = await requireUser()
  await prisma.oAuthConnection.updateMany({
    where: { user_id: userId, provider: 'microsoft' },
    data: { is_active: false },
  })
  return NextResponse.json({ success: true })
}

export async function GET() {
  const { userId } = await requireUser()
  const clientId = process.env.MICROSOFT_CLIENT_ID
  const redirectUri = process.env.MICROSOFT_REDIRECT_URI
  const tenantId = process.env.MICROSOFT_TENANT_ID || 'common'

  if (!clientId || !redirectUri) {
    return NextResponse.redirect(
      `${process.env.NEXT_PUBLIC_APP_URL}/settings/connections?error=microsoft_not_configured`,
    )
  }

  // Block if another email provider is already connected
  const existing = await prisma.oAuthConnection.findFirst({
    where: { user_id: userId, is_active: true, provider: { in: ['google'] } },
  })
  if (existing) {
    return NextResponse.redirect(
      `${process.env.NEXT_PUBLIC_APP_URL}/settings/connections?error=email_already_connected`,
    )
  }

  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    redirect_uri: redirectUri,
    scope:
      'offline_access Mail.Send Mail.Read User.Read Calendars.ReadWrite OnlineMeetings.ReadWrite',
    response_mode: 'query',
  })

  return NextResponse.redirect(
    `https://login.microsoftonline.com/${tenantId}/oauth2/v2.0/authorize?${params}`,
  )
}
