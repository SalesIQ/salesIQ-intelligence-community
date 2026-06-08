'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import SlideOver from './SlideOver'
import ContactsPanel from './ContactsPanel'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

export interface LeadSignal {
  type: string
  title: string
  description?: string | null
}

interface Props {
  leadId: string
  companyName: string
  industry: string | null
  aiSummary: string | null
  signals: LeadSignal[]
  savedToCrm?: boolean
  suggestedApproach?: string | null
  pastMessages?: string[]
  contactCount?: number
}

export default function LeadActions({
  leadId,
  companyName,
  industry,
  aiSummary,
  signals,
  savedToCrm = false,
  suggestedApproach,
  pastMessages = [],
  contactCount: initialContactCount = 0,
}: Props) {
  const router = useRouter()

  // — Message generation state
  const [generating, setGenerating] = useState(false)
  const [msgPanelOpen, setMsgPanelOpen] = useState(false)
  const [editableMessage, setEditableMessage] = useState('')
  const [editableSubject, setEditableSubject] = useState('')
  const [userContext, setUserContext] = useState('')
  const [copied, setCopied] = useState(false)
  const [msgHistory, setMsgHistory] = useState<string[]>(pastMessages)

  // — Signals panel state
  const [signalsPanelOpen, setSignalsPanelOpen] = useState(false)

  // — Contacts slide-over state
  const [contactsOpen, setContactsOpen] = useState(false)
  const [contactCount, setContactCount] = useState(initialContactCount)

  // ── Action 2: Generate message ────────────────────────────────────────────
  async function handleGenerate() {
    setGenerating(true)
    try {
      const res = await fetch(`/api/leads/${leadId}/generate-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approach: suggestedApproach ?? 'Relance basee sur les signaux',
          userContext: userContext.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (data.success && data.message) {
        notifyCreditsChanged()
        setEditableMessage(data.message)
        if (data.subject) setEditableSubject(data.subject)
        setMsgHistory((prev) => [data.message, ...prev].slice(0, 3))
        setMsgPanelOpen(true)
      } else {
        toast.error(data.error ?? 'Erreur generation')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setGenerating(false)
    }
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(editableMessage)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const isDisabled = generating

  return (
    <div className="space-y-2">
      {/* ── Button row ── */}
      <div className="flex flex-wrap gap-1.5">
        {/* View in CRM */}
        <button
          onClick={() => router.push(`/crm/companies/${leadId}`)}
          className="rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[rgba(255,255,255,0.15)] hover:bg-[rgba(255,255,255,0.03)] px-2.5 py-1 text-[11px] font-medium transition flex items-center gap-1.5"
        >
          <svg
            className="w-3.5 h-3.5 opacity-50"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13.5 6H5.25A2.25 2.25 0 003 8.25v10.5A2.25 2.25 0 005.25 21h10.5A2.25 2.25 0 0018 18.75V10.5m-10.5 6L21 3m0 0h-5.25M21 3v5.25"
            />
          </svg>
          Fiche CRM
        </button>

        {/* Context input + Generate message */}
        <input
          type="text"
          value={userContext}
          onChange={(e) => setUserContext(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
          placeholder="Contexte perso (ex: on s'est croise a...)"
          className="rounded-md border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] w-44 transition"
        />
        <button
          onClick={handleGenerate}
          disabled={isDisabled}
          className="rounded-md border border-[var(--border-color)] bg-[rgba(255,255,255,0.05)] text-[var(--text-primary)] hover:bg-[rgba(255,255,255,0.08)] px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 transition flex items-center gap-1.5"
        >
          {generating ? (
            <>
              <Spinner /> Generation...
            </>
          ) : (
            <>
              <svg
                className="w-3.5 h-3.5 opacity-50"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09z"
                />
              </svg>
              Message IA
            </>
          )}
        </button>

        {/* Show signals */}
        {signals.length > 0 && (
          <button
            onClick={() => setSignalsPanelOpen((v) => !v)}
            className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition flex items-center gap-1.5 ${
              signalsPanelOpen
                ? 'border-[rgba(255,255,255,0.15)] bg-[rgba(255,255,255,0.05)] text-[var(--text-primary)]'
                : 'border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[rgba(255,255,255,0.15)] hover:bg-[rgba(255,255,255,0.03)]'
            }`}
          >
            <svg
              className="w-3.5 h-3.5 opacity-50"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M3.75 13.5l10.5-11.25L12 10.5h8.25L9.75 21.75 12 13.5H3.75z"
              />
            </svg>
            Signaux ({signals.length})
          </button>
        )}

        {/* Find contacts */}
        <button
          onClick={() => setContactsOpen(true)}
          disabled={isDisabled}
          className="rounded-md border border-[var(--border-color)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[rgba(255,255,255,0.15)] hover:bg-[rgba(255,255,255,0.03)] px-2.5 py-1 text-[11px] font-medium disabled:opacity-50 transition flex items-center gap-1.5"
        >
          <svg
            className="w-3.5 h-3.5 opacity-50"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M15 19.128a9.38 9.38 0 002.625.372 9.337 9.337 0 004.121-.952 4.125 4.125 0 00-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 018.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0111.964-3.07M12 6.375a3.375 3.375 0 11-6.75 0 3.375 3.375 0 016.75 0zm8.25 2.25a2.625 2.625 0 11-5.25 0 2.625 2.625 0 015.25 0z"
            />
          </svg>
          Décideurs{contactCount > 0 ? ` (${contactCount})` : ''}
        </button>

        {/* Past messages shortcut */}
        {!msgPanelOpen && msgHistory.length > 0 && (
          <button
            onClick={() => {
              setEditableMessage(msgHistory[0])
              setMsgPanelOpen(true)
            }}
            className="text-[11px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
          >
            {msgHistory.length} message{msgHistory.length > 1 ? 's' : ''}
          </button>
        )}
      </div>

      {/* ── Message panel ── */}
      {msgPanelOpen && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] p-4 space-y-3 w-full max-w-sm">
          {editableSubject && (
            <div className="space-y-1">
              <label className="text-[10px] font-medium text-[var(--text-tertiary)] uppercase tracking-wide">
                Objet
              </label>
              <input
                value={editableSubject}
                onChange={(e) => setEditableSubject(e.target.value)}
                className="w-full bg-transparent text-xs font-medium text-[var(--text-primary)] outline-none border-b border-[var(--border-color)] pb-1"
              />
            </div>
          )}
          <textarea
            value={editableMessage}
            onChange={(e) => setEditableMessage(e.target.value)}
            rows={4}
            className="w-full bg-transparent text-xs text-[var(--text-content)] leading-relaxed resize-none outline-none"
          />
          <div className="flex items-center gap-1.5">
            <button
              onClick={handleCopy}
              className="rounded border border-[var(--border-color)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-tertiary)] transition"
            >
              {copied ? '✓ Copié' : 'Copier'}
            </button>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="rounded border border-[var(--border-color)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-tertiary)] disabled:opacity-50 transition"
            >
              {generating ? '...' : '↻ Régénérer'}
            </button>
            <button
              onClick={() => setMsgPanelOpen(false)}
              className="rounded border border-[var(--border-color)] px-2 py-1 text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* ── Signals panel ── */}
      {signalsPanelOpen && signals.length > 0 && (
        <div className="rounded-lg border border-[var(--border-color)] bg-[rgba(255,255,255,0.015)] p-3 space-y-2 w-full max-w-sm">
          <div className="flex items-center justify-between">
            <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
              {signals.length} signal{signals.length > 1 ? 'x' : ''}
            </p>
            <button
              onClick={() => setSignalsPanelOpen(false)}
              className="text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition text-xs"
            >
              ✕
            </button>
          </div>
          {signals.map((s, i) => {
            const dotColor =
              s.type === 'HIRING'
                ? 'bg-blue-400'
                : s.type === 'FUNDRAISING'
                  ? 'bg-emerald-400'
                  : s.type === 'EXPANSION'
                    ? 'bg-violet-400'
                    : 'bg-slate-500'
            const label =
              s.type === 'FUNDRAISING'
                ? 'Levée'
                : s.type === 'HIRING'
                  ? 'Recrutement'
                  : s.type === 'EXPANSION'
                    ? 'Expansion'
                    : 'News'
            return (
              <div
                key={i}
                className="rounded-md border border-[var(--border-color)] bg-[rgba(255,255,255,0.02)] px-2.5 py-2"
              >
                <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-[var(--text-tertiary)]">
                  <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                  {label}
                </span>
                <p className="text-xs text-[var(--text-content)] mt-1">{s.title}</p>
                {s.description && (
                  <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">{s.description}</p>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Contacts slide-over ── */}
      <SlideOver
        isOpen={contactsOpen}
        onClose={() => setContactsOpen(false)}
        title={`Décideurs — ${companyName}`}
      >
        <ContactsPanel
          leadId={leadId}
          companyName={companyName}
          onContactsLoaded={setContactCount}
        />
      </SlideOver>
    </div>
  )
}

function Spinner() {
  return (
    <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}
