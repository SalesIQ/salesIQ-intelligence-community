import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'
import SettingsForm from './SettingsForm'
import PageHeader from '@/components/ui/PageHeader'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  const { userId, workspaceId } = await requireUser()

  const [workspace, user] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { id: true, name: true, plan: true },
    }),
    prisma.user.findUnique({
      where: { id: userId },
      select: { email: true, role: true, created_at: true },
    }),
  ])

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader title="Parametres" subtitle="Configuration du workspace" />

      <div className="max-w-2xl mx-auto px-8 py-8">
        <SettingsForm
          workspaceId={workspace?.id ?? null}
          workspaceName={workspace?.name ?? 'Mon workspace'}
          userEmail={user?.email ?? ''}
          userRole={user?.role ?? 'member'}
          userCreatedAt={user?.created_at?.toISOString() ?? ''}
          workspacePlan={workspace?.plan ?? 'starter'}
        />
      </div>
    </main>
  )
}
