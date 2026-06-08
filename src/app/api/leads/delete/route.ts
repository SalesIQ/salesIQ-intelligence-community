import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

/**
 * POST — Delete one or multiple leads (companies) and their related data.
 * Body: { ids: string[] }
 * Signals, contacts, actions cascade automatically.
 * Deals and call sessions are set to null (preserved).
 */
export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { ids } = await req.json()

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ success: false, error: 'ids requis' }, { status: 400 })
    }

    const deleted = await prisma.lead.deleteMany({
      where: { id: { in: ids }, workspace_id: workspaceId },
    })

    return NextResponse.json({ success: true, deleted: deleted.count })
  } catch (error) {
    logError('leads-delete', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
