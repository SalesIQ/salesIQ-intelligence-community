import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt, verifyCallbackSignature } from '@/lib/encryption'
import { logError } from '@/lib/logger'
import { ensureWebhooksRegistered } from '@/lib/unipile-webhooks'

// Fetch account name/email from Unipile API
async function getAccountInfo(
  accountId: string,
): Promise<{ name: string | null; email: string | null }> {
  try {
    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY
    if (!dsn || !apiKey) return { name: null, email: null }

    const res = await fetch(`https://${dsn}/api/v1/accounts/${accountId}`, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    })
    if (!res.ok) return { name: null, email: null }
    const data = await res.json()
    return {
      name: data.name || null,
      email: data.connection_params?.im?.username || data.name || null,
    }
  } catch {
    return { name: null, email: null }
  }
}

// Unipile POST callback after successful Outlook connection
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const workspaceId = req.nextUrl.searchParams.get('workspaceId')
    const userId = req.nextUrl.searchParams.get('userId')
    const sig = req.nextUrl.searchParams.get('sig')
    if (!workspaceId) return NextResponse.json({ error: 'Missing workspaceId' }, { status: 400 })
    if (!userId) return NextResponse.json({ error: 'Missing userId' }, { status: 400 })

    // Verify callback signature
    if (!verifyCallbackSignature(workspaceId, userId, sig)) {
      console.warn('[Outlook Callback] Invalid or missing signature, rejecting')
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 })
    }

    console.log('[Outlook Unipile Callback] Received:', JSON.stringify(body))

    if (body.status === 'CREATION_SUCCESS' || body.status === 'RECONNECTED') {
      const accountId = body.account_id
      if (!accountId) return NextResponse.json({ error: 'No account_id' }, { status: 400 })

      const info = await getAccountInfo(accountId)

      await prisma.oAuthConnection.upsert({
        where: { user_id_provider: { user_id: userId, provider: 'outlook_unipile' } },
        update: {
          access_token: encrypt(accountId),
          account_id: accountId,
          email: info.email,
          is_active: true,
        },
        create: {
          user_id: userId,
          workspace_id: workspaceId,
          provider: 'outlook_unipile',
          access_token: encrypt(accountId),
          account_id: accountId,
          email: info.email,
        },
      })

      console.log(
        `[Outlook Unipile Callback] Connected for workspace ${workspaceId}, account: ${info.email}, id: ${accountId}`,
      )

      // Ensure Unipile webhooks are registered (idempotent)
      console.log('[Outlook Callback] Registering webhooks...')
      ensureWebhooksRegistered().catch((e) =>
        console.error('[Outlook Callback] Webhook registration failed:', e),
      )
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    logError('outlook-unipile-callback', error)
    return NextResponse.json({ error: 'Callback failed' }, { status: 500 })
  }
}
