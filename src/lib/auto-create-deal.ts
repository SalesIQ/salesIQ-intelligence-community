import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { createNotification } from '@/lib/notifications'

export type AutoCreateDealOutcome =
  | { status: 'created'; dealId: string }
  | { status: 'skipped'; reason: 'no_contact' | 'no_lead' | 'no_stage' | 'already_exists' }

/**
 * Automatically create a deal when a prospect replies to a cadence.
 *
 * Race-safe: relies on the `(workspace_id, lead_id)` unique constraint on
 * `deals`. Two webhook callers racing on the same contact will both think
 * they're first, but only one wins the INSERT — the other catches P2002
 * and reports `already_exists`.
 */
export async function autoCreateDeal(
  cadenceId: string,
  contactId: string,
): Promise<AutoCreateDealOutcome> {
  const contact = await prisma.contact.findUnique({
    where: { id: contactId },
    select: {
      lead_id: true,
      full_name: true,
      workspace_id: true,
      lead: { select: { id: true, company_name: true, workspace_id: true } },
    },
  })
  if (!contact) return { status: 'skipped', reason: 'no_contact' }
  if (!contact.lead_id || !contact.lead) return { status: 'skipped', reason: 'no_lead' }

  const firstStage = await prisma.pipelineStage.findFirst({
    where: { workspace_id: contact.lead.workspace_id },
    orderBy: { order: 'asc' },
  })
  if (!firstStage) {
    // Fall back to global lookup for backwards compatibility with existing data.
    const anyStage = await prisma.pipelineStage.findFirst({
      orderBy: { order: 'asc' },
    })
    if (!anyStage) return { status: 'skipped', reason: 'no_stage' }
  }
  const stage =
    firstStage ??
    (await prisma.pipelineStage.findFirstOrThrow({
      orderBy: { order: 'asc' },
    }))

  const cadence = await prisma.cadence.findUnique({
    where: { id: cadenceId },
    select: { type: true },
  })
  let dealSource = 'other'
  if (cadence?.type === 'email_only') dealSource = 'cold_email'
  else if (cadence?.type === 'linkedin_only' || cadence?.type === 'mix')
    dealSource = 'linkedin_outbound'

  try {
    const deal = await prisma.deal.create({
      data: {
        workspace_id: contact.lead.workspace_id,
        name: contact.lead.company_name,
        stage_id: stage.id,
        lead_id: contact.lead_id,
        deal_source: dealSource,
        next_action: 'Répondre au prospect',
        next_action_date: new Date(),
        blocking_status: 'action_needed',
      },
    })

    await prisma.dealAction.create({
      data: {
        deal_id: deal.id,
        type: 'STAGE_CHANGED',
        title: `Deal créé automatiquement — ${contact.full_name || 'contact'} a répondu`,
      },
    })

    createNotification({
      workspaceId: contact.lead.workspace_id,
      type: 'deal_created',
      title: `Deal créé — ${contact.lead.company_name}`,
      message: `${contact.full_name || 'Un prospect'} a répondu, deal ajouté au pipeline`,
      href: '/pipeline',
    })

    return { status: 'created', dealId: deal.id }
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
      return { status: 'skipped', reason: 'already_exists' }
    }
    throw e
  }
}
