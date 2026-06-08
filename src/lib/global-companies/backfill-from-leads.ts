// ============================================
// One-shot backfill: populate global_companies from existing leads
//
// For each lead in every workspace:
//   1. Build a GlobalCompanyInput from its firmographic fields
//   2. Call upsertGlobalCompany to find-or-create the global entry
//   3. Update the lead's global_company_id to the result
//
// Idempotent: running it again on already-backfilled leads will re-upsert
// (no-op if nothing changed) but won't create duplicates.
//
// Leads with NO usable firmographic data (no name, no domain) are skipped.
// ============================================

import { prisma } from '@/lib/prisma'
import { upsertGlobalCompany, type GlobalCompanyInput } from './upsert'

interface BackfillResult {
  leadsProcessed: number
  leadsSkipped: number
  leadsLinked: number
  globalsCreated: number
  globalsEnriched: number
  errors: number
  duration: string
}

interface LeadSlim {
  id: string
  company_name: string
  domain: string | null
  address: string | null
  industry: string | null
  employee_count: number | null
  country: string | null
  founded_year: string | null
  linkedin_company: string | null
  global_company_id: string | null
}

const BATCH_SIZE = 100

export async function backfillFromLeads(): Promise<BackfillResult> {
  const startTime = Date.now()
  const stats: BackfillResult = {
    leadsProcessed: 0,
    leadsSkipped: 0,
    leadsLinked: 0,
    globalsCreated: 0,
    globalsEnriched: 0,
    errors: 0,
    duration: '',
  }

  console.log('[Backfill] Starting leads → global_companies backfill...')

  // Count total for progress logging
  const total = await prisma.lead.count()
  console.log(`[Backfill] ${total} leads to process`)

  let cursor: string | undefined = undefined
  let batchNumber = 0

  while (true) {
    const batch: LeadSlim[] = await prisma.lead.findMany({
      where: {},
      take: BATCH_SIZE,
      ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
      orderBy: { id: 'asc' },
      select: {
        id: true,
        company_name: true,
        domain: true,
        address: true,
        industry: true,
        employee_count: true,
        country: true,
        founded_year: true,
        linkedin_company: true,
        global_company_id: true,
      },
    })

    if (batch.length === 0) break
    batchNumber++

    console.log(`[Backfill] Batch ${batchNumber}: ${batch.length} leads`)

    for (const lead of batch) {
      try {
        // Skip leads with no usable data
        if (!lead.company_name && !lead.domain) {
          stats.leadsSkipped++
          continue
        }

        const input: GlobalCompanyInput = {
          name: lead.company_name || undefined,
          domain: lead.domain || undefined,
          address: lead.address || undefined,
          industry: lead.industry || undefined,
          employeeCount: lead.employee_count || undefined,
          country: lead.country || undefined,
          foundedYear: parseFoundedYear(lead.founded_year),
          linkedinUrl: lead.linkedin_company || undefined,
        }

        // Ensure country has a value (required by GlobalCompany schema).
        // If we can't infer it, default to 'UNKNOWN' (safer than CH/FR assumption).
        if (!input.country) input.country = 'UNKNOWN'

        const result = await upsertGlobalCompany({
          input,
          source: 'CSV_IMPORT', // lowest confidence — won't overwrite better sources
        })

        // Link the lead to the global company if not already linked
        if (lead.global_company_id !== result.globalCompany.id) {
          await prisma.lead.update({
            where: { id: lead.id },
            data: { global_company_id: result.globalCompany.id },
          })
          stats.leadsLinked++
        }

        if (result.wasCreated) stats.globalsCreated++
        else if (result.fieldsUpdated.length > 0) stats.globalsEnriched++

        stats.leadsProcessed++
      } catch (error) {
        stats.errors++
        console.error(
          `[Backfill] Error on lead ${lead.id} (${lead.company_name}):`,
          error instanceof Error ? error.message : error,
        )
      }
    }

    cursor = batch[batch.length - 1]?.id
    if (batch.length < BATCH_SIZE) break
  }

  stats.duration = `${((Date.now() - startTime) / 1000).toFixed(1)}s`

  console.log(`[Backfill] ═══════════════════════════════════════`)
  console.log(`[Backfill] DONE in ${stats.duration}`)
  console.log(`[Backfill] Processed: ${stats.leadsProcessed} | Skipped: ${stats.leadsSkipped}`)
  console.log(
    `[Backfill] Globals created: ${stats.globalsCreated} | Enriched: ${stats.globalsEnriched}`,
  )
  console.log(`[Backfill] Leads linked: ${stats.leadsLinked} | Errors: ${stats.errors}`)
  console.log(`[Backfill] ═══════════════════════════════════════`)

  return stats
}

/**
 * Lead.founded_year is stored as String? in the current schema, but we need
 * an Int for GlobalCompany.foundedYear. Parse leniently.
 */
function parseFoundedYear(raw: string | null): number | null {
  if (!raw) return null
  const match = raw.match(/(\d{4})/)
  if (!match) return null
  const year = parseInt(match[1], 10)
  if (year < 1700 || year > new Date().getFullYear()) return null
  return year
}
