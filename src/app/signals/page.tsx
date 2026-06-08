import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { SIGNAL_RULE_TEMPLATES } from '@/lib/signals/templates'
import SignalsClient from './SignalsClient'

export const dynamic = 'force-dynamic'

export default async function SignalsPage() {
  const workspaceId = await requireWorkspaceId()

  const [signals, rules, signalsCount, rulesCount, tendersCount] = await Promise.all([
    prisma.detectedSignal.findMany({
      where: { workspaceId },
      orderBy: { detectedAt: 'desc' },
      take: 20,
    }),
    prisma.signalRule.findMany({
      where: { workspaceId },
      orderBy: { createdAt: 'desc' },
      include: { _count: { select: { detectedSignals: true } } },
    }),
    prisma.detectedSignal.count({ where: { workspaceId, status: 'NEW' } }),
    prisma.signalRule.count({ where: { workspaceId, isActive: true } }),
    prisma.publicTender.count({
      where: {
        status: 'OPEN',
        publishedAt: { gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
    }),
  ])

  // Enrich signals with globalCompany inline
  const companyIds = [
    ...new Set(signals.map((s) => s.globalCompanyId).filter((id): id is string => !!id)),
  ]
  const companies = companyIds.length
    ? await prisma.globalCompany.findMany({
        where: { id: { in: companyIds } },
        select: { id: true, name: true, domain: true, country: true, industry: true },
      })
    : []
  const companyMap = new Map(companies.map((c) => [c.id, c]))

  const enrichedSignals = signals.map((s) => ({
    ...s,
    detectedAt: s.detectedAt.toISOString(),
    globalCompany: s.globalCompanyId ? (companyMap.get(s.globalCompanyId) ?? null) : null,
  }))

  const serializedRules = rules.map((r) => ({
    ...r,
    parameters: r.parameters as Record<string, unknown>,
    lastRunAt: r.lastRunAt?.toISOString() ?? null,
    nextRunAt: r.nextRunAt.toISOString(),
    createdAt: r.createdAt.toISOString(),
  }))

  return (
    <SignalsClient
      initialSignals={enrichedSignals as unknown as import('./types').DetectedSignalItem[]}
      initialRules={serializedRules as unknown as import('./types').SignalRuleItem[]}
      templates={SIGNAL_RULE_TEMPLATES as unknown as import('./types').SignalRuleTemplate[]}
      counts={{
        newSignals: signalsCount,
        activeRules: rulesCount,
        openTenders: tendersCount,
      }}
    />
  )
}
