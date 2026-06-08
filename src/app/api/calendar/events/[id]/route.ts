import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId, requireUser } from '@/lib/auth'
import { graphPatch, graphDelete } from '@/lib/microsoft-graph'
import { gcalPatch, gcalDelete } from '@/lib/google-gmail'
import { getEmailProvider } from '@/lib/email'
import { logError } from '@/lib/logger'

/**
 * PATCH — Update a calendar event.
 * Routes to Microsoft Graph or Google Calendar based on connected provider.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { userId } = await requireUser()
    const provider = await getEmailProvider(userId)
    const { id } = await params
    const { subject, start, end, attendees, location, body, withVideoConference } = await req.json()

    if (provider === 'microsoft') {
      return patchMicrosoftEvent(
        id,
        subject,
        start,
        end,
        attendees,
        location,
        body,
        withVideoConference,
      )
    }

    if (provider === 'google') {
      return patchGoogleEvent(id, subject, start, end, attendees, location, body, userId)
    }

    return NextResponse.json(
      { success: false, error: 'Aucun calendrier connecté' },
      { status: 400 },
    )
  } catch (error) {
    logError('calendar-event-update', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

/**
 * DELETE — Delete a calendar event.
 */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    await requireWorkspaceId()
    const { userId } = await requireUser()
    const provider = await getEmailProvider(userId)
    const { id } = await params

    if (provider === 'microsoft') {
      await graphDelete(`/me/events/${id}`)
    } else if (provider === 'google') {
      await gcalDelete(`/calendars/primary/events/${id}`, userId)
    } else {
      return NextResponse.json(
        { success: false, error: 'Aucun calendrier connecté' },
        { status: 400 },
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    logError('calendar-event-delete', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

// ── Microsoft ────────────────────────────────────────────────────────────────

async function patchMicrosoftEvent(
  id: string,
  subject?: string,
  start?: string,
  end?: string,
  attendees?: string[],
  location?: string,
  body?: string,
  withVideoConference?: boolean,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updates: any = {}
  if (subject !== undefined) updates.subject = subject
  if (start !== undefined) updates.start = { dateTime: start, timeZone: 'Europe/Zurich' }
  if (end !== undefined) updates.end = { dateTime: end, timeZone: 'Europe/Zurich' }
  if (location !== undefined) updates.location = { displayName: location || '' }
  if (body !== undefined) updates.body = { contentType: 'HTML', content: body }
  if (withVideoConference !== undefined) {
    updates.isOnlineMeeting = withVideoConference
    if (withVideoConference) updates.onlineMeetingProvider = 'teamsForBusiness'
  }
  if (attendees !== undefined) {
    updates.attendees = (attendees || []).map((email: string) => ({
      emailAddress: { address: email },
      type: 'required',
    }))
  }

  const event = await graphPatch(`/me/events/${id}`, updates)

  return NextResponse.json({
    success: true,
    event: {
      id: event.id,
      subject: event.subject,
      start: event.start,
      end: event.end,
      onlineMeetingUrl: event.onlineMeeting?.joinUrl || event.onlineMeetingUrl || null,
    },
  })
}

// ── Google ────────────────────────────────────────────────────────────────────

async function patchGoogleEvent(
  id: string,
  subject?: string,
  start?: string,
  end?: string,
  attendees?: string[],
  location?: string,
  body?: string,
  userId?: string,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updates: any = {}
  if (subject !== undefined) updates.summary = subject
  if (start !== undefined) updates.start = { dateTime: start, timeZone: 'Europe/Zurich' }
  if (end !== undefined) updates.end = { dateTime: end, timeZone: 'Europe/Zurich' }
  if (location !== undefined) updates.location = location || ''
  if (body !== undefined) updates.description = body
  if (attendees !== undefined) {
    updates.attendees = (attendees || []).map((email: string) => ({ email }))
  }

  const event = await gcalPatch(`/calendars/primary/events/${id}`, updates, userId)

  return NextResponse.json({
    success: true,
    event: {
      id: event.id,
      subject: event.summary,
      start: event.start,
      end: event.end,
      onlineMeetingUrl: event.hangoutLink || event.conferenceData?.entryPoints?.[0]?.uri || null,
    },
  })
}
