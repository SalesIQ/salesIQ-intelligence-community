'use client'

import { useState, useRef } from 'react'
import * as XLSX from 'xlsx'
import Papa from 'papaparse'

interface ImportContactsModalProps {
  isOpen: boolean
  onClose: () => void
  onImportComplete: (count: number) => void
}

const targetFields = [
  // Contact fields
  { key: 'full_name', label: 'Nom complet', group: 'Contact' },
  { key: 'first_name', label: 'Prénom', group: 'Contact' },
  { key: 'last_name', label: 'Nom', group: 'Contact' },
  { key: 'email', label: 'Email', group: 'Contact' },
  { key: 'phone', label: 'Téléphone', group: 'Contact' },
  { key: 'job_title', label: 'Poste / Fonction', group: 'Contact' },
  { key: 'linkedin_url', label: 'LinkedIn (contact)', group: 'Contact' },
  // Company fields
  { key: 'company_name', label: 'Nom entreprise', required: true, group: 'Entreprise' },
  { key: 'company_domain', label: 'Site web / Domaine', group: 'Entreprise' },
  { key: 'company_linkedin', label: 'LinkedIn entreprise', group: 'Entreprise' },
  { key: 'company_news', label: 'News / Signaux', group: 'Entreprise' },
]

function Spinner() {
  return (
    <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
    </svg>
  )
}

export default function ImportContactsModal({
  isOpen,
  onClose,
  onImportComplete,
}: ImportContactsModalProps) {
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
          setMapping(detectMapping(h))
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
      setMapping(detectMapping(h))
      setStep('mapping')
    }
  }

  function detectMapping(h: string[]): Record<string, string> {
    const rules: Record<string, string[]> = {
      full_name: [
        'nom complet',
        'full name',
        'fullname',
        'name',
        'contact name',
        'nom et prénom',
        'nom et prenom',
      ],
      first_name: ['prénom', 'prenom', 'first name', 'firstname', 'given name'],
      last_name: ['nom de famille', 'nom', 'last name', 'lastname', 'surname', 'family name'],
      email: [
        'email',
        'mail',
        'e-mail',
        'email address',
        'adresse email',
        'courriel',
        'contact email',
      ],
      phone: [
        'téléphone',
        'telephone',
        'phone',
        'tel',
        'tél',
        'mobile',
        'phone number',
        'numéro',
        'numero',
        'direct phone',
      ],
      job_title: [
        'poste',
        'fonction',
        'title',
        'job title',
        'job_title',
        'titre',
        'role',
        'rôle',
        'position',
        'intitulé',
      ],
      linkedin_url: [
        'linkedin contact',
        'linkedin url',
        'linkedin profile',
        'profil linkedin',
        'contact linkedin',
      ],
      company_name: [
        'entreprise',
        'société',
        'societe',
        'company',
        'company name',
        'nom entreprise',
        "nom de l'entreprise",
        'organisation',
        'organization',
        'account',
        'account name',
        'raison sociale',
      ],
      company_domain: [
        'site web',
        'website',
        'domain',
        'domaine',
        'site internet',
        'company website',
        'company domain',
        'url entreprise',
        'homepage',
        'web',
      ],
      company_linkedin: [
        'linkedin entreprise',
        'company linkedin',
        'linkedin company',
        'linkedin société',
        'page linkedin',
      ],
    }

    // Handle "linkedin" ambiguity — could be contact or company
    const m: Record<string, string> = {}
    const usedTargets = new Set<string>()

    h.forEach((header) => {
      const normalized = header.toLowerCase().trim()
      let matched = false
      for (const [target, patterns] of Object.entries(rules)) {
        if (usedTargets.has(target)) continue
        if (patterns.some((p) => normalized.includes(p) || p.includes(normalized))) {
          m[header] = target
          usedTargets.add(target)
          matched = true
          break
        }
      }
      if (!matched) {
        // Fallback: "linkedin" alone → contact linkedin
        if (/linkedin/i.test(normalized) && !usedTargets.has('linkedin_url')) {
          m[header] = 'linkedin_url'
          usedTargets.add('linkedin_url')
        } else {
          m[header] = 'ignore'
        }
      }
    })

    // If we have full_name but also first_name or last_name, prefer the split
    if (
      usedTargets.has('full_name') &&
      (usedTargets.has('first_name') || usedTargets.has('last_name'))
    ) {
      const fullNameHeader = Object.entries(m).find(([, v]) => v === 'full_name')?.[0]
      if (fullNameHeader) m[fullNameHeader] = 'ignore'
    }

    return m
  }

  function generatePreview() {
    const mappedFieldKeys = Object.values(mapping).filter((v) => v && v !== 'ignore')
    const previewed = rawData.slice(0, 5).map((row) => {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const mapped: Record<string, any> = {}
      Object.entries(mapping).forEach(([source, target]) => {
        if (target && target !== 'ignore') {
          mapped[target] = row[source] || ''
        }
      })
      // Show computed full name if we have first/last
      if (!mapped.full_name && (mapped.first_name || mapped.last_name)) {
        mapped.full_name = [mapped.first_name, mapped.last_name].filter(Boolean).join(' ')
      }
      return mapped
    })
    setPreview(previewed)
    // Add full_name to display if computed
    if (
      !mappedFieldKeys.includes('full_name') &&
      (mappedFieldKeys.includes('first_name') || mappedFieldKeys.includes('last_name'))
    ) {
      // Preview will show it automatically
    }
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
        const res = await fetch('/api/import/contacts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contacts: batch }),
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
  const hasName =
    mappedFields.includes('full_name') ||
    mappedFields.includes('first_name') ||
    mappedFields.includes('last_name') ||
    mappedFields.includes('email')

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center">
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl shadow-2xl shadow-black/30 animate-scale-in w-full max-w-2xl mx-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-[var(--border-color)]">
          <h2 className="text-base font-semibold tracking-tight font-[family-name:var(--font-outfit)] text-[var(--text-primary)]">
            Importer des contacts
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
                  Cliquer pour selectionner un fichier
                </p>
                <p className="text-xs text-[var(--text-tertiary)] mt-1">
                  CSV ou Excel — jusqu&apos;a 10 000 lignes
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
                      <optgroup label="Contact">
                        {targetFields
                          .filter((f) => f.group === 'Contact')
                          .map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label}
                            </option>
                          ))}
                      </optgroup>
                      <optgroup label="Entreprise">
                        {targetFields
                          .filter((f) => f.group === 'Entreprise')
                          .map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label}
                              {f.required ? ' *' : ''}
                            </option>
                          ))}
                      </optgroup>
                    </select>
                  </div>
                ))}
              </div>
              {!hasCompanyName && (
                <p className="text-xs text-[var(--red-text)] mt-3">
                  Le champ &quot;Nom entreprise&quot; est requis pour rattacher les contacts
                </p>
              )}
              {!hasName && (
                <p className="text-xs text-[var(--red-text)] mt-3">
                  Au moins un champ nom ou email est requis
                </p>
              )}
              <button
                onClick={generatePreview}
                disabled={!hasCompanyName || !hasName}
                className="mt-4 w-full rounded-xl bg-[var(--btn-secondary-bg)] py-2 text-sm text-white hover:bg-[var(--btn-secondary-bg-hover)] disabled:opacity-50 transition"
              >
                Previsualiser →
              </button>
            </div>
          )}

          {/* Step 3 — Preview */}
          {step === 'preview' && (
            <div>
              <p className="text-xs text-[var(--text-tertiary)] mb-4">
                Apercu des 5 premieres lignes sur {rawData.length}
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
                {rawData.length} contacts seront importes. Les entreprises seront creees si elles
                n&apos;existent pas. Les doublons (meme email ou nom + entreprise) seront ignores.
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
                  Importer {rawData.length} contacts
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
                Import termine
              </p>
              <p className="text-sm text-[var(--text-secondary)] mb-4">
                {importedCount} contact{importedCount > 1 ? 's' : ''} importe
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
                Voir les contacts
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
