'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import AutoCompute from './AutoCompute'
import LeadFollowUpRow from './LeadFollowUpRow'

export type ActiveLead = {
  id: string
  company_name: string
  industry: string | null
  country: string | null
  status: string
  follow_up_urgency: string | null
  follow_up_count: number
  next_follow_up_at: string | null
  suggested_approach: string | null
  pastMessages: string[]
}

interface Props {
  leads: ActiveLead[]
}

const URGENCY_ORDER: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 }

export default function FollowUpTable({ leads }: Props) {
  const [rawSearch, setRawSearch] = useState('')
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => setSearch(rawSearch), 300)
    return () => clearTimeout(timer)
  }, [rawSearch])

  const sorted = useMemo(
    () =>
      [...leads].sort((a, b) => {
        const ao = URGENCY_ORDER[a.follow_up_urgency ?? ''] ?? 3
        const bo = URGENCY_ORDER[b.follow_up_urgency ?? ''] ?? 3
        return ao - bo
      }),
    [leads],
  )

  const filtered = useMemo(() => {
    if (!search) return sorted
    const q = search.toLowerCase()
    return sorted.filter((l) => {
      const hay = [l.company_name, l.industry, l.country].filter(Boolean).join(' ').toLowerCase()
      return hay.includes(q)
    })
  }, [sorted, search])

  const highCount = sorted.filter((l) => l.follow_up_urgency === 'HIGH').length
  const mediumCount = sorted.filter((l) => l.follow_up_urgency === 'MEDIUM').length
  const hasSearch = search.length > 0

  return (
    <div className="space-y-4">
      {/* Header & Search */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 backdrop-blur-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold font-[family-name:var(--font-outfit)] tracking-tight">
              Suivi actif
            </h2>
            {highCount > 0 && (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--red-text)]">
                <span className="h-2 w-2 rounded-full bg-red-400 animate-pulse" />
                {highCount} relance{highCount > 1 ? 's' : ''} urgente{highCount > 1 ? 's' : ''}
              </span>
            )}
            {mediumCount > 0 && (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--amber-text)]">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                {mediumCount} a planifier
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs text-[var(--text-tertiary)] font-medium">
              {hasSearch
                ? `${filtered.length} resultat${filtered.length !== 1 ? 's' : ''} sur ${sorted.length}`
                : `${sorted.length} en cours`}
            </span>
            <AutoCompute />
          </div>
        </div>

        <div className="relative">
          <svg
            className="absolute left-3.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-tertiary)] pointer-events-none"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
          <input
            ref={searchRef}
            type="text"
            value={rawSearch}
            onChange={(e) => setRawSearch(e.target.value)}
            placeholder="Rechercher dans le suivi..."
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] pl-10 pr-8 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all duration-200"
          />
          {rawSearch && (
            <button
              onClick={() => {
                setRawSearch('')
                setSearch('')
                searchRef.current?.focus()
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition-colors"
              aria-label="Effacer"
            >
              <svg
                className="h-3.5 w-3.5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>

      {/* Cards */}
      {sorted.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-6 py-16 text-center backdrop-blur-sm">
          <p className="text-sm text-[var(--text-tertiary)]">Aucun lead en suivi actif.</p>
          <p className="text-xs text-[var(--text-tertiary)] mt-1.5">
            Clique sur &quot;Contacter&quot; dans le Tableau 1 pour demarrer.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-6 py-16 text-center backdrop-blur-sm">
          <p className="text-sm text-[var(--text-tertiary)]">
            Aucun resultat pour &quot;{search}&quot;.
          </p>
          <button
            onClick={() => {
              setRawSearch('')
              setSearch('')
            }}
            className="text-xs text-[var(--accent-text)] hover:underline transition mt-1.5"
          >
            Effacer la recherche
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((lead) => (
            <LeadFollowUpRow
              key={lead.id}
              leadId={lead.id}
              companyName={lead.company_name}
              industry={lead.industry}
              country={lead.country}
              status={lead.status}
              urgency={lead.follow_up_urgency}
              suggestedApproach={lead.suggested_approach}
              nextFollowUpAt={lead.next_follow_up_at}
              followUpCount={lead.follow_up_count}
              pastMessages={lead.pastMessages}
            />
          ))}
        </div>
      )}
    </div>
  )
}
