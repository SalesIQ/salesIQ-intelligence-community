'use client'

import { useState, useMemo, useRef, useEffect, useCallback } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import Link from 'next/link'
import toast from 'react-hot-toast'
import ImportModal from '@/components/ImportModal'
import ImportSalesNavCompaniesModal from '@/components/ImportSalesNavCompaniesModal'
import CreateCompanyModal from '@/components/CreateCompanyModal'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import AddToCadenceModal from '@/components/AddToCadenceModal'
import { NORMALIZED_INDUSTRIES, NORMALIZED_COUNTRIES } from '@/lib/normalization'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Lead {
  id: string
  company_name: string
  domain: string | null
  industry: string | null
  country: string | null
  employee_count: number | null
  crm_status: string | null
  icp_score: number | null
  timing_score: number | null
  source: string
  ai_summary: string | null
  is_analyzed: boolean
  owner_id: string | null
  owner: { id: string; full_name: string | null } | null
  created_at: string | Date
  signals: { id: string; type: string }[]
  contacts: { id: string }[]
  actions: { id: string; created_at: string | Date }[]
}

const statusConfig: Record<string, { label: string; dot: string; text: string }> = {
  new: { label: 'Nouveau', dot: 'bg-blue-400', text: 'text-[var(--blue-text)]' },
  contacted: { label: 'Contacte', dot: 'bg-yellow-400', text: 'text-[var(--yellow-text)]' },
  in_discussion: {
    label: 'En discussion',
    dot: 'bg-orange-400',
    text: 'text-[var(--orange-text)]',
  },
  won: { label: 'Gagne', dot: 'bg-emerald-400', text: 'text-[var(--emerald-text)]' },
  lost: { label: 'Perdu', dot: 'bg-red-400', text: 'text-[var(--red-text)]' },
}

const signalIcons: Record<string, string> = {
  FUNDRAISING: '💰',
  HIRING: '👥',
  EXPANSION: '🌍',
  NEWS: '📰',
}

function StatusBadge({ status }: { status: string | null }) {
  const cfg = statusConfig[status || 'new'] || statusConfig.new
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${cfg.text}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  )
}

function ScoreBar({ score }: { score: number | null }) {
  if (score == null) return null
  const pct = Math.min(100, score)
  const gradient =
    score >= 70
      ? 'from-emerald-500 to-emerald-400'
      : score >= 40
        ? 'from-yellow-500 to-amber-400'
        : 'from-red-500 to-red-400'
  const textColor =
    score >= 70
      ? 'text-[var(--emerald-text)]'
      : score >= 40
        ? 'text-[var(--amber-text)]'
        : 'text-[var(--red-text)]'
  return (
    <div className="flex items-center gap-2">
      <div className="w-20 h-2 bg-[var(--bg-input)] rounded-full overflow-hidden shadow-inner">
        <div
          className={`h-full bg-gradient-to-r ${gradient} rounded-full transition-all duration-500`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className={`text-xs font-semibold ${textColor} tabular-nums`}>{score}</span>
    </div>
  )
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

const PAGE_SIZE = 25

export default function CompaniesClient({
  leads,
  currentUserId,
}: {
  leads: Lead[]
  currentUserId?: string
}) {
  const router = useRouter()
  const searchParams = useSearchParams()

  // Initialize state from URL params
  const [search, setSearch] = useState(searchParams.get('q') || '')
  const [statusFilter, setStatusFilter] = useState(searchParams.get('status') || 'all')
  const [industryFilter, setIndustryFilter] = useState(searchParams.get('industry') || 'all')
  const [countryFilter, setCountryFilter] = useState(searchParams.get('country') || 'all')
  const [scoreFilter, setScoreFilter] = useState<string>('all')
  const [sourceFilter, setSourceFilter] = useState<string>('all')
  const [ownerFilter, setOwnerFilter] = useState(searchParams.get('owner') || 'all')
  const [page, setPage] = useState(parseInt(searchParams.get('page') || '0'))

  // Sync filters to URL
  const updateUrl = useCallback(
    (overrides: Record<string, string | number>) => {
      const params = new URLSearchParams()
      const values: Record<string, string | number> = {
        q: search,
        status: statusFilter,
        industry: industryFilter,
        country: countryFilter,
        owner: ownerFilter,
        page,
        ...overrides,
      }
      for (const [key, val] of Object.entries(values)) {
        const str = String(val)
        if (str && str !== 'all' && str !== '0' && str !== '') {
          params.set(key, str)
        }
      }
      const qs = params.toString()
      router.replace(`/crm/companies${qs ? `?${qs}` : ''}`, { scroll: false })
    },
    [search, statusFilter, industryFilter, countryFilter, ownerFilter, page, router],
  )

  function setFilterAndResetPage<T extends string>(setter: (v: T) => void, value: T, key: string) {
    setter(value)
    setPage(0)
    updateUrl({ [key]: value, page: 0 })
  }

  // Use only industries/countries that exist in the current data for cleaner filters
  const activeIndustries = useMemo(() => {
    const present = new Set(leads.map((l) => l.industry).filter(Boolean))
    return NORMALIZED_INDUSTRIES.filter((i) => present.has(i))
  }, [leads])
  const activeCountries = useMemo(() => {
    const present = new Set(leads.map((l) => l.country).filter(Boolean))
    return NORMALIZED_COUNTRIES.filter((c) => present.has(c))
  }, [leads])
  const [showImport, setShowImport] = useState(false)
  const [showSalesNavImport, setShowSalesNavImport] = useState(false)
  const [showAddToCadence, setShowAddToCadence] = useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)

  const [summarizingIds, setSummarizingIds] = useState<Set<string>>(new Set())

  // Job queue state
  const [activeJobId, setActiveJobId] = useState<string | null>(null)
  const [jobLeadStatuses, setJobLeadStatuses] = useState<Record<string, string>>({})
  const [jobProgress, setJobProgress] = useState<{
    processed: number
    total: number
    succeeded: number
    failed: number
  } | null>(null)
  const [jobStatus, setJobStatus] = useState<string | null>(null)
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)

  function toggleSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAll(pageItems: Lead[]) {
    const pageIds = pageItems.map((l) => l.id)
    const allSelected = pageIds.every((id) => selectedIds.has(id))
    if (allSelected) {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        pageIds.forEach((id) => next.delete(id))
        return next
      })
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev)
        pageIds.forEach((id) => next.add(id))
        return next
      })
    }
  }

  async function bulkDelete() {
    if (
      !confirm(
        `Supprimer ${selectedIds.size} entreprise${selectedIds.size > 1 ? 's' : ''} ? Cette action est irreversible.`,
      )
    )
      return
    setBulkDeleting(true)
    try {
      const res = await fetch('/api/leads/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: Array.from(selectedIds) }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `${data.deleted} entreprise${data.deleted > 1 ? 's' : ''} supprimee${data.deleted > 1 ? 's' : ''}`,
        )
        setSelectedIds(new Set())
        router.refresh()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setBulkDeleting(false)
    }
  }

  const filtered = useMemo(() => {
    const result = leads.filter((l) => {
      if (search) {
        const q = search.toLowerCase()
        if (
          !l.company_name.toLowerCase().includes(q) &&
          !(l.domain || '').toLowerCase().includes(q)
        )
          return false
      }
      if (statusFilter !== 'all' && (l.crm_status || 'new') !== statusFilter) return false
      if (industryFilter !== 'all' && l.industry !== industryFilter) return false
      if (countryFilter !== 'all' && l.country !== countryFilter) return false
      if (scoreFilter === '70+' && (l.icp_score ?? 0) < 70) return false
      if (scoreFilter === '50+' && (l.icp_score ?? 0) < 50) return false
      if (sourceFilter !== 'all' && l.source !== sourceFilter) return false
      if (ownerFilter === 'mine' && l.owner_id !== currentUserId) return false
      if (ownerFilter === 'unassigned' && l.owner_id !== null) return false
      return true
    })
    return result
  }, [
    leads,
    search,
    statusFilter,
    industryFilter,
    countryFilter,
    scoreFilter,
    sourceFilter,
    ownerFilter,
    currentUserId,
  ])

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE)
  const paged = filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)

  async function generateSummary(leadId: string) {
    setSummarizingIds((prev) => new Set([...prev, leadId]))
    try {
      const res = await fetch(`/api/leads/${leadId}/generate-summary`, { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        toast.success(
          `Resume + ${data.signalsCount || 0} signal${(data.signalsCount || 0) > 1 ? 'x' : ''}`,
        )
        router.refresh()
      } else toast.error(data.error || 'Erreur resume')
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setSummarizingIds((prev) => {
        const n = new Set(prev)
        n.delete(leadId)
        return n
      })
    }
  }

  // Check for active jobs on mount
  useEffect(() => {
    fetch('/api/enrichment-jobs')
      .then((r) => r.json())
      .then((d) => {
        if (d.success && d.jobs?.length > 0) {
          const active = d.jobs.find(
            (j: { status: string }) => j.status === 'processing' || j.status === 'pending',
          )
          if (active) {
            setActiveJobId(active.id)
            startPolling(active.id)
          }
        }
      })
      .catch(() => {})
    return () => {
      if (pollRef.current) clearInterval(pollRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function startPolling(jobId: string) {
    if (pollRef.current) clearInterval(pollRef.current)
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/api/enrichment-jobs/${jobId}`)
        const data = await res.json()
        if (data.success && data.job) {
          const j = data.job
          setJobStatus(j.status)
          setJobProgress({
            processed: j.processed,
            total: j.total_leads,
            succeeded: j.succeeded,
            failed: j.failed,
          })
          const statuses: Record<string, string> = {}
          for (const lead of j.leads || []) {
            statuses[lead.lead_id] = lead.status
          }
          setJobLeadStatuses(statuses)

          if (['completed', 'cancelled', 'failed', 'paused'].includes(j.status)) {
            if (pollRef.current) clearInterval(pollRef.current)
            pollRef.current = null
            if (j.status === 'completed') {
              toast.success(
                `Analyse terminee — ${j.succeeded} reussie${j.succeeded > 1 ? 's' : ''}${j.failed > 0 ? `, ${j.failed} echouee${j.failed > 1 ? 's' : ''}` : ''}`,
              )
              router.refresh()
            } else if (j.status === 'paused') {
              toast.error(j.error_message || 'Analyse en pause')
            }
            setTimeout(() => {
              setActiveJobId(null)
              setJobLeadStatuses({})
              setJobProgress(null)
              setJobStatus(null)
            }, 5000)
          }
        }
      } catch {
        /* ignore */
      }
    }, 3000)
  }

  async function launchBulkJob() {
    const toProcess = leads.filter((l) => selectedIds.has(l.id) && !l.is_analyzed)
    if (toProcess.length === 0) {
      toast('Toutes les entreprises selectionnees sont deja analysees', { icon: '✓' })
      return
    }

    try {
      const res = await fetch('/api/enrichment-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadIds: toProcess.map((l) => l.id) }),
      })
      const data = await res.json()
      if (data.success) {
        setActiveJobId(data.jobId)
        setJobProgress({ processed: 0, total: data.totalLeads, succeeded: 0, failed: 0 })
        setJobStatus('processing')
        startPolling(data.jobId)
        toast.success(
          `Analyse lancee pour ${data.totalLeads} entreprise${data.totalLeads > 1 ? 's' : ''}`,
        )
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    }
  }

  async function cancelBulkJob() {
    if (!activeJobId) return
    try {
      await fetch(`/api/enrichment-jobs/${activeJobId}/cancel`, { method: 'POST' })
      if (pollRef.current) clearInterval(pollRef.current)
      setActiveJobId(null)
      setJobLeadStatuses({})
      setJobProgress(null)
      setJobStatus(null)
      toast('Analyse annulee', { icon: '⏹' })
    } catch {
      toast.error('Erreur')
    }
  }

  const selectedNotAnalyzed = leads.filter((l) => selectedIds.has(l.id) && !l.is_analyzed).length

  function exportCompaniesCsv() {
    const headers = [
      'Entreprise',
      'Domaine',
      'Secteur',
      'Pays',
      'Score ICP',
      'Statut CRM',
      'Contacts',
      'Resume IA',
    ]
    const rows = filtered.map((l) => [
      l.company_name,
      l.domain || '',
      l.industry || '',
      l.country || '',
      l.icp_score ?? '',
      l.crm_status || '',
      l.contacts?.length ?? 0,
      l.ai_summary?.replace(/\n/g, ' ').slice(0, 200) || '',
    ])
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n')
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `entreprises-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader title="Entreprises" subtitle={`${leads.length} entreprises dans le CRM`}>
        <Button variant="secondary" onClick={exportCompaniesCsv}>
          Exporter CSV
        </Button>
        <div className="relative">
          <Button onClick={() => setShowDropdown((v) => !v)}>+ Ajouter</Button>
          {showDropdown && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setShowDropdown(false)} />
              <div className="absolute right-0 z-20 mt-1.5 w-52 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card-solid)] shadow-xl py-1.5 text-sm animate-fade-in-down">
                <button
                  onClick={() => {
                    setShowDropdown(false)
                    setShowCreate(true)
                  }}
                  className="w-full px-4 py-2.5 text-left text-[var(--text-content)] hover:bg-[var(--bg-card-hover)] transition-colors"
                >
                  Creer une entreprise
                </button>
                <button
                  onClick={() => {
                    setShowDropdown(false)
                    setShowImport(true)
                  }}
                  className="w-full px-4 py-2.5 text-left text-[var(--text-content)] hover:bg-[var(--bg-card-hover)] transition-colors"
                >
                  Importer CSV / Excel
                </button>
                <button
                  onClick={() => {
                    setShowDropdown(false)
                    setShowSalesNavImport(true)
                  }}
                  className="w-full px-4 py-2.5 text-left text-[var(--text-content)] hover:bg-[var(--bg-card-hover)] transition-colors"
                >
                  Importer Sales Navigator
                </button>
              </div>
            </>
          )}
        </div>
      </PageHeader>

      <CreateCompanyModal
        isOpen={showCreate}
        onClose={() => setShowCreate(false)}
        onCreated={() => router.refresh()}
      />
      <ImportModal
        isOpen={showImport}
        onClose={() => {
          setShowImport(false)
          router.refresh()
        }}
        onImportComplete={() => router.refresh()}
      />
      <ImportSalesNavCompaniesModal
        isOpen={showSalesNavImport}
        onClose={() => {
          setShowSalesNavImport(false)
          router.refresh()
        }}
        onImportComplete={() => router.refresh()}
      />

      <div className="max-w-6xl mx-auto px-8 py-8">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-3 mb-5">
          <input
            type="text"
            placeholder="Rechercher..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value)
              setPage(0)
              updateUrl({ q: e.target.value, page: 0 })
            }}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] w-56 transition-all duration-200"
          />
          <select
            value={statusFilter}
            onChange={(e) => setFilterAndResetPage(setStatusFilter, e.target.value, 'status')}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
          >
            <option value="all">Tous les statuts</option>
            <option value="new">Nouveau</option>
            <option value="contacted">Contacte</option>
            <option value="in_discussion">En discussion</option>
            <option value="won">Gagne</option>
            <option value="lost">Perdu</option>
          </select>
          <select
            value={industryFilter}
            onChange={(e) => setFilterAndResetPage(setIndustryFilter, e.target.value, 'industry')}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
          >
            <option value="all">Tous les secteurs</option>
            {activeIndustries.map((i) => (
              <option key={i} value={i}>
                {i}
              </option>
            ))}
          </select>
          <select
            value={countryFilter}
            onChange={(e) => setFilterAndResetPage(setCountryFilter, e.target.value, 'country')}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
          >
            <option value="all">Toutes les regions</option>
            {activeCountries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={ownerFilter}
            onChange={(e) => setFilterAndResetPage(setOwnerFilter, e.target.value, 'owner')}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
          >
            <option value="all">Tous les proprietaires</option>
            <option value="mine">Mes entreprises</option>
            <option value="unassigned">Non assignees</option>
          </select>
          <span className="text-xs text-[var(--text-tertiary)] ml-auto font-medium">
            {filtered.length} resultat{filtered.length > 1 ? 's' : ''}
          </span>
        </div>

        {/* Active job progress (visible even without selection) */}
        {activeJobId && (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--red-border)] bg-[var(--red-bg)] px-5 py-3 mb-5">
            <button
              onClick={cancelBulkJob}
              className="flex items-center gap-3 text-xs font-medium text-[var(--red-text)] hover:brightness-110 transition-all"
            >
              <Spinner />
              <span>
                Analyse en cours{' '}
                {jobProgress ? `${jobProgress.processed}/${jobProgress.total}` : '...'}
              </span>
              {jobProgress && (
                <div className="w-24 h-1.5 bg-[var(--bg-input)] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-red-500 to-red-400 rounded-full transition-all duration-500"
                    style={{
                      width: `${jobProgress.total > 0 ? (jobProgress.processed / jobProgress.total) * 100 : 0}%`,
                    }}
                  />
                </div>
              )}
              <span>— Arreter</span>
            </button>
          </div>
        )}

        {/* Selection bar */}
        {selectedIds.size > 0 && (
          <div className="flex items-center gap-3 rounded-xl border border-[var(--violet-border)] bg-[var(--violet-bg)] px-5 py-3 mb-5 animate-fade-in-up">
            <span className="text-sm font-medium text-[var(--violet-text)]">
              {selectedIds.size} selectionnee{selectedIds.size > 1 ? 's' : ''}
            </span>
            {selectedNotAnalyzed > 0 && !activeJobId && (
              <button
                onClick={launchBulkJob}
                className="rounded-lg border border-[var(--teal-border)] bg-[var(--teal-bg)] px-3 py-1.5 text-xs font-medium text-[var(--teal-text)] hover:brightness-110 transition"
              >
                Enrichir et analyser {selectedNotAnalyzed} entreprise
                {selectedNotAnalyzed > 1 ? 's' : ''}
              </button>
            )}
            <button
              onClick={() => setShowAddToCadence(true)}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] transition-colors"
            >
              Ajouter contacts a une cadence
            </button>
            <button
              onClick={bulkDelete}
              disabled={bulkDeleting}
              className="rounded-lg border border-[var(--red-border)] bg-[var(--red-bg)] px-3 py-1.5 text-xs font-medium text-[var(--red-text)] hover:brightness-110 disabled:opacity-50 transition"
            >
              {bulkDeleting ? 'Suppression...' : `Supprimer (${selectedIds.size})`}
            </button>
            <button
              onClick={() => setSelectedIds(new Set())}
              className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition-colors ml-auto"
            >
              Annuler
            </button>
          </div>
        )}

        {/* Table */}
        <div className="rounded-2xl border border-[var(--border-color)] overflow-hidden bg-[var(--bg-card)] backdrop-blur-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b-2 border-[var(--border-color)] text-left">
                <th className="px-4 py-3.5 w-10">
                  <input
                    type="checkbox"
                    checked={paged.length > 0 && paged.every((l) => selectedIds.has(l.id))}
                    onChange={() => toggleSelectAll(paged)}
                    className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                  />
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Entreprise
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Secteur
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Pays
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Resume
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Score ICP
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Statut
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Signaux
                </th>
                <th className="px-4 py-3.5 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-[0.08em]">
                  Contacts
                </th>
              </tr>
            </thead>
            <tbody>
              {paged.map((lead, i) => (
                <tr
                  key={lead.id}
                  className={`group transition-all duration-150 ${selectedIds.has(lead.id) ? 'bg-[var(--violet-bg)]' : i % 2 === 1 ? 'bg-[var(--bg-input)]/30' : ''} hover:bg-[var(--bg-card-hover)]`}
                >
                  <td className="px-4 py-3.5">
                    <input
                      type="checkbox"
                      checked={selectedIds.has(lead.id)}
                      onChange={() => toggleSelect(lead.id)}
                      className="h-4 w-4 rounded-[5px] border-[var(--border-color)] bg-[var(--bg-input)] text-violet-500 focus:ring-violet-500 cursor-pointer"
                    />
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <Link href={`/crm/companies/${lead.id}`} className="group/link min-w-0">
                        <p className="font-medium text-[var(--text-primary)] text-sm group-hover/link:text-[var(--accent-text)] transition-colors">
                          {lead.company_name}
                        </p>
                        {lead.domain && (
                          <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                            {lead.domain}
                          </p>
                        )}
                      </Link>
                      {jobLeadStatuses[lead.id] === 'enriching' && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[var(--blue-text)] whitespace-nowrap">
                          <Spinner /> LinkedIn
                        </span>
                      )}
                      {jobLeadStatuses[lead.id] === 'analyzing' && (
                        <span className="inline-flex items-center gap-1 text-[10px] text-[var(--violet-text)] whitespace-nowrap">
                          <Spinner /> Analyse IA
                        </span>
                      )}
                      {jobLeadStatuses[lead.id] === 'completed' && (
                        <span className="text-[10px] text-[var(--emerald-text)]">✓</span>
                      )}
                      {jobLeadStatuses[lead.id] === 'failed' && (
                        <span className="text-[10px] text-[var(--red-text)]">✕</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[var(--text-secondary)]">
                    {lead.industry || <span className="text-[var(--text-tertiary)]">—</span>}
                  </td>
                  <td className="px-4 py-3.5 text-xs text-[var(--text-secondary)]">
                    {lead.country || <span className="text-[var(--text-tertiary)]">—</span>}
                  </td>
                  <td className="px-4 py-3.5">
                    {lead.ai_summary ? (
                      <span
                        className="text-xs text-[var(--text-secondary)] line-clamp-1"
                        title={lead.ai_summary}
                      >
                        <span className="text-[var(--text-tertiary)] mr-1">✦</span>
                        {lead.ai_summary.slice(0, 60)}
                      </span>
                    ) : (
                      <button
                        onClick={() => generateSummary(lead.id)}
                        disabled={summarizingIds.has(lead.id)}
                        className="text-xs text-[var(--text-tertiary)] hover:text-[var(--accent-text)] disabled:opacity-50 transition-colors flex items-center gap-1.5"
                      >
                        {summarizingIds.has(lead.id) ? (
                          <>
                            <Spinner /> Analyse...
                          </>
                        ) : (
                          'Analyser'
                        )}
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    {lead.icp_score != null ? (
                      <ScoreBar score={lead.icp_score} />
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    <StatusBadge status={lead.crm_status} />
                  </td>
                  <td className="px-4 py-3.5">
                    {lead.signals.length > 0 ? (
                      <div className="flex gap-1">
                        {[...new Set(lead.signals.map((s) => s.type))].map((t) => (
                          <span key={t} title={t} className="text-sm">
                            {signalIcons[t] || '📌'}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3.5">
                    {lead.contacts.length > 0 ? (
                      <span className="text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                        {lead.contacts.length}
                      </span>
                    ) : (
                      <span className="text-xs text-[var(--text-tertiary)]">—</span>
                    )}
                  </td>
                </tr>
              ))}
              {paged.length === 0 && (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-16 text-center text-sm text-[var(--text-tertiary)]"
                  >
                    Aucune entreprise trouvee
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between mt-5">
            <p className="text-xs text-[var(--text-tertiary)]">
              Page {page + 1} / {totalPages} — {filtered.length} entreprise
              {filtered.length > 1 ? 's' : ''}
            </p>
            <div className="flex gap-1.5">
              <button
                onClick={() => {
                  setPage(0)
                  updateUrl({ page: 0 })
                }}
                disabled={page === 0}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-30 transition-all"
              >
                «
              </button>
              <button
                onClick={() => {
                  const p = Math.max(0, page - 1)
                  setPage(p)
                  updateUrl({ page: p })
                }}
                disabled={page === 0}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-30 transition-all"
              >
                ‹
              </button>
              <button
                onClick={() => {
                  const p = Math.min(totalPages - 1, page + 1)
                  setPage(p)
                  updateUrl({ page: p })
                }}
                disabled={page >= totalPages - 1}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-30 transition-all"
              >
                ›
              </button>
              <button
                onClick={() => {
                  const p = totalPages - 1
                  setPage(p)
                  updateUrl({ page: p })
                }}
                disabled={page >= totalPages - 1}
                className="rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] disabled:opacity-30 transition-all"
              >
                »
              </button>
            </div>
          </div>
        )}
      </div>

      <AddToCadenceModal
        isOpen={showAddToCadence}
        onClose={() => setShowAddToCadence(false)}
        contactIds={leads
          .filter((l) => selectedIds.has(l.id))
          .flatMap((l) => l.contacts.map((c) => c.id))}
        onSuccess={() => setSelectedIds(new Set())}
      />
    </main>
  )
}
