// ============================================
// Helpers to keep leads and global_companies in sync.
//
// Every place in the codebase that creates or enriches a lead should go
// through one of these two functions instead of writing lead firmographic
// fields directly. This guarantees that the global_companies table is always
// up-to-date, and that the lead is linked via global_company_id.
//
// Usage at creation time:
//   const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
//     firmographicData, 'USER_INPUT'
//   )
//   await prisma.lead.create({
//     data: {
//       ...seededFields,            // from GlobalCompany if it already existed
//       ...firmographicData,        // user-provided values override seeds
//       global_company_id,
//       workspace_id, source, ...
//     },
//   })
//
// Usage at enrichment time:
//   await syncLeadEnrichment({
//     leadId: lead.id,
//     newFields: { phone, address, linkedinUrl },
//     source: 'WEBSITE_SCRAPING',
//   })
// ============================================

import { prisma } from '@/lib/prisma'
import { upsertGlobalCompany, type GlobalCompanyInput } from './upsert'
import type { GlobalCompanySource } from '@prisma/client'
import { normalizeIndustry, normalizeCountry } from '@/lib/normalization'

// ── Type helpers ─────────────────────────────────────────────────────────────

/**
 * Lead firmographic data in the format used by routes today.
 * These are the fields stored on the Lead model that mirror GlobalCompany.
 */
export interface LeadFirmographicInput {
  company_name?: string | null
  domain?: string | null
  industry?: string | null
  country?: string | null
  employee_count?: number | null
  address?: string | null
  phone?: string | null
  linkedin_company?: string | null
  linkedin_company_id?: string | null
  founded_year?: string | null
  description?: string | null
}

// ── Creation flow ────────────────────────────────────────────────────────────

export interface PrepareLeadResult {
  /** The id of the upserted global company, or null on failure. */
  global_company_id: string | null
  /**
   * Firmographic fields read from the (pre-existing) global company that the
   * caller can safely spread into `prisma.lead.create()` to pre-fill the lead.
   * Only contains fields the user's own input did NOT provide — the user's
   * values always take precedence. Empty object if the global company was
   * freshly created (nothing to seed from) or the upsert failed.
   */
  seededFields: LeadFirmographicInput
  /**
   * True if the global company did not exist and was just created. Useful for
   * callers that want to know whether an enrichment pass is needed (fresh
   * global companies have only the bare minimum provided at creation time).
   */
  globalCompanyWasCreated: boolean
}

/**
 * Called BEFORE prisma.lead.create. Upserts the global company, and returns
 * the id + any fields from the (pre-existing) global company that can be
 * seeded into the new lead so its firmographic columns aren't empty when the
 * global already has data (e.g. it was enriched earlier from another
 * workspace).
 *
 * Non-throwing: if the upsert fails, logs and returns an empty result so the
 * lead creation can still proceed (we prefer a lead without a global link
 * over a failed lead creation).
 */
export async function prepareLeadWithGlobalCompany(
  leadInput: LeadFirmographicInput,
  source: GlobalCompanySource,
): Promise<PrepareLeadResult> {
  const empty: PrepareLeadResult = {
    global_company_id: null,
    seededFields: {},
    globalCompanyWasCreated: false,
  }

  try {
    const input = leadToGlobalCompanyInput(leadInput)
    if (!input) return empty

    const result = await upsertGlobalCompany({ input, source })

    // Only seed fields the caller didn't already provide — user intent wins.
    const seededFields: LeadFirmographicInput = {}
    const gc = result.globalCompany

    if (!leadInput.domain && gc.domain) seededFields.domain = gc.domain
    if (!leadInput.industry && gc.industry) seededFields.industry = gc.industry
    if (!leadInput.country && gc.country && gc.country !== 'UNKNOWN') {
      seededFields.country = gc.country
    }
    if (!leadInput.employee_count && gc.employeeCount) {
      seededFields.employee_count = gc.employeeCount
    }
    if (!leadInput.address && gc.address) seededFields.address = gc.address
    if (!leadInput.phone && gc.phone) seededFields.phone = gc.phone
    if (!leadInput.linkedin_company && gc.linkedinUrl) {
      seededFields.linkedin_company = gc.linkedinUrl
    }
    if (!leadInput.linkedin_company_id && gc.linkedinCompanyId) {
      seededFields.linkedin_company_id = gc.linkedinCompanyId
    }
    if (!leadInput.founded_year && gc.foundedYear) {
      seededFields.founded_year = String(gc.foundedYear)
    }

    return {
      global_company_id: gc.id,
      seededFields,
      globalCompanyWasCreated: result.wasCreated,
    }
  } catch (error) {
    console.error(
      '[lead-sync] prepareLeadWithGlobalCompany error:',
      error instanceof Error ? error.message : error,
    )
    return empty
  }
}

// ── Enrichment flow ──────────────────────────────────────────────────────────

export interface LeadEnrichmentInput {
  leadId: string
  /** New firmographic values discovered by the enrichment process. */
  newFields: LeadFirmographicInput
  source: GlobalCompanySource
}

/**
 * Called AFTER an enrichment source (website scraper, LinkedIn fetch, etc.)
 * returns new data. This function:
 *   1. Upserts the new fields into global_companies via the merge logic
 *   2. Updates the lead record with the same fields (for backwards compat
 *      with code that still reads firmographic fields from leads)
 *   3. If the lead had no global_company_id yet, links it now
 *
 * Returns the lead fields actually written (useful for response payloads).
 */
export async function syncLeadEnrichment({
  leadId,
  newFields,
  source,
}: LeadEnrichmentInput): Promise<LeadFirmographicInput> {
  // Load the current lead to get context (existing global_company_id, current values)
  const lead = await prisma.lead.findUnique({
    where: { id: leadId },
    select: {
      id: true,
      global_company_id: true,
      company_name: true,
      domain: true,
      industry: true,
      country: true,
      employee_count: true,
      address: true,
      phone: true,
      linkedin_company: true,
      linkedin_company_id: true,
      founded_year: true,
    },
  })

  if (!lead) {
    throw new Error(`syncLeadEnrichment: lead ${leadId} not found`)
  }

  // Build the global input: merge the existing lead firmographics with the new fields
  // so that the global upsert has full context for deduplication (domain, name, country).
  const mergedForGlobal = leadToGlobalCompanyInput({
    company_name: lead.company_name,
    domain: newFields.domain ?? lead.domain,
    industry: newFields.industry ?? lead.industry,
    country: newFields.country ?? lead.country,
    employee_count: newFields.employee_count ?? lead.employee_count,
    address: newFields.address ?? lead.address,
    phone: newFields.phone ?? lead.phone,
    linkedin_company: newFields.linkedin_company ?? lead.linkedin_company,
    linkedin_company_id: newFields.linkedin_company_id ?? lead.linkedin_company_id,
    founded_year: newFields.founded_year ?? lead.founded_year,
  })

  let globalCompanyId = lead.global_company_id
  if (mergedForGlobal) {
    try {
      // Only upsert the NEW fields (not the merged set) so fieldSources reflects
      // what was actually contributed by this enrichment pass.
      const newFieldsAsGlobal = leadToGlobalCompanyInput(newFields)
      if (newFieldsAsGlobal) {
        const result = await upsertGlobalCompany({
          input: {
            // Always include identity fields so matching works on first enrichment
            name: mergedForGlobal.name,
            domain: mergedForGlobal.domain,
            country: mergedForGlobal.country,
            // And the fields we actually want to merge
            ...newFieldsAsGlobal,
          },
          source,
          globalCompanyId: lead.global_company_id ?? undefined,
        })
        globalCompanyId = result.globalCompany.id
      }
    } catch (error) {
      console.error(
        '[lead-sync] syncLeadEnrichment upsert error:',
        error instanceof Error ? error.message : error,
      )
      // Continue anyway — the lead update should still happen
    }
  }

  // Build the lead update object (only non-null new fields)
  const leadUpdate: Record<string, unknown> = {}
  for (const key of [
    'company_name',
    'domain',
    'industry',
    'country',
    'employee_count',
    'address',
    'phone',
    'linkedin_company',
    'linkedin_company_id',
    'founded_year',
  ] as const) {
    const value = newFields[key]
    if (value !== undefined && value !== null && value !== '') {
      leadUpdate[key] = value
    }
  }

  // Link the global_company_id if we got one and the lead didn't have one
  if (globalCompanyId && !lead.global_company_id) {
    leadUpdate.global_company_id = globalCompanyId
  }

  if (Object.keys(leadUpdate).length > 0) {
    await prisma.lead.update({
      where: { id: leadId },
      data: leadUpdate,
    })
  }

  // Return the fields actually written (without the global_company_id noise)
  const returned: LeadFirmographicInput = {}
  for (const key of [
    'company_name',
    'domain',
    'industry',
    'country',
    'employee_count',
    'address',
    'phone',
    'linkedin_company',
    'linkedin_company_id',
    'founded_year',
  ] as const) {
    if (key in leadUpdate) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      ;(returned as any)[key] = leadUpdate[key]
    }
  }
  return returned
}

// ── Internal ─────────────────────────────────────────────────────────────────

/**
 * Convert a Lead-shaped input (snake_case) to a GlobalCompany-shaped input
 * (camelCase). Returns null if there's nothing useful to upsert (no name, no domain).
 */
function leadToGlobalCompanyInput(input: LeadFirmographicInput): GlobalCompanyInput | null {
  const name = input.company_name?.trim() || undefined
  const domain = input.domain?.trim() || undefined
  if (!name && !domain) return null

  return {
    name,
    domain,
    industry: normalizeIndustry(input.industry) || undefined,
    country: normalizeCountry(input.country) || undefined,
    employeeCount: input.employee_count ?? undefined,
    address: input.address?.trim() || undefined,
    phone: input.phone?.trim() || undefined,
    linkedinUrl: input.linkedin_company?.trim() || undefined,
    linkedinCompanyId: input.linkedin_company_id?.trim() || undefined,
    foundedYear: parseFoundedYear(input.founded_year),
    description: input.description?.trim() || undefined,
  }
}

function parseFoundedYear(raw: string | null | undefined): number | null {
  if (!raw) return null
  const match = raw.match(/(\d{4})/)
  if (!match) return null
  const year = parseInt(match[1], 10)
  if (year < 1700 || year > new Date().getFullYear()) return null
  return year
}
