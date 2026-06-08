import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { notFound } from 'next/navigation'
import CompanyDetail from './CompanyDetail'

export const dynamic = 'force-dynamic'

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const workspaceId = await requireWorkspaceId()
  const { id } = await params

  const [lead, workspaceUsers] = await Promise.all([
    prisma.lead.findFirst({
      where: { id, workspace_id: workspaceId },
      include: {
        global_company: true,
        owner: { select: { id: true, full_name: true, email: true } },
        signals: { orderBy: { detected_at: 'desc' } },
        contacts: { orderBy: { enriched_at: 'desc' } },
        actions: { orderBy: { created_at: 'desc' } },
      },
    }),
    prisma.user.findMany({
      where: { workspace_id: workspaceId, is_active: true },
      select: { id: true, full_name: true, email: true },
      orderBy: { full_name: 'asc' },
    }),
  ])

  if (!lead) notFound()

  return <CompanyDetail lead={lead} workspaceUsers={workspaceUsers} />
}
