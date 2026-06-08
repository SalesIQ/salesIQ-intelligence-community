'use client'

import { useRef, useState, useCallback } from 'react'

export interface TranscriptSegment {
  speaker: number
  text: string
  timestamp: number
  is_final: boolean
}

interface ContactContext {
  firstName?: string | null
  lastName?: string | null
  jobTitle?: string | null
  companyName?: string
  industry?: string | null
  country?: string | null
  employeeCount?: number | null
}

interface SalesContext {
  salesName?: string | null
  salesLastName?: string | null
  salesCompany?: string | null
}

interface UseAudioStreamOptions {
  onTranscript: (segment: TranscriptSegment) => void
  onError: (error: string) => void
  contact?: ContactContext
  sales?: SalesContext
  calibrationEnabled?: boolean
}

function buildKeyterms(contact?: ContactContext, sales?: SalesContext): string[] {
  const terms: string[] = []
  // Sales terms (for speaker identification)
  if (sales?.salesLastName) terms.push(sales.salesLastName)
  if (sales?.salesName && sales.salesName !== sales.salesLastName) terms.push(sales.salesName)
  if (sales?.salesCompany) terms.push(sales.salesCompany)
  // Prospect terms (for transcription accuracy)
  if (contact?.lastName) terms.push(contact.lastName)
  if (contact?.firstName) terms.push(contact.firstName)
  if (contact?.companyName) terms.push(contact.companyName)
  return terms.filter((t) => t.length > 1)
}

function buildAssemblyAIPrompt(contact?: ContactContext): string {
  // Determine language based on country
  const country = contact?.country?.toLowerCase() || ''
  const isSwitzerland =
    country.includes('suisse') || country.includes('switzerland') || country.includes('schweiz')
  const lang = isSwitzerland ? 'French and possibly Swiss German' : 'French and possibly English'

  // Build contact description
  const parts: string[] = []
  const name = [contact?.firstName, contact?.lastName].filter(Boolean).join(' ')
  if (name) parts.push(name)
  if (contact?.jobTitle) parts.push(contact.jobTitle)
  if (contact?.companyName) parts.push(`at ${contact.companyName}`)

  const companyParts: string[] = []
  if (contact?.employeeCount) companyParts.push(`a ${contact.employeeCount}-employee company`)
  if (contact?.industry) companyParts.push(`in the ${contact.industry} sector`)
  if (contact?.country) companyParts.push(`based in ${contact.country}`)
  if (companyParts.length > 0) parts.push(companyParts.join(' '))

  const contactDesc =
    parts.length > 0 ? `Speaker B is ${parts.join(', ')}.` : 'Speaker B is the prospect.'

  return `Transcribe ${lang}. Transcribe verbatim. Rules:
Always include punctuation in output.
Use period/question mark ONLY for complete sentences.
Use comma for mid-sentence pauses.
Use no punctuation for incomplete trailing speech.
Include spoken filler words, hesitations, repetitions and false starts when clearly spoken.
Context: B2B outbound sales call. Speaker A is the prospect who answers the phone. ${contactDesc} Speaker B is the sales rep initiating the call. The conversation may include English business terms mixed into French (pipeline, ROI, KPI, meeting, follow-up).`
}

export function useAudioStream({
  onTranscript,
  onError,
  contact,
  sales,
  calibrationEnabled = false,
}: UseAudioStreamOptions) {
  const [isListening, setIsListening] = useState(false)
  const wsRef = useRef<WebSocket | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const processorRef = useRef<ScriptProcessorNode | null>(null)
  const contextRef = useRef<AudioContext | null>(null)

  const start = useCallback(async () => {
    try {
      // Get temporary token from backend
      const tokenRes = await fetch('/api/calls/stream-token')
      const { token } = await tokenRes.json()
      if (!token) {
        onError("Impossible d'obtenir un token AssemblyAI")
        return
      }

      // Get microphone access
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: 16000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      })
      streamRef.current = stream

      // Build the AssemblyAI prompt and keyterms
      const prompt = buildAssemblyAIPrompt(contact)
      const keyterms = buildKeyterms(contact, sales)

      // Build WebSocket URL with u3-rt-pro params
      const params = new URLSearchParams({
        speech_model: 'u3-rt-pro',
        sample_rate: '16000',
        speaker_labels: 'true',
        max_speakers: '2',
        min_turn_silence: '300',
        max_turn_silence: '1200',
        language_detection: 'true',
        vad_threshold: '0.4',
        prompt,
        token,
      })
      if (keyterms.length > 0) {
        params.set('keyterms_prompt', JSON.stringify(keyterms))
      }

      console.log('AssemblyAI connecting with params:', Object.fromEntries(params.entries()))

      const ws = new WebSocket(`wss://streaming.assemblyai.com/v3/ws?${params.toString()}`)
      wsRef.current = ws

      ws.onopen = () => {
        setIsListening(true)

        // Create AudioContext to get raw PCM data
        const audioContext = new AudioContext({ sampleRate: 16000 })
        contextRef.current = audioContext
        const source = audioContext.createMediaStreamSource(stream)

        // Send PCM chunks (~256ms each)
        const processor = audioContext.createScriptProcessor(4096, 1, 1)
        processorRef.current = processor

        processor.onaudioprocess = (e) => {
          if (ws.readyState !== WebSocket.OPEN) return

          const inputData = e.inputBuffer.getChannelData(0)
          const pcm16 = new Int16Array(inputData.length)
          for (let i = 0; i < inputData.length; i++) {
            const s = Math.max(-1, Math.min(1, inputData[i]))
            pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff
          }
          ws.send(pcm16.buffer)
        }

        source.connect(processor)
        processor.connect(audioContext.destination)
      }

      // Speaker tracking
      // speaker 0 = prospect/secrétaire (vert), speaker 1 = commercial (bleu), -1 = inconnu (gris)
      let commercialLabel: string | null = null

      // Build name patterns for commercial detection
      const salesPatterns: string[] = []
      if (sales?.salesLastName) salesPatterns.push(sales.salesLastName.toLowerCase())
      if (sales?.salesCompany) salesPatterns.push(sales.salesCompany.toLowerCase())

      function textContainsSalesIdentity(text: string): boolean {
        if (salesPatterns.length === 0) return false
        const lower = text.toLowerCase()
        return salesPatterns.some((p) => lower.includes(p))
      }

      ws.onmessage = (event) => {
        const data = JSON.parse(event.data)

        if (data.type === 'Turn' && data.transcript) {
          const isFinal = data.end_of_turn === true
          const text = data.transcript.trim()
          if (!text) return

          const label = data.speaker_label || 'UNKNOWN'
          console.log('AssemblyAI turn:', {
            label,
            isFinal,
            commercialLabel,
            text: text.slice(0, 40),
          })

          let speaker: number

          // Name-based detection: if the text contains the commercial's name or company, lock that label
          if (
            !commercialLabel &&
            label !== 'UNKNOWN' &&
            isFinal &&
            textContainsSalesIdentity(text)
          ) {
            commercialLabel = label
            console.log(
              'Commercial label locked (name detected):',
              label,
              'text:',
              text.slice(0, 50),
            )
          }

          if (label === 'UNKNOWN') {
            speaker = -1 // inconnu (gris), pas de suggestion
          } else if (calibrationEnabled) {
            // Calibration mode: first speaker = commercial (they read the opener)
            if (!commercialLabel && isFinal) {
              commercialLabel = label
              console.log('Commercial label locked (calibration):', label)
            }
            if (commercialLabel && label === commercialLabel) {
              speaker = 1 // commercial (bleu)
            } else if (commercialLabel && label !== commercialLabel) {
              speaker = 0 // prospect (vert)
            } else {
              speaker = 1 // during calibration, assume commercial
            }
          } else if (commercialLabel) {
            // Commercial identified (by name): everything else = prospect
            speaker = label === commercialLabel ? 1 : 0
          } else {
            // Commercial not yet identified: everything is unknown
            speaker = -1
          }

          onTranscript({
            speaker,
            text,
            timestamp: Date.now(),
            is_final: isFinal,
          })
        }
      }

      ws.onerror = (e) => {
        console.error('AssemblyAI WS error:', e)
        onError('Connexion AssemblyAI perdue')
      }
      ws.onclose = (e) => {
        console.log('AssemblyAI WS closed:', e.code, e.reason)
        if (e.code !== 1000 && e.code !== 1005)
          onError(`Connexion AssemblyAI fermée (${e.code}: ${e.reason || 'aucune raison'})`)
        setIsListening(false)
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        onError('Accès au micro refusé. Autorisez le micro dans les paramètres du navigateur.')
      } else {
        onError("Erreur d'accès au micro")
      }
    }
  }, [onTranscript, onError, contact, sales, calibrationEnabled])

  const stop = useCallback(() => {
    processorRef.current?.disconnect()
    contextRef.current?.close()
    streamRef.current?.getTracks().forEach((t) => t.stop())
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'Terminate' }))
      wsRef.current.close(1000)
    }
    setIsListening(false)
  }, [])

  return { isListening, start, stop }
}
