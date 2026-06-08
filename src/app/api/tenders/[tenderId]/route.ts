import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

// GET — detail of a single public tender
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ tenderId: string }> },
) {
  try {
    const { tenderId } = await params
    await requireWorkspaceId()

    const tender = await prisma.publicTender.findUnique({
      where: { id: tenderId },
    })
    if (!tender) {
      return NextResponse.json({ success: false, error: 'Tender introuvable' }, { status: 404 })
    }
    return NextResponse.json({ success: true, tender })
  } catch (error) {
    logError('tender-get', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
