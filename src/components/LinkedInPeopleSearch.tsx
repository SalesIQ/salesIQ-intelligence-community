'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'

interface Person {
  id: string
  name: string
  headline: string | null
  location: string | null
  linkedinUrl: string | null
  publicIdentifier: string | null
  companyId: string | null
  companyLinkedinUrl: string | null
}

interface CrmEntry {
  contactId: string
  leadId: string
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

export default function LinkedInPeopleSearch() {
  const [jobTitle, setJobTitle] = useState('')
  const [locationText, setLocationText] = useState('')
  const [locationIds, setLocationIds] = useState<number[]>([])
  const [locationSuggestions, setLocationSuggestions] = useState<LocationSuggestion[]>([])
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [industryText, setIndustryText] = useState('')
  const [industryIds, setIndustryIds] = useState<string[]>([])
  const [industrySuggestions, setIndustrySuggestions] = useState<LocationSuggestion[]>([])
  const [showIndustrySuggestions, setShowIndustrySuggestions] = useState(false)

  const [results, setResults] = useState<Person[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [hasSearched, setHasSearched] = useState(false)
  const [total, setTotal] = useState(0)
  const [cursor, setCursor] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)

  const [savingIds, setSavingIds] = useState<Set<string>>(new Set())
  const [crmEntries, setCrmEntries] = useState<Record<string, CrmEntry>>({})
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkImporting, setBulkImporting] = useState(false)
  const [bulkProgress, setBulkProgress] = useState<{ processed: number; total: number } | null>(
    null,
  )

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
    if (!jobTitle && !locationIds.length && !industryIds.length) {
      setError('Entrez au moins un critere de recherche')
      return
    }
    setLoading(true)
    setError(null)
    setResults([])
    setCrmEntries({})
    setSelectedIds(new Set())
    setHasSearched(true)
    try {
      const res = await fetch('/api/linkedin/search-people', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobTitle: jobTitle || undefined,
          locationIds: locationIds.length > 0 ? locationIds : undefined,
          industryIds: industryIds.length > 0 ? industryIds : undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Erreur')
        return
      }
      setResults(data.people || [])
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
      const res = await fetch('/api/linkedin/search-people', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jobTitle: jobTitle || undefined,
          locationIds: locationIds.length > 0 ? locationIds : undefined,
          industryIds: industryIds.length > 0 ? industryIds : undefined,
          cursor,
        }),
      })
      const data = await res.json()
      if (res.ok) {
        setResults((prev) => [...prev, ...(data.people || [])])
        setTotal(data.total || total)
        setCursor(data.cursor || null)
      }
    } catch {
      /* ignore */
    } finally {
      setLoadingMore(false)
    }
  }

  async function handleSavePerson(person: Person) {
    setSavingIds((prev) => new Set([...prev, person.id]))
    try {
      const res = await fetch('/api/linkedin/import-person', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          linkedinIdentifier: person.publicIdentifier,
          name: person.name,
          headline: person.headline,
          location: person.location,
          companyId: person.companyId,
          companyLinkedinUrl: person.companyLinkedinUrl,
        }),
      })
      const data = await res.json()
      if (data.success) {
        setCrmEntries((prev) => ({
          ...prev,
          [person.id]: { contactId: data.contactId, leadId: data.leadId },
        }))
        if (data.duplicate) {
          toast('Deja dans le CRM', { icon: '○' })
        } else {
          toast.success(
            `${person.name} ajoute au CRM${data.companyName ? ` (${data.companyName})` : ''}`,
          )
        }
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setSavingIds((prev) => {
        const n = new Set(prev)
        n.delete(person.id)
        return n
      })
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

  async function handleBulkImport() {
    const toImport = results.filter((p) => selectedIds.has(p.id) && !crmEntries[p.id])
    if (toImport.length === 0) return

    setBulkImporting(true)
    setBulkProgress({ processed: 0, total: toImport.length })
    try {
      const res = await fetch('/api/linkedin/import-people-bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          people: toImport.map((p) => ({
            publicIdentifier: p.publicIdentifier,
            name: p.name,
            headline: p.headline,
            location: p.location,
            linkedinUrl: p.linkedinUrl,
          })),
        }),
      })
      const data = await res.json()
      if (!data.success) {
        toast.error(data.error || 'Erreur')
        setBulkImporting(false)
        setBulkProgress(null)
        return
      }

      // Poll job status
      const jobId = data.jobId
      const poll = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/linkedin/import-people-bulk?jobId=${jobId}`)
          const status = await statusRes.json()
          setBulkProgress({
            processed: status.processed || 0,
            total: status.total || toImport.length,
          })

          if (status.status === 'completed' || status.status === 'failed') {
            clearInterval(poll)
            setBulkImporting(false)
            setBulkProgress(null)
            setSelectedIds(new Set())
            // Mark all as in CRM (we don't have individual IDs from bulk, so mark generically)
            const newEntries: Record<string, CrmEntry> = {}
            toImport.forEach((p) => {
              newEntries[p.id] = { contactId: '', leadId: '' }
            })
            setCrmEntries((prev) => ({ ...prev, ...newEntries }))
            if (status.status === 'completed') {
              toast.success(
                `${status.succeeded} contact(s) importe(s)${status.failed > 0 ? ` · ${status.failed} echec(s)` : ''}`,
              )
            } else {
              toast.error(status.error_message || 'Import echoue')
            }
          }
        } catch {
          /* ignore poll error */
        }
      }, 3000)
    } catch {
      toast.error('Erreur reseau')
      setBulkImporting(false)
      setBulkProgress(null)
    }
  }

  const inputClass =
    'w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all duration-200'

  return (
    <div className="space-y-5">
      {/* Search form */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4 backdrop-blur-sm">
        <h2 className="text-base font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)] tracking-tight">
          Rechercher des contacts sur LinkedIn
        </h2>

        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1.5">
            <label className="text-xs font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
              Job title
            </label>
            <input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              placeholder="Ex: CEO, Directeur commercial, CTO, Head of Sales..."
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
                  const selectable = results.filter((p) => !crmEntries[p.id])
                  return selectable.length > 0 ? (
                    <input
                      type="checkbox"
                      checked={selectedIds.size === selectable.length && selectable.length > 0}
                      onChange={() =>
                        setSelectedIds(
                          selectedIds.size === selectable.length
                            ? new Set()
                            : new Set(selectable.map((p) => p.id)),
                        )
                      }
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                    />
                  ) : null
                })()}
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                {results.length === 0
                  ? 'Aucun resultat'
                  : `${results.length} contact${results.length > 1 ? 's' : ''}`}
                {total > results.length && ` — ${total.toLocaleString()} au total`}
                {selectedIds.size > 0 && (
                  <span className="text-[var(--violet-text)] ml-1.5">
                    · {selectedIds.size} selectionne{selectedIds.size > 1 ? 's' : ''}
                  </span>
                )}
              </p>
            </div>
            {selectedIds.size > 1 && (
              <button
                onClick={handleBulkImport}
                disabled={bulkImporting}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 transition-all flex items-center gap-2 shadow-[0_4px_12px_rgba(16,185,129,0.25)]"
              >
                {bulkImporting ? (
                  <>
                    <Spinner /> Import {bulkProgress?.processed}/{bulkProgress?.total}...
                  </>
                ) : (
                  `Importer ${selectedIds.size} contacts (max 20)`
                )}
              </button>
            )}
          </div>

          {/* Cards */}
          <div className="space-y-2.5">
            {results.map((person) => {
              const crmEntry = crmEntries[person.id]
              const isSaving = savingIds.has(person.id)

              // Person already in CRM → green card with link
              if (crmEntry) {
                return (
                  <Link
                    key={person.id}
                    href={`/crm/companies/${crmEntry.leadId}?tab=contacts`}
                    className="flex items-start gap-4 rounded-2xl border p-5 transition-all duration-200 bg-[var(--emerald-bg)]/30 hover:bg-[var(--emerald-bg)]/50 border-[var(--emerald-border)]/40 group/crm"
                  >
                    <span className="h-4 w-4 rounded-[5px] border border-[var(--emerald-border)] bg-[var(--emerald-bg)] flex items-center justify-center mt-0.5 shrink-0">
                      <span className="text-[10px] text-[var(--emerald-text)]">✓</span>
                    </span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-[var(--text-primary)] group-hover/crm:text-[var(--accent-text)] transition-colors">
                          {person.name}
                        </p>
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[var(--emerald-text)]">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                          Dans le CRM
                        </span>
                      </div>
                      {person.headline && (
                        <p className="text-xs text-[var(--text-secondary)] mt-1">
                          {person.headline}
                        </p>
                      )}
                      <p className="text-xs text-[var(--accent-text)] mt-2 opacity-0 group-hover/crm:opacity-100 transition-opacity">
                        Voir la fiche →
                      </p>
                    </div>
                  </Link>
                )
              }

              return (
                <div
                  key={person.id}
                  className={`group rounded-2xl border p-5 transition-all duration-200 ${selectedIds.has(person.id) ? 'border-[var(--violet-border)] bg-[var(--violet-bg)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-color-strong)]'}`}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(person.id)}
                      onChange={() => toggleSelect(person.id)}
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer mt-0.5 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {person.name}
                        </p>
                        {person.location && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {person.location}
                          </span>
                        )}
                      </div>
                      {person.headline && (
                        <p className="text-xs text-[var(--text-tertiary)] mt-1.5 line-clamp-2 leading-relaxed">
                          {person.headline}
                        </p>
                      )}
                      <div className="flex items-center gap-2 mt-2">
                        {person.linkedinUrl && (
                          <a
                            href={person.linkedinUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs text-[var(--accent-text)] hover:underline transition-colors"
                          >
                            Voir sur LinkedIn →
                          </a>
                        )}
                      </div>
                    </div>
                    <button
                      onClick={() => handleSavePerson(person)}
                      disabled={isSaving}
                      className="shrink-0 rounded-lg border border-[var(--emerald-border)]/60 bg-[var(--emerald-bg)] px-3 py-1.5 text-xs font-medium text-[var(--emerald-text)] hover:brightness-110 disabled:opacity-50 transition flex items-center gap-1.5"
                    >
                      {isSaving ? (
                        <>
                          <Spinner /> Enregistrement...
                        </>
                      ) : (
                        'Enregistrer dans le CRM'
                      )}
                    </button>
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
