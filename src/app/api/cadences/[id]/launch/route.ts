import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { logError } from '@/lib/logger'
import { DAILY_LIMITS } from '@/lib/unipile'
import { requireWorkspaceId } from '@/lib/auth'
import { assertWorkspaceActive } from '@/lib/billing/trial'

// Working hours expressed in the workspace's display timezone (Europe/Zurich).
// Vercel runs in UTC, so a naive setHours(8) would mean 10h Swiss in summer.
const APP_TZ = 'Europe/Zurich'
const WORK_START_HOUR = 8
const WORK_END_HOUR = 18

/**
 * How many minutes the timezone `tz` is ahead of UTC at the given instant.
 * Positive east of UTC (e.g. +120 for CEST). Handles DST.
 */
function tzOffsetMinutes(instant: Date, tz: string): number {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  })
  const parts: Record<string, string> = {}
  for (const p of dtf.formatToParts(instant)) parts[p.type] = p.value
  const localAsUtcMs = Date.UTC(
    +parts.year,
    +parts.month - 1,
    +parts.day,
    +parts.hour === 24 ? 0 : +parts.hour, // Intl can return "24" at midnight
    +parts.minute,
    +parts.second,
  )
  return Math.round((localAsUtcMs - instant.getTime()) / 60000)
}

/**
 * UTC Date corresponding to `hour:00` local time in `tz` on the calendar day
 * that `day` falls on when interpreted in `tz`.
 */
function zonedHourStart(day: Date, hour: number, tz: string = APP_TZ): Date {
  const dtf = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  const parts: Record<string, string> = {}
  for (const p of dtf.formatToParts(day)) parts[p.type] = p.value
  const approxUtc = new Date(Date.UTC(+parts.year, +parts.month - 1, +parts.day, hour))
  const off = tzOffsetMinutes(approxUtc, tz)
  return new Date(approxUtc.getTime() - off * 60000)
}

/**
 * Generate random time slots within an explicit `[startMs, endMs]` window.
 * Each slot is at least `minGapMinutes` apart. Returns sorted Date[].
 * If the window is empty (start >= end), every slot falls back to startMs.
 */
function generateTimeSlots(
  startMs: number,
  endMs: number,
  count: number,
  minGapMinutes: number = 15,
): Date[] {
  if (count === 0) return []

  const windowMin = Math.max(0, Math.floor((endMs - startMs) / 60000))
  if (windowMin === 0) {
    return Array.from({ length: count }, () => new Date(startMs))
  }

  // Generate random minutes within the window, ensuring minimum gap.
  const slots: number[] = []
  const maxAttempts = count * 50

  for (let attempt = 0; attempt < maxAttempts && slots.length < count; attempt++) {
    const minute = Math.floor(Math.random() * windowMin)
    const tooClose = slots.some((s) => Math.abs(s - minute) < minGapMinutes)
    if (!tooClose) {
      slots.push(minute)
    }
  }

  // If we couldn't find enough non-overlapping slots, fill evenly.
  if (slots.length < count) {
    const gap = Math.max(1, Math.floor(windowMin / count))
    for (let i = slots.length; i < count; i++) {
      const base = gap * i
      const jitter = Math.floor(Math.random() * 10) - 5
      slots.push(Math.max(0, Math.min(windowMin - 1, base + jitter)))
    }
  }

  slots.sort((a, b) => a - b)

  return slots.slice(0, count).map((minute) => new Date(startMs + minute * 60000))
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
    // "Today" anchored to the Zurich calendar date so a launch at 00h30 Swiss
    // (= 22h30 UTC the day before) starts on the day the user sees, not the UTC
    // day. We use noon UTC as a stable day marker — far from any DST or
    // timezone-boundary edge.
    const todayParts: Record<string, string> = {}
    const todayDtf = new Intl.DateTimeFormat('en-CA', {
      timeZone: APP_TZ,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
    for (const p of todayDtf.formatToParts(now)) todayParts[p.type] = p.value
    const today = new Date(Date.UTC(+todayParts.year, +todayParts.month - 1, +todayParts.day, 12))
    // Earliest acceptable scheduled_at — never the past, with a 5-minute buffer
    // so the dispatcher has time to pick it up.
    const earliestMs = now.getTime() + 5 * 60 * 1000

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

        // Work window expressed in the workspace's local timezone, not UTC.
        // If the usable window for `batchDay` is empty — either because we
        // are already past WORK_END locally, or because the day is in the
        // past — advance batchDay to the next working day's morning.
        let dayStartMs = zonedHourStart(batchDay, WORK_START_HOUR).getTime()
        let dayEndMs = zonedHourStart(batchDay, WORK_END_HOUR).getTime()
        while (Math.max(dayStartMs, earliestMs) >= dayEndMs) {
          batchDay.setDate(batchDay.getDate() + 1)
          while (batchDay.getDay() === 0 || batchDay.getDay() === 6) {
            batchDay.setDate(batchDay.getDate() + 1)
          }
          dayStartMs = zonedHourStart(batchDay, WORK_START_HOUR).getTime()
          dayEndMs = zonedHourStart(batchDay, WORK_END_HOUR).getTime()
        }
        const startMs = Math.max(dayStartMs, earliestMs)
        const slots = generateTimeSlots(startMs, dayEndMs, batch.length, minGap)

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
