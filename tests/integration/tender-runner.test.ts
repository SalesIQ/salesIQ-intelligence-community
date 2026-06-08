import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { truncate, disconnectTestPrisma, getTestPrisma } from '../helpers/db'
import { runTenderCollection } from '@/lib/tenders/runner'
import type { NormalizedTender } from '@/lib/tenders/types'

// Mock the two fetchers so the runner can be tested without external HTTP.
vi.mock('@/lib/tenders/boamp-fetcher', () => ({
  fetchBoampTenders: vi.fn(),
}))
vi.mock('@/lib/tenders/simap-fetcher', () => ({
  fetchSimapTenders: vi.fn(),
}))

import { fetchBoampTenders } from '@/lib/tenders/boamp-fetcher'
import { fetchSimapTenders } from '@/lib/tenders/simap-fetcher'

const TABLES = ['public_tenders', 'global_companies']

function makeBoamp(
  externalId: string,
  overrides: Partial<NormalizedTender> = {},
): NormalizedTender {
  return {
    externalId,
    source: 'BOAMP',
    title: `BOAMP tender ${externalId}`,
    description: null,
    sourceUrl: `https://boamp.fr/${externalId}`,
    buyerName: `Commune de ${externalId}`,
    buyerCountry: 'FR',
    buyerRegion: 'FRH04',
    buyerType: null,
    cpvCodes: ['72611000'],
    categoryLabel: null,
    budgetMin: 50000,
    budgetMax: 50000,
    currency: 'EUR',
    publishedAt: new Date('2026-05-20T00:00:00Z'),
    deadline: null,
    contactName: null,
    contactEmail: null,
    contactPhone: null,
    awardDate: null,
    awardVendors: null,
    numberOfBids: null,
    language: 'fr',
    status: 'OPEN',
    rawData: { externalId },
    ...overrides,
  }
}

function makeSimap(
  externalId: string,
  overrides: Partial<NormalizedTender> = {},
): NormalizedTender {
  return {
    externalId,
    source: 'SIMAP',
    title: `simap tender ${externalId}`,
    description: null,
    sourceUrl: `https://simap.ch/${externalId}`,
    buyerName: `Canton de ${externalId}`,
    buyerCountry: 'CH',
    buyerRegion: 'VD',
    buyerType: null,
    cpvCodes: ['45000000'],
    categoryLabel: null,
    budgetMin: null,
    budgetMax: null,
    currency: 'CHF',
    publishedAt: new Date('2026-05-20T00:00:00Z'),
    deadline: null,
    contactName: null,
    contactEmail: null,
    contactPhone: null,
    awardDate: null,
    awardVendors: null,
    numberOfBids: null,
    language: 'fr',
    status: 'OPEN',
    rawData: { externalId },
    ...overrides,
  }
}

describe('runTenderCollection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    return truncate(TABLES)
  })
  afterAll(() => disconnectTestPrisma())

  it('upserts BOAMP + simap tenders and counts new vs updated rows', async () => {
    vi.mocked(fetchBoampTenders).mockResolvedValue({
      source: 'BOAMP',
      fetched: 2,
      errors: 0,
      tenders: [makeBoamp('FR-A'), makeBoamp('FR-B')],
    })
    vi.mocked(fetchSimapTenders).mockResolvedValue({
      source: 'SIMAP',
      fetched: 1,
      errors: 0,
      tenders: [makeSimap('CH-A')],
    })

    const result = await runTenderCollection()

    expect(result.boampFetched).toBe(2)
    expect(result.simapFetched).toBe(1)
    expect(result.inserted).toBe(3)
    expect(result.updated).toBe(0)
    expect(result.errors).toBe(0)

    const rows = await getTestPrisma().publicTender.findMany({})
    expect(rows).toHaveLength(3)
    expect(rows.map((r) => r.source).sort()).toEqual(['BOAMP', 'BOAMP', 'SIMAP'])
  })

  it('is idempotent: re-running with the same data updates rather than inserts', async () => {
    vi.mocked(fetchBoampTenders).mockResolvedValue({
      source: 'BOAMP',
      fetched: 1,
      errors: 0,
      tenders: [makeBoamp('FR-A')],
    })
    vi.mocked(fetchSimapTenders).mockResolvedValue({
      source: 'SIMAP',
      fetched: 0,
      errors: 0,
      tenders: [],
    })

    const first = await runTenderCollection()
    const second = await runTenderCollection()

    expect(first.inserted).toBe(1)
    expect(first.updated).toBe(0)
    expect(second.inserted).toBe(0)
    expect(second.updated).toBe(1)

    const rows = await getTestPrisma().publicTender.findMany({})
    expect(rows).toHaveLength(1)
  })

  it('creates a GlobalCompany per unique buyer with TENDER_DISCOVERY source', async () => {
    vi.mocked(fetchBoampTenders).mockResolvedValue({
      source: 'BOAMP',
      fetched: 3,
      errors: 0,
      tenders: [
        makeBoamp('FR-A', { buyerName: 'Ville Alpha', buyerCountry: 'FR' }),
        makeBoamp('FR-B', { buyerName: 'Ville Alpha', buyerCountry: 'FR' }), // dup
        makeBoamp('FR-C', { buyerName: 'Ville Beta', buyerCountry: 'FR' }),
      ],
    })
    vi.mocked(fetchSimapTenders).mockResolvedValue({
      source: 'SIMAP',
      fetched: 0,
      errors: 0,
      tenders: [],
    })

    const result = await runTenderCollection()
    expect(result.companiesCreated).toBe(2) // Alpha + Beta, dedup on Alpha

    const companies = await getTestPrisma().globalCompany.findMany({})
    expect(companies.map((c) => c.name).sort()).toEqual(['Ville Alpha', 'Ville Beta'])
  })

  it('normalizes 3-letter country codes to 2-letter ISO (FRA → FR)', async () => {
    vi.mocked(fetchBoampTenders).mockResolvedValue({
      source: 'BOAMP',
      fetched: 1,
      errors: 0,
      tenders: [makeBoamp('FR-X', { buyerCountry: 'FRA' })],
    })
    vi.mocked(fetchSimapTenders).mockResolvedValue({
      source: 'SIMAP',
      fetched: 0,
      errors: 0,
      tenders: [],
    })

    await runTenderCollection()
    const companies = await getTestPrisma().globalCompany.findMany({})
    expect(companies[0].country).toBe('FR')
  })

  it('counts a fatal fetcher error without halting the other source', async () => {
    vi.mocked(fetchBoampTenders).mockRejectedValue(new Error('BOAMP down'))
    vi.mocked(fetchSimapTenders).mockResolvedValue({
      source: 'SIMAP',
      fetched: 1,
      errors: 0,
      tenders: [makeSimap('CH-A')],
    })

    const result = await runTenderCollection()
    expect(result.boampFetched).toBe(0)
    expect(result.simapFetched).toBe(1)
    expect(result.errors).toBeGreaterThanOrEqual(1)
    expect(result.inserted).toBe(1)

    const rows = await getTestPrisma().publicTender.findMany({})
    expect(rows.map((r) => r.source)).toEqual(['SIMAP'])
  })
})
