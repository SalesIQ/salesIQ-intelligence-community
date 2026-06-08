'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface PlaceResult {
  title: string
  address: string
  phone: string
  website: string
  rating: number | null
  cid: string
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

export default function GoogleMapsSearch() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceResult[]>([])
  const [loading, setLoading] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)
  const [parsedQuery, setParsedQuery] = useState<{ q: string; location: string } | null>(null)

  const [page, setPage] = useState(1)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{ imported: number; duplicates: number } | null>(
    null,
  )

  async function handleSearch() {
    if (!query.trim()) return
    setLoading(true)
    setResults([])
    setSelectedIds(new Set())
    setImportResult(null)
    setHasSearched(true)
    setPage(1)
    setHasMore(false)
    try {
      const res = await fetch('/api/search-places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: query.trim() }),
      })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        const places = data.places || []
        setResults(places)
        setParsedQuery(data.parsedQuery || null)
        setHasMore(places.length >= 10)
      } else toast.error(data.error || 'Erreur')
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setLoading(false)
    }
  }

  async function handleLoadMore() {
    if (!parsedQuery || loadingMore) return
    const nextPage = page + 1
    setLoadingMore(true)
    try {
      const res = await fetch('/api/search-places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          parsedQ: parsedQuery.q,
          parsedLocation: parsedQuery.location,
          page: nextPage,
        }),
      })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        const newPlaces = (data.places || []).filter(
          (p: PlaceResult) => !results.some((r) => r.cid === p.cid),
        )
        setResults((prev) => [...prev, ...newPlaces])
        setPage(nextPage)
        setHasMore(newPlaces.length >= 5)
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setLoadingMore(false)
    }
  }

  function toggleSelect(cid: string) {
    setSelectedIds((prev) => {
      const n = new Set(prev)
      if (n.has(cid)) n.delete(cid)
      else n.add(cid)
      return n
    })
  }

  async function handleImport() {
    if (selectedIds.size === 0) return
    setImporting(true)
    try {
      const toImport = results.filter((r) => selectedIds.has(r.cid))
      const res = await fetch('/api/search-places', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'import', places: toImport }),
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

  return (
    <div className="space-y-5">
      {/* Search */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4 backdrop-blur-sm">
        <h2 className="text-base font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)] tracking-tight">
          Rechercher des entreprises sur Google Maps
        </h2>
        <div className="flex gap-3">
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            placeholder="Ex: plombier a Paris, menuiserie Lyon, cabinet comptable Geneve..."
            className="flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all duration-200"
          />
          <button
            onClick={handleSearch}
            disabled={loading || !query.trim()}
            className="flex items-center gap-2 rounded-xl bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-40 transition-all whitespace-nowrap shadow-[0_4px_12px_rgba(139,92,246,0.25)]"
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
        {parsedQuery && (
          <p className="text-xs text-[var(--text-tertiary)]">
            Recherche : &quot;{parsedQuery.q}&quot;
            {parsedQuery.location ? ` a ${parsedQuery.location}` : ''}
          </p>
        )}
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
                        : new Set(results.map((r) => r.cid)),
                    )
                  }
                  className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                />
              )}
              <p className="text-xs text-[var(--text-secondary)] font-medium">
                {results.length === 0
                  ? 'Aucun resultat'
                  : `${results.length} entreprise${results.length > 1 ? 's' : ''}`}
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
            {results.map((place) => {
              const isSelected = selectedIds.has(place.cid)
              return (
                <div
                  key={place.cid}
                  onClick={() => toggleSelect(place.cid)}
                  className={`group rounded-2xl border p-5 cursor-pointer transition-all duration-200 hover:shadow-lg ${isSelected ? 'border-[var(--violet-border)] bg-[var(--violet-bg)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] hover:border-[var(--border-color-strong)]'}`}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelect(place.cid)}
                      onClick={(e) => e.stopPropagation()}
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer mt-0.5 shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-[var(--text-primary)]">
                          {place.title}
                        </p>
                        {place.rating && (
                          <span className="inline-flex items-center gap-1 text-xs text-[var(--amber-text)] font-medium">
                            <span className="text-amber-400">★</span> {place.rating}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-4 mt-2">
                        {place.address && (
                          <span className="text-xs text-[var(--text-tertiary)]">
                            {place.address}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-4 mt-2">
                        {place.phone && (
                          <a
                            href={`tel:${place.phone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-[var(--accent-text)] hover:underline transition-colors"
                          >
                            {place.phone}
                          </a>
                        )}
                        {place.website && (
                          <a
                            href={
                              place.website.startsWith('http')
                                ? place.website
                                : `https://${place.website}`
                            }
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-[var(--accent-text)] hover:underline transition-colors truncate max-w-[250px]"
                          >
                            {
                              place.website
                                .replace(/^https?:\/\//, '')
                                .replace(/^www\./, '')
                                .split('/')[0]
                            }
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Load more */}
          {hasMore && (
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
                  `Charger plus (${results.length} affiches)`
                )}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
