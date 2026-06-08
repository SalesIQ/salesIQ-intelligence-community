import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/auth'

/**
 * POST /api/admin/cleanup-discovery
 *
 * One-shot cleanup: delete old DISCOVERY leads with crm_status=null.
 * These are orphan results from the old web search that were never added to CRM.
 * Safe to delete — they have no contacts, deals, or cadences attached.
 */
export async function POST() {
  try {
    await requireUser()

    // Count first
    const count = await prisma.lead.count({
      where: { source: 'DISCOVERY', crm_status: null },
    })

    if (count === 0) {
      return NextResponse.json({ success: true, deleted: 0, message: 'Aucun lead orphelin' })
    }

    // Delete signals attached to these leads first
    const orphanIds = await prisma.lead.findMany({
      where: { source: 'DISCOVERY', crm_status: null },
      select: { id: true },
    })
    const ids = orphanIds.map((l) => l.id)

    await prisma.signal.deleteMany({ where: { lead_id: { in: ids } } })
    await prisma.leadAction.deleteMany({ where: { lead_id: { in: ids } } })

    const result = await prisma.lead.deleteMany({
      where: { source: 'DISCOVERY', crm_status: null },
    })

    return NextResponse.json({
      success: true,
      deleted: result.count,
      message: `${result.count} leads orphelins supprimes`,
    })
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}
