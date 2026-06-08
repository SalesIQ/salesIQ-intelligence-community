import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

// GET — detail of a single global company
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ companyId: string }> },
) {
  try {
    const { companyId } = await params
    await requireWorkspaceId()

    const company = await prisma.globalCompany.findUnique({
      where: { id: companyId },
    })
    if (!company) {
      return NextResponse.json({ success: false, error: 'Entreprise introuvable' }, { status: 404 })
    }
    return NextResponse.json({ success: true, company })
  } catch (error) {
    logError('global-company-get', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
