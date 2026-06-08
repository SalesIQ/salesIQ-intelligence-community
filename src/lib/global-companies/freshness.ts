// ============================================
// Per-source freshness check for GlobalCompany enrichment.
//
// Each enrichment source has its own cooldown period stored in the
// fieldSources JSON under the `_sourceRuns` key. This prevents one
// source (e.g. LinkedIn) from blocking another (e.g. website scraping)
// via a shared lastEnrichedAt timestamp.
//
// The legacy `lastEnrichedAt` column is kept for backwards compatibility
// but is no longer the primary freshness mechanism.
// ============================================

import { prisma } from '@/lib/prisma'
import type { GlobalCompanySource } from '@prisma/client'

// ── Per-source cooldown configuration ────────────────────────────────────────

/**
 * How many days to wait before re-running each enrichment source.
 * Sources not listed here default to 30 days.
 */
const SOURCE_COOLDOWN_DAYS: Partial<Record<GlobalCompanySource, number>> = {
  // Government data — very stable, no need to re-fetch often
  SIRENE: 180,
  ZEFIX: 180,
  SHAB: 180,
  BODACC: 180,
  TENDER_DISCOVERY: 90,

  // Premium APIs — protect quota
  LUSHA: 30,

  // Structured third-party — moderate refresh
  UNIPILE_LINKEDIN: 30,
  GOOGLE_PLACES: 30,

  // Scraping — websites change, but not daily
  WEBSITE_SCRAPING: 14,
  SERP_API: 14,

  // User input — never skip, user always wins
  USER_INPUT: 0,
  MANUAL: 0,

  // AI extraction — retry more often since results are volatile
  DISCOVERY_AI_HAIKU: 7,
  SIGNAL_DISCOVERY_HAIKU: 7,
  SIGNAL_DISCOVERY: 7,

  // Bulk import — one-shot, don't re-run
  CSV_IMPORT: 365,
}

const DEFAULT_COOLDOWN_DAYS = 30

// ── Source runs tracking in fieldSources ──────────────────────────────────────

interface SourceRunsMap {
  [source: string]: string // ISO timestamp of last run
}

/**
 * Read the _sourceRuns map from the fieldSources JSON.
 */
function getSourceRuns(fieldSources: unknown): SourceRunsMap {
  if (!fieldSources || typeof fieldSources !== 'object') return {}
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (fieldSources as any)._sourceRuns || {}
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Check if a specific enrichment source was run recently enough that we
 * should skip re-running it. Each source has its own cooldown.
 *
 * Returns true = fresh (skip), false = stale (should enrich).
 *
 * When `missingFields` is provided and non-empty, the cooldown is reduced
 * to 3 days — allowing faster retries for incomplete enrichments.
 */
export async function isSourceFresh(
  globalCompanyId: string | null | undefined,
  source: GlobalCompanySource,
  missingFields?: string[],
): Promise<boolean> {
  if (!globalCompanyId) return false

  // USER_INPUT is never "fresh" — always allow manual enrichment
  const cooldownDays = SOURCE_COOLDOWN_DAYS[source] ?? DEFAULT_COOLDOWN_DAYS
  if (cooldownDays === 0) return false

  const gc = await prisma.globalCompany.findUnique({
    where: { id: globalCompanyId },
    select: { fieldSources: true },
  })

  if (!gc) return false

  const sourceRuns = getSourceRuns(gc.fieldSources)
  const lastRunIso = sourceRuns[source]

  if (!lastRunIso) return false // Never run → not fresh

  const lastRunTime = new Date(lastRunIso).getTime()
  if (isNaN(lastRunTime)) return false

  // If there are missing fields, use a shorter cooldown (3 days)
  // to retry sooner instead of waiting the full source cooldown
  const effectiveDays =
    missingFields && missingFields.length > 0 ? Math.min(cooldownDays, 3) : cooldownDays

  const ageMs = Date.now() - lastRunTime
  const maxAgeMs = effectiveDays * 24 * 60 * 60 * 1000

  return ageMs < maxAgeMs
}

/**
 * Stamp that a source was just run on a global company.
 * Updates the `_sourceRuns` map inside fieldSources JSON.
 *
 * Also updates the legacy `lastEnrichedAt` for backwards compatibility.
 */
export async function stampSourceRun(
  globalCompanyId: string,
  source: GlobalCompanySource,
): Promise<void> {
  const gc = await prisma.globalCompany.findUnique({
    where: { id: globalCompanyId },
    select: { fieldSources: true },
  })

  if (!gc) return

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fieldSources = (gc.fieldSources as any) || {}
  const sourceRuns = fieldSources._sourceRuns || {}

  sourceRuns[source] = new Date().toISOString()
  fieldSources._sourceRuns = sourceRuns

  await prisma.globalCompany.update({
    where: { id: globalCompanyId },
    data: {
      fieldSources: fieldSources,
      lastEnrichedAt: new Date(), // backwards compat
    },
  })
}

// ── Legacy support ───────────────────────────────────────────────────────────

/**
 * @deprecated Use `isSourceFresh()` instead.
 * Kept for backwards compatibility with code that hasn't been migrated yet.
 */
export const DEFAULT_FRESHNESS_DAYS = 30

export async function isGlobalCompanyFresh(
  globalCompanyId: string | null | undefined,
  maxAgeDays: number = DEFAULT_FRESHNESS_DAYS,
): Promise<boolean> {
  if (!globalCompanyId) return false

  const gc = await prisma.globalCompany.findUnique({
    where: { id: globalCompanyId },
    select: { lastEnrichedAt: true },
  })

  if (!gc || !gc.lastEnrichedAt) return false

  const ageMs = Date.now() - gc.lastEnrichedAt.getTime()
  const maxAgeMs = maxAgeDays * 24 * 60 * 60 * 1000
  return ageMs < maxAgeMs
}
