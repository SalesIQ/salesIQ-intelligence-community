import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

// PUT — set or update the primary contact for a lead
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params
    const { contactId } = await req.json()

    if (!contactId) {
      return NextResponse.json({ success: false, error: 'contactId requis' }, { status: 400 })
    }

    // Verify contact belongs to this lead
    const contact = await prisma.contact.findFirst({
      where: { id: contactId, lead_id: id },
    })

    if (!contact) {
      return NextResponse.json(
        { success: false, error: 'Contact introuvable pour cette entreprise' },
        { status: 404 },
      )
    }

    await prisma.lead.update({
      where: { id },
      data: { primary_contact_id: contactId },
    })

    return NextResponse.json({ success: true, contact })
  } catch (error) {
    logError('set-primary-contact', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

// DELETE — remove the primary contact
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params

    await prisma.lead.update({
      where: { id },
      data: { primary_contact_id: null },
    })

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('remove-primary-contact', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
