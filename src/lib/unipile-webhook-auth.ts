import crypto from 'crypto'

const PRIMARY_HEADER = 'unipile-auth'
const LEGACY_HEADER = 'x-webhook-secret'

export class UnipileWebhookNotConfiguredError extends Error {
  constructor() {
    super('UNIPILE_WEBHOOK_SECRET is not set. Refusing to accept webhook traffic.')
    this.name = 'UnipileWebhookNotConfiguredError'
  }
}

/**
 * Verify a Unipile webhook request by matching the secret header against
 * `process.env.UNIPILE_WEBHOOK_SECRET`.
 *
 * Returns `true` when the header is present and matches.
 * Returns `false` when the header is missing or does not match (always — never
 * throws on a length mismatch, even though node's timingSafeEqual would).
 * Throws {@link UnipileWebhookNotConfiguredError} when the env var is unset.
 *
 * Fail-closed: missing config is treated as an error, never as "skip the check".
 * That prevents a misconfigured deploy from silently processing forged webhooks.
 */
export function verifyUnipileWebhook(headers: Headers): boolean {
  const expected = process.env.UNIPILE_WEBHOOK_SECRET
  if (!expected) {
    throw new UnipileWebhookNotConfiguredError()
  }
  const received = headers.get(PRIMARY_HEADER) ?? headers.get(LEGACY_HEADER)
  if (!received) return false

  const expectedBuf = Buffer.from(expected, 'utf8')
  const receivedBuf = Buffer.from(received, 'utf8')
  if (expectedBuf.length !== receivedBuf.length) return false
  return crypto.timingSafeEqual(expectedBuf, receivedBuf)
}
