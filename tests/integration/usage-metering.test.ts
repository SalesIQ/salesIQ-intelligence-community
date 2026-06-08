import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'
import { claudeCost, providerCost } from '@/lib/usage/cost'
import { recordClaudeCall, recordProviderCall } from '@/lib/usage/record'

const TABLES = ['api_usage_events', 'workspaces']

describe('usage cost helpers', () => {
  it('prices Haiku at €1/€5 per MTok', () => {
    expect(claudeCost('claude-haiku-4-5-20251001', 1_000_000, 1_000_000)).toBeCloseTo(6)
    expect(claudeCost('claude-haiku-4-5-20251001', 500_000, 0)).toBeCloseTo(0.5)
  })

  it('prices Sonnet at €3/€15 per MTok', () => {
    expect(claudeCost('claude-sonnet-4-6', 1_000_000, 1_000_000)).toBeCloseTo(18)
    expect(claudeCost('claude-sonnet-4-6', 0, 200_000)).toBeCloseTo(3)
  })

  it('prices provider units (Lusha credit = €0.081)', () => {
    expect(providerCost('lusha', 2)).toBeCloseTo(0.162)
    expect(providerCost('serper', 3)).toBeCloseTo(0.006)
    expect(providerCost('unknown', 10)).toBe(0)
  })
})

describe('usage metering — ledger writes', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  it('recordClaudeCall inserts an event with the computed cost', async () => {
    const ws = await factories.workspace()
    await recordClaudeCall(ws.id, 'lead-summary', {
      model: 'claude-sonnet-4-6',
      usage: { input_tokens: 1_000_000, output_tokens: 1_000_000 },
    })
    const events = await getTestPrisma().apiUsageEvent.findMany({ where: { workspace_id: ws.id } })
    expect(events).toHaveLength(1)
    expect(events[0].provider).toBe('anthropic')
    expect(events[0].operation).toBe('lead-summary')
    expect(events[0].input_tokens).toBe(1_000_000)
    expect(events[0].cost_eur).toBeCloseTo(18)
  })

  it('recordProviderCall inserts with the right units and cost', async () => {
    const ws = await factories.workspace()
    await recordProviderCall(ws.id, 'lusha', 'enrich-email', 2)
    const events = await getTestPrisma().apiUsageEvent.findMany({ where: { workspace_id: ws.id } })
    expect(events).toHaveLength(1)
    expect(events[0].provider).toBe('lusha')
    expect(events[0].units).toBe(2)
    expect(events[0].cost_eur).toBeCloseTo(0.162)
  })

  it('recordProviderCall is a no-op for zero units', async () => {
    const ws = await factories.workspace()
    await recordProviderCall(ws.id, 'serper', 'web-search', 0)
    const events = await getTestPrisma().apiUsageEvent.findMany({ where: { workspace_id: ws.id } })
    expect(events).toHaveLength(0)
  })

  it('a failed insert does not throw (metering never breaks the caller)', async () => {
    // Non-existent workspace → FK violation. recordClaudeCall must swallow it.
    await expect(
      recordClaudeCall('nonexistent-workspace-id', 'lead-summary', {
        model: 'claude-haiku-4-5-20251001',
        usage: { input_tokens: 100, output_tokens: 50 },
      }),
    ).resolves.toBeUndefined()
  })
})
