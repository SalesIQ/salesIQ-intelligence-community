// ============================================
// Global company enrichment — the full 2-step pipeline.
//
// Steps:
//   1. LinkedIn — search/fetch profile → domain, phone, employeeCount, linkedinUrl
//   2. Website scraping — scrape the domain → phone, address
//
// Uses per-source freshness: each source has its own cooldown, so
// LinkedIn never blocks website scraping and vice versa.
// ============================================

import { prisma } from '@/lib/prisma'
import { enrichFromLinkedIn } from '@/lib/enrichment/linkedin'
import { enrichFromWebsite } from '@/lib/enrichment/website'
import { upsertGlobalCompany, type GlobalCompanyInput } from './upsert'
import { isSourceFresh, stampSourceRun } from './freshness'

export interface EnrichGlobalCompanyResult {
  success: boolean
  enriched: Record<string, unknown>
  skipped?: 'all_sources_fresh' | 'not_found'
  error?: string
}

/**
 * Run the full enrichment pipeline on a global company.
 * Each step checks its own source freshness independently.
 */
export async function enrichGlobalCompany(companyId: string): Promise<EnrichGlobalCompanyResult> {
  try {
    const gc = await prisma.globalCompany.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        name: true,
        country: true,
        domain: true,
        linkedinUrl: true,
        linkedinCompanyId: true,
        phone: true,
        address: true,
        industry: true,
        employeeCount: true,
      },
    })

    if (!gc) {
      return { success: false, enriched: {}, skipped: 'not_found', error: 'Entreprise introuvable' }
    }

    const allEnriched: Record<string, unknown> = {}
    let linkedinRan = false
    let websiteRan = false

    // ── Step 1: LinkedIn ─────────────────────────────────────────────────
    const linkedinMissing = [
      !gc.domain && 'domain',
      !gc.phone && 'phone',
      !gc.employeeCount && 'employeeCount',
      !gc.linkedinUrl && 'linkedinUrl',
    ].filter(Boolean) as string[]

    const linkedinFresh = await isSourceFresh(gc.id, 'UNIPILE_LINKEDIN', linkedinMissing)

    if (!linkedinFresh) {
      linkedinRan = true
      const linkedinResult = await enrichFromLinkedIn({
        name: gc.name,
        country: gc.country,
        existingLinkedinUrl: gc.linkedinUrl,
        existingLinkedinCompanyId: gc.linkedinCompanyId,
      })

      const linkedinUpdate: GlobalCompanyInput = {}
      if (linkedinResult.linkedinUrl && !gc.linkedinUrl) {
        linkedinUpdate.linkedinUrl = linkedinResult.linkedinUrl
        allEnriched.linkedinUrl = linkedinResult.linkedinUrl
      }
      if (linkedinResult.domain && linkedinResult.domain !== gc.domain) {
        linkedinUpdate.domain = linkedinResult.domain
        allEnriched.domain = linkedinResult.domain
      }
      if (linkedinResult.phone && !gc.phone) {
        linkedinUpdate.phone = linkedinResult.phone
        allEnriched.phone = linkedinResult.phone
      }
      if (linkedinResult.employeeCount && !gc.employeeCount) {
        linkedinUpdate.employeeCount = linkedinResult.employeeCount
        allEnriched.employeeCount = linkedinResult.employeeCount
      }
      if (linkedinResult.industry && !gc.industry) {
        linkedinUpdate.industry = linkedinResult.industry
        allEnriched.industry = linkedinResult.industry
      }

      if (linkedinResult.linkedinCompanyId && !gc.linkedinCompanyId) {
        await prisma.globalCompany.update({
          where: { id: gc.id },
          data: { linkedinCompanyId: linkedinResult.linkedinCompanyId },
        })
        allEnriched.linkedinCompanyId = linkedinResult.linkedinCompanyId
      }

      if (Object.keys(linkedinUpdate).length > 0) {
        await upsertGlobalCompany({
          input: { name: gc.name, country: gc.country, ...linkedinUpdate },
          source: 'UNIPILE_LINKEDIN',
          globalCompanyId: gc.id,
        })
      }

      // Only stamp as fresh if we found something — otherwise allow retry
      if (Object.keys(linkedinUpdate).length > 0) {
        await stampSourceRun(gc.id, 'UNIPILE_LINKEDIN')
      }
    }

    // ── Step 2: Website scraping ─────────────────────────────────────────
    const domainForScraping = (allEnriched.domain as string) || gc.domain
    const websiteMissing = [
      !gc.phone && !allEnriched.phone && 'phone',
      !gc.address && 'address',
    ].filter(Boolean) as string[]

    const websiteFresh = await isSourceFresh(gc.id, 'WEBSITE_SCRAPING', websiteMissing)

    if (domainForScraping && !websiteFresh) {
      websiteRan = true
      const websiteResult = await enrichFromWebsite({ domain: domainForScraping })

      if (!websiteResult.botProtected) {
        const websiteUpdate: GlobalCompanyInput = {}
        if (websiteResult.phone && !gc.phone && !allEnriched.phone) {
          websiteUpdate.phone = websiteResult.phone
          allEnriched.phone = websiteResult.phone
        }
        if (websiteResult.address && !gc.address) {
          websiteUpdate.address = websiteResult.address
          allEnriched.address = websiteResult.address
        }

        if (Object.keys(websiteUpdate).length > 0) {
          await upsertGlobalCompany({
            input: { name: gc.name, country: gc.country, ...websiteUpdate },
            source: 'WEBSITE_SCRAPING',
            globalCompanyId: gc.id,
          })
        }
      } else {
        allEnriched.botProtected = true
      }

      // Stamp website source run
      await stampSourceRun(gc.id, 'WEBSITE_SCRAPING')
    }

    if (!linkedinRan && !websiteRan) {
      return { success: true, enriched: {}, skipped: 'all_sources_fresh' }
    }

    return { success: true, enriched: allEnriched }
  } catch (error) {
    console.error('[enrichGlobalCompany] Error:', error instanceof Error ? error.message : error)
    return {
      success: false,
      enriched: {},
      error: error instanceof Error ? error.message : 'Erreur inconnue',
    }
  }
}
