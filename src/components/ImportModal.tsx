'use client'

import { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'

interface ImportModalProps {
  isOpen: boolean
  onClose: () => void
  onImportComplete: (count: number) => void
}

const targetFields = [
  { key: 'company_name', label: 'Nom entreprise', required: true },
  { key: 'domain', label: 'Domaine / Website' },
  { key: 'industry', label: 'Secteur' },
  { key: 'country', label: 'Pays' },
  { key: 'employee_count', label: 'Nombre employés' },
  { key: 'linkedin_company', label: 'LinkedIn Company URL' },
  { key: 'funding_total', label: 'Levée de fonds' },
  { key: 'news', label: 'News / Signaux' },
  { key: 'crm_status', label: 'Statut CRM' },
]

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

export default function ImportModal({ isOpen, onClose, onImportComplete }: ImportModalProps) {
  const [step, setStep] = useState<'upload' | 'mapping' | 'preview' | 'importing' | 'done'>(
    'upload',
  )
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [rawData, setRawData] = useState<any[]>([])
  const [headers, setHeaders] = useState<string[]>([])
  const [mapping, setMapping] = useState<Record<string, string>>({})
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [preview, setPreview] = useState<any[]>([])
  const [progress, setProgress] = useState(0)
  const [importedCount, setImportedCount] = useState(0)
  const [errors, setErrors] = useState<string[]>([])
  const fileRef = useRef<HTMLInputElement>(null)

  function reset() {
    setStep('upload')
    setRawData([])
    setHeaders([])
    setMapping({})
    setPreview([])
    setProgress(0)
    setImportedCount(0)
    setErrors([])
  }

  function handleClose() {
    reset()
    onClose()
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return

    const ext = file.name.split('.').pop()?.toLowerCase()

    if (ext === 'csv') {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          const h = results.meta.fields || []
          setHeaders(h)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          setRawData(results.data as any[])
          setMapping(detectMappingLocally(h))
          setStep('mapping')
        },
      })
    } else if (ext === 'xlsx' || ext === 'xls') {
      const buffer = await file.arrayBuffer()
      const workbook = XLSX.read(buffer)
      const sheet = workbook.Sheets[workbook.SheetNames[0]]
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const data = XLSX.utils.sheet_to_json(sheet, { header: 1 }) as any[][]
      const h = (data[0] || []).map(String)
      const rows = data
        .slice(1)
        .map((row) => Object.fromEntries(h.map((header, i) => [header, row[i] ?? ''])))
      setHeaders(h)
      setRawData(rows)
      setMapping(detectMappingLocally(h))
      setStep('mapping')
    }
  }

  function detectMappingLocally(h: string[]): Record<string, string> {
    const rules: Record<string, string[]> = {
      company_name: [
        "nom de l'entreprise",
        'nom entreprise',
        'company name',
        'account name',
        'organisation',
        'organization',
        'name',
        'nom',
        'raison sociale',
        'société',
        'societe',
        'entreprise',
        'company',
        'account',
      ],
      domain: [
        'domain',
        'website',
        'domaine',
        'site web',
        'url',
        'site internet',
        'web',
        'homepage',
      ],
      industry: [
        'secteur',
        'industry',
        "secteur d'activité",
        'industrie',
        'type',
        'business type',
        'vertical',
      ],
      country: [
        'pays',
        'country',
        'pays/région',
        'country/region',
        'nation',
        'billing country',
        'région',
        'region',
      ],
      city: ['ville', 'city', 'billing city', 'town', 'localité', 'localite', 'municipality'],
      employee_count: [
        'employés',
        'employees',
        "nombre d'employés",
        'taille',
        'number of employees',
        'headcount',
        'effectif',
        'staff',
        'size',
        'company size',
      ],
      phone: [
        'téléphone',
        'phone',
        'numéro de téléphone',
        'mobile',
        'tel',
        'tél',
        'telephone',
        'phone number',
      ],
      linkedin_company: [
        'linkedin',
        'linkedin url',
        'linkedin company',
        'linkedin company page',
        'linkedin page',
      ],
      description: ['description', 'notes', 'about', 'note', 'commentaire', 'comment', 'memo'],
      funding_total: [
        'funding',
        'levée',
        'levee',
        'financement',
        'raised',
        'total funding',
        'investment',
      ],
      news: [
        'news',
        'signaux',
        'signals',
        'actualités',
        'actualites',
        'notes',
        'remarques',
        'commentaires',
        'observations',
      ],
      crm_status: [
        'status',
        'statut',
        'stage',
        'lifecycle stage',
        'état',
        'etat',
        'pipeline stage',
      ],
    }

    const m: Record<string, string> = {}
    h.forEach((header) => {
      const normalized = header.toLowerCase().trim()
      let matched = false
      for (const [target, patterns] of Object.entries(rules)) {
        if (patterns.some((p) => normalized.includes(p) || p.includes(normalized))) {
          m[header] = target
          matched = true
          break
        }
      }
      if (!matched) m[header] = 'ignore'
    })
    return m
  }

  function generatePreview() {
    const previewed = rawData.slice(0, 5).map((row) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mapped: Record<string, any> = {}
      Object.entries(mapping).forEach(([source, target]) => {
        if (target && target !== 'ignore') {
          mapped[target] = row[source] || ''
        }
      })
      return mapped
    })
    setPreview(previewed)
    setStep('preview')
  }

  async function handleImport() {
    setStep('importing')
    setProgress(0)

    const batchSize = 50
    let imported = 0
    const errs: string[] = []

    for (let i = 0; i < rawData.length; i += batchSize) {
      const batch = rawData.slice(i, i + batchSize).map((row) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const mapped: Record<string, any> = {}
        Object.entries(mapping).forEach(([source, target]) => {
          if (target && target !== 'ignore') {
            mapped[target] = row[source] || null
          }
        })
        return mapped
      })

      try {
        const res = await fetch('/api/import/companies', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ companies: batch }),
        })
        const data = await res.json()
        imported += data.imported || 0
        if (data.errors?.length) errs.push(...data.errors)
      } catch (error) {
        errs.push(`Erreur batch ${i}: ${error instanceof Error ? error.message : 'inconnu'}`)
      }

      setProgress(Math.min(100, Math.round(((i + batchSize) / rawData.length) * 100)))
    }

    setImportedCount(imported)
    setErrors(errs)
    setStep('done')
    onImportComplete(imported)
  }

  const mappedFields = Object.values(mapping).filter((v) => v && v !== 'ignore')
  const hasCompanyName = mappedFields.includes('company_name')

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-2xl shadow-black/30 animate-scale-in w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Importer des entreprises
          </h2>
          <button
            onClick={handleClose}
            className="text-[var(--text-tertiary)] hover:text-[var(--text-content)] transition"
          >
            ✕
          </button>
        </div>

        <div className="p-6">
          {/* Step 1 — Upload */}
          {step === 'upload' && (
            <div>
              <p className="text-xs text-[var(--text-tertiary)] mb-4">
                CSV, Excel (.xlsx, .xls) — Compatible HubSpot, Salesforce, Apollo, LinkedIn Sales
                Navigator
              </p>
              <div
                onClick={() => fileRef.current?.click()}
                className="border-2 border-dashed border-[var(--border-color)] rounded-lg p-12 text-center cursor-pointer hover:border-indigo-500 hover:bg-[var(--indigo-bg)] transition"
              >
                <p className="text-sm text-[var(--text-secondary)] font-medium">
                  Cliquer pour sélectionner un fichier
                </p>
                <p className="text-xs text-[var(--text-tertiary)] mt-1">
                  CSV ou Excel — jusqu&apos;à 10 000 lignes
                </p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,.xlsx,.xls"
                onChange={handleFileUpload}
                className="hidden"
              />
            </div>
          )}

          {/* Step 2 — Mapping */}
          {step === 'mapping' && (
            <div>
              <p className="text-xs text-[var(--text-tertiary)] mb-4">
                {rawData.length} lignes · {headers.length} colonnes
              </p>
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {headers.map((header) => (
                  <div key={header} className="flex items-center gap-3">
                    <span className="text-xs font-mono bg-[var(--bg-input)] border border-[var(--border-color)] px-2 py-1 rounded text-[var(--text-content)] w-44 truncate shrink-0">
                      {header}
                    </span>
                    <span className="text-[var(--text-tertiary)] text-xs">→</span>
                    <select
                      value={mapping[header] || 'ignore'}
                      onChange={(e) =>
                        setMapping((prev) => ({ ...prev, [header]: e.target.value }))
                      }
                      className="flex-1 rounded border border-[var(--border-color)] bg-[var(--bg-input)] px-2 py-1 text-xs text-[var(--text-content)] outline-none focus:border-[var(--focus-border)]"
                    >
                      <option value="ignore">— Ignorer —</option>
                      {targetFields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                          {f.required ? ' *' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              {!hasCompanyName && (
                <p className="text-xs text-[var(--red-text)] mt-3">
                  Le champ &quot;Nom entreprise&quot; est requis
                </p>
              )}
              <button
                onClick={generatePreview}
                disabled={!hasCompanyName}
                className="mt-4 w-full rounded-xl bg-[var(--btn-secondary-bg)] py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
              >
                Prévisualiser →
              </button>
            </div>
          )}

          {/* Step 3 — Preview */}
          {step === 'preview' && (
            <div>
              <p className="text-xs text-[var(--text-tertiary)] mb-4">
                Aperçu des 5 premières lignes sur {rawData.length}
              </p>
              <div className="overflow-x-auto rounded border border-[var(--border-color)]">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-[var(--bg-card-header)] border-b border-[var(--border-color)]">
                      {mappedFields.map((field) => (
                        <th
                          key={field}
                          className="px-2 py-1.5 text-left text-[var(--text-tertiary)] font-medium"
                        >
                          {targetFields.find((f) => f.key === field)?.label || field}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.map((row, i) => (
                      <tr key={i} className="border-b border-[var(--border-color)]">
                        {mappedFields.map((field) => (
                          <td
                            key={field}
                            className="px-2 py-1.5 text-[var(--text-content)] truncate max-w-[140px]"
                          >
                            {row[field] || '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="mt-4 rounded-lg border border-indigo-900/40 bg-[var(--indigo-bg)] px-3 py-2 text-xs text-[var(--indigo-text)]">
                {rawData.length} entreprises seront importées. Les doublons (même domaine ou nom)
                seront ignorés.
              </div>
              <div className="flex gap-3 mt-4">
                <button
                  onClick={() => setStep('mapping')}
                  className="flex-1 rounded-lg border border-[var(--border-color)] py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
                >
                  ← Modifier le mapping
                </button>
                <button
                  onClick={handleImport}
                  className="flex-1 rounded-lg bg-[var(--btn-secondary-bg)] py-2 text-xs text-white font-medium hover:bg-[var(--btn-secondary-bg-hover)] transition"
                >
                  Importer {rawData.length} entreprises
                </button>
              </div>
            </div>
          )}

          {/* Step 4 — Importing */}
          {step === 'importing' && (
            <div className="text-center py-10">
              <Spinner />
              <p className="text-sm text-[var(--text-content)] font-medium mt-4 mb-2">
                Import en cours...
              </p>
              <div className="w-full bg-[var(--bg-input)] rounded-full h-1.5 mb-2">
                <div
                  className="bg-indigo-500 h-1.5 rounded-full transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs text-[var(--text-tertiary)]">{progress}%</p>
            </div>
          )}

          {/* Step 5 — Done */}
          {step === 'done' && (
            <div className="text-center py-10">
              <p className="text-xl font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)] mb-1">
                Import terminé
              </p>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                {importedCount} entreprise{importedCount > 1 ? 's' : ''} importée
                {importedCount > 1 ? 's' : ''}
              </p>
              {errors.length > 0 && (
                <div className="text-left rounded-lg border border-red-900/40 bg-[var(--red-bg)] px-3 py-2 mb-4">
                  <p className="text-xs text-[var(--red-text)] font-medium mb-1">
                    {errors.length} erreur{errors.length > 1 ? 's' : ''} :
                  </p>
                  {errors.slice(0, 5).map((e, i) => (
                    <p key={i} className="text-[10px] text-[var(--red-text)]/80">
                      {e}
                    </p>
                  ))}
                </div>
              )}
              <button
                onClick={handleClose}
                className="rounded-xl bg-[var(--btn-secondary-bg)] px-5 py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] transition"
              >
                Voir les entreprises
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
