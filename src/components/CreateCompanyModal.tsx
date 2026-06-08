'use client'

import { useState } from 'react'
import toast from 'react-hot-toast'

interface Props {
  isOpen: boolean
  onClose: () => void
  onCreated: () => void
}

export default function CreateCompanyModal({ isOpen, onClose, onCreated }: Props) {
  const [form, setForm] = useState({
    company_name: '',
    domain: '',
    industry: '',
    country: '',
    employee_count: '',
    linkedin_company: '',
  })
  const [saving, setSaving] = useState(false)

  function update(field: string, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  function reset() {
    setForm({
      company_name: '',
      domain: '',
      industry: '',
      country: '',
      employee_count: '',
      linkedin_company: '',
    })
  }

  function handleClose() {
    reset()
    onClose()
  }

  async function handleSubmit() {
    if (!form.company_name.trim()) {
      toast.error("Le nom de l'entreprise est requis")
      return
    }
    setSaving(true)
    try {
      const res = await fetch('/api/crm/companies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (data.success) {
        toast.success('Entreprise creee avec succes')
        reset()
        onCreated()
        onClose()
      } else {
        toast.error(data.error || 'Erreur')
      }
    } catch {
      toast.error('Erreur reseau')
    } finally {
      setSaving(false)
    }
  }

  if (!isOpen) return null

  const fields = [
    {
      key: 'company_name',
      label: "Nom de l'entreprise",
      required: true,
      placeholder: 'Ex: Acme Corp',
    },
    { key: 'domain', label: "Site web de l'entreprise", placeholder: 'Ex: https://acme.com' },
    { key: 'industry', label: "Secteur d'activite", placeholder: 'Ex: SaaS B2B' },
    { key: 'country', label: 'Pays', placeholder: 'Ex: Suisse' },
    { key: 'employee_count', label: "Nombre d'employes", placeholder: 'Ex: 50' },
    {
      key: 'linkedin_company',
      label: "Page LinkedIn de l'entreprise",
      placeholder: 'Ex: https://linkedin.com/company/acme',
    },
  ]

  return (
    <div
      className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center animate-overlay-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose()
      }}
    >
      <div className="bg-[var(--bg-card-solid)] border border-[var(--border-color)] rounded-2xl shadow-2xl shadow-black/30 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto animate-scale-in">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold text-[var(--text-primary)] font-[family-name:var(--font-outfit)] tracking-tight">
            Creer une entreprise
          </h2>
          <button
            onClick={handleClose}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition-colors p-1 rounded-lg hover:bg-[var(--bg-card-hover)]"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Form */}
        <div className="p-6 space-y-4">
          {fields.map((f) => (
            <div key={f.key} className="space-y-1.5">
              <label className="text-xs font-medium text-[var(--text-secondary)]">
                {f.label}
                {f.required && <span className="text-[var(--red-text)] ml-0.5">*</span>}
              </label>
              <input
                type="text"
                value={form[f.key as keyof typeof form]}
                onChange={(e) => update(f.key, e.target.value)}
                placeholder={f.placeholder}
                className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-input)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder-[var(--text-tertiary)] outline-none focus:border-[var(--focus-border)] focus:ring-2 focus:ring-[var(--focus-ring)] transition-all duration-200"
              />
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="flex gap-3 p-6 border-t border-[var(--border-color)]">
          <button
            onClick={handleClose}
            className="flex-1 rounded-xl border border-[var(--border-color)] py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-card-hover)] transition-all duration-200"
          >
            Annuler
          </button>
          <button
            onClick={handleSubmit}
            disabled={saving || !form.company_name.trim()}
            className="flex-1 rounded-xl bg-[var(--btn-primary-bg)] py-2.5 text-sm text-white font-medium hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-40 transition-all duration-200 shadow-[0_4px_12px_rgba(139,92,246,0.25)]"
          >
            {saving ? 'Creation...' : "Creer l'entreprise"}
          </button>
        </div>
      </div>
    </div>
  )
}
