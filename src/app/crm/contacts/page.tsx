import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import ContactsClient from './ContactsClient'

export const dynamic = 'force-dynamic'

export default async function ContactsPage() {
  const workspaceId = await requireWorkspaceId()
  const contacts = await prisma.contact.findMany({
    where: { workspace_id: workspaceId },
    include: {
      lead: { select: { id: true, company_name: true } },
    },
    orderBy: { enriched_at: 'desc' },
  })

  return <ContactsClient contacts={contacts} />
}
