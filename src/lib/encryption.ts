import crypto from 'crypto'

function getKey(): Buffer {
  const secret = process.env.ENCRYPTION_SECRET
  if (!secret) {
    throw new Error('ENCRYPTION_SECRET environment variable is required')
  }
  const key = Buffer.from(secret, 'hex')
  if (key.length !== 32) {
    throw new Error(
      `ENCRYPTION_SECRET must be a 64-character hex string (32 bytes for AES-256). ` +
        `Got ${secret.length} chars, decoded to ${key.length} bytes.`,
    )
  }
  return key
}

function getSigningSecret(): string {
  const secret = process.env.ENCRYPTION_SECRET || process.env.CRON_SECRET
  if (!secret) {
    throw new Error('ENCRYPTION_SECRET or CRON_SECRET must be set to sign callback URLs.')
  }
  return secret
}

export function encrypt(text: string): string {
  const key = getKey()
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv)
  const encrypted = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  const tag = cipher.getAuthTag()
  return [iv.toString('hex'), encrypted.toString('hex'), tag.toString('hex')].join(':')
}

export function decrypt(text: string): string {
  const key = getKey()
  const parts = text.split(':')
  if (parts.length !== 3) {
    throw new Error('Invalid ciphertext format: expected "iv:ciphertext:tag"')
  }
  const [ivHex, encHex, tagHex] = parts
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'))
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'))
  return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString(
    'utf8',
  )
}

/** Sign a callback URL with HMAC-SHA256. Throws if no signing secret is configured. */
export function signCallbackParams(workspaceId: string, userId: string): string {
  const secret = getSigningSecret()
  return crypto
    .createHmac('sha256', secret)
    .update(`${workspaceId}:${userId}`)
    .digest('hex')
    .slice(0, 16)
}

/** Verify a callback signature. Returns false on any verification failure (never throws). */
export function verifyCallbackSignature(
  workspaceId: string,
  userId: string,
  sig: string | null,
): boolean {
  if (!sig) return false
  let expected: string
  try {
    expected = signCallbackParams(workspaceId, userId)
  } catch {
    // Missing signing secret: refuse to accept any signature.
    return false
  }
  const sigBuf = Buffer.from(sig, 'utf8')
  const expectedBuf = Buffer.from(expected, 'utf8')
  if (sigBuf.length !== expectedBuf.length) return false
  return crypto.timingSafeEqual(sigBuf, expectedBuf)
}
