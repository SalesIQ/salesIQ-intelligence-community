import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'
import type { Prisma, PublicTenderStatus } from '@prisma/client'

const VALID_STATUSES: PublicTenderStatus[] = ['OPEN', 'CLOSED', 'CANCELLED', 'AWARDED']

/**
 * GET /api/tenders — search the shared public tender base.
 * Auth required (workspaceId) but NOT filtered by it (shared base).
 *
 * Query params:
 *   q             — full-text search on title/description
 *   country       — ISO-2, comma-separated (CH,FR)
 *   canton        — canton or region code, comma-separated
 *   cpv           — CPV code prefix, comma-separated (e.g. "72" matches 72xxxxxx)
 *   status        — comma-separated (default: OPEN)
 *   budgetMin     — min budget
 *   budgetMax     — max budget
 *   deadlineAfter — ISO date (only tenders with deadline >= this)
 *   publishedAfter — ISO date
 *   page, pageSize — pagination (default 1 / 20, max 100)
 */
export async function GET(req: NextRequest) {
  try {
    await requireWorkspaceId()
    const { searchParams } = new URL(req.url)

    const q = searchParams.get('q')?.trim() || undefined
    const countriesRaw = searchParams.get('country')?.trim()
    const cantonsRaw = searchParams.get('canton')?.trim()
    const cpvRaw = searchParams.get('cpv')?.trim()
    const statusRaw = searchParams.get('status')?.trim()
    const budgetMin = parseFloatOrNull(searchParams.get('budgetMin'))
    const budgetMax = parseFloatOrNull(searchParams.get('budgetMax'))
    const deadlineAfter = parseDateOrNull(searchParams.get('deadlineAfter'))
    const publishedAfter = parseDateOrNull(searchParams.get('publishedAfter'))

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1)
    const pageSize = Math.min(
      100,
      Math.max(1, parseInt(searchParams.get('pageSize') || '20', 10) || 20),
    )

    const countries = countriesRaw
      ? countriesRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : []
    const cantons = cantonsRaw
      ? cantonsRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : []
    const cpvs = cpvRaw
      ? cpvRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : []
    const statuses = statusRaw
      ? (statusRaw
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => VALID_STATUSES.includes(s as PublicTenderStatus)) as PublicTenderStatus[])
      : (['OPEN'] as PublicTenderStatus[])

    const where: Prisma.PublicTenderWhereInput = {
      status: statuses.length > 0 ? { in: statuses } : undefined,
      ...(countries.length > 0 ? { buyerCountry: { in: countries } } : {}),
      ...(cantons.length > 0 ? { buyerRegion: { in: cantons } } : {}),
      ...(cpvs.length > 0 ? { cpvCodes: { hasSome: cpvs } } : {}),
      ...(budgetMin !== null ? { budgetMin: { gte: budgetMin } } : {}),
      ...(budgetMax !== null ? { budgetMax: { lte: budgetMax } } : {}),
      ...(deadlineAfter ? { deadline: { gte: deadlineAfter } } : {}),
      ...(publishedAfter ? { publishedAt: { gte: publishedAfter } } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { buyerName: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    }

    const [total, tenders] = await Promise.all([
      prisma.publicTender.count({ where }),
      prisma.publicTender.findMany({
        where,
        orderBy: { publishedAt: 'desc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
    ])

    return NextResponse.json({
      success: true,
      tenders,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    })
  } catch (error) {
    logError('tenders-search', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function parseFloatOrNull(s: string | null): number | null {
  if (!s) return null
  const n = parseFloat(s)
  return isNaN(n) ? null : n
}

function parseDateOrNull(s: string | null): Date | null {
  if (!s) return null
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d
}
