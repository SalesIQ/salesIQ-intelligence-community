import Anthropic from '@anthropic-ai/sdk'
import { recordClaudeCall } from '@/lib/usage/record'

/**
 * Extract the main company name from an article title + snippet.
 * Method 1: Regex (free, tried first)
 * Method 2: Claude Haiku fallback (~$0.001/call)
 * Never throws.
 */
export async function extractCompanyName(
  title: string,
  snippet: string,
  workspaceId?: string,
): Promise<{ name: string | null; confidence: number }> {
  // Method 1 — Regex patterns
  const regexResult = extractByRegex(title, snippet)
  if (regexResult.name && regexResult.confidence >= 0.5) {
    return regexResult
  }

  // Method 2 — Claude Haiku fallback
  const haikuResult = await extractByHaiku(title, snippet, workspaceId)
  if (haikuResult.name) {
    return haikuResult
  }

  // Both methods failed
  return { name: null, confidence: 0 }
}

// ── Regex extraction ──────────────────────────────────────────────────────────

function extractByRegex(
  title: string,
  snippet: string,
): { name: string | null; confidence: number } {
  const text = `${title}. ${snippet}`

  // Pattern 1: "la société/startup/entreprise/groupe X"
  const pattern1 =
    /(?:la\s+société|l['']entreprise|le\s+groupe|la\s+startup|la\s+fintech|la\s+PME|la\s+scale-up)\s+([A-ZÀ-Ü][a-zà-ü]+(?:\s+[A-ZÀ-Ü][a-zà-ü]+)*)/i
  const match1 = text.match(pattern1)
  if (match1) return { name: cleanCompanyName(match1[1]), confidence: 0.7 }

  // Pattern 2: "X SA/AG/SAS/SARL/GmbH/SE/Ltd/Inc"
  const pattern2 =
    /([A-ZÀ-Ü][a-zà-ü]+(?:\s+[A-ZÀ-Ü][a-zà-ü]+)*)\s+(?:SA|AG|SAS|SARL|GmbH|SE|SA\/NV|Inc|Ltd|Sàrl|PLC)/
  const match2 = text.match(pattern2)
  if (match2) return { name: cleanCompanyName(match2[1]), confidence: 0.8 }

  // Pattern 3: "X lève/annonce/recrute/nomme/rachète/ouvre/inaugure"
  const pattern3 =
    /([A-ZÀ-Ü][a-zà-ü]+(?:\s+[A-ZÀ-Ü][a-zà-ü]+)*)\s+(?:lève|annonce|recrute|nomme|rachète|ouvre|inaugure|acquiert|signe|lance|dévoile|obtient|remporte|conclut)/
  const match3 = text.match(pattern3)
  if (match3) return { name: cleanCompanyName(match3[1]), confidence: 0.6 }

  // Pattern 4: "X raises/announces/acquires/hires/appoints"
  const pattern4 =
    /([A-ZÀ-Ü][a-zà-ü]+(?:\s+[A-ZÀ-Ü][a-zà-ü]+)*)\s+(?:raises|announces|acquires|hires|appoints|opens|launches|secures|closes|signs)/
  const match4 = text.match(pattern4)
  if (match4) return { name: cleanCompanyName(match4[1]), confidence: 0.6 }

  return { name: null, confidence: 0 }
}

// ── Haiku fallback ────────────────────────────────────────────────────────────

async function extractByHaiku(
  title: string,
  snippet: string,
  workspaceId?: string,
): Promise<{ name: string | null; confidence: number }> {
  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })

    const response = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 50,
      system: `Tu extrais le nom de l'entreprise principale mentionnée dans un article de presse.
Retourne UNIQUEMENT le nom de l'entreprise, rien d'autre. Pas de guillemets, pas de ponctuation.
Si aucune entreprise spécifique n'est mentionnée, retourne exactement NULL.`,
      messages: [
        {
          role: 'user',
          content: `Titre: ${title}\nDescription: ${snippet}`,
        },
      ],
    })
    if (workspaceId) await recordClaudeCall(workspaceId, 'signal-entity-extract', response)

    const text = response.content
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .filter((b: any) => b.type === 'text')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .map((b: any) => b.text)
      .join('')
      .trim()

    if (!text || text === 'NULL' || text === 'null' || text.length > 100) {
      return { name: null, confidence: 0 }
    }

    return { name: cleanCompanyName(text), confidence: 0.95 }
  } catch (error) {
    console.log(
      `[Entity] Haiku fallback failed: ${error instanceof Error ? error.message : 'unknown'}`,
    )
    return { name: null, confidence: 0 }
  }
}

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Clean company name: remove legal suffixes and extra whitespace.
 */
function cleanCompanyName(name: string): string {
  return name
    .replace(/\s+(SA|SAS|SARL|Sàrl|AG|GmbH|Ltd|Inc|LLC|PLC|SE|NV|BV|Corp)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}
