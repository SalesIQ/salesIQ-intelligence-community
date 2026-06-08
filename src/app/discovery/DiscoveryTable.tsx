'use client'

import { useState, useMemo, useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import LeadActions from '@/components/LeadActions'
import ExpandableText from '@/components/ExpandableText'

type Signal = { id: string; type: string; title: string; description?: string | null }

type DiscoveryLead = {
  id: string
  company_name: string
  domain: string | null
  industry: string | null
  country: string | null
  icp_score: number | null
  timing_score: number | null
  ai_summary: string | null
  signals: Signal[]
  pastMessages: string[]
  contact_count: number
}

interface Props {
  leads: DiscoveryLead[]
  industries: string[]
  countries: string[]
}

const SIGNAL_DOT_COLORS: Record<string, string> = {
  HIRING: 'bg-blue-400',
  FUNDRAISING: 'bg-emerald-400',
  EXPANSION: 'bg-violet-400',
  NEWS: 'bg-slate-500',
}

const SIGNAL_LABELS: Record<string, string> = {
  HIRING: 'Recrutement',
  FUNDRAISING: 'Levee de fonds',
  EXPANSION: 'Expansion',
  NEWS: 'News',
}

const selectClass =
  'rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-content)] focus:outline-none focus:border-[var(--focus-border)] transition-colors'

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

function ScorePill({
  label,
  score,
  type,
}: {
  label: string
  score: number | null
  type: 'icp' | 'timing'
}) {
  if (score === null) return null
  const color =
    type === 'icp'
      ? score >= 70
        ? 'text-[var(--emerald-text)]'
        : score >= 40
          ? 'text-[var(--amber-text)]'
          : 'text-[var(--text-tertiary)]'
      : score >= 70
        ? 'text-[var(--indigo-text)]'
        : score >= 40
          ? 'text-[var(--amber-text)]'
          : 'text-[var(--text-tertiary)]'
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wide">
        {label}
      </span>
      <span className={`text-sm font-bold tabular-nums ${color}`}>{score}</span>
    </div>
  )
}

export default function DiscoveryTable({ leads, industries, countries }: Props) {
  const router = useRouter()
  const [industry, setIndustry] = useState('')
  const [country, setCountry] = useState('')
  const [signal, setSignal] = useState('')
  const [minScore, setMinScore] = useState('')
  const [rawSearch, setRawSearch] = useState('')
  const [search, setSearch] = useState('')
  const searchRef = useRef<HTMLInputElement>(null)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [pushing, setPushing] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setSearch(rawSearch), 300)
    return () => clearTimeout(t)
  }, [rawSearch])

  const filtered = useMemo(() => {
    const q = search.toLowerCase()
    return leads.filter((l) => {
      if (industry && l.industry !== industry) return false
      if (country && l.country !== country) return false
      if (signal && !l.signals.some((s) => s.type === signal)) return false
      if (minScore && (l.icp_score ?? 0) < parseInt(minScore)) return false
      if (q) {
        const hay = [l.company_name, l.industry, l.country, l.ai_summary]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [leads, industry, country, signal, minScore, search])

  const hasFilters = !!(industry || country || signal || minScore || search)

  function reset() {
    setIndustry('')
    setCountry('')
    setSignal('')
    setMinScore('')
    setRawSearch('')
    setSearch('')
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  function toggleSelectAll() {
    if (selectedIds.size === filtered.length) setSelectedIds(new Set())
    else setSelectedIds(new Set(filtered.map((l) => l.id)))
  }

  async function pushToCrm(ids: string[]) {
    if (ids.length === 0) return
    setPushing(true)
    try {
      const res = await fetch('/api/leads/push-to-crm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadIds: ids }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `${data.updated} entreprise${data.updated > 1 ? 's' : ''} ajoutee${data.updated > 1 ? 's' : ''} au CRM`,
        )
        setSelectedIds(new Set())
        router.refresh()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setPushing(false)
    }
  }

  async function deleteLeads(ids: string[]) {
    if (ids.length === 0) return
    setDeleting(true)
    try {
      const res = await fetch('/api/leads/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `${data.deleted} lead${data.deleted > 1 ? 's' : ''} supprime${data.deleted > 1 ? 's' : ''}`,
        )
        setSelectedIds(new Set())
        router.refresh()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="space-y-4">
      {/* Search & Filters */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 backdrop-blur-sm space-y-3">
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
            placeholder="Filtrer les leads decouverts..."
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
        <div className="flex flex-wrap items-center gap-3">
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
          <select
            value={signal}
            onChange={(e) => setSignal(e.target.value)}
            className={selectClass}
          >
            <option value="">Tous les signaux</option>
            <option value="HIRING">Recrutement</option>
            <option value="FUNDRAISING">Levee de fonds</option>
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
          <span className="text-xs text-[var(--text-tertiary)] ml-auto font-medium">
            {hasFilters ? `${filtered.length} / ${leads.length}` : `${leads.length} leads`}
          </span>
          {hasFilters && (
            <button
              onClick={reset}
              className="text-xs text-[var(--accent-text)] hover:underline transition"
            >
              Reinitialiser
            </button>
          )}
        </div>
      </div>

      {/* Bulk actions */}
      {selectedIds.size > 0 && (
        <div className="flex items-center gap-3 rounded-xl border border-[var(--violet-border)] bg-[var(--violet-bg)] px-5 py-3 animate-fade-in-up">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={selectedIds.size === filtered.length && filtered.length > 0}
              onChange={toggleSelectAll}
              className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
            />
            <span className="text-sm font-medium text-[var(--violet-text)]">
              {selectedIds.size} selectionne{selectedIds.size > 1 ? 's' : ''}
            </span>
          </label>
          <button
            onClick={() => pushToCrm([...selectedIds])}
            disabled={pushing || deleting}
            className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-all flex items-center gap-2 shadow-[0_4px_12px_rgba(16,185,129,0.25)]"
          >
            {pushing ? (
              <>
                <Spinner /> Ajout...
              </>
            ) : (
              'Ajouter au CRM'
            )}
          </button>
          <button
            onClick={() => deleteLeads([...selectedIds])}
            disabled={pushing || deleting}
            className="rounded-xl border border-[var(--red-border)] bg-[var(--red-bg)] px-4 py-2 text-xs font-medium text-[var(--red-text)] hover:brightness-110 disabled:opacity-40 transition-all flex items-center gap-2"
          >
            {deleting ? (
              <>
                <Spinner /> Suppression...
              </>
            ) : (
              'Supprimer'
            )}
          </button>
          <button
            onClick={() => setSelectedIds(new Set())}
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition-colors ml-auto"
          >
            Deselectionner
          </button>
        </div>
      )}

      {/* Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-6 py-16 text-center backdrop-blur-sm">
          <p className="text-sm text-[var(--text-tertiary)]">
            {hasFilters ? 'Aucun resultat.' : 'Aucun lead decouvert.'}
          </p>
          {!hasFilters && (
            <p className="text-xs text-[var(--text-tertiary)] mt-1.5">
              Lance une recherche pour decouvrir des leads.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {/* Select all toggle */}
          <div className="flex items-center gap-2 px-1">
            <input
              type="checkbox"
              checked={selectedIds.size === filtered.length && filtered.length > 0}
              onChange={toggleSelectAll}
              className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
            />
            <span className="text-xs text-[var(--text-tertiary)]">Tout selectionner</span>
          </div>

          {filtered.map((lead) => {
            const isSelected = selectedIds.has(lead.id)
            return (
              <div
                key={lead.id}
                className={`group rounded-2xl border bg-[var(--bg-card)] p-5 backdrop-blur-sm transition-all duration-200 hover:shadow-lg ${isSelected ? 'border-[var(--violet-border)] bg-[var(--violet-bg)]' : 'border-[var(--border-color)] hover:border-[var(--border-color-strong)]'}`}
              >
                {/* Top row: checkbox + company info + scores */}
                <div className="flex items-start gap-4">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(lead.id)}
                    className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer mt-0.5 shrink-0"
                  />

                  <div className="flex-1 min-w-0">
                    {/* Company header */}
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)] text-sm">
                          {lead.company_name}
                        </p>
                        <div className="flex items-center gap-3 mt-1 flex-wrap">
                          {lead.domain && (
                            <span className="text-xs text-[var(--text-tertiary)]">
                              {lead.domain}
                            </span>
                          )}
                          {lead.industry && (
                            <span className="text-xs text-[var(--text-secondary)]">
                              {lead.industry}
                            </span>
                          )}
                          {lead.country && (
                            <span className="text-xs text-[var(--text-tertiary)]">
                              {lead.country}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-4 shrink-0">
                        <ScorePill label="ICP" score={lead.icp_score} type="icp" />
                        <ScorePill label="Timing" score={lead.timing_score} type="timing" />
                      </div>
                    </div>

                    {/* Signals */}
                    {lead.signals.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-3">
                        {lead.signals.slice(0, 3).map((s) => (
                          <span
                            key={s.id}
                            title={s.title}
                            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-input)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${SIGNAL_DOT_COLORS[s.type] ?? 'bg-slate-500'}`}
                            />
                            {SIGNAL_LABELS[s.type] ?? s.type}
                          </span>
                        ))}
                        {lead.signals.length > 3 && (
                          <span className="text-[11px] text-[var(--text-tertiary)] self-center">
                            +{lead.signals.length - 3}
                          </span>
                        )}
                      </div>
                    )}

                    {/* AI Summary */}
                    {lead.ai_summary && (
                      <div className="mt-3">
                        <ExpandableText text={lead.ai_summary} />
                      </div>
                    )}

                    {/* Actions */}
                    <div className="mt-4 pt-3 border-t border-[var(--border-color)]">
                      <LeadActions
                        leadId={lead.id}
                        companyName={lead.company_name}
                        industry={lead.industry}
                        aiSummary={lead.ai_summary}
                        signals={lead.signals}
                        savedToCrm={false}
                        pastMessages={lead.pastMessages}
                        contactCount={lead.contact_count}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
