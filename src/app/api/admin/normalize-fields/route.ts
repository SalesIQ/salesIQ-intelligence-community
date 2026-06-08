import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import { normalizeIndustry, normalizeCountry } from '@/lib/normalization'

/**
 * POST /api/admin/normalize-fields
 *
 * One-shot migration: normalizes industry and country fields on all leads
 * and global companies. Safe to run multiple times.
 */
export async function POST() {
  try {
    await requireUser()

    let leadsUpdated = 0
    let gcUpdated = 0
    const unmatchedIndustries = new Set<string>()
    const unmatchedCountries = new Set<string>()

    // Normalize leads
    const leads = await prisma.lead.findMany({
      where: { OR: [{ industry: { not: null } }, { country: { not: null } }] },
      select: { id: true, industry: true, country: true },
    })

    for (const lead of leads) {
      const updates: Record<string, string> = {}

      if (lead.industry) {
        const normalized = normalizeIndustry(lead.industry)
        if (normalized && normalized !== lead.industry) {
          updates.industry = normalized
        }
        if (normalized === lead.industry && !['Autre'].includes(normalized)) {
          // Check if it's actually normalized or just returned as-is
          const { NORMALIZED_INDUSTRIES } = await import('@/lib/normalization')
          if (!(NORMALIZED_INDUSTRIES as readonly string[]).includes(normalized)) {
            unmatchedIndustries.add(lead.industry)
          }
        }
      }

      if (lead.country) {
        const normalized = normalizeCountry(lead.country)
        if (normalized && normalized !== lead.country) {
          updates.country = normalized
        }
        if (normalized === lead.country) {
          const { NORMALIZED_COUNTRIES } = await import('@/lib/normalization')
          if (!(NORMALIZED_COUNTRIES as readonly string[]).includes(normalized)) {
            unmatchedCountries.add(lead.country)
          }
        }
      }

      if (Object.keys(updates).length > 0) {
        await prisma.lead.update({ where: { id: lead.id }, data: updates })
        leadsUpdated++
      }
    }

    // Normalize global companies
    const gcs = await prisma.globalCompany.findMany({
      where: { OR: [{ industry: { not: '' } }, { country: { not: 'UNKNOWN' } }] },
      select: { id: true, industry: true, country: true },
    })

    for (const gc of gcs) {
      const updates: Record<string, string> = {}

      if (gc.industry) {
        const normalized = normalizeIndustry(gc.industry)
        if (normalized && normalized !== gc.industry) {
          updates.industry = normalized
        }
      }

      if (gc.country && gc.country !== 'UNKNOWN') {
        const normalized = normalizeCountry(gc.country)
        if (normalized && normalized !== gc.country) {
          updates.country = normalized
        }
      }

      if (Object.keys(updates).length > 0) {
        await prisma.globalCompany.update({ where: { id: gc.id }, data: updates })
        gcUpdated++
      }
    }

    return NextResponse.json({
      success: true,
      leadsProcessed: leads.length,
      leadsUpdated,
      globalCompaniesProcessed: gcs.length,
      globalCompaniesUpdated: gcUpdated,
      unmatchedIndustries: [...unmatchedIndustries],
      unmatchedCountries: [...unmatchedCountries],
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
