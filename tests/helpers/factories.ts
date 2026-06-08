import { faker } from '@faker-js/faker'
import { getTestPrisma } from './db'

type Overrides<T> = Partial<T>

export const factories = {
  workspace: async (
    overrides: Overrides<{
      name: string
      plan: string
      max_users: number
      trial_ends_at: Date | null
    }> = {},
  ) => {
    const prisma = getTestPrisma()
    return prisma.workspace.create({
      data: {
        name: faker.company.name(),
        plan: 'starter',
        max_users: 1,
        ...overrides,
      },
    })
  },

  user: async (
    overrides: Overrides<{
      workspace_id: string
      email: string
      full_name: string
      role: string
    }> = {},
  ) => {
    const prisma = getTestPrisma()
    const workspaceId = overrides.workspace_id ?? (await factories.workspace()).id
    return prisma.user.create({
      data: {
        workspace_id: workspaceId,
        email: faker.internet.email().toLowerCase(),
        full_name: faker.person.fullName(),
        role: 'sender',
        ...overrides,
      },
    })
  },

  lead: async (
    overrides: Overrides<{
      workspace_id: string
      company_name: string
      domain: string
      industry: string
      country: string
      owner_id: string | null
    }> = {},
  ) => {
    const prisma = getTestPrisma()
    const workspaceId = overrides.workspace_id ?? (await factories.workspace()).id
    return prisma.lead.create({
      data: {
        workspace_id: workspaceId,
        company_name: faker.company.name(),
        domain: faker.internet.domainName(),
        ...overrides,
      },
    })
  },

  contact: async (
    overrides: Overrides<{
      lead_id: string
      workspace_id: string
      first_name: string
      last_name: string
      email: string
      direct_email: string
      linkedin_url: string
      job_title: string
    }> = {},
  ) => {
    const prisma = getTestPrisma()
    let leadId = overrides.lead_id
    let workspaceId = overrides.workspace_id
    if (!leadId) {
      const lead = await factories.lead(workspaceId ? { workspace_id: workspaceId } : {})
      leadId = lead.id
      workspaceId = lead.workspace_id
    }
    if (!workspaceId) {
      const lead = await getTestPrisma().lead.findUniqueOrThrow({ where: { id: leadId } })
      workspaceId = lead.workspace_id
    }
    const first = overrides.first_name ?? faker.person.firstName()
    const last = overrides.last_name ?? faker.person.lastName()
    return prisma.contact.create({
      data: {
        lead_id: leadId,
        workspace_id: workspaceId,
        first_name: first,
        last_name: last,
        full_name: `${first} ${last}`,
        job_title: faker.person.jobTitle(),
        email: faker.internet.email({ firstName: first, lastName: last }).toLowerCase(),
        ...overrides,
      },
    })
  },

  cadence: async (
    overrides: Overrides<{
      workspace_id: string
      name: string
      type: string
      mode: string
      status: string
      created_by: string | null
    }> = {},
  ) => {
    const prisma = getTestPrisma()
    const workspaceId = overrides.workspace_id ?? (await factories.workspace()).id
    return prisma.cadence.create({
      data: {
        workspace_id: workspaceId,
        name: `${faker.commerce.productAdjective()} outreach`,
        type: 'mix',
        mode: 'auto',
        status: 'draft',
        ...overrides,
      },
    })
  },

  cadenceStep: async (
    overrides: Overrides<{
      cadence_id: string
      contact_id: string | null
      step_number: number
      channel: string
      delay_days: number
      subject: string | null
      message: string
    }> = {},
  ) => {
    const prisma = getTestPrisma()
    if (!overrides.cadence_id) throw new Error('cadenceStep factory requires cadence_id')
    return prisma.cadenceStep.create({
      data: {
        cadence_id: overrides.cadence_id,
        contact_id: overrides.contact_id ?? null,
        step_number: overrides.step_number ?? 1,
        channel: overrides.channel ?? 'linkedin_message',
        delay_days: overrides.delay_days ?? 0,
        subject: overrides.subject ?? null,
        message: overrides.message ?? 'Hi {{first_name}}, test message.',
      },
    })
  },

  cadenceExecution: async (
    overrides: Overrides<{
      cadence_id: string
      contact_id: string
      step_id: string
      status: string
      scheduled_at: Date
      sent_at: Date | null
    }> = {},
  ) => {
    const prisma = getTestPrisma()
    if (!overrides.cadence_id || !overrides.contact_id || !overrides.step_id) {
      throw new Error('cadenceExecution factory requires cadence_id, contact_id, step_id')
    }
    return prisma.cadenceExecution.create({
      data: {
        cadence_id: overrides.cadence_id,
        contact_id: overrides.contact_id,
        step_id: overrides.step_id,
        status: overrides.status ?? 'scheduled',
        scheduled_at: overrides.scheduled_at ?? new Date(),
        sent_at: overrides.sent_at ?? null,
      },
    })
  },
}

/**
 * Convenience: create a workspace + cadence + N steps + N contacts in one call.
 * Returns everything for use in integration tests.
 */
export async function seedCadenceWithContacts(
  opts: {
    contactCount?: number
    stepCount?: number
    cadenceOverrides?: Parameters<typeof factories.cadence>[0]
  } = {},
) {
  const contactCount = opts.contactCount ?? 3
  const stepCount = opts.stepCount ?? 2
  const workspace = await factories.workspace()
  const cadence = await factories.cadence({ ...opts.cadenceOverrides, workspace_id: workspace.id })
  const steps = await Promise.all(
    Array.from({ length: stepCount }, (_, i) =>
      factories.cadenceStep({
        cadence_id: cadence.id,
        step_number: i + 1,
        delay_days: i * 2,
      }),
    ),
  )
  const lead = await factories.lead({ workspace_id: workspace.id })
  const contacts = await Promise.all(
    Array.from({ length: contactCount }, () =>
      factories.contact({ lead_id: lead.id, workspace_id: workspace.id }),
    ),
  )
  return { workspace, cadence, steps, lead, contacts }
}
