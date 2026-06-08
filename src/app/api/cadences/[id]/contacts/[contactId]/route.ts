import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

/**
 * DELETE — Remove a contact from a cadence.
 */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; contactId: string }> },
) {
  try {
    await requireWorkspaceId()
    const { id, contactId } = await params

    await prisma.cadenceContact.delete({
      where: { id: contactId },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('cadence-remove-contact', error)
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
