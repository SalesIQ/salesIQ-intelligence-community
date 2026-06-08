import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'

export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const profile = await prisma.workspaceProfile.findFirst({
      where: { workspace_id: workspaceId },
      include: { products: { where: { is_active: true }, orderBy: { created_at: 'desc' } } },
    })
    return NextResponse.json({ products: profile?.products || [] })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const workspaceId = await requireWorkspaceId()
    const body = await req.json()

    let profile = await prisma.workspaceProfile.findFirst({ where: { workspace_id: workspaceId } })
    if (!profile) {
      profile = await prisma.workspaceProfile.create({ data: { workspace_id: workspaceId } })
    }

    const product = await prisma.product.create({
      data: {
        profile_id: profile.id,
        workspace_id: workspaceId,
        type: body.type || 'product',
        name: body.name,
        description: body.description || null,
        target_audience: body.target_audience || null,
        key_benefits: body.key_benefits || null,
        use_cases: body.use_cases || null,
      },
    })
    return NextResponse.json({ product })
  } catch {
    return NextResponse.json({ error: 'Erreur serveur' }, { status: 500 })
  }
}
