'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { type PipelineRunConfig } from '@/lib/pipeline-config-defaults'

// ── TagInput ──────────────────────────────────────────────────────────────────

interface TagInputProps {
  label: string
  active: string[]
  history: string[]
  inputValue: string
  correcting: boolean
  placeholder: string
  onInputChange: (v: string) => void
  onSubmit: () => void
  onAddDirect: (v: string) => void
  onRemoveActive: (v: string) => void
  onRemoveHistory: (v: string) => void
  onClearHistory: () => void
}

function TagInput({
  label,
  active,
  history,
  inputValue,
  correcting,
  placeholder,
  onInputChange,
  onSubmit,
  onAddDirect,
  onRemoveActive,
  onRemoveHistory,
  onClearHistory,
}: TagInputProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    return () => document.removeEventListener('mousedown', onClickOutside)
  }, [])

  return (
    <div className="space-y-2">
      <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
        {label}
      </p>

      {/* Active pills */}
      {active.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {active.map((v) => (
            <span
              key={v}
              className="inline-flex items-center gap-1 rounded-full border border-blue-600/60 bg-[var(--blue-bg)] px-2.5 py-0.5 text-xs font-medium text-[var(--blue-text)]"
            >
              {v}
              <button
                onClick={() => onRemoveActive(v)}
                className="text-[var(--blue-text)] hover:text-[var(--text-primary)] transition leading-none ml-0.5"
                aria-label={`Retirer ${v}`}
              >
                ×
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Input row + dropdown */}
      <div className="relative" ref={wrapRef}>
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (inputValue.trim()) onSubmit()
              }
            }}
            placeholder={placeholder}
            className="flex-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-3 py-1.5 text-xs text-[var(--text-content)] placeholder-[var(--text-tertiary)] focus:outline-none focus:border-[var(--focus-border)] transition"
          />
          <button
            onClick={() => {
              if (inputValue.trim()) onSubmit()
            }}
            disabled={!inputValue.trim() || correcting}
            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-tertiary)] disabled:opacity-40 disabled:cursor-not-allowed transition min-w-[28px] text-center"
          >
            {correcting ? <span className="animate-pulse">…</span> : '+'}
          </button>
          {history.length > 0 && (
            <button
              onClick={() => setOpen((o) => !o)}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-input)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-tertiary)] transition"
              title="Historique"
            >
              {open ? '▴' : '▾'} {history.length}
            </button>
          )}
        </div>

        {/* Dropdown */}
        {open && (
          <div className="absolute top-full left-0 right-0 z-10 mt-1 rounded-lg border border-[var(--border-color)] bg-gray-850 bg-[var(--bg-card)] shadow-xl max-h-48 overflow-y-auto">
            {history.map((v) => (
              <div
                key={v}
                className="flex items-center gap-2 px-3 py-1.5 hover:bg-[var(--bg-input)]/60"
              >
                <button
                  onClick={() => {
                    if (!active.includes(v)) {
                      onAddDirect(v)
                    }
                    setOpen(false)
                  }}
                  className={`flex-1 text-left text-xs truncate transition ${
                    active.includes(v)
                      ? 'text-[var(--text-tertiary)] cursor-default'
                      : 'text-[var(--text-content)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {v}
                  {active.includes(v) && (
                    <span className="ml-1.5 text-[10px] text-[var(--text-tertiary)]">✓</span>
                  )}
                </button>
                <button
                  onClick={() => onRemoveHistory(v)}
                  className="flex-shrink-0 text-[var(--text-tertiary)] hover:text-[var(--red-text)] transition text-xs"
                  aria-label={`Supprimer ${v} de l'historique`}
                >
                  ×
                </button>
              </div>
            ))}
            <div className="border-t border-[var(--border-color)] px-3 py-2">
              <button
                onClick={() => {
                  onClearHistory()
                  setOpen(false)
                }}
                className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--red-text)] transition"
              >
                Tout supprimer
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Component ─────────────────────────────────────────────────────────────────

interface Props {
  initialConfig: PipelineRunConfig
  onConfigChange: (config: PipelineRunConfig) => void
  onValidChange?: (valid: boolean) => void
}

async function spellCheck(
  text: string,
  type: 'jobTitle' | 'sector' | 'geography',
): Promise<string> {
  try {
    const res = await fetch('/api/pipeline/correct-input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, type }),
    })
    const data = await res.json()
    return data.corrected || text
  } catch {
    return text
  }
}

function saveHistory(key: string, values: string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(values))
  } catch {
    /* ignore */
  }
}

export default function PipelineConfigPanel({
  initialConfig,
  onConfigChange,
  onValidChange,
}: Props) {
  const [jobTitles, setJobTitles] = useState<string[]>(initialConfig.job_titles)
  const [sectors, setSectors] = useState<string[]>(initialConfig.sectors)
  const [locations, setLocations] = useState<string[]>(initialConfig.locations)
  const [maxResults, setMaxResults] = useState<number>(initialConfig.max_results ?? 10)
  const isMaxResultsValid = maxResults >= 10

  useEffect(() => {
    onValidChange?.(isMaxResultsValid)
  }, [isMaxResultsValid, onValidChange])

  const [jobHistory, setJobHistory] = useState<string[]>([])
  const [sectorHistory, setSectorHistory] = useState<string[]>([])
  const [locationHistory, setLocationHistory] = useState<string[]>([])

  const [jobInput, setJobInput] = useState('')
  const [sectorInput, setSectorInput] = useState('')
  const [locationInput, setLocationInput] = useState('')

  const [correctingJob, setCorrectingJob] = useState(false)
  const [correctingSector, setCorrectingSector] = useState(false)
  const [correctingLocation, setCorrectingLocation] = useState(false)

  const [saving, setSaving] = useState(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Load history from localStorage on mount (client only)
  useEffect(() => {
    try {
      setJobHistory(JSON.parse(localStorage.getItem('pipeline_job_titles') ?? '[]'))
      setSectorHistory(JSON.parse(localStorage.getItem('pipeline_sectors') ?? '[]'))
      setLocationHistory(JSON.parse(localStorage.getItem('pipeline_geography') ?? '[]'))
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current)
    },
    [],
  )

  const push = useCallback(
    (cfg: PipelineRunConfig) => {
      onConfigChange(cfg)
      if (saveTimer.current) clearTimeout(saveTimer.current)
      saveTimer.current = setTimeout(async () => {
        setSaving(true)
        try {
          await fetch('/api/pipeline/config', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(cfg),
          })
        } finally {
          setSaving(false)
        }
      }, 600)
    },
    [onConfigChange],
  )

  function makeConfig(jt: string[], s: string[], l: string[], mr: number): PipelineRunConfig {
    return { signal_types: [], job_titles: jt, sectors: s, locations: l, max_results: mr }
  }

  // ── Job titles ──
  async function addJobTitle() {
    const trimmed = jobInput.trim()
    if (!trimmed) return
    setJobInput('')
    setCorrectingJob(true)
    try {
      const corrected = await spellCheck(trimmed, 'jobTitle')
      const nextActive = jobTitles.includes(corrected) ? jobTitles : [...jobTitles, corrected]
      setJobTitles(nextActive)
      push(makeConfig(nextActive, sectors, locations, maxResults))
      if (!jobHistory.includes(corrected)) {
        const next = [corrected, ...jobHistory]
        setJobHistory(next)
        saveHistory('pipeline_job_titles', next)
      }
    } finally {
      setCorrectingJob(false)
    }
  }

  function addJobTitleDirect(v: string) {
    if (jobTitles.includes(v)) return
    const next = [...jobTitles, v]
    setJobTitles(next)
    push(makeConfig(next, sectors, locations, maxResults))
  }

  // ── Sectors ──
  async function addSector() {
    const trimmed = sectorInput.trim()
    if (!trimmed) return
    setSectorInput('')
    setCorrectingSector(true)
    try {
      const corrected = await spellCheck(trimmed, 'sector')
      const nextActive = sectors.includes(corrected) ? sectors : [...sectors, corrected]
      setSectors(nextActive)
      push(makeConfig(jobTitles, nextActive, locations, maxResults))
      if (!sectorHistory.includes(corrected)) {
        const next = [corrected, ...sectorHistory]
        setSectorHistory(next)
        saveHistory('pipeline_sectors', next)
      }
    } finally {
      setCorrectingSector(false)
    }
  }

  function addSectorDirect(v: string) {
    if (sectors.includes(v)) return
    const next = [...sectors, v]
    setSectors(next)
    push(makeConfig(jobTitles, next, locations, maxResults))
  }

  // ── Locations ──
  async function addLocation() {
    const trimmed = locationInput.trim()
    if (!trimmed) return
    setLocationInput('')
    setCorrectingLocation(true)
    try {
      const corrected = await spellCheck(trimmed, 'geography')
      const nextActive = locations.includes(corrected) ? locations : [...locations, corrected]
      setLocations(nextActive)
      push(makeConfig(jobTitles, sectors, nextActive, maxResults))
      if (!locationHistory.includes(corrected)) {
        const next = [corrected, ...locationHistory]
        setLocationHistory(next)
        saveHistory('pipeline_geography', next)
      }
    } finally {
      setCorrectingLocation(false)
    }
  }

  function addLocationDirect(v: string) {
    if (locations.includes(v)) return
    const next = [...locations, v]
    setLocations(next)
    push(makeConfig(jobTitles, sectors, next, maxResults))
  }

  // ── Max results ──
  function handleMaxResults(val: number) {
    const clamped = Math.min(100, Math.max(1, val || 1))
    setMaxResults(clamped)
    if (clamped >= 10) push(makeConfig(jobTitles, sectors, locations, clamped))
  }

  // ── Reset ──
  function resetAll() {
    setJobTitles([])
    setSectors([])
    setLocations([])
    setMaxResults(10)
    push(makeConfig([], [], [], 10))
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-[var(--text-secondary)] uppercase tracking-wider">
          Configuration LinkedIn Jobs
        </h3>
        <div className="flex items-center gap-3">
          {saving && (
            <span className="text-[10px] text-[var(--text-tertiary)] animate-pulse">
              Enregistrement...
            </span>
          )}
        </div>
      </div>

      {/* Max results */}
      <div className="space-y-2">
        <p className="text-[10px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
          Nombre de résultats maximum
        </p>
        <input
          type="number"
          min={10}
          max={100}
          value={maxResults}
          onChange={(e) => handleMaxResults(parseInt(e.target.value, 10))}
          placeholder="Ex: 10"
          className={`w-28 rounded-lg border px-3 py-1.5 text-xs text-[var(--text-content)] focus:outline-none transition ${
            isMaxResultsValid
              ? 'border-green-600 bg-[var(--bg-input)]'
              : 'border-red-500 bg-[var(--red-bg)]'
          }`}
        />
        {!isMaxResultsValid && (
          <p className="text-red-500 text-sm mt-1">Le minimum requis est 10 résultats</p>
        )}
      </div>

      {/* Job titles */}
      <TagInput
        label="Titres de postes LinkedIn"
        active={jobTitles}
        history={jobHistory}
        inputValue={jobInput}
        correcting={correctingJob}
        placeholder="Ex: VP Sales, Head of Sales..."
        onInputChange={setJobInput}
        onSubmit={addJobTitle}
        onAddDirect={addJobTitleDirect}
        onRemoveActive={(v) => {
          const next = jobTitles.filter((x) => x !== v)
          setJobTitles(next)
          push(makeConfig(next, sectors, locations, maxResults))
        }}
        onRemoveHistory={(v) => {
          const next = jobHistory.filter((x) => x !== v)
          setJobHistory(next)
          saveHistory('pipeline_job_titles', next)
        }}
        onClearHistory={() => {
          setJobHistory([])
          saveHistory('pipeline_job_titles', [])
        }}
      />

      {/* Sectors */}
      <TagInput
        label="Secteurs cibles"
        active={sectors}
        history={sectorHistory}
        inputValue={sectorInput}
        correcting={correctingSector}
        placeholder="Ex: SaaS B2B, Hardware..."
        onInputChange={setSectorInput}
        onSubmit={addSector}
        onAddDirect={addSectorDirect}
        onRemoveActive={(v) => {
          const next = sectors.filter((x) => x !== v)
          setSectors(next)
          push(makeConfig(jobTitles, next, locations, maxResults))
        }}
        onRemoveHistory={(v) => {
          const next = sectorHistory.filter((x) => x !== v)
          setSectorHistory(next)
          saveHistory('pipeline_sectors', next)
        }}
        onClearHistory={() => {
          setSectorHistory([])
          saveHistory('pipeline_sectors', [])
        }}
      />

      {/* Geography */}
      <TagInput
        label="Géographie"
        active={locations}
        history={locationHistory}
        inputValue={locationInput}
        correcting={correctingLocation}
        placeholder="Ex: Suisse, France, DACH..."
        onInputChange={setLocationInput}
        onSubmit={addLocation}
        onAddDirect={addLocationDirect}
        onRemoveActive={(v) => {
          const next = locations.filter((x) => x !== v)
          setLocations(next)
          push(makeConfig(jobTitles, sectors, next, maxResults))
        }}
        onRemoveHistory={(v) => {
          const next = locationHistory.filter((x) => x !== v)
          setLocationHistory(next)
          saveHistory('pipeline_geography', next)
        }}
        onClearHistory={() => {
          setLocationHistory([])
          saveHistory('pipeline_geography', [])
        }}
      />

      {/* Reset */}
      <div className="pt-1 border-t border-[var(--border-color)]">
        <button
          onClick={resetAll}
          className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
        >
          Réinitialiser tout
        </button>
      </div>
    </div>
  )
}
