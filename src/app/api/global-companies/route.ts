import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import type { Prisma } from '@prisma/client'

// GET — search the shared community base of companies
// Auth required but NOT filtered by workspaceId (GlobalCompany is shared)
export async function GET(req: NextRequest) {
  try {
    await requireWorkspaceId()
    const { searchParams } = new URL(req.url)

    const q = searchParams.get('q')?.trim() || undefined
    const country = searchParams.get('country')?.trim() || undefined
    const industry = searchParams.get('industry')?.trim() || undefined
    const employeeRange = searchParams.get('employeeRange')?.trim() || undefined

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('pageSize') || '20', 10) || 20),
    )

    const where: Prisma.GlobalCompanyWhereInput = {
      status: 'ACTIVE',
      ...(country ? { country } : {}),
      ...(industry ? { industry } : {}),
      ...(employeeRange ? { employeeRange } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { legalName: { contains: q, mode: 'insensitive' } },
              { domain: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const [total, companies] = await Promise.all([
      prisma.globalCompany.count({ where }),
      prisma.globalCompany.findMany({
        where,
        orderBy: [{ dataQuality: 'desc' }, { name: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])

    return NextResponse.json({
      success: true,
      companies,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    })
  } catch (error) {
    logError('global-companies-search', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
