'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import toast from 'react-hot-toast'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import { notifyCreditsChanged } from '@/lib/client/credits-events'

interface Step {
  id: string
  contact_id: string | null
  step_number: number
  channel: string
  delay_days: number
  subject: string | null
  message: string
  edited: boolean
}

interface Execution {
  id: string
  cadence_id: string
  contact_id: string
  step_id: string
  status: string // scheduled | sent | failed | replied | skipped
  scheduled_at: string | Date
  sent_at: string | Date | null
  replied_at: string | Date | null
  error: string | null
}

interface CadenceContact {
  id: string
  status: string
  contact: {
    id: string
    full_name: string | null
    job_title: string | null
    email: string | null
    linkedin_url: string | null
    lead: { id: string; company_name: string; industry: string | null }
  }
}

interface Cadence {
  id: string
  name: string
  type: string
  mode: string
  guidelines: string | null
  status: string
  started_at: string | Date | null
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  excluded_contacts: any
  steps: Step[]
  contacts: CadenceContact[]
  executions: Execution[]
}

const channelLabels: Record<string, { label: string; icon: string; color: string }> = {
  email: {
    label: 'Email',
    icon: '📧',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
  },
  linkedin_invite: {
    label: 'Invitation LinkedIn (sans message)',
    icon: '💼',
    color: 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]',
  },
  linkedin_message: {
    label: 'Message LinkedIn',
    icon: '💬',
    color: 'border-[var(--violet-border)] bg-[var(--violet-bg)] text-[var(--violet-text)]',
  },
}

const statusConfig: Record<string, { label: string; color: string }> = {
  draft: {
    label: 'Brouillon',
    color: 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)]',
  },
  enriching: {
    label: 'Enrichissement...',
    color: 'border-[var(--orange-border)] bg-[var(--orange-bg)] text-[var(--orange-text)]',
  },
  generating: {
    label: 'Génération...',
    color: 'border-[var(--yellow-border)] bg-[var(--yellow-bg)] text-[var(--yellow-text)]',
  },
  ready: {
    label: 'Prête',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
  },
  active: {
    label: 'Active',
    color: 'border-[var(--blue-border)] bg-[var(--blue-bg)] text-[var(--blue-text)]',
  },
  paused: {
    label: 'En pause',
    color: 'border-[var(--orange-border)] bg-[var(--orange-bg)] text-[var(--orange-text)]',
  },
  completed: {
    label: 'Terminée',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
  },
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

function formatDate(d: string | Date | null) {
  if (!d) return '—'
  return new Date(d).toLocaleDateString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function CadenceDetail({ cadence: initial }: { cadence: Cadence }) {
  const router = useRouter()
  const [cadence, setCadence] = useState(initial)
  const [generating, setGenerating] = useState(false)
  const [launching, setLaunching] = useState(false)
  const [actionLoading, setActionLoading] = useState(false)
  const [editingStepId, setEditingStepId] = useState<string | null>(null)
  const [editSubject, setEditSubject] = useState('')
  const [editMessage, setEditMessage] = useState('')
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [selectedContactId, setSelectedContactId] = useState<string | null>(
    initial.contacts.length > 0 ? initial.contacts[0].contact.id : null,
  )

  const isLive =
    cadence.status === 'active' || cadence.status === 'paused' || cadence.status === 'completed'

  // Poll enrichment progress when cadence is enriching
  const [enrichProgress, setEnrichProgress] = useState<{
    processed: number
    total: number
    linkedinFound: number
    emailFound: number
  } | null>(null)

  useEffect(() => {
    if (cadence.status !== 'enriching') return

    // Start polling
    const poll = setInterval(async () => {
      try {
        const res = await fetch(`/api/cadences/enrich-contacts?cadenceId=${cadence.id}`)
        const data = await res.json()
        if (data.status === 'not_found') return

        setEnrichProgress({
          processed: data.processed || 0,
          total: data.total || 0,
          linkedinFound: data.linkedinFound || 0,
          emailFound: data.emailFound || 0,
        })

        if (data.status === 'completed' || data.status === 'failed') {
          clearInterval(poll)
          toast.success(
            `Enrichissement terminé — ${data.linkedinFound || 0} LinkedIn, ${data.emailFound || 0} emails`,
          )
          // Refresh page to get updated cadence status
          router.refresh()
        }
      } catch {
        /* ignore */
      }
    }, 3000)

    // Initial check
    fetch(`/api/cadences/enrich-contacts?cadenceId=${cadence.id}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.status !== 'not_found') {
          setEnrichProgress({
            processed: data.processed || 0,
            total: data.total || 0,
            linkedinFound: data.linkedinFound || 0,
            emailFound: data.emailFound || 0,
          })
        }
      })
      .catch(() => {})

    return () => clearInterval(poll)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cadence.status, cadence.id])

  // Steps grouped by contact_id
  const stepsByContact = useMemo(() => {
    const map: Record<string, Step[]> = {}
    for (const step of cadence.steps) {
      const key = step.contact_id || '__generic__'
      if (!map[key]) map[key] = []
      map[key].push(step)
    }
    return map
  }, [cadence.steps])

  // Executions grouped by contact_id
  const execsByContact = useMemo(() => {
    const map: Record<string, Execution[]> = {}
    for (const exec of cadence.executions || []) {
      if (!map[exec.contact_id]) map[exec.contact_id] = []
      map[exec.contact_id].push(exec)
    }
    return map
  }, [cadence.executions])

  // Steps for selected contact
  const activeSteps = useMemo(() => {
    if (!selectedContactId) return []
    if (cadence.steps.some((s) => s.contact_id)) {
      return stepsByContact[selectedContactId] || []
    }
    return cadence.steps
  }, [selectedContactId, cadence.steps, stepsByContact])

  // Executions for selected contact
  const activeExecs = useMemo(() => {
    if (!selectedContactId) return []
    return execsByContact[selectedContactId] || []
  }, [selectedContactId, execsByContact])

  const selectedCadenceContact = cadence.contacts.find((cc) => cc.contact.id === selectedContactId)

  // Get contact status summary for left panel
  function getContactStatus(contactId: string): { label: string; color: string } {
    const execs = execsByContact[contactId] || []
    if (execs.length === 0) {
      return { label: '', color: '' }
    }
    const replied = execs.some((e) => e.status === 'replied')
    if (replied) return { label: 'Répondu', color: 'text-[var(--emerald-text)]' }

    const failed = execs.some((e) => e.status === 'failed')
    const sent = execs.filter((e) => e.status === 'sent' || e.status === 'replied').length
    const total = execs.filter((e) => e.status !== 'skipped').length
    const scheduled = execs.filter((e) => e.status === 'scheduled').length

    if (failed && scheduled === 0 && sent === 0)
      return { label: 'Échoué', color: 'text-[var(--red-text)]' }
    if (sent > 0 || scheduled > 0)
      return {
        label: `${sent}/${total} envoyé${sent > 1 ? 's' : ''}`,
        color: 'text-[var(--blue-text)]',
      }
    return { label: 'En attente', color: 'text-[var(--text-tertiary)]' }
  }

  // ─── Actions ────────────────────────────────────────────────────────────
  async function handleGenerate() {
    setGenerating(true)
    setCadence((prev) => ({ ...prev, status: 'generating' }))
    try {
      const res = await fetch(`/api/cadences/${cadence.id}/generate`, { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        notifyCreditsChanged()
        toast.success('Messages générés')
        router.refresh()
        const reload = await fetch(`/api/cadences/${cadence.id}`)
        const reloaded = await reload.json()
        if (reloaded.success) setCadence(reloaded.cadence)
      } else {
        toast.error(data.error || 'Erreur génération')
        setCadence((prev) => ({ ...prev, status: 'draft' }))
      }
    } catch {
      toast.error('Erreur réseau')
      setCadence((prev) => ({ ...prev, status: 'draft' }))
    } finally {
      setGenerating(false)
    }
  }

  async function handleLaunch() {
    if (
      !confirm('Lancer la cadence ? Les messages seront envoyés automatiquement selon le planning.')
    )
      return
    setLaunching(true)
    try {
      const res = await fetch(`/api/cadences/${cadence.id}/launch`, { method: 'POST' })
      const data = await res.json()
      if (data.success) {
        toast.success(`Cadence lancée — ${data.executionsCreated} envois planifiés`)
        const reload = await fetch(`/api/cadences/${cadence.id}`)
        const reloaded = await reload.json()
        if (reloaded.success) setCadence(reloaded.cadence)
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setLaunching(false)
    }
  }

  async function handleAction(action: 'pause' | 'resume' | 'stop') {
    const labels = { pause: 'Mettre en pause', resume: 'Reprendre', stop: 'Arrêter' }
    if (action === 'stop' && !confirm('Arrêter la cadence ? Les envois restants seront annulés.'))
      return
    setActionLoading(true)
    try {
      const res = await fetch(`/api/cadences/${cadence.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(
          `Cadence ${action === 'pause' ? 'en pause' : action === 'resume' ? 'reprise' : 'arrêtée'}`,
        )
        const reload = await fetch(`/api/cadences/${cadence.id}`)
        const reloaded = await reload.json()
        if (reloaded.success) setCadence(reloaded.cadence)
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setActionLoading(false)
    }
  }

  function startEditing(step: Step) {
    setEditingStepId(step.id)
    setEditSubject(step.subject || '')
    setEditMessage(step.message)
  }

  async function saveEdit(stepId: string) {
    setSaving(true)
    try {
      const res = await fetch(`/api/cadences/${cadence.id}/steps/${stepId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: editSubject || null, message: editMessage }),
      })
      const data = await res.json()
      if (data.success) {
        setCadence((prev) => ({
          ...prev,
          steps: prev.steps.map((s) =>
            s.id === stepId
              ? { ...s, subject: editSubject || null, message: editMessage, edited: true }
              : s,
          ),
        }))
        setEditingStepId(null)
        toast.success('Message mis à jour')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete() {
    if (!confirm('Supprimer cette cadence ?')) return
    setDeleting(true)
    try {
      await fetch(`/api/cadences/${cadence.id}`, { method: 'DELETE' })
      toast.success('Cadence supprimée')
      router.push('/cadences')
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setDeleting(false)
    }
  }

  const typeLabel =
    cadence.type === 'email_only'
      ? 'Email uniquement'
      : cadence.type === 'linkedin_only'
        ? 'LinkedIn uniquement'
        : 'Mix LinkedIn + Email'
  const st = statusConfig[cadence.status] || statusConfig.draft
  const hasSteps = cadence.steps.length > 0

  // Execution summary
  const execSummary = useMemo(() => {
    const execs = cadence.executions || []
    return {
      total: execs.length,
      scheduled: execs.filter((e) => e.status === 'scheduled').length,
      sent: execs.filter((e) => e.status === 'sent').length,
      replied: execs.filter((e) => e.status === 'replied').length,
      failed: execs.filter((e) => e.status === 'failed').length,
      skipped: execs.filter((e) => e.status === 'skipped').length,
    }
  }, [cadence.executions])

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader
        title={cadence.name}
        subtitle={`${typeLabel} · ${cadence.contacts.length} contact${cadence.contacts.length > 1 ? 's' : ''}${cadence.mode === 'custom' ? ' · Guidelines personnalisées' : ''}`}
        backHref="/cadences"
        backLabel="Cadences"
      >
        <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${st.color}`}>
          {st.label}
        </span>
        <div className="flex gap-2">
          {cadence.status === 'ready' && (
            <>
              <Button variant="secondary" onClick={handleGenerate} disabled={generating}>
                {generating ? (
                  <>
                    <Spinner /> Regénération...
                  </>
                ) : (
                  '↻ Regénérer'
                )}
              </Button>
              <Button
                onClick={handleLaunch}
                disabled={launching}
                className="bg-emerald-600 hover:bg-emerald-500 border-transparent"
              >
                {launching ? (
                  <>
                    <Spinner /> Lancement...
                  </>
                ) : (
                  '▶ Lancer la cadence'
                )}
              </Button>
            </>
          )}
          {/* Pause/Resume/Stop */}
          {cadence.status === 'active' && (
            <>
              <Button
                variant="secondary"
                onClick={() => handleAction('pause')}
                disabled={actionLoading}
              >
                ⏸ Pause
              </Button>
              <Button
                variant="danger"
                onClick={() => handleAction('stop')}
                disabled={actionLoading}
              >
                ⏹ Arrêter
              </Button>
            </>
          )}
          {cadence.status === 'paused' && (
            <>
              <Button
                onClick={() => handleAction('resume')}
                disabled={actionLoading}
                className="bg-blue-600 hover:bg-blue-500 border-transparent"
              >
                ▶ Reprendre
              </Button>
              <Button
                variant="danger"
                onClick={() => handleAction('stop')}
                disabled={actionLoading}
              >
                ⏹ Arrêter
              </Button>
            </>
          )}
          <Button variant="danger" onClick={handleDelete} disabled={deleting}>
            Supprimer
          </Button>
        </div>
      </PageHeader>

      <div className="max-w-6xl mx-auto px-8 py-6">
        {/* Execution stats bar — shown when cadence is live */}
        {isLive && execSummary.total > 0 && (
          <div className="grid grid-cols-4 gap-3 mb-6">
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
              <p className="text-lg font-bold text-[var(--blue-text)]">{execSummary.scheduled}</p>
              <p className="text-[10px] text-[var(--text-tertiary)]">Planifiés</p>
            </div>
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
              <p className="text-lg font-bold text-[var(--indigo-text)]">{execSummary.sent}</p>
              <p className="text-[10px] text-[var(--text-tertiary)]">Envoyés</p>
            </div>
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
              <p className="text-lg font-bold text-[var(--emerald-text)]">{execSummary.replied}</p>
              <p className="text-[10px] text-[var(--text-tertiary)]">Répondu</p>
            </div>
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
              <p className="text-lg font-bold text-[var(--red-text)]">{execSummary.failed}</p>
              <p className="text-[10px] text-[var(--text-tertiary)]">Échoués</p>
            </div>
          </div>
        )}

        {/* Enrichment progress */}
        {cadence.status === 'enriching' && (
          <div className="rounded-xl border border-[var(--orange-border)]/50 bg-[var(--orange-bg)] p-5 mb-6">
            <h3 className="text-sm font-semibold text-[var(--orange-text)] mb-3">
              Enrichissement en cours...
            </h3>
            {enrichProgress ? (
              <div className="space-y-3">
                <div className="h-2 rounded-full bg-[var(--bg-input)] overflow-hidden">
                  <div
                    className="h-full bg-orange-500 transition-all duration-500 rounded-full"
                    style={{
                      width:
                        enrichProgress.total > 0
                          ? `${(enrichProgress.processed / enrichProgress.total) * 100}%`
                          : '0%',
                    }}
                  />
                </div>
                <div className="flex justify-between text-xs text-[var(--text-tertiary)]">
                  <span>
                    {enrichProgress.processed}/{enrichProgress.total} contacts traites
                  </span>
                  <span>
                    {enrichProgress.linkedinFound} LinkedIn · {enrichProgress.emailFound} emails
                  </span>
                </div>
                <p className="text-[10px] text-[var(--text-tertiary)]">
                  Vous pouvez quitter cette page, l&apos;enrichissement continue en arriere-plan.
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-tertiary)]">
                Demarrage de l&apos;enrichissement...
              </p>
            )}
          </div>
        )}

        {/* Guidelines (if custom) */}
        {cadence.mode === 'custom' && cadence.guidelines && (
          <div className="rounded-xl border border-violet-900/40 bg-violet-950/20 p-4 mb-6">
            <p className="text-[10px] font-semibold text-[var(--violet-text)] uppercase tracking-wider mb-1">
              Guidelines
            </p>
            <p className="text-xs text-[var(--text-content)] leading-relaxed">
              {cadence.guidelines}
            </p>
          </div>
        )}

        {/* Excluded contacts warning */}
        {cadence.excluded_contacts && cadence.excluded_contacts.length > 0 && (
          <div className="rounded-xl border border-orange-900/40 bg-[var(--orange-bg)] p-4 mb-6">
            <p className="text-xs text-[var(--orange-text)] font-medium mb-2">
              {cadence.excluded_contacts.length} contact
              {cadence.excluded_contacts.length > 1 ? 's' : ''} exclu
              {cadence.excluded_contacts.length > 1 ? 's' : ''} de la cadence
            </p>
            <div className="space-y-1">
              {cadence.excluded_contacts.map(
                (c: {
                  contactId: string
                  fullName: string
                  companyName: string
                  reasons: string[]
                }) => (
                  <div key={c.contactId} className="flex items-center justify-between text-xs">
                    <span className="text-[var(--orange-text)]/80">
                      {c.fullName} — {c.companyName}
                    </span>
                    <span className="text-[var(--orange-text)]/60 text-[10px]">
                      {c.reasons.join(', ')}
                    </span>
                  </div>
                ),
              )}
            </div>
          </div>
        )}

        {/* Incomplete contacts warning — shown in draft before generation */}
        {cadence.status === 'draft' && (
          <IncompleteContactsBanner cadence={cadence} onUpdate={(updated) => setCadence(updated)} />
        )}

        {/* Generate button — shown when no steps yet */}
        {(cadence.status === 'draft' || !hasSteps) && (
          <div className="text-center py-16">
            <p className="text-sm text-[var(--text-secondary)] mb-4">
              {hasSteps
                ? 'Regénérer les messages de la cadence ?'
                : 'Prêt à générer les messages de la cadence.'}
            </p>
            <button
              onClick={handleGenerate}
              disabled={generating}
              className="rounded-lg bg-[var(--btn-secondary-bg)] px-6 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition inline-flex items-center gap-2"
            >
              {generating ? (
                <>
                  <Spinner /> Génération en cours (15-30s)...
                </>
              ) : (
                '✦ Générer les messages avec Claude'
              )}
            </button>
          </div>
        )}

        {/* Two-column layout: Contacts list | Steps preview */}
        {hasSteps && (
          <div className="flex gap-6" style={{ minHeight: 'calc(100vh - 280px)' }}>
            {/* Left column — Contacts */}
            <div className="w-72 flex-shrink-0 space-y-1">
              <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider mb-3">
                {cadence.contacts.length} contact{cadence.contacts.length > 1 ? 's' : ''}
              </p>
              {cadence.contacts.map((cc) => {
                const isActive = cc.contact.id === selectedContactId
                const contactSteps = stepsByContact[cc.contact.id] || []
                const editedCount = contactSteps.filter((s) => s.edited).length
                const contactStatus = getContactStatus(cc.contact.id)
                return (
                  <button
                    key={cc.id}
                    onClick={() => {
                      setSelectedContactId(cc.contact.id)
                      setEditingStepId(null)
                    }}
                    className={`w-full text-left rounded-lg px-3 py-2.5 transition ${
                      isActive
                        ? 'bg-[var(--indigo-bg)] border border-[var(--indigo-border)]/60'
                        : 'hover:bg-[var(--bg-card-hover)] border border-transparent'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <p
                        className={`text-sm font-medium ${isActive ? 'text-[var(--text-primary)]' : 'text-[var(--text-content)]'}`}
                      >
                        {cc.contact.full_name || '—'}
                      </p>
                      {contactStatus.label && (
                        <span className={`text-[9px] font-medium ${contactStatus.color}`}>
                          {contactStatus.label}
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-[var(--text-tertiary)]">
                      {cc.contact.job_title || '—'} @ {cc.contact.lead.company_name}
                    </p>
                    <div className="flex gap-1 mt-1">
                      <span className="text-[9px] text-[var(--text-tertiary)]">
                        {contactSteps.length} étape{contactSteps.length > 1 ? 's' : ''}
                      </span>
                      {editedCount > 0 && (
                        <span className="text-[9px] text-yellow-500">
                          · {editedCount} modifié{editedCount > 1 ? 'es' : 'e'}
                        </span>
                      )}
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Right column — Steps for selected contact */}
            <div className="flex-1 min-w-0">
              {selectedCadenceContact && (
                <div className="space-y-4">
                  {/* Contact header */}
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        {selectedCadenceContact.contact.full_name}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">
                        {selectedCadenceContact.contact.job_title || '—'} @{' '}
                        {selectedCadenceContact.contact.lead.company_name}
                        {selectedCadenceContact.contact.lead.industry &&
                          ` · ${selectedCadenceContact.contact.lead.industry}`}
                      </p>
                    </div>
                    <div className="flex gap-1.5">
                      {selectedCadenceContact.contact.email && (
                        <span className="rounded-full border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[10px] text-[var(--emerald-text)]">
                          {selectedCadenceContact.contact.email}
                        </span>
                      )}
                      {selectedCadenceContact.contact.linkedin_url && (
                        <span className="rounded-full border border-[var(--indigo-border)] bg-[var(--indigo-bg)] px-2 py-0.5 text-[10px] text-[var(--indigo-text)]">
                          LinkedIn
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Steps */}
                  {activeSteps.length === 0 ? (
                    <div className="text-center py-12">
                      <p className="text-xs text-[var(--text-tertiary)]">
                        Aucune étape pour ce contact
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {activeSteps.map((step, idx) => {
                        const ch = channelLabels[step.channel] || {
                          label: step.channel,
                          icon: '📌',
                          color:
                            'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)]',
                        }
                        const isEditing = editingStepId === step.id
                        const isInvite = step.channel === 'linkedin_invite'
                        const exec = activeExecs.find((e) => e.step_id === step.id)

                        // Check if this is a linkedin_message waiting for invite acceptance
                        const isWaitingAcceptance =
                          step.channel === 'linkedin_message' &&
                          exec?.status === 'scheduled' &&
                          isLive &&
                          activeExecs.some((e) => {
                            const s = activeSteps.find((as) => as.id === e.step_id)
                            return s?.channel === 'linkedin_invite' && e.status === 'sent'
                          })

                        return (
                          <div
                            key={step.id}
                            className={`rounded-xl border p-5 space-y-3 ${
                              exec?.status === 'replied'
                                ? 'border-[var(--emerald-border)]/60 bg-[var(--emerald-bg)]'
                                : exec?.status === 'sent'
                                  ? 'border-[var(--blue-border)]/40 bg-[var(--blue-bg)]'
                                  : exec?.status === 'failed'
                                    ? 'border-[var(--red-border)]/40 bg-[var(--red-bg)]'
                                    : exec?.status === 'skipped'
                                      ? 'border-[var(--border-color)]/40 bg-[var(--bg-page)]/30 opacity-50'
                                      : 'border-[var(--border-color)] bg-[var(--bg-card)]'
                            }`}
                          >
                            {/* Step header */}
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-[var(--text-tertiary)]">
                                  J+{step.delay_days}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${ch.color}`}
                                >
                                  {ch.icon} {ch.label}
                                </span>
                                {step.edited && (
                                  <span className="text-[10px] text-yellow-500">modifié</span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                {/* Execution status */}
                                {exec && (
                                  <span
                                    className={`text-[10px] ${
                                      exec.status === 'scheduled'
                                        ? 'text-[var(--text-tertiary)]'
                                        : exec.status === 'sent'
                                          ? 'text-[var(--blue-text)]'
                                          : exec.status === 'replied'
                                            ? 'text-[var(--emerald-text)]'
                                            : exec.status === 'failed'
                                              ? 'text-[var(--red-text)]'
                                              : exec.status === 'skipped'
                                                ? 'text-[var(--text-tertiary)]'
                                                : 'text-[var(--text-tertiary)]'
                                    }`}
                                  >
                                    {exec.status === 'scheduled' &&
                                      (isWaitingAcceptance
                                        ? "En attente d'acceptation"
                                        : `Prévu ${formatDate(exec.scheduled_at)}`)}
                                    {exec.status === 'sent' &&
                                      (isInvite
                                        ? `Invitation envoyée ${formatDate(exec.sent_at)}`
                                        : `Envoyé ${formatDate(exec.sent_at)}`)}
                                    {exec.status === 'replied' &&
                                      `Répondu ${formatDate(exec.replied_at)}`}
                                    {exec.status === 'failed' &&
                                      `Échoué — ${exec.error || 'erreur'}`}
                                    {exec.status === 'skipped' && 'Annulé'}
                                  </span>
                                )}
                                <span className="text-[10px] text-[var(--text-tertiary)]">
                                  Étape {idx + 1}
                                </span>
                              </div>
                            </div>

                            {isEditing && !isLive ? (
                              <div className="space-y-2">
                                {step.channel === 'email' && (
                                  <div>
                                    <label className="text-[10px] text-[var(--text-tertiary)]">
                                      Objet
                                    </label>
                                    <input
                                      type="text"
                                      value={editSubject}
                                      onChange={(e) => setEditSubject(e.target.value)}
                                      className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] mt-0.5"
                                    />
                                  </div>
                                )}
                                <div>
                                  <label className="text-[10px] text-[var(--text-tertiary)]">
                                    Message
                                  </label>
                                  <textarea
                                    value={editMessage}
                                    onChange={(e) => setEditMessage(e.target.value)}
                                    rows={5}
                                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none mt-0.5"
                                  />
                                </div>
                                <div className="flex gap-1.5">
                                  <button
                                    onClick={() => saveEdit(step.id)}
                                    disabled={saving}
                                    className="rounded bg-[var(--btn-secondary-bg)] px-3 py-1 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                                  >
                                    {saving ? 'Sauvegarde...' : 'Sauvegarder'}
                                  </button>
                                  <button
                                    onClick={() => setEditingStepId(null)}
                                    className="rounded border border-[var(--border-color)] px-3 py-1 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                                  >
                                    Annuler
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div>
                                {isInvite ? (
                                  <p className="text-xs text-[var(--text-tertiary)] italic">
                                    Demande de connexion envoyée sans message — l'étape suivante
                                    sera envoyée après acceptation
                                  </p>
                                ) : (
                                  <>
                                    {step.subject && (
                                      <p className="text-xs text-[var(--text-secondary)] mb-1">
                                        <span className="text-[var(--text-tertiary)]">Objet :</span>{' '}
                                        {step.subject}
                                      </p>
                                    )}
                                    {isWaitingAcceptance && (
                                      <p className="text-[10px] text-[var(--orange-text)] mb-2">
                                        Ce message sera envoyé quand le contact aura accepté
                                        l'invitation LinkedIn
                                      </p>
                                    )}
                                    <p className="text-sm text-[var(--text-content)] leading-relaxed whitespace-pre-wrap">
                                      {step.message}
                                    </p>
                                  </>
                                )}
                                {!isLive && !isInvite && (
                                  <button
                                    onClick={() => startEditing(step)}
                                    className="mt-2 text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
                                  >
                                    Modifier ce message
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {!selectedCadenceContact && (
                <div className="flex items-center justify-center h-64">
                  <p className="text-sm text-[var(--text-tertiary)]">
                    Sélectionne un contact pour voir ses messages
                  </p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </main>
  )
}

// ── Incomplete contacts banner ───────────────────────────────────────────────

function IncompleteContactsBanner({
  cadence,
  onUpdate,
}: {
  cadence: Cadence
  onUpdate: (c: Cadence) => void
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState<Set<string>>(new Set())

  // Determine which contacts are incomplete based on cadence type
  const incomplete = cadence.contacts.filter((cc) => {
    const c = cc.contact
    if (cadence.type === 'email_only') return !c.email
    if (cadence.type === 'linkedin_only') return !c.linkedin_url
    // mix
    return !c.email || !c.linkedin_url
  })

  if (incomplete.length === 0) return null

  const missingField = cadence.type === 'linkedin_only' ? 'linkedin' : 'email'

  async function handleRemove(contactId: string) {
    setRemoving((prev) => new Set([...prev, contactId]))
    try {
      const cadenceContactId = cadence.contacts.find((cc) => cc.contact.id === contactId)?.id
      if (!cadenceContactId) return

      const res = await fetch(`/api/cadences/${cadence.id}/contacts/${cadenceContactId}`, {
        method: 'DELETE',
      })
      if (res.ok) {
        onUpdate({
          ...cadence,
          contacts: cadence.contacts.filter((cc) => cc.contact.id !== contactId),
        })
        toast.success('Contact retiré de la cadence')
      }
    } catch {
      toast.error('Erreur')
    } finally {
      setRemoving((prev) => {
        const n = new Set(prev)
        n.delete(contactId)
        return n
      })
    }
  }

  async function handleSaveField(contactId: string, field: 'email' | 'linkedin_url') {
    if (!editValue.trim()) return
    setSaving(true)
    try {
      const res = await fetch(`/api/contacts/${contactId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: editValue.trim() }),
      })
      if (res.ok) {
        // Update local state
        onUpdate({
          ...cadence,
          contacts: cadence.contacts.map((cc) =>
            cc.contact.id === contactId
              ? { ...cc, contact: { ...cc.contact, [field]: editValue.trim() } }
              : cc,
          ),
        })
        setEditingId(null)
        setEditValue('')
        toast.success('Contact mis à jour')
      }
    } catch {
      toast.error('Erreur')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="rounded-xl border border-[var(--orange-border)]/50 bg-[var(--orange-bg)] p-5 mb-6">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-[var(--orange-text)]">
          {incomplete.length} contact{incomplete.length > 1 ? 's' : ''} incomplet
          {incomplete.length > 1 ? 's' : ''}
        </h3>
        <p className="text-[10px] text-[var(--text-tertiary)]">
          {cadence.type === 'email_only'
            ? 'Email requis'
            : cadence.type === 'linkedin_only'
              ? 'LinkedIn requis'
              : 'Email et LinkedIn requis'}
        </p>
      </div>

      <div className="space-y-2 max-h-48 overflow-y-auto">
        {incomplete.map((cc) => {
          const c = cc.contact
          const needsEmail = (cadence.type === 'email_only' || cadence.type === 'mix') && !c.email
          const needsLinkedin =
            (cadence.type === 'linkedin_only' || cadence.type === 'mix') && !c.linkedin_url
          const isEditing = editingId === c.id

          return (
            <div
              key={c.id}
              className="flex items-center gap-3 rounded-lg border border-[var(--border-color)]/40 bg-[var(--bg-card)]/50 px-3 py-2"
            >
              <div className="flex-1 min-w-0">
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  {c.full_name || '—'}
                </p>
                <div className="flex gap-1.5 mt-0.5">
                  {needsEmail && (
                    <span className="text-[9px] text-[var(--orange-text)]">Email manquant</span>
                  )}
                  {needsLinkedin && (
                    <span className="text-[9px] text-[var(--orange-text)]">LinkedIn manquant</span>
                  )}
                </div>
              </div>

              {isEditing ? (
                <div className="flex items-center gap-1.5">
                  <input
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                    onKeyDown={(e) =>
                      e.key === 'Enter' &&
                      handleSaveField(c.id, needsEmail ? 'email' : 'linkedin_url')
                    }
                    placeholder={needsEmail ? 'email@...' : 'https://linkedin.com/in/...'}
                    className="rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[10px] text-[var(--text-primary)] outline-none w-48"
                    autoFocus
                  />
                  <button
                    onClick={() => handleSaveField(c.id, needsEmail ? 'email' : 'linkedin_url')}
                    disabled={saving}
                    className="text-[10px] text-[var(--emerald-text)] hover:underline"
                  >
                    {saving ? '...' : 'OK'}
                  </button>
                  <button
                    onClick={() => {
                      setEditingId(null)
                      setEditValue('')
                    }}
                    className="text-[10px] text-[var(--text-tertiary)] hover:underline"
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      setEditingId(c.id)
                      setEditValue('')
                    }}
                    className="rounded border border-[var(--border-color)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    Completer
                  </button>
                  <button
                    onClick={() => handleRemove(c.id)}
                    disabled={removing.has(c.id)}
                    className="rounded border border-[var(--red-border)]/40 px-2 py-0.5 text-[10px] text-[var(--red-text)] hover:bg-[var(--red-bg)] transition"
                  >
                    {removing.has(c.id) ? '...' : 'Retirer'}
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      <div className="flex justify-end mt-3 pt-2 border-t border-[var(--border-color)]/30">
        <button
          onClick={() => {
            const contactIds = incomplete.map((cc) => cc.contact.id)
            contactIds.forEach((id) => handleRemove(id))
          }}
          className="text-[10px] text-[var(--red-text)] hover:underline"
        >
          Retirer tous les contacts incomplets ({incomplete.length})
        </button>
      </div>
    </div>
  )
}
