import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import CadencesClient from './CadencesClient'

export const dynamic = 'force-dynamic'

export default async function CadencesPage() {
  const workspaceId = await requireWorkspaceId()
  const cadences = await prisma.cadence.findMany({
    where: { workspace_id: workspaceId },
    orderBy: { created_at: 'desc' },
    select: {
      id: true,
      name: true,
      type: true,
      mode: true,
      status: true,
      created_at: true,
      excluded_contacts: true,
      _count: { select: { contacts: true, steps: true } },
    },
  })

  // Fetch companies with contacts for the creation form
  const companies = await prisma.lead.findMany({
    where: { contacts: { some: {} }, workspace_id: workspaceId },
    orderBy: { company_name: 'asc' },
    select: {
      id: true,
      company_name: true,
      industry: true,
      contacts: {
        select: {
          id: true,
          full_name: true,
          job_title: true,
          email: true,
          linkedin_url: true,
        },
      },
    },
  })

  return <CadencesClient cadences={cadences} companies={companies} />
}
