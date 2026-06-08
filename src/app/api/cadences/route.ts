import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { requireWorkspaceId, requireUser } from '@/lib/auth'
import { z } from 'zod'

// GET — list all cadences
export async function GET() {
  try {
    const workspaceId = await requireWorkspaceId()
    const cadences = await prisma.cadence.findMany({
      where: { workspace_id: workspaceId },
      orderBy: { created_at: 'desc' },
      include: {
        _count: { select: { contacts: true, steps: true } },
      },
    })
    return NextResponse.json({ success: true, cadences })
  } catch (error) {
    logError('cadences-list', error)
    return NextResponse.json({ success: false, error: 'Erreur serveur' }, { status: 500 })
  }
}

// Validate contact has required data for the cadence type
function validateContact(
  contact: {
    id: string
    full_name: string | null
    email: string | null
    linkedin_url: string | null
    company_name: string | null
  },
  cadenceType: string,
): string[] {
  const issues: string[] = []

  if (cadenceType === 'linkedin_only' || cadenceType === 'mix') {
    if (!contact.linkedin_url) issues.push('LinkedIn URL manquante')
  }

  if (cadenceType === 'email_only' || cadenceType === 'mix') {
    if (!contact.email) issues.push('Email manquant')
  }

  return issues
}

// POST — create a new cadence with selected contacts (validated)
const cadenceSchema = z.object({
  name: z.string().min(1, 'Nom requis').max(255),
  type: z.enum(['email_only', 'linkedin_only', 'mix']),
  mode: z.string().max(50).nullish(),
  guidelines: z.string().max(5000).nullish(),
  manualSteps: z
    .array(
      z.object({
        channel: z.string(),
        delay_days: z.number(),
        subject: z.string().nullish(),
        message: z.string().nullish(),
      }),
    )
    .nullish(),
  contactIds: z.array(z.string()).min(1, 'Au moins un contact requis'),
  status: z.string().nullish(),
})

export async function POST(req: NextRequest) {
  try {
    const { userId, workspaceId } = await requireUser()
    const raw = await req.json()
    const parsed = cadenceSchema.safeParse(raw)
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: parsed.error.issues[0].message },
        { status: 400 },
      )
    }
    const {
      name,
      type,
      mode,
      guidelines,
      manualSteps,
      contactIds,
      status: requestedStatus,
    } = parsed.data

    // Fetch contacts with details for validation
    const contacts = await prisma.contact.findMany({
      where: { id: { in: contactIds } },
      select: {
        id: true,
        lead_id: true,
        full_name: true,
        email: true,
        linkedin_url: true,
        company_name: true,
      },
    })

    // If status is 'enriching', skip validation — contacts will be enriched first
    const skipValidation = requestedStatus === 'enriching'

    // Validate each contact
    const included: typeof contacts = []
    const excluded: {
      contactId: string
      fullName: string
      companyName: string
      reasons: string[]
    }[] = []

    for (const contact of contacts) {
      if (skipValidation) {
        included.push(contact)
      } else {
        const issues = validateContact(contact, type)
        if (issues.length > 0) {
          excluded.push({
            contactId: contact.id,
            fullName: contact.full_name || '—',
            companyName: contact.company_name || '—',
            reasons: issues,
          })
        } else {
          included.push(contact)
        }
      }
    }

    if (included.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: 'Aucun contact valide pour ce type de cadence',
          excluded,
        },
        { status: 400 },
      )
    }

    const initialStatus =
      requestedStatus === 'enriching' ? 'enriching' : mode === 'manual' ? 'ready' : 'draft'

    const cadence = await prisma.cadence.create({
      data: {
        workspace_id: workspaceId,
        created_by: userId,
        name,
        type,
        mode: mode || 'auto',
        guidelines: guidelines || null,
        status: initialStatus,
        excluded_contacts: excluded.length > 0 ? excluded : undefined,
        contacts: {
          create: included.map((c) => ({
            contact_id: c.id,
            lead_id: c.lead_id,
          })),
        },
      },
      include: {
        contacts: { include: { contact: true } },
      },
    })

    // For manual mode, save the steps directly (no AI generation needed)
    if (mode === 'manual' && manualSteps && manualSteps.length > 0) {
      const delayMap: Record<string, number[]> = {
        email_only: [0, 3, 5, 7],
        linkedin_only: [0, 2, 5],
        mix: [0, 1, 3, 5, 8],
      }
      const delays = delayMap[type] || delayMap.mix

      for (let i = 0; i < manualSteps.length; i++) {
        const s = manualSteps[i]
        await prisma.cadenceStep.create({
          data: {
            cadence_id: cadence.id,
            step_number: i + 1,
            channel: s.channel,
            delay_days: delays[i] || 0,
            subject: s.subject || null,
            message: s.message || '',
          },
        })
      }
    }

    return NextResponse.json({
      success: true,
      cadence,
      included: included.length,
      excluded: excluded.length,
      excludedContacts: excluded,
    })
  } catch (error) {
    logError('cadences-create', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
