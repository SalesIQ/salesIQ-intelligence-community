'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import {
  type MeetingProvider,
  meetingProviderFromUrl,
  meetingProviderLabel,
} from '@/lib/meeting-provider'

interface DealFull {
  id: string
  name: string
  stage_id: string
  amount: number | null
  currency: string
  close_date: string | null
  owner: string | null
  priority: string | null
  notes: string | null
  next_action: string | null
  next_action_date: string | null
  blocking_status: string | null
  deal_source: string | null
  stage_entered_at: string
  stage: { id: string; name: string; color: string; probability: number }
  lead: {
    id: string
    company_name: string
    country: string | null
    industry: string | null
    icp_score: number | null
    primary_contact: {
      full_name: string | null
      email: string | null
      phone: string | null
      linkedin_url: string | null
    } | null
    contacts: {
      id: string
      full_name: string | null
      job_title: string | null
      email: string | null
      phone: string | null
      linkedin_url: string | null
    }[]
    signals: { id: string; type: string; title: string }[]
  } | null
  actions: {
    id: string
    type: string
    title: string
    description: string | null
    created_at: string
  }[]
}

interface Stage {
  id: string
  name: string
  color: string
  probability: number
}

interface Props {
  dealId: string
  stages: Stage[]
  onClose: () => void
  onUpdated: () => void
}

const actionIcons: Record<string, string> = {
  STAGE_CHANGED: '📊',
  NOTE_ADDED: '📝',
  EMAIL_SENT: '📧',
  CALL_MADE: '📞',
  LINKEDIN_SENT: '💼',
  MEETING: '📅',
}

const activityTypes = [
  { value: 'NOTE_ADDED', label: 'Note' },
  { value: 'CALL_MADE', label: 'Appel' },
  { value: 'EMAIL_SENT', label: 'Email' },
  { value: 'LINKEDIN_SENT', label: 'LinkedIn' },
  { value: 'MEETING', label: 'Réunion' },
]

function timeAgo(date: string): string {
  const d = new Date(date)
  const now = new Date()
  const mins = Math.floor((now.getTime() - d.getTime()) / 60000)
  if (mins < 60) return `il y a ${mins}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `il y a ${hours}h`
  const days = Math.floor(hours / 24)
  return `il y a ${days}j`
}

export default function DealSlideOver({ dealId, stages, onClose, onUpdated }: Props) {
  const [deal, setDeal] = useState<DealFull | null>(null)
  const [loading, setLoading] = useState(true)
  const [editingField, setEditingField] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [notes, setNotes] = useState('')
  const [showAddActivity, setShowAddActivity] = useState(false)
  const [activityType, setActivityType] = useState('NOTE_ADDED')
  const [activityDesc, setActivityDesc] = useState('')
  const notesTimer = useRef<NodeJS.Timeout | null>(null)

  // Email composition
  const [showEmail, setShowEmail] = useState(false)
  const [emailForm, setEmailForm] = useState({ to: '', subject: '', body: '' })
  const [sendingEmail, setSendingEmail] = useState(false)

  // Meeting creation
  const [showMeeting, setShowMeeting] = useState(false)
  const [meetingForm, setMeetingForm] = useState({
    subject: '',
    date: '',
    startTime: '10:00',
    endTime: '10:30',
    attendees: '',
    withVideoConference: true,
  })
  const [creatingMeeting, setCreatingMeeting] = useState(false)
  const [meetingProvider, setMeetingProvider] = useState<MeetingProvider | null>(null)

  useEffect(() => {
    fetch('/api/me/meeting-provider')
      .then((r) => r.json())
      .then((d) => setMeetingProvider(d.provider))
      .catch(() => {})
  }, [])

  // Next action state
  const [nextAction, setNextAction] = useState('')
  const [nextActionDate, setNextActionDate] = useState('')
  const [blockingStatus, setBlockingStatus] = useState('')
  const [savingNextAction, setSavingNextAction] = useState(false)

  useEffect(() => {
    fetchDeal()
    function handleEsc(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleEsc)
    return () => window.removeEventListener('keydown', handleEsc)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dealId])

  async function fetchDeal() {
    setLoading(true)
    try {
      const res = await fetch(`/api/deals/${dealId}`)
      const data = await res.json()
      if (data.deal) {
        setDeal(data.deal)
        setNotes(data.deal.notes || '')
        setNextAction(data.deal.next_action || '')
        setNextActionDate(
          data.deal.next_action_date
            ? new Date(data.deal.next_action_date).toISOString().split('T')[0]
            : '',
        )
        setBlockingStatus(data.deal.blocking_status || '')
      }
    } catch {
      toast.error('Erreur chargement')
    } finally {
      setLoading(false)
    }
  }

  async function patchDeal(updates: Record<string, unknown>) {
    await fetch(`/api/deals/${dealId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updates),
    })
    onUpdated()
  }

  async function saveField(field: string, value: string) {
    setEditingField(null)
    if (!deal) return

    let updates: Record<string, unknown> = {}
    if (field === 'name') updates = { name: value }
    else if (field === 'amount') updates = { amount: value ? parseFloat(value) : null }
    else if (field === 'owner') updates = { owner: value || null }
    else if (field === 'priority') updates = { priority: value || null }
    else if (field === 'stageId') updates = { stageId: value }
    else if (field === 'closeDate') updates = { closeDate: value || null }
    else if (field === 'leadId') updates = { leadId: value || null }

    await patchDeal(updates)
    await fetchDeal()
  }

  function handleNotesChange(val: string) {
    setNotes(val)
    if (notesTimer.current) clearTimeout(notesTimer.current)
    notesTimer.current = setTimeout(() => patchDeal({ notes: val }), 1000)
  }

  async function saveNextAction() {
    setSavingNextAction(true)
    try {
      await patchDeal({
        nextAction: nextAction || null,
        nextActionDate: nextActionDate || null,
        blockingStatus: blockingStatus || null,
      })
      await fetchDeal()
      toast.success('Prochaine étape mise à jour')
    } catch {
      toast.error('Erreur')
    } finally {
      setSavingNextAction(false)
    }
  }

  function openEmailForm() {
    setEmailForm({
      to: deal?.lead?.primary_contact?.email || '',
      subject: `Re: ${deal?.name || ''}`,
      body: '',
    })
    setShowEmail(true)
    setShowMeeting(false)
  }

  async function handleSendEmail() {
    if (!emailForm.to || !emailForm.body.trim()) {
      toast.error('Destinataire et message requis')
      return
    }
    setSendingEmail(true)
    try {
      const sendRes = await fetch('/api/emails/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: emailForm.to,
          subject: emailForm.subject,
          body: emailForm.body,
        }),
      })
      const data = await sendRes.json()
      if (data.success) {
        toast.success('Email envoyé')
        setShowEmail(false)
        // Log the action
        await fetch(`/api/deals/${dealId}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'EMAIL_SENT',
            title: 'Email envoyé',
            description: `A: ${emailForm.to} — Objet: ${emailForm.subject}`,
          }),
        })
        await fetchDeal()
      } else {
        toast.error(data.error || 'Erreur envoi')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSendingEmail(false)
    }
  }

  function openMeetingForm() {
    const contactEmail = deal?.lead?.primary_contact?.email || ''
    setMeetingForm({
      subject: `Réunion — ${deal?.lead?.company_name || deal?.name || ''}`,
      date: new Date().toISOString().split('T')[0],
      startTime: '10:00',
      endTime: '10:30',
      attendees: contactEmail,
      withVideoConference: true,
    })
    setShowMeeting(true)
    setShowEmail(false)
  }

  async function handleCreateMeeting() {
    if (!meetingForm.subject.trim()) return
    setCreatingMeeting(true)
    try {
      const start = `${meetingForm.date}T${meetingForm.startTime}:00`
      const end = `${meetingForm.date}T${meetingForm.endTime}:00`
      const attendees = meetingForm.attendees
        .split(',')
        .map((e) => e.trim())
        .filter(Boolean)

      const res = await fetch('/api/calendar/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: meetingForm.subject,
          start,
          end,
          attendees,
          withVideoConference: meetingForm.withVideoConference,
        }),
      })
      const data = await res.json()
      if (data.success) {
        const createdProvider = meetingProviderFromUrl(data.event.onlineMeetingUrl)
        const providerLabel = createdProvider ? meetingProviderLabel(createdProvider) : null
        toast.success(providerLabel ? `Réunion ${providerLabel} créée` : 'Réunion créée')
        setShowMeeting(false)
        // Log the action
        await fetch(`/api/deals/${dealId}/actions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'MEETING',
            title: 'Réunion planifiée',
            description: `${meetingForm.subject} — ${meetingForm.date} ${meetingForm.startTime}${providerLabel ? ` (${providerLabel})` : ''}`,
          }),
        })
        await fetchDeal()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setCreatingMeeting(false)
    }
  }

  async function handleDeleteDeal() {
    if (!confirm('Supprimer cette transaction ?')) return
    await fetch(`/api/deals/${dealId}`, { method: 'DELETE' })
    toast.success('Transaction supprimée')
    onUpdated()
    onClose()
  }

  async function handleAddActivity() {
    if (!activityDesc.trim()) return
    await fetch(`/api/deals/${dealId}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: activityType,
        title: `${activityTypes.find((t) => t.value === activityType)?.label || 'Activité'}`,
        description: activityDesc,
      }),
    })
    setActivityDesc('')
    setShowAddActivity(false)
    await fetchDeal()
  }

  function startEdit(field: string, currentValue: string) {
    setEditingField(field)
    setEditValue(currentValue)
  }

  const priorityLabels: Record<string, string> = { low: 'Faible', medium: 'Moyen', high: 'Élevé' }

  return (
    <>
      {/* Overlay */}
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40" onClick={onClose} />

      {/* Panel */}
      <div className="fixed right-0 top-0 bottom-0 w-full max-w-[480px] bg-[var(--bg-card)] border-l border-[var(--border-color)] z-50 overflow-y-auto shadow-2xl animate-in slide-in-from-right">
        {loading || !deal ? (
          <div className="flex items-center justify-center h-full">
            <p className="text-sm text-[var(--text-tertiary)]">Chargement...</p>
          </div>
        ) : (
          <div className="flex flex-col h-full">
            {/* Header */}
            <div className="p-6 border-b border-[var(--border-color)]">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0">
                  {editingField === 'name' ? (
                    <input
                      autoFocus
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      onBlur={() => saveField('name', editValue)}
                      onKeyDown={(e) => e.key === 'Enter' && saveField('name', editValue)}
                      className="text-lg font-bold text-[var(--text-primary)] bg-transparent border-b border-indigo-500 outline-none w-full"
                    />
                  ) : (
                    <h2
                      onClick={() => startEdit('name', deal.name)}
                      className="text-lg font-bold text-[var(--text-primary)] cursor-pointer hover:text-[var(--indigo-text)] transition truncate"
                    >
                      {deal.name}
                    </h2>
                  )}
                  <span
                    className="inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium mt-1"
                    style={{
                      borderColor: deal.stage.color,
                      color: deal.stage.color,
                      backgroundColor: `${deal.stage.color}20`,
                    }}
                  >
                    {deal.stage.name}
                  </span>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button
                    onClick={handleDeleteDeal}
                    className="text-[var(--text-tertiary)] hover:text-[var(--red-text)] transition text-sm p-1"
                  >
                    🗑️
                  </button>
                  <button
                    onClick={onClose}
                    className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition text-sm p-1"
                  >
                    ✕
                  </button>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="flex-1 p-6 space-y-8 overflow-y-auto">
              {/* Section 1 — Infos */}
              <section className="space-y-2">
                <h3 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                  Informations
                </h3>
                <div className="space-y-1.5">
                  {/* Entreprise */}
                  <div className="flex items-center justify-between py-1.5 group">
                    <span className="text-xs text-[var(--text-tertiary)] w-28 shrink-0">
                      Entreprise
                    </span>
                    <span className="text-xs text-[var(--text-content)]">
                      {deal.lead?.company_name || '—'}
                    </span>
                  </div>
                  {/* Montant */}
                  <div
                    className="flex items-center justify-between py-1.5 group cursor-pointer"
                    onClick={() => startEdit('amount', String(deal.amount || ''))}
                  >
                    <span className="text-xs text-[var(--text-tertiary)] w-28 shrink-0">
                      Montant
                    </span>
                    {editingField === 'amount' ? (
                      <input
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveField('amount', editValue)}
                        onKeyDown={(e) => e.key === 'Enter' && saveField('amount', editValue)}
                        className="text-xs text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-0.5 w-32 outline-none"
                      />
                    ) : (
                      <span className="text-xs text-[var(--text-content)] group-hover:text-[var(--indigo-text)] transition">
                        {deal.amount ? `${deal.amount.toLocaleString()} ${deal.currency}` : '—'}
                      </span>
                    )}
                  </div>
                  {/* Date closing */}
                  <div
                    className="flex items-center justify-between py-1.5 group cursor-pointer"
                    onClick={() =>
                      startEdit(
                        'closeDate',
                        deal.close_date
                          ? new Date(deal.close_date).toISOString().split('T')[0]
                          : '',
                      )
                    }
                  >
                    <span className="text-xs text-[var(--text-tertiary)] w-28 shrink-0">
                      Date closing
                    </span>
                    {editingField === 'closeDate' ? (
                      <input
                        type="date"
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveField('closeDate', editValue)}
                        className="text-xs text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-0.5 outline-none"
                      />
                    ) : (
                      <span className="text-xs text-[var(--text-content)] group-hover:text-[var(--indigo-text)] transition">
                        {deal.close_date
                          ? new Date(deal.close_date).toLocaleDateString('fr-CH')
                          : '—'}
                      </span>
                    )}
                  </div>
                  {/* Propriétaire */}
                  <div
                    className="flex items-center justify-between py-1.5 group cursor-pointer"
                    onClick={() => startEdit('owner', deal.owner || '')}
                  >
                    <span className="text-xs text-[var(--text-tertiary)] w-28 shrink-0">
                      Propriétaire
                    </span>
                    {editingField === 'owner' ? (
                      <input
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onBlur={() => saveField('owner', editValue)}
                        onKeyDown={(e) => e.key === 'Enter' && saveField('owner', editValue)}
                        className="text-xs text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-0.5 w-32 outline-none"
                      />
                    ) : (
                      <span className="text-xs text-[var(--text-content)] group-hover:text-[var(--indigo-text)] transition">
                        {deal.owner || '—'}
                      </span>
                    )}
                  </div>
                  {/* Priorité */}
                  <div
                    className="flex items-center justify-between py-1.5 group cursor-pointer"
                    onClick={() => startEdit('priority', deal.priority || '')}
                  >
                    <span className="text-xs text-[var(--text-tertiary)] w-28 shrink-0">
                      Priorité
                    </span>
                    {editingField === 'priority' ? (
                      <select
                        autoFocus
                        value={editValue}
                        onChange={(e) => {
                          setEditValue(e.target.value)
                          saveField('priority', e.target.value)
                        }}
                        onBlur={() => setEditingField(null)}
                        className="text-xs text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-0.5 outline-none"
                      >
                        <option value="">—</option>
                        <option value="low">Faible</option>
                        <option value="medium">Moyen</option>
                        <option value="high">Élevé</option>
                      </select>
                    ) : (
                      <span className="text-xs text-[var(--text-content)] group-hover:text-[var(--indigo-text)] transition">
                        {priorityLabels[deal.priority || ''] || '—'}
                      </span>
                    )}
                  </div>
                  {/* Phase */}
                  <div
                    className="flex items-center justify-between py-1.5 group cursor-pointer"
                    onClick={() => startEdit('stageId', deal.stage_id)}
                  >
                    <span className="text-xs text-[var(--text-tertiary)] w-28 shrink-0">Phase</span>
                    {editingField === 'stageId' ? (
                      <select
                        autoFocus
                        value={editValue}
                        onChange={(e) => {
                          setEditValue(e.target.value)
                          saveField('stageId', e.target.value)
                        }}
                        onBlur={() => setEditingField(null)}
                        className="text-xs text-[var(--text-primary)] bg-[var(--bg-input)] border border-[var(--border-color)] rounded px-2 py-0.5 outline-none"
                      >
                        {stages.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-xs text-[var(--text-content)] group-hover:text-[var(--indigo-text)] transition">
                        {deal.stage.name}
                      </span>
                    )}
                  </div>
                </div>
              </section>

              {/* Section 2 — Prochaine étape */}
              <section className="space-y-3">
                <h3 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                  Prochaine étape
                </h3>
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)]/30 p-3 space-y-2.5">
                  <div>
                    <label className="text-[10px] text-[var(--text-tertiary)]">Action</label>
                    <input
                      type="text"
                      value={nextAction}
                      onChange={(e) => setNextAction(e.target.value)}
                      placeholder="Ex: Envoyer la proposition, Relancer par email..."
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--text-tertiary)]">Date limite</label>
                    <input
                      type="date"
                      value={nextActionDate}
                      onChange={(e) => setNextActionDate(e.target.value)}
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--text-tertiary)]">Statut</label>
                    <div className="flex gap-1.5 mt-1">
                      <button
                        onClick={() =>
                          setBlockingStatus(
                            blockingStatus === 'action_needed' ? '' : 'action_needed',
                          )
                        }
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                          blockingStatus === 'action_needed'
                            ? 'border-red-600 bg-[var(--red-bg)] text-[var(--red-text)]'
                            : 'border-[var(--border-color)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
                        }`}
                      >
                        Action requise
                      </button>
                      <button
                        onClick={() =>
                          setBlockingStatus(
                            blockingStatus === 'awaiting_client' ? '' : 'awaiting_client',
                          )
                        }
                        className={`rounded-full border px-2.5 py-1 text-[10px] font-medium transition ${
                          blockingStatus === 'awaiting_client'
                            ? 'border-yellow-600 bg-[var(--yellow-bg)] text-[var(--yellow-text)]'
                            : 'border-[var(--border-color)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'
                        }`}
                      >
                        Attente client
                      </button>
                    </div>
                  </div>
                  <button
                    onClick={saveNextAction}
                    disabled={savingNextAction}
                    className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                  >
                    {savingNextAction ? 'Sauvegarde...' : 'Sauvegarder'}
                  </button>
                </div>
              </section>

              {/* Section 3 — Entreprise liée */}
              {deal.lead && (
                <section className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)]/30 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        {deal.lead.company_name}
                      </p>
                      <p className="text-[10px] text-[var(--text-tertiary)]">
                        {[deal.lead.industry, deal.lead.country].filter(Boolean).join(' · ') || '—'}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {deal.lead.icp_score != null && (
                        <span
                          className={`text-[10px] font-bold ${deal.lead.icp_score >= 70 ? 'text-[var(--emerald-text)]' : deal.lead.icp_score >= 40 ? 'text-[var(--yellow-text)]' : 'text-[var(--text-tertiary)]'}`}
                        >
                          ICP {deal.lead.icp_score}
                        </span>
                      )}
                      {deal.lead.signals.length > 0 && (
                        <span className="text-[10px] text-[var(--text-tertiary)]">
                          {deal.lead.signals.length} signal{deal.lead.signals.length > 1 ? 'x' : ''}
                        </span>
                      )}
                    </div>
                  </div>
                  <Link
                    href={`/crm/companies/${deal.lead.id}`}
                    className="text-[10px] text-[var(--accent-text)] hover:text-[var(--accent-text)] transition"
                  >
                    Voir la fiche →
                  </Link>
                </section>
              )}

              {/* Section 3 — Contacts */}
              {deal.lead && deal.lead.contacts.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                    Contacts
                  </h3>
                  {deal.lead.contacts.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)]/20 p-2.5 flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-medium text-[var(--text-primary)]">
                          {c.full_name || '—'}
                        </p>
                        {c.job_title && (
                          <p className="text-[10px] text-[var(--text-tertiary)]">{c.job_title}</p>
                        )}
                      </div>
                      <div className="flex gap-1">
                        {c.email && (
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(c.email!)
                              toast.success('Email copié')
                            }}
                            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
                            title={c.email}
                          >
                            📧
                          </button>
                        )}
                        {c.phone && (
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(c.phone!)
                              toast.success('Tél copié')
                            }}
                            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
                            title={c.phone}
                          >
                            📞
                          </button>
                        )}
                        {c.linkedin_url && (
                          <a
                            href={c.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
                          >
                            💼
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </section>
              )}

              {/* Section 4 — Notes */}
              <section className="space-y-2">
                <h3 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                  Notes
                </h3>
                <textarea
                  value={notes}
                  onChange={(e) => handleNotesChange(e.target.value)}
                  placeholder="Ajouter des notes..."
                  rows={3}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
                />
              </section>

              {/* Section 5 — Historique */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                    Historique
                  </h3>
                  <button
                    onClick={() => setShowAddActivity((v) => !v)}
                    className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
                  >
                    + Activité
                  </button>
                </div>

                {showAddActivity && (
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 space-y-2">
                    <select
                      value={activityType}
                      onChange={(e) => setActivityType(e.target.value)}
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-content)] outline-none"
                    >
                      {activityTypes.map((t) => (
                        <option key={t.value} value={t.value}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={activityDesc}
                      onChange={(e) => setActivityDesc(e.target.value)}
                      placeholder="Description..."
                      rows={2}
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none resize-none"
                    />
                    <button
                      onClick={handleAddActivity}
                      disabled={!activityDesc.trim()}
                      className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                    >
                      Ajouter
                    </button>
                  </div>
                )}

                <div className="space-y-0.5">
                  {deal.actions.map((a) => (
                    <div
                      key={a.id}
                      className="flex items-start gap-2.5 py-2 border-b border-[var(--border-color)]"
                    >
                      <span className="text-xs mt-0.5">{actionIcons[a.type] || '📌'}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-[11px] text-[var(--text-content)]">{a.title}</p>
                        {a.description && (
                          <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                            {a.description}
                          </p>
                        )}
                      </div>
                      <span className="text-[10px] text-[var(--text-tertiary)] shrink-0">
                        {timeAgo(a.created_at)}
                      </span>
                    </div>
                  ))}
                  {deal.actions.length === 0 && (
                    <p className="text-[10px] text-[var(--text-tertiary)] py-4 text-center">
                      Aucune activité
                    </p>
                  )}
                </div>
              </section>

              {/* Section 6 — Actions rapides */}
              <section className="space-y-3 pt-2 border-t border-[var(--border-color)]">
                <h3 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                  Actions rapides
                </h3>
                <div className="flex gap-2">
                  <button
                    onClick={openEmailForm}
                    disabled={!deal.lead?.primary_contact?.email}
                    className="flex-1 rounded-lg border border-[var(--blue-border)]/60 bg-blue-900/20 py-2 text-[10px] text-[var(--blue-text)] hover:bg-[var(--blue-bg)] disabled:opacity-30 disabled:cursor-not-allowed transition"
                  >
                    📧 Email
                  </button>
                  <button
                    onClick={openMeetingForm}
                    className="flex-1 rounded-lg border border-[var(--indigo-border)]/60 bg-[var(--indigo-bg)] py-2 text-[10px] text-[var(--indigo-text)] hover:bg-[var(--indigo-bg)] transition"
                  >
                    📅 Réunion
                  </button>
                  {deal.lead?.primary_contact?.phone && (
                    <button
                      onClick={() => {
                        navigator.clipboard.writeText(deal.lead!.primary_contact!.phone!)
                        toast.success('Tél copié')
                      }}
                      className="flex-1 rounded-lg border border-[var(--border-color)] py-2 text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-content)] hover:border-[var(--border-color)] transition"
                    >
                      📞 Tél
                    </button>
                  )}
                  {deal.lead?.primary_contact?.linkedin_url && (
                    <a
                      href={deal.lead.primary_contact.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 rounded-lg border border-[var(--border-color)] py-2 text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-content)] hover:border-[var(--border-color)] transition text-center"
                    >
                      💼 LinkedIn
                    </a>
                  )}
                </div>

                {/* Inline email form */}
                {showEmail && (
                  <div className="rounded-lg border border-[var(--blue-border)]/40 bg-[var(--blue-bg)] p-3 space-y-2">
                    <div>
                      <label className="text-[10px] text-[var(--text-tertiary)]">
                        Destinataire
                      </label>
                      <input
                        value={emailForm.to}
                        onChange={(e) => setEmailForm((p) => ({ ...p, to: e.target.value }))}
                        className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none mt-0.5"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[var(--text-tertiary)]">Objet</label>
                      <input
                        value={emailForm.subject}
                        onChange={(e) => setEmailForm((p) => ({ ...p, subject: e.target.value }))}
                        className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none mt-0.5"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[var(--text-tertiary)]">Message</label>
                      <textarea
                        value={emailForm.body}
                        onChange={(e) => setEmailForm((p) => ({ ...p, body: e.target.value }))}
                        rows={4}
                        placeholder="Votre message..."
                        className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none resize-none mt-0.5"
                      />
                    </div>
                    <p className="text-[9px] text-[var(--text-tertiary)]">
                      Envoyé via Unipile avec suivi d&apos;ouverture
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        onClick={handleSendEmail}
                        disabled={sendingEmail || !emailForm.body.trim()}
                        className="rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-500 disabled:opacity-50 transition"
                      >
                        {sendingEmail ? 'Envoi...' : 'Envoyer'}
                      </button>
                      <button
                        onClick={() => setShowEmail(false)}
                        className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}

                {/* Inline meeting form */}
                {showMeeting && (
                  <div className="rounded-lg border border-[var(--indigo-border)]/40 bg-[var(--indigo-bg)] p-3 space-y-2">
                    <input
                      value={meetingForm.subject}
                      onChange={(e) => setMeetingForm((p) => ({ ...p, subject: e.target.value }))}
                      placeholder="Titre"
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                    />
                    <div className="grid grid-cols-3 gap-1.5">
                      <input
                        type="date"
                        value={meetingForm.date}
                        onChange={(e) => setMeetingForm((p) => ({ ...p, date: e.target.value }))}
                        className="rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                      />
                      <input
                        type="time"
                        value={meetingForm.startTime}
                        onChange={(e) =>
                          setMeetingForm((p) => ({ ...p, startTime: e.target.value }))
                        }
                        className="rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                      />
                      <input
                        type="time"
                        value={meetingForm.endTime}
                        onChange={(e) => setMeetingForm((p) => ({ ...p, endTime: e.target.value }))}
                        className="rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-[var(--text-tertiary)]">
                        Invités (emails séparés par virgules)
                      </label>
                      <input
                        value={meetingForm.attendees}
                        onChange={(e) =>
                          setMeetingForm((p) => ({ ...p, attendees: e.target.value }))
                        }
                        placeholder="jean@example.com, marie@example.com"
                        className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none mt-0.5"
                      />
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={meetingForm.withVideoConference}
                        onChange={(e) =>
                          setMeetingForm((p) => ({ ...p, withVideoConference: e.target.checked }))
                        }
                        className="rounded border-[var(--border-color)] bg-[var(--bg-input)] text-indigo-500"
                      />
                      <span className="text-[10px] text-[var(--text-secondary)]">
                        Lien {meetingProviderLabel(meetingProvider)}
                      </span>
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        onClick={handleCreateMeeting}
                        disabled={creatingMeeting || !meetingForm.subject.trim()}
                        className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                      >
                        {creatingMeeting ? 'Création...' : 'Créer la réunion'}
                      </button>
                      <button
                        onClick={() => setShowMeeting(false)}
                        className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                      >
                        Annuler
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
