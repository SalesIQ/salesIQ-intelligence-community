import { NextResponse } from 'next/server'
import { requireWorkspaceId } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { LeadSource } from '@prisma/client'

export async function GET() {
  try {
    await requireWorkspaceId()

    const [allLeads, crmLeads, discoveryLeads, pipelineLeads, allSignals, lastFiveLeads] =
      await Promise.all([
        prisma.lead.count(),
        prisma.lead.count({ where: { source: LeadSource.CRM } }),
        prisma.lead.count({ where: { source: LeadSource.DISCOVERY } }),
        prisma.lead.count({ where: { source: LeadSource.PIPELINE } }),
        prisma.signal.count(),
        prisma.lead.findMany({
          orderBy: { created_at: 'desc' },
          take: 5,
          select: {
            id: true,
            company_name: true,
            source: true,
            created_at: true,
            signals: { select: { type: true } },
          },
        }),
      ])

    return NextResponse.json({
      leads: { total: allLeads, CRM: crmLeads, DISCOVERY: discoveryLeads, PIPELINE: pipelineLeads },
      signals: { total: allSignals },
      recentLeads: lastFiveLeads.map((l) => ({
        id: l.id,
        company: l.company_name,
        source: l.source,
        created_at: l.created_at,
        signalTypes: l.signals.map((s) => s.type),
      })),
    })
  } catch (error) {
    if (error instanceof Error && error.message === 'Unauthorized') {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
