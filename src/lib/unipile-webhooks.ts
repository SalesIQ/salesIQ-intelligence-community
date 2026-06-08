/**
 * Unipile Webhook Registration
 * Ensures webhooks are registered for messaging, mail, tracking, and relations.
 * Idempotent — checks existing webhooks before creating new ones.
 */

const UNIPILE_DSN = process.env.UNIPILE_DSN || ''
const UNIPILE_API_KEY = process.env.UNIPILE_API_KEY || ''

// Valid source values — LinkedIn only (emails handled via Microsoft Graph / Gmail API)
const WEBHOOK_SOURCES = ['messaging', 'users'] as const

/**
 * Get the webhook URL for this deployment.
 */
function getWebhookUrl(): string {
  const strip = (url: string) => url.replace(/\/+$/, '') // remove trailing slashes
  if (process.env.APP_URL) return `${strip(process.env.APP_URL)}/api/webhooks/unipile`
  if (process.env.NEXT_PUBLIC_APP_URL)
    return `${strip(process.env.NEXT_PUBLIC_APP_URL)}/api/webhooks/unipile`
  // VERCEL_BRANCH_URL = stable URL per branch (e.g. project-git-dev-team.vercel.app)
  if (process.env.VERCEL_BRANCH_URL)
    return `https://${process.env.VERCEL_BRANCH_URL}/api/webhooks/unipile`
  if (process.env.VERCEL_PROJECT_PRODUCTION_URL)
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}/api/webhooks/unipile`
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}/api/webhooks/unipile`
  return 'http://localhost:3000/api/webhooks/unipile'
}

/**
 * Ensure all required webhooks are registered with Unipile.
 * Safe to call multiple times — skips sources that already have a webhook.
 */
export async function ensureWebhooksRegistered(): Promise<void> {
  if (!UNIPILE_DSN || !UNIPILE_API_KEY) {
    console.warn('[webhooks] Unipile not configured — skipping webhook registration')
    return
  }

  const webhookUrl = getWebhookUrl()
  if (webhookUrl.includes('localhost')) {
    console.warn('[webhooks] Localhost detected — skipping webhook registration')
    return
  }

  const secret = process.env.UNIPILE_WEBHOOK_SECRET || ''

  try {
    // Check existing webhooks
    const existingRes = await fetch(`https://${UNIPILE_DSN}/api/v1/webhooks`, {
      headers: { 'X-API-KEY': UNIPILE_API_KEY, Accept: 'application/json' },
    })

    let existingSources: string[] = []
    if (existingRes.ok) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data: any = await existingRes.json()
      const webhooks = data.items || data.webhooks || data || []
      if (Array.isArray(webhooks)) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        existingSources = webhooks.map((w: any) => w.source).filter(Boolean)
      }
    }

    // Register missing webhooks
    const headers: { key: string; value: string }[] = [
      { key: 'Content-Type', value: 'application/json' },
    ]
    if (secret) {
      headers.push({ key: 'Unipile-Auth', value: secret })
    }

    for (const source of WEBHOOK_SOURCES) {
      if (existingSources.includes(source)) {
        console.log(`[webhooks] Already registered: ${source}`)
        continue
      }

      try {
        const res = await fetch(`https://${UNIPILE_DSN}/api/v1/webhooks`, {
          method: 'POST',
          headers: {
            'X-API-KEY': UNIPILE_API_KEY,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ request_url: webhookUrl, source, headers }),
        })

        if (res.ok) {
          console.log(`[webhooks] Registered: ${source} → ${webhookUrl}`)
        } else {
          const text = await res.text()
          console.error(`[webhooks] Failed to register ${source}: ${res.status} ${text}`)
        }
      } catch (e) {
        console.error(`[webhooks] Error registering ${source}:`, e instanceof Error ? e.message : e)
      }
    }
  } catch (e) {
    console.error(
      '[webhooks] Error checking existing webhooks:',
      e instanceof Error ? e.message : e,
    )
  }
}
