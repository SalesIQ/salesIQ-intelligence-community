'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'
import Button from '@/components/ui/Button'
import EmptyState from '@/components/ui/EmptyState'
import type { SignalRuleItem, SignalRuleTemplate } from './types'
import { getSignalTypeConfig } from './types'

interface Props {
  initialRules: SignalRuleItem[]
  templates: SignalRuleTemplate[]
}

const FREQUENCY_LABELS: Record<string, string> = {
  EVERY_6H: 'Toutes les 6h',
  DAILY: 'Quotidien',
  WEEKLY: 'Hebdomadaire',
}

const MODE_LABELS: Record<string, string> = {
  SURVEILLANCE: 'Surveillance',
  DISCOVERY: 'Découverte',
}

// Sectors list — aligned with GlobalCompany.industry normalized values
const SECTOR_OPTIONS = [
  { value: 'manufacturing', label: 'Industrie / Manufacturing' },
  { value: 'software', label: 'Logiciel / SaaS' },
  { value: 'services', label: 'Services' },
  { value: 'retail', label: 'Commerce / Retail' },
  { value: 'finance', label: 'Finance' },
  { value: 'healthcare', label: 'Santé' },
  { value: 'construction', label: 'Construction / BTP' },
  { value: 'energy', label: 'Énergie' },
  { value: 'transport', label: 'Transport / Logistique' },
  { value: 'hospitality', label: 'Hôtellerie / Restauration' },
  { value: 'education', label: 'Éducation' },
  { value: 'media', label: 'Média / Communication' },
]

export default function RulesTab({ initialRules, templates }: Props) {
  const [rules, setRules] = useState<SignalRuleItem[]>(initialRules)
  const [showTemplatePicker, setShowTemplatePicker] = useState(false)
  const [showCustomEditor, setShowCustomEditor] = useState(false)

  async function refetchRules() {
    try {
      const res = await fetch('/api/signals/rules')
      const data = await res.json()
      if (data.success) setRules(data.rules)
    } catch {
      /* silent */
    }
  }

  async function toggleActive(rule: SignalRuleItem) {
    const newActive = !rule.isActive
    // Optimistic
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

  async function activateTemplate(template: SignalRuleTemplate) {
    try {
      const res = await fetch('/api/signals/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: template.id }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success(`Règle "${template.name}" activée`)
        setShowTemplatePicker(false)
        await refetchRules()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  async function createCustomRule(payload: {
    name: string
    keywords: string[]
    geo: string[]
    sectors: string[]
    scoreWeight: number
  }) {
    try {
      const res = await fetch('/api/signals/rules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: payload.name,
          signalType: 'CUSTOM',
          sourceType: 'GOOGLE_NEWS_RSS',
          mode: 'DISCOVERY',
          parameters: {
            keywords: payload.keywords,
            geo: payload.geo,
            sectors: payload.sectors,
          },
          icpFilter: payload.sectors.length > 0 ? { sectors: payload.sectors } : undefined,
          scoreWeight: payload.scoreWeight,
          frequency: 'DAILY',
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Règle custom créée')
        setShowCustomEditor(false)
        await refetchRules()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    }
  }

  const hasCustomRule = rules.some((r) => r.signalType === 'CUSTOM' && r.isActive)

  return (
    <div className="space-y-4">
      {/* Header actions */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {rules.length} règle{rules.length !== 1 ? 's' : ''}
          </h2>
          <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
            {rules.filter((r) => r.isActive).length} active
            {rules.filter((r) => r.isActive).length !== 1 ? 's' : ''}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setShowCustomEditor(true)}>
            + Règle custom
          </Button>
          <Button variant="primary" onClick={() => setShowTemplatePicker(true)}>
            + Activer un template
          </Button>
        </div>
      </div>

      {/* Rules list */}
      {rules.length === 0 ? (
        <EmptyState
          icon="signals"
          title="Aucune règle"
          description="Active un template pré-configuré ou crée une règle custom pour commencer à détecter des signaux."
          actionLabel="Activer un template"
          onAction={() => setShowTemplatePicker(true)}
        />
      ) : (
        <div className="space-y-2">
          {rules.map((rule) => (
            <RuleCard key={rule.id} rule={rule} onToggle={toggleActive} onDelete={deleteRule} />
          ))}
        </div>
      )}

      {/* Template picker modal */}
      {showTemplatePicker && (
        <TemplatePickerModal
          templates={templates}
          existingRuleTypes={new Set(rules.filter((r) => r.isActive).map((r) => r.signalType))}
          onClose={() => setShowTemplatePicker(false)}
          onSelect={activateTemplate}
        />
      )}

      {/* Custom rule editor modal */}
      {showCustomEditor && (
        <CustomRuleEditor
          hasExistingCustom={hasCustomRule}
          onClose={() => setShowCustomEditor(false)}
          onSubmit={createCustomRule}
        />
      )}
    </div>
  )
}

// ── RuleCard ─────────────────────────────────────────────────────────────────

function RuleCard({
  rule,
  onToggle,
  onDelete,
}: {
  rule: SignalRuleItem
  onToggle: (rule: SignalRuleItem) => void
  onDelete: (rule: SignalRuleItem) => void
}) {
  const typeConfig = getSignalTypeConfig(rule.signalType)

  return (
    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span
              className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium ${typeConfig.color}`}
            >
              {typeConfig.label}
            </span>
            <span className="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-card-header)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
              {MODE_LABELS[rule.mode] || rule.mode}
            </span>
            <span className="inline-flex items-center rounded-md border border-[var(--border-color)] bg-[var(--bg-card-header)] px-2 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
              {FREQUENCY_LABELS[rule.frequency] || rule.frequency}
            </span>
            <span className="text-[10px] text-[var(--text-tertiary)]">+{rule.scoreWeight} pts</span>
          </div>
          <h3 className="text-sm font-medium text-[var(--text-primary)]">{rule.name}</h3>
          {rule.description && (
            <p className="text-xs text-[var(--text-tertiary)] mt-1 line-clamp-2">
              {rule.description}
            </p>
          )}
          {rule._count && rule._count.detectedSignals > 0 && (
            <p className="text-[11px] text-[var(--text-tertiary)] mt-2">
              {rule._count.detectedSignals} signaux détectés
            </p>
          )}
        </div>

        <div className="flex flex-col gap-1.5 shrink-0">
          <Button variant={rule.isActive ? 'secondary' : 'primary'} onClick={() => onToggle(rule)}>
            {rule.isActive ? 'Désactiver' : 'Activer'}
          </Button>
          <Button variant="danger" onClick={() => onDelete(rule)}>
            Supprimer
          </Button>
        </div>
      </div>
    </div>
  )
}

// ── TemplatePickerModal ──────────────────────────────────────────────────────

function TemplatePickerModal({
  templates,
  existingRuleTypes,
  onClose,
  onSelect,
}: {
  templates: SignalRuleTemplate[]
  existingRuleTypes: Set<string>
  onClose: () => void
  onSelect: (template: SignalRuleTemplate) => void
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[85vh] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-page)] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Templates disponibles
          </h2>
          <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
            Activez un template en un clic. Vous pourrez le personnaliser ensuite.
          </p>
        </div>

        <div className="overflow-y-auto px-6 py-4 flex-1 space-y-2">
          {templates.map((template) => {
            const typeConfig = getSignalTypeConfig(template.signalType)
            const alreadyActive =
              existingRuleTypes.has(template.signalType) && template.signalType !== 'CUSTOM'

            return (
              <div
                key={template.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1.5 flex-wrap">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] font-medium ${typeConfig.color}`}
                      >
                        {typeConfig.label}
                      </span>
                      <span className="text-[10px] text-[var(--text-tertiary)]">
                        +{template.scoreWeight} pts
                      </span>
                      <span className="text-[10px] text-[var(--text-tertiary)]">
                        {FREQUENCY_LABELS[template.frequency] || template.frequency}
                      </span>
                    </div>
                    <h3 className="text-sm font-medium text-[var(--text-primary)]">
                      {template.name}
                    </h3>
                    <p className="text-xs text-[var(--text-tertiary)] mt-1">
                      {template.description}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {alreadyActive ? (
                      <span className="text-[11px] text-[var(--emerald-text)]">Déjà active</span>
                    ) : (
                      <Button variant="primary" onClick={() => onSelect(template)}>
                        Activer
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        <div className="px-6 py-3 border-t border-[var(--border-color)] flex justify-end">
          <Button variant="secondary" onClick={onClose}>
            Fermer
          </Button>
        </div>
      </div>
    </div>
  )
}

// ── CustomRuleEditor ─────────────────────────────────────────────────────────

function CustomRuleEditor({
  hasExistingCustom,
  onClose,
  onSubmit,
}: {
  hasExistingCustom: boolean
  onClose: () => void
  onSubmit: (payload: {
    name: string
    keywords: string[]
    geo: string[]
    sectors: string[]
    scoreWeight: number
  }) => void
}) {
  const [name, setName] = useState('')
  const [keywordsInput, setKeywordsInput] = useState('')
  const [geo, setGeo] = useState<string[]>(['CH'])
  const [sectors, setSectors] = useState<string[]>([])
  const [scoreWeight, setScoreWeight] = useState(25)
  const [submitting, setSubmitting] = useState(false)

  function toggleGeo(code: string) {
    setGeo((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
  }

  function toggleSector(value: string) {
    setSectors((prev) =>
      prev.includes(value) ? prev.filter((s) => s !== value) : [...prev, value],
    )
  }

  async function handleSubmit() {
    if (!name.trim()) {
      toast.error('Nom requis')
      return
    }
    const keywords = keywordsInput
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean)
    if (keywords.length === 0) {
      toast.error('Au moins un mot-clé requis')
      return
    }
    if (geo.length === 0) {
      toast.error('Au moins une géographie requise')
      return
    }
    setSubmitting(true)
    await onSubmit({ name: name.trim(), keywords, geo, sectors, scoreWeight })
    setSubmitting(false)
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] rounded-2xl border border-[var(--border-color)] bg-[var(--bg-page)] shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">
            Nouvelle règle custom
          </h2>
          <p className="text-xs text-[var(--text-tertiary)] mt-0.5">
            Définissez vos propres mots-clés de surveillance.
          </p>
        </div>

        <div className="overflow-y-auto px-6 py-4 flex-1 space-y-4">
          {hasExistingCustom && (
            <div className="rounded-lg border border-[var(--yellow-border)] bg-[var(--yellow-bg)] px-3 py-2 text-xs text-[var(--yellow-text)]">
              Vous avez déjà une règle custom active. Une seule règle custom est autorisée par
              workspace — supprimez ou désactivez l&apos;existante d&apos;abord.
            </div>
          )}

          {/* Name */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] mb-1 block">
              Nom de la règle
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Cyberattaques PME"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
            />
          </div>

          {/* Keywords */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] mb-1 block">
              Mots-clés (séparés par des virgules)
            </label>
            <textarea
              value={keywordsInput}
              onChange={(e) => setKeywordsInput(e.target.value)}
              rows={2}
              placeholder="cyberattaque, data breach, ransomware"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-1 focus:ring-orange-600"
            />
          </div>

          {/* Geo */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] mb-1 block">
              Géographie
            </label>
            <div className="flex flex-wrap gap-2">
              {[
                { code: 'CH', label: 'Suisse' },
                { code: 'FR_COUNTRY', label: 'France' },
                { code: 'VD', label: 'Vaud' },
                { code: 'GE', label: 'Genève' },
                { code: 'ZH', label: 'Zurich' },
                { code: 'IDF', label: 'Île-de-France' },
                { code: 'ARA', label: 'Auvergne-Rhône-Alpes' },
              ].map((g) => {
                const selected = geo.includes(g.code)
                return (
                  <button
                    key={g.code}
                    type="button"
                    onClick={() => toggleGeo(g.code)}
                    className={`inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                      selected
                        ? 'border-orange-600 bg-[var(--orange-bg)] text-[var(--orange-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {g.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Sectors */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] mb-1 block">
              Secteurs (optionnel — pour filtrer par industrie)
            </label>
            <div className="flex flex-wrap gap-2">
              {SECTOR_OPTIONS.map((s) => {
                const selected = sectors.includes(s.value)
                return (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => toggleSector(s.value)}
                    className={`inline-flex items-center rounded-md border px-2.5 py-1 text-[11px] font-medium transition ${
                      selected
                        ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]'
                        : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {s.label}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Score weight */}
          <div>
            <label className="text-xs font-medium text-[var(--text-secondary)] mb-1 block">
              Poids du signal ({scoreWeight} points)
            </label>
            <input
              type="range"
              min={1}
              max={100}
              value={scoreWeight}
              onChange={(e) => setScoreWeight(parseInt(e.target.value, 10))}
              className="w-full accent-orange-600"
            />
            <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
              Plus c&apos;est élevé, plus le signal fait monter l&apos;intent score de
              l&apos;entreprise.
            </p>
          </div>
        </div>

        <div className="px-6 py-3 border-t border-[var(--border-color)] flex justify-between">
          <Button variant="ghost" onClick={onClose}>
            Annuler
          </Button>
          <Button
            variant="primary"
            disabled={submitting || hasExistingCustom}
            onClick={handleSubmit}
          >
            {submitting ? 'Création...' : 'Créer la règle'}
          </Button>
        </div>
      </div>
    </div>
  )
}
