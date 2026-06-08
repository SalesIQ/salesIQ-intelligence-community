'use client'

import { useState, useMemo, useCallback, useEffect } from 'react'
import toast from 'react-hot-toast'
import PageHeader from '@/components/ui/PageHeader'
import EmptyState from '@/components/ui/EmptyState'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Step {
  id: string
  contact_id: string | null
  channel: string
  subject: string | null
  message: string
}

interface Execution {
  id: string
  cadence_id: string
  contact_id: string
  step_id: string
  status: string
  scheduled_at: string | Date
  sent_at: string | Date | null
  replied_at: string | Date | null
  error: string | null
}

interface CadenceContact {
  contact: {
    id: string
    full_name: string | null
    job_title: string | null
    email: string | null
    linkedin_url: string | null
    lead: { id: string; company_name: string; industry: string | null; ai_summary: string | null }
  }
}

interface Cadence {
  id: string
  name: string
  type: string
  status: string
  steps: Step[]
  contacts: CadenceContact[]
  executions: Execution[]
}

interface InboxEmail {
  id: string
  subject: string
  from: string
  fromName: string | null
  body: string
  date: string
  contactId: string | null
  contactName: string | null
  leadId: string | null
  companyName: string | null
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

function formatDate(d: string | Date | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function daysSince(d: string | Date | null): number | null {
  if (!d) return null
  return Math.floor((Date.now() - new Date(d).getTime()) / (1000 * 60 * 60 * 24))
}

function DaysLabel({ days }: { days: number | null }) {
  if (days === null) return null
  if (days === 0)
    return <span className="text-[10px] text-[var(--text-tertiary)]">Aujourd&apos;hui</span>
  if (days === 1) return <span className="text-[10px] text-[var(--text-tertiary)]">Hier</span>
  return <span className="text-[10px] text-[var(--text-tertiary)]">Il y a {days}j</span>
}

export default function FollowUpClient({ cadences }: { cadences: Cadence[] }) {
  const [mainTab, setMainTab] = useState<'cadences' | 'mailbox'>('cadences')
  const [cadenceSubTab, setCadenceSubTab] = useState<'emails' | 'linkedin'>('emails')
  const [checkingReplies, setCheckingReplies] = useState(false)

  // Inbox (received emails from DB — populated by webhooks)
  const [inboxEmails, setInboxEmails] = useState<InboxEmail[]>([])
  const [inboxLoading, setInboxLoading] = useState(false)
  const [inboxLoaded, setInboxLoaded] = useState(false)

  // Auto-load inbox on tab switch
  useEffect(() => {
    if (mainTab === 'mailbox' && !inboxLoaded && !inboxLoading) {
      loadInbox()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainTab])

  // Inbox reply
  const [replyingTo, setReplyingTo] = useState<InboxEmail | null>(null)
  const [replySubject, setReplySubject] = useState('')
  const [replyMessage, setReplyMessage] = useState('')
  const [replyGenerating, setReplyGenerating] = useState(false)
  const [replySending, setReplySending] = useState(false)

  // Follow-up generation
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null)
  const [selectedCadenceId, setSelectedCadenceId] = useState<string | null>(null)
  const [followUpLoading, setFollowUpLoading] = useState(false)
  const [followUpSending, setFollowUpSending] = useState(false)
  const [followUpChannel, setFollowUpChannel] = useState<'email' | 'linkedin'>('email')
  const [followUpSubject, setFollowUpSubject] = useState('')
  const [followUpMessage, setFollowUpMessage] = useState('')
  const [followUpGenerated, setFollowUpGenerated] = useState(false)

  // Conversation
  const [conversationMessages, setConversationMessages] = useState<
    { sender: string; channel: string; subject?: string; body: string; date: string }[]
  >([])
  const [conversationLoaded, setConversationLoaded] = useState(false)
  const [conversationLoading, setConversationLoading] = useState(false)

  // ── Cadence email executions ────────────────────────────────────────────
  const cadenceEmails = useMemo(() => {
    const all: {
      exec: Execution
      step: Step | undefined
      contact: CadenceContact['contact'] | undefined
      cadenceName: string
      cadenceId: string
      days: number | null
      needsFollowUp: boolean
    }[] = []
    for (const c of cadences) {
      for (const exec of c.executions) {
        const step = c.steps.find((s) => s.id === exec.step_id)
        if (step?.channel !== 'email') continue
        if (exec.status !== 'sent' && exec.status !== 'replied') continue
        const cc = c.contacts.find((x) => x.contact.id === exec.contact_id)
        const d = daysSince(exec.sent_at)
        all.push({
          exec,
          step,
          contact: cc?.contact,
          cadenceName: c.name,
          cadenceId: c.id,
          days: d,
          needsFollowUp: exec.status === 'sent' && !exec.replied_at && d !== null && d >= 3,
        })
      }
    }
    return all.sort((a, b) => {
      if (a.needsFollowUp && !b.needsFollowUp) return -1
      if (!a.needsFollowUp && b.needsFollowUp) return 1
      return new Date(b.exec.scheduled_at).getTime() - new Date(a.exec.scheduled_at).getTime()
    })
  }, [cadences])

  // ── Cadence LinkedIn executions ─────────────────────────────────────────
  const cadenceLinkedin = useMemo(() => {
    const all: {
      exec: Execution
      step: Step | undefined
      contact: CadenceContact['contact'] | undefined
      cadenceName: string
      cadenceId: string
      days: number | null
    }[] = []
    for (const c of cadences) {
      for (const exec of c.executions) {
        const step = c.steps.find((s) => s.id === exec.step_id)
        if (step?.channel !== 'linkedin_invite' && step?.channel !== 'linkedin_message') continue
        if (exec.status !== 'sent' && exec.status !== 'replied') continue
        const cc = c.contacts.find((x) => x.contact.id === exec.contact_id)
        all.push({
          exec,
          step,
          contact: cc?.contact,
          cadenceName: c.name,
          cadenceId: c.id,
          days: daysSince(exec.sent_at),
        })
      }
    }
    return all.sort(
      (a, b) => new Date(b.exec.scheduled_at).getTime() - new Date(a.exec.scheduled_at).getTime(),
    )
  }, [cadences])

  // ── Actions ─────────────────────────────────────────────────────────────
  async function checkRepliesAndOpens() {
    setCheckingReplies(true)
    try {
      const res = await fetch('/api/cadences/cron-replies')
      const data = await res.json()
      if (data.success) {
        const n = Number(data.replies) || 0
        toast.success(`Vérifié — ${n} réponse${n !== 1 ? 's' : ''} détectée${n !== 1 ? 's' : ''}`)
        window.location.reload()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setCheckingReplies(false)
    }
  }

  async function loadInbox() {
    setInboxLoading(true)
    try {
      const res = await fetch('/api/emails/inbox?limit=50&days=7')
      const data = await res.json()
      if (data.success) {
        setInboxEmails(data.emails || [])
        setInboxLoaded(true)
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setInboxLoading(false)
    }
  }

  async function syncInbox() {
    setInboxLoading(true)
    try {
      const res = await fetch('/api/emails/sync', { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        if (!data.provider) {
          toast.error('Aucune boîte email connectée. Va dans Paramètres → Connexions.')
        } else {
          const parts: string[] = [`${data.inserted} nouveau(x) email(s) importé(s)`]
          if (typeof data.replies === 'number' && data.replies > 0) {
            parts.push(
              `${data.replies} réponse${data.replies > 1 ? 's' : ''} détectée${data.replies > 1 ? 's' : ''}`,
            )
          }
          toast.success(parts.join(' · '))
          await loadInbox()
        }
      } else {
        toast.error(data.error || 'Erreur de synchronisation')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setInboxLoading(false)
    }
  }

  function startReply(email: InboxEmail) {
    setReplyingTo(email)
    setReplySubject(`Re: ${email.subject}`)
    setReplyMessage('')
  }

  async function generateReply() {
    if (!replyingTo) return
    setReplyGenerating(true)
    try {
      const res = await fetch('/api/emails/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'generate',
          messageId: replyingTo.id,
          email: {
            from: replyingTo.from,
            fromName: replyingTo.fromName,
            subject: replyingTo.subject,
            body: replyingTo.body,
            companyName: replyingTo.companyName,
            leadId: replyingTo.leadId,
          },
        }),
      })
      const data = await res.json()
      if (data.success && data.reply) {
        notifyCreditsChanged()
        setReplySubject(data.reply.subject)
        setReplyMessage(data.reply.message)
        toast.success('Réponse générée')
      } else {
        toast.error(data.error || 'Erreur de génération')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setReplyGenerating(false)
    }
  }

  async function sendReply() {
    if (!replyingTo || !replyMessage.trim()) return
    setReplySending(true)
    try {
      const res = await fetch('/api/emails/reply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'send',
          email: {
            from: replyingTo.from,
            fromName: replyingTo.fromName,
            subject: replyingTo.subject,
            body: replyingTo.body,
          },
          replySubject,
          replyMessage,
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Réponse envoyée')
        setReplyingTo(null)
        setReplyMessage('')
      } else {
        toast.error(data.error || "Erreur d'envoi")
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setReplySending(false)
    }
  }

  const loadConversation = useCallback(async (cadenceId: string, contactId: string) => {
    setConversationLoading(true)
    setConversationLoaded(false)
    setSelectedCadenceId(cadenceId)
    setSelectedContactId(contactId)
    try {
      const res = await fetch(`/api/cadences/${cadenceId}/follow-up?contactId=${contactId}`)
      const data = await res.json()
      if (data.success) {
        setConversationMessages(data.conversation || [])
        setConversationLoaded(true)
      }
    } catch {
      /* ignore */
    } finally {
      setConversationLoading(false)
    }
  }, [])

  async function generateFollowUp() {
    if (!selectedContactId || !selectedCadenceId) return
    setFollowUpLoading(true)
    setFollowUpGenerated(false)
    try {
      const res = await fetch(`/api/cadences/${selectedCadenceId}/follow-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId: selectedContactId,
          action: 'generate',
          channel: followUpChannel,
        }),
      })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        setFollowUpSubject(data.followUp.subject || '')
        setFollowUpMessage(data.followUp.message || '')
        setFollowUpGenerated(true)
      } else {
        toast.error(data.error || 'Erreur génération')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setFollowUpLoading(false)
    }
  }

  async function sendFollowUp() {
    if (!selectedContactId || !selectedCadenceId || !followUpMessage.trim()) return
    setFollowUpSending(true)
    try {
      const res = await fetch(`/api/cadences/${selectedCadenceId}/follow-up`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactId: selectedContactId,
          action: 'send',
          channel: followUpChannel,
          subject: followUpSubject || null,
          message: followUpMessage,
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Relance envoyée')
        setFollowUpGenerated(false)
        setFollowUpMessage('')
        setFollowUpSubject('')
      } else {
        toast.error(data.error || 'Erreur envoi')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setFollowUpSending(false)
    }
  }

  function startFollowUp(cadenceId: string, contactId: string, channel: 'email' | 'linkedin') {
    setSelectedCadenceId(cadenceId)
    setSelectedContactId(contactId)
    setFollowUpChannel(channel)
    setFollowUpGenerated(false)
    setFollowUpMessage('')
    setFollowUpSubject('')
    loadConversation(cadenceId, contactId)
  }

  const selectedContact = useMemo(() => {
    if (!selectedContactId) return null
    for (const c of cadences) {
      const cc = c.contacts.find((x) => x.contact.id === selectedContactId)
      if (cc) return cc.contact
    }
    return null
  }, [selectedContactId, cadences])

  const emailStats = {
    sent: cadenceEmails.length,
    replied: cadenceEmails.filter((e) => e.exec.status === 'replied').length,
    toFollowUp: cadenceEmails.filter((e) => e.needsFollowUp).length,
  }

  const linkedinStats = {
    sent: cadenceLinkedin.length,
    replied: cadenceLinkedin.filter((e) => e.exec.status === 'replied').length,
  }

  // ── Render helpers ──────────────────────────────────────────────────────

  function FollowUpPanel() {
    if (!selectedContact || !selectedCadenceId) {
      return (
        <div className="flex items-center justify-center h-48">
          <p className="text-xs text-[var(--text-tertiary)]">
            Clique sur &quot;Relancer&quot; pour générer un message
          </p>
        </div>
      )
    }
    return (
      <div className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] p-4 space-y-3 mt-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-medium text-[var(--text-primary)]">
            Relance — {selectedContact.full_name}
          </p>
          <p className="text-[10px] text-[var(--text-tertiary)]">
            {selectedContact.lead.company_name}
          </p>
        </div>

        {/* Conversation */}
        {conversationLoading && (
          <p className="text-[10px] text-[var(--text-tertiary)] py-2 text-center">
            Chargement conversation...
          </p>
        )}
        {conversationLoaded && conversationMessages.length > 0 && (
          <div className="max-h-48 overflow-y-auto space-y-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2">
            {conversationMessages.map((msg, i) => (
              <div
                key={i}
                className={`rounded px-2.5 py-1.5 text-[11px] ${
                  msg.sender === 'me'
                    ? 'bg-[var(--indigo-bg)] border border-[var(--indigo-border)]/20 ml-6'
                    : 'bg-[var(--bg-card)] border border-[var(--border-color)]/20 mr-6'
                }`}
              >
                <span
                  className={`text-[9px] font-medium ${msg.sender === 'me' ? 'text-[var(--indigo-text)]' : 'text-[var(--emerald-text)]'}`}
                >
                  {msg.sender === 'me' ? 'Moi' : selectedContact.full_name}{' '}
                  <span className="text-[var(--text-tertiary)]">({msg.channel})</span>
                </span>
                {msg.subject && (
                  <span className="text-[9px] text-[var(--text-tertiary)] ml-1">
                    · {msg.subject}
                  </span>
                )}
                <p className="text-[var(--text-content)] mt-0.5 whitespace-pre-wrap">
                  {msg.body.slice(0, 200)}
                  {msg.body.length > 200 ? '...' : ''}
                </p>
              </div>
            ))}
          </div>
        )}

        {/* Channel + generate */}
        <div className="flex gap-2">
          <button
            onClick={() => {
              setFollowUpChannel('email')
              setFollowUpGenerated(false)
            }}
            className={`rounded-lg border px-3 py-1.5 text-[10px] transition ${followUpChannel === 'email' ? 'border-blue-600 bg-[var(--blue-bg)] text-[var(--blue-text)]' : 'border-[var(--border-color)] text-[var(--text-tertiary)]'}`}
          >
            Email
          </button>
          <button
            onClick={() => {
              setFollowUpChannel('linkedin')
              setFollowUpGenerated(false)
            }}
            className={`rounded-lg border px-3 py-1.5 text-[10px] transition ${followUpChannel === 'linkedin' ? 'border-[var(--violet-border)] bg-[var(--violet-bg)] text-[var(--violet-text)]' : 'border-[var(--border-color)] text-[var(--text-tertiary)]'}`}
          >
            LinkedIn
          </button>
        </div>

        {!followUpGenerated && (
          <button
            onClick={generateFollowUp}
            disabled={followUpLoading}
            className="w-full rounded-lg bg-[var(--btn-secondary-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition flex items-center justify-center gap-2"
          >
            {followUpLoading ? (
              <>
                <Spinner /> Génération...
              </>
            ) : (
              '✦ Générer une relance avec Claude'
            )}
          </button>
        )}

        {followUpGenerated && (
          <div className="space-y-2">
            {followUpChannel === 'email' && (
              <input
                type="text"
                value={followUpSubject}
                onChange={(e) => setFollowUpSubject(e.target.value)}
                placeholder="Objet"
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
              />
            )}
            <textarea
              value={followUpMessage}
              onChange={(e) => setFollowUpMessage(e.target.value)}
              rows={4}
              className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
            />
            <div className="flex gap-2">
              <button
                onClick={sendFollowUp}
                disabled={followUpSending || !followUpMessage.trim()}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 transition flex items-center gap-1.5"
              >
                {followUpSending ? (
                  <>
                    <Spinner /> Envoi...
                  </>
                ) : (
                  `Envoyer (${followUpChannel})`
                )}
              </button>
              <button
                onClick={generateFollowUp}
                disabled={followUpLoading}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                ↻ Regénérer
              </button>
              <button
                onClick={() => {
                  setFollowUpGenerated(false)
                  setFollowUpMessage('')
                  setFollowUpSubject('')
                }}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Annuler
              </button>
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader
        title="Suivi Actif"
        subtitle={`${cadences.length} cadence${cadences.length > 1 ? 's' : ''} en cours`}
      />

      <div className="max-w-6xl mx-auto px-8 py-8 space-y-8">
        {/* Main tabs */}
        <div className="flex gap-2">
          <button
            onClick={() => setMainTab('cadences')}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition ${mainTab === 'cadences' ? 'bg-[var(--indigo-bg)] border border-[var(--indigo-border)]/60 text-[var(--indigo-text)]' : 'border border-[var(--border-color)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}
          >
            Suivi cadences{' '}
            {emailStats.toFollowUp > 0 && (
              <span className="ml-1 text-[var(--orange-text)]">({emailStats.toFollowUp})</span>
            )}
          </button>
          <button
            onClick={() => setMainTab('mailbox')}
            className={`rounded-lg px-4 py-2 text-xs font-medium transition ${mainTab === 'mailbox' ? 'bg-[var(--blue-bg)] border border-[var(--blue-border)]/60 text-[var(--blue-text)]' : 'border border-[var(--border-color)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}
          >
            Messages reçus
          </button>
        </div>

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* MAIN TAB: Suivi cadences                                          */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {mainTab === 'cadences' && (
          <div className="space-y-4">
            {/* Sub-tabs + check button */}
            <div className="flex items-center justify-between">
              <div className="flex gap-1">
                <button
                  onClick={() => setCadenceSubTab('emails')}
                  className={`rounded-lg px-3 py-1.5 text-[10px] font-medium transition ${cadenceSubTab === 'emails' ? 'bg-[var(--blue-bg)] border border-[var(--blue-border)]/60 text-[var(--blue-text)]' : 'border border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}
                >
                  Emails ({emailStats.sent})
                </button>
                <button
                  onClick={() => setCadenceSubTab('linkedin')}
                  className={`rounded-lg px-3 py-1.5 text-[10px] font-medium transition ${cadenceSubTab === 'linkedin' ? 'bg-[var(--violet-bg)] border border-[var(--violet-border)]/60 text-[var(--violet-text)]' : 'border border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}
                >
                  LinkedIn ({linkedinStats.sent})
                </button>
              </div>
              <button
                onClick={checkRepliesAndOpens}
                disabled={checkingReplies}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-tertiary)] disabled:opacity-50 transition flex items-center gap-1.5"
              >
                {checkingReplies ? (
                  <>
                    <Spinner /> Vérification...
                  </>
                ) : (
                  '↻ Vérifier les réponses'
                )}
              </button>
            </div>

            {/* ── Sub-tab: Cadence Emails ──────────────────────────────────── */}
            {cadenceSubTab === 'emails' && (
              <div className="space-y-3">
                {/* Stats */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--blue-text)]">{emailStats.sent}</p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Envoyés</p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--emerald-text)]">
                      {emailStats.replied}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Répondu</p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--orange-text)]">
                      {emailStats.toFollowUp}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">A relancer</p>
                  </div>
                </div>

                {cadenceEmails.length === 0 ? (
                  <EmptyState
                    icon="emails"
                    title="Aucun email envoyé"
                    description="Lance une cadence pour commencer à envoyer des emails automatiquement"
                    actionLabel="Créer une cadence"
                    actionHref="/cadences"
                  />
                ) : (
                  <div className="space-y-2">
                    {cadenceEmails.map((item) => (
                      <div
                        key={item.exec.id}
                        className={`rounded-2xl border p-4 ${
                          item.exec.status === 'replied'
                            ? 'border-[var(--emerald-border)]/40 bg-[var(--emerald-bg)]'
                            : item.needsFollowUp
                              ? 'border-[var(--orange-border)]/40 bg-[var(--orange-bg)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-card)]'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-medium text-[var(--text-primary)]">
                                {item.contact?.full_name || '—'}
                              </p>
                              <span className="text-[10px] text-[var(--text-tertiary)]">
                                {item.contact?.lead.company_name}
                              </span>
                              <span className="text-[9px] text-[var(--text-tertiary)]">
                                · {item.cadenceName}
                              </span>
                            </div>
                            {item.step?.subject && (
                              <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                                Objet : {item.step.subject}
                              </p>
                            )}
                          </div>
                          <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                            {item.exec.status === 'replied' && (
                              <span className="rounded-full border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[10px] text-[var(--emerald-text)]">
                                Répondu
                              </span>
                            )}
                            {item.exec.status === 'sent' && (
                              <span className="rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] text-[var(--text-tertiary)]">
                                Envoyé
                              </span>
                            )}
                            <DaysLabel days={item.days} />
                          </div>
                        </div>
                        {item.needsFollowUp && item.exec.status !== 'replied' && (
                          <div className="mt-3 pt-3 border-t border-[var(--border-color)] flex items-center justify-between">
                            <p className="text-xs text-[var(--orange-text)]">
                              {`Envoyé il y a ${item.days}j sans réponse — relancer`}
                            </p>
                            <button
                              onClick={() =>
                                item.contact &&
                                startFollowUp(item.cadenceId, item.contact.id, 'email')
                              }
                              className="rounded-lg bg-[var(--btn-secondary-bg)] px-3 py-1.5 text-[10px] font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
                            >
                              Relancer avec Claude
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <FollowUpPanel />
              </div>
            )}

            {/* ── Sub-tab: Cadence LinkedIn ─────────────────────────────────── */}
            {cadenceSubTab === 'linkedin' && (
              <div className="space-y-3">
                {/* Stats */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--violet-text)]">
                      {linkedinStats.sent}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Envoyés</p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--emerald-text)]">
                      {linkedinStats.replied}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Répondu</p>
                  </div>
                </div>

                {cadenceLinkedin.length === 0 ? (
                  <EmptyState
                    icon="messages"
                    title="Aucun message LinkedIn envoyé"
                    description="Lance une cadence LinkedIn pour commencer la prospection"
                    actionLabel="Créer une cadence"
                    actionHref="/cadences"
                  />
                ) : (
                  <div className="space-y-2">
                    {cadenceLinkedin.map((item) => {
                      const isInvite = item.step?.channel === 'linkedin_invite'
                      const noReply =
                        item.exec.status === 'sent' && item.days !== null && item.days >= 3
                      return (
                        <div
                          key={item.exec.id}
                          className={`rounded-2xl border p-4 ${
                            item.exec.status === 'replied'
                              ? 'border-[var(--emerald-border)]/40 bg-[var(--emerald-bg)]'
                              : noReply
                                ? 'border-[var(--orange-border)]/40 bg-[var(--orange-bg)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-card)]'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <p className="text-sm font-medium text-[var(--text-primary)]">
                                  {item.contact?.full_name || '—'}
                                </p>
                                <span className="text-[10px] text-[var(--text-tertiary)]">
                                  {item.contact?.lead.company_name}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[9px] ${isInvite ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : 'border-[var(--violet-border)] bg-[var(--violet-bg)] text-[var(--violet-text)]'}`}
                                >
                                  {isInvite ? 'Invitation' : 'Message'}
                                </span>
                              </div>
                              {!isInvite && item.step?.message && (
                                <p className="text-xs text-[var(--text-tertiary)] mt-0.5 truncate">
                                  {item.step.message.slice(0, 80)}...
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-2 flex-shrink-0 ml-4">
                              {item.exec.status === 'replied' && (
                                <span className="rounded-full border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[10px] text-[var(--emerald-text)]">
                                  Répondu
                                </span>
                              )}
                              {item.exec.status === 'sent' && (
                                <span className="rounded-full border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-0.5 text-[10px] text-[var(--text-tertiary)]">
                                  Envoyé
                                </span>
                              )}
                              <DaysLabel days={item.days} />
                            </div>
                          </div>
                          {noReply && !isInvite && item.exec.status !== 'replied' && (
                            <div className="mt-3 pt-3 border-t border-[var(--border-color)] flex items-center justify-between">
                              <p className="text-xs text-[var(--orange-text)]">
                                Pas de réponse depuis {item.days}j
                              </p>
                              <button
                                onClick={() =>
                                  item.contact &&
                                  startFollowUp(item.cadenceId, item.contact.id, 'linkedin')
                                }
                                className="rounded-lg bg-[var(--btn-secondary-bg)] px-3 py-1.5 text-[10px] font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
                              >
                                Relancer avec Claude
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                <FollowUpPanel />
              </div>
            )}
          </div>
        )}

        {/* ═══════════════════════════════════════════════════════════════════ */}
        {/* MAIN TAB: Messages reçus                                          */}
        {/* ═══════════════════════════════════════════════════════════════════ */}
        {mainTab === 'mailbox' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--text-secondary)]">
                Emails reçus dans ta boîte de réception (7 derniers jours)
              </p>
              <button
                onClick={syncInbox}
                disabled={inboxLoading}
                className="rounded-lg bg-[var(--btn-primary-bg)] px-4 py-1.5 text-xs font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition flex items-center gap-1.5"
                title="Récupère les emails depuis ton provider Gmail / Outlook"
              >
                {inboxLoading ? (
                  <>
                    <Spinner /> Sync...
                  </>
                ) : (
                  '⇣ Synchroniser'
                )}
              </button>
            </div>

            {!inboxLoaded && inboxLoading && (
              <div className="text-center py-16">
                <Spinner />
                <p className="text-xs text-[var(--text-tertiary)] mt-2">
                  Chargement des messages reçus…
                </p>
              </div>
            )}

            {inboxLoaded && (
              <>
                {/* Stats */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--blue-text)]">
                      {inboxEmails.length}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Messages reçus</p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--emerald-text)]">
                      {inboxEmails.filter((e) => e.contactId).length}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Contacts identifiés</p>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--orange-text)]">
                      {inboxEmails.filter((e) => !e.contactId).length}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Non identifiés</p>
                  </div>
                </div>

                {/* Email list */}
                {inboxEmails.length === 0 ? (
                  <EmptyState
                    icon="emails"
                    title="Aucun message reçu"
                    description="Connecte ton compte email dans les paramètres pour voir tes messages reçus"
                    actionLabel="Paramètres"
                    actionHref="/settings/connections"
                  />
                ) : (
                  <div className="space-y-2">
                    {inboxEmails.map((email) => {
                      const days = daysSince(email.date)
                      const isIdentified = !!email.contactId
                      const isReplying = replyingTo?.id === email.id
                      return (
                        <div
                          key={email.id}
                          className={`rounded-2xl border p-4 ${
                            isReplying
                              ? 'border-[var(--blue-border)] bg-[var(--bg-card)]'
                              : isIdentified
                                ? 'border-[var(--emerald-border)]/40 bg-[var(--bg-card)]'
                                : 'border-[var(--border-color)] bg-[var(--bg-card)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <p className="text-sm font-medium text-[var(--text-primary)]">
                                  {email.fromName || email.from}
                                </p>
                                {isIdentified && (
                                  <span className="rounded-full border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[10px] text-[var(--emerald-text)]">
                                    Contact CRM
                                  </span>
                                )}
                              </div>
                              {email.companyName && (
                                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5">
                                  {email.companyName}
                                </p>
                              )}
                              <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                                {email.from}
                              </p>
                              <p className="text-sm text-[var(--text-content)] mt-2">
                                {email.subject}
                              </p>
                              {email.body && (
                                <p className="text-xs text-[var(--text-tertiary)] mt-1 line-clamp-2">
                                  {email.body}
                                </p>
                              )}
                            </div>
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <DaysLabel days={days} />
                              <div className="flex items-center gap-1.5">
                                {email.leadId && (
                                  <a
                                    href={`/crm/companies/${email.leadId}`}
                                    className="rounded-md border border-[var(--indigo-border)] bg-[var(--indigo-bg)] px-2 py-1 text-[10px] font-medium text-[var(--indigo-text)] hover:opacity-80 transition"
                                  >
                                    Fiche →
                                  </a>
                                )}
                                <button
                                  onClick={() =>
                                    isReplying ? setReplyingTo(null) : startReply(email)
                                  }
                                  className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                                    isReplying
                                      ? 'border-[var(--red-border)] text-[var(--red-text)] hover:bg-[var(--red-bg)]'
                                      : 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)] hover:opacity-80'
                                  }`}
                                >
                                  {isReplying ? 'Annuler' : 'Répondre'}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Reply panel */}
                          {isReplying && (
                            <div className="mt-4 pt-4 border-t border-[var(--border-color)] space-y-3">
                              <div>
                                <label className="text-[10px] text-[var(--text-tertiary)]">
                                  Sujet
                                </label>
                                <input
                                  type="text"
                                  value={replySubject}
                                  onChange={(e) => setReplySubject(e.target.value)}
                                  className="mt-0.5 w-full rounded-md border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--blue-border)]"
                                />
                              </div>
                              <div>
                                <label className="text-[10px] text-[var(--text-tertiary)]">
                                  Message
                                </label>
                                <textarea
                                  value={replyMessage}
                                  onChange={(e) => setReplyMessage(e.target.value)}
                                  rows={6}
                                  placeholder="Écris ta réponse ou génère-la avec l'IA..."
                                  className="mt-0.5 w-full rounded-md border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--blue-border)] resize-y"
                                />
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <button
                                  onClick={generateReply}
                                  disabled={replyGenerating}
                                  className="rounded-md border border-[var(--orange-border)] bg-[var(--orange-bg)] px-3 py-1.5 text-[10px] font-medium text-[var(--orange-text)] hover:opacity-80 transition disabled:opacity-50 flex items-center gap-1.5"
                                >
                                  {replyGenerating ? (
                                    <>
                                      <Spinner /> Génération...
                                    </>
                                  ) : (
                                    "✦ Générer avec l'IA"
                                  )}
                                </button>
                                <button
                                  onClick={sendReply}
                                  disabled={replySending || !replyMessage.trim()}
                                  className="rounded-md bg-[var(--blue-text)] px-4 py-1.5 text-[10px] font-medium text-white hover:opacity-90 transition disabled:opacity-50 flex items-center gap-1.5"
                                >
                                  {replySending ? (
                                    <>
                                      <Spinner /> Envoi...
                                    </>
                                  ) : (
                                    'Envoyer la réponse'
                                  )}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </main>
  )
}
