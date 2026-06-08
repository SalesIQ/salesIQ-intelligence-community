import type { NextRequest } from 'next/server'

/**
 * Validates the authorization of a cron request.
 * Accepts either:
 *   - Vercel Cron automatic header (Authorization: Bearer $CRON_SECRET)
 *   - Custom manual secret (Authorization: Bearer $SIGNAL_CRON_SECRET)
 *
 * Vercel Cron automatically injects CRON_SECRET when you define crons in vercel.json.
 * SIGNAL_CRON_SECRET is your own secret for manual curl testing.
 *
 * Returns { ok: true } on success, { ok: false, reason } on failure.
 */
export function validateCronAuth(req: NextRequest): { ok: true } | { ok: false; reason: string } {
  const vercelSecret = process.env.CRON_SECRET
  const customSecret = process.env.SIGNAL_CRON_SECRET

  if (!vercelSecret && !customSecret) {
    return {
      ok: false,
      reason: 'No cron secret configured (set CRON_SECRET or SIGNAL_CRON_SECRET)',
    }
  }

  const authHeader = req.headers.get('authorization')
  if (!authHeader) {
    return { ok: false, reason: 'Missing authorization header' }
  }

  if (vercelSecret && authHeader === `Bearer ${vercelSecret}`) return { ok: true }
  if (customSecret && authHeader === `Bearer ${customSecret}`) return { ok: true }

  return { ok: false, reason: 'Invalid authorization' }
}
