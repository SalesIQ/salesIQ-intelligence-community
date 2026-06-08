import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import FollowUpClient from './FollowUpClient'
import { getFirmographics } from '@/lib/global-companies/read-helpers'

export const dynamic = 'force-dynamic'

export default async function FollowUpPage() {
  const workspaceId = await requireWorkspaceId()
  // Get all active cadences with executions
  const cadences = await prisma.cadence.findMany({
    where: { status: { in: ['active', 'paused', 'completed'] }, workspace_id: workspaceId },
    orderBy: { created_at: 'desc' },
    include: {
      steps: { orderBy: { step_number: 'asc' } },
      contacts: {
        include: {
          contact: {
            include: {
              lead: {
                select: {
                  id: true,
                  company_name: true,
                  industry: true,
                  ai_summary: true,
                  global_company: true,
                },
              },
            },
          },
        },
      },
      executions: {
        orderBy: { scheduled_at: 'asc' },
      },
    },
  })

  // Map firmographic fields from GlobalCompany
  const mappedCadences = cadences.map((c) => ({
    ...c,
    contacts: c.contacts.map((cc) => {
      const firm = getFirmographics(cc.contact.lead)
      return {
        ...cc,
        contact: {
          ...cc.contact,
          lead: {
            ...cc.contact.lead,
            company_name: firm.company_name,
            industry: firm.industry,
          },
        },
      }
    }),
  }))

  return <FollowUpClient cadences={mappedCadences} />
}
