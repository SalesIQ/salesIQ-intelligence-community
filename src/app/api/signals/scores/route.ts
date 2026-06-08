import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

// GET — ranking of companies by intent score
export async function GET(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { searchParams } = new URL(req.url)

    const minScore = parseInt(searchParams.get('minScore') || '0', 10) || 0
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('pageSize') || '20', 10) || 20),
    )

    const where = {
      workspaceId,
      ...(minScore > 0 ? { intentScore: { gte: minScore } } : {}),
    }

    const [total, scores] = await Promise.all([
      prisma.companySignalScore.count({ where }),
      prisma.companySignalScore.findMany({
        where,
        orderBy: { intentScore: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])

    // Join GlobalCompany inline
    const companyIds = [...new Set(scores.map((s) => s.globalCompanyId))]
    const companies = companyIds.length
      ? await prisma.globalCompany.findMany({
          where: { id: { in: companyIds } },
          select: {
            id: true,
            name: true,
            domain: true,
            country: true,
            industry: true,
            employeeRange: true,
          },
        })
      : []
    const companyMap = new Map(companies.map((c) => [c.id, c]))

    const enriched = scores.map((s) => ({
      ...s,
      globalCompany: companyMap.get(s.globalCompanyId) ?? null,
    }))

    return NextResponse.json({
      success: true,
      scores: enriched,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    })
  } catch (error) {
    logError('signal-scores', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
