import { Resend } from 'resend'

/**
 * Lazily-created Resend client. Created on first use so importing this module
 * never crashes a self-hosted deployment that has no Resend key configured.
 * Used for transactional owner alerts — see src/lib/inngest/owner-notifications.ts.
 */
let client: Resend | null = null

export function getResend(): Resend {
  if (client) return client
  const key = process.env.RESEND_API_KEY
  if (!key) throw new Error('RESEND_API_KEY is not configured')
  client = new Resend(key)
  return client
}
