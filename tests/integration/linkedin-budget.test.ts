import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'
import {
  recordLinkedInAction,
  recordLinkedInActionForUser,
  getDailyActionTotal,
  getDailyBreakdown,
  getLinkedInUsage,
  RECOMMENDED_DAILY_CLASSIC,
  RECOMMENDED_DAILY_SALES_NAV,
  WARN_THRESHOLD,
} from '@/lib/linkedin/budget'

const TABLES = ['linkedin_action_log', 'oauth_connections', 'users', 'workspaces']

describe('LinkedIn daily action budget', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  it('recordLinkedInAction inserts a row with the right shape', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    await recordLinkedInAction(user.id, ws.id, 'search', 'unit-test')
    const rows = await getTestPrisma().linkedInActionLog.findMany({
      where: { user_id: user.id },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({
      user_id: user.id,
      workspace_id: ws.id,
      action_type: 'search',
      source: 'unit-test',
    })
  })

  it('recordLinkedInActionForUser resolves the workspace from the user id', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    await recordLinkedInActionForUser(user.id, 'company_view', 'auto-resolve')
    const rows = await getTestPrisma().linkedInActionLog.findMany({
      where: { user_id: user.id },
    })
    expect(rows).toHaveLength(1)
    expect(rows[0].workspace_id).toBe(ws.id)
  })

  it('recordLinkedInActionForUser is silent on a missing user (no throw, no row)', async () => {
    await expect(
      recordLinkedInActionForUser('user-does-not-exist', 'search', 'no-op'),
    ).resolves.toBeUndefined()
    const rows = await getTestPrisma().linkedInActionLog.findMany({})
    expect(rows).toHaveLength(0)
  })

  it('recordLinkedInActionForUser does nothing when userId is null or undefined', async () => {
    await recordLinkedInActionForUser(null, 'search', 'null-user')
    await recordLinkedInActionForUser(undefined, 'search', 'undef-user')
    const rows = await getTestPrisma().linkedInActionLog.findMany({})
    expect(rows).toHaveLength(0)
  })

  it('getDailyActionTotal counts only this user, only today (UTC)', async () => {
    const ws = await factories.workspace()
    const userA = await factories.user({ workspace_id: ws.id })
    const userB = await factories.user({ workspace_id: ws.id })

    // 5 today for A, 3 today for B, 1 yesterday for A
    for (let i = 0; i < 5; i++) {
      await recordLinkedInAction(userA.id, ws.id, 'search', 'today-a')
    }
    for (let i = 0; i < 3; i++) {
      await recordLinkedInAction(userB.id, ws.id, 'search', 'today-b')
    }
    const yesterday = new Date()
    yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    await getTestPrisma().linkedInActionLog.create({
      data: {
        user_id: userA.id,
        workspace_id: ws.id,
        action_type: 'search',
        source: 'yesterday',
        created_at: yesterday,
      },
    })

    expect(await getDailyActionTotal(userA.id)).toBe(5)
    expect(await getDailyActionTotal(userB.id)).toBe(3)
  })

  it('getDailyBreakdown returns per-type counts (missing types default to 0)', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    await recordLinkedInAction(user.id, ws.id, 'search', 't')
    await recordLinkedInAction(user.id, ws.id, 'search', 't')
    await recordLinkedInAction(user.id, ws.id, 'profile_view', 't')
    await recordLinkedInAction(user.id, ws.id, 'import', 't')
    await recordLinkedInAction(user.id, ws.id, 'import', 't')
    await recordLinkedInAction(user.id, ws.id, 'import', 't')

    expect(await getDailyBreakdown(user.id)).toEqual({
      search: 2,
      profile_view: 1,
      company_view: 0,
      reply_check: 0,
      import: 3,
    })
  })

  it('getLinkedInUsage returns Classic recommendation (150) by default', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    await recordLinkedInAction(user.id, ws.id, 'search', 't')

    const usage = await getLinkedInUsage(user.id)
    expect(usage.usedToday).toBe(1)
    expect(usage.recommended).toBe(RECOMMENDED_DAILY_CLASSIC)
    expect(usage.recommended).toBe(150)
    expect(usage.salesNav).toBe(false)
    expect(usage.warn).toBe(false)
  })

  it('getLinkedInUsage returns Sales Nav recommendation (300) when premium_features says so', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    await getTestPrisma().oAuthConnection.create({
      data: {
        user: { connect: { id: user.id } },
        workspace_id: ws.id,
        provider: 'linkedin_unipile',
        access_token: 'dev-fake',
        is_active: true,
        premium_features: ['sales_navigator'],
      },
    })

    const usage = await getLinkedInUsage(user.id)
    expect(usage.salesNav).toBe(true)
    expect(usage.recommended).toBe(RECOMMENDED_DAILY_SALES_NAV)
    expect(usage.recommended).toBe(300)
  })

  it('warn flag flips to true at 80% of the recommendation', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    const target = Math.ceil(RECOMMENDED_DAILY_CLASSIC * WARN_THRESHOLD)

    // Below threshold: warn is false
    for (let i = 0; i < target - 1; i++) {
      await recordLinkedInAction(user.id, ws.id, 'search', 'fill')
    }
    expect((await getLinkedInUsage(user.id)).warn).toBe(false)

    // Hit threshold: warn flips
    await recordLinkedInAction(user.id, ws.id, 'search', 'tip')
    expect((await getLinkedInUsage(user.id)).warn).toBe(true)
  })

  it('counter resets at UTC midnight (yesterday rows are excluded)', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })

    const yesterday = new Date()
    yesterday.setUTCDate(yesterday.getUTCDate() - 1)
    yesterday.setUTCHours(12, 0, 0, 0)

    for (let i = 0; i < 50; i++) {
      await getTestPrisma().linkedInActionLog.create({
        data: {
          user_id: user.id,
          workspace_id: ws.id,
          action_type: 'search',
          source: 'yesterday',
          created_at: yesterday,
        },
      })
    }

    expect(await getDailyActionTotal(user.id)).toBe(0)
    const usage = await getLinkedInUsage(user.id)
    expect(usage.usedToday).toBe(0)
    expect(usage.warn).toBe(false)
  })

  it('cadence-send shape is NOT tracked: only the 5 declared action types exist', async () => {
    // No "invite" or "message" action_type exists in LinkedInActionType union.
    // This test documents the contract: cadence sends are excluded by design.
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })

    // Sanity: the 5 supported types all insert cleanly.
    const declaredTypes = [
      'search',
      'profile_view',
      'company_view',
      'reply_check',
      'import',
    ] as const
    for (const t of declaredTypes) {
      await recordLinkedInAction(user.id, ws.id, t, 'declared')
    }
    const breakdown = await getDailyBreakdown(user.id)
    expect(
      breakdown.search +
        breakdown.profile_view +
        breakdown.company_view +
        breakdown.reply_check +
        breakdown.import,
    ).toBe(5)
  })
})

describe('LinkedIn pre-flight estimates', () => {
  it('estimateSalesNavImport multiplies pages × (1 search + 20 results)', async () => {
    const { estimateSalesNavImport } = await import('@/lib/linkedin/estimate')
    expect(estimateSalesNavImport(0)).toBe(0)
    expect(estimateSalesNavImport(1)).toBe(21)
    expect(estimateSalesNavImport(5)).toBe(105)
    expect(estimateSalesNavImport(-1)).toBe(0)
  })

  it('estimateFindContacts depends on the mode', async () => {
    const { estimateFindContacts } = await import('@/lib/linkedin/estimate')
    expect(estimateFindContacts('all_employees')).toBe(21)
    expect(estimateFindContacts('decision_makers')).toBe(6)
    expect(estimateFindContacts('specific_title')).toBe(6)
  })

  it('estimateBulkEnrich is one action per missing-LinkedIn contact', async () => {
    const { estimateBulkEnrich } = await import('@/lib/linkedin/estimate')
    expect(estimateBulkEnrich(0)).toBe(0)
    expect(estimateBulkEnrich(50)).toBe(50)
    expect(estimateBulkEnrich(-3)).toBe(0)
  })
})
