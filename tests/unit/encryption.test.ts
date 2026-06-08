import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const VALID_HEX_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef' // 64 hex = 32 bytes
const ANOTHER_HEX_KEY = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210'

async function loadFresh() {
  // Force a fresh module evaluation so env-var changes take effect.
  vi.resetModules()
  return await import('../../src/lib/encryption')
}

describe('encryption', () => {
  let originalSecret: string | undefined
  let originalCronSecret: string | undefined

  beforeEach(() => {
    originalSecret = process.env.ENCRYPTION_SECRET
    originalCronSecret = process.env.CRON_SECRET
  })

  afterEach(() => {
    process.env.ENCRYPTION_SECRET = originalSecret
    process.env.CRON_SECRET = originalCronSecret
  })

  describe('encrypt/decrypt round-trip', () => {
    it('decrypts what it encrypts', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { encrypt, decrypt } = await loadFresh()
      const plaintext = 'hello world ✨'
      const ciphertext = encrypt(plaintext)
      expect(ciphertext).not.toBe(plaintext)
      expect(decrypt(ciphertext)).toBe(plaintext)
    })

    it('different keys produce different ciphertexts (non-deterministic via IV)', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { encrypt } = await loadFresh()
      const a = encrypt('same input')
      const b = encrypt('same input')
      expect(a).not.toBe(b) // IV is random
    })

    it('tampered ciphertext throws on decrypt (auth tag check)', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { encrypt, decrypt } = await loadFresh()
      const ciphertext = encrypt('hello world')
      const [iv, enc, tag] = ciphertext.split(':')
      const tamperedEnc = (enc[0] === '0' ? '1' : '0') + enc.slice(1)
      expect(() => decrypt(`${iv}:${tamperedEnc}:${tag}`)).toThrow()
    })

    it('decrypt with wrong key throws', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { encrypt } = await loadFresh()
      const ciphertext = encrypt('hello world')
      process.env.ENCRYPTION_SECRET = ANOTHER_HEX_KEY
      const { decrypt } = await loadFresh()
      expect(() => decrypt(ciphertext)).toThrow()
    })

    it('decrypt rejects malformed ciphertext format', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { decrypt } = await loadFresh()
      expect(() => decrypt('not-a-ciphertext')).toThrow()
      expect(() => decrypt('only:two')).toThrow()
    })
  })

  describe('ENCRYPTION_SECRET validation', () => {
    it('throws when ENCRYPTION_SECRET is missing', async () => {
      delete process.env.ENCRYPTION_SECRET
      const { encrypt } = await loadFresh()
      expect(() => encrypt('x')).toThrow(/ENCRYPTION_SECRET/)
    })

    it('throws when ENCRYPTION_SECRET is not valid hex of correct length', async () => {
      process.env.ENCRYPTION_SECRET = 'short'
      const { encrypt } = await loadFresh()
      expect(() => encrypt('x')).toThrow(/hex|32 bytes|AES-256/i)
    })

    it('throws when ENCRYPTION_SECRET is the wrong byte length', async () => {
      // 32 hex chars = 16 bytes (AES-128), not AES-256
      process.env.ENCRYPTION_SECRET = '0123456789abcdef0123456789abcdef'
      const { encrypt } = await loadFresh()
      expect(() => encrypt('x')).toThrow()
    })
  })

  describe('signCallbackParams / verifyCallbackSignature', () => {
    it('round-trips a valid signature', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { signCallbackParams, verifyCallbackSignature } = await loadFresh()
      const sig = signCallbackParams('ws_1', 'user_1')
      expect(verifyCallbackSignature('ws_1', 'user_1', sig)).toBe(true)
    })

    it('rejects a forged signature', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { verifyCallbackSignature } = await loadFresh()
      expect(verifyCallbackSignature('ws_1', 'user_1', 'aaaaaaaaaaaaaaaa')).toBe(false)
    })

    it('rejects null signature', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { verifyCallbackSignature } = await loadFresh()
      expect(verifyCallbackSignature('ws_1', 'user_1', null)).toBe(false)
    })

    it('signatures differ across workspaces and users', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { signCallbackParams } = await loadFresh()
      expect(signCallbackParams('ws_1', 'user_1')).not.toBe(signCallbackParams('ws_2', 'user_1'))
      expect(signCallbackParams('ws_1', 'user_1')).not.toBe(signCallbackParams('ws_1', 'user_2'))
    })

    it('CRITICAL: throws when neither ENCRYPTION_SECRET nor CRON_SECRET is set', async () => {
      // Before the fix this fell back to the literal string 'fallback',
      // making all signatures deterministic and trivially forgeable.
      delete process.env.ENCRYPTION_SECRET
      delete process.env.CRON_SECRET
      const { signCallbackParams } = await loadFresh()
      expect(() => signCallbackParams('ws_1', 'user_1')).toThrow(/ENCRYPTION_SECRET|CRON_SECRET/)
    })

    it('CRITICAL: verifyCallbackSignature returns false (not throw) when secrets are missing', async () => {
      delete process.env.ENCRYPTION_SECRET
      delete process.env.CRON_SECRET
      const { verifyCallbackSignature } = await loadFresh()
      // A real attacker could send any sig; if our signing key is missing the
      // verifier must reject, not crash and not accept.
      expect(verifyCallbackSignature('ws_1', 'user_1', 'aaaaaaaaaaaaaaaa')).toBe(false)
    })

    it('verifyCallbackSignature returns false (not throw) when sig length differs from expected', async () => {
      process.env.ENCRYPTION_SECRET = VALID_HEX_KEY
      const { verifyCallbackSignature } = await loadFresh()
      // Was a RangeError because timingSafeEqual requires equal-length buffers.
      expect(verifyCallbackSignature('ws_1', 'user_1', 'short')).toBe(false)
      expect(verifyCallbackSignature('ws_1', 'user_1', 'a'.repeat(1024))).toBe(false)
    })

    it('uses CRON_SECRET fallback when ENCRYPTION_SECRET is missing', async () => {
      delete process.env.ENCRYPTION_SECRET
      process.env.CRON_SECRET = 'some-cron-secret-value'
      const { signCallbackParams, verifyCallbackSignature } = await loadFresh()
      const sig = signCallbackParams('ws_1', 'user_1')
      expect(verifyCallbackSignature('ws_1', 'user_1', sig)).toBe(true)
    })
  })
})
