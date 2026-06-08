// ============================================
// Public Tenders runner — centralized fetch orchestrator
// Fetches BOAMP (France) + simap (Switzerland) once per cron cycle,
// upserts into the shared PublicTender table.
//
// Architecture: ONE run collects everything, user filters are applied
// at read time on the local DB. Cost = O(1) in number of users.
// ============================================

import { prisma } from '@/lib/prisma'
import type { NormalizedTender } from './types'
import { fetchBoampTenders } from './boamp-fetcher'
import { fetchSimapTenders } from './simap-fetcher'
import { upsertGlobalCompany } from '@/lib/global-companies/upsert'

interface TenderRunResult {
  boampFetched: number
  simapFetched: number
  inserted: number
  updated: number
  companiesCreated: number
  errors: number
  duration: string
}

/**
 * Main orchestrator. Fetches all sources in parallel, then upserts.
 * Safe to run repeatedly: upserts on (source, externalId).
 */
export async function runTenderCollection(): Promise<TenderRunResult> {
  const startTime = Date.now()
  const stats: TenderRunResult = {
    boampFetched: 0,
    simapFetched: 0,
    inserted: 0,
    updated: 0,
    companiesCreated: 0,
    errors: 0,
    duration: '',
  }

  console.log('[Tender Runner] Starting tender collection cycle...')

  // Determine "since" date from the most recent successful fetch.
  // If no prior run, bootstrap with 2 days of history.
  const since = await computeSinceDate()
  console.log(`[Tender Runner] Fetching tenders since ${since.toISOString()}`)

  // Fetch both sources in parallel — they're independent.
  const [boampResult, simapResult] = await Promise.all([
    fetchBoampTenders(since).catch((err) => {
      console.error('[Tender Runner] BOAMP fatal:', err)
      return { source: 'BOAMP' as const, fetched: 0, errors: 1, tenders: [] }
    }),
    fetchSimapTenders(since).catch((err) => {
      console.error('[Tender Runner] simap fatal:', err)
      return { source: 'SIMAP' as const, fetched: 0, errors: 1, tenders: [] }
    }),
  ])

  stats.boampFetched = boampResult.fetched
  stats.simapFetched = simapResult.fetched
  stats.errors = boampResult.errors + simapResult.errors

  const allTenders = [...boampResult.tenders, ...simapResult.tenders]
  console.log(`[Tender Runner] Upserting ${allTenders.length} tenders...`)

  // Upsert one by one. Could be batched but simpler = easier to debug.
  for (const tender of allTenders) {
    try {
      const existing = await prisma.publicTender.findUnique({
        where: { source_externalId: { source: tender.source, externalId: tender.externalId } },
        select: { id: true },
      })

      await prisma.publicTender.upsert({
        where: { source_externalId: { source: tender.source, externalId: tender.externalId } },
        create: tenderToPrismaCreate(tender),
        update: tenderToPrismaUpdate(tender),
      })

      if (existing) stats.updated++
      else stats.inserted++
    } catch (err) {
      stats.errors++
      console.error(
        `[Tender Runner] Upsert error for ${tender.source}/${tender.externalId}:`,
        err instanceof Error ? err.message : err,
      )
    }
  }

  // ── Create GlobalCompany for each unique buyer ─────────────────────────
  // Dedup buyers by name+country to avoid redundant upserts within the same run.
  const seenBuyers = new Set<string>()

  for (const tender of allTenders) {
    const buyerKey = `${tender.buyerName.toLowerCase()}|${tender.buyerCountry}`
    if (seenBuyers.has(buyerKey)) continue
    seenBuyers.add(buyerKey)

    try {
      // Normalize country code (BOAMP uses FRA, we use FR)
      const country =
        tender.buyerCountry.length === 3 ? tender.buyerCountry.slice(0, 2) : tender.buyerCountry

      const result = await upsertGlobalCompany({
        input: {
          name: tender.buyerName,
          country,
          region: tender.buyerRegion || undefined,
          phone: tender.contactPhone || undefined,
        },
        source: 'TENDER_DISCOVERY',
      })

      if (result.wasCreated) stats.companiesCreated++
    } catch (err) {
      console.error(
        `[Tender Runner] GC upsert error for "${tender.buyerName}":`,
        err instanceof Error ? err.message : err,
      )
    }
  }

  console.log(`[Tender Runner] Created ${stats.companiesCreated} new companies from buyers`)

  stats.duration = `${((Date.now() - startTime) / 1000).toFixed(1)}s`

  console.log(`[Tender Runner] ═══════════════════════════════════════`)
  console.log(`[Tender Runner] DONE in ${stats.duration}`)
  console.log(`[Tender Runner] BOAMP: ${stats.boampFetched} | simap: ${stats.simapFetched}`)
  console.log(
    `[Tender Runner] Inserted: ${stats.inserted} | Updated: ${stats.updated} | Companies: ${stats.companiesCreated} | Errors: ${stats.errors}`,
  )
  console.log(`[Tender Runner] ═══════════════════════════════════════`)

  return stats
}

// ── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Find the most recent `publishedAt` in the PublicTender table to use as
 * the delta cursor. Bootstrap with last 2 days if the table is empty.
 */
async function computeSinceDate(): Promise<Date> {
  const latest = await prisma.publicTender.findFirst({
    orderBy: { publishedAt: 'desc' },
    select: { publishedAt: true },
  })
  if (latest) return latest.publishedAt

  const twoDaysAgo = new Date()
  twoDaysAgo.setDate(twoDaysAgo.getDate() - 2)
  twoDaysAgo.setUTCHours(0, 0, 0, 0)
  return twoDaysAgo
}

function tenderToPrismaCreate(t: NormalizedTender) {
  return {
    externalId: t.externalId,
    source: t.source,
    title: t.title,
    description: t.description,
    sourceUrl: t.sourceUrl,
    buyerName: t.buyerName,
    buyerCountry: t.buyerCountry,
    buyerRegion: t.buyerRegion,
    buyerType: t.buyerType,
    cpvCodes: t.cpvCodes,
    categoryLabel: t.categoryLabel,
    budgetMin: t.budgetMin,
    budgetMax: t.budgetMax,
    currency: t.currency,
    publishedAt: t.publishedAt,
    deadline: t.deadline,
    contactName: t.contactName,
    contactEmail: t.contactEmail,
    contactPhone: t.contactPhone,
    awardDate: t.awardDate,
    awardVendors: t.awardVendors ? (t.awardVendors as object[]) : undefined,
    numberOfBids: t.numberOfBids,
    language: t.language,
    status: t.status,
    rawData: t.rawData as object,
  }
}

function tenderToPrismaUpdate(t: NormalizedTender) {
  // On update, refresh fields that can evolve (status, deadline, award info).
  return {
    status: t.status,
    deadline: t.deadline,
    // Description and contact can be filled on re-fetch if they were missing
    ...(t.description ? { description: t.description } : {}),
    ...(t.contactName ? { contactName: t.contactName } : {}),
    ...(t.contactEmail ? { contactEmail: t.contactEmail } : {}),
    ...(t.contactPhone ? { contactPhone: t.contactPhone } : {}),
    ...(t.awardDate ? { awardDate: t.awardDate } : {}),
    ...(t.awardVendors ? { awardVendors: t.awardVendors as object[] } : {}),
    ...(t.numberOfBids ? { numberOfBids: t.numberOfBids } : {}),
    ...(t.cpvCodes.length > 0 ? { cpvCodes: t.cpvCodes } : {}),
  }
}
