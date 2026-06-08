import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

export const revalidate = 300 // 5 minutes

export async function GET() {
  try {
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    // Resolve workspace
    const workspaceId = await requireWorkspaceId()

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
        where: {
          workspace_id: workspaceId,
          created_at: { gte: thirtyDaysAgo },
        },
        select: { created_at: true, status: true },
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

    // By sector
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

    // By country
    const countryMap: Record<string, number> = {}
    for (const l of leads) {
      const key = l.country ?? 'Inconnu'
      countryMap[key] = (countryMap[key] ?? 0) + 1
    }
    const sorted = Object.entries(countryMap).sort((a, b) => b[1] - a[1])
    const top6 = sorted.slice(0, 6)
    const othersCount = sorted.slice(6).reduce((s, [, c]) => s + c, 0)
    const byCountry = [
      ...top6.map(([country, count]) => ({ country, count })),
      ...(othersCount > 0 ? [{ country: 'Autres', count: othersCount }] : []),
    ]

    // By signal type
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

    // Timeline — last 30 days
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
      date: date.slice(5), // MM-DD for display
      discovered: discoveredByDay[date],
      contacted: contactedByDay[date],
    }))

    return NextResponse.json({ kpis, bySector, byCountry, bySignalType, timeline })
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Erreur inconnue'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
