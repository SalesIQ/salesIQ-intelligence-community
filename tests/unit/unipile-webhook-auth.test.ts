import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { verifyUnipileWebhook, UnipileWebhookNotConfiguredError } from '@/lib/unipile-webhook-auth'

const SECRET = 'super-secret-webhook-value-1234'

function headers(record: Record<string, string>): Headers {
  const h = new Headers()
  for (const [k, v] of Object.entries(record)) h.set(k, v)
  return h
}

describe('verifyUnipileWebhook', () => {
  let originalSecret: string | undefined

  beforeEach(() => {
    originalSecret = process.env.UNIPILE_WEBHOOK_SECRET
    process.env.UNIPILE_WEBHOOK_SECRET = SECRET
  })

  afterEach(() => {
    process.env.UNIPILE_WEBHOOK_SECRET = originalSecret
  })

  it('returns true for a matching unipile-auth header', () => {
    expect(verifyUnipileWebhook(headers({ 'unipile-auth': SECRET }))).toBe(true)
  })

  it('returns true for the legacy x-webhook-secret header', () => {
    expect(verifyUnipileWebhook(headers({ 'x-webhook-secret': SECRET }))).toBe(true)
  })

  it('returns false when the header is missing', () => {
    expect(verifyUnipileWebhook(headers({}))).toBe(false)
    expect(verifyUnipileWebhook(headers({ 'content-type': 'application/json' }))).toBe(false)
  })

  it('returns false when the header value is wrong', () => {
    expect(verifyUnipileWebhook(headers({ 'unipile-auth': 'wrong-value-with-same-length' }))).toBe(
      false,
    )
  })

  it('returns false when the header value is too short', () => {
    // Without the length-guard this would throw RangeError from timingSafeEqual.
    expect(verifyUnipileWebhook(headers({ 'unipile-auth': 'tiny' }))).toBe(false)
  })

  it('returns false when the header value is too long', () => {
    expect(
      verifyUnipileWebhook(
        headers({ 'unipile-auth': SECRET + '-extra-bytes-that-make-it-longer' }),
      ),
    ).toBe(false)
  })

  it('CRITICAL: throws when UNIPILE_WEBHOOK_SECRET is unset (fail-closed)', () => {
    // Before the fix the verification was silently skipped, accepting ANY
    // request. Now we throw so the caller returns a server-error response
    // and ops sees the misconfig in logs.
    delete process.env.UNIPILE_WEBHOOK_SECRET
    expect(() => verifyUnipileWebhook(headers({ 'unipile-auth': 'anything' }))).toThrow(
      UnipileWebhookNotConfiguredError,
    )
  })

  it('prefers unipile-auth over x-webhook-secret when both are present', () => {
    expect(
      verifyUnipileWebhook(headers({ 'unipile-auth': SECRET, 'x-webhook-secret': 'wrong' })),
    ).toBe(true)
    expect(
      verifyUnipileWebhook(
        headers({
          'unipile-auth': 'wrong-but-same-length-as-real-1234',
          'x-webhook-secret': SECRET,
        }),
      ),
    ).toBe(false)
  })
})
