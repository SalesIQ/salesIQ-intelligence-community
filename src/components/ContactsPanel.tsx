'use client'

import { useState, useEffect, type Dispatch, type SetStateAction } from 'react'
import toast from 'react-hot-toast'
import AddToCadenceModal from './AddToCadenceModal'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

export interface SavedContact {
  id: string
  first_name: string | null
  last_name: string | null
  full_name: string | null
  job_title: string | null
  job_level: string | null
  department: string | null
  email: string | null
  direct_email: string | null
  phone: string | null
  personal_phone: string | null
  linkedin_url: string | null
  linkedin_search_status: string | null
  // Cached LinkedIn relationship between the workspace user and this contact.
  // Refreshed lazily (TTL ~7 days) — see lib/linkedin/connection.ts.
  linkedin_connection_status: 'connected' | 'pending' | 'not_connected' | null
  linkedin_connection_checked_at: string | null
  country: string | null
  city: string | null
  company_name: string | null
}

const LINKEDIN_STATUS_TTL_MS = 7 * 24 * 60 * 60 * 1000

function isLinkedInStatusStale(checkedAt: string | null): boolean {
  if (!checkedAt) return true
  return Date.now() - new Date(checkedAt).getTime() > LINKEDIN_STATUS_TTL_MS
}

/** Returns the best email for sending: direct > generic */
function bestEmail(c: SavedContact): string | null {
  return c.direct_email || c.email || null
}

interface EnrichState {
  status: 'idle' | 'loading' | 'done' | 'not_found'
  email: string | null
  phone: string | null
}

interface ContactMsg {
  generating: boolean
  text: string | null
  copied: boolean
}

interface Props {
  leadId: string
  companyName: string
  primaryContactId?: string | null
  isGoogleMapsLead?: boolean
  onContactsLoaded?: (count: number) => void
  onPrimaryContactChange?: (contactId: string | null) => void
  onLeadUpdate?: (data: Record<string, unknown>) => void
}

type PanelState = 'idle' | 'loading' | 'done'
type LoadingStep = 1 | 2

function displayName(contact: SavedContact): string {
  if (contact.full_name) return contact.full_name
  const parts = [contact.first_name, contact.last_name].filter(Boolean)
  return parts.length > 0 ? parts.join(' ') : '—'
}

function departmentBadge(dept: string | null, level: string | null) {
  const combined = ((dept ?? '') + ' ' + (level ?? '')).toLowerCase()
  if (
    combined.includes('c-suite') ||
    combined.includes('ceo') ||
    combined.includes('founder') ||
    combined.includes('chief')
  ) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--violet-border)] bg-[var(--violet-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--violet-text)]">
        C-Suite
      </span>
    )
  }
  if (
    combined.includes('sales') ||
    combined.includes('revenue') ||
    combined.includes('vice president') ||
    combined.includes('vp')
  ) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--blue-border)] bg-[var(--blue-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--blue-text)]">
        Sales
      </span>
    )
  }
  if (combined.includes('market')) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--emerald-text)]">
        Marketing
      </span>
    )
  }
  if (dept) {
    return (
      <span className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
        {dept}
      </span>
    )
  }
  return null
}

function Spinner({ size = 'sm' }: { size?: 'sm' | 'md' }) {
  const cls = size === 'md' ? 'h-5 w-5' : 'h-3 w-3'
  return (
    <svg className={`animate-spin ${cls}`} viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

function LinkedInContactActions({
  contact,
  isChecking,
  isSendingInvite,
  isStale,
  isComposerOpen,
  onCheckStatus,
  onSendInvite,
  onStartMessage,
}: {
  contact: SavedContact
  isChecking: boolean
  isSendingInvite: boolean
  isStale: boolean
  isComposerOpen: boolean
  onCheckStatus: () => void
  onSendInvite: () => void
  onStartMessage: () => void
}) {
  const status = contact.linkedin_connection_status
  const needsCheck = !status || isStale
  // Block everything while any action for this contact is in flight, but each
  // button only flips to its loading label when its OWN action is running.
  const anyLoading = isChecking || isSendingInvite

  return (
    <div className="flex items-center gap-2 pl-[3.5rem]">
      {needsCheck && (
        <button
          onClick={onCheckStatus}
          disabled={anyLoading}
          className="text-[10px] text-[var(--violet-text)] hover:underline disabled:opacity-50 transition"
        >
          {isChecking ? 'Vérification…' : 'Vérifier statut LinkedIn'}
        </button>
      )}
      {!needsCheck && status === 'not_connected' && (
        <button
          onClick={onSendInvite}
          disabled={anyLoading}
          className="text-[10px] text-[var(--violet-text)] hover:underline disabled:opacity-50 transition"
        >
          {isSendingInvite ? 'Envoi…' : 'Envoyer invitation LinkedIn'}
        </button>
      )}
      {!needsCheck && status === 'pending' && (
        <span className="text-[9px] text-[var(--amber-text)] border border-[var(--amber-border)]/60 rounded-full px-1.5 py-0.5">
          Invitation envoyée
        </span>
      )}
      {!needsCheck && status === 'connected' && (
        <button
          onClick={onStartMessage}
          disabled={anyLoading || isComposerOpen}
          className="text-[10px] text-[var(--violet-text)] hover:underline disabled:opacity-50 transition"
        >
          {isComposerOpen ? 'Composer ouvert…' : 'Envoyer message LinkedIn'}
        </button>
      )}
      {/* Always-on refresh: even on a fresh `not_connected` or `connected`
          status, the user might know via a 3rd channel that the relationship
          changed (the friend accepted on LinkedIn directly) and want to pull
          a fresh state without waiting for the 7-day TTL. */}
      {!needsCheck && (
        <button
          onClick={onCheckStatus}
          disabled={anyLoading}
          title="Re-vérifier le statut de connexion auprès de LinkedIn"
          className="text-[10px] text-[var(--text-tertiary)] hover:underline disabled:opacity-50 transition"
        >
          {isChecking ? 'Vérification…' : 'Vérifier le statut'}
        </button>
      )}
    </div>
  )
}

export default function ContactsPanel({
  leadId,
  companyName,
  primaryContactId,
  isGoogleMapsLead,
  onContactsLoaded,
  onPrimaryContactChange,
  onLeadUpdate,
}: Props) {
  const [panelState, setPanelState] = useState<PanelState>('idle')
  const [loadingStep, setLoadingStep] = useState<LoadingStep>(1)
  const [contacts, setContacts] = useState<SavedContact[]>([])
  const [enrichStates, setEnrichStates] = useState<Record<string, EnrichState>>({})
  const [msgs, setMsgs] = useState<Record<string, ContactMsg>>({})
  const [bulkEnriching, setBulkEnriching] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<{ current: number; total: number } | null>(null)
  const [showAddToCadence, setShowAddToCadence] = useState(false)
  const [findingOwner, setFindingOwner] = useState(false)
  const [showLinkedInMenu, setShowLinkedInMenu] = useState(false)
  const [linkedInTitle, setLinkedInTitle] = useState('')
  const [linkedInCursor, setLinkedInCursor] = useState<string | null>(null)
  const [loadingMoreLinkedIn, setLoadingMoreLinkedIn] = useState(false)

  // Load cached contacts on mount (no auto-search, just read from DB)
  useEffect(() => {
    async function fetchExisting() {
      try {
        const res = await fetch(`/api/leads/${leadId}/find-contacts`)
        const data = await res.json()
        if (data.success && (data.contacts?.length ?? 0) > 0) {
          const list = data.contacts ?? []
          setContacts(list)
          const initial: Record<string, EnrichState> = {}
          for (const c of list) {
            initial[c.id] = {
              status: c.direct_email || c.email || c.phone ? 'done' : 'idle',
              email: c.direct_email || c.email,
              phone: c.phone,
            }
          }
          setEnrichStates(initial)
          setPanelState('done')
          onContactsLoaded?.(list.length)
        }
      } catch {
        // silently fail — user can still click the button
      }
    }
    fetchExisting()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadId])

  async function searchLinkedIn(mode: string, title?: string, cursor?: string) {
    if (cursor) {
      setLoadingMoreLinkedIn(true)
    } else {
      setPanelState('loading')
    }
    setShowLinkedInMenu(false)
    try {
      const res = await fetch(`/api/leads/${leadId}/find-contacts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: 'linkedin', mode, specificTitle: title, cursor }),
      })
      const data = await res.json()
      if (data.success) {
        const list = data.contacts ?? []
        setContacts(list)
        setPanelState('done')
        setLinkedInCursor(data.cursor || null)
        const initial: Record<string, EnrichState> = {}
        for (const c of list) {
          initial[c.id] = {
            status: c.direct_email || c.email || c.phone ? 'done' : 'idle',
            email: c.direct_email || c.email,
            phone: c.phone,
          }
        }
        setEnrichStates(initial)
        onContactsLoaded?.(list.length)
        if (data.leadUpdates) onLeadUpdate?.(data.leadUpdates)
        toast.success(
          `${data.newFromLinkedIn || 0} contact${(data.newFromLinkedIn || 0) > 1 ? 's' : ''} trouvé${(data.newFromLinkedIn || 0) > 1 ? 's' : ''}`,
        )
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setPanelState('done')
      setLoadingMoreLinkedIn(false)
    }
  }

  const [primarySettingId, setPrimarySettingId] = useState<string | null>(null)

  // Edit contact
  const [editingContactId, setEditingContactId] = useState<string | null>(null)
  const [editForm, setEditForm] = useState({
    full_name: '',
    job_title: '',
    email: '',
    phone: '',
    linkedin_url: '',
  })
  const [savingEdit, setSavingEdit] = useState(false)

  // Email from contact
  const [emailingContactId, setEmailingContactId] = useState<string | null>(null)
  const [emailForm, setEmailForm] = useState({ subject: '', body: '' })
  const [sendingEmail, setSendingEmail] = useState(false)

  // LinkedIn actions from contact (invite, message, status check)
  // Separate sets for distinct actions so each button only animates when ITS
  // own action is in flight (otherwise clicking ↻ would flash "Envoi…" on the
  // adjacent "Envoyer invitation" button via shared loading state).
  const [linkedinCheckingIds, setLinkedinCheckingIds] = useState<Set<string>>(new Set())
  const [linkedinSendingInviteIds, setLinkedinSendingInviteIds] = useState<Set<string>>(new Set())
  const [linkedinMessagingContactId, setLinkedinMessagingContactId] = useState<string | null>(null)
  const [linkedinMessageBody, setLinkedinMessageBody] = useState('')
  const [linkedinMessageContext, setLinkedinMessageContext] = useState('')
  const [linkedinMessageObjective, setLinkedinMessageObjective] = useState('')
  const [generatingLinkedinMessage, setGeneratingLinkedinMessage] = useState(false)
  const [sendingLinkedinMessage, setSendingLinkedinMessage] = useState(false)

  function toggleIdInSet(
    setter: Dispatch<SetStateAction<Set<string>>>,
    contactId: string,
    value: boolean,
  ) {
    setter((prev) => {
      const next = new Set(prev)
      if (value) next.add(contactId)
      else next.delete(contactId)
      return next
    })
  }

  function patchContactLocally(contactId: string, patch: Partial<SavedContact>) {
    setContacts((prev) => prev.map((c) => (c.id === contactId ? { ...c, ...patch } : c)))
  }

  async function checkLinkedInConnection(contact: SavedContact) {
    toggleIdInSet(setLinkedinCheckingIds, contact.id, true)
    try {
      const res = await fetch(`/api/contacts/${contact.id}/check-linkedin-connection`, {
        method: 'POST',
      })
      const data = await res.json()
      if (data.success) {
        patchContactLocally(contact.id, {
          linkedin_connection_status: data.status,
          linkedin_connection_checked_at: data.checkedAt,
        })
      } else {
        toast.error(data.error || 'Vérification impossible')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      toggleIdInSet(setLinkedinCheckingIds, contact.id, false)
    }
  }

  async function sendLinkedInInviteToContact(contact: SavedContact) {
    toggleIdInSet(setLinkedinSendingInviteIds, contact.id, true)
    try {
      const res = await fetch(`/api/contacts/${contact.id}/send-linkedin-invite`, {
        method: 'POST',
      })
      const data = await res.json()
      if (data.success) {
        patchContactLocally(contact.id, {
          linkedin_connection_status: 'pending',
          linkedin_connection_checked_at: new Date().toISOString(),
        })
        toast.success('Invitation envoyée')
      } else {
        toast.error(data.error || 'Erreur envoi')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      toggleIdInSet(setLinkedinSendingInviteIds, contact.id, false)
    }
  }

  function startLinkedInMessage(contact: SavedContact) {
    setEmailingContactId(null) // close email form if open
    setLinkedinMessagingContactId(contact.id)
    setLinkedinMessageBody('')
    setLinkedinMessageContext('')
    setLinkedinMessageObjective('')
  }

  async function generateLinkedInMessageBody(contact: SavedContact) {
    setGeneratingLinkedinMessage(true)
    try {
      const res = await fetch(`/api/contacts/${contact.id}/generate-linkedin-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userContext: linkedinMessageContext.trim() || undefined,
          userObjective: linkedinMessageObjective.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (data.success && data.message) {
        notifyCreditsChanged()
        setLinkedinMessageBody(data.message)
      } else {
        toast.error(data.error || 'Erreur génération')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setGeneratingLinkedinMessage(false)
    }
  }

  async function sendLinkedInMessageToContact() {
    if (!linkedinMessagingContactId) return
    if (!linkedinMessageBody.trim()) {
      toast.error('Message requis')
      return
    }
    setSendingLinkedinMessage(true)
    try {
      const res = await fetch(`/api/contacts/${linkedinMessagingContactId}/send-linkedin-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: linkedinMessageBody.trim() }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Message LinkedIn envoyé')
        setLinkedinMessagingContactId(null)
        setLinkedinMessageBody('')
      } else {
        toast.error(data.error || 'Erreur envoi')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSendingLinkedinMessage(false)
    }
  }

  function startEditContact(c: SavedContact) {
    setEmailingContactId(null) // close email form
    setEditingContactId(c.id)
    setEditForm({
      full_name: c.full_name || `${c.first_name || ''} ${c.last_name || ''}`.trim(),
      job_title: c.job_title || '',
      email: c.email || '',
      phone: c.phone || '',
      linkedin_url: c.linkedin_url || '',
    })
  }

  async function saveEditContact() {
    if (!editingContactId) return
    setSavingEdit(true)
    try {
      const res = await fetch(`/api/contacts/${editingContactId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editForm),
      })
      const data = await res.json()
      if (data.success) {
        setContacts((prev) =>
          prev.map((c) =>
            c.id === editingContactId
              ? {
                  ...c,
                  ...editForm,
                  first_name: editForm.full_name.split(' ')[0] || null,
                  last_name: editForm.full_name.split(' ').slice(1).join(' ') || null,
                }
              : c,
          ),
        )
        setEnrichStates((prev) => ({
          ...prev,
          [editingContactId]: {
            ...prev[editingContactId],
            email: editForm.email || null,
            phone: editForm.phone || null,
            status: editForm.email ? 'done' : prev[editingContactId]?.status || 'idle',
          },
        }))
        setEditingContactId(null)
        toast.success('Contact mis à jour')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSavingEdit(false)
    }
  }

  const [generatingEmailBody, setGeneratingEmailBody] = useState(false)
  const [emailContext, setEmailContext] = useState('')
  const [emailObjective, setEmailObjective] = useState('')

  function startEmailContact(c: SavedContact) {
    setEditingContactId(null) // close edit form
    setEmailingContactId(c.id)
    setEmailForm({ subject: '', body: '' })
  }

  async function generateEmailBody(contact: SavedContact) {
    setGeneratingEmailBody(true)
    try {
      const res = await fetch(`/api/leads/${leadId}/generate-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approach: 'Relance basee sur les signaux',
          contact: {
            fullName: displayName(contact),
            jobTitle: contact.job_title ?? '',
            department: contact.department ?? '',
          },
          userContext: emailContext.trim() || undefined,
          userObjective: emailObjective.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (data.success && data.message) {
        notifyCreditsChanged()
        setEmailForm((f) => ({
          subject: data.subject || f.subject,
          body: data.message,
        }))
      } else {
        toast.error(data.error || 'Erreur generation')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setGeneratingEmailBody(false)
    }
  }

  async function sendEmailToContact() {
    if (!emailingContactId) return
    const contact = contacts.find((c) => c.id === emailingContactId)
    const email = bestEmail(contact!) || enrichStates[emailingContactId]?.email
    if (!email) {
      toast.error("Pas d'email pour ce contact")
      return
    }
    if (!emailForm.body.trim()) {
      toast.error('Message requis')
      return
    }

    setSendingEmail(true)
    try {
      const res = await fetch('/api/emails/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: email, subject: emailForm.subject, body: emailForm.body }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Email envoyé')
        setEmailingContactId(null)
      } else {
        toast.error(data.error || 'Erreur envoi')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSendingEmail(false)
    }
  }
  const [emailLoadingIds, setEmailLoadingIds] = useState<Set<string>>(new Set())
  const [phoneLoadingIds, setPhoneLoadingIds] = useState<Set<string>>(new Set())

  async function setPrimaryContact(contactId: string) {
    setPrimarySettingId(contactId)
    try {
      const res = await fetch(`/api/leads/${leadId}/primary-contact`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Contact principal défini')
        onPrimaryContactChange?.(contactId)
        // Also sync the contacts array so the sidebar can display the contact
        // without needing a page refresh.
        const contact = contacts.find((c) => c.id === contactId)
        if (contact) {
          onLeadUpdate?.({
            contacts: contacts.map((c) => ({
              id: c.id,
              full_name: c.full_name,
              first_name: c.first_name,
              last_name: c.last_name,
              job_title: c.job_title,
              email: c.email,
              phone: c.phone,
              linkedin_url: c.linkedin_url,
            })),
          })
        }
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setPrimarySettingId(null)
    }
  }

  async function removePrimaryContact() {
    try {
      const res = await fetch(`/api/leads/${leadId}/primary-contact`, { method: 'DELETE' })
      const data = await res.json()
      if (data.success) {
        toast.success('Contact principal retiré')
        onPrimaryContactChange?.(null)
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  async function enrichContact(contactId: string) {
    setEmailLoadingIds((prev) => new Set([...prev, contactId]))
    try {
      // Step 1: Find LinkedIn if missing (for better Dropcontact matching)
      const contact = contacts.find((c) => c.id === contactId)
      if (contact && !contact.linkedin_url) {
        try {
          const linkedinRes = await fetch(`/api/contacts/${contactId}/find-linkedin`, {
            method: 'POST',
          })
          const linkedinData = await linkedinRes.json()
          if (linkedinData.success && linkedinData.linkedin_url) {
            setContacts((prev) =>
              prev.map((c) =>
                c.id === contactId
                  ? {
                      ...c,
                      linkedin_url: linkedinData.linkedin_url,
                      linkedin_search_status: 'found',
                      job_title: linkedinData.job_title || c.job_title,
                    }
                  : c,
              ),
            )
          }
        } catch {
          /* continue without LinkedIn */
        }
      }

      // Step 2: Enrich via Dropcontact (email + phone + company data)
      const res = await fetch(`/api/contacts/${contactId}/enrich-dropcontact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'email' }),
      })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        setEnrichStates((prev) => ({
          ...prev,
          [contactId]: {
            ...prev[contactId],
            status: data.email ? 'done' : 'not_found',
            email: data.email ?? prev[contactId]?.email ?? null,
            phone: data.phone ?? prev[contactId]?.phone ?? null,
          },
        }))
        // Update contact in local state with all returned fields
        setContacts((prev) =>
          prev.map((c) => {
            if (c.id !== contactId) return c
            return {
              ...c,
              ...(data.email ? { direct_email: data.email } : {}),
              ...(data.phone ? { phone: data.phone } : {}),
              ...(data.personalPhone ? { personal_phone: data.personalPhone } : {}),
              ...(data.jobTitle && !c.job_title ? { job_title: data.jobTitle } : {}),
              ...(data.linkedinUrl && !c.linkedin_url ? { linkedin_url: data.linkedinUrl } : {}),
            }
          }),
        )
        const found: string[] = []
        if (data.email) found.push('email')
        if (data.phone) found.push('téléphone')
        if (found.length > 0) toast.success(`Enrichi : ${found.join(', ')}`)
        else toast('Aucune donnee trouvee', { icon: '○' })

        onLeadUpdate?.({ _refresh: true })
      } else {
        toast.error(data.error ?? 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setEmailLoadingIds((prev) => {
        const n = new Set(prev)
        n.delete(contactId)
        return n
      })
    }
  }

  async function enrichAllEmails() {
    const toEnrich = contacts.filter((c) => {
      const s = enrichStates[c.id]
      return !s?.email && s?.status !== 'not_found'
    })
    if (toEnrich.length === 0) return

    setBulkEnriching(true)
    setBulkProgress({ current: 0, total: toEnrich.length })

    for (let i = 0; i < toEnrich.length; i++) {
      setBulkProgress({ current: i + 1, total: toEnrich.length })
      await enrichContact(toEnrich[i].id)
      if (i < toEnrich.length - 1) await new Promise((r) => setTimeout(r, 500))
    }

    setBulkEnriching(false)
    setBulkProgress(null)
  }

  // Manual contact creation
  const [addingManual, setAddingManual] = useState(false)
  const [manualForm, setManualForm] = useState({
    full_name: '',
    job_title: '',
    email: '',
    phone: '',
    linkedin_url: '',
  })
  const [savingManual, setSavingManual] = useState(false)

  async function createManualContact() {
    if (!manualForm.full_name.trim() && !manualForm.email.trim()) {
      toast.error('Nom ou email requis')
      return
    }
    setSavingManual(true)
    try {
      const res = await fetch(`/api/leads/${leadId}/create-contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...manualForm, setPrimary: false }),
      })
      const data = await res.json()
      if (data.success) {
        setContacts((prev) => [...prev, data.contact])
        const initial: Record<string, EnrichState> = {}
        initial[data.contact.id] = {
          status: data.contact.direct_email || data.contact.email ? 'done' : 'idle',
          email: data.contact.direct_email || data.contact.email,
          phone: data.contact.phone,
        }
        setEnrichStates((prev) => ({ ...prev, ...initial }))
        setAddingManual(false)
        setManualForm({ full_name: '', job_title: '', email: '', phone: '', linkedin_url: '' })
        toast.success('Contact ajouté')
        onContactsLoaded?.(contacts.length + 1)
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSavingManual(false)
    }
  }

  async function handleGenerateMessage(contact: SavedContact) {
    const contactId = contact.id
    setMsgs((prev) => ({ ...prev, [contactId]: { generating: true, text: null, copied: false } }))
    try {
      const res = await fetch(`/api/leads/${leadId}/generate-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approach: 'Relance basée sur les signaux',
          contact: {
            fullName: displayName(contact),
            jobTitle: contact.job_title ?? '',
            department: contact.department ?? '',
          },
        }),
      })
      const data: { success: boolean; message?: string; error?: string } = await res.json()
      if (data.success && data.message) {
        notifyCreditsChanged()
        setMsgs((prev) => ({
          ...prev,
          [contactId]: { generating: false, text: data.message ?? null, copied: false },
        }))
      } else {
        toast.error(data.error ?? 'Erreur génération')
        setMsgs((prev) => ({
          ...prev,
          [contactId]: { generating: false, text: null, copied: false },
        }))
      }
    } catch {
      toast.error('Erreur réseau')
      setMsgs((prev) => ({
        ...prev,
        [contactId]: { generating: false, text: null, copied: false },
      }))
    }
  }

  const isSearching = panelState === 'loading'

  const unenrichedCount = contacts.filter((c) => {
    const s = enrichStates[c.id]
    return !s || s.status === 'idle'
  }).length

  return (
    <div className="space-y-4">
      {/* Action buttons — always visible */}
      <div className="flex flex-wrap items-center gap-2">
        {isGoogleMapsLead ? (
          /* Google Maps leads: find owner via legal notice */
          <button
            onClick={async () => {
              setFindingOwner(true)
              try {
                const res = await fetch(`/api/leads/${leadId}/find-owner`, { method: 'POST' })
                const data = await res.json()
                if (data.success && data.found) {
                  if (data.duplicate) {
                    toast.success('Dirigeant déjà dans les contacts')
                  } else {
                    toast.success(`Dirigeant trouvé : ${data.contact.full_name}`)
                    setContacts((prev) => [data.contact, ...prev])
                    setPanelState('done')
                  }
                } else if (data.success && !data.found) {
                  toast.error('Aucun dirigeant trouvé dans les mentions légales')
                } else {
                  toast.error(data.error || 'Erreur')
                }
              } catch {
                toast.error('Erreur réseau')
              } finally {
                setFindingOwner(false)
              }
            }}
            disabled={findingOwner}
            className="rounded-lg border border-[var(--teal-border)] bg-teal-900/30 px-3 py-1.5 text-xs text-[var(--teal-text)] hover:bg-teal-900/50 disabled:opacity-50 transition flex items-center gap-1.5"
          >
            {findingOwner ? (
              <>
                <Spinner /> Recherche...
              </>
            ) : (
              '📋 Rechercher le dirigeant'
            )}
          </button>
        ) : (
          /* Non-Google Maps leads: LinkedIn search */
          <div className="relative">
            <button
              onClick={() => setShowLinkedInMenu(!showLinkedInMenu)}
              disabled={isSearching}
              className="rounded-lg border border-[var(--teal-border)] bg-teal-900/30 px-3 py-1.5 text-xs text-[var(--teal-text)] hover:bg-teal-900/50 disabled:opacity-50 transition flex items-center gap-1.5"
            >
              {isSearching ? (
                <>
                  <Spinner /> Recherche...
                </>
              ) : (
                '🔍 Recherche LinkedIn'
              )}
            </button>
            {showLinkedInMenu && !isSearching && (
              <div className="absolute top-full left-0 mt-1 z-20 w-64 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-xl overflow-hidden">
                <button
                  onClick={() => searchLinkedIn('all_employees')}
                  className="w-full text-left px-4 py-2.5 text-xs text-[var(--text-content)] hover:bg-[var(--bg-card-hover)] transition border-b border-[var(--border-color)]/50"
                >
                  <p className="font-medium text-[var(--text-primary)]">Tous les employés</p>
                  <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">
                    Tous les profils LinkedIn (max 20, charger plus possible)
                  </p>
                </button>
                <div className="px-4 py-2.5 space-y-1.5">
                  <p className="text-xs font-medium text-[var(--text-primary)]">Titre spécifique</p>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={linkedInTitle}
                      onChange={(e) => setLinkedInTitle(e.target.value)}
                      onKeyDown={(e) =>
                        e.key === 'Enter' &&
                        linkedInTitle.trim() &&
                        searchLinkedIn('specific_title', linkedInTitle.trim())
                      }
                      placeholder="Ex: Responsable achats"
                      className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)]"
                    />
                    <button
                      onClick={() =>
                        linkedInTitle.trim() &&
                        searchLinkedIn('specific_title', linkedInTitle.trim())
                      }
                      disabled={!linkedInTitle.trim()}
                      className="rounded bg-teal-900/30 border border-[var(--teal-border)] px-2 py-1 text-[10px] text-[var(--teal-text)] disabled:opacity-50 transition"
                    >
                      Chercher
                    </button>
                  </div>
                  <p className="text-[10px] text-[var(--text-tertiary)]">Max 5 résultats</p>
                </div>
              </div>
            )}
          </div>
        )}
        <button
          onClick={() => {
            setAddingManual(true)
            setManualForm({ full_name: '', job_title: '', email: '', phone: '', linkedin_url: '' })
          }}
          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-color)] transition"
        >
          + Ajouter manuellement
        </button>
        {contacts.length > 0 && (
          <button
            onClick={() => setShowAddToCadence(true)}
            className="rounded-lg border border-[var(--border-color)] bg-[rgba(255,255,255,0.04)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[rgba(255,255,255,0.08)] transition"
          >
            Ajouter tous à une cadence
          </button>
        )}
      </div>

      {/* Manual contact form */}
      {addingManual && (
        <div className="rounded-lg border border-[var(--indigo-border)]/40 bg-[var(--indigo-bg)] p-4 space-y-2">
          <p className="text-xs font-medium text-[var(--indigo-text)] mb-1">Nouveau contact</p>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-[var(--text-tertiary)]">Nom complet</label>
              <input
                type="text"
                value={manualForm.full_name}
                onChange={(e) => setManualForm((f) => ({ ...f, full_name: e.target.value }))}
                placeholder="Jean Dupont"
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--text-tertiary)]">Poste</label>
              <input
                type="text"
                value={manualForm.job_title}
                onChange={(e) => setManualForm((f) => ({ ...f, job_title: e.target.value }))}
                placeholder="CEO"
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--text-tertiary)]">Email</label>
              <input
                type="email"
                value={manualForm.email}
                onChange={(e) => setManualForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="jean@entreprise.com"
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--text-tertiary)]">Téléphone</label>
              <input
                type="tel"
                value={manualForm.phone}
                onChange={(e) => setManualForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+41 79 123 45 67"
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
              />
            </div>
          </div>
          <div>
            <label className="text-[10px] text-[var(--text-tertiary)]">LinkedIn URL</label>
            <input
              type="url"
              value={manualForm.linkedin_url}
              onChange={(e) => setManualForm((f) => ({ ...f, linkedin_url: e.target.value }))}
              placeholder="https://linkedin.com/in/..."
              className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
            />
          </div>
          <div className="flex gap-1.5 pt-1">
            <button
              onClick={createManualContact}
              disabled={savingManual}
              className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
            >
              {savingManual ? 'Ajout...' : 'Ajouter'}
            </button>
            <button
              onClick={() => setAddingManual(false)}
              className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Header — contact count */}
      {contacts.length > 0 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-[var(--text-tertiary)]">
            {contacts.length} contact{contacts.length > 1 ? 's' : ''}
            {contacts.filter((c) => c.linkedin_url).length > 0 && (
              <span className="ml-1.5 text-[var(--indigo-text)]">
                · {contacts.filter((c) => c.linkedin_url).length} LinkedIn
              </span>
            )}
          </p>
        </div>
      )}

      {/* Bulk enrich emails button */}
      {unenrichedCount > 0 && contacts.length > 0 && (
        <div className="rounded-lg border border-orange-900/40 bg-[var(--orange-bg)] px-3 py-2.5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs text-[var(--orange-text)] font-medium">
              Enrichir les emails manquants
            </p>
            <p className="text-[10px] text-[var(--orange-text)]/60 mt-0.5">
              1 crédit d&apos;enrichissement par contact
            </p>
          </div>
          <button
            onClick={enrichAllEmails}
            disabled={bulkEnriching}
            className="shrink-0 rounded border border-[var(--orange-border)]/60 bg-[var(--orange-bg)] px-3 py-1 text-xs text-[var(--orange-text)] hover:bg-orange-900/50 disabled:opacity-50 transition flex items-center gap-1.5"
          >
            {bulkEnriching ? (
              <>
                <Spinner /> Enrichissement {bulkProgress?.current}/{bulkProgress?.total}...
              </>
            ) : (
              `⬡ Enrichir emails (${unenrichedCount})`
            )}
          </button>
        </div>
      )}

      {/* Empty state */}
      {contacts.length === 0 && !addingManual && (
        <div className="text-center py-8">
          <p className="text-xs text-[var(--text-tertiary)]">
            Aucun contact — lance une recherche ou ajoute manuellement
          </p>
        </div>
      )}

      {/* Contact cards */}
      {contacts.map((contact) => {
        const name = displayName(contact)
        const enriched = enrichStates[contact.id] ?? { status: 'idle', email: null, phone: null }
        const msg = msgs[contact.id]
        const email = enriched.email
        const phone = enriched.phone

        return (
          <div
            key={contact.id}
            className={`rounded-lg border p-4 space-y-3 ${primaryContactId === contact.id ? 'border-[var(--emerald-border)]/60 bg-[var(--emerald-bg)]' : 'border-[var(--border-color)] bg-[var(--bg-card)]'}`}
          >
            {/* Header: Name + principal button | Modifier button */}
            <div className="flex items-start justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <p className="text-sm font-semibold text-[var(--text-primary)]">{name}</p>
                  {primaryContactId === contact.id ? (
                    <button
                      onClick={removePrimaryContact}
                      className="rounded-full border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[9px] font-medium text-[var(--emerald-text)] hover:bg-[var(--red-bg)] hover:text-[var(--red-text)] hover:border-[var(--red-border)]/60 transition"
                    >
                      ✓ Principal
                    </button>
                  ) : (
                    <button
                      onClick={() => setPrimaryContact(contact.id)}
                      disabled={primarySettingId === contact.id}
                      className="rounded-full border border-[var(--border-color)] bg-[var(--bg-input)]/30 px-2 py-0.5 text-[9px] text-[var(--text-tertiary)] hover:text-[var(--emerald-text)] hover:border-[var(--emerald-border)]/60 hover:bg-[var(--emerald-bg)] disabled:opacity-50 transition"
                    >
                      Définir principal
                    </button>
                  )}
                </div>
                {contact.job_title && (
                  <p className="text-xs text-[var(--text-secondary)] mt-0.5">{contact.job_title}</p>
                )}
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  {departmentBadge(contact.department, contact.job_level)}
                  {(contact.city || contact.country) && (
                    <span className="text-[10px] text-[var(--text-tertiary)]">
                      {[contact.city, contact.country].filter(Boolean).join(', ')}
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={() => startEditContact(contact)}
                className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition shrink-0"
              >
                Modifier
              </button>
            </div>

            {/* Contact details */}
            <div className="space-y-1.5">
              {/* LinkedIn */}
              {contact.linkedin_url ? (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[var(--text-tertiary)] w-12 shrink-0">
                      LinkedIn
                    </span>
                    <a
                      href={contact.linkedin_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[var(--accent-text)] hover:text-[var(--accent-text)] transition flex-1 truncate"
                    >
                      Voir le profil →
                    </a>
                    <span className="text-[9px] text-[var(--emerald-text)] border border-[var(--emerald-border)]/60 rounded-full px-1.5 py-0.5 shrink-0">
                      LinkedIn trouvé
                    </span>
                  </div>
                  <LinkedInContactActions
                    contact={contact}
                    isChecking={linkedinCheckingIds.has(contact.id)}
                    isSendingInvite={linkedinSendingInviteIds.has(contact.id)}
                    isStale={isLinkedInStatusStale(contact.linkedin_connection_checked_at)}
                    isComposerOpen={linkedinMessagingContactId === contact.id}
                    onCheckStatus={() => checkLinkedInConnection(contact)}
                    onSendInvite={() => sendLinkedInInviteToContact(contact)}
                    onStartMessage={() => startLinkedInMessage(contact)}
                  />
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[var(--text-tertiary)] w-12 shrink-0">
                    LinkedIn
                  </span>
                  <button
                    onClick={async (e) => {
                      e.stopPropagation()
                      const btn = e.currentTarget
                      btn.disabled = true
                      btn.textContent = 'Recherche...'
                      try {
                        const res = await fetch(`/api/contacts/${contact.id}/find-linkedin`, {
                          method: 'POST',
                        })
                        const data = await res.json()
                        if (data.success && data.linkedin_url) {
                          setContacts((prev) =>
                            prev.map((c) =>
                              c.id === contact.id
                                ? {
                                    ...c,
                                    linkedin_url: data.linkedin_url,
                                    linkedin_search_status: 'found',
                                    job_title: data.job_title || c.job_title,
                                  }
                                : c,
                            ),
                          )
                          toast.success('LinkedIn trouvé')
                        } else {
                          setContacts((prev) =>
                            prev.map((c) =>
                              c.id === contact.id
                                ? { ...c, linkedin_search_status: 'not_found' }
                                : c,
                            ),
                          )
                          toast.error('LinkedIn non trouvé')
                        }
                      } catch {
                        toast.error('Erreur réseau')
                      }
                    }}
                    className="text-[10px] text-[var(--violet-text)] hover:underline transition"
                  >
                    {contact.linkedin_search_status === 'not_found'
                      ? 'Réessayer'
                      : 'Trouver LinkedIn'}
                  </button>
                </div>
              )}

              {/* Email direct */}
              {contact.direct_email ? (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[var(--text-tertiary)] w-16 shrink-0">
                    Email direct
                  </span>
                  <span className="text-xs text-[var(--accent-text)] font-mono truncate flex-1">
                    {contact.direct_email}
                  </span>
                  <span className="text-[9px] text-[var(--emerald-text)] border border-[var(--emerald-border)]/60 rounded-full px-1.5 py-0.5 shrink-0">
                    Vérifié
                  </span>
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(contact.direct_email!)
                        .then(() => toast.success('Email copié'))
                    }
                    className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition shrink-0"
                  >
                    Copier
                  </button>
                </div>
              ) : enriched.status === 'not_found' ? (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[var(--text-tertiary)] w-16 shrink-0">
                    Email direct
                  </span>
                  <span className="text-[10px] text-[var(--text-tertiary)] border border-[var(--border-color)]/40 rounded-full px-1.5 py-0.5">
                    Email introuvable
                  </span>
                </div>
              ) : null}

              {/* Email (generic / company) */}
              {contact.email && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[var(--text-tertiary)] w-16 shrink-0">
                    Email
                  </span>
                  <span className="text-xs text-[var(--text-content)] font-mono truncate flex-1">
                    {contact.email}
                  </span>
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(contact.email!)
                        .then(() => toast.success('Email copié'))
                    }
                    className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition shrink-0"
                  >
                    Copier
                  </button>
                </div>
              )}

              {/* Tel. direct (personal phone from Dropcontact) */}
              {contact.personal_phone && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[var(--text-tertiary)] w-16 shrink-0">
                    Tel. direct
                  </span>
                  <span className="text-xs text-[var(--accent-text)] font-mono truncate flex-1">
                    {contact.personal_phone}
                  </span>
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(contact.personal_phone!)
                        .then(() => toast.success('Téléphone copié'))
                    }
                    className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition shrink-0"
                  >
                    Copier
                  </button>
                </div>
              )}
              {/* Tel. entreprise (company phone) */}
              {contact.phone && (
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[var(--text-tertiary)] w-16 shrink-0">
                    Tel. entreprise
                  </span>
                  <span className="text-xs text-[var(--text-content)] font-mono truncate flex-1">
                    {contact.phone}
                  </span>
                  <button
                    onClick={() =>
                      navigator.clipboard
                        .writeText(contact.phone!)
                        .then(() => toast.success('Téléphone copié'))
                    }
                    className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition shrink-0"
                  >
                    Copier
                  </button>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-[var(--border-color)]">
              {/* Enrichir — single button: LinkedIn → Dropcontact */}
              {contact.direct_email ? (
                <span className="rounded border border-[var(--emerald-border)]/60 bg-[var(--emerald-bg)] px-2.5 py-1 text-xs text-[var(--emerald-text)]">
                  ✓ Enrichi
                </span>
              ) : (
                <button
                  onClick={() => enrichContact(contact.id)}
                  disabled={emailLoadingIds.has(contact.id)}
                  className="rounded border border-[var(--violet-border)]/60 bg-[var(--violet-bg)] px-2.5 py-1 text-xs text-[var(--violet-text)] hover:brightness-110 disabled:opacity-50 transition flex items-center gap-1"
                >
                  {emailLoadingIds.has(contact.id) ? (
                    <>
                      <Spinner /> Enrichissement...
                    </>
                  ) : (
                    'Enrichir'
                  )}
                </button>
              )}

              {/* Trouver LinkedIn — only if no LinkedIn URL */}
              {!contact.linkedin_url && !emailLoadingIds.has(contact.id) && (
                <button
                  onClick={async (e) => {
                    const btn = e.currentTarget
                    btn.disabled = true
                    btn.textContent = 'Recherche...'
                    try {
                      const res = await fetch(`/api/contacts/${contact.id}/find-linkedin`, {
                        method: 'POST',
                      })
                      const data = await res.json()
                      if (data.success && data.linkedin_url) {
                        setContacts((prev) =>
                          prev.map((c) =>
                            c.id === contact.id
                              ? {
                                  ...c,
                                  linkedin_url: data.linkedin_url,
                                  linkedin_search_status: 'found',
                                  job_title: data.job_title || c.job_title,
                                }
                              : c,
                          ),
                        )
                        toast.success('LinkedIn trouve')
                      } else {
                        toast('LinkedIn non trouve', { icon: '○' })
                        btn.disabled = false
                        btn.textContent = 'Trouver LinkedIn'
                      }
                    } catch {
                      toast.error('Erreur reseau')
                      btn.disabled = false
                      btn.textContent = 'Trouver LinkedIn'
                    }
                  }}
                  className="rounded border border-[var(--border-color)]/60 px-2.5 py-1 text-xs text-[var(--text-tertiary)] hover:text-[var(--accent-text)] hover:border-[var(--violet-border)] transition"
                >
                  Trouver LinkedIn
                </button>
              )}

              {/* Email button — bottom right */}
              {(bestEmail(contact) || email) && (
                <button
                  onClick={() => startEmailContact(contact)}
                  className="rounded border border-[var(--blue-border)]/60 bg-blue-900/20 px-2.5 py-1 text-xs text-[var(--blue-text)] hover:bg-[var(--blue-bg)] transition ml-auto"
                >
                  📧 Email
                </button>
              )}
            </div>

            {/* Edit form */}
            {editingContactId === contact.id && (
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-[var(--text-tertiary)]">Nom</label>
                    <input
                      value={editForm.full_name}
                      onChange={(e) => setEditForm((f) => ({ ...f, full_name: e.target.value }))}
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--text-tertiary)]">Poste</label>
                    <input
                      value={editForm.job_title}
                      onChange={(e) => setEditForm((f) => ({ ...f, job_title: e.target.value }))}
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--text-tertiary)]">Email</label>
                    <input
                      type="email"
                      value={editForm.email}
                      onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-[var(--text-tertiary)]">Téléphone</label>
                    <input
                      type="tel"
                      value={editForm.phone}
                      onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">LinkedIn URL</label>
                  <input
                    type="url"
                    value={editForm.linkedin_url}
                    onChange={(e) => setEditForm((f) => ({ ...f, linkedin_url: e.target.value }))}
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={saveEditContact}
                    disabled={savingEdit}
                    className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                  >
                    {savingEdit ? 'Sauvegarde...' : 'Sauvegarder'}
                  </button>
                  <button
                    onClick={() => setEditingContactId(null)}
                    className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            {/* Email form */}
            {emailingContactId === contact.id && (
              <div className="rounded-lg border border-[var(--blue-border)]/40 bg-[var(--blue-bg)] p-3 space-y-2">
                <p className="text-[10px] text-[var(--text-tertiary)]">
                  A : {bestEmail(contact) || email}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    value={emailContext}
                    onChange={(e) => setEmailContext(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && generateEmailBody(contact)}
                    placeholder="Contexte — facultatif (ex: on s'est croise a...)"
                    className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[10px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] transition"
                  />
                  <input
                    value={emailObjective}
                    onChange={(e) => setEmailObjective(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && generateEmailBody(contact)}
                    placeholder="Objectif — facultatif (ex: audit, demo, call...)"
                    className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[10px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] transition"
                  />
                  <button
                    onClick={() => generateEmailBody(contact)}
                    disabled={generatingEmailBody}
                    className="text-[10px] text-[var(--accent-text)] hover:text-[var(--accent-text)] transition flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {generatingEmailBody ? (
                      <>
                        <Spinner /> Generation...
                      </>
                    ) : (
                      '✦ Generer avec Claude'
                    )}
                  </button>
                </div>
                <div>
                  <label className="text-[10px] text-[var(--text-tertiary)]">Objet</label>
                  <input
                    value={emailForm.subject}
                    onChange={(e) => setEmailForm((f) => ({ ...f, subject: e.target.value }))}
                    placeholder="Objet de l'email"
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                  />
                </div>
                <div>
                  <textarea
                    value={emailForm.body}
                    onChange={(e) => setEmailForm((f) => ({ ...f, body: e.target.value }))}
                    rows={4}
                    placeholder="Votre message ou cliquez sur Generer avec Claude..."
                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
                  />
                </div>
                <p className="text-[9px] text-[var(--text-tertiary)]">
                  Envoyé via Unipile avec suivi d&apos;ouverture et signature
                </p>
                <div className="flex gap-1.5">
                  <button
                    onClick={sendEmailToContact}
                    disabled={sendingEmail || !emailForm.body.trim()}
                    className="rounded bg-blue-600 px-3 py-1 text-xs text-white hover:bg-blue-500 disabled:opacity-50 transition"
                  >
                    {sendingEmail ? 'Envoi...' : 'Envoyer'}
                  </button>
                  <button
                    onClick={() => setEmailingContactId(null)}
                    className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            {/* LinkedIn message composer — only shown when sender is already
                connected with the recipient (server gate also enforces this) */}
            {linkedinMessagingContactId === contact.id && (
              <div className="rounded-lg border border-[var(--violet-border)]/40 bg-[var(--violet-bg)] p-3 space-y-2">
                <p className="text-[10px] text-[var(--text-tertiary)]">
                  Message LinkedIn à : {displayName(contact)}
                </p>
                <div className="flex items-center gap-2">
                  <input
                    value={linkedinMessageContext}
                    onChange={(e) => setLinkedinMessageContext(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && generateLinkedInMessageBody(contact)}
                    placeholder="Contexte — facultatif (ex: on s'est croisé à...)"
                    className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[10px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] transition"
                  />
                  <input
                    value={linkedinMessageObjective}
                    onChange={(e) => setLinkedinMessageObjective(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && generateLinkedInMessageBody(contact)}
                    placeholder="Objectif — facultatif (ex: appel 15 min)"
                    className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[10px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] transition"
                  />
                  <button
                    onClick={() => generateLinkedInMessageBody(contact)}
                    disabled={generatingLinkedinMessage}
                    className="text-[10px] text-[var(--accent-text)] hover:text-[var(--accent-text)] transition flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    {generatingLinkedinMessage ? (
                      <>
                        <Spinner /> Génération...
                      </>
                    ) : (
                      '✦ Générer avec Claude'
                    )}
                  </button>
                </div>
                <textarea
                  value={linkedinMessageBody}
                  onChange={(e) => setLinkedinMessageBody(e.target.value)}
                  rows={4}
                  placeholder="Votre message LinkedIn ou cliquez sur Générer..."
                  className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
                />
                <p className="text-[9px] text-[var(--text-tertiary)]">
                  Envoyé via ton compte LinkedIn — compte dans tes quotas LinkedIn quotidiens.
                </p>
                <div className="flex gap-1.5">
                  <button
                    onClick={sendLinkedInMessageToContact}
                    disabled={sendingLinkedinMessage || !linkedinMessageBody.trim()}
                    className="rounded bg-violet-600 px-3 py-1 text-xs text-white hover:bg-violet-500 disabled:opacity-50 transition"
                  >
                    {sendingLinkedinMessage ? 'Envoi...' : 'Envoyer'}
                  </button>
                  <button
                    onClick={() => setLinkedinMessagingContactId(null)}
                    className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        )
      })}

      {linkedInCursor && (
        <div className="text-center py-2">
          <button
            onClick={() => searchLinkedIn('all_employees', undefined, linkedInCursor)}
            disabled={loadingMoreLinkedIn}
            className="rounded-lg border border-[var(--border-color)] px-4 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-50 transition flex items-center gap-2 mx-auto"
          >
            {loadingMoreLinkedIn ? (
              <>
                <Spinner /> Chargement...
              </>
            ) : (
              `Charger plus de contacts (${contacts.length} affichés)`
            )}
          </button>
        </div>
      )}

      <AddToCadenceModal
        isOpen={showAddToCadence}
        onClose={() => setShowAddToCadence(false)}
        contactIds={contacts.map((c) => c.id)}
      />
    </div>
  )
}
