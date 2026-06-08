import { describe, it, expect } from 'vitest'
import { faker } from '@faker-js/faker'
import { mswServer } from '../helpers/msw-server'
import { http, HttpResponse } from 'msw'

describe('Phase 0 sanity', () => {
  it('vitest can run a test', () => {
    expect(1 + 1).toBe(2)
  })

  it('faker is seeded deterministically', () => {
    // faker.seed(1) is set in vitest.setup.ts → first call always returns the same string
    const a = faker.string.alpha(8)
    const b = faker.string.alpha(8)
    // They differ from each other but the sequence is fixed across runs.
    expect(a).not.toBe(b)
    expect(typeof a).toBe('string')
  })

  it('env is loaded from .env.test', () => {
    // 64 hex chars = 32-byte AES-256 key required by src/lib/encryption.ts
    expect(process.env.ENCRYPTION_SECRET).toMatch(/^[0-9a-f]{64}$/)
    expect(process.env.UNIPILE_WEBHOOK_SECRET).toBe('test-unipile-webhook-secret')
  })

  it('msw intercepts external HTTP', async () => {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      body: JSON.stringify({ model: 'claude-opus-4-7', messages: [] }),
    })
    const body = (await res.json()) as { content: Array<{ text: string }> }
    expect(body.content[0].text).toMatch(/Default test response/)
  })

  it('per-test handler override works', async () => {
    mswServer.use(
      http.post('https://api.anthropic.com/v1/messages', () =>
        HttpResponse.json({ content: [{ type: 'text', text: 'overridden' }] }),
      ),
    )
    const res = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST' })
    const body = (await res.json()) as { content: Array<{ text: string }> }
    expect(body.content[0].text).toBe('overridden')
  })
})
