'use client'

import { useState, useRef, useEffect, useCallback, useMemo } from 'react'
import { useAudioStream, TranscriptSegment } from '@/hooks/useAudioStream'
import { useCallCoaching, Suggestion } from '@/hooks/useCallCoaching'
import { useCallState } from './CallStateProvider'

function detectPhoneType(phone: string | null | undefined): 'mobile' | 'landline' | 'unknown' {
  if (!phone) return 'unknown'
  const clean = phone.replace(/[\s\-().]/g, '')
  // France: 06/07 = mobile, 01-05/09 = landline
  if (/^(\+33|0033|0)(6|7)/.test(clean)) return 'mobile'
  if (/^(\+33|0033|0)(1|2|3|4|5|9)/.test(clean)) return 'landline'
  // Switzerland: 07x = mobile, 02x/03x/04x = landline
  if (/^(\+41|0041|0)(7[5-9])/.test(clean)) return 'mobile'
  if (/^(\+41|0041|0)(2[1-9]|3[1-4]|4[1-4]|5[1-8]|6[1-2])/.test(clean)) return 'landline'
  return 'unknown'
}

interface Props {
  contactName: string
  companyName: string
  industry: string | null
  signals: string[]
  phone?: string | null
  jobTitle?: string | null
  aiSummary?: string | null
  coachingBrief?: string | null
  callObjective?: string
  aiModel?: string
  country?: string | null
  employeeCount?: number | null
  firstName?: string | null
  lastName?: string | null
  salesName?: string
  salesCompany?: string
  leadId?: string
  contactId?: string
  calibrationEnabled?: boolean
  onEnd: (data: {
    transcript: TranscriptSegment[]
    suggestions: Suggestion[]
    duration: number
  }) => void
  onBack: () => void
}

type Phase = 'choose' | 'opener' | 'calibrating' | 'ready' | 'live' | 'summary'

export default function CallCompanion({
  contactName,
  companyName,
  industry,
  signals,
  phone,
  jobTitle,
  aiSummary,
  coachingBrief,
  callObjective = 'cold_call',
  aiModel = 'haiku',
  country,
  employeeCount,
  firstName,
  lastName,
  salesName,
  salesCompany,
  leadId,
  contactId,
  calibrationEnabled = false,
  onEnd,
  onBack,
}: Props) {
  const [language, setLanguage] = useState('fr')
  const [transcript, setTranscript] = useState<TranscriptSegment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [showPrompt, setShowPrompt] = useState(false)
  const [customPrompt, setCustomPrompt] = useState('')
  const turnCountRef = useRef(0)
  const [turnCount, setTurnCount] = useState(0)
  const startTimeRef = useRef<number>(0)
  const timerRef = useRef<ReturnType<typeof setInterval>>(undefined)
  const transcriptEndRef = useRef<HTMLDivElement>(null)

  // Opener & calibration state
  const [phase, setPhase] = useState<Phase>('choose')
  const [openerSkipped, setOpenerSkipped] = useState(false)
  const [openerGatekeeper, setOpenerGatekeeper] = useState('')
  const [openerIntro, setOpenerIntro] = useState('')
  const [openerQuestion, setOpenerQuestion] = useState('')
  const [openerLoading, setOpenerLoading] = useState(false)
  const [calibrationDone, setCalibrationDone] = useState(false)
  const [summaryText, setSummaryText] = useState('')
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [summarySaving, setSummarySaving] = useState(false)
  const [callSessionId, setCallSessionId] = useState<string | null>(null)
  const { setCallActive } = useCallState()

  useEffect(() => {
    setCallActive(phase === 'live')
    return () => setCallActive(false)
  }, [phase, setCallActive])

  // Gatekeeper detection
  const phoneType = useMemo(() => detectPhoneType(phone), [phone])

  // Build context brief for Haiku
  const contextBrief = [
    `PROSPECT:`,
    `Entreprise: ${companyName}`,
    industry ? `Secteur: ${industry}` : null,
    jobTitle ? `Contact: ${contactName}, ${jobTitle}` : `Contact: ${contactName}`,
    aiSummary ? `Résumé: ${aiSummary}` : null,
    signals.length > 0 ? `Signaux:\n${signals.map((s) => `- ${s}`).join('\n')}` : null,
    coachingBrief ? `\nNOTRE ENTREPRISE:\n${coachingBrief}` : null,
    `\nOBJECTIF: ${callObjective === 'cold_call' ? 'Booker un meeting' : callObjective === 'qualification' ? 'Qualifier le besoin' : callObjective === 'closing' ? 'Conclure le deal' : 'Réengager le prospect'}`,
  ]
    .filter(Boolean)
    .join('\n')

  const { suggestions, isProcessing, analyze } = useCallCoaching({
    companyName,
    industry,
    signals,
    language,
    contextBrief,
    customPrompt,
    callObjective,
    aiModel,
  })

  const latestStatus = suggestions.length > 0 ? suggestions[0].status : null

  async function generateOpener() {
    setOpenerLoading(true)
    try {
      const res = await fetch('/api/calls/generate-opener', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contactName,
          companyName,
          industry,
          signals,
          jobTitle,
          aiSummary,
          salesName: salesName || '',
          salesCompany: salesCompany || '',
        }),
      })
      const data = await res.json()
      if (data.success) {
        setOpenerGatekeeper(data.gatekeeper)
        setOpenerIntro(data.intro)
        setOpenerQuestion(data.question)
      }
    } catch {
      // Fallback opener
      setOpenerGatekeeper(
        `Bonjour, ${salesName || ''} de chez ${salesCompany || 'notre entreprise'}. Est-ce que je pourrais parler à ${contactName}?`,
      )
      setOpenerIntro(`Bonjour, ${salesName || ''} de chez ${salesCompany || 'notre entreprise'}.`)
      setOpenerQuestion(
        `Je vous téléphone car j'aurais aimé échanger avec vous sur votre activité.`,
      )
    }
    setOpenerLoading(false)
  }

  const handleTranscript = useCallback(
    (segment: TranscriptSegment) => {
      setTranscript((prev) => {
        if (!segment.is_final) {
          const lastIdx = prev.findLastIndex((s) => !s.is_final && s.speaker === segment.speaker)
          if (lastIdx >= 0) {
            const next = [...prev]
            next[lastIdx] = segment
            return next
          }
          return [...prev, segment]
        }
        const filtered = prev.filter((s) => s.is_final || s.speaker !== segment.speaker)
        return [...filtered, segment]
      })

      if (segment.is_final) {
        turnCountRef.current += 1
        setTurnCount(turnCountRef.current)
      }

      // Trigger suggestions when prospect (speaker 0) speaks
      if (segment.is_final && segment.speaker === 0 && segment.text.trim().length > 5) {
        analyze(segment.text)
      }
    },
    [analyze],
  )

  const handleError = useCallback((msg: string) => setError(msg), [])

  // Extract sales last name from full name
  const salesLastName = salesName?.split(' ').slice(-1)[0] || null

  const { isListening, start, stop } = useAudioStream({
    onTranscript: handleTranscript,
    onError: handleError,
    contact: { firstName, lastName, jobTitle, companyName, industry, country, employeeCount },
    sales: { salesName, salesLastName, salesCompany },
    calibrationEnabled,
  })

  // Listen for calibration completion (need at least 3 final segments for reliable voice profile)
  useEffect(() => {
    if (phase === 'calibrating' && isListening) {
      const finalSegments = transcript.filter((t) => t.is_final)
      if (finalSegments.length >= 3) {
        setCalibrationDone(true)
        setPhase('ready')
      }
    }
  }, [transcript, phase, isListening])

  // Timer for live phase
  useEffect(() => {
    if (phase === 'live') {
      startTimeRef.current = Date.now()
      timerRef.current = setInterval(() => {
        setElapsed(Math.floor((Date.now() - startTimeRef.current) / 1000))
      }, 1000)
    } else if (timerRef.current) {
      clearInterval(timerRef.current)
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current)
    }
  }, [phase])

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [transcript])

  function formatTime(s: number) {
    const m = Math.floor(s / 60)
    const sec = s % 60
    return `${m}:${sec.toString().padStart(2, '0')}`
  }

  async function startCalibration() {
    await start()
    setPhase('calibrating')
  }

  function startLiveCall() {
    setPhase('live')
    // Reset turn count for warm-up during the actual call
    turnCountRef.current = 0
    setTurnCount(0)
  }

  async function handleEnd() {
    stop()
    setPhase('summary')
    setSummaryLoading(true)
    try {
      const finalTranscript = transcript.filter((t) => t.is_final)
      const res = await fetch('/api/calls/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          transcript: finalTranscript,
          contactName,
          companyName,
          leadId,
          contactId,
          duration: elapsed,
        }),
      })
      const data = await res.json()
      if (data.success) {
        setSummaryText(data.summary)
        if (data.callSessionId) setCallSessionId(data.callSessionId)
      }
    } catch {
      setSummaryText('Erreur lors de la génération du résumé.')
    }
    setSummaryLoading(false)
  }

  async function saveSummary() {
    setSummarySaving(true)
    try {
      await fetch('/api/calls/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callSessionId,
          summary: summaryText,
          contactName,
          companyName,
          leadId,
          contactId,
        }),
      })
    } catch {
      // silent fail
    }
    setSummarySaving(false)
    onEnd({
      transcript: transcript.filter((t) => t.is_final),
      suggestions,
      duration: elapsed,
    })
  }

  // ── PHASE: Summary (post-call) ──
  if (phase === 'summary') {
    return (
      <div className="flex flex-col h-full">
        <div className="px-5 py-4 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-3">
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">{contactName}</p>
              <p className="text-xs text-[var(--text-tertiary)]">
                {companyName} · Appel terminé · {formatTime(elapsed)}
              </p>
            </div>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-lg mx-auto space-y-6">
            <div>
              <p className="text-[10px] font-medium text-[var(--text-tertiary)] uppercase tracking-wider mb-3">
                Résumé de l'appel
              </p>
              {summaryLoading ? (
                <div className="rounded-lg border border-[var(--border-color)] bg-[rgba(255,255,255,0.03)] p-5 text-center">
                  <svg
                    className="w-5 h-5 animate-spin text-[var(--text-tertiary)] mx-auto mb-2"
                    viewBox="0 0 24 24"
                    fill="none"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                  </svg>
                  <p className="text-xs text-[var(--text-tertiary)]">Génération du résumé...</p>
                </div>
              ) : (
                <textarea
                  value={summaryText}
                  onChange={(e) => setSummaryText(e.target.value)}
                  rows={8}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[rgba(255,255,255,0.03)] p-4 text-sm text-[var(--text-primary)] leading-relaxed resize-none outline-none focus:border-[var(--focus-border)]"
                />
              )}
              {!summaryLoading && (
                <p className="mt-2 text-[10px] text-[var(--text-tertiary)]">
                  Modifiez le résumé si nécessaire. Il sera sauvegardé dans la fiche entreprise.
                </p>
              )}
            </div>

            <div className="flex gap-2">
              <button
                onClick={() => {
                  onEnd({
                    transcript: transcript.filter((t) => t.is_final),
                    suggestions,
                    duration: elapsed,
                  })
                }}
                className="rounded-md border border-[var(--border-color)] px-4 py-2 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Passer
              </button>
              <button
                onClick={saveSummary}
                disabled={summaryLoading || summarySaving}
                className="flex-1 rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition"
              >
                {summarySaving ? 'Sauvegarde...' : 'Sauvegarder le résumé'}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ── PHASE: Choose (generate opener or not) ──
  if (phase === 'choose') {
    return (
      <div className="flex flex-col h-full">
        <div className="px-5 py-4 border-b border-[var(--border-color)]">
          <div className="flex items-center gap-3">
            <button
              onClick={onBack}
              className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                />
              </svg>
            </button>
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">{contactName}</p>
              <p className="text-xs text-[var(--text-tertiary)]">
                {companyName}
                {jobTitle ? ` · ${jobTitle}` : ''}
                {phone ? ` · ${phone}` : ''}
              </p>
            </div>
          </div>
        </div>
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="max-w-md w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-6 space-y-5">
            <div className="text-center space-y-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Accroche personnalisée?
              </h2>
              <p className="text-xs text-[var(--text-tertiary)]">
                Générer une accroche IA avec une phrase pour le secrétaire et une pour le prospect,
                adaptée au contexte de l'entreprise.
              </p>
            </div>
            <div className="space-y-2">
              <button
                onClick={() => {
                  generateOpener()
                  setPhase('opener')
                }}
                className="w-full rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] transition"
              >
                Oui, générer une accroche
              </button>
              <button
                onClick={() => {
                  setOpenerSkipped(true)
                  setPhase('opener')
                }}
                className="w-full rounded-md border border-[var(--border-color)] px-4 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition"
              >
                Non, passer directement au coaching
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ── PHASE: Preparation (opener + calibration on same page) ──
  if (phase !== 'live') {
    return (
      <div className="flex flex-col h-full">
        {/* Header with back button */}
        <div className="px-5 py-4 border-b border-[var(--border-color)]">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <button
                onClick={onBack}
                className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                  />
                </svg>
              </button>
              <div>
                <p className="text-sm font-medium text-[var(--text-primary)]">{contactName}</p>
                <p className="text-xs text-[var(--text-tertiary)]">
                  {companyName}
                  {jobTitle ? ` · ${jobTitle}` : ''}
                  {phone ? ` · ${phone}` : ''}
                </p>
              </div>
            </div>
            {phase === 'calibrating' && (
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                <span className="text-[10px] text-[var(--text-tertiary)]">Calibration...</span>
              </div>
            )}
            {calibrationDone && phase !== 'calibrating' && (
              <span className="text-[10px] text-[var(--emerald-text)]">✓ Voix calibrée</span>
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-lg mx-auto space-y-6">
            {/* Accroche */}
            {!openerSkipped && (
              <div>
                <p className="text-[10px] font-medium text-[var(--text-tertiary)] uppercase tracking-wider mb-3">
                  Votre accroche d'appel
                </p>
                {openerLoading ? (
                  <div className="rounded-lg border border-[var(--border-color)] bg-[rgba(255,255,255,0.03)] p-5 text-center">
                    <svg
                      className="w-5 h-5 animate-spin text-[var(--text-tertiary)] mx-auto mb-2"
                      viewBox="0 0 24 24"
                      fill="none"
                    >
                      <circle
                        className="opacity-25"
                        cx="12"
                        cy="12"
                        r="10"
                        stroke="currentColor"
                        strokeWidth="4"
                      />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    <p className="text-xs text-[var(--text-tertiary)]">
                      Génération de l'accroche...
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Gatekeeper phrase (shown for landline or always as reference) */}
                    {phoneType === 'landline' && (
                      <div className="rounded-lg border border-[var(--orange-border)]/30 bg-[var(--orange-bg)] p-4 space-y-2">
                        <p className="text-[10px] font-medium text-[var(--orange-text)] uppercase tracking-wider">
                          Si secrétaire
                        </p>
                        <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                          {openerGatekeeper}
                        </p>
                      </div>
                    )}

                    {/* Prospect phrase */}
                    <div
                      className={`rounded-lg border p-4 space-y-3 ${
                        phase === 'calibrating'
                          ? 'border-violet-500/30 bg-violet-500/5'
                          : 'border-[var(--border-color)] bg-[rgba(255,255,255,0.03)]'
                      }`}
                    >
                      <p className="text-[10px] font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
                        {phoneType === 'landline' ? 'Si prospect direct' : 'Accroche'}
                      </p>
                      <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                        {openerIntro}
                      </p>
                      {phase !== 'calibrating' && (
                        <p className="text-[10px] text-[var(--text-tertiary)] italic">
                          ↳ pause — attendez la réaction
                        </p>
                      )}
                      <p className="text-sm text-[var(--text-primary)] leading-relaxed">
                        {openerQuestion}
                      </p>
                      {phase === 'calibrating' && !calibrationDone && (
                        <p className="text-xs text-violet-400 animate-pulse mt-2">
                          En écoute... Lisez le texte ci-dessus à voix haute.
                        </p>
                      )}
                    </div>

                    {phoneType !== 'landline' && openerGatekeeper && (
                      <details className="text-[10px]">
                        <summary className="text-[var(--text-tertiary)] cursor-pointer hover:text-[var(--text-secondary)]">
                          Voir la phrase secrétaire (au cas où)
                        </summary>
                        <div className="mt-2 rounded-lg border border-[var(--border-color)] bg-[rgba(255,255,255,0.02)] p-3">
                          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                            {openerGatekeeper}
                          </p>
                        </div>
                      </details>
                    )}
                  </div>
                )}
                {!openerLoading && phase === 'opener' && (
                  <button
                    onClick={generateOpener}
                    className="mt-2 text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
                  >
                    Régénérer l'accroche
                  </button>
                )}
              </div>
            )}

            {/* Actions */}
            <div className="space-y-3">
              {phase === 'opener' && calibrationEnabled && !openerSkipped && (
                <>
                  <button
                    onClick={startCalibration}
                    disabled={openerLoading}
                    className="w-full rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition"
                  >
                    Calibrer ma voix
                  </button>
                  <p className="text-[10px] text-[var(--text-tertiary)] text-center">
                    Lisez l'accroche à voix haute pour que le système reconnaisse votre voix.
                  </p>
                </>
              )}

              {phase === 'opener' && (!calibrationEnabled || openerSkipped) && (
                <>
                  <button
                    onClick={async () => {
                      await start()
                      setPhase('live')
                    }}
                    disabled={openerLoading}
                    className="w-full rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] disabled:opacity-50 transition"
                  >
                    Lancer le coaching
                  </button>
                  <p className="text-[10px] text-[var(--text-tertiary)] text-center">
                    Appelez le prospect depuis votre téléphone ou outil habituel. Mettez en
                    haut-parleur.
                  </p>
                </>
              )}

              {(phase === 'ready' || calibrationDone) && phase !== 'calibrating' && (
                <>
                  <button
                    onClick={startLiveCall}
                    className="w-full rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] transition"
                  >
                    Lancer le coaching
                  </button>
                  <p className="text-[10px] text-[var(--text-tertiary)] text-center">
                    Appelez le prospect depuis votre téléphone ou outil habituel. Mettez en
                    haut-parleur.
                  </p>
                </>
              )}

              {phase === 'calibrating' && calibrationDone && (
                <button
                  onClick={startLiveCall}
                  className="w-full rounded-xl bg-[var(--btn-primary-bg)] px-4 py-2.5 text-sm font-medium text-white hover:bg-[var(--btn-primary-bg-hover)] transition"
                >
                  Lancer le coaching
                </button>
              )}
            </div>

            {/* Phone type indicator */}
            {phoneType === 'landline' && (
              <div className="rounded-md border border-[var(--border-color)] bg-[rgba(255,255,255,0.02)] px-3 py-2 flex items-center gap-2">
                <span className="text-[10px]">📞</span>
                <p className="text-[10px] text-[var(--text-tertiary)]">
                  Numéro fixe — barrage secrétaire probable
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    )
  }

  // ── PHASE: Live call ──
  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-5 py-4 border-b border-[var(--border-color)]">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <button
              onClick={handleEnd}
              className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition"
              title="Terminer et retour"
            >
              <svg
                className="w-4 h-4"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.5}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M10.5 19.5L3 12m0 0l7.5-7.5M3 12h18"
                />
              </svg>
            </button>
            <div>
              <p className="text-sm font-medium text-[var(--text-primary)]">{contactName}</p>
              <p className="text-xs text-[var(--text-tertiary)]">
                {companyName}
                {jobTitle ? ` · ${jobTitle}` : ''}
                {phone ? ` · ${phone}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span className="text-sm font-mono text-[var(--text-primary)]">
                {formatTime(elapsed)}
              </span>
            </div>
            <button
              onClick={() => setShowPrompt(!showPrompt)}
              className="text-[10px] text-[var(--text-tertiary)] hover:text-[var(--text-secondary)] transition"
            >
              {showPrompt ? 'Masquer config' : 'Config avancée'}
            </button>
          </div>
        </div>

        {showPrompt && (
          <div className="mb-3 rounded-md border border-[var(--border-color)] bg-[var(--bg-input)] p-3">
            <p className="text-[10px] font-medium text-[var(--text-tertiary)] uppercase tracking-wider mb-2">
              Prompt personnalisé (optionnel)
            </p>
            <textarea
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Ajoute des instructions spécifiques pour l'IA..."
              rows={3}
              className="w-full bg-transparent text-xs text-[var(--text-content)] leading-relaxed resize-none outline-none placeholder-[var(--text-tertiary)]"
            />
            <details className="mt-2">
              <summary className="text-[10px] text-[var(--text-tertiary)] cursor-pointer hover:text-[var(--text-secondary)]">
                Voir le contexte envoyé à l'IA
              </summary>
              <pre className="mt-2 text-[10px] text-[var(--text-tertiary)] whitespace-pre-wrap leading-relaxed">
                {contextBrief}
              </pre>
            </details>
          </div>
        )}

        <button
          onClick={handleEnd}
          className="w-full rounded-md border border-[var(--red-border)] bg-[var(--red-bg)] px-4 py-1.5 text-xs font-medium text-[var(--red-text)] hover:brightness-110 transition"
        >
          Terminer l'appel
        </button>

        {error && (
          <p className="mt-2 text-xs text-[var(--red-text)] bg-[var(--red-bg)] border border-[var(--red-border)]/40 rounded-md px-3 py-1.5">
            {error}
          </p>
        )}
      </div>

      {/* Content: Suggestions | Framework | Transcript */}
      <div className="flex-1 flex min-h-0">
        {/* LEFT: Suggestions */}
        <div className="flex-1 overflow-y-auto p-4">
          {/* Gatekeeper banner */}
          {latestStatus === 'barrage' && (
            <div className="rounded-md border border-[var(--orange-border)]/40 bg-[var(--orange-bg)] px-3 py-2 mb-3 flex items-center gap-2">
              <span className="text-xs">🔒</span>
              <p className="text-xs font-medium text-[var(--orange-text)]">
                Barrage secrétaire détecté — suggestions adaptées
              </p>
            </div>
          )}
          {latestStatus === 'transfert' && (
            <div className="rounded-md border border-[var(--emerald-border)]/40 bg-[var(--emerald-bg)] px-3 py-2 mb-3 space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-xs">✓</span>
                <p className="text-xs font-medium text-[var(--emerald-text)]">
                  Transfert en cours — votre accroche prospect est prête
                </p>
              </div>
              <div className="rounded border border-[var(--border-color)] bg-[rgba(255,255,255,0.03)] p-3 space-y-2">
                <p className="text-sm text-[var(--text-primary)]">{openerIntro}</p>
                <p className="text-[10px] text-[var(--text-tertiary)] italic">
                  ↳ pause — attendez la réaction
                </p>
                <p className="text-sm text-[var(--text-primary)]">{openerQuestion}</p>
              </div>
            </div>
          )}
          {!latestStatus && phoneType === 'landline' && suggestions.length === 0 && (
            <div className="rounded-md border border-[var(--border-color)] bg-[rgba(255,255,255,0.02)] px-3 py-2 mb-3 flex items-center gap-2">
              <span className="text-[10px]">📞</span>
              <p className="text-[10px] text-[var(--text-tertiary)]">
                Numéro fixe — barrage secrétaire probable
              </p>
            </div>
          )}

          <div className="flex items-center gap-2 mb-3">
            <p className="text-[10px] font-medium text-[var(--text-tertiary)] uppercase tracking-wider">
              Dites au prospect
            </p>
            {isProcessing && (
              <svg
                className="w-3 h-3 animate-spin text-[var(--text-tertiary)]"
                viewBox="0 0 24 24"
                fill="none"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
            )}
          </div>

          {suggestions.length === 0 && (
            <p className="text-xs text-[var(--text-tertiary)]">
              Les suggestions apparaîtront quand le prospect parlera...
            </p>
          )}

          <div className="space-y-3">
            {suggestions.map((s, i) => (
              <div
                key={s.id}
                className={`flex gap-3 transition ${i === 0 ? 'opacity-100' : 'opacity-40'}`}
              >
                <div
                  className={`flex-1 rounded-lg p-3 ${
                    i === 0 ? 'bg-[rgba(255,255,255,0.04)] border border-[var(--border-color)]' : ''
                  }`}
                >
                  <p
                    className={`leading-relaxed ${
                      i === 0
                        ? 'text-sm text-[var(--text-primary)]'
                        : 'text-xs text-[var(--text-secondary)]'
                    }`}
                  >
                    {s.text}
                  </p>
                </div>
                <div className="w-20 shrink-0 pt-3">
                  <span className="inline-flex items-center gap-1 text-[9px] font-medium text-[var(--text-tertiary)]">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        s.framework.includes('SPIN')
                          ? 'bg-blue-400'
                          : s.framework.includes('MEDDIC')
                            ? 'bg-emerald-400'
                            : s.framework.includes('Cialdini')
                              ? 'bg-violet-400'
                              : 'bg-slate-500'
                      }`}
                    />
                    {s.framework}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* RIGHT: Transcript */}
        <div className="w-64 overflow-y-auto p-3 border-l border-[var(--border-color)] bg-[rgba(255,255,255,0.01)]">
          <p className="text-[10px] font-medium text-[var(--text-tertiary)] uppercase tracking-wider mb-3">
            Transcription
          </p>
          {transcript.length === 0 && (
            <p className="text-[10px] text-[var(--text-tertiary)] animate-pulse">En écoute...</p>
          )}
          <div className="space-y-1.5">
            {transcript.map((seg, i) => (
              <div
                key={i}
                className={`text-[11px] leading-relaxed ${seg.is_final ? '' : 'opacity-40'}`}
              >
                <span
                  className={`inline-block w-1 h-1 rounded-full mr-1.5 ${
                    seg.speaker === 0
                      ? 'bg-emerald-400'
                      : seg.speaker === 1
                        ? 'bg-blue-400'
                        : 'bg-slate-500'
                  }`}
                />
                <span className="text-[var(--text-secondary)]">{seg.text}</span>
              </div>
            ))}
            <div ref={transcriptEndRef} />
          </div>
        </div>
      </div>
    </div>
  )
}
