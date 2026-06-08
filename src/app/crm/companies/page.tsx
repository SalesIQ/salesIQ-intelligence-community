import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import CompaniesClient from './CompaniesClient'
import { getFirmographics } from '@/lib/global-companies/read-helpers'

export const dynamic = 'force-dynamic'

export default async function CompaniesPage() {
  const { userId, workspaceId } = await requireUser()
  const leads = await prisma.lead.findMany({
    where: { crm_status: { not: null }, workspace_id: workspaceId },
    include: {
      signals: { select: { id: true, type: true } },
      contacts: { select: { id: true } },
      actions: { select: { id: true, created_at: true }, orderBy: { created_at: 'desc' }, take: 1 },
      owner: { select: { id: true, full_name: true } },
      global_company: true,
    },
    orderBy: { created_at: 'desc' },
  })

  const leadsWithFirm = leads.map((lead) => {
    const firm = getFirmographics(lead)
    return {
      ...lead,
      company_name: firm.company_name,
      domain: firm.domain,
      industry: firm.industry,
      country: firm.country,
      employee_count: firm.employee_count,
    }
  })

  return <CompaniesClient leads={leadsWithFirm} currentUserId={userId} />
}
