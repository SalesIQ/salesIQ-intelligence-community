'use client'

import { useRef, useState, useCallback } from 'react'

export interface Suggestion {
  id: string
  text: string
  framework: string
  timestamp: number
  status?: 'barrage' | 'transfert' | null
}

// Common objection patterns matched locally for instant response (~0ms)
const PATTERN_CACHE: { pattern: RegExp; suggestion: string; framework: string }[] = [
  {
    pattern: /on a déjà|on utilise déjà|on est équipé/i,
    suggestion:
      "Qu'est-ce qui vous plaît le plus dans votre solution actuelle? Et s'il y avait une chose à améliorer, ce serait quoi?",
    framework: 'SPIN: Problème',
  },
  {
    pattern: /pas le budget|trop cher|pas les moyens/i,
    suggestion:
      'Je comprends. Combien vous coûte le problème actuel chaque mois, en temps passé par votre équipe?',
    framework: 'SPIN: Implication',
  },
  {
    pattern: /rappelez.moi|pas le moment|plus tard|recontactez/i,
    suggestion:
      'Bien sûr. Si je vous envoie un cas client de 2 minutes sur votre secteur, est-ce que vous y jetteriez un œil?',
    framework: 'Cialdini: Engagement',
  },
  {
    pattern: /c.est quoi exactement|expliquez.moi|comment ça marche/i,
    suggestion: "Avant de vous expliquer, qu'est-ce qui vous a poussé à prendre cet appel?",
    framework: 'SPIN: Situation',
  },
  {
    pattern: /envoyez.moi un email|par écrit|documentation/i,
    suggestion:
      "Absolument. Pour vous envoyer le bon document, qu'est-ce qui serait le plus utile pour vous: un cas client ou une démo courte? Et on se cale un créneau de 10 min pour en parler?",
    framework: 'MEDDIC: Decision process',
  },
  {
    pattern: /faut que j.en parle|pas le décideur|mon manager/i,
    suggestion:
      "Tout à fait. Quand vous en parlerez, quel sera son critère principal? Et est-ce qu'on pourrait faire un point rapide ensemble tous les trois?",
    framework: 'MEDDIC: Champion',
  },
  {
    pattern: /on est en pleine|pas dispo|surchargé/i,
    suggestion:
      'Je comprends totalement. Justement, est-ce que ce problème contribue à cette surcharge?',
    framework: 'SPIN: Implication',
  },
  {
    pattern: /intéress|curieux|dites.m.en plus/i,
    suggestion: 'Si on pouvait résoudre ce problème, quel impact ça aurait sur votre trimestre?',
    framework: 'MEDDIC: Metrics',
  },
]

interface UseCallCoachingOptions {
  companyName: string
  industry: string | null
  signals: string[]
  language?: string
  contextBrief?: string
  customPrompt?: string
  callObjective?: string
  aiModel?: string
}

export function useCallCoaching({
  companyName,
  industry,
  signals,
  language = 'fr',
  contextBrief = '',
  customPrompt = '',
  callObjective = 'cold_call',
  aiModel = 'haiku',
}: UseCallCoachingOptions) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [isProcessing, setIsProcessing] = useState(false)
  const lastRequestRef = useRef<AbortController | null>(null)
  const transcriptBufferRef = useRef<string[]>([])

  const addToBuffer = useCallback((text: string) => {
    transcriptBufferRef.current.push(text)
    // Keep last 60 seconds worth (~15 segments at 4s each)
    if (transcriptBufferRef.current.length > 15) {
      transcriptBufferRef.current = transcriptBufferRef.current.slice(-15)
    }
  }, [])

  const analyze = useCallback(
    async (prospectText: string) => {
      addToBuffer(prospectText)

      // 1. Check local pattern cache first (~0ms)
      for (const cached of PATTERN_CACHE) {
        if (cached.pattern.test(prospectText)) {
          const suggestion: Suggestion = {
            id: `cache-${Date.now()}`,
            text: cached.suggestion,
            framework: cached.framework,
            timestamp: Date.now(),
          }
          setSuggestions((prev) => [suggestion, ...prev].slice(0, 5))
          return
        }
      }

      // 2. No cache match → call Claude Haiku (streaming)
      lastRequestRef.current?.abort()
      const controller = new AbortController()
      lastRequestRef.current = controller
      setIsProcessing(true)

      try {
        const res = await fetch('/api/calls/coaching', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            transcript: transcriptBufferRef.current.join('\n'),
            lastUtterance: prospectText,
            companyName,
            industry,
            signals,
            language,
            contextBrief,
            customPrompt,
            callObjective,
            aiModel,
          }),
          signal: controller.signal,
        })

        if (!res.ok || !res.body) return

        // Stream the response
        const reader = res.body.getReader()
        const decoder = new TextDecoder()
        let fullText = ''
        const suggestionId = `ai-${Date.now()}`

        while (true) {
          const { done, value } = await reader.read()
          if (done) break
          fullText += decoder.decode(value, { stream: true })

          // Parse status tags: [BARRAGE] or [TRANSFERT] at the start
          let status: 'barrage' | 'transfert' | null = null
          let cleanText = fullText
          if (cleanText.startsWith('[BARRAGE]')) {
            status = 'barrage'
            cleanText = cleanText.replace('[BARRAGE]', '').trim()
          } else if (cleanText.startsWith('[TRANSFERT]')) {
            status = 'transfert'
            cleanText = cleanText.replace('[TRANSFERT]', '').trim()
          }

          // Parse framework tag from end of response: [SPIN: Implication]
          const frameworkMatch = cleanText.match(/\[([^\]]+)\]\s*$/)
          const framework = frameworkMatch ? frameworkMatch[1] : 'AI'
          const displayText = cleanText.replace(/\n?\[([^\]]+)\]\s*$/, '').trim()

          setSuggestions((prev) => {
            const existing = prev.find((s) => s.id === suggestionId)
            if (existing) {
              return prev.map((s) =>
                s.id === suggestionId ? { ...s, text: displayText, framework, status } : s,
              )
            }
            return [
              { id: suggestionId, text: displayText, framework, timestamp: Date.now(), status },
              ...prev,
            ].slice(0, 5)
          })
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
      } finally {
        setIsProcessing(false)
      }
    },
    [companyName, industry, signals, language, addToBuffer],
  )

  const clearSuggestions = useCallback(() => {
    setSuggestions([])
    transcriptBufferRef.current = []
  }, [])

  return { suggestions, isProcessing, analyze, clearSuggestions }
}
