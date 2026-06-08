// ============================================
// GlobalCompany upsert with smart merge logic
//
// Single entry point for writing to the shared global_companies table.
// Handles:
//   - deduplication by domain, official ID (SIREN/Zefix), or normalized name+country
//   - per-field source tracking via the fieldSources JSON column
//   - merge rules: higher-confidence sources win, ties broken by recency
//
// Every code path that creates or enriches a company (user input, scraping,
// discovery, LinkedIn fetch, signal detection, etc.) MUST go through here.
// ============================================

import { prisma } from '@/lib/prisma'
import type { GlobalCompany, GlobalCompanySource, Prisma } from '@prisma/client'
import { isPlatformDomain } from './platform-domains'

// ── Confidence levels ────────────────────────────────────────────────────────

/**
 * Confidence level per source. Higher = more trustworthy.
 * When two sources disagree on a field, the one with higher confidence wins.
 * On ties (equal confidence), the newer value wins if older than 30 days.
 */
export const SOURCE_CONFIDENCE: Record<GlobalCompanySource, number> = {
  // Tier 1 — Official government sources
  SIRENE: 10,
  ZEFIX: 10,
  // Tier 2 — Official publications
  SHAB: 9,
  BODACC: 9,
  TENDER_DISCOVERY: 9,
  // Tier 3 — Premium enrichment APIs
  LUSHA: 8,
  // Tier 4 — Structured third-party sources
  UNIPILE_LINKEDIN: 7,
  GOOGLE_PLACES: 7,
  // Tier 5 — Scraping / semi-structured
  WEBSITE_SCRAPING: 6,
  SERP_API: 6,
  // Tier 6 — User-provided
  USER_INPUT: 5,
  MICROSOFT_CONTACTS: 5,
  GOOGLE_CONTACTS: 5,
  // Tier 7 — AI extraction from structured context
  DISCOVERY_AI_HAIKU: 4,
  // Tier 8 — AI from loose context (news articles)
  SIGNAL_DISCOVERY_HAIKU: 3,
  // Tier 9 — Bulk import
  CSV_IMPORT: 2,
  // Legacy mappings (same confidence as their new counterparts)
  SIGNAL_DISCOVERY: 3, // alias for SIGNAL_DISCOVERY_HAIKU
  MANUAL: 5, // alias for USER_INPUT
  SCRAPING: 6, // alias for WEBSITE_SCRAPING
}

// ── Types ────────────────────────────────────────────────────────────────────

/**
 * Firmographic input fields. All optional — only provided fields are considered.
 * Mirrors the GlobalCompany model minus system fields.
 */
export interface GlobalCompanyInput {
  // Identity
  name?: string
  legalName?: string | null
  domain?: string | null

  // Location
  country?: string
  region?: string | null
  city?: string | null
  address?: string | null
  postalCode?: string | null

  // Classification
  legalForm?: string | null
  industry?: string | null
  industryCode?: string | null
  description?: string | null

  // Size
  employeeRange?: string | null
  employeeCount?: number | null
  revenueRange?: string | null

  // Official identifiers
  siren?: string | null
  siret?: string | null
  zefixUid?: string | null
  zefixEhraId?: string | null
  vatNumber?: string | null

  // Web & social
  websiteUrl?: string | null
  linkedinUrl?: string | null
  linkedinCompanyId?: string | null
  logoUrl?: string | null
  phone?: string | null

  // Dates
  foundedYear?: number | null
}

/**
 * Shape of each entry in the fieldSources JSON map.
 */
export interface FieldSourceEntry {
  source: GlobalCompanySource
  confidence: number
  updatedAt: string // ISO timestamp
}

export type FieldSourcesMap = Record<string, FieldSourceEntry>

export interface UpsertArgs {
  input: GlobalCompanyInput
  source: GlobalCompanySource
  /** If provided, skip matching and upsert directly on this ID. */
  globalCompanyId?: string
}

export interface UpsertResult {
  globalCompany: GlobalCompany
  wasCreated: boolean
  fieldsUpdated: string[]
  fieldsSkipped: string[]
}

// ── Main entry point ─────────────────────────────────────────────────────────

/**
 * Upsert a GlobalCompany using smart merge logic.
 *
 * Flow:
 *   1. Find or create the global company (dedup by domain → official ID → name+country)
 *   2. For each non-null field in input, compare new source confidence against
 *      the existing confidence stored in fieldSources
 *   3. Write the field only if the new source is better, OR the existing source
 *      is older than 90 days and the new one matches its confidence
 *   4. Update fieldSources accordingly
 */
export async function upsertGlobalCompany(args: UpsertArgs): Promise<UpsertResult> {
  const { source } = args
  const newConfidence = SOURCE_CONFIDENCE[source] ?? 1
  const now = new Date()

  // Scrub platform domains (doctolib.fr, linkedin.com, etc.) that don't belong
  // to this company. Keeping them would merge unrelated businesses during dedup.
  const input: GlobalCompanyInput =
    args.input.domain && isPlatformDomain(args.input.domain, args.input.name)
      ? { ...args.input, domain: null }
      : args.input

  // Step 1: find existing or prepare a new record
  let existing: GlobalCompany | null = null

  if (args.globalCompanyId) {
    existing = await prisma.globalCompany.findUnique({ where: { id: args.globalCompanyId } })
  } else {
    existing = await matchExistingGlobalCompany(input)
  }

  // ── Case A: create new global company ──
  if (!existing) {
    if (!input.name && !input.domain) {
      throw new Error('upsertGlobalCompany: cannot create without at least a name or a domain')
    }

    const fieldSources: FieldSourcesMap = {}
    const createData: Prisma.GlobalCompanyCreateInput = {
      // Required fields with fallbacks
      name: input.name ?? deriveNameFromDomain(input.domain!) ?? 'Unknown',
      country: input.country ?? 'UNKNOWN',
      source,
    }

    // Copy optional fields from input
    for (const field of FIRMOGRAPHIC_FIELDS) {
      const value = (input as Record<string, unknown>)[field]
      if (value !== undefined && value !== null) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ;(createData as any)[field] = value
        fieldSources[field] = {
          source,
          confidence: newConfidence,
          updatedAt: now.toISOString(),
        }
      }
    }

    // Always track the name + country since they're required
    fieldSources.name = { source, confidence: newConfidence, updatedAt: now.toISOString() }
    if (input.country) {
      fieldSources.country = { source, confidence: newConfidence, updatedAt: now.toISOString() }
    }

    const created = await prisma.globalCompany.create({
      data: {
        ...createData,
        fieldSources: fieldSources as unknown as Prisma.InputJsonValue,
        dataQuality: computeDataQuality(createData as unknown as Record<string, unknown>),
        // lastEnrichedAt is NOT set here — it is only set by the /enrich
        // endpoint (on company page open) so that every new GC gets enriched
        // the first time a user opens its page.
      },
    })

    return {
      globalCompany: created,
      wasCreated: true,
      fieldsUpdated: Object.keys(fieldSources),
      fieldsSkipped: [],
    }
  }

  // ── Case B: merge into existing record ──
  const currentSources = (existing.fieldSources as unknown as FieldSourcesMap) || {}
  const updateData: Record<string, unknown> = {}
  const newFieldSources: FieldSourcesMap = { ...currentSources }
  const fieldsUpdated: string[] = []
  const fieldsSkipped: string[] = []

  for (const field of FIRMOGRAPHIC_FIELDS) {
    const newValue = (input as Record<string, unknown>)[field]
    if (newValue === undefined || newValue === null || newValue === '') continue

    const existingValue = (existing as unknown as Record<string, unknown>)[field]
    const existingSourceEntry = currentSources[field]

    if (shouldWriteField(newValue, existingValue, newConfidence, existingSourceEntry, now)) {
      updateData[field] = newValue
      newFieldSources[field] = {
        source,
        confidence: newConfidence,
        updatedAt: now.toISOString(),
      }
      fieldsUpdated.push(field)
    } else {
      fieldsSkipped.push(field)
    }
  }

  // Nothing to update — return as-is. lastEnrichedAt is managed exclusively
  // by the /enrich endpoint, not by upsert.
  if (fieldsUpdated.length === 0) {
    return { globalCompany: existing, wasCreated: false, fieldsUpdated: [], fieldsSkipped }
  }

  // Recompute dataQuality with the merged snapshot
  const mergedSnapshot = { ...existing, ...updateData }
  const dataQuality = computeDataQuality(mergedSnapshot as unknown as Record<string, unknown>)

  const updated = await prisma.globalCompany.update({
    where: { id: existing.id },
    data: {
      ...updateData,
      fieldSources: newFieldSources as unknown as Prisma.InputJsonValue,
      dataQuality,
      // lastEnrichedAt is managed exclusively by the /enrich endpoint.
    },
  })

  return { globalCompany: updated, wasCreated: false, fieldsUpdated, fieldsSkipped }
}

// ── Deduplication / matching ─────────────────────────────────────────────────

/**
 * Find an existing GlobalCompany that matches the input.
 * Cascade:
 *   1. Exact domain match
 *   2. Exact SIREN / Zefix UID / VAT match
 *   3. Normalized name + country exact match
 */
export async function matchExistingGlobalCompany(
  input: GlobalCompanyInput,
): Promise<GlobalCompany | null> {
  // 1. Domain (most reliable) — but skip known platform domains (doctolib.fr,
  // linkedin.com, etc.) unless the company IS the platform owner.
  if (input.domain && !isPlatformDomain(input.domain, input.name)) {
    const normalized = normalizeDomain(input.domain)
    if (normalized) {
      const byDomain = await prisma.globalCompany.findUnique({ where: { domain: normalized } })
      if (byDomain) return byDomain
    }
  }

  // 2. Official identifiers
  if (input.siren) {
    const bySiren = await prisma.globalCompany.findUnique({ where: { siren: input.siren } })
    if (bySiren) return bySiren
  }
  if (input.zefixUid) {
    const byZefix = await prisma.globalCompany.findUnique({ where: { zefixUid: input.zefixUid } })
    if (byZefix) return byZefix
  }

  // 3. Normalized name + country
  if (input.name && input.country) {
    const normalizedName = normalizeCompanyName(input.name)
    const candidates = await prisma.globalCompany.findMany({
      where: {
        country: input.country,
        name: { contains: normalizedName.split(' ')[0] ?? '', mode: 'insensitive' },
      },
      take: 10,
    })
    // Exact match on normalized name
    const exact = candidates.find((c) => normalizeCompanyName(c.name) === normalizedName)
    if (exact) return exact
  }

  return null
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/** Fields we track in fieldSources. Everything firmographic except `status`. */
const FIRMOGRAPHIC_FIELDS = [
  'name',
  'legalName',
  'domain',
  'country',
  'region',
  'city',
  'address',
  'postalCode',
  'legalForm',
  'industry',
  'industryCode',
  'description',
  'employeeRange',
  'employeeCount',
  'revenueRange',
  'siren',
  'siret',
  'zefixUid',
  'zefixEhraId',
  'vatNumber',
  'websiteUrl',
  'linkedinUrl',
  'linkedinCompanyId',
  'logoUrl',
  'phone',
  'foundedYear',
] as const

/**
 * Decide whether to overwrite an existing field.
 *
 * Rules:
 *   - If the existing value is null/undefined → always write (we're filling a gap)
 *   - If new confidence > existing confidence → write (better source)
 *   - If new confidence == existing AND existing entry is older than 90 days → write (refresh)
 *   - Otherwise → skip (existing is better or fresh enough)
 */
function shouldWriteField(
  newValue: unknown,
  existingValue: unknown,
  newConfidence: number,
  existingEntry: FieldSourceEntry | undefined,
  now: Date,
): boolean {
  // Empty existing → always fill
  if (existingValue === null || existingValue === undefined || existingValue === '') return true

  // No existing source tracked → treat as confidence 0
  if (!existingEntry) return true

  if (newConfidence > existingEntry.confidence) return true

  if (newConfidence === existingEntry.confidence) {
    const existingAge = now.getTime() - new Date(existingEntry.updatedAt).getTime()
    const ninetyDaysMs = 90 * 24 * 60 * 60 * 1000
    if (existingAge > ninetyDaysMs) return true
  }

  return false
}

/**
 * Normalize a company name for deduplication matching.
 * Removes legal suffixes, accents, extra whitespace, lowercases.
 */
export function normalizeCompanyName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // strip accents
    .replace(
      /\s+(SA|SAS|SARL|Sàrl|AG|GmbH|Ltd|Inc|LLC|PLC|SE|NV|BV|Corp|Group|Holding|International)\s*$/i,
      '',
    )
    .replace(/[^\w\s]/g, ' ') // strip punctuation
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

/**
 * Normalize a domain: remove protocol, www prefix, trailing slashes, lowercase.
 */
export function normalizeDomain(raw: string): string | null {
  if (!raw) return null
  try {
    // Handle full URLs
    const withoutProtocol = raw.replace(/^https?:\/\//i, '')
    const withoutWww = withoutProtocol.replace(/^www\./i, '')
    const onlyHost = withoutWww.split('/')[0].split('?')[0]
    const cleaned = onlyHost.trim().toLowerCase()
    // Basic sanity check: must contain a dot
    if (!cleaned.includes('.')) return null
    return cleaned
  } catch {
    return null
  }
}

/**
 * Derive a reasonable fallback name from a domain. "bobst.com" → "Bobst".
 */
function deriveNameFromDomain(domain: string): string | null {
  const normalized = normalizeDomain(domain)
  if (!normalized) return null
  const firstPart = normalized.split('.')[0]
  return firstPart.charAt(0).toUpperCase() + firstPart.slice(1)
}

/**
 * Compute a 0.0-1.0 quality score based on how many fields are filled.
 * Used as a rough ranking signal for the search API.
 */
function computeDataQuality(company: Record<string, unknown>): number {
  const weights: Record<string, number> = {
    name: 0.1,
    domain: 0.15,
    country: 0.05,
    industry: 0.1,
    employeeCount: 0.1,
    employeeRange: 0.05,
    websiteUrl: 0.05,
    linkedinUrl: 0.1,
    linkedinCompanyId: 0.1,
    address: 0.05,
    phone: 0.05,
    description: 0.05,
    siren: 0.05,
    zefixUid: 0.05,
    legalName: 0.05,
  }

  let score = 0
  for (const [field, weight] of Object.entries(weights)) {
    const value = company[field]
    if (value !== null && value !== undefined && value !== '') {
      score += weight
    }
  }
  return Math.min(1, Math.round(score * 100) / 100)
}
