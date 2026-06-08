'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import { handleBillingError } from '@/lib/client/billing-error'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface BrainstormLead {
  company_name: string
  domain?: string
  industry?: string
  country?: string
  category: string
  reason: string
  target_persona?: string
  alreadyInCrm?: boolean
  crmLeadId?: string
}

interface BrainstormCategory {
  name: string
  description: string
  leads: BrainstormLead[]
}

interface HistoryItem {
  id: string
  query: string
  resultsCount: number
  resultData: { categories: BrainstormCategory[] } | null
  createdAt: string
}

function Spinner() {
  return (
    <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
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

export default function BrainstormPanel() {
  const router = useRouter()
  const [prompt, setPrompt] = useState('')
  const [loading, setLoading] = useState(false)
  const [categories, setCategories] = useState<BrainstormCategory[]>([])
  const [activeQuery, setActiveQuery] = useState<string | null>(null)
  const [hasProfile, setHasProfile] = useState<boolean | null>(null)

  const [history, setHistory] = useState<HistoryItem[]>([])
  const [historyLoaded, setHistoryLoaded] = useState(false)

  const [selectedLeads, setSelectedLeads] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)

  // Load profile check + brainstorm history on mount
  useEffect(() => {
    fetch('/api/sender-profile')
      .then((r) => r.json())
      .then((d) => {
        const p = d.profile
        setHasProfile(!!(p?.company_name && p?.value_prop))
      })
      .catch(() => setHasProfile(true))

    loadHistory()
  }, [])

  async function loadHistory() {
    try {
      const res = await fetch('/api/brainstorm')
      const data = await res.json()
      if (data.success && data.history?.length > 0) {
        setHistory(data.history)
        // Auto-display latest brainstorm
        const latest = data.history[0]
        if (latest.resultData?.categories) {
          setCategories(latest.resultData.categories)
          setActiveQuery(latest.query)
        }
      }
      setHistoryLoaded(true)
    } catch {
      setHistoryLoaded(true)
    }
  }

  function showHistoryItem(item: HistoryItem) {
    if (item.resultData?.categories) {
      setCategories(item.resultData.categories)
      setActiveQuery(item.query)
      setSelectedLeads(new Set())
    }
  }

  function leadKey(lead: BrainstormLead) {
    return `${lead.company_name}::${lead.category}`
  }

  function toggleSelect(lead: BrainstormLead) {
    const key = leadKey(lead)
    setSelectedLeads((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function selectableLeads() {
    return categories.flatMap((c) => c.leads.filter((l) => !l.alreadyInCrm))
  }

  function selectAll() {
    const all = selectableLeads().map((l) => leadKey(l))
    setSelectedLeads(selectedLeads.size === all.length ? new Set() : new Set(all))
  }

  function selectCategory(cat: BrainstormCategory) {
    const catKeys = cat.leads.filter((l) => !l.alreadyInCrm).map((l) => leadKey(l))
    const allSelected = catKeys.every((k) => selectedLeads.has(k))
    setSelectedLeads((prev) => {
      const next = new Set(prev)
      catKeys.forEach((k) => (allSelected ? next.delete(k) : next.add(k)))
      return next
    })
  }

  async function handleBrainstorm() {
    if (!prompt.trim() || loading) return
    setLoading(true)
    setCategories([])
    setSelectedLeads(new Set())
    setActiveQuery(prompt.trim())

    try {
      const res = await fetch('/api/brainstorm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim() }),
      })
      const data = await res.json()
      if (data.success && data.result?.categories) {
        notifyCreditsChanged()
        setCategories(data.result.categories)
        const totalLeads = data.result.categories.reduce(
          (sum: number, c: BrainstormCategory) => sum + c.leads.length,
          0,
        )
        toast.success(
          `${totalLeads} suggestions generees dans ${data.result.categories.length} categories`,
        )
        // Refresh history
        loadHistory()
      } else {
        if (!handleBillingError(res.status, data)) toast.error(data.error || 'Erreur')
        setActiveQuery(null)
      }
    } catch (err) {
      console.error('[brainstorm] fetch error:', err)
      toast.error('Erreur reseau')
      setActiveQuery(null)
    } finally {
      setLoading(false)
    }
  }

  async function handleImport() {
    if (selectedLeads.size === 0) return
    setImporting(true)

    const leadsToImport = categories.flatMap((c) =>
      c.leads.filter((l) => selectedLeads.has(leadKey(l))),
    )

    try {
      const res = await fetch('/api/brainstorm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'import', leads: leadsToImport }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `${data.imported} entreprise${data.imported > 1 ? 's' : ''} ajoutee${data.imported > 1 ? 's' : ''} au CRM`,
        )
        setSelectedLeads(new Set())
        router.refresh()
      } else {
        if (!handleBillingError(res.status, data)) toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setImporting(false)
    }
  }

  const totalLeads = categories.reduce((sum, c) => sum + (c.leads?.length ?? 0), 0)
  const selectableCount = categories.reduce(
    (sum, c) => sum + (c.leads ?? []).filter((l) => !l.alreadyInCrm).length,
    0,
  )
  const inCrmCount = totalLeads - selectableCount

  return (
    <div className="space-y-5">
      {/* Profile warning */}
      {hasProfile === false && (
        <div className="rounded-xl border border-[var(--amber-border)] bg-[var(--amber-bg)] px-4 py-3 flex items-center justify-between gap-3">
          <p className="text-xs text-[var(--amber-text)]">
            Completez votre profil entreprise dans les parametres pour de meilleurs resultats.
          </p>
          <Link
            href="/settings/sender-profile"
            className="text-xs font-medium text-[var(--accent-text)] hover:underline whitespace-nowrap"
          >
            Configurer →
          </Link>
        </div>
      )}

      {/* Input */}
      <div className="space-y-3">
        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && e.metaKey) handleBrainstorm()
          }}
          placeholder="Ex: Trouve-moi des entreprises en Suisse romande qui pourraient avoir besoin de nos services, en ciblant des secteurs auxquels je n'aurais pas pense"
          rows={2}
          disabled={loading}
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] disabled:opacity-50 transition-all duration-200 resize-none"
        />
        <div className="flex items-center justify-between">
          <p className="text-xs text-[var(--text-tertiary)]">⌘ + Enter pour lancer</p>
          <button
            onClick={handleBrainstorm}
            disabled={loading || !prompt.trim()}
            className="flex items-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-6 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-40 transition-all shadow-[0_4px_12px_rgba(139,92,246,0.25)] hover:shadow-[0_8px_20px_rgba(139,92,246,0.3)]"
          >
            {loading ? (
              <>
                <Spinner /> Claude reflechit...
              </>
            ) : (
              'Brainstormer'
            )}
          </button>
        </div>
      </div>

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

      {/* Loading state */}
      {loading && (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-8 text-center backdrop-blur-sm">
          <div className="inline-flex items-center gap-3 text-sm text-[var(--text-secondary)]">
            <Spinner />
            Claude analyse votre marche et genere des suggestions...
          </div>
        </div>
      )}

      {/* Active query label */}
      {!loading && categories.length > 0 && activeQuery && (
        <p className="text-xs text-[var(--text-tertiary)]">
          Resultats pour :{' '}
          <span className="text-[var(--text-secondary)] font-medium">
            &quot;{activeQuery}&quot;
          </span>
        </p>
      )}

      {/* Results */}
      {!loading && categories.length === 0 && historyLoaded && history.length === 0 && (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-6 py-16 text-center backdrop-blur-sm">
          <p className="text-sm text-[var(--text-tertiary)]">
            Decrivez ce que vous cherchez et Claude generera des suggestions d'entreprises cibles.
          </p>
        </div>
      )}

      {categories.length > 0 && !loading && (
        <div className="space-y-4">
          {/* Toolbar */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={selectedLeads.size === selectableCount && selectableCount > 0}
                onChange={selectAll}
                className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
              />
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                {totalLeads} suggestion{totalLeads > 1 ? 's' : ''} dans {categories.length}{' '}
                categorie{categories.length > 1 ? 's' : ''}
                {inCrmCount > 0 && (
                  <span className="text-[var(--emerald-text)] ml-1.5">
                    · {inCrmCount} deja dans le CRM
                  </span>
                )}
                {selectedLeads.size > 0 && (
                  <span className="text-[var(--violet-text)] ml-1.5">
                    · {selectedLeads.size} selectionnee{selectedLeads.size > 1 ? 's' : ''}
                  </span>
                )}
              </p>
            </div>
            {selectedLeads.size > 0 && (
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
                  `Ajouter ${selectedLeads.size} au CRM`
                )}
              </button>
            )}
          </div>

          {/* Categories */}
          {categories.map((cat) => {
            const catKeys = cat.leads.map((l) => leadKey(l))
            const catAllSelected = catKeys.every((k) => selectedLeads.has(k))
            const catSomeSelected = catKeys.some((k) => selectedLeads.has(k))

            return (
              <div
                key={cat.name}
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] overflow-hidden backdrop-blur-sm animate-fade-in-up"
              >
                {/* Category header */}
                <div className="flex items-center gap-3 px-5 py-4 border-b border-[var(--border-color)]">
                  <input
                    type="checkbox"
                    checked={catAllSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = catSomeSelected && !catAllSelected
                    }}
                    onChange={() => selectCategory(cat)}
                    className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                  />
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)]">
                      {cat.name}
                    </h3>
                    <p className="text-xs text-[var(--text-tertiary)] mt-0.5">{cat.description}</p>
                  </div>
                  <span className="ml-auto text-xs text-[var(--text-tertiary)] font-medium">
                    {cat.leads.length}
                  </span>
                </div>

                {/* Leads */}
                <div className="divide-y divide-[var(--border-color)]/30">
                  {cat.leads.map((lead) => {
                    const key = leadKey(lead)
                    const isSelected = selectedLeads.has(key)
                    const inCrm = lead.alreadyInCrm

                    if (inCrm) {
                      return (
                        <Link
                          key={key}
                          href={`/crm/companies/${lead.crmLeadId}`}
                          className="flex items-start gap-4 px-5 py-4 transition-all duration-150 bg-[var(--emerald-bg)]/30 hover:bg-[var(--emerald-bg)]/50 group/crm"
                        >
                          <span className="h-4 w-4 rounded-[5px] border border-[var(--emerald-border)] bg-[var(--emerald-bg)] flex items-center justify-center mt-0.5 shrink-0">
                            <span className="text-[10px] text-[var(--emerald-text)]">✓</span>
                          </span>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="text-sm font-medium text-[var(--text-primary)] group-hover/crm:text-[var(--accent-text)] transition-colors">
                                {lead.company_name}
                              </p>
                              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--emerald-text)]">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                                Dans le CRM
                              </span>
                            </div>
                            <div className="flex items-center gap-3 mt-1 flex-wrap">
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
                            <p className="text-xs text-[var(--accent-text)] mt-2 opacity-0 group-hover/crm:opacity-100 transition-opacity">
                              Voir la fiche →
                            </p>
                          </div>
                        </Link>
                      )
                    }

                    return (
                      <div
                        key={key}
                        onClick={() => toggleSelect(lead)}
                        className={`flex items-start gap-4 px-5 py-4 cursor-pointer transition-all duration-150 ${isSelected ? 'bg-[var(--violet-bg)]' : 'hover:bg-[var(--bg-card-hover)]'}`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(lead)}
                          onClick={(e) => e.stopPropagation()}
                          className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer mt-0.5 shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-medium text-[var(--text-primary)]">
                              {lead.company_name}
                            </p>
                            {lead.domain && (
                              <span className="text-xs text-[var(--text-tertiary)]">
                                {lead.domain}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1 flex-wrap">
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
                          <p className="text-xs text-[var(--text-tertiary)] mt-2 leading-relaxed">
                            {lead.reason}
                          </p>
                          {lead.target_persona && (
                            <p className="text-xs text-[var(--accent-text)] mt-1.5 font-medium">
                              Cible : {lead.target_persona}
                            </p>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
