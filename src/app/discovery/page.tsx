import PageHeader from '@/components/ui/PageHeader'
import BrainstormPanel from '@/components/BrainstormPanel'

export const dynamic = 'force-dynamic'

export default async function DiscoveryPage() {
  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader title="Decouverte IA" subtitle="Brainstorm de cibles strategiques" />

      <div className="max-w-6xl mx-auto px-8 py-8">
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 space-y-5 backdrop-blur-sm">
          <BrainstormPanel />
        </div>
      </div>
    </main>
  )
}
