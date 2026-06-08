// TODO: gate NEWS signal sources behind a feature flag.
// The "News" tab was removed from the /signals UI in v0.1.0 but this runner
// still processes RSS / news sources. Detected NEWS signals accumulate in DB
// silently and burn Claude + Serper credits. Re-enabling the UI is one toggle
// in SignalsClient.tsx; running the pipeline pointlessly until then is wasteful.
import { prisma } from '@/lib/prisma'
import { fetchRssFeed } from './sources/rss-fetcher'
import { extractCompanyName } from './entity-extractor'
import { matchCompany } from './company-matcher'
import { recalculateIntentScore } from './scoring'
import { getInterestedWorkspaces } from './routing-manager'
import { isNameAcceptable } from './quality-guards'
import { upsertGlobalCompany } from '@/lib/global-companies/upsert'
import type { RawArticle, ExtractedSignal, MatchedSignal } from './types'
import type { DetectedSignalType, Prisma } from '@prisma/client'
import crypto from 'crypto'

interface RunResult {
  feedsFetched: number
  articlesParsed: number
  entitiesExtracted: number
  companiesMatched: number
  signalsCreated: number
  signalsDeduplicated: number
  errors: number
  duration: string
}

/**
 * Compute a stable deduplication key.
 * Uses detectedCompanyName in both matched/unmatched cases so a company that
 * later gets matched against GlobalCompany doesn't produce a duplicate signal.
 * globalCompanyId is appended when known — different ids would legitimately
 * represent different companies that share a detected name.
 */
function computeDeduplicationKey(
  sourceUrl: string,
  signalType: string,
  detectedCompanyName: string,
  globalCompanyId: string | null,
): string {
  const normalized = detectedCompanyName.trim().toLowerCase()
  return crypto
    .createHash('sha256')
    .update(`${sourceUrl}|${signalType}|${normalized}|${globalCompanyId ?? ''}`)
    .digest('hex')
}

/**
 * ICP matching — compares a GlobalCompany against a rule's icpFilter.
 * icpFilter shape (all fields optional, all must match if present):
 *   { sectors: string[], geo: string[], sizeMin: number, sizeMax: number }
 * Unknown/unparseable filter → returns true (permissive, prefer false negatives
 * on filter errors over silent drops).
 */
function matchesIcpFilter(
  company: {
    country: string | null
    region: string | null
    industry: string | null
    employeeCount: number | null
    employeeRange: string | null
  },
  icpFilter: Prisma.JsonValue | null,
): boolean {
  if (!icpFilter || typeof icpFilter !== 'object' || Array.isArray(icpFilter)) {
    return true // no filter = match everything
  }
  const filter = icpFilter as Record<string, unknown>

  // Geo: match if any filter geo appears in company.country OR company.region
  const geo = Array.isArray(filter.geo) ? (filter.geo as string[]) : null
  if (geo && geo.length > 0) {
    const companyGeos = [company.country, company.region].filter((x): x is string => !!x)
    const hit = geo.some((g) => companyGeos.includes(g))
    if (!hit) return false
  }

  // Sectors: match if company.industry is in the list
  const sectors = Array.isArray(filter.sectors) ? (filter.sectors as string[]) : null
  if (sectors && sectors.length > 0) {
    if (!company.industry || !sectors.includes(company.industry)) return false
  }

  // Size min/max — use employeeCount if available, else parse employeeRange
  const sizeMin = typeof filter.sizeMin === 'number' ? filter.sizeMin : null
  const sizeMax = typeof filter.sizeMax === 'number' ? filter.sizeMax : null
  if (sizeMin !== null || sizeMax !== null) {
    const companySize = company.employeeCount ?? parseEmployeeRangeMid(company.employeeRange)
    if (companySize === null) return false // no size info → can't match a size filter
    if (sizeMin !== null && companySize < sizeMin) return false
    if (sizeMax !== null && companySize > sizeMax) return false
  }

  return true
}

/** Parse "50-200" → 125 (midpoint). Null on unknown format. */
function parseEmployeeRangeMid(range: string | null): number | null {
  if (!range) return null
  const match = range.match(/^(\d+)[-–](\d+)$/)
  if (match) return Math.round((parseInt(match[1], 10) + parseInt(match[2], 10)) / 2)
  const plus = range.match(/^(\d+)\+$/)
  if (plus) return parseInt(plus[1], 10)
  return null
}

/**
 * Main signal detection orchestrator.
 * Runs in 4 phases: Collect → Extract → Match → Distribute.
 */
export async function runSignalDetection(): Promise<RunResult> {
  const startTime = Date.now()
  const now = new Date()
  const stats: RunResult = {
    feedsFetched: 0,
    articlesParsed: 0,
    entitiesExtracted: 0,
    companiesMatched: 0,
    signalsCreated: 0,
    signalsDeduplicated: 0,
    errors: 0,
    duration: '',
  }

  console.log('[Signal Runner] Starting signal detection cycle...')

  // ══════════════════════════════════════════════════════════════════
  // PHASE A — COLLECT ARTICLES
  // ══════════════════════════════════════════════════════════════════

  const articlesWithType: {
    article: RawArticle
    signalType: DetectedSignalType
    feedGeo?: string[]
  }[] = []

  // A1. Fixed feed sources — always fetched, they don't have per-rule frequency
  const feedSources = await prisma.signalFeedSource.findMany({
    where: { isActive: true },
  })

  console.log(`[Signal Runner] Phase A: ${feedSources.length} fixed feeds to fetch`)

  for (const source of feedSources) {
    try {
      const articles = await fetchRssFeed(source.rssUrl)
      stats.feedsFetched++

      const newArticles = source.lastArticleDate
        ? articles.filter((a) => a.pubDate > source.lastArticleDate!)
        : articles

      for (const article of newArticles) {
        articlesWithType.push({
          article,
          signalType: source.signalType,
          feedGeo: source.geo.length > 0 ? source.geo : undefined,
        })
      }

      const latestDate =
        newArticles.length > 0
          ? newArticles.reduce(
              (latest, a) => (a.pubDate > latest ? a.pubDate : latest),
              newArticles[0].pubDate,
            )
          : null

      await prisma.signalFeedSource.update({
        where: { id: source.id },
        data: {
          lastFetchedAt: now,
          ...(latestDate ? { lastArticleDate: latestDate } : {}),
        },
      })

      await new Promise((r) => setTimeout(r, 1000))
    } catch (error) {
      console.error(
        `[Signal Runner] Feed error (${source.name}):`,
        error instanceof Error ? error.message : error,
      )
      stats.errors++
    }
  }

  // A2. Custom RSS rules — ONLY rules whose nextRunAt is due
  const customRules = await prisma.signalRule.findMany({
    where: {
      isActive: true,
      signalType: 'CUSTOM',
      sourceType: 'GOOGLE_NEWS_RSS',
      generatedRssUrl: { not: null },
      nextRunAt: { lte: now },
    },
    select: { id: true, generatedRssUrl: true, signalType: true, lastRunAt: true },
  })

  const dueRuleIds: string[] = []
  const fetchedCustomUrls = new Set<string>()
  for (const rule of customRules) {
    dueRuleIds.push(rule.id)
    if (!rule.generatedRssUrl || fetchedCustomUrls.has(rule.generatedRssUrl)) continue
    fetchedCustomUrls.add(rule.generatedRssUrl)

    try {
      const articles = await fetchRssFeed(rule.generatedRssUrl)
      stats.feedsFetched++

      const newArticles = rule.lastRunAt
        ? articles.filter((a) => a.pubDate > rule.lastRunAt!)
        : articles

      for (const article of newArticles) {
        articlesWithType.push({ article, signalType: rule.signalType })
      }

      await new Promise((r) => setTimeout(r, 1000))
    } catch (error) {
      console.error(
        `[Signal Runner] Custom feed error:`,
        error instanceof Error ? error.message : error,
      )
      stats.errors++
    }
  }

  stats.articlesParsed = articlesWithType.length
  console.log(
    `[Signal Runner] Phase A done: ${stats.feedsFetched} feeds, ${stats.articlesParsed} articles`,
  )

  if (articlesWithType.length === 0) {
    await bumpDueRules(dueRuleIds, now)
    stats.duration = `${((Date.now() - startTime) / 1000).toFixed(1)}s`
    console.log(`[Signal Runner] No articles to process. Done in ${stats.duration}`)
    return stats
  }

  // ══════════════════════════════════════════════════════════════════
  // PHASE B — EXTRACT ENTITIES
  // ══════════════════════════════════════════════════════════════════

  console.log(
    `[Signal Runner] Phase B: Extracting entities from ${articlesWithType.length} articles...`,
  )

  const extractedSignals: ExtractedSignal[] = []

  for (const { article, signalType, feedGeo } of articlesWithType) {
    try {
      const { name, confidence } = await extractCompanyName(article.title, article.snippet)
      if (name) {
        extractedSignals.push({
          article,
          detectedCompanyName: name,
          signalType,
          confidence,
          feedGeo,
        })
        stats.entitiesExtracted++
      }
    } catch (error) {
      console.error(
        `[Signal Runner] Extract error:`,
        error instanceof Error ? error.message : error,
      )
      stats.errors++
    }
  }

  console.log(`[Signal Runner] Phase B done: ${stats.entitiesExtracted} entities extracted`)

  // ══════════════════════════════════════════════════════════════════
  // PHASE C — MATCH AGAINST GLOBAL COMPANY BASE
  // ══════════════════════════════════════════════════════════════════
  //
  // Cascade:
  //   1. matchCompany() — fuzzy match on name (exact → contains → pg_trgm)
  //   2. Auto-create via upsertGlobalCompany if the extracted name passes
  //      the quality guards (confidence ≥ 0.6, not a generic term, has a
  //      capital letter, etc.). Uses SIGNAL_DISCOVERY_HAIKU source
  //      (confidence 3 — the lowest, will be overwritten by any real
  //      enrichment source that comes later).
  //   3. Fallback to the unmatched path → PENDING_RESOLUTION signal if
  //      even auto-creation fails.
  //
  // Auto-creation is intentionally LAZY here (no enrichment call). The
  // enrichment will happen the first time a user opens the company's
  // /companies/[id] page — keeping the cron run cheap and protecting
  // LinkedIn anti-ban quota from bulk signal runs.

  console.log(`[Signal Runner] Phase C: Matching ${extractedSignals.length} entities...`)

  const matchedSignals: MatchedSignal[] = []
  const unmatchedSignals: ExtractedSignal[] = []
  let autoCreated = 0
  let autoCreateSkipped = 0

  for (const signal of extractedSignals) {
    try {
      const match = await matchCompany(signal.detectedCompanyName!)
      if (match) {
        matchedSignals.push({
          ...signal,
          globalCompanyId: match.id,
          globalCompanyName: match.name,
        })
        stats.companiesMatched++
        continue
      }

      // No existing match — try auto-creation if quality guards allow.
      if (isNameAcceptable(signal.detectedCompanyName, signal.confidence)) {
        try {
          const created = await upsertGlobalCompany({
            input: {
              name: signal.detectedCompanyName!,
              country: signal.feedGeo?.[0],
            },
            source: 'SIGNAL_DISCOVERY_HAIKU',
          })
          matchedSignals.push({
            ...signal,
            globalCompanyId: created.globalCompany.id,
            globalCompanyName: created.globalCompany.name,
          })
          stats.companiesMatched++
          autoCreated++
          continue
        } catch (error) {
          console.error(
            `[Signal Runner] Auto-create failed for "${signal.detectedCompanyName}":`,
            error instanceof Error ? error.message : error,
          )
          // Fall through to unmatched path below.
        }
      } else {
        autoCreateSkipped++
      }

      unmatchedSignals.push(signal)
    } catch (error) {
      console.error(`[Signal Runner] Match error:`, error instanceof Error ? error.message : error)
      stats.errors++
    }
  }

  console.log(
    `[Signal Runner] Phase C done: ${stats.companiesMatched} matched ` +
      `(${autoCreated} auto-created), ${unmatchedSignals.length} unmatched ` +
      `(${autoCreateSkipped} rejected by quality guards)`,
  )

  // ══════════════════════════════════════════════════════════════════
  // PHASE D — DISTRIBUTE TO WORKSPACES
  // ══════════════════════════════════════════════════════════════════

  console.log(`[Signal Runner] Phase D: Distributing signals...`)

  // Preload ALL active rules once (kills the N+1 from the previous version).
  // Key: "workspaceId:signalType" → rule
  const allActiveRules = await prisma.signalRule.findMany({
    where: { isActive: true },
    select: {
      id: true,
      workspaceId: true,
      signalType: true,
      scoreWeight: true,
      mode: true,
      icpFilter: true,
    },
  })
  const ruleByWsType = new Map<string, (typeof allActiveRules)[number]>()
  for (const r of allActiveRules) {
    ruleByWsType.set(`${r.workspaceId}:${r.signalType}`, r)
  }

  // Preload GlobalCompany fields for all matched signals (for ICP filter).
  const matchedCompanyIds = [...new Set(matchedSignals.map((s) => s.globalCompanyId))]
  const matchedCompanies = matchedCompanyIds.length
    ? await prisma.globalCompany.findMany({
        where: { id: { in: matchedCompanyIds } },
        select: {
          id: true,
          country: true,
          region: true,
          industry: true,
          employeeCount: true,
          employeeRange: true,
        },
      })
    : []
  const companyById = new Map(matchedCompanies.map((c) => [c.id, c]))

  // Track which (workspaceId, globalCompanyId) pairs need score recalculation.
  // Debounced: one call per pair at the end, regardless of how many signals landed.
  const scoreRecalcPairs = new Set<string>()

  // D1. Matched signals
  for (const signal of matchedSignals) {
    try {
      const deduplicationKey = computeDeduplicationKey(
        signal.article.sourceUrl,
        signal.signalType,
        signal.detectedCompanyName!,
        signal.globalCompanyId,
      )

      // SURVEILLANCE — via routing table (instant lookup)
      const surveillanceWorkspaces = await getInterestedWorkspaces(
        signal.globalCompanyId,
        signal.signalType as DetectedSignalType,
      )

      // DISCOVERY — filter by ICP
      const discoveryRulesForType = allActiveRules.filter(
        (r) => r.mode === 'DISCOVERY' && r.signalType === signal.signalType,
      )
      const company = companyById.get(signal.globalCompanyId)
      const discoveryWorkspaces: string[] = company
        ? discoveryRulesForType
            .filter((r) => matchesIcpFilter(company, r.icpFilter))
            .map((r) => r.workspaceId)
        : []

      const allWorkspaceIds = new Set<string>([...surveillanceWorkspaces, ...discoveryWorkspaces])

      for (const workspaceId of allWorkspaceIds) {
        try {
          const rule = ruleByWsType.get(`${workspaceId}:${signal.signalType}`)
          if (!rule) continue

          await prisma.detectedSignal.create({
            data: {
              workspaceId,
              ruleId: rule.id,
              globalCompanyId: signal.globalCompanyId,
              signalType: signal.signalType as DetectedSignalType,
              title: `${signal.globalCompanyName} — ${signal.article.title}`.slice(0, 255),
              summary: signal.article.snippet || null,
              rawData: {
                title: signal.article.title,
                snippet: signal.article.snippet,
                link: signal.article.sourceUrl,
                pubDate: signal.article.pubDate.toISOString(),
                source: signal.article.sourceName,
              },
              sourceUrl: signal.article.sourceUrl || null,
              detectedCompanyName: signal.detectedCompanyName,
              scoreWeight: rule.scoreWeight,
              status: 'RESOLVED',
              deduplicationKey,
            },
          })

          stats.signalsCreated++
          scoreRecalcPairs.add(`${workspaceId}:${signal.globalCompanyId}`)
        } catch (error) {
          if (error instanceof Error && error.message.includes('Unique constraint')) {
            stats.signalsDeduplicated++
          } else {
            console.error(
              `[Signal Runner] Signal create error:`,
              error instanceof Error ? error.message : error,
            )
            stats.errors++
          }
        }
      }
    } catch (error) {
      console.error(
        `[Signal Runner] Distribution error:`,
        error instanceof Error ? error.message : error,
      )
      stats.errors++
    }
  }

  // D2. Unmatched signals — DISCOVERY workspaces only, no ICP filter (company unknown)
  for (const signal of unmatchedSignals) {
    try {
      const deduplicationKey = computeDeduplicationKey(
        signal.article.sourceUrl,
        signal.signalType,
        signal.detectedCompanyName!,
        null,
      )

      const discoveryRulesForType = allActiveRules.filter(
        (r) => r.mode === 'DISCOVERY' && r.signalType === signal.signalType,
      )

      for (const rule of discoveryRulesForType) {
        try {
          await prisma.detectedSignal.create({
            data: {
              workspaceId: rule.workspaceId,
              ruleId: rule.id,
              globalCompanyId: null,
              signalType: signal.signalType as DetectedSignalType,
              title: `${signal.detectedCompanyName} — ${signal.article.title}`.slice(0, 255),
              summary: signal.article.snippet || null,
              rawData: {
                title: signal.article.title,
                snippet: signal.article.snippet,
                link: signal.article.sourceUrl,
                pubDate: signal.article.pubDate.toISOString(),
                source: signal.article.sourceName,
              },
              sourceUrl: signal.article.sourceUrl || null,
              detectedCompanyName: signal.detectedCompanyName,
              scoreWeight: rule.scoreWeight,
              status: 'PENDING_RESOLUTION',
              deduplicationKey,
            },
          })

          stats.signalsCreated++
        } catch (error) {
          if (error instanceof Error && error.message.includes('Unique constraint')) {
            stats.signalsDeduplicated++
          } else {
            stats.errors++
          }
        }
      }
    } catch {
      stats.errors++
    }
  }

  // Debounced intent score recalculation — once per unique (ws, company) pair.
  for (const pair of scoreRecalcPairs) {
    const [workspaceId, globalCompanyId] = pair.split(':')
    try {
      await recalculateIntentScore(workspaceId, globalCompanyId)
    } catch (error) {
      console.error(
        `[Signal Runner] Score recalc error:`,
        error instanceof Error ? error.message : error,
      )
      stats.errors++
    }
  }

  // ══════════════════════════════════════════════════════════════════
  // PHASE F — PUBLIC TENDERS DISTRIBUTION
  // ══════════════════════════════════════════════════════════════════
  //
  // Reads newly-published tenders from the shared PublicTender table
  // (populated by the separate /api/tenders/run cron) and creates
  // DetectedSignal entries for each workspace whose PUBLIC_TENDER rule matches.
  // ══════════════════════════════════════════════════════════════════

  try {
    const tenderStats = await distributeTenderSignals(allActiveRules)
    stats.signalsCreated += tenderStats.created
    stats.signalsDeduplicated += tenderStats.deduplicated
    stats.errors += tenderStats.errors
  } catch (error) {
    console.error(
      `[Signal Runner] Tender distribution error:`,
      error instanceof Error ? error.message : error,
    )
    stats.errors++
  }

  // ══════════════════════════════════════════════════════════════════
  // PHASE E — BUMP DUE RULES ONLY
  // ══════════════════════════════════════════════════════════════════

  await bumpDueRules(dueRuleIds, now)

  stats.duration = `${((Date.now() - startTime) / 1000).toFixed(1)}s`

  console.log(`[Signal Runner] ═══════════════════════════════════════`)
  console.log(`[Signal Runner] DONE in ${stats.duration}`)
  console.log(
    `[Signal Runner] Feeds: ${stats.feedsFetched} | Articles: ${stats.articlesParsed} | Entities: ${stats.entitiesExtracted}`,
  )
  console.log(
    `[Signal Runner] Matched: ${stats.companiesMatched} | Signals created: ${stats.signalsCreated} | Deduped: ${stats.signalsDeduplicated}`,
  )
  console.log(`[Signal Runner] Errors: ${stats.errors}`)
  console.log(`[Signal Runner] ═══════════════════════════════════════`)

  return stats
}

/**
 * Bump lastRunAt + nextRunAt for rules that actually ran this cycle.
 * Only touches rules whose nextRunAt was due AND which appeared in the fetch set.
 * Non-CUSTOM rules (fed by fixed sources) are also bumped if they were due.
 */
async function bumpDueRules(customRuleIds: string[], now: Date): Promise<void> {
  // Also bump any non-CUSTOM due rules (they share the fixed-feed pipeline but
  // still have their own frequency schedule).
  const dueNonCustom = await prisma.signalRule.findMany({
    where: {
      isActive: true,
      signalType: { not: 'CUSTOM' },
      nextRunAt: { lte: now },
    },
    select: { id: true, frequency: true },
  })

  const dueCustom = customRuleIds.length
    ? await prisma.signalRule.findMany({
        where: { id: { in: customRuleIds } },
        select: { id: true, frequency: true },
      })
    : []

  for (const rule of [...dueNonCustom, ...dueCustom]) {
    const nextRunAt = new Date(now)
    switch (rule.frequency) {
      case 'EVERY_6H':
        nextRunAt.setHours(nextRunAt.getHours() + 6)
        break
      case 'DAILY':
        nextRunAt.setDate(nextRunAt.getDate() + 1)
        break
      case 'WEEKLY':
        nextRunAt.setDate(nextRunAt.getDate() + 7)
        break
    }
    await prisma.signalRule.update({
      where: { id: rule.id },
      data: { lastRunAt: now, nextRunAt },
    })
  }
}

// ══════════════════════════════════════════════════════════════════
// TENDER DISTRIBUTION (called from main runner phase F)
// ══════════════════════════════════════════════════════════════════

interface TenderDistributionStats {
  created: number
  deduplicated: number
  errors: number
}

/**
 * For each active PUBLIC_TENDER rule (always DISCOVERY mode), find new tenders
 * in the PublicTender table that match the rule's filter and create a
 * DetectedSignal entry. Dedup key uses source:externalId:workspaceId.
 *
 * Rule parameters shape (stored in rule.parameters):
 *   {
 *     countries: string[]      // ISO-2 codes, e.g. ["CH","FR"]
 *     cantons?: string[]       // canton/region filter
 *     cpvPrefixes?: string[]   // e.g. ["72","73"] to match CPV codes starting with these
 *     keywords?: string[]      // substring match on title+description
 *     budgetMin?: number
 *   }
 */
async function distributeTenderSignals(
  allActiveRules: Array<{
    id: string
    workspaceId: string
    signalType: DetectedSignalType
    scoreWeight: number
    mode: string
    icpFilter: unknown
  }>,
): Promise<TenderDistributionStats> {
  const stats: TenderDistributionStats = { created: 0, deduplicated: 0, errors: 0 }

  const tenderRules = allActiveRules.filter((r) => r.signalType === 'PUBLIC_TENDER')
  if (tenderRules.length === 0) return stats

  // Per-rule cursor: last-seen tender publishedAt is tracked via
  // SignalRule.lastRunAt (already updated by bumpDueRules). For the
  // distribution step, we look at tenders published in the last 24h.
  const lookbackStart = new Date(Date.now() - 24 * 60 * 60 * 1000)

  // Load all OPEN tenders from the lookback window once.
  const tenders = await prisma.publicTender.findMany({
    where: {
      status: 'OPEN',
      publishedAt: { gte: lookbackStart },
    },
    select: {
      id: true,
      source: true,
      externalId: true,
      title: true,
      description: true,
      sourceUrl: true,
      buyerName: true,
      buyerCountry: true,
      buyerRegion: true,
      cpvCodes: true,
      budgetMin: true,
      publishedAt: true,
    },
  })

  if (tenders.length === 0) return stats

  console.log(`[Tender Signals] ${tenders.length} recent tenders × ${tenderRules.length} rules`)

  for (const tender of tenders) {
    for (const rule of tenderRules) {
      try {
        const params = parseRuleParameters(rule as unknown as { parameters?: unknown })

        if (!tenderMatchesRule(tender, params)) continue

        const deduplicationKey = crypto
          .createHash('sha256')
          .update(`tender:${tender.source}:${tender.externalId}:${rule.workspaceId}`)
          .digest('hex')

        await prisma.detectedSignal.create({
          data: {
            workspaceId: rule.workspaceId,
            ruleId: rule.id,
            globalCompanyId: null,
            signalType: 'PUBLIC_TENDER',
            title: `${tender.buyerName} — ${tender.title}`.slice(0, 255),
            summary: tender.description || null,
            rawData: {
              tenderId: tender.id,
              source: tender.source,
              externalId: tender.externalId,
              cpvCodes: tender.cpvCodes,
              budgetMin: tender.budgetMin,
              buyerCountry: tender.buyerCountry,
              buyerRegion: tender.buyerRegion,
            },
            sourceUrl: tender.sourceUrl,
            detectedCompanyName: tender.buyerName,
            scoreWeight: rule.scoreWeight,
            status: 'RESOLVED',
            deduplicationKey,
          },
        })
        stats.created++
      } catch (err) {
        if (err instanceof Error && err.message.includes('Unique constraint')) {
          stats.deduplicated++
        } else {
          stats.errors++
          console.error(`[Tender Signals] Create error:`, err instanceof Error ? err.message : err)
        }
      }
    }
  }

  console.log(
    `[Tender Signals] Created ${stats.created} | Deduped ${stats.deduplicated} | Errors ${stats.errors}`,
  )
  return stats
}

export interface TenderRuleParameters {
  countries?: string[]
  cantons?: string[]
  cpvPrefixes?: string[]
  keywords?: string[]
  budgetMin?: number
}

export function parseRuleParameters(rule: { parameters?: unknown }): TenderRuleParameters {
  const p = rule.parameters
  if (!p || typeof p !== 'object' || Array.isArray(p)) return {}
  return p as TenderRuleParameters
}

export function tenderMatchesRule(
  tender: {
    title: string
    description: string | null
    buyerCountry: string
    buyerRegion: string | null
    cpvCodes: string[]
    budgetMin: number | null
  },
  params: TenderRuleParameters,
): boolean {
  // Countries filter
  if (params.countries && params.countries.length > 0) {
    if (!params.countries.includes(tender.buyerCountry)) return false
  }

  // Cantons/regions filter (only applies if tender has a region)
  if (params.cantons && params.cantons.length > 0) {
    if (!tender.buyerRegion || !params.cantons.includes(tender.buyerRegion)) return false
  }

  // CPV prefix filter: rule CPV "72" matches tender CPV "72221000"
  if (params.cpvPrefixes && params.cpvPrefixes.length > 0) {
    const hasMatch = tender.cpvCodes.some((code) =>
      params.cpvPrefixes!.some((prefix) => code.startsWith(prefix)),
    )
    if (!hasMatch) return false
  }

  // Keywords: substring match on title+description (case-insensitive)
  if (params.keywords && params.keywords.length > 0) {
    const haystack = `${tender.title} ${tender.description ?? ''}`.toLowerCase()
    const hasKeyword = params.keywords.some((kw) => haystack.includes(kw.toLowerCase()))
    if (!hasKeyword) return false
  }

  // Budget minimum
  if (params.budgetMin !== undefined && params.budgetMin !== null) {
    if (tender.budgetMin === null || tender.budgetMin < params.budgetMin) return false
  }

  return true
}
