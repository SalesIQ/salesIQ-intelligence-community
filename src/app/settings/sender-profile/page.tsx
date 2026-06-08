'use client'

import { useState, useEffect } from 'react'
import toast from 'react-hot-toast'
import Link from 'next/link'

// ── Types ────────────────────────────────────────────────────────────────────

interface Profile {
  company_name: string
  website: string
  description: string
  value_prop: string
  tone: string
  default_language: string
  signature: string
  avoid_words: string
  prospect_signals: string
}

interface Product {
  id: string
  type: string
  name: string
  description: string | null
  target_audience: string | null
  key_benefits: string | null
  use_cases: string | null
}

const DEFAULT_PROFILE: Profile = {
  company_name: '',
  website: '',
  description: '',
  value_prop: '',
  tone: 'direct',
  default_language: 'FR',
  signature: '',
  avoid_words: '',
  prospect_signals: '',
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function SenderProfilePage() {
  const [tab, setTab] = useState<'profile' | 'products'>('profile')
  const [userRole, setUserRole] = useState<string | null>(null)

  useEffect(() => {
    fetch('/api/user/profile')
      .then((r) => r.json())
      .then((d) => setUserRole(d.user?.role || 'viewer'))
  }, [])

  if (userRole && userRole !== 'admin') {
    return (
      <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)] flex items-center justify-center">
        <div className="text-center">
          <p className="text-sm text-[var(--text-secondary)]">Accès réservé aux administrateurs</p>
          <Link
            href="/settings"
            className="text-xs text-[var(--accent-text)] hover:underline mt-2 inline-block"
          >
            ← Retour aux paramètres
          </Link>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[var(--bg-page)] text-[var(--text-primary)]">
      <div className="border-b border-[var(--border-color)] px-8 py-4">
        <div className="max-w-2xl mx-auto">
          <Link
            href="/settings"
            className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ← Paramètres
          </Link>
          <h1 className="text-xl font-semibold tracking-tight font-[family-name:var(--font-outfit)] mt-1">
            Profil entreprise
          </h1>
          <p className="text-sm text-[var(--text-tertiary)] mt-1">
            Utilisé par l&apos;IA pour personnaliser les messages générés (admin uniquement)
          </p>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-8 py-8">
        <div className="flex gap-0.5 mb-6 border-b border-[var(--border-color)]">
          <button
            onClick={() => setTab('profile')}
            className={`px-4 py-2 text-sm border-b-2 transition ${tab === 'profile' ? 'border-indigo-500 text-[var(--text-primary)]' : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-content)]'}`}
          >
            Mon entreprise
          </button>
          <button
            onClick={() => setTab('products')}
            className={`px-4 py-2 text-sm border-b-2 transition ${tab === 'products' ? 'border-indigo-500 text-[var(--text-primary)]' : 'border-transparent text-[var(--text-tertiary)] hover:text-[var(--text-content)]'}`}
          >
            Mes produits
          </button>
        </div>

        {tab === 'profile' ? <ProfileTab /> : <ProductsTab />}
      </div>
    </main>
  )
}

// ── Profile Tab ──────────────────────────────────────────────────────────────

function ProfileTab() {
  const [profile, setProfile] = useState<Profile>(DEFAULT_PROFILE)
  const [saving, setSaving] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)

  useEffect(() => {
    fetch('/api/sender-profile')
      .then((r) => r.json())
      .then((d) => {
        if (d.profile) {
          const p = d.profile
          setProfile({
            company_name: p.company_name || '',
            website: p.website || '',
            description: p.description || '',
            value_prop: p.value_prop || '',
            tone: p.tone || 'direct',
            default_language: p.default_language || 'FR',
            signature: p.signature || '',
            avoid_words: p.avoid_words || '',
            prospect_signals: p.prospect_signals || '',
          })
        }
      })
      .catch(() => {
        /* use defaults */
      })
  }, [])

  function update(field: keyof Profile, value: string) {
    setProfile((p) => ({ ...p, [field]: value }))
  }

  async function handleSave() {
    setSaving(true)
    try {
      const res = await fetch('/api/sender-profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      })
      if (res.ok) {
        toast.success('Profil sauvegardé')
      } else {
        toast.error('Erreur lors de la sauvegarde')
      }
    } catch {
      toast.error('Erreur réseau')
    }
    setSaving(false)
  }

  async function handleAnalyzeWebsite() {
    if (!profile.website?.trim()) {
      toast.error("Entrez un site web d'abord")
      return
    }
    setAnalyzing(true)
    try {
      const res = await fetch('/api/sender-profile/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ website: profile.website }),
      })
      const data = await res.json()
      if (data.success) {
        setProfile((p) => ({
          ...p,
          company_name: data.company_name || p.company_name,
          description: data.description || p.description,
          value_prop: data.value_prop || p.value_prop,
          prospect_signals: data.prospect_signals
            ? JSON.stringify(data.prospect_signals)
            : p.prospect_signals,
        }))
        toast.success('Profil pré-rempli depuis votre site web')
      } else {
        toast.error(data.error || 'Erreur analyse')
      }
    } catch {
      toast.error('Erreur réseau')
    } finally {
      setAnalyzing(false)
    }
  }

  const tones = [
    { value: 'direct', label: 'Direct', desc: 'Court, percutant, sans détour' },
    { value: 'consultative', label: 'Consultatif', desc: 'Expert, pédagogue' },
    { value: 'warm', label: 'Chaleureux', desc: 'Humain, accessible' },
  ]

  return (
    <div className="space-y-5">
      <Field
        label="Nom de l'entreprise"
        value={profile.company_name}
        onChange={(v) => update('company_name', v)}
        placeholder="Ex: Acme Corp"
      />

      {/* Site web + Analyze button */}
      <div className="space-y-1">
        <label className="text-xs text-[var(--text-secondary)]">Site web</label>
        <div className="flex gap-2">
          <input
            value={profile.website}
            onChange={(e) => update('website', e.target.value)}
            placeholder="https://salesiq.ch"
            className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)]"
          />
          <button
            onClick={handleAnalyzeWebsite}
            disabled={analyzing || !profile.website?.trim()}
            className="shrink-0 rounded-lg border border-[var(--violet-border)] bg-[var(--violet-bg)] px-3 py-2 text-xs text-[var(--violet-text)] hover:bg-violet-900/50 disabled:opacity-50 transition flex items-center gap-1.5"
          >
            {analyzing ? (
              <>
                <svg className="animate-spin h-3 w-3" viewBox="0 0 24 24" fill="none">
                  <circle
                    className="opacity-25"
                    cx="12"
                    cy="12"
                    r="10"
                    stroke="currentColor"
                    strokeWidth="4"
                  />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                </svg>{' '}
                Analyse...
              </>
            ) : (
              'Pré-remplir via le site'
            )}
          </button>
        </div>
        <p className="text-[10px] text-[var(--text-tertiary)]">
          L&apos;IA analyse votre site pour pré-remplir la description et la proposition de valeur
        </p>
      </div>

      <Field
        label="Description de votre entreprise"
        value={profile.description}
        onChange={(v) => update('description', v)}
        placeholder="Nous aidons les entreprises B2B à externaliser leur cycle de vente complet..."
        multiline
        rows={4}
        hint="Écrivez comme si vous expliquiez à un ami. Plus c'est simple, meilleurs seront les messages."
      />
      <Field
        label="Proposition de valeur (1-2 phrases)"
        value={profile.value_prop}
        onChange={(v) => update('value_prop', v)}
        placeholder="Nous remplaçons votre équipe commerciale pour 3x moins cher..."
        multiline
        rows={2}
      />

      <div className="space-y-2">
        <label className="text-xs text-[var(--text-secondary)]">Ton préféré</label>
        <div className="flex gap-2">
          {tones.map((t) => (
            <button
              key={t.value}
              onClick={() => update('tone', t.value)}
              className={`flex-1 rounded-lg border p-3 text-left transition ${profile.tone === t.value ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-content)]'}`}
            >
              <p className="text-xs font-medium">{t.label}</p>
              <p className="text-[10px] text-[var(--text-tertiary)] mt-0.5">{t.desc}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs text-[var(--text-secondary)]">Langue par défaut</label>
        <select
          value={profile.default_language}
          onChange={(e) => update('default_language', e.target.value)}
          className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-content)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)]"
        >
          <option value="FR">Français</option>
          <option value="EN">English</option>
          <option value="DE">Deutsch</option>
        </select>
      </div>

      <Field
        label="Mots et phrases à éviter"
        value={profile.avoid_words}
        onChange={(v) => update('avoid_words', v)}
        placeholder="synergies, disruption, j'espère que vous allez bien"
        hint="Séparés par des virgules"
      />

      {/* Prospect Signals */}
      <SignalsEditor
        signals={profile.prospect_signals}
        onChange={(v) => update('prospect_signals', v)}
      />

      <button
        onClick={handleSave}
        disabled={saving}
        className="w-full rounded-lg bg-[var(--btn-secondary-bg)] py-2.5 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
      >
        {saving ? 'Sauvegarde...' : 'Sauvegarder le profil'}
      </button>
    </div>
  )
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  hint,
  multiline,
  rows,
  mono,
}: {
  label: string
  value: string
  onChange: (v: string) => void
  placeholder?: string
  hint?: string
  multiline?: boolean
  rows?: number
  mono?: boolean
}) {
  const cls = `w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] ${mono ? 'font-mono' : ''}`
  return (
    <div className="space-y-1">
      <label className="text-xs text-[var(--text-secondary)]">{label}</label>
      {multiline ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          rows={rows || 3}
          className={`${cls} resize-none`}
        />
      ) : (
        <input
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={cls}
        />
      )}
      {hint && <p className="text-[10px] text-[var(--text-tertiary)]">{hint}</p>}
    </div>
  )
}

// ── Signals Editor ──────────────────────────────────────────────────────────

interface ProspectSignal {
  type: string
  label: string
  description: string
}

const SIGNAL_TYPES = ['HIRING', 'FUNDRAISING', 'EXPANSION', 'NEWS']

function SignalsEditor({ signals, onChange }: { signals: string; onChange: (v: string) => void }) {
  const parsed: ProspectSignal[] = (() => {
    try {
      return signals ? JSON.parse(signals) : []
    } catch {
      return []
    }
  })()

  function updateSignal(index: number, field: keyof ProspectSignal, value: string) {
    const updated = [...parsed]
    updated[index] = { ...updated[index], [field]: value }
    onChange(JSON.stringify(updated))
  }

  function addSignal() {
    const updated = [...parsed, { type: 'NEWS', label: '', description: '' }]
    onChange(JSON.stringify(updated))
  }

  function removeSignal(index: number) {
    const updated = parsed.filter((_, i) => i !== index)
    onChange(JSON.stringify(updated))
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="text-xs text-[var(--text-secondary)]">Signaux de prospection</label>
        <button
          onClick={addSignal}
          className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
        >
          + Ajouter
        </button>
      </div>
      <p className="text-[10px] text-[var(--text-tertiary)]">
        Signaux que l&apos;IA recherche chez vos prospects. Générés automatiquement via
        l&apos;analyse du site web, modifiables manuellement.
      </p>
      {parsed.length === 0 && (
        <p className="text-xs text-[var(--text-tertiary)] italic py-2">
          Aucun signal configuré. Analysez votre site web ci-dessus pour en générer automatiquement.
        </p>
      )}
      <div className="space-y-2">
        {parsed.map((signal, i) => (
          <div
            key={i}
            className="flex gap-2 items-start rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-3"
          >
            <div className="space-y-1.5 flex-1">
              <div className="flex gap-2">
                <select
                  value={signal.type}
                  onChange={(e) => updateSignal(i, 'type', e.target.value)}
                  className="rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
                >
                  {SIGNAL_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <input
                  value={signal.label}
                  onChange={(e) => updateSignal(i, 'label', e.target.value)}
                  placeholder="Label court (ex: Recrutement commercial)"
                  className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)]"
                />
              </div>
              <input
                value={signal.description}
                onChange={(e) => updateSignal(i, 'description', e.target.value)}
                placeholder="Pourquoi ce signal est pertinent (ex: Entreprises qui recrutent un VP Sales = besoin d'externaliser)"
                className="w-full rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-[11px] text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)]"
              />
            </div>
            <button
              onClick={() => removeSignal(i)}
              className="text-[var(--text-tertiary)] hover:text-[var(--red-text)] transition text-sm mt-1"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

// ── Products Tab ─────────────────────────────────────────────────────────────

function ProductsTab() {
  const [products, setProducts] = useState<Product[]>([])
  const [showForm, setShowForm] = useState(false)
  const [editing, setEditing] = useState<Product | null>(null)

  useEffect(() => {
    fetch('/api/settings/products')
      .then((r) => r.json())
      .then((d) => setProducts(d.products || []))
  }, [])

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[var(--text-tertiary)]">
          L&apos;IA générera des messages centrés sur le produit sélectionné
        </p>
        <button
          onClick={() => {
            setEditing(null)
            setShowForm(true)
          }}
          className="rounded-lg bg-[var(--btn-secondary-bg)] px-3 py-1.5 text-xs text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
        >
          + Ajouter un produit
        </button>
      </div>

      {products.length === 0 ? (
        <div className="text-center py-12 text-[var(--text-tertiary)]">
          <p className="text-sm">Aucun produit configuré</p>
          <p className="text-xs mt-1">
            Ajoutez vos produits pour générer des messages ultra-ciblés
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {products.map((p) => (
            <div
              key={p.id}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-4 flex items-start justify-between"
            >
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--text-primary)]">
                  {p.type === 'service' ? '🎯' : '📦'} {p.name}
                </p>
                {p.description && (
                  <p className="text-xs text-[var(--text-tertiary)] mt-0.5 line-clamp-2">
                    {p.description}
                  </p>
                )}
                {p.target_audience && (
                  <p className="text-[10px] text-[var(--text-tertiary)] mt-1">
                    {p.target_audience}
                  </p>
                )}
              </div>
              <div className="flex gap-2 ml-3 shrink-0">
                <button
                  onClick={() => {
                    setEditing(p)
                    setShowForm(true)
                  }}
                  className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
                >
                  Modifier
                </button>
                <button
                  onClick={async () => {
                    await fetch(`/api/settings/products/${p.id}`, { method: 'DELETE' })
                    setProducts((prev) => prev.filter((pr) => pr.id !== p.id))
                  }}
                  className="text-xs text-red-500 hover:text-[var(--red-text)] transition"
                >
                  Supprimer
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && (
        <ProductFormModal
          product={editing}
          onClose={() => setShowForm(false)}
          onSaved={(product) => {
            if (editing) setProducts((prev) => prev.map((p) => (p.id === product.id ? product : p)))
            else setProducts((prev) => [...prev, product])
            setShowForm(false)
          }}
        />
      )}
    </div>
  )
}

function ProductFormModal({
  product,
  onClose,
  onSaved,
}: {
  product: Product | null
  onClose: () => void
  onSaved: (p: Product) => void
}) {
  const [form, setForm] = useState({
    type: product?.type || 'product',
    name: product?.name || '',
    description: product?.description || '',
    target_audience: product?.target_audience || '',
    key_benefits: product?.key_benefits || '',
    use_cases: product?.use_cases || '',
  })
  const [saving, setSaving] = useState(false)

  async function handleSave() {
    if (!form.name.trim()) return
    setSaving(true)
    const method = product ? 'PATCH' : 'POST'
    const url = product ? `/api/settings/products/${product.id}` : '/api/settings/products'
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    })
    const data = await res.json()
    setSaving(false)
    if (data.product) {
      toast.success(product ? 'Produit mis à jour' : 'Produit créé')
      onSaved(data.product)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-2xl shadow-black/30 animate-scale-in w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between p-6 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            {product ? 'Modifier le produit' : 'Nouveau produit'}
          </h2>
          <button
            onClick={onClose}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ✕
          </button>
        </div>
        <div className="p-6 space-y-4">
          {/* Type selector */}
          <div className="space-y-1">
            <label className="text-xs text-[var(--text-secondary)]">Type *</label>
            <div className="flex gap-2">
              <button
                onClick={() => setForm((p) => ({ ...p, type: 'product' }))}
                className={`flex-1 rounded-lg border py-2 text-xs font-medium transition ${form.type === 'product' ? 'border-[var(--indigo-border)] bg-[var(--indigo-bg)] text-[var(--indigo-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-content)]'}`}
              >
                📦 Produit
              </button>
              <button
                onClick={() => setForm((p) => ({ ...p, type: 'service' }))}
                className={`flex-1 rounded-lg border py-2 text-xs font-medium transition ${form.type === 'service' ? 'border-[var(--violet-border)] bg-[var(--violet-bg)] text-[var(--violet-text)]' : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:text-[var(--text-content)]'}`}
              >
                🎯 Service
              </button>
            </div>
          </div>
          <Field
            label="Nom du produit / service *"
            value={form.name}
            onChange={(v) => setForm((p) => ({ ...p, name: v }))}
            placeholder="Ex: Intelligence Engine ou Conseil en stratégie commerciale"
          />
          <Field
            label="Description"
            value={form.description}
            onChange={(v) => setForm((p) => ({ ...p, description: v }))}
            placeholder="Ex: Plateforme d'automatisation... ou Service d'accompagnement commercial externalisé..."
            multiline
            rows={3}
          />
          <Field
            label="Audience cible"
            value={form.target_audience}
            onChange={(v) => setForm((p) => ({ ...p, target_audience: v }))}
            placeholder="Ex: PME SaaS cherchant à automatiser ou Startups en phase de scale sans équipe sales"
          />
          <Field
            label="Bénéfices clés (un par ligne)"
            value={form.key_benefits}
            onChange={(v) => setForm((p) => ({ ...p, key_benefits: v }))}
            placeholder={
              'Réduit le temps de prospection de 80%\nCycle de vente géré de A à Z\nRésultats mesurables sous 30 jours'
            }
            multiline
            rows={4}
            mono
          />
          <Field
            label="Cas d'usage"
            value={form.use_cases}
            onChange={(v) => setForm((p) => ({ ...p, use_cases: v }))}
            placeholder="Idéal pour les équipes de 1-5 commerciaux qui veulent prospecter comme une équipe de 20..."
            multiline
            rows={3}
          />
        </div>
        <div className="flex gap-3 p-6 border-t border-[var(--border-color)]">
          <button
            onClick={onClose}
            className="flex-1 rounded-xl border border-[var(--border-color)] py-2 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
          >
            Annuler
          </button>
          <button
            onClick={handleSave}
            disabled={!form.name.trim() || saving}
            className="flex-1 rounded-xl bg-[var(--btn-secondary-bg)] py-2 text-sm text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
          >
            {saving ? 'Sauvegarde...' : 'Sauvegarder'}
          </button>
        </div>
      </div>
    </div>
  )
}
