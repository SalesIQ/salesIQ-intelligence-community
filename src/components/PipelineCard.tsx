'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import PipelineConfigPanel from './PipelineConfigPanel'
import type { PipelineRunConfig } from '@/lib/pipeline-config-defaults'

interface PipelineRun {
  id: string
  started_at: string
  finished_at: string | null
  status: string
  leads_created: number
  leads_updated: number
  signals_created: number
  jobs_processed: number
  error_message: string | null
}

interface Props {
  lastRun: PipelineRun | null
  initialConfig: PipelineRunConfig
}

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function PipelineCard({ lastRun, initialConfig }: Props) {
  const [loading, setLoading] = useState(false)
  const [isConfigValid, setIsConfigValid] = useState(true)
  const configRef = useRef<PipelineRunConfig>(initialConfig)
  const router = useRouter()

  async function handleRun() {
    setLoading(true)
    const tid = toast.loading('LinkedIn Jobs en cours (2-5 min)...')
    try {
      const res = await fetch('/api/pipeline/linkedin-jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          job_titles: configRef.current.job_titles,
          locations: configRef.current.locations,
          maxResults: configRef.current.max_results ?? 10,
        }),
      })
      const text = await res.text()
      console.log('[PipelineCard] linkedin-jobs raw response:', text)
      if (!text) throw new Error('Empty response from server')
      const data = JSON.parse(text)
      if (data.success) {
        toast.success(
          `Pipeline terminé — ${data.leadsCreated} leads créés (${data.jobsScraped} offres)`,
          { id: tid, duration: 5000 },
        )
        router.refresh()
      } else {
        toast.error(data.error ?? 'Erreur pipeline', { id: tid })
      }
    } catch (err) {
      console.error('[PipelineCard] fetch error:', err)
      toast.error('Erreur réseau', { id: tid })
    } finally {
      setLoading(false)
    }
  }

  const statusColor =
    lastRun?.status === 'success'
      ? 'text-[var(--emerald-text)]'
      : lastRun?.status === 'error'
        ? 'text-[var(--red-text)]'
        : lastRun?.status === 'running'
          ? 'text-[var(--amber-text)]'
          : 'text-[var(--text-tertiary)]'

  const statusLabel =
    lastRun?.status === 'success'
      ? 'Succès'
      : lastRun?.status === 'error'
        ? 'Erreur'
        : lastRun?.status === 'running'
          ? 'En cours...'
          : '—'

  return (
    <div className="rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-6 space-y-5">
      {/* Stats + Run button row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-[var(--violet-text)] uppercase tracking-wider">
            Pipeline automatique
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Detecte les entreprises qui recrutent des profils commerciaux sur LinkedIn — signal fort
            de prospection
          </p>
          {lastRun ? (
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-[var(--text-tertiary)]">
              <span>
                Dernier run :{' '}
                <span className="text-[var(--text-content)]">{formatDate(lastRun.started_at)}</span>
              </span>
              <span>
                Statut : <span className={statusColor}>{statusLabel}</span>
              </span>
              {lastRun.status === 'success' && (
                <>
                  <span className="text-emerald-500">+{lastRun.leads_created} leads</span>
                  <span>{lastRun.jobs_processed} offres LinkedIn</span>
                </>
              )}
              {lastRun.status === 'error' && lastRun.error_message && (
                <span className="text-[var(--red-text)]">{lastRun.error_message.slice(0, 80)}</span>
              )}
            </div>
          ) : (
            <p className="mt-2 text-xs text-[var(--text-tertiary)]">Aucun run effectué</p>
          )}
        </div>
        <button
          onClick={handleRun}
          disabled={loading || !isConfigValid}
          title={!isConfigValid ? 'Minimum 10 résultats requis' : undefined}
          className="rounded-lg border border-[var(--blue-border)]/60 bg-[var(--blue-bg)] px-4 py-2 text-sm text-[var(--blue-text)] hover:bg-blue-900/60 disabled:opacity-50 disabled:cursor-not-allowed transition flex items-center gap-2"
        >
          {loading ? (
            <>
              <svg className="h-3.5 w-3.5 animate-spin" viewBox="0 0 24 24" fill="none">
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              En cours...
            </>
          ) : (
            '▶ Lancer le pipeline'
          )}
        </button>
      </div>

      {/* Divider */}
      <div className="border-t border-[var(--border-color)]" />

      {/* Config panel */}
      <PipelineConfigPanel
        initialConfig={initialConfig}
        onConfigChange={(cfg) => {
          configRef.current = cfg
        }}
        onValidChange={setIsConfigValid}
      />
    </div>
  )
}
