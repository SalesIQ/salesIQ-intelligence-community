'use client'

import { useState } from 'react'
import Link from 'next/link'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import type { DetectedSignalItem, PaginationInfo } from './types'
import { SIGNAL_TYPE_CONFIG, STATUS_LABELS, getSignalTypeConfig } from './types'

interface Props {
  initialSignals: DetectedSignalItem[]
  /** Signal type to exclude from the feed (e.g. 'PUBLIC_TENDER' for the news tab). */
  excludeType?: string
  /** Show only this signal type (e.g. 'PUBLIC_TENDER' for the tenders feed tab). */
  onlyType?: string
}

const SIGNAL_TYPES = Object.keys(SIGNAL_TYPE_CONFIG)
const STATUS_OPTIONS = ['NEW', 'RESOLVED', 'ACTED_ON', 'DISMISSED']

export default function FeedTab({ initialSignals, excludeType, onlyType }: Props) {
  const [signals, setSignals] = useState<DetectedSignalItem[]>(initialSignals)
  const [loading, setLoading] = useState(false)
  const [pagination, setPagination] = useState<PaginationInfo | null>(null)
  const [typeFilter, setTypeFilter] = useState<string>('')
  const [statusFilter, setStatusFilter] = useState<string>('NEW,RESOLVED')

  async function refetch(page = 1) {
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (onlyType) params.set('signalType', onlyType)
      else if (typeFilter) params.set('signalType', typeFilter)
      if (statusFilter) params.set('status', statusFilter)
      if (excludeType && !onlyType) params.set('excludeType', excludeType)
      params.set('page', page.toString())
      params.set('pageSize', '20')

      const res = await fetch(`/api/signals/feed?${params.toString()}`)
      const data = await res.json()
      if (data.success) {
        setSignals(data.signals)
        setPagination(data.pagination)
      } else {
        toast.error(data.error || 'Erreur lors du chargement')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setLoading(false)
    }
  }

  async function updateStatus(signalId: string, newStatus: 'ACTED_ON' | 'DISMISSED') {
    // Optimistic update
    setSignals((prev) => prev.map((s) => (s.id === signalId ? { ...s, status: newStatus } : s)))

    try {
      const res = await fetch(`/api/signals/${signalId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      })
      const data = await res.json()
      if (!data.success) {
        toast.error(data.error || 'Erreur')
        // Revert on failure
        await refetch()
      } else {
        toast.success(newStatus === 'ACTED_ON' ? 'Marqué comme traité' : 'Ignoré')
      }
    } catch {
      toast.error('Erreur réseau')
      await refetch()
    }
  }

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        {!onlyType && (
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-content)] focus:outline-none focus:ring-1 focus:ring-orange-600"
          >
            <option value="">Tous les types</option>
            {SIGNAL_TYPES.filter((t) => t !== excludeType).map((t) => (
              <option key={t} value={t}>
                {getSignalTypeConfig(t).label}
              </option>
            ))}
          </select>
        )}

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-content)] focus:outline-none focus:ring-1 focus:ring-orange-600"
        >
          <option value="NEW,RESOLVED">Non traités</option>
          <option value="NEW">Nouveaux uniquement</option>
          <option value="RESOLVED">Identifiés</option>
          <option value="ACTED_ON">Traités</option>
          <option value="DISMISSED">Ignorés</option>
          <option value={STATUS_OPTIONS.join(',')}>Tous</option>
        </select>

        <Button variant="secondary" onClick={() => refetch(1)}>
          {loading ? 'Chargement...' : 'Appliquer'}
        </Button>

        {pagination && (
          <span className="ml-auto text-xs text-[var(--text-tertiary)]">
            {pagination.total} résultat{pagination.total > 1 ? 's' : ''}
          </span>
        )}
      </div>

      {/* Signals list */}
      {signals.length === 0 ? (
        <EmptyState
          icon="signals"
          title="Aucun signal détecté"
          description="Activez des règles dans l'onglet Règles pour commencer à détecter des signaux sur vos prospects."
        />
      ) : (
        <div className="space-y-2">
          {signals.map((signal) => (
            <SignalCard key={signal.id} signal={signal} onUpdateStatus={updateStatus} />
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

// ── SignalCard inline component ──────────────────────────────────────────────

function SignalCard({
  signal,
  onUpdateStatus,
}: {
  signal: DetectedSignalItem
  onUpdateStatus: (id: string, status: 'ACTED_ON' | 'DISMISSED') => void
}) {
  const typeConfig = getSignalTypeConfig(signal.signalType)
  const statusConfig = STATUS_LABELS[signal.status] || STATUS_LABELS.NEW
  const isDone = signal.status === 'ACTED_ON' || signal.status === 'DISMISSED'

  return (
    <div
      className={`rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 transition-all ${
        isDone ? 'opacity-60' : 'hover:border-[var(--indigo-border)]'
      }`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          {/* Badges */}
          <div className="flex items-center gap-2 mb-2 flex-wrap">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium ${typeConfig.color}`}
            >
              {typeConfig.label}
            </span>
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium ${statusConfig.color}`}
            >
              {statusConfig.label}
            </span>
            <span className="text-[10px] text-[var(--text-tertiary)]">
              +{signal.scoreWeight} pts
            </span>
            <span className="text-[10px] text-[var(--text-tertiary)]">
              {formatDate(signal.detectedAt)}
            </span>
          </div>

          {/* Title */}
          <h3 className="text-sm font-medium text-[var(--text-primary)] line-clamp-2">
            {signal.title}
          </h3>

          {/* Company info — the name is a link to the shared company profile page,
              which auto-enriches on open and offers "Add to pipeline" as a CTA. */}
          {signal.globalCompany && (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <Link
                href={`/companies/${signal.globalCompany.id}`}
                className="font-medium text-[var(--text-primary)] hover:underline"
              >
                {signal.globalCompany.name}
              </Link>
              {signal.globalCompany.country && (
                <span className="text-[var(--text-tertiary)]">
                  · {signal.globalCompany.country}
                </span>
              )}
              {signal.globalCompany.industry && (
                <span className="text-[var(--text-tertiary)]">
                  · {signal.globalCompany.industry}
                </span>
              )}
            </div>
          )}

          {!signal.globalCompany && signal.detectedCompanyName && (
            <div className="mt-1.5 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>{signal.detectedCompanyName}</span>
              <span className="text-[var(--text-tertiary)] italic">· entreprise inconnue</span>
            </div>
          )}

          {/* Summary */}
          {signal.summary && (
            <p className="mt-2 text-xs text-[var(--text-tertiary)] line-clamp-2">
              {signal.summary}
            </p>
          )}
        </div>

        {/* Actions */}
        {!isDone && (
          <div className="flex flex-col gap-1.5 shrink-0">
            <Button variant="secondary" onClick={() => onUpdateStatus(signal.id, 'ACTED_ON')}>
              Traité
            </Button>
            <Button variant="ghost" onClick={() => onUpdateStatus(signal.id, 'DISMISSED')}>
              Ignorer
            </Button>
          </div>
        )}
      </div>

      {/* Source link */}
      {signal.sourceUrl && (
        <div className="mt-3 pt-3 border-t border-[var(--border-color)]">
          <a
            href={signal.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-[var(--indigo-text)] hover:underline inline-flex items-center gap-1"
          >
            Voir la source →
          </a>
        </div>
      )}
    </div>
  )
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffH = Math.floor(diffMs / (1000 * 60 * 60))
  const diffD = Math.floor(diffH / 24)

  if (diffH < 1) return "à l'instant"
  if (diffH < 24) return `il y a ${diffH}h`
  if (diffD < 7) return `il y a ${diffD}j`
  return date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' })
}
