import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { logError } from '@/lib/logger'
import { signCallbackParams } from '@/lib/encryption'
import { canWorkspaceConnectUnipile } from '@/lib/unipile-disconnect'

export async function DELETE() {
  try {
    const { userId } = await requireUser()

    // Get the account_id before deactivating
    const connection = await prisma.oAuthConnection.findFirst({
      where: { user_id: userId, provider: 'linkedin_unipile', is_active: true },
      select: { account_id: true },
    })

    // Delete from Unipile
    if (connection?.account_id) {
      const dsn = process.env.UNIPILE_DSN
      const apiKey = process.env.UNIPILE_API_KEY
      if (dsn && apiKey) {
        await fetch(`https://${dsn}/api/v1/accounts/${connection.account_id}`, {
          method: 'DELETE',
          headers: { 'X-API-KEY': apiKey },
        }).catch(() => {
          /* ignore if Unipile call fails */
        })
      }
    }

    // Deactivate in our DB
    await prisma.oAuthConnection.updateMany({
      where: { user_id: userId, provider: 'linkedin_unipile' },
      data: { is_active: false },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('linkedin-disconnect', error)
    return NextResponse.json({ success: false }, { status: 500 })
  }
}

// POST — returns the Unipile hosted auth URL (for popup flow)
export async function POST() {
  try {
    const { userId, workspaceId } = await requireUser()
    const dsn = process.env.UNIPILE_DSN
    const apiKey = process.env.UNIPILE_API_KEY
    const appUrl = (
      process.env.APP_URL ||
      process.env.NEXT_PUBLIC_APP_URL ||
      (process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : null) ||
      (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null) ||
      'http://localhost:3000'
    ).replace(/\/+$/, '')

    if (!dsn || !apiKey) {
      return NextResponse.json({ error: 'Unipile non configuré' }, { status: 400 })
    }

    // Pre-flight: refuse the connect if the workspace can't sustain a Unipile
    // seat (trial expired, subscription canceled, etc.). Always allowed in
    // self-hosted mode — getWorkspaceAccess returns productive=true.
    const allowed = await canWorkspaceConnectUnipile(workspaceId)
    if (!allowed) {
      return NextResponse.json(
        {
          error: 'subscription_required',
          message:
            'Une souscription active est requise pour connecter LinkedIn. Souscris ou prolonge ton essai depuis Paramètres → Facturation.',
        },
        { status: 402 },
      )
    }

    const expiresOn = new Date(Date.now() + 30 * 60 * 1000).toISOString()

    const res = await fetch(`https://${dsn}/api/v1/hosted/accounts/link`, {
      method: 'POST',
      headers: {
        'X-API-KEY': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        type: 'create',
        providers: ['LINKEDIN'],
        api_url: `https://${dsn}`,
        expiresOn,
        notify_url: `${appUrl}/api/auth/linkedin/callback?workspaceId=${workspaceId}&userId=${userId}&sig=${signCallbackParams(workspaceId, userId)}`,
        name: workspaceId,
        success_redirect_url: `${appUrl}/settings/connections?success=linkedin`,
        failure_redirect_url: `${appUrl}/settings/connections?error=linkedin`,
      }),
    })

    const data = await res.json()
    console.log('[LinkedIn Auth] Unipile response:', JSON.stringify(data))

    if (!data.url) {
      return NextResponse.json(
        { error: 'Impossible de créer le lien', debug: data },
        { status: 500 },
      )
    }

    return NextResponse.json({ url: data.url })
  } catch (error) {
    logError('linkedin-auth', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
