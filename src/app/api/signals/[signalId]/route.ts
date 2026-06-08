import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId } from '@/lib/auth'

const patchSchema = z.object({
  status: z.enum(['ACTED_ON', 'DISMISSED']),
})

// PATCH — user-initiated status change on a detected signal
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ signalId: string }> },
) {
  try {
    const { signalId } = await params
    const workspaceId = await requireWorkspaceId()
    const raw = await req.json()
    const parsed = patchSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 },
      )
    }

    const existing = await prisma.detectedSignal.findFirst({
      where: { id: signalId, workspaceId },
      select: { id: true },
    })
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Signal introuvable' }, { status: 404 })
    }

    const signal = await prisma.detectedSignal.update({
      where: { id: signalId },
      data: { status: parsed.data.status },
    })

    return NextResponse.json({ success: true, signal })
  } catch (error) {
    logError('signal-patch', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
