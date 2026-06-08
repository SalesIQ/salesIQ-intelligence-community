import { prisma } from '@/lib/prisma'
import MarketMapCharts, { type MarketMapData } from '@/components/MarketMapCharts'
import Link from 'next/link'
import PrintButton from '@/components/PrintButton'
import PageHeader from '@/components/ui/PageHeader'
import { requireWorkspaceId } from '@/lib/auth'

export const dynamic = 'force-dynamic'

function KpiCard({
  label,
  value,
  sub,
  color,
}: {
  label: string
  value: number
  sub: string
  color: string
}) {
  return (
    <div className="rounded-xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5">
      <p className="text-xs text-[var(--text-tertiary)] mb-1">{label}</p>
      <p className={`text-3xl font-bold ${color}`}>{value}</p>
      <p className="text-xs text-[var(--text-tertiary)] mt-1">{sub}</p>
    </div>
  )
}

export default async function MarketMapPage() {
  const workspaceId = await requireWorkspaceId()
  const thirtyDaysAgo = new Date()
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

  const [leads, allSignals, recentLeads, contactedActions] = await Promise.all([
    prisma.lead.findMany({
      where: { workspace_id: workspaceId },
      select: { id: true, industry: true, country: true, icp_score: true, status: true },
    }),
    prisma.signal.findMany({
      where: { lead: { workspace_id: workspaceId } },
      select: { type: true, lead: { select: { company_name: true, icp_score: true } } },
    }),
    prisma.lead.findMany({
      where: { workspace_id: workspaceId, created_at: { gte: thirtyDaysAgo } },
      select: { created_at: true },
    }),
    prisma.leadAction.findMany({
      where: {
        type: 'CONTACTED',
        created_at: { gte: thirtyDaysAgo },
        lead: { workspace_id: workspaceId },
      },
      select: { created_at: true },
    }),
  ])

  // KPIs
  const scoredLeads = leads.filter((l) => l.icp_score !== null)
  const kpis = {
    totalOpportunities: leads.filter((l) => l.status === 'discovered').length,
    inProgress: leads.filter((l) => ['contacted', 'following_up'].includes(l.status)).length,
    avgIcpScore:
      scoredLeads.length > 0
        ? Math.round(scoredLeads.reduce((s, l) => s + (l.icp_score ?? 0), 0) / scoredLeads.length)
        : 0,
    totalSignals: allSignals.length,
  }

  // bySector
  const sectorMap: Record<string, { count: number; scores: number[] }> = {}
  for (const l of leads) {
    const key = l.industry ?? 'Non défini'
    if (!sectorMap[key]) sectorMap[key] = { count: 0, scores: [] }
    sectorMap[key].count++
    if (l.icp_score !== null) sectorMap[key].scores.push(l.icp_score)
  }
  const bySector = Object.entries(sectorMap)
    .map(([industry, { count, scores }]) => ({
      industry,
      count,
      avgScore:
        scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0,
    }))
    .sort((a, b) => b.count - a.count)

  // byCountry
  const countryMap: Record<string, number> = {}
  for (const l of leads) {
    const key = l.country ?? 'Inconnu'
    countryMap[key] = (countryMap[key] ?? 0) + 1
  }
  const sortedCountries = Object.entries(countryMap).sort((a, b) => b[1] - a[1])
  const top6 = sortedCountries.slice(0, 6)
  const othersCount = sortedCountries.slice(6).reduce((s, [, c]) => s + c, 0)
  const byCountry = [
    ...top6.map(([country, count]) => ({ country, count })),
    ...(othersCount > 0 ? [{ country: 'Autres', count: othersCount }] : []),
  ]

  // bySignalType
  const signalMap: Record<
    string,
    { count: number; leads: { company_name: string; icp_score: number | null }[] }
  > = {}
  for (const s of allSignals) {
    if (!signalMap[s.type]) signalMap[s.type] = { count: 0, leads: [] }
    signalMap[s.type].count++
    signalMap[s.type].leads.push(s.lead)
  }
  const bySignalType = Object.entries(signalMap).map(([type, { count, leads: sLeads }]) => {
    const topLeads = sLeads
      .filter((l) => l.icp_score !== null)
      .sort((a, b) => (b.icp_score ?? 0) - (a.icp_score ?? 0))
      .slice(0, 3)
    return { type, count, topLeads }
  })

  // Timeline
  const dateLabels: string[] = []
  for (let i = 29; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    dateLabels.push(d.toISOString().slice(0, 10))
  }
  const discoveredByDay: Record<string, number> = {}
  const contactedByDay: Record<string, number> = {}
  for (const d of dateLabels) {
    discoveredByDay[d] = 0
    contactedByDay[d] = 0
  }
  for (const l of recentLeads) {
    const d = l.created_at.toISOString().slice(0, 10)
    if (d in discoveredByDay) discoveredByDay[d]++
  }
  for (const a of contactedActions) {
    const d = a.created_at.toISOString().slice(0, 10)
    if (d in contactedByDay) contactedByDay[d]++
  }
  const timeline = dateLabels.map((date) => ({
    date: date.slice(5),
    discovered: discoveredByDay[date],
    contacted: contactedByDay[date],
  }))

  const chartData: MarketMapData = { bySector, byCountry, bySignalType, timeline }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader
        title="Market Map"
        subtitle={`Données au ${new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}`}
      >
        <PrintButton />
      </PageHeader>

      <div className="max-w-6xl mx-auto px-8 py-8 space-y-6">
        {leads.length === 0 && (
          <div className="flex flex-col items-center justify-center py-16 text-center">
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 mb-5">
              <svg
                className="w-10 h-10 text-[var(--text-tertiary)]"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z"
                />
              </svg>
            </div>
            <h3 className="text-sm font-medium text-[var(--text-content)]">
              Aucune donnée disponible
            </h3>
            <p className="text-xs text-[var(--text-tertiary)] mt-1.5 max-w-[320px]">
              Commencez par découvrir des leads via la Découverte IA ou la Recherche LinkedIn pour
              alimenter votre Market Map.
            </p>
            <a
              href="/discovery"
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] shadow-[0_4px_12px_rgba(139,92,246,0.25)] transition"
            >
              Découverte IA
            </a>
          </div>
        )}

        {leads.length > 0 && (
          <>
            {/* KPI cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <KpiCard
                label="Opportunités"
                value={kpis.totalOpportunities}
                sub="à découvrir"
                color="text-[var(--indigo-text)]"
              />
              <KpiCard
                label="En cours"
                value={kpis.inProgress}
                sub="contactés + suivi"
                color="text-[var(--emerald-text)]"
              />
              <KpiCard
                label="Score ICP moy."
                value={kpis.avgIcpScore}
                sub="sur 100"
                color="text-[var(--amber-text)]"
              />
              <KpiCard
                label="Signaux"
                value={kpis.totalSignals}
                sub="détectés"
                color="text-purple-400"
              />
            </div>

            <MarketMapCharts data={chartData} />

            <div className="text-center">
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-color)] px-4 py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-input)] transition"
              >
                ← Retour au Dashboard
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  )
}
