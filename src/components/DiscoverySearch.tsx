'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface SearchLead {
  company_name: string
  domain?: string | null
  industry?: string | null
  country?: string | null
  icp_score?: number | null
  timing_score?: number | null
  ai_summary?: string | null
  signals?: { type: string; title: string }[]
}

interface HistoryItem {
  id: string
  query: string
  resultsCount: number
  resultData: { leads: SearchLead[] } | null
  createdAt: string
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (mins < 60) return `il y a ${mins}m`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `il y a ${hours}h`
  const days = Math.floor(hours / 24)
  return `il y a ${days}j`
}

const SIGNAL_DOT: Record<string, string> = {
  HIRING: 'bg-blue-400',
  FUNDRAISING: 'bg-emerald-400',
  EXPANSION: 'bg-violet-400',
  NEWS: 'bg-slate-500',
}

const SIGNAL_LABEL: Record<string, string> = {
  HIRING: 'Recrutement',
  FUNDRAISING: 'Levee de fonds',
  EXPANSION: 'Expansion',
  NEWS: 'News',
}

interface Props {
  previousSearches: string[]
}

export default function DiscoverySearch({ previousSearches: _prev }: Props) {
  const router = useRouter()
  const [query, setQuery] = useState('')
  const [loading, setLoading] = useState(false)
  const [leads, setLeads] = useState<SearchLead[]>([])
  const [activeQuery, setActiveQuery] = useState<string | null>(null)
  const [localRedirect, setLocalRedirect] = useState(false)

  const [history, setHistory] = useState<HistoryItem[]>([])
  const [historyLoaded, setHistoryLoaded] = useState(false)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)

  useEffect(() => {
    loadHistory()
  }, [])

  async function loadHistory() {
    try {
      const res = await fetch('/api/search')
      const data = await res.json()
      if (data.success && data.history?.length > 0) {
        setHistory(data.history)
        const latest = data.history[0]
        if (latest.resultData?.leads) {
          setLeads(latest.resultData.leads)
          setActiveQuery(latest.query)
        }
      }
      setHistoryLoaded(true)
    } catch {
      setHistoryLoaded(true)
    }
  }

  function showHistoryItem(item: HistoryItem) {
    if (item.resultData?.leads) {
      setLeads(item.resultData.leads)
      setActiveQuery(item.query)
      setSelectedIds(new Set())
    }
  }

  function leadKey(lead: SearchLead) {
    return lead.domain || lead.company_name
  }

  function toggleSelect(lead: SearchLead) {
    const key = leadKey(lead)
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function selectAll() {
    const all = leads.map((l) => leadKey(l))
    setSelectedIds(selectedIds.size === all.length ? new Set() : new Set(all))
  }

  async function handleSearch(searchQuery: string) {
    const q = searchQuery.trim()
    if (!q || loading) return

    setQuery(q)
    setLoading(true)
    setLeads([])
    setSelectedIds(new Set())
    setActiveQuery(q)
    setLocalRedirect(false)

    const tid = toast.loading('Claude recherche sur le web...')
    try {
      const res = await fetch('/api/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q }),
      })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        const n = data.count ?? 0
        toast.success(
          n > 0
            ? `${n} entreprise${n > 1 ? 's' : ''} trouvee${n > 1 ? 's' : ''}`
            : 'Aucun lead trouve',
          { id: tid },
        )
        if (data.resultData?.leads) {
          setLeads(data.resultData.leads)
        }
        loadHistory()
      } else if (data.isLocal) {
        toast.dismiss(tid)
        setLocalRedirect(true)
        setActiveQuery(null)
      } else {
        toast.error(data.error ?? 'Erreur', { id: tid })
        setActiveQuery(null)
      }
    } catch {
      toast.error('Erreur reseau', { id: tid })
      setActiveQuery(null)
    } finally {
      setLoading(false)
    }
  }

  async function handleImport() {
    if (selectedIds.size === 0) return
    setImporting(true)

    const leadsToImport = leads.filter((l) => selectedIds.has(leadKey(l)))

    try {
      const res = await fetch('/api/brainstorm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'import',
          leads: leadsToImport.map((l) => ({
            company_name: l.company_name,
            domain: l.domain,
            industry: l.industry,
            country: l.country,
            category: 'Recherche web',
            reason: l.ai_summary || '',
            target_persona: null,
          })),
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `${data.imported} entreprise${data.imported > 1 ? 's' : ''} ajoutee${data.imported > 1 ? 's' : ''} au CRM`,
        )
        setSelectedIds(new Set())
        router.refresh()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setImporting(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Search input */}
      <div className="space-y-3">
        <div className="flex gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch(query)}
            placeholder="Ex: SaaS B2B qui recrutent un VP Sales en France"
            disabled={loading}
            className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] disabled:opacity-50 transition-all duration-200"
          />
          <button
            onClick={() => handleSearch(query)}
            disabled={loading || !query.trim()}
            className="flex items-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-6 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-40 transition-all whitespace-nowrap shadow-[0_4px_12px_rgba(139,92,246,0.25)]"
          >
            {loading ? (
              <>
                <Spinner /> Recherche...
              </>
            ) : (
              'Rechercher'
            )}
          </button>
        </div>

        {loading && (
          <p className="text-xs text-[var(--text-tertiary)] animate-pulse-soft">
            Claude recherche sur le web et analyse les signaux... (30-90 secondes)
          </p>
        )}
      </div>

      {/* Local redirect warning */}
      {localRedirect && (
        <div className="rounded-xl border border-[var(--violet-border)] bg-[var(--violet-bg)] p-4 space-y-2">
          <p className="text-sm text-[var(--text-primary)]">
            Cette recherche semble locale (artisans, commerces, entreprises par ville).
          </p>
          <p className="text-xs text-[var(--text-tertiary)]">
            La recherche IA est optimisee pour les signaux business. Pour les recherches locales,
            utilisez Google Maps.
          </p>
          <div className="flex gap-2">
            <Link
              href="/linkedin-search"
              className="inline-block rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2 text-xs text-white hover:bg-[var(--btn-primary-bg-hover)] transition"
            >
              Rechercher sur Google Maps →
            </Link>
            <button
              onClick={() => {
                setLocalRedirect(false)
                handleSearch(query)
              }}
              className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
            >
              Chercher quand meme
            </button>
          </div>
        </div>
      )}

      {/* History pills */}
      {historyLoaded && history.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--text-tertiary)]">Recent :</span>
          {history.map((item) => (
            <button
              key={item.id}
              onClick={() => showHistoryItem(item)}
              title={item.query}
              className={`rounded-full border px-3 py-1 text-[11px] font-medium transition-all duration-200 truncate max-w-[260px] ${
                activeQuery === item.query
                  ? 'border-[var(--violet-border)] bg-[var(--violet-bg)] text-[var(--violet-text)]'
                  : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] hover:border-[var(--border-color-strong)]'
              }`}
            >
              {item.query.length > 40 ? item.query.slice(0, 40) + '...' : item.query}
              <span className="ml-1.5 text-[10px] opacity-60">
                {item.resultsCount} · {timeAgo(item.createdAt)}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Active query label */}
      {!loading && leads.length > 0 && activeQuery && (
        <p className="text-xs text-[var(--text-tertiary)]">
          Resultats pour :{' '}
          <span className="text-[var(--text-secondary)] font-medium">
            &quot;{activeQuery}&quot;
          </span>
        </p>
      )}

      {/* Results */}
      {!loading && leads.length > 0 && (
        <div className="space-y-3">
          {/* Toolbar */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={selectedIds.size === leads.length && leads.length > 0}
                onChange={selectAll}
                className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
              />
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                {leads.length} entreprise{leads.length > 1 ? 's' : ''} trouvee
                {leads.length > 1 ? 's' : ''}
                {selectedIds.size > 0 && (
                  <span className="text-[var(--violet-text)] ml-1.5">
                    · {selectedIds.size} selectionnee{selectedIds.size > 1 ? 's' : ''}
                  </span>
                )}
              </p>
            </div>
            {selectedIds.size > 0 && (
              <button
                onClick={handleImport}
                disabled={importing}
                className="rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-all flex items-center gap-2 shadow-[0_4px_12px_rgba(16,185,129,0.25)]"
              >
                {importing ? (
                  <>
                    <Spinner /> Import...
                  </>
                ) : (
                  `Ajouter ${selectedIds.size} au CRM`
                )}
              </button>
            )}
          </div>

          {/* Cards */}
          <div className="space-y-2.5">
            {leads.map((lead) => {
              const key = leadKey(lead)
              const isSelected = selectedIds.has(key)
              return (
                <div
                  key={key}
                  onClick={() => toggleSelect(lead)}
                  className={`group rounded-2xl border p-5 cursor-pointer transition-all duration-200 hover:shadow-lg ${isSelected ? 'border-[var(--violet-border)] bg-[var(--violet-bg)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-color-strong)]'}`}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(lead)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer mt-0.5 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-4">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--text-primary)]">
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
                          {lead.icp_score != null && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wide">
                                ICP
                              </span>
                              <span
                                className={`text-sm font-bold tabular-nums ${lead.icp_score >= 70 ? 'text-[var(--emerald-text)]' : lead.icp_score >= 40 ? 'text-[var(--amber-text)]' : 'text-[var(--text-tertiary)]'}`}
                              >
                                {lead.icp_score}
                              </span>
                            </div>
                          )}
                          {lead.timing_score != null && (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[10px] text-[var(--text-tertiary)] uppercase tracking-wide">
                                Timing
                              </span>
                              <span
                                className={`text-sm font-bold tabular-nums ${lead.timing_score >= 70 ? 'text-[var(--indigo-text)]' : lead.timing_score >= 40 ? 'text-[var(--amber-text)]' : 'text-[var(--text-tertiary)]'}`}
                              >
                                {lead.timing_score}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Signals */}
                      {lead.signals && lead.signals.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-3">
                          {lead.signals.map((s, i) => (
                            <span
                              key={i}
                              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--bg-input)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)]"
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${SIGNAL_DOT[s.type] || 'bg-slate-500'}`}
                              />
                              {SIGNAL_LABEL[s.type] || s.type}
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Summary */}
                      {lead.ai_summary && (
                        <p className="text-xs text-[var(--text-tertiary)] mt-2 leading-relaxed line-clamp-2">
                          {lead.ai_summary}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Empty state */}
      {!loading &&
        leads.length === 0 &&
        historyLoaded &&
        history.length === 0 &&
        !localRedirect && (
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-6 py-12 text-center backdrop-blur-sm">
            <p className="text-sm text-[var(--text-tertiary)]">
              Recherchez des entreprises avec des signaux d'achat (recrutements, levees de fonds,
              actualites).
            </p>
          </div>
        )}
    </div>
  )
}
