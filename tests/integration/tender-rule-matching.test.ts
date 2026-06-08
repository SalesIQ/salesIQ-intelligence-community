import { describe, it, expect } from 'vitest'
import {
  parseRuleParameters,
  tenderMatchesRule,
  type TenderRuleParameters,
} from '@/lib/signals/runner'

/** Make a tender-shaped row with sensible defaults overridable by `o`. */
function tender(o: Partial<Parameters<typeof tenderMatchesRule>[0]> = {}) {
  return {
    title: 'Default tender title',
    description: null as string | null,
    buyerCountry: 'FR',
    buyerRegion: null as string | null,
    cpvCodes: [] as string[],
    budgetMin: null as number | null,
    ...o,
  }
}

describe('parseRuleParameters', () => {
  it('returns {} for missing/non-object parameters', () => {
    expect(parseRuleParameters({})).toEqual({})
    expect(parseRuleParameters({ parameters: null })).toEqual({})
    expect(parseRuleParameters({ parameters: 'not-an-object' })).toEqual({})
    expect(parseRuleParameters({ parameters: [1, 2, 3] })).toEqual({})
  })

  it('returns the JSON object as-is when shape is valid', () => {
    const params: TenderRuleParameters = {
      countries: ['FR', 'CH'],
      cpvPrefixes: ['72'],
      budgetMin: 50000,
    }
    expect(parseRuleParameters({ parameters: params })).toEqual(params)
  })
})

describe('tenderMatchesRule — country filter', () => {
  it('passes when country is in the allow-list', () => {
    expect(tenderMatchesRule(tender({ buyerCountry: 'FR' }), { countries: ['FR', 'CH'] })).toBe(
      true,
    )
  })
  it('fails when country is not in the allow-list', () => {
    expect(tenderMatchesRule(tender({ buyerCountry: 'DE' }), { countries: ['FR', 'CH'] })).toBe(
      false,
    )
  })
  it('passes when no country filter is set', () => {
    expect(tenderMatchesRule(tender({ buyerCountry: 'DE' }), {})).toBe(true)
  })
})

describe('tenderMatchesRule — canton/region filter', () => {
  it('passes when region is in the allow-list', () => {
    expect(tenderMatchesRule(tender({ buyerRegion: 'VD' }), { cantons: ['VD', 'GE'] })).toBe(true)
  })
  it('fails when region is null and a filter is set', () => {
    expect(tenderMatchesRule(tender({ buyerRegion: null }), { cantons: ['VD'] })).toBe(false)
  })
  it('fails when region is not in the allow-list', () => {
    expect(tenderMatchesRule(tender({ buyerRegion: 'ZH' }), { cantons: ['VD', 'GE'] })).toBe(false)
  })
})

describe('tenderMatchesRule — CPV prefix filter', () => {
  it('passes when at least one CPV code starts with a prefix', () => {
    expect(
      tenderMatchesRule(tender({ cpvCodes: ['72611000', '48000000'] }), { cpvPrefixes: ['72'] }),
    ).toBe(true)
  })
  it('fails when no CPV code matches any prefix', () => {
    expect(
      tenderMatchesRule(tender({ cpvCodes: ['45000000', '48000000'] }), { cpvPrefixes: ['72'] }),
    ).toBe(false)
  })
  it('fails on empty cpvCodes when filter is set', () => {
    expect(tenderMatchesRule(tender({ cpvCodes: [] }), { cpvPrefixes: ['72'] })).toBe(false)
  })
  it('multi-prefix: any prefix match is enough', () => {
    expect(
      tenderMatchesRule(tender({ cpvCodes: ['45000000'] }), { cpvPrefixes: ['72', '45'] }),
    ).toBe(true)
  })
})

describe('tenderMatchesRule — keyword filter', () => {
  it('matches case-insensitive substring on title', () => {
    expect(
      tenderMatchesRule(tender({ title: 'Travaux de Robotique industrielle' }), {
        keywords: ['robotique'],
      }),
    ).toBe(true)
  })
  it('matches on description as well', () => {
    expect(
      tenderMatchesRule(tender({ description: 'Fourniture de logiciels GED et workflows' }), {
        keywords: ['ged'],
      }),
    ).toBe(true)
  })
  it('fails when no keyword appears anywhere', () => {
    expect(
      tenderMatchesRule(tender({ title: 'Travaux de toiture' }), { keywords: ['logiciel'] }),
    ).toBe(false)
  })
})

describe('tenderMatchesRule — budget minimum filter', () => {
  it('passes when budgetMin is above the threshold', () => {
    expect(tenderMatchesRule(tender({ budgetMin: 100000 }), { budgetMin: 50000 })).toBe(true)
  })
  it('passes on exact equality', () => {
    expect(tenderMatchesRule(tender({ budgetMin: 50000 }), { budgetMin: 50000 })).toBe(true)
  })
  it('fails when budgetMin is below the threshold', () => {
    expect(tenderMatchesRule(tender({ budgetMin: 30000 }), { budgetMin: 50000 })).toBe(false)
  })
  it('fails when budgetMin is null and a threshold is set', () => {
    expect(tenderMatchesRule(tender({ budgetMin: null }), { budgetMin: 50000 })).toBe(false)
  })
})

describe('tenderMatchesRule — AND combination', () => {
  const fullTender = tender({
    title: 'Robotique industrielle pour la santé',
    buyerCountry: 'CH',
    buyerRegion: 'VD',
    cpvCodes: ['72611000'],
    budgetMin: 80000,
  })

  it('all filters satisfied → match', () => {
    expect(
      tenderMatchesRule(fullTender, {
        countries: ['CH', 'FR'],
        cantons: ['VD', 'GE'],
        cpvPrefixes: ['72'],
        keywords: ['robotique'],
        budgetMin: 50000,
      }),
    ).toBe(true)
  })

  it('one filter fails → no match (country fails everything)', () => {
    expect(
      tenderMatchesRule(fullTender, {
        countries: ['FR'], // CH not in list
        cantons: ['VD'],
        cpvPrefixes: ['72'],
        keywords: ['robotique'],
        budgetMin: 50000,
      }),
    ).toBe(false)
  })

  it('one filter fails → no match (budget too low)', () => {
    expect(
      tenderMatchesRule(fullTender, {
        countries: ['CH'],
        budgetMin: 500000,
      }),
    ).toBe(false)
  })
})
