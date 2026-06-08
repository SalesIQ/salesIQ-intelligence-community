'use client'

import { useState, useEffect, useRef } from 'react'
import toast from 'react-hot-toast'

interface JobResult {
  id: string
  title: string
  location: string
  posted_at: string | null
  url: string
  company_name: string
  company_url: string | null
  company_id: string | null
}

interface Suggestion {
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

export default function LinkedInJobsSearch() {
  const [keywords, setKeywords] = useState('')
  const [locationText, setLocationText] = useState('')
  const [locationIds, setLocationIds] = useState<string[]>([])
  const [locationSuggestions, setLocationSuggestions] = useState<Suggestion[]>([])
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false)
  const [industryText, setIndustryText] = useState('')
  const [industryIds, setIndustryIds] = useState<string[]>([])
  const [industrySuggestions, setIndustrySuggestions] = useState<Suggestion[]>([])
  const [showIndustrySuggestions, setShowIndustrySuggestions] = useState(false)

  const [results, setResults] = useState<JobResult[]>([])
  const [loading, setLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{ imported: number; duplicates: number } | null>(
    null,
  )

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const locationDebounce = useRef<any>(null)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const industryDebounce = useRef<any>(null)

  useEffect(() => {
    if (locationIds.length > 0 || locationText.length < 2) {
      setLocationSuggestions([])
      setShowLocationSuggestions(false)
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
        setShowLocationSuggestions(true)
      } catch {
        /* ignore */
      }
    }, 400)
  }, [locationText, locationIds.length])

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

  async function handleSearch() {
    if (!keywords.trim()) return
    setLoading(true)
    setResults([])
    setSelectedIds(new Set())
    setImportResult(null)
    setHasSearched(true)
    try {
      const res = await fetch('/api/linkedin/search-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          keywords: keywords.trim(),
          locationIds: locationIds.length > 0 ? locationIds : undefined,
          industryIds: industryIds.length > 0 ? industryIds : undefined,
        }),
      })
      const data = await res.json()
      if (data.success) setResults(data.jobs || [])
      else toast.error(data.error || 'Erreur')
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setLoading(false)
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const n = new Set(prev)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  }

  async function handleImport() {
    if (selectedIds.size === 0) return
    setImporting(true)
    try {
      const toImport = results
        .filter((j) => selectedIds.has(j.id))
        .map((j) => ({
          title: j.title,
          location: j.location,
          company_name: j.company_name,
          company_url: j.company_url,
          company_id: j.company_id,
          url: j.url,
        }))
      const res = await fetch('/api/linkedin/search-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'import', jobs: toImport }),
      })
      const data = await res.json()
      if (data.success) {
        setImportResult(data)
        setSelectedIds(new Set())
        toast.success(
          `${data.imported} entreprise${data.imported > 1 ? 's' : ''} ajoutee${data.imported > 1 ? 's' : ''} au CRM`,
        )
      } else toast.error(data.error || 'Erreur')
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setImporting(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all duration-200'

  return (
    <div className="space-y-5">
      {/* Search */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4 backdrop-blur-sm">
        <h2 className="text-base font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)] tracking-tight">
          Rechercher des offres d&apos;emploi sur LinkedIn
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
              Titre du poste
            </label>
            <input
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Ex: VP Sales, Directeur Commercial, CTO..."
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
            {showLocationSuggestions && locationSuggestions.length > 0 && (
              <div className="absolute z-10 w-full mt-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card-solid)] shadow-xl max-h-48 overflow-y-auto animate-fade-in-down">
                {locationSuggestions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setLocationText(s.title)
                      setLocationIds([s.id])
                      setShowLocationSuggestions(false)
                    }}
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
              placeholder="Ex: Software, Finance..."
              className={inputClass}
            />
            {showIndustrySuggestions && industrySuggestions.length > 0 && (
              <div className="absolute z-10 w-full mt-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card-solid)] shadow-xl max-h-48 overflow-y-auto animate-fade-in-down">
                {industrySuggestions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => {
                      setIndustryText(s.title)
                      setIndustryIds([s.id])
                      setShowIndustrySuggestions(false)
                    }}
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
        </div>

        <button
          onClick={handleSearch}
          disabled={loading || !keywords.trim()}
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
      </div>

      {/* Results */}
      {hasSearched && !loading && (
        <div className="space-y-3">
          {/* Toolbar */}
          <div className="flex items-center justify-between px-1">
            <div className="flex items-center gap-3">
              {results.length > 0 && (
                <input
                  type="checkbox"
                  checked={selectedIds.size === results.length && results.length > 0}
                  onChange={() =>
                    setSelectedIds(
                      selectedIds.size === results.length
                        ? new Set()
                        : new Set(results.map((j) => j.id)),
                    )
                  }
                  className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                />
              )}
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                {results.length === 0
                  ? 'Aucune offre trouvee'
                  : `${results.length} offre${results.length > 1 ? 's' : ''}`}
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
            {results.map((job) => {
              const isSelected = selectedIds.has(job.id)
              return (
                <div
                  key={job.id}
                  onClick={() => toggleSelect(job.id)}
                  className={`group rounded-2xl border p-5 cursor-pointer transition-all duration-200 hover:shadow-lg ${isSelected ? 'border-[var(--violet-border)] bg-[var(--violet-bg)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-color-strong)]'}`}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(job.id)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer mt-0.5 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)]">{job.title}</p>
                      <div className="flex flex-wrap gap-3 mt-2">
                        <span className="text-xs text-[var(--text-secondary)]">
                          {job.company_name}
                        </span>
                        {job.location && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {job.location}
                          </span>
                        )}
                        {job.posted_at && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {job.posted_at}
                          </span>
                        )}
                      </div>
                      <div className="flex gap-4 mt-3">
                        {job.url && (
                          <a
                            href={job.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-[var(--accent-text)] hover:underline transition-colors"
                          >
                            Voir l&apos;offre →
                          </a>
                        )}
                        {job.company_url && (
                          <a
                            href={job.company_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-[var(--accent-text)] hover:underline transition-colors"
                          >
                            Page entreprise →
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
