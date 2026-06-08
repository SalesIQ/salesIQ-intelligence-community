import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { postSendCleanup } from '@/lib/cadence-send-utils'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'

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

async function seedScheduledExecution(
  opts: { status?: string; sending_lease_until?: Date | null; scheduled_at?: Date } = {},
) {
  const workspace = await factories.workspace()
  const lead = await factories.lead({ workspace_id: workspace.id })
  const contact = await factories.contact({ lead_id: lead.id, workspace_id: workspace.id })
  const cadence = await factories.cadence({ workspace_id: workspace.id, status: 'active' })
  const step = await factories.cadenceStep({
    cadence_id: cadence.id,
    contact_id: contact.id,
    channel: 'linkedin_message',
  })
  const prisma = getTestPrisma()
  const exec = await prisma.cadenceExecution.create({
    data: {
      cadence_id: cadence.id,
      contact_id: contact.id,
      step_id: step.id,
      status: opts.status ?? 'scheduled',
      scheduled_at: opts.scheduled_at ?? new Date(),
      sending_lease_until: opts.sending_lease_until ?? null,
    },
  })
  return { workspace, cadence, contact, step, exec }
}

describe('Cadence send lock — Phase 1.2', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  it('two concurrent lock attempts: only one updateMany increments count', async () => {
    // Models the race in executeSingleSend: two workers both call
    // updateMany WHERE status='scheduled' SET status='sending'.
    // Postgres row-level lock + WHERE filter guarantees exactly one wins.
    const { exec } = await seedScheduledExecution()
    const prisma = getTestPrisma()

    const lease = new Date(Date.now() + 5 * 60 * 1000)
    const [a, b] = await Promise.all([
      prisma.cadenceExecution.updateMany({
        where: { id: exec.id, status: 'scheduled' },
        data: { status: 'sending', sending_lease_until: lease },
      }),
      prisma.cadenceExecution.updateMany({
        where: { id: exec.id, status: 'scheduled' },
        data: { status: 'sending', sending_lease_until: lease },
      }),
    ])

    expect(a.count + b.count).toBe(1)
    const final = await prisma.cadenceExecution.findUniqueOrThrow({ where: { id: exec.id } })
    expect(final.status).toBe('sending')
    expect(final.sending_lease_until).not.toBeNull()
  })

  it('repeat the race 20 times — no flakiness', async () => {
    // The lock could pass once by luck. Run 20 iterations to verify the
    // invariant holds under deterministic concurrent stress.
    const prisma = getTestPrisma()
    for (let i = 0; i < 20; i++) {
      const { exec } = await seedScheduledExecution()
      const lease = new Date(Date.now() + 5 * 60 * 1000)
      const results = await Promise.all(
        Array.from({ length: 5 }, () =>
          prisma.cadenceExecution.updateMany({
            where: { id: exec.id, status: 'scheduled' },
            data: { status: 'sending', sending_lease_until: lease },
          }),
        ),
      )
      const totalWins = results.reduce((sum, r) => sum + r.count, 0)
      expect(totalWins).toBe(1)
    }
  })

  it('postSendCleanup does NOT unlock a fresh sending row (lease still in future)', async () => {
    // Regression for the original bug: cleanup used scheduled_at as the
    // stale-lock signal, which is wrong — scheduled_at is the original
    // send time, not when the lock was acquired.
    const { exec } = await seedScheduledExecution({
      status: 'sending',
      sending_lease_until: new Date(Date.now() + 5 * 60 * 1000),
      // Note: scheduled_at is 30 minutes in the past — the OLD cleanup would
      // have unlocked this row. The new cleanup must not.
      scheduled_at: new Date(Date.now() - 30 * 60 * 1000),
    })

    await postSendCleanup()

    const after = await getTestPrisma().cadenceExecution.findUniqueOrThrow({
      where: { id: exec.id },
    })
    expect(after.status).toBe('sending')
    expect(after.sending_lease_until).not.toBeNull()
  })

  it('postSendCleanup unlocks a stale sending row (lease expired)', async () => {
    const { exec } = await seedScheduledExecution({
      status: 'sending',
      sending_lease_until: new Date(Date.now() - 1000), // 1s ago, expired
    })

    await postSendCleanup()

    const after = await getTestPrisma().cadenceExecution.findUniqueOrThrow({
      where: { id: exec.id },
    })
    expect(after.status).toBe('scheduled')
    expect(after.sending_lease_until).toBeNull()
  })

  it('postSendCleanup unlocks legacy rows without a lease via the fallback boundary', async () => {
    // Pre-fix rows that were locked but never had sending_lease_until set.
    // The fallback uses scheduled_at < now-5min to ensure they aren't
    // permanently stuck.
    const { exec } = await seedScheduledExecution({
      status: 'sending',
      sending_lease_until: null,
      scheduled_at: new Date(Date.now() - 30 * 60 * 1000),
    })

    await postSendCleanup()

    const after = await getTestPrisma().cadenceExecution.findUniqueOrThrow({
      where: { id: exec.id },
    })
    expect(after.status).toBe('scheduled')
  })

  it('postSendCleanup does not touch a scheduled row', async () => {
    const { exec } = await seedScheduledExecution({ status: 'scheduled' })
    await postSendCleanup()
    const after = await getTestPrisma().cadenceExecution.findUniqueOrThrow({
      where: { id: exec.id },
    })
    expect(after.status).toBe('scheduled')
  })

  it('postSendCleanup does not touch a sent row', async () => {
    const { exec } = await seedScheduledExecution({ status: 'sent' as 'sending' })
    await getTestPrisma().cadenceExecution.update({
      where: { id: exec.id },
      data: { status: 'sent', sent_at: new Date() },
    })
    await postSendCleanup()
    const after = await getTestPrisma().cadenceExecution.findUniqueOrThrow({
      where: { id: exec.id },
    })
    expect(after.status).toBe('sent')
  })
})
