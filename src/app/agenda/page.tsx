'use client'

import { useState, useEffect, useMemo } from 'react'
import toast from 'react-hot-toast'
import {
  type MeetingProvider,
  meetingProviderFromUrl,
  meetingProviderLabel,
} from '@/lib/meeting-provider'

interface CalendarEvent {
  id: string
  subject: string
  start: { dateTime: string; timeZone: string }
  end: { dateTime: string; timeZone: string }
  isOnlineMeeting: boolean
  onlineMeetingUrl: string | null
  attendees: { emailAddress: { address: string; name?: string }; type: string }[]
  bodyPreview: string
  isAllDay: boolean
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

// ── Date helpers ───────────────────────────────────────────────────────────

function getMonday(date: Date): Date {
  const d = new Date(date)
  const day = d.getDay()
  const diff = d.getDate() - day + (day === 0 ? -6 : 1)
  d.setDate(diff)
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(date: Date, n: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getDate() === b.getDate() &&
    a.getMonth() === b.getMonth() &&
    a.getFullYear() === b.getFullYear()
  )
}

function formatMonthYear(date: Date): string {
  return date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })
}

const DAY_NAMES_SHORT = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
const MONTH_NAMES_SHORT = [
  'Jan',
  'Fév',
  'Mar',
  'Avr',
  'Mai',
  'Jun',
  'Jul',
  'Aoû',
  'Sep',
  'Oct',
  'Nov',
  'Déc',
]

const START_HOUR = 7
const END_HOUR = 22
const HOUR_HEIGHT = 48 // px per hour

// ── Mini Calendar ─────────────────────────────────────────────────────────

function MiniCalendar({
  currentDate,
  onSelectDate,
}: {
  currentDate: Date
  onSelectDate: (d: Date) => void
}) {
  const [viewMonth, setViewMonth] = useState(
    new Date(currentDate.getFullYear(), currentDate.getMonth(), 1),
  )
  const today = new Date()

  const firstDay = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1)
  const startOffset = (firstDay.getDay() + 6) % 7 // Monday = 0
  const daysInMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate()

  const cells: (Date | null)[] = []
  for (let i = 0; i < startOffset; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++)
    cells.push(new Date(viewMonth.getFullYear(), viewMonth.getMonth(), d))
  while (cells.length % 7 !== 0) cells.push(null)

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <button
          onClick={() =>
            setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() - 1, 1))
          }
          className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition px-1"
        >
          ‹
        </button>
        <p className="text-xs font-medium text-[var(--text-content)] capitalize">
          {formatMonthYear(viewMonth)}
        </p>
        <button
          onClick={() =>
            setViewMonth(new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 1))
          }
          className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition px-1"
        >
          ›
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <div key={i} className="text-center text-[9px] text-[var(--text-tertiary)] py-1">
            {d}
          </div>
        ))}
        {cells.map((date, i) => {
          if (!date) return <div key={i} />
          const isToday = isSameDay(date, today)
          const isSelected = isSameDay(date, currentDate)
          return (
            <button
              key={i}
              onClick={() => onSelectDate(date)}
              className={`text-center text-[10px] py-1 rounded transition ${
                isSelected
                  ? 'bg-[var(--btn-secondary-bg)] text-white'
                  : isToday
                    ? 'bg-[var(--indigo-bg)] text-[var(--indigo-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-input)]'
              }`}
            >
              {date.getDate()}
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ── Event Block ───────────────────────────────────────────────────────────

function EventBlock({ event, onClick }: { event: CalendarEvent; onClick: () => void }) {
  const start = new Date(event.start.dateTime)
  const end = new Date(event.end.dateTime)
  const startMinutes = start.getHours() * 60 + start.getMinutes()
  const endMinutes = end.getHours() * 60 + end.getMinutes()
  const duration = Math.max(endMinutes - startMinutes, 15)

  const top = ((startMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT
  const height = Math.max((duration / 60) * HOUR_HEIGHT, 20)

  const startStr = start.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })
  const endStr = end.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })

  return (
    <button
      onClick={onClick}
      className="absolute left-1 right-1 rounded-md bg-[var(--btn-secondary-bg)]/80 border border-indigo-500/40 px-2 py-0.5 text-left overflow-hidden hover:bg-[var(--btn-secondary-bg)] transition z-10 cursor-pointer"
      style={{ top: `${top}px`, height: `${height}px`, minHeight: '20px' }}
    >
      <p className="text-[10px] font-medium text-[var(--text-primary)] truncate">{event.subject}</p>
      {height > 28 && (
        <p className="text-[9px] text-indigo-200/70">
          {startStr} – {endStr}
        </p>
      )}
    </button>
  )
}

// ── Event Detail Popup ────────────────────────────────────────────────────

function EventPopup({
  event,
  onClose,
  onDeleted,
  onUpdated,
}: {
  event: CalendarEvent
  onClose: () => void
  onDeleted: () => void
  onUpdated: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [saving, setSaving] = useState(false)

  const start = new Date(event.start.dateTime)
  const end = new Date(event.end.dateTime)

  const [editForm, setEditForm] = useState({
    subject: event.subject,
    date: start.toISOString().split('T')[0],
    startTime: start.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' }),
    endTime: end.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' }),
    attendees: (event.attendees || [])
      .filter((a) => a.type === 'required')
      .map((a) => a.emailAddress.address)
      .join(', '),
    description: event.bodyPreview || '',
  })

  async function handleDelete() {
    if (!confirm('Supprimer cet événement ?')) return
    setDeleting(true)
    try {
      const res = await fetch(`/api/calendar/events/${event.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (data.success) {
        toast.success('Événement supprimé')
        onDeleted()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setDeleting(false)
    }
  }

  async function handleSave() {
    setSaving(true)
    try {
      const attendees = editForm.attendees
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean)
      const res = await fetch(`/api/calendar/events/${event.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: editForm.subject,
          start: `${editForm.date}T${editForm.startTime}:00`,
          end: `${editForm.date}T${editForm.endTime}:00`,
          attendees,
          body: editForm.description || null,
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Événement modifié')
        onUpdated()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-xl w-full max-w-md mx-4 p-5 space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        {editing ? (
          /* Edit mode */
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Modifier l&apos;événement
            </h3>
            <div className="space-y-1">
              <label className="text-[10px] text-[var(--text-tertiary)]">Titre</label>
              <input
                value={editForm.subject}
                onChange={(e) => setEditForm((p) => ({ ...p, subject: e.target.value }))}
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] text-[var(--text-tertiary)]">Date</label>
                <input
                  type="date"
                  value={editForm.date}
                  onChange={(e) => setEditForm((p) => ({ ...p, date: e.target.value }))}
                  className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-[var(--text-tertiary)]">Début</label>
                <input
                  type="time"
                  value={editForm.startTime}
                  onChange={(e) => setEditForm((p) => ({ ...p, startTime: e.target.value }))}
                  className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[10px] text-[var(--text-tertiary)]">Fin</label>
                <input
                  type="time"
                  value={editForm.endTime}
                  onChange={(e) => setEditForm((p) => ({ ...p, endTime: e.target.value }))}
                  className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-[var(--text-tertiary)]">Participants</label>
              <input
                value={editForm.attendees}
                onChange={(e) => setEditForm((p) => ({ ...p, attendees: e.target.value }))}
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] text-[var(--text-tertiary)]">Description</label>
              <textarea
                value={editForm.description}
                onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                rows={3}
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
              />
            </div>
            <div className="flex gap-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1.5 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
              >
                {saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
              <button
                onClick={() => setEditing(false)}
                className="rounded border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Annuler
              </button>
            </div>
          </div>
        ) : (
          /* View mode */
          <>
            <div className="flex items-start justify-between">
              <h3 className="text-sm font-semibold text-[var(--text-primary)]">{event.subject}</h3>
              <button
                onClick={onClose}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
              >
                ✕
              </button>
            </div>
            <div className="space-y-1.5">
              <p className="text-xs text-[var(--text-secondary)]">
                {start.toLocaleDateString('fr-FR', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                })}
              </p>
              <p className="text-xs text-[var(--text-content)]">
                {start.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })} –{' '}
                {end.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>
            {event.isOnlineMeeting && event.onlineMeetingUrl && (
              <a
                href={event.onlineMeetingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block rounded-lg border border-[var(--blue-border)] bg-[var(--blue-bg)] px-3 py-2 text-xs text-[var(--blue-text)] hover:bg-[var(--blue-bg)] transition text-center"
              >
                Rejoindre la réunion{' '}
                {meetingProviderLabel(meetingProviderFromUrl(event.onlineMeetingUrl))}
              </a>
            )}
            {event.attendees?.filter((a) => a.type === 'required').length > 0 && (
              <div>
                <p className="text-[10px] text-[var(--text-tertiary)] mb-1">Participants</p>
                <div className="flex flex-wrap gap-1">
                  {event.attendees
                    .filter((a) => a.type === 'required')
                    .map((a, i) => (
                      <span
                        key={i}
                        className="rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                      >
                        {a.emailAddress.name || a.emailAddress.address}
                      </span>
                    ))}
                </div>
              </div>
            )}
            {event.bodyPreview && (
              <p className="text-[10px] text-[var(--text-tertiary)] leading-relaxed">
                {event.bodyPreview}
              </p>
            )}
            <div className="flex gap-2 pt-2 border-t border-[var(--border-color)]">
              <button
                onClick={() => setEditing(true)}
                className="rounded border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Modifier
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="rounded border border-[var(--red-border)]/60 px-3 py-1.5 text-xs text-[var(--red-text)] hover:bg-[var(--red-bg)] disabled:opacity-50 transition"
              >
                {deleting ? 'Suppression...' : 'Supprimer'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ── Main Page ─────────────────────────────────────────────────────────────

export default function AgendaPage() {
  const [events, setEvents] = useState<CalendarEvent[]>([])
  const [loading, setLoading] = useState(true)
  const [weekStart, setWeekStart] = useState(getMonday(new Date()))
  const [selectedEvent, setSelectedEvent] = useState<CalendarEvent | null>(null)

  // Create event
  const [showCreate, setShowCreate] = useState(false)
  const [creating, setCreating] = useState(false)
  const [form, setForm] = useState({
    subject: '',
    date: new Date().toISOString().split('T')[0],
    startTime: '10:00',
    endTime: '10:30',
    attendees: '',
    location: '',
    description: '',
    withVideoConference: true,
  })
  const [meetingProvider, setMeetingProvider] = useState<MeetingProvider | null>(null)

  useEffect(() => {
    fetch('/api/me/meeting-provider')
      .then((r) => r.json())
      .then((d) => setMeetingProvider(d.provider))
      .catch(() => {})
  }, [])

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  }, [weekStart])

  const today = new Date()

  useEffect(() => {
    loadEvents()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [weekStart])

  async function loadEvents() {
    setLoading(true)
    try {
      const start = weekStart
      const end = addDays(weekStart, 7)
      const res = await fetch(
        `/api/calendar/events?start=${start.toISOString()}&end=${end.toISOString()}`,
      )
      const data = await res.json()
      if (data.success) {
        setEvents(data.events || [])
      } else {
        if (data.error?.includes('Microsoft non connecté')) {
          // Silently fail — user hasn't connected Microsoft
        } else {
          toast.error(data.error || 'Erreur')
        }
      }
    } catch {
      /* ignore */
    } finally {
      setLoading(false)
    }
  }

  function getEventsForDay(day: Date): CalendarEvent[] {
    return events.filter((e) => {
      const eventDate = new Date(e.start.dateTime)
      return isSameDay(eventDate, day)
    })
  }

  function goToToday() {
    setWeekStart(getMonday(new Date()))
  }

  function prevWeek() {
    setWeekStart(addDays(weekStart, -7))
  }

  function nextWeek() {
    setWeekStart(addDays(weekStart, 7))
  }

  function selectDate(date: Date) {
    setWeekStart(getMonday(date))
  }

  function openCreateAtSlot(day: Date, hour: number) {
    setForm({
      subject: '',
      date: day.toISOString().split('T')[0],
      startTime: `${String(hour).padStart(2, '0')}:00`,
      endTime: `${String(hour).padStart(2, '0')}:30`,
      attendees: '',
      location: '',
      description: '',
      withVideoConference: true,
    })
    setShowCreate(true)
  }

  async function handleCreate() {
    if (!form.subject.trim()) {
      toast.error('Titre requis')
      return
    }
    setCreating(true)
    try {
      const start = `${form.date}T${form.startTime}:00`
      const end = `${form.date}T${form.endTime}:00`
      const attendees = form.attendees
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean)

      const res = await fetch('/api/calendar/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: form.subject,
          start,
          end,
          attendees,
          location: form.location || null,
          body: form.description || null,
          withVideoConference: form.withVideoConference,
        }),
      })
      const data = await res.json()
      if (data.success) {
        const createdProvider = meetingProviderFromUrl(data.event.onlineMeetingUrl)
        toast.success(
          createdProvider
            ? `Événement créé avec lien ${meetingProviderLabel(createdProvider)}`
            : 'Événement créé',
        )
        setShowCreate(false)
        loadEvents()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setCreating(false)
    }
  }

  // Current time indicator position
  const nowMinutes = today.getHours() * 60 + today.getMinutes()
  const nowTop = ((nowMinutes - START_HOUR * 60) / 60) * HOUR_HEIGHT

  // Week range label
  const weekEndDate = addDays(weekStart, 6)
  const weekLabel =
    weekStart.getMonth() === weekEndDate.getMonth()
      ? `${weekStart.getDate()} – ${weekEndDate.getDate()} ${MONTH_NAMES_SHORT[weekStart.getMonth()]} ${weekStart.getFullYear()}`
      : `${weekStart.getDate()} ${MONTH_NAMES_SHORT[weekStart.getMonth()]} – ${weekEndDate.getDate()} ${MONTH_NAMES_SHORT[weekEndDate.getMonth()]} ${weekStart.getFullYear()}`

  const hours = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i)

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col">
      {/* Header */}
      <div className="border-b border-[var(--border-color)] px-6 py-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <h1 className="text-lg font-bold">Agenda</h1>
            <div className="flex items-center gap-1">
              <button
                onClick={goToToday}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-content)] hover:bg-[var(--bg-input)] transition"
              >
                Aujourd&apos;hui
              </button>
              <button
                onClick={prevWeek}
                className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                ‹
              </button>
              <button
                onClick={nextWeek}
                className="rounded-lg border border-[var(--border-color)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                ›
              </button>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">{weekLabel}</p>
          </div>
          <button
            onClick={() => {
              setForm({ ...form, date: new Date().toISOString().split('T')[0] })
              setShowCreate(true)
            }}
            className="rounded-lg bg-[var(--btn-secondary-bg)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
          >
            + Événement
          </button>
        </div>
      </div>

      <div className="flex flex-1 overflow-hidden">
        {/* Left sidebar — Mini calendar */}
        <div className="w-52 shrink-0 border-r border-[var(--border-color)] p-4 space-y-4">
          <MiniCalendar currentDate={weekStart} onSelectDate={selectDate} />
        </div>

        {/* Right — Week grid */}
        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="flex items-center justify-center h-64 gap-2">
              <Spinner />
              <p className="text-sm text-[var(--text-tertiary)]">Chargement...</p>
            </div>
          ) : (
            <div className="min-w-[700px]">
              {/* Day headers */}
              <div className="flex border-b border-[var(--border-color)] sticky top-0 bg-[var(--bg-page)] z-20">
                <div className="w-14 shrink-0" /> {/* Time column spacer */}
                {weekDays.map((day, i) => {
                  const isToday = isSameDay(day, today)
                  return (
                    <div
                      key={i}
                      className={`flex-1 text-center py-2 border-l border-[var(--border-color)] ${isToday ? 'bg-[var(--indigo-bg)]' : ''}`}
                    >
                      <p
                        className={`text-[10px] ${isToday ? 'text-[var(--indigo-text)]' : 'text-[var(--text-tertiary)]'}`}
                      >
                        {DAY_NAMES_SHORT[i]}
                      </p>
                      <p
                        className={`text-lg font-bold ${isToday ? 'text-[var(--indigo-text)]' : 'text-[var(--text-content)]'}`}
                      >
                        {day.getDate()}
                      </p>
                    </div>
                  )
                })}
              </div>

              {/* Hour grid */}
              <div className="flex relative">
                {/* Time labels */}
                <div className="w-14 shrink-0">
                  {hours.map((hour) => (
                    <div key={hour} className="relative" style={{ height: `${HOUR_HEIGHT}px` }}>
                      <span className="absolute -top-2 right-2 text-[10px] text-[var(--text-tertiary)]">
                        {String(hour).padStart(2, '0')}:00
                      </span>
                    </div>
                  ))}
                </div>

                {/* Day columns */}
                {weekDays.map((day, dayIdx) => {
                  const dayEvents = getEventsForDay(day)
                  const isDayToday = isSameDay(day, today)

                  return (
                    <div
                      key={dayIdx}
                      className={`flex-1 relative border-l border-[var(--border-color)] ${isDayToday ? 'bg-[var(--indigo-bg)]' : ''}`}
                    >
                      {/* Hour lines */}
                      {hours.map((hour) => (
                        <div
                          key={hour}
                          className="border-b border-[var(--border-color)]/30 cursor-pointer hover:bg-[var(--bg-card-hover)] transition"
                          style={{ height: `${HOUR_HEIGHT}px` }}
                          onClick={() => openCreateAtSlot(day, hour)}
                        />
                      ))}

                      {/* Events */}
                      {dayEvents
                        .filter((e) => !e.isAllDay)
                        .map((event) => (
                          <EventBlock
                            key={event.id}
                            event={event}
                            onClick={() => setSelectedEvent(event)}
                          />
                        ))}

                      {/* Current time indicator */}
                      {isDayToday && nowTop > 0 && nowTop < hours.length * HOUR_HEIGHT && (
                        <div
                          className="absolute left-0 right-0 z-20 pointer-events-none"
                          style={{ top: `${nowTop}px` }}
                        >
                          <div className="flex items-center">
                            <div className="w-2.5 h-2.5 rounded-full bg-red-500 -ml-1" />
                            <div className="flex-1 h-[2px] bg-red-500/70" />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Event detail popup */}
      {selectedEvent && (
        <EventPopup
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onDeleted={() => {
            setSelectedEvent(null)
            loadEvents()
          }}
          onUpdated={() => {
            setSelectedEvent(null)
            loadEvents()
          }}
        />
      )}

      {/* Create Event Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl shadow-xl w-full max-w-lg mx-4">
            <div className="flex items-center justify-between p-5 border-b border-[var(--border-color)]">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Nouvel événement</h2>
              <button
                onClick={() => setShowCreate(false)}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
              >
                ✕
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">
                  Titre <span className="text-[var(--red-text)]">*</span>
                </label>
                <input
                  value={form.subject}
                  onChange={(e) => setForm((p) => ({ ...p, subject: e.target.value }))}
                  placeholder="Réunion découverte"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-secondary)]">Date</label>
                  <input
                    type="date"
                    value={form.date}
                    onChange={(e) => setForm((p) => ({ ...p, date: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-secondary)]">Début</label>
                  <input
                    type="time"
                    value={form.startTime}
                    onChange={(e) => setForm((p) => ({ ...p, startTime: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-secondary)]">Fin</label>
                  <input
                    type="time"
                    value={form.endTime}
                    onChange={(e) => setForm((p) => ({ ...p, endTime: e.target.value }))}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">
                  Participants (emails séparés par des virgules)
                </label>
                <input
                  value={form.attendees}
                  onChange={(e) => setForm((p) => ({ ...p, attendees: e.target.value }))}
                  placeholder="jean@example.com, marie@example.com"
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Lieu</label>
                <input
                  value={form.location}
                  onChange={(e) => setForm((p) => ({ ...p, location: e.target.value }))}
                  placeholder="Bureau, Zoom, etc."
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Description</label>
                <textarea
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Ordre du jour, notes préparatoires..."
                  rows={3}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.withVideoConference}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, withVideoConference: e.target.checked }))
                  }
                  className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-indigo-500"
                />
                <span className="text-xs text-[var(--text-content)]">
                  Générer un lien {meetingProviderLabel(meetingProvider)}
                </span>
              </label>
            </div>
            <div className="flex gap-3 p-5 border-t border-[var(--border-color)]">
              <button
                onClick={() => setShowCreate(false)}
                className="flex-1 rounded-lg border border-[var(--border-color)] py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Annuler
              </button>
              <button
                onClick={handleCreate}
                disabled={creating || !form.subject.trim()}
                className="flex-1 rounded-lg bg-[var(--btn-secondary-bg)] py-2 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition flex items-center justify-center gap-1.5"
              >
                {creating ? (
                  <>
                    <Spinner /> Création...
                  </>
                ) : (
                  "Créer l'événement"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
