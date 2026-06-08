import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import type { DetectedSignalType, SignalStatus } from '@prisma/client'

const VALID_STATUSES: SignalStatus[] = [
  'NEW',
  'PENDING_RESOLUTION',
  'RESOLVED',
  'ACTED_ON',
  'DISMISSED',
]
const VALID_TYPES: DetectedSignalType[] = [
  'FUNDING',
  'HIRING_KEY_ROLE',
  'NEW_EXECUTIVE',
  'EXPANSION_SIGNAL',
  'MERGER_ACQUISITION',
  'JOB_CHANGE',
  'CUSTOM',
  'PUBLIC_TENDER',
  'DATA_BREACH',
  'REGULATORY_SANCTION',
  'PROFIT_WARNING',
  'PARTNERSHIP',
]

// GET — paginated feed of detected signals for the current workspace
export async function GET(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { searchParams } = new URL(req.url)

    const statusParam = searchParams.get('status')
    const statusFilter = statusParam
      ? (statusParam
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => VALID_STATUSES.includes(s as SignalStatus)) as SignalStatus[])
      : undefined

    const typeParam = searchParams.get('signalType')
    const typeFilter =
      typeParam && VALID_TYPES.includes(typeParam as DetectedSignalType)
        ? (typeParam as DetectedSignalType)
        : undefined

    const globalCompanyId = searchParams.get('globalCompanyId') || undefined

    const excludeTypeParam = searchParams.get('excludeType')
    const excludeType =
      excludeTypeParam && VALID_TYPES.includes(excludeTypeParam as DetectedSignalType)
        ? (excludeTypeParam as DetectedSignalType)
        : undefined

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('pageSize') || '20', 10) || 20),
    )

    // Build signalType filter — typeFilter takes precedence over excludeType
    const signalTypeWhere = typeFilter
      ? { signalType: typeFilter }
      : excludeType
        ? { signalType: { not: excludeType } }
        : {}

    const where = {
      workspaceId,
      ...(statusFilter && statusFilter.length > 0 ? { status: { in: statusFilter } } : {}),
      ...signalTypeWhere,
      ...(globalCompanyId ? { globalCompanyId } : {}),
    }

    const [total, signals] = await Promise.all([
      prisma.detectedSignal.count({ where }),
      prisma.detectedSignal.findMany({
        where,
        orderBy: { detectedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])

    // Join GlobalCompany inline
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

    const enriched = signals.map((s) => ({
      ...s,
      globalCompany: s.globalCompanyId ? (companyMap.get(s.globalCompanyId) ?? null) : null,
    }))

    return NextResponse.json({
      success: true,
      signals: enriched,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    })
  } catch (error) {
    logError('signal-feed', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
