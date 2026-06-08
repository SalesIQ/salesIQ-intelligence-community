'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import type { PublicTenderItem, PaginationInfo } from './types'

export default function TendersTab() {
  const [tenders, setTenders] = useState<PublicTenderItem[]>([])
  const [loading, setLoading] = useState(true)
  const [pagination, setPagination] = useState<PaginationInfo | null>(null)

  // Filters
  const [q, setQ] = useState('')
  const [country, setCountry] = useState<string[]>(['CH', 'FR'])
  const [cpv, setCpv] = useState('')
  const [budgetMin, setBudgetMin] = useState('')

  useEffect(() => {
    refetch(1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function refetch(page = 1) {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (q) params.set('q', q)
      if (country.length > 0) params.set('country', country.join(','))
      if (cpv) params.set('cpv', cpv)
      if (budgetMin) params.set('budgetMin', budgetMin)
      params.set('status', 'OPEN')
      params.set('page', page.toString())
      params.set('pageSize', '20')

      const res = await fetch(`/api/tenders?${params.toString()}`)
      const data = await res.json()
      if (data.success) {
        setTenders(data.tenders)
        setPagination(data.pagination)
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setLoading(false)
    }
  }

  function toggleCountry(code: string) {
    setCountry((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 space-y-3">
        {/* Search + button */}
        <div className="flex gap-2">
          <input
            type="text"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && refetch(1)}
            placeholder="Rechercher par mot-clé (titre, description, acheteur)"
            className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
          />
          <Button variant="primary" onClick={() => refetch(1)}>
            {loading ? 'Recherche...' : 'Rechercher'}
          </Button>
        </div>

        {/* Filters row */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-tertiary)]">Pays:</span>
            {[
              { code: 'CH', label: 'Suisse' },
              { code: 'FR', label: 'France' },
            ].map((c) => {
              const selected = country.includes(c.code)
              return (
                <button
                  key={c.code}
                  onClick={() => toggleCountry(c.code)}
                  className={`inline-flex items-center rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                    selected
                      ? 'border-orange-600 bg-[var(--orange-bg)] text-[var(--orange-text)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-secondary)]'
                  }`}
                >
                  {c.label}
                </button>
              )
            })}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-tertiary)]">CPV:</span>
            <input
              type="text"
              value={cpv}
              onChange={(e) => setCpv(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && refetch(1)}
              placeholder="72,73"
              className="w-24 rounded-md border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-[var(--text-tertiary)]">Budget min:</span>
            <input
              type="number"
              value={budgetMin}
              onChange={(e) => setBudgetMin(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && refetch(1)}
              placeholder="50000"
              className="w-28 rounded-md border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
            />
          </div>

          {pagination && (
            <span className="ml-auto text-xs text-[var(--text-tertiary)]">
              {pagination.total} marché{pagination.total > 1 ? 's' : ''} ouvert
              {pagination.total > 1 ? 's' : ''}
            </span>
          )}
        </div>
      </div>

      {/* Results */}
      {loading && tenders.length === 0 ? (
        <div className="text-center py-16 text-xs text-[var(--text-tertiary)]">Chargement...</div>
      ) : tenders.length === 0 ? (
        <EmptyState
          icon="signals"
          title="Aucun marché public trouvé"
          description="Essayez d'élargir vos filtres ou patientez que le cron quotidien collecte les derniers marchés."
        />
      ) : (
        <div className="space-y-2">
          {tenders.map((tender) => (
            <TenderCard key={tender.id} tender={tender} />
          ))}
        </div>
      )}

      {/* Pagination */}
      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-4">
          <Button
            variant="ghost"
            disabled={pagination.page === 1}
            onClick={() => refetch(pagination.page - 1)}
          >
            ← Précédent
          </Button>
          <span className="text-xs text-[var(--text-tertiary)]">
            Page {pagination.page} / {pagination.totalPages}
          </span>
          <Button
            variant="ghost"
            disabled={pagination.page >= pagination.totalPages}
            onClick={() => refetch(pagination.page + 1)}
          >
            Suivant →
          </Button>
        </div>
      )}
    </div>
  )
}

// ── TenderCard ───────────────────────────────────────────────────────────────

function TenderCard({ tender }: { tender: PublicTenderItem }) {
  const sourceBadge: Record<string, { label: string; color: string }> = {
    BOAMP: {
      label: '🇫🇷 BOAMP',
      color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
    },
    SIMAP: {
      label: '🇨🇭 simap',
      color: 'border-[var(--red-border)] bg-[var(--red-bg)] text-[var(--red-text)]',
    },
    TED: {
      label: '🇪🇺 TED',
      color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
    },
  }
  const source = sourceBadge[tender.source] || { label: tender.source, color: '' }

  const deadlineInfo = tender.deadline ? formatDeadline(tender.deadline) : null
  const isExpiring = deadlineInfo?.daysLeft !== undefined && deadlineInfo.daysLeft <= 7

  return (
    <Link
      href={`/signals/tenders/${tender.id}`}
      className="block rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 hover:border-[var(--indigo-border)] transition"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium ${source.color}`}
            >
              {source.label}
            </span>
            {tender.buyerRegion && (
              <span className="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-card-header)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                {tender.buyerRegion}
              </span>
            )}
            {tender.cpvCodes.length > 0 && (
              <span className="text-[10px] text-[var(--text-tertiary)]">
                CPV: {tender.cpvCodes.slice(0, 3).join(', ')}
                {tender.cpvCodes.length > 3 ? '...' : ''}
              </span>
            )}
            <span className="text-[10px] text-[var(--text-tertiary)]">
              publié {formatRelativeDate(tender.publishedAt)}
            </span>
          </div>

          <h3 className="text-sm font-medium text-[var(--text-primary)] line-clamp-2">
            {tender.title}
          </h3>

          <div className="mt-1.5 text-xs text-[var(--text-secondary)] font-medium">
            {tender.buyerName}
          </div>

          {tender.description && (
            <p className="mt-2 text-xs text-[var(--text-tertiary)] line-clamp-2">
              {tender.description}
            </p>
          )}
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0 text-right">
          {tender.budgetMin && (
            <div className="text-xs font-medium text-[var(--text-primary)]">
              {formatBudget(tender.budgetMin, tender.currency)}
            </div>
          )}
          {deadlineInfo && (
            <div
              className={`text-[11px] ${
                isExpiring ? 'text-[var(--red-text)] font-medium' : 'text-[var(--text-tertiary)]'
              }`}
            >
              {deadlineInfo.label}
            </div>
          )}
        </div>
      </div>
    </Link>
  )
}

function formatBudget(amount: number, currency: string): string {
  const formatter = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: currency || 'EUR',
    maximumFractionDigits: 0,
  })
  return formatter.format(amount)
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso)
  const now = new Date()
  const diffD = Math.floor((now.getTime() - date.getTime()) / (1000 * 60 * 60 * 24))
  if (diffD === 0) return "aujourd'hui"
  if (diffD === 1) return 'hier'
  if (diffD < 7) return `il y a ${diffD}j`
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}

function formatDeadline(iso: string): { label: string; daysLeft: number } {
  const date = new Date(iso)
  const now = new Date()
  const daysLeft = Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  if (daysLeft < 0) return { label: 'Deadline passée', daysLeft }
  if (daysLeft === 0) return { label: "Clôture aujourd'hui", daysLeft }
  if (daysLeft === 1) return { label: 'Clôture demain', daysLeft }
  if (daysLeft < 30) return { label: `Clôture dans ${daysLeft}j`, daysLeft }
  return {
    label: `Clôture ${date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })}`,
    daysLeft,
  }
}
