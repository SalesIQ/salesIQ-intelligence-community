import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { notFound } from 'next/navigation'
import GlobalCompanyDetail from './GlobalCompanyDetail'

export const dynamic = 'force-dynamic'

/**
 * Global company detail page (shared across workspaces).
 *
 * Unlike /crm/companies/[id] which shows a workspace-specific Lead with its
 * CRM state (status, contacts, actions, notes), this page shows the shared
 * GlobalCompany record — the objective company data that every workspace
 * sees. Acts as a "company profile" view for discovery: read-only public
 * info + an "Add to pipeline" action.
 *
 * Auto-enriches on open (LinkedIn + website) via the global-scoped enrich
 * endpoint, so the data is always fresh for the viewer.
 */
export default async function GlobalCompanyPage({
  params,
}: {
  params: Promise<{ companyId: string }>
}) {
  // Ensure the viewer is authenticated — the page itself is workspace-agnostic
  // (the data is shared) but we still gate it behind auth to avoid exposing
  // global_companies to unauthenticated traffic.
  const workspaceId = await requireWorkspaceId()
  const { companyId } = await params

  const company = await prisma.globalCompany.findUnique({
    where: { id: companyId },
  })

  if (!company) notFound()

  // Check whether the current workspace already has a lead linked to this GC.
  // If so, the "Add to pipeline" button becomes "Voir dans le CRM".
  const existingLead = await prisma.lead.findFirst({
    where: { workspace_id: workspaceId, global_company_id: company.id },
    select: { id: true },
  })

  return <GlobalCompanyDetail company={company} existingLeadId={existingLead?.id ?? null} />
}
