'use client'

import { useState, useRef, useEffect } from 'react'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import type { SignalRuleItem } from './types'
import { searchCpvCodes, type CpvCode } from '@/lib/tenders/cpv-codes'

interface Props {
  initialRules: SignalRuleItem[]
}

const COUNTRY_OPTIONS = [
  { code: 'CH', label: 'Suisse' },
  { code: 'FR', label: 'France' },
]

const REGION_OPTIONS: Record<string, { code: string; label: string }[]> = {
  CH: [
    { code: 'ZH', label: 'Zürich' },
    { code: 'BE', label: 'Berne' },
    { code: 'LU', label: 'Lucerne' },
    { code: 'UR', label: 'Uri' },
    { code: 'SZ', label: 'Schwyz' },
    { code: 'OW', label: 'Obwald' },
    { code: 'NW', label: 'Nidwald' },
    { code: 'GL', label: 'Glaris' },
    { code: 'ZG', label: 'Zoug' },
    { code: 'FR', label: 'Fribourg' },
    { code: 'SO', label: 'Soleure' },
    { code: 'BS', label: 'Bâle-Ville' },
    { code: 'BL', label: 'Bâle-Campagne' },
    { code: 'SH', label: 'Schaffhouse' },
    { code: 'AR', label: 'Appenzell Rhodes-Ext.' },
    { code: 'AI', label: 'Appenzell Rhodes-Int.' },
    { code: 'SG', label: 'Saint-Gall' },
    { code: 'GR', label: 'Grisons' },
    { code: 'AG', label: 'Argovie' },
    { code: 'TG', label: 'Thurgovie' },
    { code: 'TI', label: 'Tessin' },
    { code: 'VD', label: 'Vaud' },
    { code: 'VS', label: 'Valais' },
    { code: 'NE', label: 'Neuchâtel' },
    { code: 'GE', label: 'Genève' },
    { code: 'JU', label: 'Jura' },
  ],
  FR: [
    { code: 'IDF', label: 'Île-de-France' },
    { code: 'ARA', label: 'Auvergne-Rhône-Alpes' },
    { code: 'PAC', label: "Provence-Alpes-Côte d'Azur" },
    { code: 'OCC', label: 'Occitanie' },
    { code: 'NAQ', label: 'Nouvelle-Aquitaine' },
    { code: 'HDF', label: 'Hauts-de-France' },
    { code: 'GES', label: 'Grand Est' },
    { code: 'BRE', label: 'Bretagne' },
    { code: 'PDL', label: 'Pays de la Loire' },
    { code: 'NOR', label: 'Normandie' },
    { code: 'BFC', label: 'Bourgogne-Franche-Comté' },
    { code: 'CVL', label: 'Centre-Val de Loire' },
    { code: 'COR', label: 'Corse' },
  ],
}

export default function TenderRulesTab({ initialRules }: Props) {
  const [rules, setRules] = useState<SignalRuleItem[]>(initialRules)
  const [showEditor, setShowEditor] = useState(false)

  async function refetchRules() {
    try {
      const res = await fetch('/api/signals/rules')
      const data = await res.json()
      if (data.success) {
        setRules(data.rules.filter((r: SignalRuleItem) => r.sourceType === 'TENDER_API'))
      }
    } catch {
      /* silent */
    }
  }

  async function toggleActive(rule: SignalRuleItem) {
    const newActive = !rule.isActive
    setRules((prev) => prev.map((r) => (r.id === rule.id ? { ...r, isActive: newActive } : r)))
    try {
      const res = await fetch(`/api/signals/rules/${rule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: newActive }),
      })
      const data = await res.json()
      if (!data.success) {
        toast.error(data.error || 'Erreur')
        await refetchRules()
      }
    } catch {
      toast.error('Erreur réseau')
      await refetchRules()
    }
  }

  async function deleteRule(rule: SignalRuleItem) {
    if (!confirm(`Supprimer la règle "${rule.name}" ?`)) return
    try {
      const res = await fetch(`/api/signals/rules/${rule.id}`, { method: 'DELETE' })
      const data = await res.json()
      if (data.success) {
        setRules((prev) => prev.filter((r) => r.id !== rule.id))
        toast.success('Règle supprimée')
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  async function createRule(payload: TenderRulePayload) {
    try {
      const res = await fetch('/api/signals/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payload.name,
          signalType: 'PUBLIC_TENDER',
          sourceType: 'TENDER_API',
          mode: 'DISCOVERY',
          parameters: {
            countries: payload.countries,
            cantons: payload.regions.length > 0 ? payload.regions : undefined,
            cpvPrefixes: payload.cpvCodes,
            keywords: payload.keywords,
            budgetMin: payload.budgetMin || undefined,
          },
          scoreWeight: 35,
          frequency: 'DAILY',
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Règle créée')
        setShowEditor(false)
        await refetchRules()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--text-tertiary)]">
          {rules.length} règle{rules.length > 1 ? 's' : ''} configurée{rules.length > 1 ? 's' : ''}
        </p>
        <Button variant="primary" onClick={() => setShowEditor(true)}>
          + Nouvelle règle
        </Button>
      </div>

      {rules.length === 0 ? (
        <EmptyState
          icon="signals"
          title="Aucune règle d'appels d'offres"
          description="Créez une règle pour recevoir les appels d'offres qui correspondent à votre activité."
        />
      ) : (
        <div className="space-y-2">
          {rules.map((rule) => {
            const params = rule.parameters as Record<string, unknown>
            const keywords = (params.keywords as string[]) || []
            const cpvPrefixes = (params.cpvPrefixes as string[]) || []
            const countries = (params.countries as string[]) || []
            const cantons = (params.cantons as string[]) || []
            const budgetMin = params.budgetMin as number | undefined

            return (
              <div
                key={rule.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <h3 className="text-sm font-medium text-[var(--text-primary)]">
                        {rule.name}
                      </h3>
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${
                          rule.isActive
                            ? 'bg-[var(--emerald-bg)] text-[var(--emerald-text)] border border-[var(--emerald-border)]'
                            : 'bg-[var(--bg-card-header)] text-[var(--text-tertiary)] border border-[var(--border-color)]'
                        }`}
                      >
                        {rule.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {countries.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-card-header)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                        >
                          {c === 'CH' ? '🇨🇭 Suisse' : '🇫🇷 France'}
                        </span>
                      ))}
                      {cantons.map((r) => (
                        <span
                          key={r}
                          className="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-card-header)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                        >
                          {r}
                        </span>
                      ))}
                      {cpvPrefixes.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center rounded-md border border-[var(--blue-border)] bg-[var(--blue-bg)] px-2 py-0.5 text-[10px] font-mono text-[var(--blue-text)]"
                        >
                          CPV {c}
                        </span>
                      ))}
                      {keywords.map((kw) => (
                        <span
                          key={kw}
                          className="inline-flex items-center rounded-md border border-[var(--orange-border)] bg-[var(--orange-bg)] px-2 py-0.5 text-[10px] text-[var(--orange-text)]"
                        >
                          {kw}
                        </span>
                      ))}
                      {budgetMin !== undefined && budgetMin > 0 && (
                        <span className="inline-flex items-center rounded-md border border-[var(--emerald-border)] bg-[var(--emerald-bg)] px-2 py-0.5 text-[10px] text-[var(--emerald-text)]">
                          ≥ {budgetMin.toLocaleString('fr-FR')} €
                        </span>
                      )}
                    </div>

                    {rule._count?.detectedSignals !== undefined && (
                      <p className="text-[10px] text-[var(--text-tertiary)] mt-2">
                        {rule._count.detectedSignals} signal
                        {rule._count.detectedSignals > 1 ? 'x' : ''} détecté
                        {rule._count.detectedSignals > 1 ? 's' : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      onClick={() => toggleActive(rule)}
                      className="rounded-md border border-[var(--border-color)] px-2.5 py-1 text-[10px] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                    >
                      {rule.isActive ? 'Désactiver' : 'Activer'}
                    </button>
                    <button
                      onClick={() => deleteRule(rule)}
                      className="rounded-md border border-[var(--red-border)] px-2.5 py-1 text-[10px] text-[var(--red-text)] hover:bg-[var(--red-bg)] transition"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {showEditor && <TenderRuleEditor onClose={() => setShowEditor(false)} onSave={createRule} />}
    </div>
  )
}

// ── Types ────────────────────────────────────────────────────────────────────

interface TenderRulePayload {
  name: string
  countries: string[]
  regions: string[]
  cpvCodes: string[]
  keywords: string[]
  budgetMin: number | null
}

// ── Editor Modal ─────────────────────────────────────────────────────────────

function TenderRuleEditor({
  onClose,
  onSave,
}: {
  onClose: () => void
  onSave: (payload: TenderRulePayload) => void
}) {
  const [name, setName] = useState('')
  const [countries, setCountries] = useState<string[]>(['CH', 'FR'])
  const [regions, setRegions] = useState<string[]>([])
  const [cpvCodes, setCpvCodes] = useState<CpvCode[]>([])
  const [keywords, setKeywords] = useState('')
  const [budgetMin, setBudgetMin] = useState('')
  const [saving, setSaving] = useState(false)

  // CPV autocomplete state
  const [cpvQuery, setCpvQuery] = useState('')
  const [cpvResults, setCpvResults] = useState<CpvCode[]>([])
  const [showCpvDropdown, setShowCpvDropdown] = useState(false)
  const cpvRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setCpvResults(searchCpvCodes(cpvQuery))
  }, [cpvQuery])

  // Close dropdown on outside click
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (cpvRef.current && !cpvRef.current.contains(e.target as Node)) {
        setShowCpvDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  function toggleCountry(code: string) {
    setCountries((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
    // Remove regions for deselected country
    if (countries.includes(code)) {
      const countryRegions = REGION_OPTIONS[code]?.map((r) => r.code) || []
      setRegions((prev) => prev.filter((r) => !countryRegions.includes(r)))
    }
  }

  function toggleRegion(code: string) {
    setRegions((prev) => (prev.includes(code) ? prev.filter((r) => r !== code) : [...prev, code]))
  }

  function addCpv(cpv: CpvCode) {
    if (!cpvCodes.find((c) => c.code === cpv.code)) {
      setCpvCodes((prev) => [...prev, cpv])
    }
    setCpvQuery('')
    setShowCpvDropdown(false)
  }

  function removeCpv(code: string) {
    setCpvCodes((prev) => prev.filter((c) => c.code !== code))
  }

  function handleSave() {
    if (!name.trim()) {
      toast.error('Donnez un nom à votre règle')
      return
    }
    if (countries.length === 0) {
      toast.error('Sélectionnez au moins un pays')
      return
    }
    const keywordList = keywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
    if (cpvCodes.length === 0 && keywordList.length === 0) {
      toast.error('Ajoutez au moins un code CPV ou un mot-clé')
      return
    }

    setSaving(true)
    onSave({
      name: name.trim(),
      countries,
      regions,
      cpvCodes: cpvCodes.map((c) => c.code),
      keywords: keywordList,
      budgetMin: budgetMin ? parseInt(budgetMin, 10) : null,
    })
  }

  const availableRegions = countries.flatMap((c) => REGION_OPTIONS[c] || [])

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-page)] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Nouvelle règle appels d&apos;offres
          </h2>
          <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
            Définissez vos critères pour recevoir les appels d&apos;offres pertinents.
          </p>
        </div>

        {/* Form */}
        <div className="overflow-y-auto px-6 py-4 flex-1 space-y-5">
          {/* Name */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Nom de la règle
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: IT Services Suisse romande"
              className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
            />
          </div>

          {/* Countries */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)]">Pays</label>
            <div className="flex gap-2 mt-1.5">
              {COUNTRY_OPTIONS.map((c) => {
                const selected = countries.includes(c.code)
                return (
                  <button
                    key={c.code}
                    onClick={() => toggleCountry(c.code)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
                      selected
                        ? 'border-orange-600 bg-[var(--orange-bg)] text-[var(--orange-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {c.code === 'CH' ? '🇨🇭' : '🇫🇷'} {c.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Regions */}
          {availableRegions.length > 0 && (
            <div>
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                Régions{' '}
                <span className="font-normal text-[var(--text-tertiary)]">
                  (optionnel — toutes si vide)
                </span>
              </label>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {availableRegions.map((r) => {
                  const selected = regions.includes(r.code)
                  return (
                    <button
                      key={r.code}
                      onClick={() => toggleRegion(r.code)}
                      className={`rounded-md border px-2 py-1 text-[10px] font-medium transition ${
                        selected
                          ? 'border-orange-600 bg-[var(--orange-bg)] text-[var(--orange-text)]'
                          : 'border-[var(--border-color)] bg-[var(--bg-input)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {r.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* CPV Codes */}
          <div ref={cpvRef}>
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Codes CPV{' '}
              <span className="font-normal text-[var(--text-tertiary)]">
                (tapez un code ou un mot-clé)
              </span>
            </label>

            {/* Selected CPV chips */}
            {cpvCodes.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5 mb-2">
                {cpvCodes.map((cpv) => (
                  <span
                    key={cpv.code}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--blue-border)] bg-[var(--blue-bg)] px-2 py-1 text-[10px] text-[var(--blue-text)]"
                  >
                    <span className="font-mono font-medium">{cpv.code}</span>
                    <span className="text-[var(--blue-text)]/70">—</span>
                    <span className="max-w-[200px] truncate">{cpv.label}</span>
                    <button
                      onClick={() => removeCpv(cpv.code)}
                      className="ml-0.5 hover:text-[var(--red-text)] transition"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}

            {/* CPV search input */}
            <div className="relative">
              <input
                type="text"
                value={cpvQuery}
                onChange={(e) => {
                  setCpvQuery(e.target.value)
                  setShowCpvDropdown(true)
                }}
                onFocus={() => setShowCpvDropdown(true)}
                placeholder="Ex: 72 ou informatique"
                className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
              />

              {/* Dropdown */}
              {showCpvDropdown && cpvResults.length > 0 && (
                <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] shadow-xl">
                  {cpvResults
                    .filter((r) => !cpvCodes.find((c) => c.code === r.code))
                    .map((cpv) => (
                      <button
                        key={cpv.code}
                        onClick={() => addCpv(cpv)}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--bg-card-hover)] transition border-b border-[var(--border-color)]/30 last:border-0"
                      >
                        <span className="font-mono font-medium text-[var(--blue-text)]">
                          {cpv.code}
                        </span>
                        <span className="text-[var(--text-tertiary)] mx-1.5">—</span>
                        <span className="text-[var(--text-content)]">{cpv.label}</span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>

          {/* Keywords */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Mots-clés{' '}
              <span className="font-normal text-[var(--text-tertiary)]">
                (séparés par des virgules)
              </span>
            </label>
            <input
              type="text"
              value={keywords}
              onChange={(e) => setKeywords(e.target.value)}
              placeholder="Ex: logiciel, cloud, cybersécurité"
              className="mt-1 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
            />
          </div>

          {/* Budget min */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)]">
              Budget minimum{' '}
              <span className="font-normal text-[var(--text-tertiary)]">(optionnel)</span>
            </label>
            <div className="relative mt-1">
              <input
                type="number"
                value={budgetMin}
                onChange={(e) => setBudgetMin(e.target.value)}
                placeholder="50000"
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 pr-10 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--text-tertiary)]">
                €
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[var(--border-color)] flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Annuler
          </Button>
          <Button variant="primary" onClick={handleSave} disabled={saving}>
            {saving ? 'Création…' : 'Créer la règle'}
          </Button>
        </div>
      </div>
    </div>
  )
}
