import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'
import { logError } from '@/lib/logger'
import { prepareLeadWithGlobalCompany } from '@/lib/global-companies/lead-sync'

// Known countries/regions that LinkedIn returns in the location field
const KNOWN_COUNTRIES: Record<string, string> = {
  france: 'France',
  francia: 'France',
  switzerland: 'Switzerland',
  suisse: 'Switzerland',
  schweiz: 'Switzerland',
  svizzera: 'Switzerland',
  monaco: 'Monaco',
  germany: 'Germany',
  deutschland: 'Germany',
  allemagne: 'Germany',
  belgium: 'Belgium',
  belgique: 'Belgium',
  belgië: 'Belgium',
  luxembourg: 'Luxembourg',
  italy: 'Italy',
  italia: 'Italy',
  italie: 'Italy',
  spain: 'Spain',
  españa: 'Spain',
  espagne: 'Spain',
  'united kingdom': 'United Kingdom',
  'royaume-uni': 'United Kingdom',
  'united states': 'United States',
  'états-unis': 'United States',
  usa: 'United States',
  netherlands: 'Netherlands',
  'pays-bas': 'Netherlands',
  austria: 'Austria',
  österreich: 'Austria',
  autriche: 'Austria',
  portugal: 'Portugal',
  canada: 'Canada',
  australia: 'Australia',
}

function parseLocation(location: string | null | undefined): {
  country: string | null
  address: string | null
} {
  if (!location) return { country: null, address: null }

  const parts = location
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean)

  // Try to find a known country in the parts (check from the end)
  for (let i = parts.length - 1; i >= 0; i--) {
    const normalized = parts[i].toLowerCase()
    if (KNOWN_COUNTRIES[normalized]) {
      const country = KNOWN_COUNTRIES[normalized]
      // Everything before the country part is the address
      const addressParts = parts.slice(0, i).filter(Boolean)
      return {
        country,
        address: addressParts.length > 0 ? addressParts.join(', ') : null,
      }
    }
  }

  // No known country found — the whole string is likely a city/region, save as address
  return { country: null, address: location }
}

export async function POST(req: NextRequest) {
  try {
    const { companies } = await req.json()
    const workspaceId = await requireWorkspaceId()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    let imported = 0
    let duplicates = 0
    const importedLeads: Record<string, string> = {} // linkedinId → leadId

    for (const company of companies) {
      if (!company.name?.trim()) continue

      try {
        // Check duplicate by name or LinkedIn URL
        const existing = await prisma.lead.findFirst({
          where: {
            workspace_id: workspaceId,
            OR: [
              { company_name: company.name.trim() },
              ...(company.linkedinUrl ? [{ linkedin_company: company.linkedinUrl }] : []),
            ],
          },
          select: { id: true },
        })

        if (existing) {
          duplicates++
          // Still return the leadId so frontend can link to it
          if (company.id) importedLeads[company.id] = existing.id
          continue
        }

        const { country, address } = parseLocation(company.location)

        const firmographics = {
          company_name: company.name.trim(),
          industry: company.industry || null,
          country,
          address,
          linkedin_company: company.linkedinUrl || null,
        }
        const { global_company_id, seededFields } = await prepareLeadWithGlobalCompany(
          firmographics,
          'CSV_IMPORT',
        )
        const lead = await prisma.lead.create({
          data: {
            workspace_id: workspaceId,
            ...seededFields,
            ...firmographics,
            global_company_id,
            linkedin_company_id: company.id ? String(company.id) : null,
            crm_status: 'new',
            source: LeadSource.PIPELINE,
            status: 'discovered',
          },
        })

        imported++
        if (company.id) importedLeads[company.id] = lead.id
      } catch (error) {
        console.error(
          `[Import] Error for ${company.name}:`,
          error instanceof Error ? error.message : error,
        )
      }
    }

    return NextResponse.json({ imported, duplicates, importedLeads })
  } catch (error) {
    logError('linkedin-import-companies', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
