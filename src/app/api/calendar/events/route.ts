import { NextRequest, NextResponse } from 'next/server'
import { requireWorkspaceId, requireUser } from '@/lib/auth'
import { graphGet, graphPost } from '@/lib/microsoft-graph'
import { gcalGet, gcalPost } from '@/lib/google-gmail'
import { getEmailProvider } from '@/lib/email'
import { logError } from '@/lib/logger'

export const maxDuration = 15

/**
 * GET — List upcoming calendar events.
 * Routes to Microsoft Graph or Google Calendar based on connected provider.
 */
export async function GET(req: NextRequest) {
  try {
    await requireWorkspaceId()
    const { userId } = await requireUser()
    const provider = await getEmailProvider(userId)

    const startParam = req.nextUrl.searchParams.get('start')
    const endParam = req.nextUrl.searchParams.get('end')
    const days = parseInt(req.nextUrl.searchParams.get('days') || '7')

    const start = startParam ? new Date(startParam) : new Date()
    const end = endParam
      ? new Date(endParam)
      : new Date(start.getTime() + days * 24 * 60 * 60 * 1000)

    if (provider === 'microsoft') {
      return getMicrosoftEvents(start, end)
    }

    if (provider === 'google') {
      return getGoogleEvents(start, end, userId)
    }

    return NextResponse.json({ success: true, events: [] })
  } catch (error) {
    logError('calendar-events-get', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

/**
 * POST — Create a calendar event.
 * Routes to Microsoft Graph or Google Calendar based on connected provider.
 */
export async function POST(req: NextRequest) {
  try {
    await requireWorkspaceId()
    const { userId } = await requireUser()
    const provider = await getEmailProvider(userId)
    const body = await req.json()
    const { subject, start, end, attendees, location, body: eventBody, withVideoConference } = body

    if (!subject || !start || !end) {
      return NextResponse.json(
        { success: false, error: 'subject, start et end requis' },
        { status: 400 },
      )
    }

    if (provider === 'microsoft') {
      return createMicrosoftEvent(
        subject,
        start,
        end,
        attendees,
        location,
        eventBody,
        withVideoConference,
      )
    }

    if (provider === 'google') {
      return createGoogleEvent(
        subject,
        start,
        end,
        attendees,
        location,
        eventBody,
        withVideoConference,
        userId,
      )
    }

    return NextResponse.json(
      { success: false, error: 'Aucun calendrier connecté' },
      { status: 400 },
    )
  } catch (error) {
    logError('calendar-events-create', error)
    const msg = error instanceof Error ? error.message : 'Erreur'
    return NextResponse.json({ success: false, error: msg }, { status: 500 })
  }
}

// ── Microsoft ────────────────────────────────────────────────────────────────

async function getMicrosoftEvents(start: Date, end: Date) {
  const data = await graphGet(
    `/me/calendarview?startDateTime=${start.toISOString()}&endDateTime=${end.toISOString()}&$orderby=start/dateTime&$top=50&$select=id,subject,start,end,location,isOnlineMeeting,onlineMeetingUrl,onlineMeeting,attendees,bodyPreview,organizer,isAllDay`,
  )

  const events = (data.value || []).map((e: Record<string, unknown>) => ({
    id: e.id,
    subject: e.subject || '(Sans titre)',
    start: e.start,
    end: e.end,
    location: e.location,
    isOnlineMeeting: e.isOnlineMeeting,
    onlineMeetingUrl:
      e.onlineMeetingUrl || (e.onlineMeeting as Record<string, unknown>)?.joinUrl || null,
    attendees: e.attendees,
    bodyPreview: e.bodyPreview,
    isAllDay: e.isAllDay,
  }))

  return NextResponse.json({ success: true, events })
}

async function createMicrosoftEvent(
  subject: string,
  start: string,
  end: string,
  attendees?: string[],
  location?: string,
  body?: string,
  withVideoConference?: boolean,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eventBody: any = {
    subject,
    start: { dateTime: start, timeZone: 'Europe/Zurich' },
    end: { dateTime: end, timeZone: 'Europe/Zurich' },
  }

  if (withVideoConference) {
    eventBody.isOnlineMeeting = true
    eventBody.onlineMeetingProvider = 'teamsForBusiness'
  }
  if (location) eventBody.location = { displayName: location }
  if (body) eventBody.body = { contentType: 'HTML', content: body }
  if (attendees?.length) {
    eventBody.attendees = attendees.map((email: string) => ({
      emailAddress: { address: email },
      type: 'required',
    }))
  }
  eventBody.reminderMinutesBeforeStart = 15
  eventBody.isReminderOn = true

  const event = await graphPost('/me/events', eventBody)

  return NextResponse.json({
    success: true,
    event: {
      id: event.id,
      subject: event.subject,
      start: event.start,
      end: event.end,
      onlineMeetingUrl: event.onlineMeeting?.joinUrl || event.onlineMeetingUrl || null,
      webLink: event.webLink,
    },
  })
}

// ── Google ────────────────────────────────────────────────────────────────────

async function getGoogleEvents(start: Date, end: Date, userId: string) {
  const params = new URLSearchParams({
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    maxResults: '50',
    singleEvents: 'true',
    orderBy: 'startTime',
  })

  const data = await gcalGet(`/calendars/primary/events?${params}`, userId)

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const events = (data.items || []).map((e: any) => ({
    id: e.id,
    subject: e.summary || '(Sans titre)',
    start: e.start?.dateTime
      ? { dateTime: e.start.dateTime, timeZone: e.start.timeZone || 'Europe/Zurich' }
      : { dateTime: e.start?.date, timeZone: 'Europe/Zurich' },
    end: e.end?.dateTime
      ? { dateTime: e.end.dateTime, timeZone: e.end.timeZone || 'Europe/Zurich' }
      : { dateTime: e.end?.date, timeZone: 'Europe/Zurich' },
    location: e.location ? { displayName: e.location } : null,
    isOnlineMeeting: !!(e.hangoutLink || e.conferenceData),
    onlineMeetingUrl: e.hangoutLink || e.conferenceData?.entryPoints?.[0]?.uri || null,
    attendees: (e.attendees || []).map((a: { email: string; responseStatus?: string }) => ({
      emailAddress: { address: a.email },
      status: { response: a.responseStatus || 'none' },
    })),
    bodyPreview: e.description?.slice(0, 200) || '',
    isAllDay: !!e.start?.date && !e.start?.dateTime,
  }))

  return NextResponse.json({ success: true, events })
}

async function createGoogleEvent(
  subject: string,
  start: string,
  end: string,
  attendees?: string[],
  location?: string,
  body?: string,
  withVideoConference?: boolean,
  userId?: string,
) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const eventBody: any = {
    summary: subject,
    start: { dateTime: start, timeZone: 'Europe/Zurich' },
    end: { dateTime: end, timeZone: 'Europe/Zurich' },
    reminders: { useDefault: false, overrides: [{ method: 'popup', minutes: 15 }] },
  }

  if (withVideoConference) {
    eventBody.conferenceData = {
      createRequest: {
        requestId: `salesiq-${Date.now()}`,
        conferenceSolutionKey: { type: 'hangoutsMeet' },
      },
    }
  }
  if (location) eventBody.location = location
  if (body) eventBody.description = body
  if (attendees?.length) {
    eventBody.attendees = attendees.map((email: string) => ({ email }))
  }

  // conferenceDataVersion=1 is required to create Meet links
  const path = withVideoConference
    ? '/calendars/primary/events?conferenceDataVersion=1'
    : '/calendars/primary/events'

  const event = await gcalPost(path, eventBody, userId)

  return NextResponse.json({
    success: true,
    event: {
      id: event.id,
      subject: event.summary,
      start: event.start,
      end: event.end,
      onlineMeetingUrl: event.hangoutLink || event.conferenceData?.entryPoints?.[0]?.uri || null,
      webLink: event.htmlLink,
    },
  })
}
