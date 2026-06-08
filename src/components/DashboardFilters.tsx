'use client'

import { useState, useMemo, useEffect, useRef, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import ContactButton from './ContactButton'
import RecalculateButton from './RecalculateButton'
import ExpandableText from './ExpandableText'

type SignalType = 'HIRING' | 'FUNDRAISING' | 'EXPANSION' | 'NEWS'

type Signal = { id: string; type: SignalType; title: string }

export type FilterableLead = {
  id: string
  company_name: string
  domain: string | null
  industry: string | null
  country: string | null
  employee_count: number | null
  icp_score: number | null
  timing_score: number | null
  similarity_score: number | null
  ai_summary: string | null
  saved_to_crm: boolean
  signals: Signal[]
  created_at: string // ISO date string
  isNew?: boolean // true if created in last 24h
}

interface Props {
  leads: FilterableLead[]
  industries: string[]
  countries: string[]
}

const SIGNAL_COLORS: Record<SignalType, string> = {
  HIRING: 'bg-[var(--blue-bg)] text-[var(--blue-text)] border-[var(--blue-border)]',
  FUNDRAISING: 'bg-[var(--emerald-bg)] text-[var(--emerald-text)] border-[var(--emerald-border)]',
  EXPANSION: 'bg-[var(--purple-bg)] text-[var(--purple-text)] border-[var(--purple-border)]',
  NEWS: 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-color)]',
}

const SIGNAL_LABELS: Record<SignalType, string> = {
  HIRING: 'Recrutement',
  FUNDRAISING: 'Levée de fonds',
  EXPANSION: 'Expansion',
  NEWS: 'News',
}

function SimilarityBar({ score }: { score: number | null }) {
  if (score === null) return <span className="text-[var(--text-tertiary)] text-xs">—</span>
  const color = score >= 70 ? 'bg-emerald-500' : score >= 40 ? 'bg-amber-500' : 'bg-red-500'
  const textColor =
    score >= 70
      ? 'text-[var(--emerald-text)]'
      : score >= 40
        ? 'text-[var(--amber-text)]'
        : 'text-[var(--red-text)]'
  return (
    <div className="flex flex-col items-center gap-1 min-w-[48px]">
      <span className={`text-xs font-bold ${textColor}`}>{score}</span>
      <div className="w-10 h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
        <div className={`h-full rounded-full ${color}`} style={{ width: `${score}%` }} />
      </div>
    </div>
  )
}

function DashboardFiltersInner({ leads, industries, countries }: Props) {
  const searchParams = useSearchParams()

  const [industry, setIndustry] = useState(searchParams.get('industry') ?? '')
  const [country, setCountry] = useState(searchParams.get('country') ?? '')
  const [signal, setSignal] = useState(searchParams.get('signal') ?? '')
  const [minScore, setMinScore] = useState(searchParams.get('minScore') ?? '')
  const [todayOnly, setTodayOnly] = useState(false)
  const [rawSearch, setRawSearch] = useState('')
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  // Debounce search input by 300ms
  useEffect(() => {
    const timer = setTimeout(() => setSearch(rawSearch), 300)
    return () => clearTimeout(timer)
  }, [rawSearch])

  const hasFilters = !!(industry || country || signal || minScore || todayOnly)
  const hasSearch = search.length > 0
  const hasAny = hasFilters || hasSearch

  const oneDayAgo = useMemo(() => Date.now() - 24 * 60 * 60 * 1000, [])

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return leads.filter((l) => {
      if (industry && l.industry !== industry) return false
      if (country && l.country !== country) return false
      if (signal && !l.signals.some((s) => s.type === signal)) return false
      if (minScore && (l.icp_score ?? 0) < parseInt(minScore)) return false
      if (todayOnly && new Date(l.created_at).getTime() < oneDayAgo) return false
      if (q) {
        const hay = [l.company_name, l.industry, l.country, l.ai_summary]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [leads, industry, country, signal, minScore, todayOnly, oneDayAgo, search])

  function reset() {
    setIndustry('')
    setCountry('')
    setSignal('')
    setMinScore('')
    setTodayOnly(false)
    setRawSearch('')
    setSearch('')
  }

  const selectClass =
    'rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-content)] focus:outline-none focus:border-[var(--focus-border)]'

  return (
    <div
      id="tableau1"
      className="rounded-xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] overflow-hidden"
    >
      {/* Header */}
      <div className="px-6 py-4 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Tableau 1 — Opportunités</h2>
          <span className="text-xs text-[var(--text-tertiary)]">
            {hasAny
              ? `${filtered.length} résultat${filtered.length !== 1 ? 's' : ''} sur ${leads.length}`
              : `${leads.length} entreprise${leads.length !== 1 ? 's' : ''}`}{' '}
            · triées par similarité
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <RecalculateButton />
        </div>
      </div>

      {/* Search bar */}
      <div className="px-6 py-3 border-b border-[var(--border-color)]">
        <div className="relative">
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--text-tertiary)] pointer-events-none"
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
            placeholder="Rechercher une entreprise, secteur, pays..."
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] pl-9 pr-8 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-1 focus:ring-[var(--focus-ring)]"
          />
          {rawSearch && (
            <button
              onClick={() => {
                setRawSearch('')
                setSearch('')
                searchRef.current?.focus()
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
              aria-label="Effacer la recherche"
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

      {/* Filters */}
      <div className="px-6 py-3 border-b border-[var(--border-color)] flex flex-wrap items-center gap-3">
        <select
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          className={selectClass}
        >
          <option value="">Tous les secteurs</option>
          {industries.map((i) => (
            <option key={i} value={i}>
              {i}
            </option>
          ))}
        </select>

        <select
          value={country}
          onChange={(e) => setCountry(e.target.value)}
          className={selectClass}
        >
          <option value="">Tous les pays</option>
          {countries.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select value={signal} onChange={(e) => setSignal(e.target.value)} className={selectClass}>
          <option value="">Tous les signaux</option>
          <option value="HIRING">Recrutement</option>
          <option value="FUNDRAISING">Levée de fonds</option>
          <option value="EXPANSION">Expansion</option>
          <option value="NEWS">News</option>
        </select>

        <select
          value={minScore}
          onChange={(e) => setMinScore(e.target.value)}
          className={selectClass}
        >
          <option value="">Score ICP min.</option>
          <option value="40">≥ 40</option>
          <option value="60">≥ 60</option>
          <option value="70">≥ 70</option>
          <option value="80">≥ 80</option>
        </select>

        <label className="flex items-center gap-1.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={todayOnly}
            onChange={(e) => setTodayOnly(e.target.checked)}
            className="h-3.5 w-3.5 rounded border-[var(--border-color)] bg-[var(--bg-input)] text-indigo-500 focus:ring-[var(--focus-ring)] focus:ring-offset-gray-900"
          />
          <span className="text-xs text-[var(--text-secondary)]">Trouvés aujourd&apos;hui</span>
        </label>

        {hasAny && (
          <button
            onClick={reset}
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition underline"
          >
            Réinitialiser
          </button>
        )}
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="px-6 py-16 text-center text-[var(--text-tertiary)]">
          <p className="text-sm">
            {hasAny ? 'Aucun résultat pour cette recherche.' : "Aucun lead pour l'instant."}
          </p>
          {!hasAny && <p className="text-xs mt-1">Lance une recherche pour découvrir des leads.</p>}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[var(--bg-card-header)] border-b border-[var(--border-color)] text-xs text-[var(--text-tertiary)] uppercase tracking-wider">
                <th className="px-4 py-3 text-left font-medium">Entreprise</th>
                <th className="px-4 py-3 text-left font-medium">Secteur · Pays</th>
                <th className="px-4 py-3 text-left font-medium">Signaux</th>
                <th className="px-4 py-3 text-center font-medium">ICP</th>
                <th className="px-4 py-3 text-center font-medium">Timing</th>
                <th className="px-4 py-3 text-center font-medium">Similarité</th>
                <th className="px-4 py-3 text-left font-medium">Résumé IA</th>
                <th className="px-4 py-3 text-left font-medium"></th>
                <th className="px-4 py-3 text-left font-medium"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]/50">
              {filtered.map((lead) => (
                <tr
                  key={lead.id}
                  className="hover:bg-[var(--bg-card-hover)] transition-colors align-top"
                >
                  <td className="px-4 py-3.5">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <p className="font-medium text-[var(--text-primary)]">
                          {lead.company_name}
                        </p>
                        {lead.isNew && (
                          <span className="inline-flex items-center rounded-full bg-[var(--violet-bg)] border border-[var(--violet-border)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--violet-text)] uppercase tracking-wide">
                            NEW
                          </span>
                        )}
                      </div>
                      {lead.domain && (
                        <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{lead.domain}</p>
                      )}
                      {lead.employee_count && (
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {lead.employee_count} emp.
                        </p>
                      )}
                    </div>
                  </td>

                  <td className="px-4 py-3.5">
                    <p className="text-[var(--text-content)]">{lead.industry ?? '—'}</p>
                    <p className="text-xs text-[var(--text-tertiary)]">{lead.country ?? '—'}</p>
                  </td>

                  <td className="px-4 py-3.5">
                    {lead.signals.length === 0 ? (
                      <span className="text-[var(--text-tertiary)] text-xs">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {lead.signals.slice(0, 3).map((sig) => (
                          <span
                            key={sig.id}
                            title={sig.title}
                            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${SIGNAL_COLORS[sig.type]}`}
                          >
                            {SIGNAL_LABELS[sig.type]}
                          </span>
                        ))}
                        {lead.signals.length > 3 && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            +{lead.signals.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-center">
                    {lead.icp_score !== null ? (
                      <span
                        className={`text-sm font-bold ${
                          lead.icp_score >= 70
                            ? 'text-[var(--emerald-text)]'
                            : lead.icp_score >= 40
                              ? 'text-[var(--amber-text)]'
                              : 'text-[var(--text-tertiary)]'
                        }`}
                      >
                        {lead.icp_score}
                      </span>
                    ) : (
                      <span className="text-[var(--text-tertiary)] text-xs">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-center">
                    {lead.timing_score !== null ? (
                      <span
                        className={`text-sm font-bold ${
                          lead.timing_score >= 70
                            ? 'text-[var(--indigo-text)]'
                            : lead.timing_score >= 40
                              ? 'text-[var(--amber-text)]'
                              : 'text-[var(--text-tertiary)]'
                        }`}
                      >
                        {lead.timing_score}
                      </span>
                    ) : (
                      <span className="text-[var(--text-tertiary)] text-xs">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-center">
                    <SimilarityBar score={lead.similarity_score} />
                  </td>

                  <td className="px-4 py-3.5 max-w-xs">
                    {lead.ai_summary ? (
                      <ExpandableText text={lead.ai_summary} />
                    ) : (
                      <span className="text-[var(--text-tertiary)] text-xs">—</span>
                    )}
                  </td>

                  <td className="px-4 py-3.5">
                    <ContactButton leadId={lead.id} companyName={lead.company_name} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export default function DashboardFilters(props: Props) {
  return (
    <Suspense fallback={null}>
      <DashboardFiltersInner {...props} />
    </Suspense>
  )
}
