import { describe, it, expect, beforeEach, afterAll } from 'vitest'
import { autoCreateDeal } from '@/lib/auto-create-deal'
import { factories } from '../helpers/factories'
import { getTestPrisma, truncate, disconnectTestPrisma } from '../helpers/db'

const TABLES = [
  'deal_actions',
  'deals',
  'pipeline_stages',
  'cadence_executions',
  'cadence_steps',
  'cadence_contacts',
  'cadences',
  'contacts',
  'leads',
  'workspace_profiles',
  'users',
  'workspaces',
]

async function seedWorkspaceWithStage() {
  const prisma = getTestPrisma()
  const workspace = await factories.workspace()
  await prisma.pipelineStage.create({
    data: {
      workspace_id: workspace.id,
      name: 'New',
      order: 1,
    },
  })
  return workspace
}

async function seedReplyScenario() {
  const prisma = getTestPrisma()
  const workspace = await seedWorkspaceWithStage()
  const lead = await factories.lead({ workspace_id: workspace.id })
  const contact = await factories.contact({ lead_id: lead.id, workspace_id: workspace.id })
  const cadence = await factories.cadence({ workspace_id: workspace.id, type: 'mix' })
  return { workspace, lead, contact, cadence, prisma }
}

describe('autoCreateDeal — race safety', () => {
  beforeEach(() => truncate(TABLES))
  afterAll(() => disconnectTestPrisma())

  it('creates exactly one deal under two concurrent calls', async () => {
    const { contact, cadence, prisma } = await seedReplyScenario()

    const [a, b] = await Promise.all([
      autoCreateDeal(cadence.id, contact.id),
      autoCreateDeal(cadence.id, contact.id),
    ])

    // One call wins the INSERT, the other catches P2002 and reports skipped.
    const outcomes = [a.status, b.status].sort()
    expect(outcomes).toEqual(['created', 'skipped'])
    if (a.status === 'skipped') expect(a.reason).toBe('already_exists')
    if (b.status === 'skipped') expect(b.reason).toBe('already_exists')

    const deals = await prisma.deal.findMany({ where: { lead_id: contact.lead_id! } })
    expect(deals).toHaveLength(1)
  })

  it('returning user: second call after the first commits is a clean skip', async () => {
    const { contact, cadence, prisma } = await seedReplyScenario()

    const first = await autoCreateDeal(cadence.id, contact.id)
    expect(first.status).toBe('created')

    const second = await autoCreateDeal(cadence.id, contact.id)
    expect(second.status).toBe('skipped')
    if (second.status === 'skipped') expect(second.reason).toBe('already_exists')

    expect(await prisma.deal.count({ where: { lead_id: contact.lead_id! } })).toBe(1)
  })

  it('different leads get independent deals (constraint scoped per lead)', async () => {
    const { workspace, prisma } = await seedReplyScenario()
    const lead1 = await factories.lead({ workspace_id: workspace.id })
    const lead2 = await factories.lead({ workspace_id: workspace.id })
    const c1 = await factories.contact({ lead_id: lead1.id, workspace_id: workspace.id })
    const c2 = await factories.contact({ lead_id: lead2.id, workspace_id: workspace.id })
    const cadence = await factories.cadence({ workspace_id: workspace.id })

    const [r1, r2] = await Promise.all([
      autoCreateDeal(cadence.id, c1.id),
      autoCreateDeal(cadence.id, c2.id),
    ])
    expect(r1.status).toBe('created')
    expect(r2.status).toBe('created')
    expect(await prisma.deal.count({ where: { workspace_id: workspace.id } })).toBe(2)
  })

  it('returns no_contact when the contact id does not exist', async () => {
    const r = await autoCreateDeal('cad_fake', 'contact_fake')
    expect(r.status).toBe('skipped')
    if (r.status === 'skipped') expect(r.reason).toBe('no_contact')
  })

  it('returns no_stage when no pipeline stage exists', async () => {
    const prisma = getTestPrisma()
    const workspace = await factories.workspace() // no pipeline stage seeded
    const lead = await factories.lead({ workspace_id: workspace.id })
    const contact = await factories.contact({ lead_id: lead.id, workspace_id: workspace.id })
    const cadence = await factories.cadence({ workspace_id: workspace.id })

    const r = await autoCreateDeal(cadence.id, contact.id)
    expect(r.status).toBe('skipped')
    if (r.status === 'skipped') expect(r.reason).toBe('no_stage')
    expect(await prisma.deal.count()).toBe(0)
  })

  it('records the cadence type as the deal source', async () => {
    const { workspace, prisma } = await seedReplyScenario()
    const lead = await factories.lead({ workspace_id: workspace.id })
    const c = await factories.contact({ lead_id: lead.id, workspace_id: workspace.id })

    const emailCadence = await factories.cadence({ workspace_id: workspace.id, type: 'email_only' })
    const r1 = await autoCreateDeal(emailCadence.id, c.id)
    expect(r1.status).toBe('created')
    if (r1.status !== 'created') throw new Error('test setup')
    const deal1 = await prisma.deal.findUnique({ where: { id: r1.dealId } })
    expect(deal1?.deal_source).toBe('cold_email')

    // Switch to a different lead to bypass the unique constraint
    const lead2 = await factories.lead({ workspace_id: workspace.id })
    const c2 = await factories.contact({ lead_id: lead2.id, workspace_id: workspace.id })
    const liCadence = await factories.cadence({ workspace_id: workspace.id, type: 'linkedin_only' })
    const r2 = await autoCreateDeal(liCadence.id, c2.id)
    expect(r2.status).toBe('created')
    if (r2.status !== 'created') throw new Error('test setup')
    const deal2 = await prisma.deal.findUnique({ where: { id: r2.dealId } })
    expect(deal2?.deal_source).toBe('linkedin_outbound')
  })
})
