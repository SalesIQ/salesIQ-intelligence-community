// ============================================
// Types partagés pour le module Public Tenders
// ============================================

import type { PublicTenderSource, PublicTenderStatus } from '@prisma/client'

/**
 * Normalized tender representation used as the common interface between
 * per-source fetchers (BOAMP, simap) and the DB upsert layer.
 * Matches the fields of the PublicTender Prisma model.
 */
export interface NormalizedTender {
  externalId: string
  source: PublicTenderSource

  title: string
  description: string | null
  sourceUrl: string

  buyerName: string
  buyerCountry: string // ISO 3166-1 alpha-2 (CH, FR, ...)
  buyerRegion: string | null
  buyerType: string | null

  cpvCodes: string[]
  categoryLabel: string | null

  budgetMin: number | null
  budgetMax: number | null
  currency: string // default EUR

  publishedAt: Date
  deadline: Date | null

  // Contact adjudicateur
  contactName: string | null
  contactEmail: string | null
  contactPhone: string | null

  // Adjudication
  awardDate: Date | null
  awardVendors:
    | {
        name: string
        street?: string | null
        city?: string | null
        postalCode?: string | null
        canton?: string | null
        country?: string | null
        price?: number | null
        currency?: string | null
      }[]
    | null
  numberOfBids: number | null

  language: string
  status: PublicTenderStatus
  rawData: Record<string, unknown>
}

/**
 * Raw simap project search item — subset of the public search result.
 * Full shape documented at https://int.simap.ch/api-doc/
 */
export interface SimapProjectSearchItem {
  id: string
  title: Record<'de' | 'fr' | 'it' | 'en', string | null>
  projectNumber: string
  projectType: string
  projectSubType: string | null
  processType: string
  publicationId: string
  publicationDate: string // YYYY-MM-DD
  publicationNumber: string
  pubType: string
  procOfficeName: Record<'de' | 'fr' | 'it' | 'en', string | null>
  orderAddressOnlyDescription?: string
  orderAddress?: {
    countryId: string
    cantonId: string | null
    postalCode: string | null
    city: Record<'de' | 'fr' | 'it' | 'en', string | null> | null
  }
}

/** Paginated simap response. Rolling pagination via `lastItem`. */
export interface SimapSearchResponse {
  projects: SimapProjectSearchItem[]
  pagination?: {
    lastItem?: string
    hasMore?: boolean
  }
}

export interface FetcherResult {
  source: PublicTenderSource
  fetched: number
  errors: number
  tenders: NormalizedTender[]
}
