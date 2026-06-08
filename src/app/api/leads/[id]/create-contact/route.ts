import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

// POST — create a new contact for a lead (and optionally set as primary)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params
    const { full_name, job_title, email, phone, linkedin_url, setPrimary } = await req.json()

    const lead = await prisma.lead.findUnique({
      where: { id },
      select: { company_name: true, workspace_id: true, phone: true, email: true },
    })
    if (!lead) {
      return NextResponse.json({ success: false, error: 'Entreprise introuvable' }, { status: 404 })
    }

    // Check for duplicates by name, email or LinkedIn URL
    const existingContacts = await prisma.contact.findMany({
      where: { lead_id: id },
      select: { id: true, full_name: true, email: true, linkedin_url: true },
    })

    const nameLower = (full_name || '').toLowerCase().trim()
    const emailLower = (email || '').toLowerCase().trim()
    const linkedinClean = (linkedin_url || '').split('?')[0].toLowerCase()

    const duplicate = existingContacts.find((c) => {
      if (emailLower && c.email?.toLowerCase() === emailLower) return true
      if (linkedinClean && c.linkedin_url?.split('?')[0].toLowerCase() === linkedinClean)
        return true
      if (nameLower && (c.full_name || '').toLowerCase().trim() === nameLower) return true
      return false
    })

    if (duplicate) {
      return NextResponse.json(
        {
          success: false,
          error: 'Un contact avec ce nom, email ou LinkedIn existe déjà',
          existingContactId: duplicate.id,
        },
        { status: 409 },
      )
    }

    const contact = await prisma.contact.create({
      data: {
        lead_id: id,
        workspace_id: lead.workspace_id,
        full_name: full_name || null,
        first_name: full_name?.split(' ')[0] || null,
        last_name: full_name?.split(' ').slice(1).join(' ') || null,
        job_title: job_title || null,
        email: email || lead.email || null,
        phone: phone || lead.phone || null,
        linkedin_url: linkedin_url || null,
        company_name: lead.company_name,
      },
    })

    // Set as primary contact if requested (default true for backward compat)
    if (setPrimary !== false) {
      await prisma.lead.update({
        where: { id },
        data: { primary_contact_id: contact.id },
      })
    }

    return NextResponse.json({ success: true, contact })
  } catch (error) {
    logError('create-contact', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
