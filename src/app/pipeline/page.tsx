'use client'

import { useState, useEffect, useRef } from 'react'
import toast from 'react-hot-toast'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
  type DragStartEvent,
  type DragEndEvent,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useDroppable } from '@dnd-kit/core'
import DealSlideOver from '@/components/DealSlideOver'
import PageHeader from '@/components/ui/PageHeader'
import Button from '@/components/ui/Button'

// ── Types ────────────────────────────────────────────────────────────────────

interface Stage {
  id: string
  name: string
  order: number
  color: string
  probability: number
}

interface DealLead {
  id: string
  company_name: string
  primary_contact?: { full_name: string | null; email: string | null } | null
}

interface Deal {
  id: string
  name: string
  stage_id: string
  lead: DealLead | null
  amount: number | null
  currency: string
  close_date: string | null
  owner: string | null
  priority: string | null
  next_action: string | null
  next_action_date: string | null
  blocking_status: string | null
  deal_source: string | null
  stage_entered_at: string
  daysInStage: number
  engagementScore: 'cold' | 'hot'
}

// ── DealCard ─────────────────────────────────────────────────────────────────

const engagementConfig: Record<string, { label: string; color: string }> = {
  cold: {
    label: 'Froid',
    color: 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-tertiary)]',
  },
  hot: {
    label: 'Chaud',
    color: 'border-[var(--emerald-border)] bg-[var(--emerald-bg)] text-[var(--emerald-text)]',
  },
}

const sourceLabels: Record<string, string> = {
  linkedin_outbound: 'LinkedIn',
  cold_email: 'Cold Email',
  referral: 'Referral',
  inbound: 'Inbound',
  other: 'Autre',
}

function stageHealthColor(days: number): { dot: string; label: string } {
  if (days <= 5) return { dot: 'bg-emerald-400', label: 'On track' }
  if (days <= 14) return { dot: 'bg-yellow-400', label: 'Ralentit' }
  return { dot: 'bg-red-400', label: 'Bloqué' }
}

function DealCard({
  deal,
  isDragging = false,
  onOpen,
}: {
  deal: Deal
  isDragging?: boolean
  onOpen?: (id: string) => void
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging: isSortableDragging,
  } = useSortable({ id: deal.id })
  const mouseDownPos = useRef({ x: 0, y: 0 })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isSortableDragging ? 0.5 : 1,
  }

  const priorityColors: Record<string, string> = {
    high: 'border-l-red-500',
    medium: 'border-l-yellow-500',
    low: 'border-l-gray-600',
  }

  const health = stageHealthColor(deal.daysInStage || 0)
  const engagement = engagementConfig[deal.engagementScore] || engagementConfig.cold
  const hasNoAction = !deal.next_action
  const actionOverdue = deal.next_action_date && new Date(deal.next_action_date) < new Date()

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onMouseDown={(e) => {
        mouseDownPos.current = { x: e.clientX, y: e.clientY }
      }}
      onClick={(e) => {
        const dx = Math.abs(e.clientX - mouseDownPos.current.x)
        const dy = Math.abs(e.clientY - mouseDownPos.current.y)
        if (dx < 5 && dy < 5 && onOpen) onOpen(deal.id)
      }}
      className={`bg-[var(--bg-input)] rounded-lg border border-[var(--border-color)] border-l-2 ${priorityColors[deal.priority || ''] || 'border-l-gray-700'} p-3 cursor-grab active:cursor-grabbing shadow-sm hover:shadow-md transition-shadow ${isDragging ? 'shadow-xl ring-2 ring-indigo-500' : ''}`}
    >
      {/* Header: name + engagement */}
      <div className="flex items-center justify-between mb-1">
        <p className="font-medium text-sm text-[var(--accent-text)] truncate">{deal.name}</p>
        <span
          className={`rounded-full border px-1.5 py-0.5 text-[8px] font-medium shrink-0 ml-1 ${engagement.color}`}
        >
          {engagement.label}
        </span>
      </div>

      {/* Company + contact */}
      {deal.lead && (
        <p className="text-[10px] text-[var(--text-tertiary)] mb-1.5">
          {deal.lead.company_name}
          {deal.lead.primary_contact?.full_name && (
            <span className="text-[var(--text-tertiary)]">
              {' '}
              · {deal.lead.primary_contact.full_name}
            </span>
          )}
        </p>
      )}

      {/* Amount */}
      {deal.amount != null && deal.amount > 0 && (
        <p className="text-sm font-medium text-[var(--text-primary)] mb-1.5">
          {deal.amount.toLocaleString()} {deal.currency}
        </p>
      )}

      {/* Time in stage */}
      <div className="flex items-center gap-1.5 mb-1.5">
        <span className={`w-1.5 h-1.5 rounded-full ${health.dot}`} />
        <span className="text-[9px] text-[var(--text-tertiary)]">
          {deal.daysInStage}j dans cette phase
        </span>
      </div>

      {/* Next action */}
      {deal.next_action ? (
        <div
          className={`rounded px-2 py-1 text-[9px] mb-1.5 ${actionOverdue ? 'bg-[var(--red-bg)] border border-[var(--red-border)]/40 text-[var(--red-text)]' : 'bg-[var(--bg-card)] border border-[var(--border-color)]/40 text-[var(--text-secondary)]'}`}
        >
          {deal.next_action}
          {deal.next_action_date && (
            <span className="ml-1 text-[var(--text-tertiary)]">
              ·{' '}
              {new Date(deal.next_action_date).toLocaleDateString('fr-CH', {
                day: '2-digit',
                month: '2-digit',
              })}
            </span>
          )}
        </div>
      ) : (
        <div className="rounded px-2 py-1 text-[9px] mb-1.5 bg-orange-900/20 border border-[var(--orange-border)]/40 text-[var(--orange-text)]">
          Aucune action planifiée
        </div>
      )}

      {/* Blocking status */}
      {deal.blocking_status && (
        <span
          className={`inline-block rounded-full px-2 py-0.5 text-[8px] font-medium mb-1.5 ${
            deal.blocking_status === 'awaiting_client'
              ? 'border border-[var(--yellow-border)] bg-[var(--yellow-bg)] text-[var(--yellow-text)]'
              : 'border border-[var(--red-border)] bg-[var(--red-bg)] text-[var(--red-text)]'
          }`}
        >
          {deal.blocking_status === 'awaiting_client' ? 'Attente client' : 'Action requise'}
        </span>
      )}

      {/* Footer: source + close date */}
      <div className="flex items-center justify-between mt-1">
        {deal.deal_source && (
          <span className="text-[8px] text-[var(--text-tertiary)] border border-[var(--border-color)]/40 rounded px-1.5 py-0.5">
            {sourceLabels[deal.deal_source] || deal.deal_source}
          </span>
        )}
        {deal.close_date && (
          <span className="text-[9px] text-[var(--text-tertiary)]">
            {new Date(deal.close_date).toLocaleDateString('fr-CH', {
              day: '2-digit',
              month: '2-digit',
            })}
          </span>
        )}
      </div>
    </div>
  )
}

// ── KanbanColumn ─────────────────────────────────────────────────────────────

function KanbanColumn({
  stage,
  deals,
  onAddDeal,
  onOpenDeal,
}: {
  stage: Stage
  deals: Deal[]
  onAddDeal: () => void
  onOpenDeal: (id: string) => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: stage.id })
  const totalAmount = deals.reduce((sum, d) => sum + (d.amount || 0), 0)

  return (
    <div className="flex flex-col w-72 flex-shrink-0">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className="w-3 h-3 rounded-full" style={{ backgroundColor: stage.color }} />
          <span className="font-medium text-sm text-[var(--text-primary)]">{stage.name}</span>
          <span className="bg-[var(--bg-input)] border border-[var(--border-color)] text-[var(--text-secondary)] text-[10px] px-1.5 py-0.5 rounded-full">
            {deals.length}
          </span>
        </div>
        {totalAmount > 0 && (
          <span className="text-[10px] text-[var(--text-tertiary)]">
            {totalAmount.toLocaleString()} CHF
          </span>
        )}
      </div>

      <div
        ref={setNodeRef}
        className={`flex-1 min-h-[100px] rounded-lg p-2 space-y-2 transition-colors ${isOver ? 'bg-[var(--indigo-bg)] ring-2 ring-indigo-500/50' : 'bg-[var(--bg-card)]'}`}
      >
        <SortableContext items={deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
          {deals.map((deal) => (
            <DealCard key={deal.id} deal={deal} onOpen={onOpenDeal} />
          ))}
        </SortableContext>

        <button
          onClick={onAddDeal}
          className="w-full py-2 text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] hover:bg-[var(--bg-card-hover)] rounded-lg transition text-left px-3"
        >
          + Ajouter
        </button>
      </div>

      {totalAmount > 0 && stage.probability > 0 && (
        <p className="mt-2 text-[10px] text-[var(--text-tertiary)] px-1">
          {Math.round((totalAmount * stage.probability) / 100).toLocaleString()} CHF pondéré (
          {stage.probability}%)
        </p>
      )}
    </div>
  )
}

// ── CreateDealModal ──────────────────────────────────────────────────────────

function CreateDealModal({
  stages,
  defaultStageId,
  companyPrefix,
  onClose,
  onCreated,
}: {
  stages: Stage[]
  defaultStageId?: string
  companyPrefix?: string
  onClose: () => void
  onCreated: () => void
}) {
  const [form, setForm] = useState({
    name: '',
    stageId: defaultStageId || stages[0]?.id || '',
    leadId: '',
    amount: '',
    currency: 'CHF',
    closeDate: new Date(Date.now() + 30 * 86400000).toISOString().split('T')[0],
    owner: '',
    priority: '',
    notes: '',
    dealSource: '',
    nextAction: '',
    nextActionDate: '',
  })
  const [leads, setLeads] = useState<{ id: string; company_name: string }[]>([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    fetch('/api/crm/companies-list')
      .then((r) => r.json())
      .then((d) => setLeads(d.leads || []))
      .catch(() => {})
  }, [])

  async function handleSubmit() {
    if (!form.name.trim()) return
    setSaving(true)
    try {
      const res = await fetch('/api/deals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          amount: form.amount ? parseFloat(form.amount) : null,
          nextActionDate: form.nextActionDate || null,
        }),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Transaction créée')
        onCreated()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-5 border-b border-[var(--border-color)]">
          <h2 className="text-sm font-semibold font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Créer une transaction
          </h2>
          <button
            onClick={onClose}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ✕
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">
              Nom de la transaction <span className="text-[var(--red-text)]">*</span>
            </label>
            <input
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder={
                companyPrefix ? `${companyPrefix} — Nom entreprise` : 'Nom de la transaction'
              }
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
              autoFocus
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Entreprise</label>
            <select
              value={form.leadId}
              onChange={(e) => {
                const lead = leads.find((l) => l.id === e.target.value)
                setForm((p) => ({
                  ...p,
                  leadId: e.target.value,
                  name: lead ? `${companyPrefix || 'Deal'} — ${lead.company_name}` : p.name,
                }))
              }}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
            >
              <option value="">— Aucune —</option>
              {leads.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.company_name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">
              Phase <span className="text-[var(--red-text)]">*</span>
            </label>
            <select
              value={form.stageId}
              onChange={(e) => setForm((p) => ({ ...p, stageId: e.target.value }))}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
            >
              {stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Montant</label>
            <div className="flex gap-2">
              <input
                type="number"
                value={form.amount}
                onChange={(e) => setForm((p) => ({ ...p, amount: e.target.value }))}
                placeholder="0"
                className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
              />
              <select
                value={form.currency}
                onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none"
              >
                <option>CHF</option>
                <option>EUR</option>
                <option>USD</option>
              </select>
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Date de fermeture</label>
            <input
              type="date"
              value={form.closeDate}
              onChange={(e) => setForm((p) => ({ ...p, closeDate: e.target.value }))}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Propriétaire</label>
            <input
              value={form.owner}
              onChange={(e) => setForm((p) => ({ ...p, owner: e.target.value }))}
              placeholder="Nom du responsable"
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Priorité</label>
            <select
              value={form.priority}
              onChange={(e) => setForm((p) => ({ ...p, priority: e.target.value }))}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
            >
              <option value="">—</option>
              <option value="low">Faible</option>
              <option value="medium">Moyen</option>
              <option value="high">Élevé</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Source du deal</label>
            <select
              value={form.dealSource}
              onChange={(e) => setForm((p) => ({ ...p, dealSource: e.target.value }))}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
            >
              <option value="">—</option>
              <option value="linkedin_outbound">LinkedIn Outbound</option>
              <option value="cold_email">Cold Email</option>
              <option value="referral">Referral</option>
              <option value="inbound">Inbound</option>
              <option value="other">Autre</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Prochaine action</label>
            <div className="flex gap-2">
              <input
                value={form.nextAction}
                onChange={(e) => setForm((p) => ({ ...p, nextAction: e.target.value }))}
                placeholder="Ex: Envoyer la proposition"
                className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
              />
              <input
                type="date"
                value={form.nextActionDate}
                onChange={(e) => setForm((p) => ({ ...p, nextActionDate: e.target.value }))}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Notes</label>
            <textarea
              value={form.notes}
              onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
              rows={3}
              placeholder="Notes..."
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)] resize-none"
            />
          </div>
        </div>
        <div className="flex gap-3 p-5 border-t border-[var(--border-color)]">
          <button
            onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--border-color)] py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            Annuler
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving || !form.name.trim()}
            className="flex-1 rounded-lg bg-[var(--btn-secondary-bg)] py-2 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
          >
            {saving ? 'Création...' : 'Créer la transaction'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── AddStageModal ────────────────────────────────────────────────────────────

function AddStageModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState('#6366f1')
  const [probability, setProbability] = useState(50)
  const [saving, setSaving] = useState(false)

  const colors = [
    '#6366f1',
    '#3b82f6',
    '#f59e0b',
    '#f97316',
    '#8b5cf6',
    '#10b981',
    '#ef4444',
    '#ec4899',
    '#14b8a6',
  ]

  async function handleCreate() {
    if (!name.trim()) return
    setSaving(true)
    try {
      await fetch('/api/pipeline-stages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, color, probability }),
      })
      toast.success('Colonne ajoutée')
      onCreated()
    } catch {
      toast.error('Erreur')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-xl w-full max-w-sm mx-4 p-5 space-y-4">
        <h2 className="text-sm font-semibold font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
          Nouvelle colonne
        </h2>
        <div className="space-y-1">
          <label className="text-xs text-[var(--text-secondary)]">
            Nom <span className="text-[var(--red-text)]">*</span>
          </label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ex: Négociation"
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--focus-border)]"
            autoFocus
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-[var(--text-secondary)]">Couleur</label>
          <div className="flex gap-2 mt-1">
            {colors.map((c) => (
              <button
                key={c}
                onClick={() => setColor(c)}
                className={`w-7 h-7 rounded-full transition-transform ${color === c ? 'scale-125 ring-2 ring-offset-1 ring-offset-gray-900 ring-gray-400' : ''}`}
                style={{ backgroundColor: c }}
              />
            ))}
          </div>
        </div>
        <div className="space-y-1">
          <label className="text-xs text-[var(--text-secondary)]">
            Probabilité de closing : {probability}%
          </label>
          <input
            type="range"
            min="0"
            max="100"
            value={probability}
            onChange={(e) => setProbability(parseInt(e.target.value))}
            className="w-full"
          />
        </div>
        <div className="flex gap-3 pt-2">
          <button
            onClick={onClose}
            className="flex-1 rounded-lg border border-[var(--border-color)] py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            Annuler
          </button>
          <button
            onClick={handleCreate}
            disabled={!name.trim() || saving}
            className="flex-1 rounded-lg bg-[var(--btn-secondary-bg)] py-2 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
          >
            {saving ? 'Création...' : 'Créer'}
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function PipelineCrmPage() {
  const [stages, setStages] = useState<Stage[]>([])
  const [deals, setDeals] = useState<Deal[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [showCreateDeal, setShowCreateDeal] = useState(false)
  const [showAddStage, setShowAddStage] = useState(false)
  const [defaultStageId, setDefaultStageId] = useState<string | undefined>()
  const [selectedDealId, setSelectedDealId] = useState<string | null>(null)
  const [profileName, setProfileName] = useState('')

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }))

  useEffect(() => {
    fetchStages()
    fetchDeals()
    fetch('/api/sender-profile')
      .then((r) => r.json())
      .then((d) => {
        if (d.company_name) setProfileName(d.company_name)
      })
      .catch(() => {})
  }, [])

  async function fetchStages() {
    const res = await fetch('/api/pipeline-stages')
    const data = await res.json()
    setStages(data.stages || [])
  }

  async function fetchDeals() {
    const res = await fetch('/api/deals')
    const data = await res.json()
    setDeals(data.deals || [])
  }

  function handleDragStart(event: DragStartEvent) {
    setActiveId(event.active.id as string)
  }

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    setActiveId(null)
    if (!over) return

    const dealId = active.id as string
    const newStageId = over.id as string

    const deal = deals.find((d) => d.id === dealId)
    if (!deal || deal.stage_id === newStageId) return

    // Check if dropping on a stage column (not another card)
    const isStage = stages.some((s) => s.id === newStageId)
    if (!isStage) return

    setDeals((prev) => prev.map((d) => (d.id === dealId ? { ...d, stage_id: newStageId } : d)))

    await fetch(`/api/deals/${dealId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stageId: newStageId }),
    })
  }

  const activeDeal = deals.find((d) => d.id === activeId)

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex flex-col">
      <PageHeader
        title="Pipeline"
        subtitle={`${deals.length} transaction${deals.length > 1 ? 's' : ''}`}
      >
        <Button variant="secondary" onClick={() => setShowAddStage(true)}>
          + Colonne
        </Button>
        <Button
          onClick={() => {
            setDefaultStageId(stages[0]?.id)
            setShowCreateDeal(true)
          }}
        >
          + Transaction
        </Button>
      </PageHeader>

      {/* Empty state */}
      {stages.length === 0 && deals.length === 0 && (
        <div className="flex-1 flex items-center justify-center p-16">
          <div className="text-center space-y-3">
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 mb-5 inline-block">
              <svg
                className="w-10 h-10 text-[var(--text-tertiary)]"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M9 4.5v15m6-15v15m-10.875 0h15.75c.621 0 1.125-.504 1.125-1.125V5.625c0-.621-.504-1.125-1.125-1.125H4.125C3.504 4.5 3 5.004 3 5.625v12.75c0 .621.504 1.125 1.125 1.125z"
                />
              </svg>
            </div>
            <h3 className="text-sm font-medium text-[var(--text-content)]">Aucune transaction</h3>
            <p className="text-xs text-[var(--text-tertiary)] max-w-[320px]">
              Créez votre première colonne et ajoutez des transactions pour suivre votre pipeline
              commercial.
            </p>
            <div className="flex gap-2 justify-center mt-4">
              <button
                onClick={() => setShowAddStage(true)}
                className="rounded-lg border border-[var(--border-color)] px-4 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                + Colonne
              </button>
              <button
                onClick={() => {
                  setDefaultStageId(stages[0]?.id)
                  setShowCreateDeal(true)
                }}
                className="rounded-2xl bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] transition"
              >
                + Transaction
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Kanban */}
      {stages.length > 0 && (
        <div className="flex-1 overflow-x-auto px-8 py-6">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCorners}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
          >
            <div className="flex gap-4 min-w-max">
              {stages
                .sort((a, b) => a.order - b.order)
                .map((stage) => {
                  const stageDeals = deals.filter((d) => d.stage_id === stage.id)
                  return (
                    <KanbanColumn
                      key={stage.id}
                      stage={stage}
                      deals={stageDeals}
                      onAddDeal={() => {
                        setDefaultStageId(stage.id)
                        setShowCreateDeal(true)
                      }}
                      onOpenDeal={setSelectedDealId}
                    />
                  )
                })}
            </div>
            <DragOverlay>{activeDeal && <DealCard deal={activeDeal} isDragging />}</DragOverlay>
          </DndContext>
        </div>
      )}

      {showCreateDeal && (
        <CreateDealModal
          stages={stages}
          defaultStageId={defaultStageId}
          companyPrefix={profileName}
          onClose={() => setShowCreateDeal(false)}
          onCreated={() => {
            fetchDeals()
            setShowCreateDeal(false)
          }}
        />
      )}
      {showAddStage && (
        <AddStageModal
          onClose={() => setShowAddStage(false)}
          onCreated={() => {
            fetchStages()
            setShowAddStage(false)
          }}
        />
      )}

      {selectedDealId && (
        <DealSlideOver
          dealId={selectedDealId}
          stages={stages}
          onClose={() => setSelectedDealId(null)}
          onUpdated={fetchDeals}
        />
      )}
    </main>
  )
}
