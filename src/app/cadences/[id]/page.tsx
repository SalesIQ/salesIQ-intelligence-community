import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { notFound } from 'next/navigation'
import CadenceDetail from './CadenceDetail'
import { getFirmographics } from '@/lib/global-companies/read-helpers'

export const dynamic = 'force-dynamic'

export default async function CadencePage({ params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await requireWorkspaceId()
  const { id } = await params

  const cadence = await prisma.cadence.findFirst({
    where: { id, workspace_id: workspaceId },
    include: {
      steps: { orderBy: { step_number: 'asc' } },
      contacts: {
        include: {
          contact: {
            include: {
              lead: {
                select: { id: true, company_name: true, industry: true, global_company: true },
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

  if (!cadence) notFound()

  // Map firmographic fields from GlobalCompany
  const mappedCadence = {
    ...cadence,
    contacts: cadence.contacts.map((cc) => {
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
  }

  return <CadenceDetail cadence={mappedCadence} />
}
