'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

interface Props {
  leadId: string
  initialSuggestion: string | null
  initialTiming: string | null
  nextFollowUpAt: string | null
  followUpCount: number
}

interface FollowUpSuggestion {
  message: string
  timing: string
  reason: string
}

export default function FollowUpPanel({
  leadId,
  initialSuggestion,
  initialTiming,
  nextFollowUpAt,
  followUpCount,
}: Props) {
  const [suggestion, setSuggestion] = useState<string | null>(initialSuggestion)
  const [timing, setTiming] = useState<string | null>(initialTiming)
  const [loading, setLoading] = useState(false)
  const [markingFollowUp, setMarkingFollowUp] = useState(false)
  const router = useRouter()

  async function handleNewSuggestion() {
    setLoading(true)
    try {
      const res = await fetch(`/api/leads/${leadId}/follow-up`)
      const data: { success: boolean; suggestion?: FollowUpSuggestion } = await res.json()
      if (data.success && data.suggestion) {
        setSuggestion(data.suggestion.message)
        setTiming(data.suggestion.timing)
        router.refresh()
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleMarkFollowUp() {
    setMarkingFollowUp(true)
    try {
      await fetch(`/api/leads/${leadId}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'following_up' }),
      })
      // Also generate a new suggestion
      const res = await fetch(`/api/leads/${leadId}/follow-up`)
      const data: { success: boolean; suggestion?: FollowUpSuggestion } = await res.json()
      if (data.success && data.suggestion) {
        setSuggestion(data.suggestion.message)
        setTiming(data.suggestion.timing)
      }
      router.refresh()
    } finally {
      setMarkingFollowUp(false)
    }
  }

  return (
    <div className="space-y-2">
      {/* Current suggestion */}
      {suggestion ? (
        <p className="text-xs text-[var(--text-content)] leading-relaxed" title={suggestion}>
          {suggestion.length > 120 ? suggestion.slice(0, 120) + '…' : suggestion}
        </p>
      ) : (
        <p className="text-xs text-[var(--text-tertiary)] italic">
          Aucune suggestion — cliquez sur &quot;Nouvelle suggestion&quot;
        </p>
      )}

      {/* Timing badge + follow-up date */}
      <div className="flex flex-wrap items-center gap-1.5">
        {timing && (
          <span className="inline-flex items-center rounded-full bg-amber-900/40 border border-amber-800 px-2 py-0.5 text-xs text-[var(--amber-text)] font-medium">
            {timing}
          </span>
        )}
        {nextFollowUpAt && (
          <span className="text-xs text-[var(--text-tertiary)]">· {nextFollowUpAt}</span>
        )}
        {followUpCount > 0 && (
          <span className="text-xs text-[var(--text-tertiary)]">
            · {followUpCount} relance{followUpCount > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Action buttons */}
      <div className="flex gap-1.5">
        <button
          onClick={handleNewSuggestion}
          disabled={loading || markingFollowUp}
          className="rounded border border-[var(--border-color)] px-2 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-input)] hover:text-[var(--text-content)] disabled:opacity-50 transition"
        >
          {loading ? '...' : '↻ Nouvelle suggestion'}
        </button>
        <button
          onClick={handleMarkFollowUp}
          disabled={loading || markingFollowUp}
          className="rounded border border-amber-800/60 px-2 py-1 text-xs text-[var(--amber-text)] hover:bg-[var(--amber-bg)] disabled:opacity-50 transition"
        >
          {markingFollowUp ? '...' : '✓ Marquer comme relancé'}
        </button>
      </div>
    </div>
  )
}
