'use client'

import { useState, useEffect, useMemo } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import ContactsPanel from '@/components/ContactsPanel'
import { getFirmographics, type LeadWithOptionalGC } from '@/lib/global-companies/read-helpers'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Signal {
  id: string
  type: string
  title: string
  description: string | null
  source_url: string | null
  detected_at: string | Date
}

interface Contact {
  id: string
  full_name: string | null
  first_name: string | null
  last_name: string | null
  job_title: string | null
  email: string | null
  phone: string | null
  linkedin_url: string | null
}

interface Action {
  id: string
  type: string
  title: string
  description: string | null
  created_at: string | Date
}

interface WorkspaceUser {
  id: string
  full_name: string | null
  email: string
}

interface Lead extends LeadWithOptionalGC {
  id: string
  company_name: string
  domain: string | null
  phone: string | null
  email: string | null
  address: string | null
  industry: string | null
  country: string | null
  employee_count: number | null
  crm_status: string | null
  crm_status_note: string | null
  icp_score: number | null
  timing_score: number | null
  ai_summary: string | null
  ai_reason: string | null
  target_persona: string | null
  linkedin_company: string | null
  linkedin_company_id: string | null
  source: string
  primary_contact_id: string | null
  owner_id: string | null
  owner: WorkspaceUser | null
  has_ai_summary: boolean
  has_signals: boolean
  has_contacts: boolean
  has_icp_score: boolean
  signals: Signal[]
  contacts: Contact[]
  actions: Action[]
}

const statuses = [
  {
    key: 'new',
    label: 'Nouveau',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
  },
  {
    key: 'contacted',
    label: 'Contacté',
    color: 'border-[var(--yellow-border)] bg-[var(--yellow-bg)] text-[var(--yellow-text)]',
  },
  {
    key: 'in_discussion',
    label: 'En discussion',
    color: 'border-[var(--orange-border)] bg-[var(--orange-bg)] text-[var(--orange-text)]',
  },
  {
    key: 'won',
    label: 'Gagné',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
  },
  {
    key: 'lost',
    label: 'Perdu',
    color: 'border-[var(--red-border)] bg-[var(--red-bg)] text-[var(--red-text)]',
  },
]

const signalConfig: Record<string, { icon: string; color: string }> = {
  FUNDRAISING: {
    icon: '💰',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
  },
  HIRING: {
    icon: '👥',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
  },
  EXPANSION: {
    icon: '🌍',
    color: 'border-[var(--purple-border)] bg-[var(--purple-bg)] text-[var(--purple-text)]',
  },
  NEWS: {
    icon: '📰',
    color: 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)]',
  },
}

const actionIcons: Record<string, string> = {
  EMAIL_SENT: '📧',
  LINKEDIN_INVITE_SENT: '💼',
  LINKEDIN_MESSAGE_SENT: '💬',
  CALL_MADE: '📞',
  NOTE_ADDED: '📝',
  STATUS_CHANGED: '🔵',
}

// ── Company Contact Section ────────────────────────────────────────────────

function CompanyContactField({
  icon,
  label,
  value,
  type,
  leadId,
  field,
  onUpdate,
  loading,
}: {
  icon: string
  label: string
  value: string | null
  type?: string
  leadId: string
  field: string
  onUpdate: (data: Partial<Lead>) => void
  loading?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [input, setInput] = useState(value || '')

  async function handleSave() {
    try {
      const res = await fetch(`/api/leads/${leadId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: input.trim() || null }),
      })
      if (res.ok) {
        toast.success(`${label} sauvegardé`)
        onUpdate({ [field]: input.trim() || null })
        setEditing(false)
      } else {
        toast.error('Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  if (editing) {
    return (
      <div className="flex gap-2 items-center">
        <span className="text-xs shrink-0">{icon}</span>
        <input
          type={type || 'text'}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={label}
          autoFocus
          onKeyDown={(e) => e.key === 'Enter' && handleSave()}
          className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
        />
        <button
          onClick={handleSave}
          className="text-[10px] text-[var(--emerald-text)] hover:underline"
        >
          OK
        </button>
        <button
          onClick={() => {
            setEditing(false)
            setInput(value || '')
          }}
          className="text-[10px] text-[var(--text-tertiary)] hover:underline"
        >
          Annuler
        </button>
      </div>
    )
  }

  if (value) {
    const href = type === 'tel' ? `tel:${value}` : type === 'email' ? `mailto:${value}` : undefined
    return (
      <div className="flex items-center gap-2 group">
        <span className="text-xs">{icon}</span>
        {href ? (
          <a
            href={href}
            className="text-xs text-[var(--accent-text)] hover:underline flex-1 truncate"
          >
            {value}
          </a>
        ) : (
          <span className="text-xs text-[var(--text-content)] flex-1 truncate">{value}</span>
        )}
        <button
          onClick={() => {
            setEditing(true)
            setInput(value)
          }}
          className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] opacity-0 group-hover:opacity-100 transition"
        >
          Modifier
        </button>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2">
        <span className="text-xs">{icon}</span>
        <div className="h-3 w-28 animate-pulse rounded bg-[var(--border-color)]" />
      </div>
    )
  }

  return (
    <div className="flex items-center gap-2">
      <span className="text-xs">{icon}</span>
      <span className="text-xs text-[var(--text-tertiary)] flex-1">—</span>
      <button
        onClick={() => setEditing(true)}
        className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
      >
        Ajouter
      </button>
    </div>
  )
}

function OwnerSection({
  lead,
  workspaceUsers,
  onUpdate,
}: {
  lead: Lead
  workspaceUsers: WorkspaceUser[]
  onUpdate: (data: Partial<Lead>) => void
}) {
  async function changeOwner(ownerId: string | null) {
    try {
      const res = await fetch(`/api/leads/${lead.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ owner_id: ownerId }),
      })
      if (res.ok) {
        const newOwner = ownerId ? workspaceUsers.find((u) => u.id === ownerId) || null : null
        onUpdate({ owner_id: ownerId, owner: newOwner } as Partial<Lead>)
      }
    } catch {
      /* silent */
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5 space-y-2">
      <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
        Propriétaire
      </h3>
      <select
        value={lead.owner_id || ''}
        onChange={(e) => changeOwner(e.target.value || null)}
        className="w-full rounded-md border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--focus-border)]"
      >
        <option value="">Non assigné</option>
        {workspaceUsers.map((u) => (
          <option key={u.id} value={u.id}>
            {u.full_name || u.email}
          </option>
        ))}
      </select>
    </section>
  )
}

function CompanyContactSection({
  lead,
  enriching,
  onUpdate,
}: {
  lead: Lead
  enriching: boolean
  onUpdate: (data: Partial<Lead>) => void
}) {
  return (
    <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5 space-y-2.5">
      <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
        Contact entreprise
      </h3>

      {enriching && (
        <div className="overflow-hidden rounded-md border border-[var(--blue-border)] bg-[var(--blue-bg)]">
          <div className="flex items-center gap-2 px-2.5 py-1.5">
            <svg
              className="h-3 w-3 shrink-0 animate-spin text-[var(--blue-text)]"
              viewBox="0 0 24 24"
              fill="none"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="3"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
              />
            </svg>
            <span className="text-[10px] text-[var(--blue-text)]">Recherche en cours…</span>
          </div>
          <div className="relative h-0.5 w-full bg-[var(--blue-border)]">
            <div
              className="absolute h-full bg-[var(--blue-text)] opacity-50"
              style={{ width: '40%', animation: 'enrich-bar 1.5s ease-in-out infinite' }}
            />
            <style>{`@keyframes enrich-bar { 0% { left: -40%; } 100% { left: 100%; } }`}</style>
          </div>
        </div>
      )}

      {lead.domain ? (
        <div className="flex items-center gap-2 group">
          <span className="text-xs">🌐</span>
          <a
            href={`https://${lead.domain}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-[var(--accent-text)] hover:underline flex-1 truncate"
          >
            {lead.domain}
          </a>
        </div>
      ) : enriching ? (
        <div className="flex items-center gap-2">
          <span className="text-xs">🌐</span>
          <div className="h-3 w-28 animate-pulse rounded bg-[var(--border-color)]" />
        </div>
      ) : (
        <CompanyContactField
          icon="🌐"
          label="Site web (domaine)"
          value={null}
          leadId={lead.id}
          field="domain"
          onUpdate={onUpdate}
        />
      )}
      {lead.linkedin_company ? (
        <div className="flex items-center gap-2">
          <span className="text-xs">💼</span>
          <a
            href={lead.linkedin_company}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-[var(--accent-text)] hover:underline flex-1 truncate"
          >
            LinkedIn
          </a>
        </div>
      ) : enriching ? (
        <div className="flex items-center gap-2">
          <span className="text-xs">💼</span>
          <div className="h-3 w-24 animate-pulse rounded bg-[var(--border-color)]" />
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="text-xs">💼</span>
          <span className="text-xs text-[var(--text-tertiary)] flex-1">—</span>
        </div>
      )}
      <CompanyContactField
        icon="📞"
        label="Téléphone"
        value={lead.phone}
        type="tel"
        leadId={lead.id}
        field="phone"
        onUpdate={onUpdate}
        loading={enriching && !lead.phone}
      />
      <CompanyContactField
        icon="📧"
        label="Email"
        value={lead.email}
        type="email"
        leadId={lead.id}
        field="email"
        onUpdate={onUpdate}
        loading={enriching && !lead.email}
      />
      <CompanyContactField
        icon="📍"
        label="Adresse"
        value={lead.address}
        leadId={lead.id}
        field="address"
        onUpdate={onUpdate}
        loading={enriching && !lead.address}
      />
      <CompanyContactField
        icon="🏭"
        label="Secteur"
        value={lead.industry}
        leadId={lead.id}
        field="industry"
        onUpdate={onUpdate}
        loading={enriching && !lead.industry}
      />
    </section>
  )
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

interface MessageItem {
  id: string
  channel: string
  direction: string
  subject: string | null
  body: string
  from_email: string | null
  to_email: string | null
  created_at: string
  contact: { id: string; full_name: string | null; email: string | null } | null
}

const channelIcons: Record<string, string> = {
  email: '📧',
  linkedin_message: '💬',
  linkedin_invite: '💼',
}

function MessageHistory({ leadId }: { leadId: string }) {
  const [messages, setMessages] = useState<MessageItem[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<'all' | 'email' | 'linkedin'>('all')

  useEffect(() => {
    fetch(`/api/leads/${leadId}/messages`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMessages(d.messages || [])
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [leadId])

  const filtered =
    filter === 'all'
      ? messages
      : messages.filter((m) =>
          filter === 'email' ? m.channel === 'email' : m.channel.startsWith('linkedin'),
        )

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12 gap-2">
        <Spinner />
        <p className="text-xs text-[var(--text-tertiary)]">Chargement des échanges...</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {/* Filter */}
      <div className="flex gap-1">
        {(['all', 'email', 'linkedin'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-lg px-3 py-1 text-[10px] font-medium transition ${filter === f ? 'bg-[var(--indigo-bg)] border border-[var(--indigo-border)]/60 text-[var(--indigo-text)]' : 'border border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}
          >
            {f === 'all'
              ? `Tout (${messages.length})`
              : f === 'email'
                ? `Emails (${messages.filter((m) => m.channel === 'email').length})`
                : `LinkedIn (${messages.filter((m) => m.channel.startsWith('linkedin')).length})`}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="text-sm text-[var(--text-tertiary)] text-center py-12">
          Aucun échange enregistré
        </p>
      ) : (
        <div className="space-y-2">
          {filtered.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg border p-3 ${
                msg.direction === 'sent'
                  ? 'border-[var(--indigo-border)]/30 bg-[var(--indigo-bg)] ml-8'
                  : 'border-[var(--border-color)] bg-[var(--bg-card)] mr-8'
              }`}
            >
              <div className="flex items-center justify-between mb-1">
                <div className="flex items-center gap-2">
                  <span className="text-xs">{channelIcons[msg.channel] || '📌'}</span>
                  <span
                    className={`text-[10px] font-medium ${msg.direction === 'sent' ? 'text-[var(--indigo-text)]' : 'text-[var(--emerald-text)]'}`}
                  >
                    {msg.direction === 'sent'
                      ? 'Moi'
                      : msg.contact?.full_name || msg.from_email || 'Contact'}
                  </span>
                  <span className="text-[9px] text-[var(--text-tertiary)]">
                    {msg.channel === 'email' ? 'email' : 'LinkedIn'}
                  </span>
                </div>
                <span className="text-[10px] text-[var(--text-tertiary)]">
                  {timeAgo(msg.created_at)}
                </span>
              </div>
              {msg.subject && (
                <p className="text-[10px] text-[var(--text-tertiary)] mb-1">
                  Objet : {msg.subject}
                </p>
              )}
              <p className="text-xs text-[var(--text-content)] leading-relaxed whitespace-pre-wrap">
                {msg.body.length > 300 ? msg.body.slice(0, 300) + '...' : msg.body}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function ScoreBar({ label, score }: { label: string; score: number | null }) {
  if (score == null) return null
  const pct = Math.min(100, score)
  const color = score >= 70 ? 'bg-emerald-500' : score >= 40 ? 'bg-yellow-500' : 'bg-red-500'
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs">
        <span className="text-[var(--text-secondary)]">{label}</span>
        <span className="text-[var(--text-content)]">{score}/100</span>
      </div>
      <div className="w-full h-2 bg-[var(--bg-input)] rounded-full overflow-hidden">
        <div
          className={`h-full ${color} rounded-full transition-all`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

function timeAgo(date: string | Date): string {
  const d = new Date(date)
  const now = new Date()
  const diff = now.getTime() - d.getTime()
  const mins = Math.floor(diff / 60000)
  if (mins < 60) return `il y a ${mins}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `il y a ${hours}h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `il y a ${days}j`
  const weeks = Math.floor(days / 7)
  return `il y a ${weeks} sem.`
}

export default function CompanyDetail({
  lead: initialLead,
  workspaceUsers = [],
}: {
  lead: Lead
  workspaceUsers?: WorkspaceUser[]
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [lead, setLead] = useState(initialLead)

  // Unified firmographic view — prefers GlobalCompany fields, falls back to Lead.
  // Re-computed on every render so enrichment spreads are reflected immediately.
  const firm = useMemo(() => getFirmographics(lead), [lead])

  // Auto-enrich: LinkedIn company profile → then website scraping
  const [enriching, setEnriching] = useState(false)

  useEffect(() => {
    let cancelled = false
    const needsLinkedin = !lead.domain || !lead.linkedin_company_id || !lead.linkedin_company
    const needsWebsite = !lead.phone || !lead.email || !lead.address
    if (!needsLinkedin && !needsWebsite) return

    async function enrich() {
      setEnriching(true)
      let updatedDomain = lead.domain

      try {
        // Step 1: LinkedIn enrichment
        if (needsLinkedin) {
          try {
            const res = await fetch(`/api/leads/${lead.id}/enrich-linkedin`, { method: 'POST' })
            const data = await res.json()
            if (
              !cancelled &&
              data.success &&
              data.enriched &&
              Object.keys(data.enriched).length > 0
            ) {
              setLead((prev) => ({ ...prev, ...data.enriched }))
              updatedDomain = data.enriched.domain || updatedDomain
            }
          } catch {}
        }

        // Step 2: Website scraping
        const hasDomain = updatedDomain || lead.domain
        if (hasDomain && needsWebsite) {
          try {
            const res = await fetch(`/api/leads/${lead.id}/enrich-website`, { method: 'POST' })
            const data = await res.json()
            if (!cancelled && data.success) {
              if (data.botProtected) {
                toast('Site web protégé — informations à saisir manuellement', {
                  icon: '🔒',
                  duration: 4000,
                })
              } else if (data.enriched && Object.keys(data.enriched).length > 0) {
                setLead((prev) => ({ ...prev, ...data.enriched }))
              }
            }
          } catch {}
        }
      } finally {
        if (!cancelled) setEnriching(false)
      }
    }

    enrich()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lead.id])
  const initialTab = (['signals', 'contacts', 'history', 'notes'] as const).includes(
    searchParams.get('tab') as 'signals' | 'contacts' | 'history' | 'notes',
  )
    ? (searchParams.get('tab') as 'signals' | 'contacts' | 'history' | 'notes')
    : 'signals'
  const [activeTab, setActiveTab] = useState<'signals' | 'contacts' | 'history' | 'notes'>(
    initialTab,
  )
  const [generatingSummary, setGeneratingSummary] = useState(false)
  const [analyzingSignals, setAnalyzingSignals] = useState(false)
  const [noteText, setNoteText] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [editingContact, setEditingContact] = useState(false)
  const [creatingContact, setCreatingContact] = useState(false)

  // Create deal
  const [showCreateDeal, setShowCreateDeal] = useState(false)
  const [dealForm, setDealForm] = useState({
    name: '',
    amount: '',
    currency: 'CHF',
    closeDate: '',
    dealSource: '',
    nextAction: '',
    nextActionDate: '',
  })
  const [creatingDeal, setCreatingDeal] = useState(false)
  const [pipelineStages, setPipelineStages] = useState<{ id: string; name: string }[]>([])
  const [dealStageId, setDealStageId] = useState('')
  const [contactForm, setContactForm] = useState({
    full_name: '',
    job_title: '',
    email: '',
    phone: '',
    linkedin_url: '',
  })
  const [savingContact, setSavingContact] = useState(false)

  function startEditContact() {
    const pc = lead.contacts.find((c) => c.id === lead.primary_contact_id)
    setContactForm({
      full_name: pc?.full_name || `${pc?.first_name || ''} ${pc?.last_name || ''}`.trim() || '',
      job_title: pc?.job_title || '',
      email: pc?.email || '',
      phone: pc?.phone || '',
      linkedin_url: pc?.linkedin_url || '',
    })
    setEditingContact(true)
  }

  function startCreateContact() {
    setContactForm({ full_name: '', job_title: '', email: '', phone: '', linkedin_url: '' })
    setCreatingContact(true)
  }

  async function createContact() {
    if (!contactForm.full_name.trim() && !contactForm.email.trim()) {
      toast.error('Nom ou email requis')
      return
    }
    setSavingContact(true)
    try {
      const res = await fetch(`/api/leads/${lead.id}/create-contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm),
      })
      const data = await res.json()
      if (data.success) {
        setLead((prev) => ({
          ...prev,
          primary_contact_id: data.contact.id,
          contacts: [...prev.contacts, data.contact],
        }))
        setCreatingContact(false)
        toast.success('Contact créé et défini comme principal')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSavingContact(false)
    }
  }

  async function saveContact() {
    if (!lead.primary_contact_id) return
    setSavingContact(true)
    try {
      const res = await fetch(`/api/contacts/${lead.primary_contact_id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm),
      })
      const data = await res.json()
      if (data.success) {
        setLead((prev) => ({
          ...prev,
          contacts: prev.contacts.map((c) =>
            c.id === lead.primary_contact_id ? { ...c, ...contactForm } : c,
          ),
        }))
        setEditingContact(false)
        toast.success('Contact mis à jour')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSavingContact(false)
    }
  }

  async function changeStatus(status: string) {
    try {
      const res = await fetch(`/api/leads/${lead.id}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      const data = await res.json()
      if (data.success) {
        setLead((prev) => ({ ...prev, crm_status: status }))
        toast.success('Statut mis à jour')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  async function generateSummary() {
    setGeneratingSummary(true)
    try {
      const res = await fetch(`/api/leads/${lead.id}/generate-summary`, { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        toast.success(
          `Résumé généré${data.signalsCount ? ` + ${data.signalsCount} signal${data.signalsCount > 1 ? 'x' : ''}` : ''}`,
        )
        setLead((prev) => ({
          ...prev,
          ai_summary: data.summary ?? prev.ai_summary,
          ai_reason: data.reason ?? prev.ai_reason,
          icp_score: data.icp_score ?? prev.icp_score,
          timing_score: data.timing_score ?? prev.timing_score,
          has_ai_summary: true,
          has_signals: (data.signals?.length || 0) > 0 || prev.has_signals,
          signals:
            data.signals?.length > 0
              ? [
                  ...prev.signals,
                  ...data.signals.filter(
                    (s: Signal) => !prev.signals.some((ps) => ps.title === s.title),
                  ),
                ]
              : prev.signals,
        }))
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setGeneratingSummary(false)
    }
  }

  async function handleDeleteLead() {
    if (
      !confirm(
        `Supprimer ${lead.company_name} et toutes ses données ? Cette action est irréversible.`,
      )
    )
      return
    try {
      const res = await fetch('/api/leads/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: [lead.id] }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Entreprise supprimée')
        router.push('/crm/companies')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  async function openCreateDeal() {
    if (!lead.primary_contact_id) {
      toast.error('Définis un contact principal avant de créer un deal')
      setActiveTab('contacts')
      return
    }
    // Fetch pipeline stages
    try {
      const res = await fetch('/api/pipeline-stages')
      const data = await res.json()
      const stages = data.stages || []
      setPipelineStages(stages)
      setDealStageId(stages[0]?.id || '')
    } catch {
      /* ignore */
    }
    setDealForm({
      name: lead.company_name,
      amount: '',
      currency: 'CHF',
      closeDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
      dealSource: '',
      nextAction: '',
      nextActionDate: '',
    })
    setShowCreateDeal(true)
  }

  async function handleCreateDeal() {
    if (!dealForm.name.trim() || !dealStageId) return
    setCreatingDeal(true)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: dealForm.name,
          stageId: dealStageId,
          leadId: lead.id,
          amount: dealForm.amount ? parseFloat(dealForm.amount) : null,
          currency: dealForm.currency,
          closeDate: dealForm.closeDate || null,
          dealSource: dealForm.dealSource || null,
          nextAction: dealForm.nextAction || null,
          nextActionDate: dealForm.nextActionDate || null,
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Deal créé dans le pipeline')
        setShowCreateDeal(false)
        router.push('/pipeline')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setCreatingDeal(false)
    }
  }

  async function analyzeSignals() {
    setAnalyzingSignals(true)
    try {
      // Uses generate-summary which returns summary + signals in one call
      const res = await fetch(`/api/leads/${lead.id}/generate-summary`, { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        toast.success(
          `Résumé + ${data.signalsCount || 0} signal${(data.signalsCount || 0) > 1 ? 'x' : ''}`,
        )
        setLead((prev) => ({
          ...prev,
          ai_summary: data.summary ?? prev.ai_summary,
          ai_reason: data.reason ?? prev.ai_reason,
          icp_score: data.icp_score ?? prev.icp_score,
          timing_score: data.timing_score ?? prev.timing_score,
          has_ai_summary: true,
          has_signals: (data.signals?.length || 0) > 0 || prev.has_signals,
          signals:
            data.signals?.length > 0
              ? [
                  ...prev.signals,
                  ...data.signals.filter(
                    (s: Signal) => !prev.signals.some((ps) => ps.title === s.title),
                  ),
                ]
              : prev.signals,
        }))
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setAnalyzingSignals(false)
    }
  }

  async function addNote() {
    if (!noteText.trim()) return
    setSavingNote(true)
    try {
      const res = await fetch(`/api/leads/${lead.id}/add-note`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Note ajoutée', description: noteText }),
      })
      const data = await res.json()
      if (data.success) {
        setLead((prev) => ({ ...prev, actions: [data.action, ...prev.actions] }))
        setNoteText('')
        toast.success('Note ajoutée')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSavingNote(false)
    }
  }

  const tabs = [
    { key: 'signals' as const, label: 'Signaux & News', count: lead.signals.length },
    { key: 'contacts' as const, label: 'Contacts', count: lead.contacts.length },
    { key: 'history' as const, label: 'Historique', count: lead.actions.length },
    { key: 'notes' as const, label: 'Notes' },
  ]

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Header */}
      <div className="border-b border-[var(--border-color)] px-8 py-4">
        <div className="max-w-6xl mx-auto">
          <Link
            href="/crm/companies"
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ← Entreprises
          </Link>
          <div className="flex items-center justify-between mt-1">
            <div>
              <h1 className="text-lg font-bold">{firm.company_name}</h1>
              <div className="flex items-center gap-3 mt-1 text-xs text-[var(--text-tertiary)]">
                {firm.industry && <span>{firm.industry}</span>}
                {firm.country && <span>· {firm.country}</span>}
                {firm.employee_count && <span>· {firm.employee_count} employés</span>}
              </div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={openCreateDeal}
                className="rounded-lg bg-[var(--btn-secondary-bg)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
              >
                + Créer un deal
              </button>
              <button
                onClick={handleDeleteLead}
                className="rounded-lg border border-[var(--red-border)]/60 px-3 py-1.5 text-xs text-[var(--red-text)] hover:bg-[var(--red-bg)] transition"
              >
                Supprimer
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-8 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column — Company info */}
        <div className="space-y-5">
          {/* CRM Status */}
          <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Statut CRM
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {statuses.map((s) => (
                <button
                  key={s.key}
                  onClick={() => changeStatus(s.key)}
                  className={`rounded-full border px-3 py-1 text-[11px] font-medium transition ${
                    (lead.crm_status || 'new') === s.key
                      ? s.color
                      : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)] hover:text-[var(--text-content)] hover:border-[var(--border-color)]'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>

          {/* Propriétaire */}
          <OwnerSection
            lead={lead}
            workspaceUsers={workspaceUsers}
            onUpdate={(data) => setLead((prev) => ({ ...prev, ...data }))}
          />

          {/* Contact entreprise */}
          <CompanyContactSection
            lead={lead}
            enriching={enriching}
            onUpdate={(data) => setLead((prev) => ({ ...prev, ...data }))}
          />

          {/* Primary Contact */}
          <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
                Contact principal
              </h3>
              {lead.primary_contact_id && !editingContact && (
                <button
                  onClick={startEditContact}
                  className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
                >
                  Modifier
                </button>
              )}
            </div>
            {lead.primary_contact_id && editingContact ? (
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Nom complet</label>
                  <input
                    type="text"
                    value={contactForm.full_name}
                    onChange={(e) => setContactForm((f) => ({ ...f, full_name: e.target.value }))}
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Poste</label>
                  <input
                    type="text"
                    value={contactForm.job_title}
                    onChange={(e) => setContactForm((f) => ({ ...f, job_title: e.target.value }))}
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Email</label>
                  <input
                    type="email"
                    value={contactForm.email}
                    onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))}
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Téléphone</label>
                  <input
                    type="tel"
                    value={contactForm.phone}
                    onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))}
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">LinkedIn URL</label>
                  <input
                    type="url"
                    value={contactForm.linkedin_url}
                    onChange={(e) =>
                      setContactForm((f) => ({ ...f, linkedin_url: e.target.value }))
                    }
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div className="flex gap-1.5 pt-1">
                  <button
                    onClick={saveContact}
                    disabled={savingContact}
                    className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                  >
                    {savingContact ? 'Sauvegarde...' : 'Sauvegarder'}
                  </button>
                  <button
                    onClick={() => setEditingContact(false)}
                    className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : lead.primary_contact_id ? (
              (() => {
                const pc = lead.contacts.find((c) => c.id === lead.primary_contact_id)
                if (!pc)
                  return <p className="text-xs text-[var(--text-tertiary)]">Contact introuvable</p>
                return (
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-[var(--text-primary)]">
                      {pc.full_name || `${pc.first_name || ''} ${pc.last_name || ''}`.trim() || '—'}
                    </p>
                    {pc.job_title && (
                      <p className="text-xs text-[var(--text-secondary)]">{pc.job_title}</p>
                    )}
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-[var(--text-tertiary)] w-14 shrink-0">
                          Email
                        </span>
                        {pc.email ? (
                          <span className="text-xs text-[var(--text-content)] font-mono">
                            {pc.email}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[var(--text-tertiary)] italic">
                            Non renseigné
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-[var(--text-tertiary)] w-14 shrink-0">
                          Téléphone
                        </span>
                        {pc.phone ? (
                          <span className="text-xs text-[var(--text-content)] font-mono">
                            {pc.phone}
                          </span>
                        ) : (
                          <span className="text-[10px] text-[var(--text-tertiary)] italic">
                            Non renseigné
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-[var(--text-tertiary)] w-14 shrink-0">
                          LinkedIn
                        </span>
                        {pc.linkedin_url ? (
                          <a
                            href={pc.linkedin_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-[var(--accent-text)] hover:text-[var(--accent-text)] transition truncate"
                          >
                            Voir le profil →
                          </a>
                        ) : (
                          <span className="text-[10px] text-[var(--text-tertiary)] italic">
                            Non renseigné
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })()
            ) : creatingContact ? (
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Nom complet</label>
                  <input
                    type="text"
                    value={contactForm.full_name}
                    onChange={(e) => setContactForm((f) => ({ ...f, full_name: e.target.value }))}
                    placeholder="Jean Dupont"
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Poste</label>
                  <input
                    type="text"
                    value={contactForm.job_title}
                    onChange={(e) => setContactForm((f) => ({ ...f, job_title: e.target.value }))}
                    placeholder="CEO"
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Email</label>
                  <input
                    type="email"
                    value={contactForm.email}
                    onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))}
                    placeholder="jean@entreprise.com"
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Téléphone</label>
                  <input
                    type="tel"
                    value={contactForm.phone}
                    onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))}
                    placeholder="+41 79 123 45 67"
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">LinkedIn URL</label>
                  <input
                    type="url"
                    value={contactForm.linkedin_url}
                    onChange={(e) =>
                      setContactForm((f) => ({ ...f, linkedin_url: e.target.value }))
                    }
                    placeholder="https://linkedin.com/in/..."
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div className="flex gap-1.5 pt-1">
                  <button
                    onClick={createContact}
                    disabled={savingContact}
                    className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                  >
                    {savingContact ? 'Création...' : 'Créer le contact'}
                  </button>
                  <button
                    onClick={() => setCreatingContact(false)}
                    className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center py-2">
                <p className="text-xs text-[var(--text-tertiary)] mb-2">Aucun contact principal</p>
                <div className="flex gap-2 justify-center">
                  <button
                    onClick={startCreateContact}
                    className="rounded border border-[var(--indigo-border)]/60 bg-[var(--indigo-bg)] px-3 py-1 text-xs text-[var(--indigo-text)] hover:bg-[var(--indigo-bg)] transition"
                  >
                    + Ajouter manuellement
                  </button>
                  {lead.contacts.length > 0 && (
                    <button
                      onClick={() => setActiveTab('contacts')}
                      className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                    >
                      Choisir un existant
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>

          {/* Scores */}
          <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Scores
            </h3>
            {lead.has_icp_score || lead.icp_score != null ? (
              <div className="space-y-3">
                <ScoreBar label="ICP Score" score={lead.icp_score} />
                <ScoreBar label="Timing Score" score={lead.timing_score} />
              </div>
            ) : (
              <p className="text-xs text-[var(--text-tertiary)] italic">
                Non analysé — utilise le bouton &quot;Analyser&quot; ci-dessous
              </p>
            )}
          </section>

          {/* AI Summary */}
          <section className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
              Résumé IA
            </h3>
            {lead.ai_summary ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--text-content)] leading-relaxed">
                  {lead.ai_summary}
                </p>
                {lead.target_persona && (
                  <div className="mt-3 pt-3 border-t border-[var(--border-color)]">
                    <h4 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase mb-1">
                      Cible recommandee
                    </h4>
                    <p className="text-xs text-[var(--accent-text)] font-medium">
                      {lead.target_persona}
                    </p>
                  </div>
                )}
                {lead.ai_reason && (
                  <div className="mt-3 pt-3 border-t border-[var(--border-color)]">
                    <h4 className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase mb-1">
                      Raison de contacter
                    </h4>
                    <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                      {lead.ai_reason}
                    </p>
                  </div>
                )}
                <button
                  onClick={generateSummary}
                  disabled={generatingSummary}
                  className="rounded border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-tertiary)] disabled:opacity-50 transition inline-flex items-center gap-1.5 mt-2"
                >
                  {generatingSummary ? (
                    <>
                      <Spinner /> Analyse en cours...
                    </>
                  ) : (
                    '↻ Relancer une analyse'
                  )}
                </button>
              </div>
            ) : (
              <button
                onClick={generateSummary}
                disabled={generatingSummary}
                className="w-full rounded-lg border border-[var(--violet-border)]/60 bg-violet-900/20 px-4 py-2 text-xs text-[var(--violet-text)] hover:bg-violet-900/40 disabled:opacity-50 transition flex items-center justify-center gap-2"
              >
                {generatingSummary ? (
                  <>
                    <Spinner /> Analyse en cours (15-30s)...
                  </>
                ) : (
                  'Analyser cette entreprise →'
                )}
              </button>
            )}
          </section>
        </div>

        {/* Right column — Tabs */}
        <div className="lg:col-span-2">
          {/* Tab bar */}
          <div className="flex gap-0.5 mb-5 border-b border-[var(--border-color)]">
            {tabs.map((t) => (
              <button
                key={t.key}
                onClick={() => setActiveTab(t.key)}
                className={`px-4 py-2 text-sm transition border-b-2 ${
                  activeTab === t.key
                    ? 'border-indigo-500 text-[var(--text-primary)]'
                    : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-content)]'
                }`}
              >
                {t.label}
                {t.count != null && t.count > 0 && (
                  <span className="ml-1.5 text-[10px] text-[var(--text-tertiary)]">
                    ({t.count})
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Tab: Signals */}
          {activeTab === 'signals' && (
            <div className="space-y-3">
              {lead.signals.length > 0 ? (
                lead.signals.map((s) => {
                  const cfg = signalConfig[s.type] || signalConfig.NEWS
                  return (
                    <div key={s.id} className={`rounded-lg border ${cfg.color} p-4 space-y-1`}>
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium">
                          {cfg.icon} {s.title}
                        </span>
                        <span className="text-[10px] text-[var(--text-tertiary)]">
                          {timeAgo(s.detected_at)}
                        </span>
                      </div>
                      {s.description && (
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                          {s.description}
                        </p>
                      )}
                      {s.source_url && (
                        <a
                          href={s.source_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[10px] text-[var(--accent-text)] hover:text-[var(--accent-text)]"
                        >
                          Source →
                        </a>
                      )}
                    </div>
                  )
                })
              ) : (
                <div className="text-center py-12">
                  <p className="text-sm text-[var(--text-tertiary)]">Aucun signal détecté.</p>
                  <p className="text-xs text-[var(--text-tertiary)] mt-1">
                    Générez le résumé IA pour détecter les signaux automatiquement.
                  </p>
                </div>
              )}
            </div>
          )}

          {/* Tab: Contacts */}
          {activeTab === 'contacts' && (
            <ContactsPanel
              leadId={lead.id}
              companyName={lead.company_name}
              primaryContactId={lead.primary_contact_id}
              isGoogleMapsLead={lead.source === 'GOOGLE_MAPS'}
              onPrimaryContactChange={(contactId) =>
                setLead((prev) => ({ ...prev, primary_contact_id: contactId }))
              }
              onLeadUpdate={(data) => {
                if ('_refresh' in data) {
                  // Re-fetch lead data without full page reload
                  fetch(`/api/leads/${lead.id}`)
                    .then((r) => r.json())
                    .then((d) => {
                      if (d.lead) setLead((prev) => ({ ...prev, ...d.lead }))
                    })
                    .catch(() => {})
                } else {
                  setLead((prev) => ({ ...prev, ...data }))
                }
              }}
            />
          )}

          {/* Tab: History — real conversations */}
          {activeTab === 'history' && <MessageHistory leadId={lead.id} />}

          {/* Tab: Notes */}
          {activeTab === 'notes' && (
            <div className="space-y-4">
              <div className="space-y-2">
                <textarea
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Ajouter une note..."
                  rows={4}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-3 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
                />
                <button
                  onClick={addNote}
                  disabled={savingNote || !noteText.trim()}
                  className="rounded-lg bg-[var(--btn-secondary-bg)] px-4 py-1.5 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                >
                  {savingNote ? 'Sauvegarde...' : 'Ajouter la note'}
                </button>
              </div>
              {/* Show notes from history */}
              <div className="space-y-2 pt-2">
                {lead.actions
                  .filter((a) => a.type === 'NOTE_ADDED')
                  .map((a) => (
                    <div
                      key={a.id}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-4"
                    >
                      <p className="text-xs text-[var(--text-content)] leading-relaxed">
                        {a.description}
                      </p>
                      <p className="text-[10px] text-[var(--text-tertiary)] mt-2">
                        {timeAgo(a.created_at)}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      </div>
      {/* Create Deal Modal */}
      {showCreateDeal && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
          <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-5 border-b border-[var(--border-color)]">
              <h2 className="text-sm font-semibold font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
                Créer un deal — {lead.company_name}
              </h2>
              <button
                onClick={() => setShowCreateDeal(false)}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
              >
                ✕
              </button>
            </div>

            {/* Contact principal info */}
            <div className="px-5 pt-4">
              {(() => {
                const pc = lead.contacts.find((c) => c.id === lead.primary_contact_id)
                if (!pc) return null
                return (
                  <div className="rounded-lg border border-[var(--emerald-border)]/40 bg-[var(--emerald-bg)] p-3 mb-4">
                    <p className="text-[10px] text-[var(--emerald-text)] font-medium mb-1">
                      Contact principal lié au deal
                    </p>
                    <p className="text-xs text-[var(--text-primary)] font-medium">
                      {pc.full_name || '—'}
                      {pc.job_title ? ` — ${pc.job_title}` : ''}
                    </p>
                    <div className="flex gap-3 mt-1">
                      {pc.email && (
                        <span className="text-[10px] text-[var(--text-secondary)] font-mono">
                          {pc.email}
                        </span>
                      )}
                      {pc.phone && (
                        <span className="text-[10px] text-[var(--text-secondary)] font-mono">
                          {pc.phone}
                        </span>
                      )}
                    </div>
                  </div>
                )
              })()}
            </div>

            <div className="p-5 pt-0 space-y-4">
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">
                  Nom du deal <span className="text-[var(--red-text)]">*</span>
                </label>
                <input
                  value={dealForm.name}
                  onChange={(e) => setDealForm((p) => ({ ...p, name: e.target.value }))}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">
                  Phase <span className="text-[var(--red-text)]">*</span>
                </label>
                <select
                  value={dealStageId}
                  onChange={(e) => setDealStageId(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
                >
                  {pipelineStages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Montant</label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    value={dealForm.amount}
                    onChange={(e) => setDealForm((p) => ({ ...p, amount: e.target.value }))}
                    placeholder="0"
                    className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                  />
                  <select
                    value={dealForm.currency}
                    onChange={(e) => setDealForm((p) => ({ ...p, currency: e.target.value }))}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
                  >
                    <option>CHF</option>
                    <option>EUR</option>
                    <option>USD</option>
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Date de fermeture</label>
                <input
                  type="date"
                  value={dealForm.closeDate}
                  onChange={(e) => setDealForm((p) => ({ ...p, closeDate: e.target.value }))}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Source du deal</label>
                <select
                  value={dealForm.dealSource}
                  onChange={(e) => setDealForm((p) => ({ ...p, dealSource: e.target.value }))}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
                >
                  <option value="">—</option>
                  <option value="linkedin_outbound">LinkedIn Outbound</option>
                  <option value="cold_email">Cold Email</option>
                  <option value="referral">Referral</option>
                  <option value="inbound">Inbound</option>
                  <option value="other">Autre</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-xs text-[var(--text-secondary)]">Prochaine action</label>
                <div className="flex gap-2">
                  <input
                    value={dealForm.nextAction}
                    onChange={(e) => setDealForm((p) => ({ ...p, nextAction: e.target.value }))}
                    placeholder="Ex: Envoyer la proposition"
                    className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                  />
                  <input
                    type="date"
                    value={dealForm.nextActionDate}
                    onChange={(e) => setDealForm((p) => ({ ...p, nextActionDate: e.target.value }))}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
                  />
                </div>
              </div>
            </div>
            <div className="flex gap-3 p-5 border-t border-[var(--border-color)]">
              <button
                onClick={() => setShowCreateDeal(false)}
                className="flex-1 rounded-lg border border-[var(--border-color)] py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Annuler
              </button>
              <button
                onClick={handleCreateDeal}
                disabled={creatingDeal || !dealForm.name.trim() || !dealStageId}
                className="flex-1 rounded-lg bg-[var(--btn-secondary-bg)] py-2 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
              >
                {creatingDeal ? 'Création...' : 'Créer le deal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
