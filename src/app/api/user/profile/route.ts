import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireUser } from '@/lib/auth'

export async function GET() {
  try {
    const { userId } = await requireUser()
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        signature: true,
        connections: {
          where: { is_active: true },
          select: { id: true, provider: true, email: true, account_id: true, created_at: true },
        },
      },
    })
    return NextResponse.json({ user })
  } catch (error) {
    logError('user-profile-get', error)
    return NextResponse.json(
      { user: null, error: error instanceof Error ? error.message : 'Erreur' },
      { status: 500 },
    )
  }
}

export async function POST(req: NextRequest) {
  try {
    const { userId } = await requireUser()
    const body = await req.json()

    const user = await prisma.user.update({
      where: { id: userId },
      data: {
        full_name: body.full_name !== undefined ? body.full_name : undefined,
        signature: body.signature !== undefined ? body.signature : undefined,
      },
      select: {
        id: true,
        email: true,
        full_name: true,
        role: true,
        signature: true,
      },
    })

    return NextResponse.json({ user })
  } catch (error) {
    logError('user-profile-post', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Erreur' },
      { status: 500 },
    )
  }
}
