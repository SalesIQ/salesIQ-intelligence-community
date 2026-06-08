import Anthropic from '@anthropic-ai/sdk'
import { serperMultiSearch, formatSerperForClaude } from './serper'
import type { SearchPair } from './serper'
import { recordClaudeCall } from '@/lib/usage/record'

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

// ── Types ─────────────────────────────────────────────────────────────────────

export interface SignalResult {
  type: 'HIRING' | 'FUNDRAISING' | 'EXPANSION' | 'NEWS'
  title: string
  description: string
  source_url: string
}

export interface LeadResult {
  company_name: string
  domain: string
  country: string
  industry: string
  employee_count: number | null
  signals: SignalResult[]
  icp_score: number
  timing_score: number
  ai_summary: string
  ai_reason: string
}

export interface ProspectSignal {
  type: string
  label: string
  description: string
}

// ── JSON parsing with truncation repair ───────────────────────────────────────

function parseLeadsFromJSON(text: string): LeadResult[] {
  try {
    const cleaned = text.replace(/```json\s*/g, '').replace(/```\s*/g, '')
    const start = cleaned.indexOf('{')
    if (start === -1) {
      console.error('[Discovery] No JSON found in response')
      return []
    }

    let depth = 0
    let end = -1
    for (let i = start; i < cleaned.length; i++) {
      if (cleaned[i] === '{') depth++
      if (cleaned[i] === '}') depth--
      if (depth === 0) {
        end = i
        break
      }
    }

    if (end !== -1) {
      const parsed = JSON.parse(cleaned.slice(start, end + 1)) as { leads?: LeadResult[] }
      console.log('[Discovery] Parsed', parsed.leads?.length ?? 0, 'leads')
      return Array.isArray(parsed.leads) ? parsed.leads : []
    }

    console.log('[Discovery] JSON truncated, repairing...')
    let truncated = cleaned.slice(start)
    const lastComma = truncated.lastIndexOf(',')
    if (lastComma > 0) truncated = truncated.slice(0, lastComma)
    let openBraces = 0
    let openBrackets = 0
    for (const ch of truncated) {
      if (ch === '{') openBraces++
      if (ch === '}') openBraces--
      if (ch === '[') openBrackets++
      if (ch === ']') openBrackets--
    }
    truncated += ']'.repeat(Math.max(0, openBrackets)) + '}'.repeat(Math.max(0, openBraces))
    const repaired = JSON.parse(truncated) as { leads?: LeadResult[] }
    console.log('[Discovery] Repair succeeded:', repaired.leads?.length ?? 0, 'leads')
    return Array.isArray(repaired.leads) ? repaired.leads : []
  } catch (error) {
    console.error('[Discovery] JSON parse error:', error)
    return []
  }
}

// ── Step 0: Haiku parser prompt ───────────────────────────────────────────────

const PARSER_SYSTEM = `Tu es un assistant de recherche. Ton rôle : transformer la requête utilisateur en recherches Google optimisées.

Génère 1 à 3 paires {query, type} où :
- query : requête Google courte mais qui CONSERVE les signaux et critères importants de l'utilisateur
- type : "news" ou "search" uniquement

Quand utiliser chaque type :
- "news" : signaux récents (levée de fonds, recrutement, expansion, nouveau contrat, nouveau chantier)
- "search" : recherches sectorielles, listes, annuaires, classements

Règles CRITIQUES :
- CONSERVE TOUJOURS les signaux de la requête originale (recrute, lève des fonds, nouveau chantier, etc.)
- Ne simplifie JAMAIS en retirant le signal. "robotique qui recrute" → "robotique recrute", PAS "robotique" seul
- Varie les formulations entre les queries (synonymes, angles différents)
- Ajoute l'année (2026) dans les queries news
- Maximum 3 paires

Si la requête est une recherche LOCALE (artisans, commerces locaux, entreprises par ville sans signal business), retourne :
{"is_local":true}
L'utilisateur sera redirigé vers Google Maps.

Sinon retourne :
{"searches":[{"query":"signal conservé dans la query","type":"news"}],"country":"fr","language":"fr"}`

// ── Step 2: Extraction prompt builder ─────────────────────────────────────────

function buildExtractionPrompt(prospectSignals?: ProspectSignal[]): string {
  const signalsSection =
    prospectSignals && prospectSignals.length > 0
      ? `\nSIGNAUX À PRIORISER (configurés par l'utilisateur) :\n${prospectSignals.map((s) => `- ${s.type} (${s.label}) : ${s.description}`).join('\n')}\n\nPriorise ces signaux. Si tu détectes un de ces signaux chez une entreprise, augmente son timing_score.\n`
      : ''

  return `Tu es un expert en intelligence commerciale B2B. On te fournit des résultats Google (Search et News).

Ton rôle : extraire TOUTES les organisations mentionnées (entreprises, startups, institutions, associations, cabinets, etc.) qui correspondent à la requête originale et les structurer en leads.
${signalsSection}
RÈGLES :
- Extrais TOUTES les organisations mentionnées dans les résultats ET les articles qui correspondent à la requête originale, même celles citées en passant
- EXCLURE les organisations qui ne sont PAS le sujet de la recherche : si la requête cherche des startups, exclure les cabinets de conseil, fonds d'investissement, médias, banques d'affaires qui sont juste mentionnés comme sources ou investisseurs. MAIS si la requête cherche spécifiquement des banques, des fonds, ou des cabinets, les INCLURE.
- INCLURE : toute organisation qui est un prospect potentiel selon la requête, même si elle est juste mentionnée à côté d'une autre
- Ne fabrique JAMAIS de noms, montants ou dates
- N'INVENTE JAMAIS de signaux. Un signal doit être un ÉVÉNEMENT RÉCENT VÉRIFIABLE mentionné explicitement dans les résultats. Si aucun signal n'est mentionné, retourne "signals": []
- Score ICP (0-100) : compatibilité avec le profil client
- Score Timing (0-100) : urgence basée sur les signaux. Pas de signal = timing 20-30. Signal vague = 40-50. Signal récent et précis = 70-95
- Différencie fortement les scores

CRITICAL OUTPUT RULES:
- Return ONLY raw JSON. No markdown, no \`\`\`, no text before or after.
- ai_summary : 1 phrase max
- ai_reason : max 10 mots
- signal title/description : max 10 mots each
- Maximum 2 signals par entreprise
JSON format:
{"leads":[{"company_name":"string","domain":"string","country":"string","industry":"string","employee_count":null,"signals":[{"type":"HIRING","title":"short","description":"short","source_url":"url"}],"icp_score":75,"timing_score":60,"ai_summary":"One sentence.","ai_reason":"Short reason"}]}`
}

// ── Main search function ─────────────────────────────────────────────────────

export async function searchLeadsWithClaude(
  query: string,
  previousSearches: string[],
  _filters?: undefined,
  prospectSignals?: ProspectSignal[],
  workspaceId?: string,
): Promise<LeadResult[]> {
  const searchStart = Date.now()

  // ── STEP 0: Haiku parser — transform query into optimized Serper searches ──

  console.log(`[Discovery] Step 0: Haiku parser — "${query}"`)

  const parserInput =
    previousSearches.length > 0
      ? `${query}\n\n(Recherches précédentes à varier : ${previousSearches.slice(0, 3).join(', ')})`
      : query

  const parserResponse = await client.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 300,
    system: PARSER_SYSTEM,
    messages: [{ role: 'user', content: parserInput }],
  })

  const parserCost =
    (parserResponse.usage.input_tokens / 1_000_000) * 1 +
    (parserResponse.usage.output_tokens / 1_000_000) * 5
  console.log(
    `[Discovery] Step 0: ${parserResponse.usage.input_tokens}in/${parserResponse.usage.output_tokens}out — $${parserCost.toFixed(4)}`,
  )

  if (workspaceId) await recordClaudeCall(workspaceId, 'deep-search-parser', parserResponse)

  const parserText = parserResponse.content
    .filter((b) => b.type === 'text')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((b: any) => b.text)
    .join('')

  // Parse Haiku's response
  let searches: SearchPair[] = [{ query, type: 'search' }] // fallback
  let country = 'fr'
  let language = 'fr'

  try {
    const cleaned = parserText.replace(/```json\s*/g, '').replace(/```\s*/g, '')
    const start = cleaned.indexOf('{')
    const end = cleaned.lastIndexOf('}')
    if (start !== -1 && end !== -1) {
      const parsed = JSON.parse(cleaned.slice(start, end + 1))
      // Check if query is local → return empty with redirect flag
      if (parsed.is_local) {
        console.log('[Discovery] Step 0: Local query detected, redirecting to Google Maps')
        return { leads: [], isLocal: true } as any
      }
      if (Array.isArray(parsed.searches) && parsed.searches.length > 0) {
        searches = parsed.searches.slice(0, 3).map((s: { query: string; type: string }) => ({
          query: s.query,
          type: (['search', 'news'].includes(s.type) ? s.type : 'search') as 'search' | 'news',
        }))
      }
      if (parsed.country) country = parsed.country
      if (parsed.language) language = parsed.language
    }
  } catch {
    console.warn('[Discovery] Step 0: Failed to parse Haiku response, using fallback')
  }

  console.log(
    `[Discovery] Step 0: ${searches.length} searches — ${searches.map((s) => `${s.type}:"${s.query}"`).join(', ')} — country: ${country}`,
  )

  // ── STEP 1: Serper.dev searches in parallel ────────────────────────────

  console.log('[Discovery] Step 1: Serper.dev searches...')

  const serperData = await serperMultiSearch(searches, {
    country,
    language,
    workspaceId,
    operation: 'deep-search',
  })

  if (serperData.totalResults === 0) {
    console.log('[Discovery] Step 1: 0 results from Serper')
    return []
  }

  const serperText = formatSerperForClaude(serperData)
  const serperCost = serperData.callsMade * 0.001
  console.log(
    `[Discovery] Step 1: ${serperData.totalResults} results, ${serperText.length} chars, ${serperData.callsMade} calls — $${serperCost.toFixed(4)}`,
  )

  // ── STEP 1b: Haiku identifies 2 best URLs to fetch for deeper extraction ──

  let articlesText = ''
  if (serperData.results.length > 0) {
    console.log('[Discovery] Step 1b: Haiku selecting URLs to fetch...')

    const titlesForHaiku = serperData.results
      .map((r, i) => `${i + 1}. [${r.type}] ${r.title}`)
      .join('\n')

    const urlPickerResponse = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 50,
      system: `Tu reçois une liste de titres d'articles provenant de résultats Google.
Identifie les 2 articles les plus susceptibles de LISTER PLUSIEURS entreprises (classements, roundups, rapports sectoriels, articles mentionnant plusieurs sociétés).
Ne choisis PAS les articles qui parlent d'UNE SEULE entreprise.
Si AUCUN article ne semble contenir une liste d'entreprises, retourne "0".
Retourne UNIQUEMENT les numéros séparés par une virgule (ex: "3,7") ou "0".`,
      messages: [{ role: 'user', content: titlesForHaiku }],
    })
    if (workspaceId)
      await recordClaudeCall(workspaceId, 'deep-search-url-picker', urlPickerResponse)

    const pickerCost =
      (urlPickerResponse.usage.input_tokens / 1_000_000) * 1 +
      (urlPickerResponse.usage.output_tokens / 1_000_000) * 5
    const pickerText = urlPickerResponse.content
      .filter((b) => b.type === 'text')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text)
      .join('')
      .trim()

    console.log(`[Discovery] Step 1b: Haiku picked "${pickerText}" — $${pickerCost.toFixed(4)}`)

    // ── STEP 1c: Fetch selected URLs ──────────────────────────────────────

    if (pickerText !== '0') {
      const indices = pickerText
        .split(',')
        .map((s) => parseInt(s.trim()))
        .filter((n) => !isNaN(n) && n > 0 && n <= serperData.results.length)
      const urlsToFetch = indices.slice(0, 2).map((i) => serperData.results[i - 1])

      for (const result of urlsToFetch) {
        if (!result.link) continue
        try {
          console.log(`[Discovery] Step 1c: Fetching ${result.link}...`)
          const res = await fetch(result.link, {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
              'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
            },
            signal: AbortSignal.timeout(8000),
            redirect: 'follow',
          })
          if (res.ok) {
            const html = await res.text()
            const text = html
              .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
              .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
              .replace(/<[^>]*>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .slice(0, 5000)
            if (text.length > 200) {
              articlesText += `\n=== ARTICLE COMPLET: ${result.title} ===\n${text}\n`
              console.log(`[Discovery] Step 1c: ✓ Fetched ${result.link} (${text.length} chars)`)
            }
          } else {
            console.log(`[Discovery] Step 1c: ✗ HTTP ${res.status} for ${result.link}`)
          }
        } catch {
          console.log(`[Discovery] Step 1c: ✗ Failed to fetch ${result.link}`)
        }
      }
    }
  }

  // ── STEP 2: Sonnet extracts leads from Serper results + articles ────────

  console.log('[Discovery] Step 2: Sonnet extraction...')

  let userMessage = `Requête originale : ${query}\n\n${serperText}`
  if (articlesText) {
    userMessage += `\n${articlesText}`
  }

  const response = await client.messages.create({
    model: 'claude-sonnet-4-6',
    max_tokens: 4000,
    system: buildExtractionPrompt(prospectSignals),
    messages: [{ role: 'user', content: userMessage }],
  })
  if (workspaceId) await recordClaudeCall(workspaceId, 'deep-search-extraction', response)

  const inputTokens = response.usage.input_tokens
  const outputTokens = response.usage.output_tokens
  const claudeCost = (inputTokens / 1_000_000) * 3 + (outputTokens / 1_000_000) * 15
  const totalCost = parserCost + serperCost + claudeCost

  console.log(
    `[Discovery] Step 2: ${inputTokens}in/${outputTokens}out — Claude: $${claudeCost.toFixed(4)}`,
  )
  console.log(
    `[Discovery] Total: $${totalCost.toFixed(4)} (parser: $${parserCost.toFixed(4)} + serper: $${serperCost.toFixed(4)} + sonnet: $${claudeCost.toFixed(4)}${articlesText ? ' + articles fetched' : ''}) — ${Date.now() - searchStart}ms`,
  )
  console.log(`[Discovery] Stop reason: ${response.stop_reason}`)

  const allText = response.content
    .filter((b) => b.type === 'text')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .map((b: any) => b.text)
    .join('\n')

  if (!allText) {
    console.error('[Discovery] No text in Claude response')
    return []
  }

  return parseLeadsFromJSON(allText)
}
