import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireWorkspaceId } from '@/lib/auth'
import { logError } from '@/lib/logger'

// PATCH — update contact fields (name, email, phone, job_title, linkedin_url)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { id } = await params
    const body = await req.json()

    const allowedFields = [
      'full_name',
      'first_name',
      'last_name',
      'email',
      'phone',
      'job_title',
      'linkedin_url',
      'company_name',
    ]
    const data: Record<string, string | null> = {}

    for (const key of allowedFields) {
      if (key in body) {
        data[key] = body[key] || null
      }
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json(
        { success: false, error: 'Aucun champ à mettre à jour' },
        { status: 400 },
      )
    }

    const contact = await prisma.contact.update({
      where: { id },
      data,
    })

    return NextResponse.json({ success: true, contact })
  } catch (error) {
    logError('contact-update', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}
