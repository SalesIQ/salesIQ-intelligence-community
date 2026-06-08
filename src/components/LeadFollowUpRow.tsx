'use client'

import { useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import ExpandableText from './ExpandableText'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Props {
  leadId: string
  companyName: string
  industry: string | null
  country: string | null
  status: string
  urgency: string | null
  suggestedApproach: string | null
  nextFollowUpAt: string | null
  followUpCount: number
  pastMessages: string[]
}

const URGENCY_LABELS: Record<string, string> = { HIGH: 'Urgent', MEDIUM: 'Moyen', LOW: 'Bas' }
const URGENCY_DOT: Record<string, string> = {
  HIGH: 'bg-red-400 animate-pulse',
  MEDIUM: 'bg-amber-400',
  LOW: 'bg-gray-500',
}
const URGENCY_TEXT: Record<string, string> = {
  HIGH: 'text-[var(--red-text)]',
  MEDIUM: 'text-[var(--amber-text)]',
  LOW: 'text-[var(--text-secondary)]',
}
const URGENCY_BORDER: Record<string, string> = {
  HIGH: 'border-[var(--red-border)]',
  MEDIUM: 'border-[var(--amber-border)]',
  LOW: 'border-[var(--border-color)]',
}

function daysLabel(isoDate: string | null): string {
  if (!isoDate) return '—'
  const diff = Math.round((new Date(isoDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  if (diff < 0) return `En retard de ${Math.abs(diff)} jour${Math.abs(diff) > 1 ? 's' : ''}`
  if (diff === 0) return "Aujourd'hui"
  return `Dans ${diff} jour${diff > 1 ? 's' : ''}`
}

export default function LeadFollowUpRow({
  leadId,
  companyName,
  industry,
  country,
  status,
  urgency,
  suggestedApproach,
  nextFollowUpAt,
  followUpCount,
  pastMessages,
}: Props) {
  const [generatedMessage, setGeneratedMessage] = useState('')
  const [editableMessage, setEditableMessage] = useState('')
  const [editableSubject, setEditableSubject] = useState('')
  const [userContext, setUserContext] = useState('')
  const [tokensUsed, setTokensUsed] = useState<number | null>(null)
  const [history, setHistory] = useState<string[]>(pastMessages)
  const [generating, setGenerating] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [marking, setMarking] = useState(false)
  const [sleeping, setSleeping] = useState(false)
  const router = useRouter()

  const handleGenerate = useCallback(async () => {
    setGenerating(true)
    try {
      const res = await fetch(`/api/leads/${leadId}/generate-message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          approach: suggestedApproach ?? 'Relance standard',
          userContext: userContext.trim() || undefined,
        }),
      })
      const data: { success: boolean; message?: string; subject?: string; tokensUsed?: number } =
        await res.json()
      if (data.success && data.message) {
        notifyCreditsChanged()
        setGeneratedMessage(data.message)
        setEditableMessage(data.message)
        if (data.subject) setEditableSubject(data.subject)
        setTokensUsed(data.tokensUsed ?? null)
        setHistory((prev) => [data.message!, ...prev].slice(0, 3))
        setPanelOpen(true)
      }
    } finally {
      setGenerating(false)
    }
  }, [leadId, suggestedApproach])

  async function handleCopy() {
    await navigator.clipboard.writeText(editableMessage)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  async function handleMarkFollowUp() {
    setMarking(true)
    try {
      await fetch(`/api/leads/${leadId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'following_up' }),
      })
      router.refresh()
    } finally {
      setMarking(false)
    }
  }

  async function handleSleep() {
    setSleeping(true)
    try {
      await fetch(`/api/leads/${leadId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'discovered' }),
      })
      router.refresh()
    } finally {
      setSleeping(false)
    }
  }

  const urgencyKey = urgency ?? 'LOW'
  const isDisabled = generating || marking || sleeping
  const isOverdue = nextFollowUpAt && new Date(nextFollowUpAt) < new Date()

  return (
    <div
      className={`group rounded-2xl border bg-[var(--bg-card)] p-5 backdrop-blur-sm transition-all duration-200 hover:shadow-lg hover:border-[var(--border-color-strong)] ${URGENCY_BORDER[urgencyKey]}`}
    >
      {/* Top row: Company + Urgency + Status */}
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-medium text-[var(--text-primary)] text-sm">{companyName}</p>
          <div className="flex items-center gap-3 mt-1 flex-wrap">
            {industry && <span className="text-xs text-[var(--text-secondary)]">{industry}</span>}
            {country && <span className="text-xs text-[var(--text-tertiary)]">{country}</span>}
            {followUpCount > 0 && (
              <span className="text-xs text-[var(--text-tertiary)]">
                {followUpCount} relance{followUpCount > 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {/* Urgency */}
          <span
            className={`inline-flex items-center gap-2 text-xs font-medium ${URGENCY_TEXT[urgencyKey]}`}
          >
            <span className={`h-2 w-2 rounded-full ${URGENCY_DOT[urgencyKey]}`} />
            {URGENCY_LABELS[urgencyKey]}
          </span>

          {/* Status */}
          <span
            className={`inline-flex items-center gap-1.5 text-xs font-medium ${
              status === 'contacted'
                ? 'text-[var(--blue-text)]'
                : status === 'following_up'
                  ? 'text-[var(--amber-text)]'
                  : status === 'won'
                    ? 'text-[var(--emerald-text)]'
                    : 'text-[var(--text-tertiary)]'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                status === 'contacted'
                  ? 'bg-blue-400'
                  : status === 'following_up'
                    ? 'bg-amber-400'
                    : status === 'won'
                      ? 'bg-emerald-400'
                      : 'bg-gray-500'
              }`}
            />
            {status === 'contacted'
              ? 'Contacte'
              : status === 'following_up'
                ? 'Relance'
                : status === 'won'
                  ? 'Gagne'
                  : status === 'lost'
                    ? 'Perdu'
                    : status}
          </span>
        </div>
      </div>

      {/* Timing + Approach */}
      <div className="mt-3 flex items-start gap-4">
        <p
          className={`text-xs font-medium ${isOverdue ? 'text-[var(--red-text)]' : 'text-[var(--text-content)]'}`}
        >
          {daysLabel(nextFollowUpAt)}
        </p>
        {suggestedApproach && (
          <ExpandableText
            text={suggestedApproach}
            limit={120}
            className="text-xs text-[var(--text-tertiary)] leading-relaxed flex-1"
          />
        )}
      </div>

      {/* Actions */}
      <div className="mt-4 pt-3 border-t border-[var(--border-color)] space-y-2.5">
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={userContext}
            onChange={(e) => setUserContext(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleGenerate()}
            placeholder="Contexte perso (ex: on s'est croise a...)"
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] w-52 transition"
          />
          <button
            onClick={handleGenerate}
            disabled={isDisabled}
            className="rounded-lg border border-[var(--violet-border)] bg-[var(--violet-bg)] px-3 py-1.5 text-xs font-medium text-[var(--violet-text)] hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-1.5"
          >
            {generating ? (
              <>
                <svg className="h-3 w-3 animate-spin" viewBox="0 0 24 24" fill="none">
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>{' '}
                Generation...
              </>
            ) : (
              'Generer un message'
            )}
          </button>
          <button
            onClick={handleMarkFollowUp}
            disabled={isDisabled}
            className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-medium text-[var(--text-tertiary)] hover:text-[var(--amber-text)] hover:border-[var(--amber-border)] hover:bg-[var(--amber-bg)] disabled:opacity-40 transition-all opacity-0 group-hover:opacity-100"
          >
            {marking ? '...' : '✓ Relance'}
          </button>
          <button
            onClick={handleSleep}
            disabled={isDisabled}
            className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-medium text-[var(--text-tertiary)] hover:text-[var(--text-content)] hover:bg-[var(--bg-input)] disabled:opacity-40 transition-all opacity-0 group-hover:opacity-100"
          >
            {sleeping ? '...' : '⏸ Veille'}
          </button>

          {!panelOpen && history.length > 0 && (
            <button
              onClick={() => {
                setEditableMessage(generatedMessage || history[0])
                setPanelOpen(true)
              }}
              className="text-xs text-[var(--text-tertiary)] hover:text-[var(--accent-text)] transition-colors self-center ml-auto"
            >
              {history.length} message{history.length > 1 ? 's' : ''} genere
              {history.length > 1 ? 's' : ''} →
            </button>
          )}
        </div>

        {/* Generated message panel */}
        {panelOpen && (
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] p-4 space-y-3 animate-fade-in-up">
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
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button
                  onClick={handleCopy}
                  className="rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] transition-all"
                >
                  {copied ? '✓ Copie' : 'Copier'}
                </button>
                <button
                  onClick={handleGenerate}
                  disabled={generating}
                  className="rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-50 transition-all"
                >
                  {generating ? '...' : '↻ Regenerer'}
                </button>
                <button
                  onClick={() => setPanelOpen(false)}
                  className="rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] transition-all"
                >
                  ✕
                </button>
              </div>
              {tokensUsed !== null && (
                <span className="text-xs text-[var(--text-tertiary)]">{tokensUsed} tokens</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
