import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { DAILY_LIMITS } from '@/lib/unipile'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'

// Working hours: 8h-18h (600 minutes window)
const WORK_START_HOUR = 8
const WORK_END_HOUR = 18
const WORK_MINUTES = (WORK_END_HOUR - WORK_START_HOUR) * 60 // 600

/**
 * Generate random time slots spread across working hours for a given day.
 * Each slot is at least `minGapMinutes` apart from the others.
 * Returns sorted Date[] with times between 8h and 18h.
 */
function generateTimeSlots(day: Date, count: number, minGapMinutes: number = 15): Date[] {
  if (count === 0) return []

  // Generate random minutes within the work window, ensuring minimum gap
  const slots: number[] = []
  const maxAttempts = count * 50

  for (let attempt = 0; attempt < maxAttempts && slots.length < count; attempt++) {
    const minute = Math.floor(Math.random() * WORK_MINUTES)
    // Check minimum gap with existing slots
    const tooClose = slots.some((s) => Math.abs(s - minute) < minGapMinutes)
    if (!tooClose) {
      slots.push(minute)
    }
  }

  // If we couldn't find enough non-overlapping slots, fill evenly
  if (slots.length < count) {
    const gap = Math.floor(WORK_MINUTES / count)
    for (let i = slots.length; i < count; i++) {
      // Add some jitter (±5 min) to evenly spaced slots
      const base = gap * i
      const jitter = Math.floor(Math.random() * 10) - 5
      slots.push(Math.max(0, Math.min(WORK_MINUTES - 1, base + jitter)))
    }
  }

  slots.sort((a, b) => a - b)

  return slots.slice(0, count).map((minuteOffset) => {
    const d = new Date(day)
    d.setHours(WORK_START_HOUR, 0, 0, 0)
    d.setMinutes(d.getMinutes() + minuteOffset)
    return d
  })
}

/**
 * POST — Launch a cadence.
 * Creates CadenceExecution rows with precise scheduled times
 * spread across working hours, respecting daily limits.
 */
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const workspaceId = await requireWorkspaceId()

    const trialGate = await assertWorkspaceActive(workspaceId)
    if (trialGate) return trialGate

    const cadence = await prisma.cadence.findFirst({
      where: { id, workspace_id: workspaceId },
      include: {
        contacts: { select: { contact_id: true } },
        steps: { orderBy: { step_number: 'asc' } },
      },
    })

    if (!cadence) {
      return NextResponse.json({ success: false, error: 'Cadence introuvable' }, { status: 404 })
    }

    if (cadence.status !== 'ready') {
      return NextResponse.json(
        { success: false, error: 'La cadence doit être prête (statut "ready") pour être lancée' },
        { status: 400 },
      )
    }

    if (cadence.steps.length === 0) {
      return NextResponse.json(
        { success: false, error: "Aucune étape — génère les messages d'abord" },
        { status: 400 },
      )
    }

    // Check if this cadence uses LinkedIn
    const usesLinkedIn = cadence.type === 'linkedin_only' || cadence.type === 'mix'

    if (usesLinkedIn) {
      // Block if another active cadence also uses LinkedIn
      const activeLinkedInCadence = await prisma.cadence.findFirst({
        where: {
          id: { not: id },
          status: { in: ['active', 'paused'] },
          type: { in: ['linkedin_only', 'mix'] },
        },
        select: { id: true, name: true },
      })

      if (activeLinkedInCadence) {
        return NextResponse.json(
          {
            success: false,
            error: `La cadence "${activeLinkedInCadence.name}" utilise déjà LinkedIn. Termine-la ou arrête-la avant d'en lancer une nouvelle.`,
          },
          { status: 409 },
        )
      }
    }

    const now = new Date()
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())

    // ── Group all executions by (day, channel) ────────────────────────────
    // So we can spread each channel's sends across that day's working hours
    const execsByDayChannel: Record<
      string,
      {
        cadence_id: string
        contact_id: string
        step_id: string
        channel: string
        dayOffset: number
      }[]
    > = {}

    for (const cc of cadence.contacts) {
      const contactSteps = cadence.steps.filter((s) => s.contact_id === cc.contact_id)
      const stepsToUse = contactSteps.length > 0 ? contactSteps : cadence.steps

      // Cumulate delay_days: each step's delay is relative to the previous step
      let cumulativeDay = 0
      for (const step of stepsToUse) {
        cumulativeDay += step.delay_days
        const key = `${cumulativeDay}__${step.channel}`
        if (!execsByDayChannel[key]) execsByDayChannel[key] = []
        execsByDayChannel[key].push({
          cadence_id: id,
          contact_id: cc.contact_id,
          step_id: step.id,
          channel: step.channel,
          dayOffset: cumulativeDay,
        })
      }
    }

    // ── For each (day, channel) group, generate spread-out time slots ─────
    const allExecutions: {
      cadence_id: string
      contact_id: string
      step_id: string
      scheduled_at: Date
    }[] = []

    for (const key of Object.keys(execsByDayChannel)) {
      const group = execsByDayChannel[key]
      const channel = group[0].channel
      const dayOffset = group[0].dayOffset

      const day = new Date(today)
      day.setDate(day.getDate() + dayOffset)

      // Skip weekends — push to next Monday
      while (day.getDay() === 0 || day.getDay() === 6) {
        day.setDate(day.getDate() + 1)
      }

      // Respect daily limit: if more contacts than daily limit,
      // overflow to the next working day
      const dailyLimit = DAILY_LIMITS[channel as keyof typeof DAILY_LIMITS] || 50
      const batches: (typeof group)[] = []
      for (let i = 0; i < group.length; i += dailyLimit) {
        batches.push(group.slice(i, i + dailyLimit))
      }

      for (let batchIdx = 0; batchIdx < batches.length; batchIdx++) {
        const batch = batches[batchIdx]
        const batchDay = new Date(day)
        batchDay.setDate(batchDay.getDate() + batchIdx)

        // Skip weekends for overflow batches
        while (batchDay.getDay() === 0 || batchDay.getDay() === 6) {
          batchDay.setDate(batchDay.getDate() + 1)
        }

        // Min gap: invitations 20min, messages 12min, emails 8min
        const minGap = channel === 'linkedin_invite' ? 20 : channel === 'linkedin_message' ? 12 : 8

        const slots = generateTimeSlots(batchDay, batch.length, minGap)

        // Shuffle batch to randomize which contact gets which slot
        const shuffled = [...batch].sort(() => Math.random() - 0.5)

        for (let i = 0; i < shuffled.length; i++) {
          allExecutions.push({
            cadence_id: shuffled[i].cadence_id,
            contact_id: shuffled[i].contact_id,
            step_id: shuffled[i].step_id,
            scheduled_at: slots[i] || slots[slots.length - 1], // fallback
          })
        }
      }
    }

    // Delete any existing executions (in case of re-launch)
    await prisma.cadenceExecution.deleteMany({ where: { cadence_id: id } })

    // Create all executions
    await prisma.cadenceExecution.createMany({ data: allExecutions })

    // Update cadence status
    await prisma.cadence.update({
      where: { id },
      data: { status: 'active', started_at: now },
    })

    return NextResponse.json({
      success: true,
      executionsCreated: allExecutions.length,
      contactsCount: cadence.contacts.length,
    })
  } catch (error) {
    logError('cadence-launch', error)
    const message = error instanceof Error ? error.message : 'Erreur serveur'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
