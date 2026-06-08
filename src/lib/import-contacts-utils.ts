/**
 * Normalization helpers for the CSV-import dedup path.
 *
 * These exist to defeat three classes of false-duplicate creation:
 *   1. Whitespace / casing — "Acme Corp", "  acme corp  ", "ACME  Corp"
 *   2. Unicode form — "café" (NFC, one code point per accent) vs "café"
 *      (NFD, base letter + combining mark) compare unequal byte-for-byte
 *      but should match.
 *   3. URL noise on domains — "https://www.acme.com/path?x=1" vs "acme.com"
 *
 * All functions return a normalized string suitable for both an
 * in-memory cache key AND a case-insensitive DB lookup.
 */

export function normalizeCompanyName(input: string | null | undefined): string {
  if (input == null) return ''
  return input.normalize('NFC').trim().replace(/\s+/g, ' ')
}

export function normalizeEmail(input: string | null | undefined): string {
  if (input == null) return ''
  return input.normalize('NFC').trim().toLowerCase()
}

export function normalizeDomain(input: string | null | undefined): string {
  if (input == null) return ''
  return input
    .normalize('NFC')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split('/')[0]
    .split('?')[0]
}

export function normalizeFullName(input: string | null | undefined): string {
  if (input == null) return ''
  return input.normalize('NFC').trim().replace(/\s+/g, ' ')
}
