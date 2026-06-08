import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'
import {
  assertSerperBudget,
  getSerperUsageToday,
  SerperBudgetExceededError,
  SERPER_DAILY_CAP,
} from '@/lib/serper/budget'
import { checkSerperBudget } from '@/lib/serper/guard'
import { recordProviderCall } from '@/lib/usage/record'

const TABLES = ['api_usage_events', 'workspaces']

/** Insert N Serper events for today (UTC) on a workspace. */
async function logSerperToday(workspaceId: string, count: number) {
  for (let i = 0; i < count; i++) {
    await recordProviderCall(workspaceId, 'serper', 'lead-analysis', 1)
  }
}

describe('Serper daily budget', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  it('counts only Serper events from today (UTC), ignoring older days and other providers', async () => {
    const ws = await factories.workspace()
    // 5 Serper events today
    await logSerperToday(ws.id, 5)
    // 1 Anthropic event today (must be ignored)
    await getTestPrisma().apiUsageEvent.create({
      data: {
        workspace_id: ws.id,
        provider: 'anthropic',
        operation: 'lead-summary',
        units: 1,
        cost_eur: 0,
      },
    })
    // 1 Serper event from yesterday (must be ignored)
    const yesterday = new Date()
    yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    await getTestPrisma().apiUsageEvent.create({
      data: {
        workspace_id: ws.id,
        provider: 'serper',
        operation: 'lead-analysis',
        units: 1,
        cost_eur: 0.002,
        created_at: yesterday,
      },
    })

    expect(await getSerperUsageToday(ws.id)).toBe(5)
  })

  it('aggregates `units` rather than counting rows (some calls log multiple units)', async () => {
    const ws = await factories.workspace()
    // One row with 3 units (serperMultiSearch making 3 calls in parallel)
    await recordProviderCall(ws.id, 'serper', 'signal-search', 3)
    // One row with 1 unit
    await recordProviderCall(ws.id, 'serper', 'maps-search', 1)
    expect(await getSerperUsageToday(ws.id)).toBe(4)
  })

  it('assertSerperBudget is a no-op when under the cap', async () => {
    const ws = await factories.workspace()
    await logSerperToday(ws.id, SERPER_DAILY_CAP - 1)
    await expect(assertSerperBudget(ws.id)).resolves.toBeUndefined()
  })

  it('assertSerperBudget throws SerperBudgetExceededError at the cap', async () => {
    const ws = await factories.workspace()
    await logSerperToday(ws.id, SERPER_DAILY_CAP)
    await expect(assertSerperBudget(ws.id)).rejects.toBeInstanceOf(SerperBudgetExceededError)
  })

  it('error carries the used count and the limit', async () => {
    const ws = await factories.workspace()
    await logSerperToday(ws.id, SERPER_DAILY_CAP + 5)
    try {
      await assertSerperBudget(ws.id)
      throw new Error('expected throw')
    } catch (e) {
      expect(e).toBeInstanceOf(SerperBudgetExceededError)
      const err = e as SerperBudgetExceededError
      expect(err.used).toBe(SERPER_DAILY_CAP + 5)
      expect(err.limit).toBe(SERPER_DAILY_CAP)
    }
  })

  it('checkSerperBudget returns null when under the cap', async () => {
    const ws = await factories.workspace()
    await logSerperToday(ws.id, 10)
    const response = await checkSerperBudget(ws.id)
    expect(response).toBeNull()
  })

  it('checkSerperBudget returns a 429 with structured payload when over the cap', async () => {
    const ws = await factories.workspace()
    await logSerperToday(ws.id, SERPER_DAILY_CAP + 2)
    const response = await checkSerperBudget(ws.id)
    expect(response).not.toBeNull()
    expect(response!.status).toBe(429)
    const body = await response!.json()
    expect(body).toMatchObject({
      error: 'serper_daily_cap',
      used: SERPER_DAILY_CAP + 2,
      limit: SERPER_DAILY_CAP,
    })
  })

  it('each workspace has its own counter', async () => {
    const ws1 = await factories.workspace()
    const ws2 = await factories.workspace()
    await logSerperToday(ws1.id, SERPER_DAILY_CAP)
    // ws1 should be at cap, ws2 should not be affected
    await expect(assertSerperBudget(ws1.id)).rejects.toBeInstanceOf(SerperBudgetExceededError)
    await expect(assertSerperBudget(ws2.id)).resolves.toBeUndefined()
    expect(await getSerperUsageToday(ws2.id)).toBe(0)
  })

  it('counter resets at UTC midnight (events created with a "yesterday" timestamp are excluded)', async () => {
    const ws = await factories.workspace()
    // Simulate hitting the cap yesterday
    const yesterday = new Date()
    yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    yesterday.setUTCHours(12, 0, 0, 0)
    for (let i = 0; i < SERPER_DAILY_CAP; i++) {
      await getTestPrisma().apiUsageEvent.create({
        data: {
          workspace_id: ws.id,
          provider: 'serper',
          operation: 'lead-analysis',
          units: 1,
          cost_eur: 0.002,
          created_at: yesterday,
        },
      })
    }
    // Today should be a clean slate
    expect(await getSerperUsageToday(ws.id)).toBe(0)
    await expect(assertSerperBudget(ws.id)).resolves.toBeUndefined()
  })

  // Sanity: silence vitest's "no expectations" warning on the import-only path
  it('exports the documented default cap value', () => {
    expect(SERPER_DAILY_CAP).toBe(300)
    expect(vi).toBeDefined() // keep vi in the import graph for future mock work
  })
})
