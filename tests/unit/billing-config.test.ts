import { describe, it, expect } from 'vitest'
import { currencyForCountry, getCreditPack, CREDIT_PACKS } from '@/lib/billing/config'
import { AI_CREDIT_COST, ENRICH_CREDIT_COST, ALLOCATION_PER_SEAT } from '@/lib/credits/cost'

describe('currencyForCountry', () => {
  it('maps Switzerland to CHF (case-insensitive)', () => {
    expect(currencyForCountry('CH')).toBe('chf')
    expect(currencyForCountry('ch')).toBe('chf')
  })

  it('maps every other country to EUR', () => {
    expect(currencyForCountry('FR')).toBe('eur')
    expect(currencyForCountry('DE')).toBe('eur')
    expect(currencyForCountry('US')).toBe('eur')
  })

  it('defaults missing/empty input to EUR', () => {
    expect(currencyForCountry(null)).toBe('eur')
    expect(currencyForCountry(undefined)).toBe('eur')
    expect(currencyForCountry('')).toBe('eur')
  })
})

describe('getCreditPack', () => {
  it('resolves each known pack id to the right credit type and amount', () => {
    expect(getCreditPack('ai-500')).toMatchObject({ creditType: 'ai', amount: 500 })
    expect(getCreditPack('ai-2000')).toMatchObject({ creditType: 'ai', amount: 2000 })
    expect(getCreditPack('enrich-250')).toMatchObject({ creditType: 'enrichment', amount: 250 })
    expect(getCreditPack('enrich-1000')).toMatchObject({ creditType: 'enrichment', amount: 1000 })
  })

  it('returns undefined for an unknown id', () => {
    expect(getCreditPack('ai-9999')).toBeUndefined()
    expect(getCreditPack('')).toBeUndefined()
  })

  it('exposes exactly four packs', () => {
    expect(CREDIT_PACKS).toHaveLength(4)
  })
})

describe('credit cost weighting', () => {
  it('charges heavy generative actions 5 credits', () => {
    expect(AI_CREDIT_COST.brainstorm).toBe(5)
    expect(AI_CREDIT_COST['signal-search']).toBe(5)
  })

  it('charges standard AI actions 1 credit', () => {
    expect(AI_CREDIT_COST['lead-message']).toBe(1)
    expect(AI_CREDIT_COST['lead-analysis']).toBe(1)
    expect(AI_CREDIT_COST['email-reply']).toBe(1)
  })

  it('charges 1 enrichment credit per contact', () => {
    expect(ENRICH_CREDIT_COST).toBe(1)
  })

  it('grants 1000 AI + 60 enrichment credits per seat per month', () => {
    expect(ALLOCATION_PER_SEAT.ai).toBe(1000)
    expect(ALLOCATION_PER_SEAT.enrichment).toBe(60)
  })
})
