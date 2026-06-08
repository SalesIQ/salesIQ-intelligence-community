import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'

// Mock getRandomDailyLimits with a low daily cap so the test can prove that
// concurrent dispatchers do not collectively exceed it. The per-window
// throttle (max(1, ceil(daily/40)) = 1 for these values) is intentionally
// loose-per-call: the daily cap is what concurrent callers must collectively
// respect, and the atomic claim + advisory lock are what enforce that.
vi.mock('@/lib/unipile', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/unipile')>()
  return {
    ...actual,
    getRandomDailyLimits: () => ({
      linkedin_invite: 2,
      linkedin_message: 2,
      email: 100,
    }),
  }
})

// Import AFTER vi.mock so the mocked import gets used.
const { computeWindowBatch } = await import('@/lib/cadence-send-utils')

const TABLES = [
  'cadence_executions',
  'cadence_steps',
  'cadence_contacts',
  'cadences',
  'contacts',
  'leads',
  'users',
  'workspaces',
]

async function seedScheduled(opts: { count: number; channel?: string; workspaceId?: string }) {
  const prisma = getTestPrisma()
  const workspace = opts.workspaceId ? { id: opts.workspaceId } : await factories.workspace()
  const lead = await factories.lead({ workspace_id: workspace.id })
  const contact = await factories.contact({ lead_id: lead.id, workspace_id: workspace.id })
  const cadence = await factories.cadence({ workspace_id: workspace.id, status: 'active' })
  const ids: string[] = []
  for (let i = 0; i < opts.count; i++) {
    const step = await factories.cadenceStep({
      cadence_id: cadence.id,
      contact_id: contact.id,
      step_number: i + 1,
      channel: opts.channel ?? 'linkedin_message',
    })
    const exec = await prisma.cadenceExecution.create({
      data: {
        cadence_id: cadence.id,
        contact_id: contact.id,
        step_id: step.id,
        status: 'scheduled',
        scheduled_at: new Date(Date.now() - 1000),
      },
    })
    ids.push(exec.id)
  }
  return { workspace, cadence, contact, ids }
}

describe('computeWindowBatch — Phase 1.1', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  it('returns at most per-window cap per channel in a single call', async () => {
    // cap=2 → perWindowMsg = ceil(2/40) = 1
    const { workspace, ids } = await seedScheduled({ count: 10, channel: 'linkedin_message' })
    const batch = await computeWindowBatch(workspace.id, ids)
    expect(batch.length).toBeLessThanOrEqual(1)
  })

  it('CRITICAL: 10 concurrent dispatchers collectively do not exceed the daily cap', async () => {
    // daily cap = 2. Without the advisory lock + atomic claim that counts
    // active 'sending' rows, 10 concurrent callers would each return 1
    // (the per-window slice) for a total of 10 — 5× the cap. With the fix
    // they serialize: callers 1-2 each claim one, callers 3-10 see the
    // cap exhausted and return 0.
    const { workspace, ids } = await seedScheduled({ count: 20, channel: 'linkedin_message' })

    const results = await Promise.all(
      Array.from({ length: 10 }, () => computeWindowBatch(workspace.id, ids)),
    )
    const all = results.flat()

    expect(all.length).toBeLessThanOrEqual(2) // <= daily cap
    expect(new Set(all).size).toBe(all.length) // no duplicate claims
  })

  it('claimed rows are returned only to one caller (disjoint batches)', async () => {
    const { workspace, ids } = await seedScheduled({ count: 20, channel: 'linkedin_message' })
    const results = await Promise.all(
      Array.from({ length: 5 }, () => computeWindowBatch(workspace.id, ids)),
    )
    const all = results.flat()
    expect(all.length).toBeLessThanOrEqual(2)
    expect(new Set(all).size).toBe(all.length)
  })

  it('stress: 15 rounds × 5 concurrent dispatchers, never busts the daily cap', async () => {
    for (let round = 0; round < 15; round++) {
      await truncate(TABLES)
      const { workspace, ids } = await seedScheduled({ count: 10, channel: 'linkedin_message' })
      const results = await Promise.all(
        Array.from({ length: 5 }, () => computeWindowBatch(workspace.id, ids)),
      )
      const all = results.flat()
      expect(all.length).toBeLessThanOrEqual(2)
      expect(new Set(all).size).toBe(all.length)
    }
  })

  it('respects per-channel caps independently (invite vs message)', async () => {
    const prisma = getTestPrisma()
    const workspace = await factories.workspace()
    const lead = await factories.lead({ workspace_id: workspace.id })
    const contact = await factories.contact({ lead_id: lead.id, workspace_id: workspace.id })
    const cadence = await factories.cadence({ workspace_id: workspace.id, status: 'active' })

    const allIds: string[] = []
    for (const channel of ['linkedin_invite', 'linkedin_message']) {
      for (let i = 0; i < 5; i++) {
        const step = await factories.cadenceStep({
          cadence_id: cadence.id,
          contact_id: contact.id,
          step_number: allIds.length + 1,
          channel,
        })
        const exec = await prisma.cadenceExecution.create({
          data: {
            cadence_id: cadence.id,
            contact_id: contact.id,
            step_id: step.id,
            status: 'scheduled',
            scheduled_at: new Date(Date.now() - 1000),
          },
        })
        allIds.push(exec.id)
      }
    }

    const batch = await computeWindowBatch(workspace.id, allIds)

    // perWindowInvite = ceil(2/40) = 1, perWindowMsg = ceil(2/40) = 1
    // → at most one invite + one message returned per call.
    expect(batch.length).toBeLessThanOrEqual(2)
    const claimed = await getTestPrisma().cadenceExecution.findMany({
      where: { id: { in: batch } },
      include: { step: true },
    })
    const channels = claimed.map((c) => c.step.channel).sort()
    if (channels.length === 2) {
      expect(channels).toEqual(['linkedin_invite', 'linkedin_message'])
    }
  })

  it('does not claim rows already in sending state', async () => {
    const prisma = getTestPrisma()
    const { workspace, ids } = await seedScheduled({ count: 3, channel: 'linkedin_message' })

    // Manually pre-claim one row.
    await prisma.cadenceExecution.update({
      where: { id: ids[0] },
      data: {
        status: 'sending',
        sending_lease_until: new Date(Date.now() + 5 * 60 * 1000),
      },
    })

    const batch = await computeWindowBatch(workspace.id, ids)
    expect(batch).not.toContain(ids[0])
  })

  it('separate workspaces do not share the advisory lock', async () => {
    // Two different workspaces should NOT serialize on each other.
    const ws1 = await seedScheduled({ count: 5, channel: 'linkedin_message' })
    const ws2 = await seedScheduled({ count: 5, channel: 'linkedin_message' })

    const [a, b] = await Promise.all([
      computeWindowBatch(ws1.workspace.id, ws1.ids),
      computeWindowBatch(ws2.workspace.id, ws2.ids),
    ])

    // Each workspace gets its own per-window cap of 1.
    expect(a.length).toBe(1)
    expect(b.length).toBe(1)
  })

  it('empty executionIds returns empty without touching the DB', async () => {
    const batch = await computeWindowBatch('any', [])
    expect(batch).toEqual([])
  })
})
