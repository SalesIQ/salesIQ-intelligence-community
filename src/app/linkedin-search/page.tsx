import LinkedInSearchTabs from './LinkedInSearchTabs'
import PageHeader from '@/components/ui/PageHeader'
import { requireWorkspaceId } from '@/lib/auth'

export const dynamic = 'force-dynamic'

export default async function LinkedInSearchPage() {
  await requireWorkspaceId()

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader
        title="Recherche ciblee"
        subtitle="Recherche d'entreprises par nom, secteur, localisation ou offres d'emploi"
      />

      <div className="max-w-6xl mx-auto px-8 py-8 space-y-8">
        <LinkedInSearchTabs />
      </div>
    </main>
  )
}
