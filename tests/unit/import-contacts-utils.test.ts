import { describe, it, expect } from 'vitest'
import {
  normalizeCompanyName,
  normalizeEmail,
  normalizeDomain,
  normalizeFullName,
} from '@/lib/import-contacts-utils'

describe('normalizeCompanyName', () => {
  it('returns empty string for null/undefined/empty', () => {
    expect(normalizeCompanyName(null)).toBe('')
    expect(normalizeCompanyName(undefined)).toBe('')
    expect(normalizeCompanyName('')).toBe('')
  })

  it('trims surrounding whitespace', () => {
    expect(normalizeCompanyName('  Acme Corp  ')).toBe('Acme Corp')
  })

  it('collapses runs of whitespace into a single space', () => {
    expect(normalizeCompanyName('Acme   Corp\t\tLLC')).toBe('Acme Corp LLC')
  })

  it('preserves casing (DB lookup will be case-insensitive)', () => {
    expect(normalizeCompanyName('Acme Corp')).toBe('Acme Corp')
    expect(normalizeCompanyName('ACME CORP')).toBe('ACME CORP')
  })

  it('CRITICAL: treats NFC and NFD unicode forms as the same string', () => {
    // "café" NFC: e + ´ as one codepoint (00E9)
    // "café" NFD: e (0065) + combining acute (0301)
    const nfc = 'café'
    const nfd = 'café'
    expect(nfc).not.toBe(nfd) // raw strings differ
    expect(normalizeCompanyName(nfc)).toBe(normalizeCompanyName(nfd))
  })

  it('newlines and tabs collapse to a single space', () => {
    expect(normalizeCompanyName('Acme\nCorp')).toBe('Acme Corp')
    expect(normalizeCompanyName('Acme\r\nCorp')).toBe('Acme Corp')
  })
})

describe('normalizeEmail', () => {
  it('lowercases and trims', () => {
    expect(normalizeEmail('  Foo@Example.COM  ')).toBe('foo@example.com')
  })

  it('preserves plus-tagging (different mailbox semantically)', () => {
    expect(normalizeEmail('foo+bar@example.com')).toBe('foo+bar@example.com')
    expect(normalizeEmail('foo+bar@example.com')).not.toBe(normalizeEmail('foo@example.com'))
  })

  it('NFC normalizes unicode local parts', () => {
    const nfc = 'café@example.com'
    const nfd = 'café@example.com'
    expect(normalizeEmail(nfc)).toBe(normalizeEmail(nfd))
  })

  it('empty for null/undefined', () => {
    expect(normalizeEmail(null)).toBe('')
    expect(normalizeEmail(undefined)).toBe('')
  })
})

describe('normalizeDomain', () => {
  it('strips http/https protocol', () => {
    expect(normalizeDomain('https://acme.com')).toBe('acme.com')
    expect(normalizeDomain('http://acme.com')).toBe('acme.com')
  })

  it('strips www. prefix', () => {
    expect(normalizeDomain('www.acme.com')).toBe('acme.com')
    expect(normalizeDomain('https://www.acme.com')).toBe('acme.com')
  })

  it('strips path and query', () => {
    expect(normalizeDomain('https://www.acme.com/about?x=1')).toBe('acme.com')
    expect(normalizeDomain('acme.com/jobs')).toBe('acme.com')
  })

  it('lowercases', () => {
    expect(normalizeDomain('Acme.COM')).toBe('acme.com')
  })

  it('empty for null/undefined', () => {
    expect(normalizeDomain(null)).toBe('')
    expect(normalizeDomain(undefined)).toBe('')
    expect(normalizeDomain('')).toBe('')
  })
})

describe('normalizeFullName', () => {
  it('trims and collapses', () => {
    expect(normalizeFullName('  John   Doe  ')).toBe('John Doe')
  })

  it('handles NFC/NFD identically', () => {
    expect(normalizeFullName('José')).toBe(normalizeFullName('José'))
  })
})
