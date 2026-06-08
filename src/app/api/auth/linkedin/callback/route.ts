import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { encrypt, verifyCallbackSignature } from '@/lib/encryption'
import { logError } from '@/lib/logger'
import { ensureWebhooksRegistered } from '@/lib/unipile-webhooks'

// Fetch account info from Unipile API
async function getAccountInfo(
  accountId: string,
): Promise<{ name: string | null; premiumFeatures: string[] }> {
  try {
    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY
    if (!dsn || !apiKey) return { name: null, premiumFeatures: [] }

    const res = await fetch(`https://${dsn}/api/v1/accounts/${accountId}`, {
      headers: { 'X-API-KEY': apiKey, Accept: 'application/json' },
    })
    if (!res.ok) return { name: null, premiumFeatures: [] }
    const data = await res.json()

    // Extract premium features from connection params or account data
    const features: string[] =
      data.connection_params?.premiumFeatures || data.premiumFeatures || data.premium_features || []

    console.log(
      `[LinkedIn Callback] Account ${accountId}: name="${data.name}", premiumFeatures=${JSON.stringify(features)}`,
    )

    return { name: data.name || null, premiumFeatures: features }
  } catch {
    return { name: null, premiumFeatures: [] }
  }
}

// Unipile sends a POST to notify_url with account_id after successful connection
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
      console.warn('[LinkedIn Callback] Invalid or missing signature, rejecting')
      return NextResponse.json({ error: 'Invalid signature' }, { status: 403 })
    }

    console.log('[LinkedIn Callback] Received:', JSON.stringify(body))

    if (body.status === 'CREATION_SUCCESS' || body.status === 'RECONNECTED') {
      const accountId = body.account_id

      if (!accountId) {
        console.error('[LinkedIn Callback] No account_id in callback')
        return NextResponse.json({ error: 'No account_id' }, { status: 400 })
      }

      // Fetch the account info from Unipile (name + premium features)
      const accountInfo = await getAccountInfo(accountId)

      // Upsert — one LinkedIn connection per workspace
      await prisma.oAuthConnection.upsert({
        where: { user_id_provider: { user_id: userId, provider: 'linkedin_unipile' } },
        update: {
          access_token: encrypt(accountId),
          account_id: accountId,
          email: accountInfo.name,
          premium_features: accountInfo.premiumFeatures,
          is_active: true,
        },
        create: {
          user_id: userId,
          workspace_id: workspaceId,
          provider: 'linkedin_unipile',
          access_token: encrypt(accountId),
          account_id: accountId,
          email: accountInfo.name,
          premium_features: accountInfo.premiumFeatures,
        },
      })

      console.log(
        `[LinkedIn Callback] LinkedIn connected for workspace ${workspaceId}, account: ${accountInfo.name}, id: ${accountId}, features: ${accountInfo.premiumFeatures.join(', ') || 'none'}`,
      )

      // Ensure Unipile webhooks are registered (idempotent)
      console.log('[LinkedIn Callback] Registering webhooks...')
      ensureWebhooksRegistered().catch((e) =>
        console.error('[LinkedIn Callback] Webhook registration failed:', e),
      )
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    logError('linkedin-callback', error)
    return NextResponse.json({ error: 'Callback failed' }, { status: 500 })
  }
}
