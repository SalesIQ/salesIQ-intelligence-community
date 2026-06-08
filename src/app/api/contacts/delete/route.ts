import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

/**
 * POST — Delete one or multiple contacts.
 * Body: { ids: string[] }
 * Also clears primary_contact_id on any lead referencing these contacts.
 */
export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { ids } = await req.json()

    if (!ids || !Array.isArray(ids) || ids.length === 0) {
      return NextResponse.json({ success: false, error: 'ids requis' }, { status: 400 })
    }

    // Clear primary_contact_id on leads that reference these contacts
    await prisma.lead.updateMany({
      where: { primary_contact_id: { in: ids }, workspace_id: workspaceId },
      data: { primary_contact_id: null },
    })

    const deleted = await prisma.contact.deleteMany({
      where: { id: { in: ids }, workspace_id: workspaceId },
    })

    return NextResponse.json({ success: true, deleted: deleted.count })
  } catch (error) {
    logError('contacts-delete', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
