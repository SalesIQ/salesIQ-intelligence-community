import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { z } from 'zod'

const addContactsSchema = z.object({
  contactIds: z.array(z.string()).min(1, 'Au moins un contact requis'),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const workspaceId = await requireWorkspaceId()
    const { id } = await params
    const raw = await req.json()
    const parsed = addContactsSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 },
      )
    }

    // Verify the cadence belongs to the workspace
    const cadence = await prisma.cadence.findFirst({
      where: { id, workspace_id: workspaceId },
      select: { id: true },
    })
    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    // Fetch contacts (filtered by workspace)
    const contacts = await prisma.contact.findMany({
      where: { id: { in: parsed.data.contactIds }, workspace_id: workspaceId },
      select: { id: true, lead_id: true },
    })
    if (contacts.length === 0) {
      return NextResponse.json({ success: false, error: 'Aucun contact valide' }, { status: 400 })
    }

    // Check existing CadenceContact entries to skip duplicates
    const existing = await prisma.cadenceContact.findMany({
      where: { cadence_id: id, contact_id: { in: contacts.map((c) => c.id) } },
      select: { contact_id: true },
    })
    const existingIds = new Set(existing.map((e) => e.contact_id))

    const toAdd = contacts.filter((c) => !existingIds.has(c.id))

    if (toAdd.length === 0) {
      return NextResponse.json({ success: true, added: 0, skipped: contacts.length })
    }

    await prisma.cadenceContact.createMany({
      data: toAdd.map((c) => ({
        cadence_id: id,
        contact_id: c.id,
        lead_id: c.lead_id,
        status: 'active',
      })),
    })

    return NextResponse.json({
      success: true,
      added: toAdd.length,
      skipped: contacts.length - toAdd.length,
    })
  } catch {
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
