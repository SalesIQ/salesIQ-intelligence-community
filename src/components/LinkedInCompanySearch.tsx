'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'

const COMPANY_SIZES = [
  { value: '', label: 'Toutes tailles' },
  { value: 'B', label: '1–10 employes' },
  { value: 'C', label: '11–50 employes' },
  { value: 'D', label: '51–200 employes' },
  { value: 'E', label: '201–500 employes' },
  { value: 'F', label: '501–1000 employes' },
  { value: 'G', label: '1001–5000 employes' },
]

interface Company {
  id: string
  name: string
  description: string | null
  industry: string | null
  location: string | null
  linkedinUrl: string | null
  followersCount: number | null
  jobOffersCount: number
  hasJobOffers: boolean
}

interface LocationSuggestion {
  id: string
  title: string
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

export default function LinkedInCompanySearch() {
  const [keywords, setKeywords] = useState('')
  const [locationText, setLocationText] = useState('')
  const [locationIds, setLocationIds] = useState<number[]>([])
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSuggestion[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [industryText, setIndustryText] = useState('')
  const [industryIds, setIndustryIds] = useState<string[]>([])
  const [industrySuggestions, setIndustrySuggestions] = useState<LocationSuggestion[]>([])
  const [showIndustrySuggestions, setShowIndustrySuggestions] = useState(false)
  const [companySize, setCompanySize] = useState('')
  const [hasJobOffers, setHasJobOffers] = useState(false)

  const [results, setResults] = useState<Company[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [total, setTotal] = useState(0)
  const [cursor, setCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{ imported: number; duplicates: number } | null>(
    null,
  )
  const [crmLeadIds, setCrmLeadIds] = useState<Record<string, string>>({})

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const locationDebounce = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const industryDebounce = useRef<any>(null)

  useEffect(() => {
    if (locationIds.length > 0 || locationText.length < 2) {
      setLocationSuggestions([])
      setShowSuggestions(false)
      return
    }
    clearTimeout(locationDebounce.current)
    locationDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/linkedin/search-location?keywords=${encodeURIComponent(locationText)}`,
        )
        const data = await res.json()
        setLocationSuggestions(data.items || [])
        setShowSuggestions(true)
      } catch {
        /* ignore */
      }
    }, 400)
  }, [locationText, locationIds.length])

  function selectLocation(s: LocationSuggestion) {
    setLocationText(s.title)
    setLocationIds([parseInt(s.id)])
    setShowSuggestions(false)
  }

  useEffect(() => {
    if (industryIds.length > 0 || industryText.length < 2) {
      setIndustrySuggestions([])
      setShowIndustrySuggestions(false)
      return
    }
    clearTimeout(industryDebounce.current)
    industryDebounce.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/linkedin/search-industry?keywords=${encodeURIComponent(industryText)}`,
        )
        const data = await res.json()
        setIndustrySuggestions(data.items || [])
        setShowIndustrySuggestions(true)
      } catch {
        /* ignore */
      }
    }, 400)
  }, [industryText, industryIds.length])

  function selectIndustry(s: LocationSuggestion) {
    setIndustryText(s.title)
    setIndustryIds([s.id])
    setShowIndustrySuggestions(false)
  }

  async function handleSearch() {
    if (!keywords && !locationIds.length && !industryIds.length) {
      setError('Entrez au moins un critere de recherche')
      return
    }
    setLoading(true)
    setError(null)
    setResults([])
    setSelectedIds(new Set())
    setImportResult(null)
    setCrmLeadIds({})
    setHasSearched(true)
    try {
      const res = await fetch('/api/linkedin/search-companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: keywords || undefined,
          locationIds: locationIds.length > 0 ? locationIds : undefined,
          industryIds: industryIds.length > 0 ? industryIds : undefined,
          companySize: companySize || undefined,
          hasJobOffers,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Erreur')
        return
      }
      setResults(data.companies || [])
      setTotal(data.total || 0)
      setCursor(data.cursor || null)
    } catch {
      setError('Erreur reseau')
    } finally {
      setLoading(false)
    }
  }

  async function handleLoadMore() {
    if (!cursor || loadingMore) return
    setLoadingMore(true)
    try {
      const res = await fetch('/api/linkedin/search-companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: keywords || undefined,
          locationIds: locationIds.length > 0 ? locationIds : undefined,
          industryIds: industryIds.length > 0 ? industryIds : undefined,
          companySize: companySize || undefined,
          hasJobOffers,
          cursor,
        }),
      })
      const data = await res.json()
      if (res.ok) {
        setResults((prev) => [...prev, ...(data.companies || [])])
        setTotal(data.total || total)
        setCursor(data.cursor || null)
      }
    } catch {
      /* ignore */
    } finally {
      setLoadingMore(false)
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleImport() {
    if (selectedIds.size === 0) return
    setImporting(true)
    try {
      const toImport = results.filter((c) => selectedIds.has(c.id))
      const res = await fetch('/api/linkedin/import-companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companies: toImport }),
      })
      const data = await res.json()
      setImportResult(data)
      if (data.importedLeads) setCrmLeadIds((prev) => ({ ...prev, ...data.importedLeads }))
      setSelectedIds(new Set())
      toast.success(`${data.imported} entreprise(s) ajoutee(s) au CRM`)
    } catch {
      toast.error('Erreur import')
    } finally {
      setImporting(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all duration-200'

  return (
    <div className="space-y-5">
      {/* Search form */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4 backdrop-blur-sm">
        <h2 className="text-base font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)] tracking-tight">
          Rechercher des entreprises sur LinkedIn
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
              Mots-cles
            </label>
            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Ex: SaaS, intelligence artificielle, ERP..."
              className={inputClass}
            />
          </div>

          <div className="relative space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
              Localisation
            </label>
            <input
              value={locationText}
              onChange={(e) => {
                setLocationText(e.target.value)
                setLocationIds([])
              }}
              placeholder="Ex: Switzerland, Paris..."
              className={inputClass}
            />
            {showSuggestions && locationSuggestions.length > 0 && (
              <div className="absolute z-10 w-full mt-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card-solid)] shadow-xl max-h-48 overflow-y-auto animate-fade-in-down">
                {locationSuggestions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => selectLocation(s)}
                    className="w-full text-left px-4 py-2.5 text-xs text-[var(--text-content)] hover:bg-[var(--bg-card-hover)] transition-colors"
                  >
                    {s.title}
                  </button>
                ))}
              </div>
            )}
            {locationIds.length > 0 && (
              <p className="text-[10px] text-[var(--emerald-text)] mt-1 flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Localisation reconnue
              </p>
            )}
          </div>

          <div className="relative space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
              Secteur
            </label>
            <input
              value={industryText}
              onChange={(e) => {
                setIndustryText(e.target.value)
                setIndustryIds([])
              }}
              placeholder="Ex: Software, Architecture, Finance..."
              className={inputClass}
            />
            {showIndustrySuggestions && industrySuggestions.length > 0 && (
              <div className="absolute z-10 w-full mt-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card-solid)] shadow-xl max-h-48 overflow-y-auto animate-fade-in-down">
                {industrySuggestions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => selectIndustry(s)}
                    className="w-full text-left px-4 py-2.5 text-xs text-[var(--text-content)] hover:bg-[var(--bg-card-hover)] transition-colors"
                  >
                    {s.title}
                  </button>
                ))}
              </div>
            )}
            {industryIds.length > 0 && (
              <p className="text-[10px] text-[var(--emerald-text)] mt-1 flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Secteur reconnu
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
              Taille
            </label>
            <select
              value={companySize}
              onChange={(e) => setCompanySize(e.target.value)}
              className={inputClass}
            >
              {COMPANY_SIZES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end pb-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={hasJobOffers}
                onChange={(e) => setHasJobOffers(e.target.checked)}
                className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500"
              />
              <span className="text-xs text-[var(--text-secondary)]">
                Uniquement celles qui recrutent
              </span>
            </label>
          </div>
        </div>

        <button
          onClick={handleSearch}
          disabled={loading}
          className="rounded-xl bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-40 transition-all flex items-center gap-2 shadow-[0_4px_12px_rgba(139,92,246,0.25)]"
        >
          {loading ? (
            <>
              <Spinner /> Recherche...
            </>
          ) : (
            'Rechercher'
          )}
        </button>

        {error && <p className="text-xs text-[var(--red-text)]">{error}</p>}
      </div>

      {/* Results */}
      {hasSearched && !loading && (
        <div className="space-y-3">
          {/* Toolbar */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-3">
              {results.length > 0 &&
                (() => {
                  const selectable = results.filter((c) => !crmLeadIds[c.id])
                  return selectable.length > 0 ? (
                    <input
                      type="checkbox"
                      checked={selectedIds.size === selectable.length && selectable.length > 0}
                      onChange={() =>
                        setSelectedIds(
                          selectedIds.size === selectable.length
                            ? new Set()
                            : new Set(selectable.map((c) => c.id)),
                        )
                      }
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                    />
                  ) : null
                })()}
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                {results.length === 0
                  ? 'Aucun resultat'
                  : `${results.length} entreprise${results.length > 1 ? 's' : ''}`}
                {total > results.length && ` — ${total.toLocaleString()} au total`}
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
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-all flex items-center gap-2 shadow-[0_4px_12px_rgba(16,185,129,0.25)]"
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

          {importResult && (
            <div className="rounded-xl border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-5 py-3 animate-fade-in-up">
              <p className="text-xs font-medium text-[var(--emerald-text)]">
                {importResult.imported} ajoutee{importResult.imported > 1 ? 's' : ''} au CRM
                {importResult.duplicates > 0 &&
                  ` · ${importResult.duplicates} doublon${importResult.duplicates > 1 ? 's' : ''}`}
              </p>
            </div>
          )}

          {/* Cards */}
          <div className="space-y-2.5">
            {results.map((company) => {
              const crmLeadId = crmLeadIds[company.id]
              const isSelected = selectedIds.has(company.id)

              // Company already in CRM → green card with link
              if (crmLeadId) {
                return (
                  <Link
                    key={company.id}
                    href={`/crm/companies/${crmLeadId}`}
                    className="flex items-start gap-4 rounded-2xl border p-5 transition-all duration-200 bg-[var(--emerald-bg)]/30 hover:bg-[var(--emerald-bg)]/50 border-[var(--emerald-border)]/40 group/crm"
                  >
                    <span className="h-4 w-4 rounded-[5px] border border-[var(--emerald-border)] bg-[var(--emerald-bg)] flex items-center justify-center mt-0.5 shrink-0">
                      <span className="text-[10px] text-[var(--emerald-text)]">✓</span>
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-[var(--text-primary)] group-hover/crm:text-[var(--accent-text)] transition-colors">
                          {company.name}
                        </p>
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--emerald-text)]">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          Dans le CRM
                        </span>
                      </div>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        {company.industry && (
                          <span className="text-xs text-[var(--text-secondary)]">
                            {company.industry}
                          </span>
                        )}
                        {company.location && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {company.location}
                          </span>
                        )}
                        {company.followersCount && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {company.followersCount.toLocaleString()} abonnes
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
                  key={company.id}
                  onClick={() => toggleSelect(company.id)}
                  className={`group rounded-2xl border p-5 cursor-pointer transition-all duration-200 hover:shadow-lg ${isSelected ? 'border-[var(--violet-border)] bg-[var(--violet-bg)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-color-strong)]'}`}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(company.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer mt-0.5 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {company.name}
                        </p>
                        {company.hasJobOffers && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--emerald-text)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                            Recrute ({company.jobOffersCount})
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 mt-1 flex-wrap">
                        {company.industry && (
                          <span className="text-xs text-[var(--text-secondary)]">
                            {company.industry}
                          </span>
                        )}
                        {company.location && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {company.location}
                          </span>
                        )}
                        {company.followersCount && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {company.followersCount.toLocaleString()} abonnes
                          </span>
                        )}
                      </div>
                      {company.description && (
                        <p className="text-xs text-[var(--text-tertiary)] mt-2 line-clamp-2 leading-relaxed">
                          {company.description}
                        </p>
                      )}
                      {company.linkedinUrl && (
                        <a
                          href={company.linkedinUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs text-[var(--accent-text)] hover:underline mt-2 inline-block transition-colors"
                        >
                          Voir sur LinkedIn →
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Load more */}
          {cursor && (
            <div className="text-center pt-2">
              <button
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="rounded-xl border border-[var(--border-color)] px-6 py-2.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-40 transition-all flex items-center gap-2 mx-auto"
              >
                {loadingMore ? (
                  <>
                    <Spinner /> Chargement...
                  </>
                ) : (
                  `Charger plus (${results.length} / ${total})`
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
