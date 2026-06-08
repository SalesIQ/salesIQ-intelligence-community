import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const q = req.nextUrl.searchParams.get('q')?.trim()
    if (!q || q.length < 2) {
      return NextResponse.json({ results: [] })
    }

    const search = { contains: q, mode: 'insensitive' as const }

    const [companies, contacts, cadences, deals] = await Promise.all([
      prisma.lead.findMany({
        where: {
          workspace_id: workspaceId,
          crm_status: { not: null },
          OR: [{ company_name: search }, { domain: search }],
        },
        select: { id: true, company_name: true, domain: true, industry: true },
        take: 5,
      }),
      prisma.contact.findMany({
        where: {
          workspace_id: workspaceId,
          OR: [{ full_name: search }, { email: search }, { phone: search }],
        },
        select: {
          id: true,
          full_name: true,
          email: true,
          job_title: true,
          lead_id: true,
          lead: { select: { company_name: true } },
        },
        take: 5,
      }),
      prisma.cadence.findMany({
        where: { workspace_id: workspaceId, name: search },
        select: { id: true, name: true, status: true },
        take: 3,
      }),
      prisma.deal.findMany({
        where: { workspace_id: workspaceId, name: search },
        select: { id: true, name: true, stage: { select: { name: true } } },
        take: 3,
      }),
    ])

    const results = [
      ...companies.map((c) => ({
        type: 'company' as const,
        id: c.id,
        title: c.company_name,
        subtitle: [c.industry, c.domain].filter(Boolean).join(' · ') || null,
        href: `/crm/companies/${c.id}`,
      })),
      ...contacts.map((c) => ({
        type: 'contact' as const,
        id: c.id,
        title: c.full_name || c.email || 'Contact',
        subtitle: [c.job_title, c.lead?.company_name].filter(Boolean).join(' · ') || null,
        href: `/crm/companies/${c.lead_id}?tab=contacts`,
      })),
      ...cadences.map((c) => ({
        type: 'cadence' as const,
        id: c.id,
        title: c.name,
        subtitle: c.status,
        href: `/cadences/${c.id}`,
      })),
      ...deals.map((d) => ({
        type: 'deal' as const,
        id: d.id,
        title: d.name,
        subtitle: d.stage?.name || null,
        href: '/pipeline',
      })),
    ]

    return NextResponse.json({ results })
  } catch {
    return NextResponse.json({ results: [] }, { status: 500 })
  }
}
