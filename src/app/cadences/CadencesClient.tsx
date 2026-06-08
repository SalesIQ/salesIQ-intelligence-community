'use client'

import { useState, useMemo, useEffect } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import toast from 'react-hot-toast'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'

interface Contact {
  id: string
  full_name: string | null
  job_title: string | null
  email: string | null
  linkedin_url: string | null
}

interface Company {
  id: string
  company_name: string
  industry: string | null
  contacts: Contact[]
}

interface Cadence {
  id: string
  name: string
  type: string
  mode: string
  status: string
  created_at: string | Date
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  excluded_contacts: any
  _count: { contacts: number; steps: number }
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
}

const typeLabels: Record<string, string> = {
  email_only: 'Email uniquement',
  linkedin_only: 'LinkedIn uniquement',
  mix: 'Mix LinkedIn + Email',
}

function Spinner() {
  return (
    <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

export default function CadencesClient({
  cadences,
  companies,
}: {
  cadences: Cadence[]
  companies: Company[]
}) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [creating, setCreating] = useState(false)
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)
  const [hasPreselection, setHasPreselection] = useState(false)

  // Step 1 — Config
  const [name, setName] = useState('')
  const [type, setType] = useState('mix')
  const [mode, setMode] = useState<'auto' | 'custom' | 'manual'>('auto')
  const [guidelines, setGuidelines] = useState('')
  const [manualSteps, setManualSteps] = useState<
    { channel: string; subject: string; message: string }[]
  >([])

  // Initialize manual steps when type changes
  function initManualSteps(cadenceType: string) {
    const templates: Record<string, { channel: string; label: string }[]> = {
      email_only: [
        { channel: 'email', label: 'Email initial' },
        { channel: 'email', label: 'Relance email 1' },
        { channel: 'email', label: 'Relance email 2' },
        { channel: 'email', label: 'Email de rupture' },
      ],
      linkedin_only: [
        { channel: 'linkedin_invite', label: 'Invitation LinkedIn (sans message)' },
        { channel: 'linkedin_message', label: 'Message LinkedIn 1' },
        { channel: 'linkedin_message', label: 'Message LinkedIn 2' },
      ],
      mix: [
        { channel: 'linkedin_invite', label: 'Invitation LinkedIn (sans message)' },
        { channel: 'linkedin_message', label: 'Message LinkedIn' },
        { channel: 'email', label: 'Email initial' },
        { channel: 'email', label: 'Relance email' },
        { channel: 'email', label: 'Email de rupture' },
      ],
    }
    setManualSteps(
      (templates[cadenceType] || templates.mix).map((t) => ({
        channel: t.channel,
        subject: '',
        message: '',
      })),
    )
  }

  // Step 2 — Companies
  const [selectedCompanyIds, setSelectedCompanyIds] = useState<Set<string>>(new Set())
  const [industryFilter, setIndustryFilter] = useState<string>('')

  // Unique industries from companies
  const availableIndustries = useMemo(() => {
    const industries = companies.map((c) => c.industry).filter(Boolean) as string[]
    return [...new Set(industries)].sort()
  }, [companies])

  // Filtered companies by industry
  const filteredCompanies = useMemo(() => {
    if (!industryFilter) return companies
    return companies.filter((c) => c.industry === industryFilter)
  }, [companies, industryFilter])

  // Step 3 — Contacts
  const [selectedContactIds, setSelectedContactIds] = useState<Set<string>>(new Set())
  const [selectedJobTitles, setSelectedJobTitles] = useState<Set<string>>(new Set())

  // Step 4 — Enrichment (background via Inngest)
  const [enriching, setEnriching] = useState(false)
  const [enrichJobId, setEnrichJobId] = useState<string | null>(null)
  const [enrichProgress, setEnrichProgress] = useState<{
    current: number
    total: number
    linkedinFound: number
    emailFound: number
  } | null>(null)
  const [enrichedData, setEnrichedData] = useState<
    Record<string, { linkedin_url?: string | null; email?: string | null }>
  >({})

  const [submitting, setSubmitting] = useState(false)

  // Handle ?preselect=contactId1,contactId2 → open the wizard at step 1 with contacts/companies pre-selected
  useEffect(() => {
    const preselect = searchParams.get('preselect')
    if (!preselect) return
    const contactIds = preselect.split(',').filter(Boolean)
    if (contactIds.length === 0) return
    // Find which companies contain these contacts
    const companyIds = new Set<string>()
    for (const company of companies) {
      for (const c of company.contacts) {
        if (contactIds.includes(c.id)) companyIds.add(company.id)
      }
    }
    setCreating(true)
    setSelectedCompanyIds(companyIds)
    setSelectedContactIds(new Set(contactIds))
    setHasPreselection(true)
    setStep(1)
  }, [searchParams, companies])

  function toggleCompany(companyId: string) {
    setSelectedCompanyIds((prev) => {
      const next = new Set(prev)
      if (next.has(companyId)) next.delete(companyId)
      else next.add(companyId)
      return next
    })
  }

  // All contacts from selected companies
  const allContactsFromSelected = useMemo(() => {
    return companies
      .filter((c) => selectedCompanyIds.has(c.id))
      .flatMap((c) => c.contacts.map((ct) => ({ ...ct, companyName: c.company_name })))
  }, [companies, selectedCompanyIds])

  // Unique job titles for the dropdown
  const jobTitles = useMemo(() => {
    const titles = allContactsFromSelected.map((c) => c.job_title).filter(Boolean) as string[]
    return [...new Set(titles)].sort()
  }, [allContactsFromSelected])

  // Filtered contacts by selected job titles (OR logic)
  const filteredContacts = useMemo(() => {
    if (selectedJobTitles.size === 0) return allContactsFromSelected
    return allContactsFromSelected.filter((c) => c.job_title && selectedJobTitles.has(c.job_title))
  }, [allContactsFromSelected, selectedJobTitles])

  // Auto-select all when entering step 3 (unless the user arrived with a preselection)
  function goToStep3() {
    if (!hasPreselection) {
      const allIds = new Set(allContactsFromSelected.map((c) => c.id))
      setSelectedContactIds(allIds)
    }
    setSelectedJobTitles(new Set())
    setStep(3)
  }

  function toggleContact(contactId: string) {
    setSelectedContactIds((prev) => {
      const next = new Set(prev)
      if (next.has(contactId)) next.delete(contactId)
      else next.add(contactId)
      return next
    })
  }

  function selectAllFiltered() {
    setSelectedContactIds((prev) => {
      const next = new Set(prev)
      filteredContacts.forEach((c) => next.add(c.id))
      return next
    })
  }

  function deselectAllFiltered() {
    setSelectedContactIds((prev) => {
      const next = new Set(prev)
      filteredContacts.forEach((c) => next.delete(c.id))
      return next
    })
  }

  function goToStep4() {
    setEnrichedData({})
    setEnrichProgress(null)
    setStep(4)
  }

  // Get contacts needing enrichment
  const selectedContacts = allContactsFromSelected.filter((c) => selectedContactIds.has(c.id))
  const contactsMissingLinkedin = selectedContacts.filter(
    (c) => !c.linkedin_url && !enrichedData[c.id]?.linkedin_url,
  )
  const contactsMissingEmail = selectedContacts.filter(
    (c) => !c.email && !enrichedData[c.id]?.email,
  )
  const contactsNeedingEnrichment = selectedContacts.filter(
    (c) =>
      (!c.linkedin_url && !enrichedData[c.id]?.linkedin_url) ||
      (!c.email && !enrichedData[c.id]?.email),
  )

  async function enrichAllContacts() {
    const toEnrich = contactsNeedingEnrichment
    if (toEnrich.length === 0) return

    setEnriching(true)
    setEnrichProgress({ current: 0, total: toEnrich.length, linkedinFound: 0, emailFound: 0 })

    try {
      // Step 1: Create the cadence as draft first so it persists in DB
      if (!name.trim()) {
        toast.error('Nom requis')
        setEnriching(false)
        return
      }

      const cadenceRes = await fetch('/api/cadences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          type,
          mode,
          guidelines: mode === 'custom' ? guidelines : null,
          manualSteps: mode === 'manual' ? manualSteps : null,
          contactIds: Array.from(selectedContactIds),
          status: 'enriching',
        }),
      })
      const cadenceData = await cadenceRes.json()
      if (!cadenceData.success) {
        toast.error(cadenceData.error || 'Erreur création cadence')
        setEnriching(false)
        return
      }

      const cadenceId = cadenceData.cadence.id
      toast.success('Cadence sauvegardée — enrichissement en cours...')

      // Step 2: Launch background enrichment via Inngest
      const res = await fetch('/api/cadences/enrich-contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactIds: toEnrich.map((c) => c.id),
          cadenceId,
        }),
      })
      const data = await res.json()
      if (!data.success) {
        toast.error(data.error || 'Erreur enrichissement')
        setEnriching(false)
        // Cadence is saved, user can still access it
        router.push(`/cadences/${cadenceId}`)
        return
      }

      setEnrichJobId(data.jobId)

      // Poll for progress
      const poll = setInterval(async () => {
        try {
          const statusRes = await fetch(`/api/cadences/enrich-contacts?jobId=${data.jobId}`)
          const status = await statusRes.json()
          setEnrichProgress({
            current: status.processed || 0,
            total: status.total || toEnrich.length,
            linkedinFound: status.linkedinFound || 0,
            emailFound: status.emailFound || 0,
          })

          if (status.status === 'completed' || status.status === 'failed') {
            clearInterval(poll)
            setEnriching(false)
            setEnrichJobId(null)
            toast.success(
              `Enrichissement terminé — ${status.linkedinFound || 0} LinkedIn, ${status.emailFound || 0} emails`,
            )
            // Redirect to cadence detail
            router.push(`/cadences/${cadenceId}`)
          }
        } catch {
          /* ignore poll error */
        }
      }, 3000)
    } catch {
      toast.error('Erreur réseau')
      setEnriching(false)
    }
  }

  async function handleCreate() {
    if (!name.trim()) {
      toast.error('Nom requis')
      return
    }
    if (selectedContactIds.size === 0) {
      toast.error('Sélectionne au moins un contact')
      return
    }
    if (
      mode === 'manual' &&
      manualSteps.some((s) => s.channel !== 'linkedin_invite' && !s.message.trim())
    ) {
      toast.error('Remplis tous les messages')
      return
    }

    setSubmitting(true)
    try {
      const res = await fetch('/api/cadences', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          type,
          mode,
          guidelines: mode === 'custom' ? guidelines : null,
          manualSteps: mode === 'manual' ? manualSteps : null,
          contactIds: Array.from(selectedContactIds),
        }),
      })
      const data = await res.json()
      if (data.success) {
        if (data.excluded > 0) {
          toast.success(`Cadence créée — ${data.included} contacts inclus, ${data.excluded} exclus`)
        } else {
          toast.success('Cadence créée')
        }
        router.push(`/cadences/${data.cadence.id}`)
      } else {
        if (data.excluded?.length > 0) {
          toast.error(
            `${data.error} — ${data.excluded.map((e: { fullName: string; reasons: string[] }) => `${e.fullName}: ${e.reasons.join(', ')}`).join(' | ')}`,
            { duration: 8000 },
          )
        } else {
          toast.error(data.error || 'Erreur')
        }
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSubmitting(false)
    }
  }

  function resetCreation() {
    setCreating(false)
    setStep(1)
    setName('')
    setType('mix')
    setMode('auto')
    setGuidelines('')
    setSelectedCompanyIds(new Set())
    setSelectedContactIds(new Set())
    setSelectedJobTitles(new Set())
    setHasPreselection(false)
    setManualSteps([])
    setEnrichedData({})
    setEnrichProgress(null)
  }

  const allFilteredSelected =
    filteredContacts.length > 0 && filteredContacts.every((c) => selectedContactIds.has(c.id))

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <PageHeader
        title="Cadences"
        subtitle={`${cadences.length} cadence${cadences.length > 1 ? 's' : ''}`}
      >
        <Button
          onClick={() => (creating ? resetCreation() : setCreating(true))}
          variant={creating ? 'secondary' : 'primary'}
        >
          {creating ? 'Annuler' : '+ Nouvelle cadence'}
        </Button>
      </PageHeader>

      <div className="max-w-6xl mx-auto px-8 py-8 space-y-8">
        {creating && (
          <div className="rounded-2xl border border-indigo-900/60 bg-[var(--indigo-bg)] p-6 space-y-5">
            {/* Step indicator */}
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <span
                className={`rounded-full px-2.5 py-0.5 border ${step === 1 ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : step > 1 ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]' : 'border-[var(--border-color)] text-[var(--text-tertiary)]'}`}
              >
                {step > 1 ? '✓' : '1.'} Configuration
              </span>
              <span className="text-[var(--text-tertiary)]">→</span>
              <span
                className={`rounded-full px-2.5 py-0.5 border ${step === 2 ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : step > 2 ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]' : 'border-[var(--border-color)] text-[var(--text-tertiary)]'}`}
              >
                {step > 2 ? '✓' : '2.'} Entreprises
              </span>
              <span className="text-[var(--text-tertiary)]">→</span>
              <span
                className={`rounded-full px-2.5 py-0.5 border ${step === 3 ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : step > 3 ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]' : 'border-[var(--border-color)] text-[var(--text-tertiary)]'}`}
              >
                {step > 3 ? '✓' : '3.'} Contacts
              </span>
              <span className="text-[var(--text-tertiary)]">→</span>
              <span
                className={`rounded-full px-2.5 py-0.5 border ${step === 4 ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : 'border-[var(--border-color)] text-[var(--text-tertiary)]'}`}
              >
                4. Enrichissement
              </span>
            </div>

            {/* ═══ Step 1 — Configuration ═══ */}
            {step === 1 && (
              <div className="space-y-5">
                <h2 className="text-sm font-semibold text-[var(--indigo-text)] uppercase tracking-wider">
                  Configuration
                </h2>
                <div className="space-y-1">
                  <label className="text-xs text-[var(--text-secondary)]">Nom de la cadence</label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Outbound SaaS Q1 2026"
                    className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)]"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-[var(--text-secondary)]">Type de cadence</label>
                  <div className="flex gap-2">
                    {(['email_only', 'linkedin_only', 'mix'] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => {
                          setType(t)
                          if (mode === 'manual') initManualSteps(t)
                        }}
                        className={`rounded-lg border px-4 py-2 text-xs transition ${type === t ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-content)]'}`}
                      >
                        {typeLabels[t]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <label className="text-xs text-[var(--text-secondary)]">Mode de génération</label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => setMode('auto')}
                      className={`rounded-lg border px-4 py-2 text-xs transition ${mode === 'auto' ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-content)]'}`}
                    >
                      Automatique
                    </button>
                    <button
                      onClick={() => setMode('custom')}
                      className={`rounded-lg border px-4 py-2 text-xs transition ${mode === 'custom' ? 'border-[var(--violet-border)] bg-violet-900/40 text-[var(--violet-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-content)]'}`}
                    >
                      Guidelines personnalisées
                    </button>
                    <button
                      onClick={() => {
                        setMode('manual')
                        initManualSteps(type)
                      }}
                      className={`rounded-lg border px-4 py-2 text-xs transition ${mode === 'manual' ? 'border-[var(--orange-border)] bg-[var(--orange-bg)] text-[var(--orange-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-content)]'}`}
                    >
                      Manuel
                    </button>
                  </div>
                  {mode === 'custom' && (
                    <textarea
                      value={guidelines}
                      onChange={(e) => setGuidelines(e.target.value)}
                      placeholder="Décris le ton, l'angle d'approche, les points à mentionner..."
                      rows={3}
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-2.5 text-sm text-[var(--text-primary)] outline-none focus:border-violet-500 focus:ring-2 focus:ring-[var(--focus-ring)] resize-none mt-2"
                    />
                  )}
                  {mode === 'manual' && (
                    <div className="space-y-3 mt-3">
                      <p className="text-[10px] text-[var(--text-tertiary)]">
                        Variables disponibles :{' '}
                        <code className="text-[var(--orange-text)]">{'{prenom}'}</code>{' '}
                        <code className="text-[var(--orange-text)]">{'{nom}'}</code>{' '}
                        <code className="text-[var(--orange-text)]">{'{entreprise}'}</code>{' '}
                        <code className="text-[var(--orange-text)]">{'{titre}'}</code>{' '}
                        <code className="text-[var(--orange-text)]">{'{secteur}'}</code>
                      </p>
                      {manualSteps.map((s, i) => {
                        const channelLabel =
                          s.channel === 'email'
                            ? 'Email'
                            : s.channel === 'linkedin_invite'
                              ? 'Invitation LinkedIn (sans message)'
                              : 'Message LinkedIn'
                        const isInvite = s.channel === 'linkedin_invite'
                        return (
                          <div
                            key={i}
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 space-y-2"
                          >
                            <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                              Étape {i + 1} — {channelLabel}
                            </p>
                            {isInvite ? (
                              <p className="text-[10px] text-[var(--text-tertiary)] italic">
                                Demande de connexion envoyée sans message — attente d'acceptation
                                avant l'étape suivante
                              </p>
                            ) : (
                              <>
                                {s.channel === 'email' && (
                                  <input
                                    value={s.subject}
                                    onChange={(e) =>
                                      setManualSteps((prev) =>
                                        prev.map((ms, j) =>
                                          j === i ? { ...ms, subject: e.target.value } : ms,
                                        ),
                                      )
                                    }
                                    placeholder="Objet de l'email..."
                                    className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-primary)] outline-none focus:border-violet-500"
                                  />
                                )}
                                <textarea
                                  value={s.message}
                                  onChange={(e) =>
                                    setManualSteps((prev) =>
                                      prev.map((ms, j) =>
                                        j === i ? { ...ms, message: e.target.value } : ms,
                                      ),
                                    )
                                  }
                                  placeholder="Corps du message..."
                                  rows={4}
                                  className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-xs text-[var(--text-primary)] outline-none focus:border-violet-500 resize-none"
                                />
                              </>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
                <button
                  onClick={() => setStep(2)}
                  disabled={!name.trim()}
                  className="rounded-lg bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                >
                  Sélectionner les entreprises →
                </button>
              </div>
            )}

            {/* ═══ Step 2 — Companies ═══ */}
            {step === 2 && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[var(--indigo-text)] uppercase tracking-wider">
                    Sélectionner les entreprises
                  </h2>
                  {availableIndustries.length > 1 && (
                    <select
                      value={industryFilter}
                      onChange={(e) => setIndustryFilter(e.target.value)}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
                    >
                      <option value="">Tous les secteurs ({companies.length})</option>
                      {availableIndustries.map((ind) => (
                        <option key={ind} value={ind}>
                          {ind} ({companies.filter((c) => c.industry === ind).length})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                {filteredCompanies.length === 0 ? (
                  <p className="text-xs text-[var(--text-tertiary)] py-4 text-center">
                    {companies.length === 0
                      ? 'Aucune entreprise avec des contacts dans le CRM.'
                      : 'Aucune entreprise dans ce secteur.'}
                  </p>
                ) : (
                  <div className="max-h-72 overflow-y-auto space-y-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2">
                    {filteredCompanies.map((company) => {
                      const selected = selectedCompanyIds.has(company.id)
                      return (
                        <button
                          key={company.id}
                          onClick={() => toggleCompany(company.id)}
                          className={`w-full text-left rounded-lg px-3 py-2 transition ${selected ? 'bg-[var(--indigo-bg)] border border-[var(--indigo-border)]/60' : 'hover:bg-[var(--bg-card-hover)] border border-transparent'}`}
                        >
                          <div className="flex items-center justify-between">
                            <div>
                              <p
                                className={`text-sm font-medium ${selected ? 'text-[var(--text-primary)]' : 'text-[var(--text-content)]'}`}
                              >
                                {company.company_name}
                              </p>
                              <p className="text-[10px] text-[var(--text-tertiary)]">
                                {company.contacts.length} contact
                                {company.contacts.length > 1 ? 's' : ''}
                                {company.industry ? ` · ${company.industry}` : ''}
                              </p>
                            </div>
                            <div
                              className={`h-4 w-4 rounded border flex items-center justify-center ${selected ? 'border-indigo-500 bg-[var(--btn-secondary-bg)]' : 'border-[var(--border-color)]'}`}
                            >
                              {selected && (
                                <span className="text-[10px] text-[var(--text-primary)]">✓</span>
                              )}
                            </div>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
                <div className="flex justify-between">
                  <button
                    onClick={() => setStep(1)}
                    className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    ← Configuration
                  </button>
                  <button
                    onClick={goToStep3}
                    disabled={selectedCompanyIds.size === 0}
                    className="rounded-lg bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                  >
                    Sélectionner les contacts ({allContactsFromSelected.length}) →
                  </button>
                </div>
              </div>
            )}

            {/* ═══ Step 3 — Contacts ═══ */}
            {step === 3 && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-[var(--indigo-text)] uppercase tracking-wider">
                  Sélectionner les contacts
                </h2>

                {/* Job title filter — multi-select pills */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs text-[var(--text-secondary)]">
                      Filtrer par poste
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        onClick={allFilteredSelected ? deselectAllFiltered : selectAllFiltered}
                        className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
                      >
                        {allFilteredSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
                      </button>
                      <span className="text-xs text-[var(--text-tertiary)]">
                        {selectedContactIds.size} sélectionné
                        {selectedContactIds.size > 1 ? 's' : ''}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => setSelectedJobTitles(new Set())}
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${selectedJobTitles.size === 0 ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}
                    >
                      Tous ({allContactsFromSelected.length})
                    </button>
                    {jobTitles.map((t) => {
                      const active = selectedJobTitles.has(t)
                      const count = allContactsFromSelected.filter((c) => c.job_title === t).length
                      return (
                        <button
                          key={t}
                          onClick={() =>
                            setSelectedJobTitles((prev) => {
                              const next = new Set(prev)
                              if (next.has(t)) next.delete(t)
                              else next.add(t)
                              return next
                            })
                          }
                          className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${active ? 'border-[var(--violet-border)] bg-violet-900/40 text-[var(--violet-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]'}`}
                        >
                          {t} ({count})
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Contact list grouped by company */}
                <div className="max-h-80 overflow-y-auto space-y-3">
                  {companies
                    .filter((c) => selectedCompanyIds.has(c.id))
                    .map((company) => {
                      const companyContacts = filteredContacts.filter((c) =>
                        company.contacts.some((cc) => cc.id === c.id),
                      )
                      if (companyContacts.length === 0) return null

                      return (
                        <div
                          key={company.id}
                          className="rounded-lg border border-[var(--border-color)] overflow-hidden"
                        >
                          <div className="px-3 py-2 bg-[var(--bg-card)]/80 border-b border-[var(--border-color)]">
                            <p className="text-xs font-medium text-[var(--text-primary)]">
                              {company.company_name}
                            </p>
                          </div>
                          <div className="divide-y divide-[var(--border-color)]/50">
                            {companyContacts.map((contact) => {
                              const isSelected = selectedContactIds.has(contact.id)
                              return (
                                <div
                                  key={contact.id}
                                  onClick={() => toggleContact(contact.id)}
                                  className={`flex items-center gap-3 px-3 py-2 cursor-pointer transition-colors hover:bg-[var(--bg-card-hover)] ${isSelected ? 'bg-[var(--indigo-bg)]' : ''}`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={isSelected}
                                    onChange={() => toggleContact(contact.id)}
                                    onClick={(e) => e.stopPropagation()}
                                    className="h-3.5 w-3.5 rounded border-[var(--border-color)] bg-[var(--bg-input)] text-indigo-500"
                                  />
                                  <div className="flex-1 min-w-0">
                                    <p className="text-xs font-medium text-[var(--text-primary)]">
                                      {contact.full_name || '—'}
                                    </p>
                                    {contact.job_title && (
                                      <p className="text-[10px] text-[var(--text-tertiary)]">
                                        {contact.job_title}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex gap-1">
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[9px] border ${contact.email ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)]'}`}
                                    >
                                      {contact.email ? 'Email' : '—'}
                                    </span>
                                    <span
                                      className={`rounded-full px-1.5 py-0.5 text-[9px] border ${contact.linkedin_url ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)]'}`}
                                    >
                                      {contact.linkedin_url ? 'LI' : '—'}
                                    </span>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })}
                </div>

                {/* Navigation */}
                <div className="flex justify-between pt-2 border-t border-[var(--border-color)]">
                  <button
                    onClick={() => setStep(2)}
                    className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    ← Entreprises
                  </button>
                  <button
                    onClick={goToStep4}
                    disabled={selectedContactIds.size === 0}
                    className="rounded-lg bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
                  >
                    Enrichissement ({selectedContactIds.size} contacts) →
                  </button>
                </div>
              </div>
            )}

            {/* ═══ Step 4 — Enrichment ═══ */}
            {step === 4 && (
              <div className="space-y-4">
                <h2 className="text-sm font-semibold text-[var(--indigo-text)] uppercase tracking-wider">
                  Enrichissement des contacts
                </h2>

                {/* Summary */}
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--text-primary)]">
                      {selectedContacts.length}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Contacts sélectionnés</p>
                  </div>
                  <div className="rounded-lg border border-orange-900/50 bg-[var(--orange-bg)] p-3 text-center">
                    <p className="text-lg font-bold text-[var(--orange-text)]">
                      {contactsMissingLinkedin.length}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">LinkedIn manquant</p>
                  </div>
                  <div className="rounded-lg border border-amber-900/50 bg-amber-950/20 p-3 text-center">
                    <p className="text-lg font-bold text-[var(--amber-text)]">
                      {contactsMissingEmail.length}
                    </p>
                    <p className="text-[10px] text-[var(--text-tertiary)]">Email manquant</p>
                  </div>
                </div>

                {/* Enrich button + progress */}
                {contactsNeedingEnrichment.length > 0 && (
                  <div className="space-y-3">
                    <button
                      onClick={enrichAllContacts}
                      disabled={enriching}
                      className="w-full rounded-xl bg-[var(--btn-primary-bg)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition flex items-center justify-center gap-2"
                    >
                      {enriching ? (
                        <>
                          <Spinner /> Enrichissement en cours... ({enrichProgress?.current}/
                          {enrichProgress?.total})
                        </>
                      ) : (
                        `Enrichir ${contactsNeedingEnrichment.length} contact${contactsNeedingEnrichment.length > 1 ? 's' : ''} (LinkedIn → Email)`
                      )}
                    </button>
                    {enrichProgress && (
                      <div className="space-y-2">
                        <div className="h-1.5 rounded-full bg-[var(--bg-input)] overflow-hidden">
                          <div
                            className="h-full bg-violet-500 transition-all duration-300 rounded-full"
                            style={{
                              width: `${(enrichProgress.current / enrichProgress.total) * 100}%`,
                            }}
                          />
                        </div>
                        <div className="flex justify-center gap-4 text-[10px] text-[var(--text-tertiary)]">
                          <span>
                            {enrichProgress.linkedinFound} LinkedIn trouvé
                            {enrichProgress.linkedinFound > 1 ? 's' : ''}
                          </span>
                          <span>
                            {enrichProgress.emailFound} email
                            {enrichProgress.emailFound > 1 ? 's' : ''} trouvé
                            {enrichProgress.emailFound > 1 ? 's' : ''}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {contactsNeedingEnrichment.length === 0 && (
                  <div className="rounded-lg border border-[var(--emerald-border)]/50 bg-[var(--emerald-bg)] px-4 py-3 text-center">
                    <p className="text-xs text-[var(--emerald-text)]">
                      Tous les contacts ont un LinkedIn et un email
                    </p>
                  </div>
                )}

                {/* Contact list with enrichment status */}
                <div className="max-h-64 overflow-y-auto space-y-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2">
                  {selectedContacts.map((contact) => {
                    const enriched = enrichedData[contact.id]
                    const hasLinkedin = !!(contact.linkedin_url || enriched?.linkedin_url)
                    const hasEmail = !!(contact.email || enriched?.email)
                    return (
                      <div
                        key={contact.id}
                        className="flex items-center gap-3 px-3 py-2 rounded-lg"
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-medium text-[var(--text-primary)]">
                            {contact.full_name || '—'}
                          </p>
                          <p className="text-[10px] text-[var(--text-tertiary)]">
                            {contact.companyName}
                            {contact.job_title ? ` · ${contact.job_title}` : ''}
                          </p>
                        </div>
                        <div className="flex gap-1">
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] border ${hasLinkedin ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]' : 'border-[var(--orange-border)] bg-orange-900/20 text-[var(--orange-text)]'}`}
                          >
                            {hasLinkedin ? '✓ LinkedIn' : '✗ LinkedIn'}
                          </span>
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] border ${hasEmail ? 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]' : 'border-[var(--orange-border)] bg-orange-900/20 text-[var(--orange-text)]'}`}
                          >
                            {hasEmail ? '✓ Email' : '✗ Email'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Navigation */}
                <div className="flex justify-between pt-2 border-t border-[var(--border-color)]">
                  <button
                    onClick={() => setStep(3)}
                    className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                  >
                    ← Contacts
                  </button>
                  <button
                    onClick={handleCreate}
                    disabled={submitting || enriching || selectedContactIds.size === 0}
                    className="rounded-lg bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition flex items-center gap-2"
                  >
                    {submitting ? (
                      <>
                        <Spinner /> Création...
                      </>
                    ) : (
                      `Créer la cadence (${selectedContactIds.size} contacts)`
                    )}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Cadences list */}
        {cadences.length === 0 && !creating ? (
          <EmptyState
            icon="cadences"
            title="Aucune cadence créée"
            description="Crée ta première cadence pour commencer la prospection automatisée"
            actionLabel="+ Nouvelle cadence"
            onAction={() => setCreating(true)}
          />
        ) : (
          <div className="space-y-3">
            {cadences.map((c) => {
              const st = statusConfig[c.status] || statusConfig.draft
              return (
                <button
                  key={c.id}
                  onClick={() => router.push(`/cadences/${c.id}`)}
                  className="w-full text-left rounded-2xl border border-[var(--border-color)] shadow-sm shadow-black/20 bg-[var(--bg-card)] backdrop-blur-sm p-4 hover:bg-[var(--bg-card-hover)] hover:border-[var(--border-color-strong)] transition"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-sm font-medium text-[var(--text-primary)]">{c.name}</p>
                      <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
                        {typeLabels[c.type] || c.type} · {c._count.contacts} contact
                        {c._count.contacts > 1 ? 's' : ''} inclus
                        {c.excluded_contacts && c.excluded_contacts.length > 0 && (
                          <span className="text-[var(--orange-text)]">
                            {' '}
                            · {c.excluded_contacts.length} exclu
                            {c.excluded_contacts.length > 1 ? 's' : ''}
                          </span>
                        )}{' '}
                        · {c._count.steps} étape{c._count.steps > 1 ? 's' : ''}
                      </p>
                    </div>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${st.color}`}
                    >
                      {st.label}
                    </span>
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </main>
  )
}
