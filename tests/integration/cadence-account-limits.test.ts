import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'

// High daily caps so the daily limit never binds — these tests target the
// per-account hourly anti-burst cap and the restriction cooldown instead.
// HOURLY_LINKEDIN_CAP is mocked low (3) so it is the binding constraint.
vi.mock('@/lib/unipile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/unipile')>()
  return {
    ...actual,
    HOURLY_LINKEDIN_CAP: 3,
    getRandomDailyLimits: () => ({
      linkedin_invite: 100,
      linkedin_message: 100,
      email: 100,
    }),
  }
})

const { computeWindowBatch } = await import('@/lib/cadence-send-utils')

const TABLES = [
  'cadence_executions',
  'cadence_steps',
  'cadence_contacts',
  'cadences',
  'oauth_connections',
  'contacts',
  'leads',
  'users',
  'workspaces',
]

const minutesAgo = (n: number) => new Date(Date.now() - n * 60 * 1000)

/**
 * Seed a cadence owned by `createdBy` with `sentRecent` linkedin_message
 * executions already sent at `sentAt`, plus `scheduledCount` due executions.
 * Returns the scheduled execution IDs.
 */
async function seedForAccount(opts: {
  workspaceId: string
  createdBy: string
  sentCount?: number
  sentAt?: Date
  scheduledCount?: number
}) {
  const prisma = getTestPrisma()
  const lead = await factories.lead({ workspace_id: opts.workspaceId })
  const contact = await factories.contact({ lead_id: lead.id, workspace_id: opts.workspaceId })
  const cadence = await factories.cadence({
    workspace_id: opts.workspaceId,
    status: 'active',
    created_by: opts.createdBy,
  })
  let stepNo = 0
  const mkExec = async (status: string, sentAt: Date | null) => {
    stepNo++
    const step = await factories.cadenceStep({
      cadence_id: cadence.id,
      contact_id: contact.id,
      step_number: stepNo,
      channel: 'linkedin_message',
    })
    return prisma.cadenceExecution.create({
      data: {
        cadence_id: cadence.id,
        contact_id: contact.id,
        step_id: step.id,
        status,
        scheduled_at: new Date(Date.now() - 1000),
        sent_at: sentAt,
      },
    })
  }
  for (let i = 0; i < (opts.sentCount ?? 0); i++) {
    await mkExec('sent', opts.sentAt ?? minutesAgo(10))
  }
  const scheduledIds: string[] = []
  for (let i = 0; i < (opts.scheduledCount ?? 0); i++) {
    scheduledIds.push((await mkExec('scheduled', null)).id)
  }
  return scheduledIds
}

describe('computeWindowBatch — per-account limits', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  it('two accounts in one workspace get independent hourly budgets', async () => {
    const ws = await factories.workspace()
    const userA = await factories.user({ workspace_id: ws.id })
    const userB = await factories.user({ workspace_id: ws.id })

    // Account A already burned its hourly cap (3 sent in the last hour).
    const aScheduled = await seedForAccount({
      workspaceId: ws.id,
      createdBy: userA.id,
      sentCount: 3,
      sentAt: minutesAgo(15),
      scheduledCount: 2,
    })
    // Account B is fresh.
    const bScheduled = await seedForAccount({
      workspaceId: ws.id,
      createdBy: userB.id,
      scheduledCount: 2,
    })

    const batch = await computeWindowBatch(ws.id, [...aScheduled, ...bScheduled])

    // If limits were per-workspace, B would be blocked by A's usage too.
    // Per-account: A is capped, B still has budget.
    expect(batch.every((id) => bScheduled.includes(id))).toBe(true)
    expect(batch.some((id) => aScheduled.includes(id))).toBe(false)
    expect(batch.length).toBeGreaterThan(0)
  })

  it('hourly cap blocks further LinkedIn sends once reached', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    const scheduled = await seedForAccount({
      workspaceId: ws.id,
      createdBy: user.id,
      sentCount: 3, // == HOURLY_LINKEDIN_CAP
      sentAt: minutesAgo(20),
      scheduledCount: 3,
    })
    const batch = await computeWindowBatch(ws.id, scheduled)
    expect(batch).toEqual([])
  })

  it('sends older than one hour do not count toward the hourly cap', async () => {
    const ws = await factories.workspace()
    const user = await factories.user({ workspace_id: ws.id })
    const scheduled = await seedForAccount({
      workspaceId: ws.id,
      createdBy: user.id,
      sentCount: 3,
      sentAt: minutesAgo(90), // outside the rolling hour
      scheduledCount: 3,
    })
    const batch = await computeWindowBatch(ws.id, scheduled)
    expect(batch.length).toBeGreaterThan(0)
  })

  it('an account in restriction cooldown gets zero LinkedIn slots', async () => {
    const prisma = getTestPrisma()
    const ws = await factories.workspace()
    const restricted = await factories.user({ workspace_id: ws.id })
    const healthy = await factories.user({ workspace_id: ws.id })

    await prisma.oAuthConnection.create({
      data: {
        workspace_id: ws.id,
        user_id: restricted.id,
        provider: 'linkedin_unipile',
        access_token: 'enc',
        cooldown_until: new Date(Date.now() + 2 * 60 * 60 * 1000),
        consecutive_failures: 1,
      },
    })

    const restrictedIds = await seedForAccount({
      workspaceId: ws.id,
      createdBy: restricted.id,
      scheduledCount: 2,
    })
    const healthyIds = await seedForAccount({
      workspaceId: ws.id,
      createdBy: healthy.id,
      scheduledCount: 2,
    })

    const batch = await computeWindowBatch(ws.id, [...restrictedIds, ...healthyIds])

    expect(batch.some((id) => restrictedIds.includes(id))).toBe(false)
    expect(batch.some((id) => healthyIds.includes(id))).toBe(true)
  })
})
