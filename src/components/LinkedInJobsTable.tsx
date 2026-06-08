'use client'

import { useState, useMemo, useEffect, useRef } from 'react'

export type LinkedInLead = {
  id: string
  company_name: string
  domain: string | null
  country: string | null
  job_title: string
  job_location: string
  icp_score: number | null
  created_at: string
  isNew?: boolean
}

interface Props {
  leads: LinkedInLead[]
}

export default function LinkedInJobsTable({ leads }: Props) {
  const [rawSearch, setRawSearch] = useState('')
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = setTimeout(() => setSearch(rawSearch), 300)
    return () => clearTimeout(timer)
  }, [rawSearch])

  const filtered = useMemo(() => {
    if (!search) return leads
    const q = search.toLowerCase()
    return leads.filter((l) => {
      const hay = [l.company_name, l.country, l.job_title].filter(Boolean).join(' ').toLowerCase()
      return hay.includes(q)
    })
  }, [leads, search])

  const hasSearch = search.length > 0
  const newCount = leads.filter((l) => l.isNew).length

  return (
    <div className="space-y-4">
      {/* Header & Search */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 backdrop-blur-sm space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-base font-semibold font-[family-name:var(--font-outfit)] tracking-tight">
              LinkedIn Jobs
            </h2>
            {newCount > 0 && (
              <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--violet-text)]">
                <span className="h-2 w-2 rounded-full bg-violet-400 animate-pulse" />
                {newCount} nouveau{newCount > 1 ? 'x' : ''} aujourd&apos;hui
              </span>
            )}
          </div>
          <span className="text-xs text-[var(--text-tertiary)] font-medium">
            {hasSearch
              ? `${filtered.length} resultat${filtered.length !== 1 ? 's' : ''} sur ${leads.length}`
              : `${leads.length} entreprise${leads.length !== 1 ? 's' : ''} qui recrutent`}
          </span>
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
            placeholder="Rechercher par entreprise, pays, poste..."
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
      {leads.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-6 py-16 text-center backdrop-blur-sm">
          <p className="text-sm text-[var(--text-tertiary)]">Aucune offre LinkedIn collectee.</p>
          <p className="text-xs text-[var(--text-tertiary)] mt-1.5">
            Lance le pipeline pour collecter les jobs du jour.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-6 py-16 text-center backdrop-blur-sm">
          <p className="text-sm text-[var(--text-tertiary)]">
            Aucun resultat pour &quot;{search}&quot;.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((lead) => (
            <div
              key={lead.id}
              className="group rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 backdrop-blur-sm hover:border-[var(--border-color-strong)] hover:shadow-lg transition-all duration-200"
            >
              <div className="flex items-start justify-between gap-4">
                {/* Left: Company + Job */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="font-medium text-[var(--text-primary)] text-sm">
                      {lead.company_name}
                    </p>
                    {lead.isNew && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--violet-text)] uppercase tracking-wide">
                        <span className="h-1.5 w-1.5 rounded-full bg-violet-400 animate-pulse" />
                        NEW
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1 flex-wrap">
                    {lead.domain && (
                      <span className="text-xs text-[var(--text-tertiary)]">{lead.domain}</span>
                    )}
                    {lead.country && (
                      <span className="text-xs text-[var(--text-secondary)]">{lead.country}</span>
                    )}
                  </div>

                  {/* Job info */}
                  <div className="flex items-center gap-3 mt-3 flex-wrap">
                    <span className="inline-flex items-center rounded-md bg-[var(--blue-bg)] px-2.5 py-1 text-xs font-medium text-[var(--blue-text)]">
                      {lead.job_title}
                    </span>
                    {lead.job_location && (
                      <span className="text-xs text-[var(--text-tertiary)]">
                        {lead.job_location}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--blue-text)]">
                      <span className="h-1.5 w-1.5 rounded-full bg-blue-400" />
                      Recrutement
                    </span>
                  </div>
                </div>

                {/* Right: Score */}
                {lead.icp_score !== null && (
                  <div className="flex flex-col items-end shrink-0">
                    <span className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wide">
                      ICP
                    </span>
                    <span
                      className={`text-lg font-bold tabular-nums ${
                        lead.icp_score >= 70
                          ? 'text-[var(--emerald-text)]'
                          : lead.icp_score >= 40
                            ? 'text-[var(--amber-text)]'
                            : 'text-[var(--text-tertiary)]'
                      }`}
                    >
                      {lead.icp_score}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
