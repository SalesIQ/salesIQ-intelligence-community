import { NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

const UNIPILE_DSN = process.env.UNIPILE_DSN || ''
const UNIPILE_API_KEY = process.env.UNIPILE_API_KEY || ''

/**
 * POST — Register all Unipile webhooks.
 * Call this once after deployment to set up webhook listeners.
 * Registers: messaging, mail, tracking, relation webhooks.
 */
export async function POST() {
  try {
    await requireWorkspaceId()

    if (!UNIPILE_DSN || !UNIPILE_API_KEY) {
      return NextResponse.json({ success: false, error: 'Unipile not configured' }, { status: 400 })
    }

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

    const webhookUrl = `${baseUrl}/api/webhooks/unipile`
    const secret = process.env.UNIPILE_WEBHOOK_SECRET || ''

    const headers: { key: string; value: string }[] = [
      { key: 'Content-Type', value: 'application/json' },
    ]
    if (secret) {
      headers.push({ key: 'Unipile-Auth', value: secret })
    }

    const sources = ['messaging', 'users']
    const results: { source: string; success: boolean; error?: string }[] = []

    for (const source of sources) {
      try {
        const res = await fetch(`https://${UNIPILE_DSN}/api/v1/webhooks`, {
          method: 'POST',
          headers: {
            'X-API-KEY': UNIPILE_API_KEY,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            request_url: webhookUrl,
            source,
            headers,
          }),
        })

        if (res.ok) {
          results.push({ source, success: true })
          console.log(`[webhook-register] Registered: ${source} → ${webhookUrl}`)
        } else {
          const text = await res.text()
          results.push({ source, success: false, error: `${res.status}: ${text}` })
          console.error(`[webhook-register] Failed ${source}: ${res.status} ${text}`)
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Unknown error'
        results.push({ source, success: false, error: msg })
      }
    }

    const allSuccess = results.every((r) => r.success)
    return NextResponse.json({
      success: allSuccess,
      webhookUrl,
      results,
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

/**
 * GET — List registered webhooks.
 */
export async function GET() {
  try {
    await requireWorkspaceId()

    if (!UNIPILE_DSN || !UNIPILE_API_KEY) {
      return NextResponse.json({ success: false, error: 'Unipile not configured' }, { status: 400 })
    }

    const res = await fetch(`https://${UNIPILE_DSN}/api/v1/webhooks`, {
      headers: {
        'X-API-KEY': UNIPILE_API_KEY,
        Accept: 'application/json',
      },
    })

    if (!res.ok) {
      return NextResponse.json({ success: false, error: `${res.status}` }, { status: 500 })
    }

    const data = await res.json()
    return NextResponse.json({ success: true, webhooks: data })
  } catch (error) {
    logError('webhook-list', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
