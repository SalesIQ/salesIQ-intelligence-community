import type { UnipileJobResult } from './unipile'

export interface ProcessedLead {
  company_name: string
  domain: string | null
  country: string | null
  industry: string | null
  employee_count: number | null
  icp_score: number
  timing_score: number
  ai_summary: string
  signals: ProcessedSignal[]
  source: 'market' | 'linkedin'
}

export interface ProcessedSignal {
  type: 'HIRING' | 'FUNDRAISING' | 'EXPANSION' | 'NEWS'
  title: string
  description: string
  source_url: string
}

/**
 * Process LinkedIn job postings deterministically (no LLM).
 * A company posting sales/BD roles is a strong buying signal — icp_score defaults to 75.
 */
export function processLinkedInJobs(jobs: UnipileJobResult[]): ProcessedLead[] {
  console.log(`[SignalProcessor] Processing ${jobs.length} LinkedIn jobs...`)

  // Deduplicate by company name
  const seen = new Set<string>()
  const results: ProcessedLead[] = []

  for (const job of jobs) {
    if (!job.company_name) continue
    const key = job.company_name.toLowerCase().trim()
    if (seen.has(key)) continue
    seen.add(key)

    // Infer country from location string
    const location = job.location.toLowerCase()
    let country: string | null = null
    if (
      location.includes('switzerland') ||
      location.includes('suisse') ||
      location.includes('zürich') ||
      location.includes('zurich') ||
      location.includes('geneva') ||
      location.includes('genève') ||
      location.includes('basel') ||
      location.includes('bern')
    )
      country = 'Switzerland'
    else if (
      location.includes('germany') ||
      location.includes('deutschland') ||
      location.includes('berlin') ||
      location.includes('munich') ||
      location.includes('münchen') ||
      location.includes('hamburg') ||
      location.includes('frankfurt')
    )
      country = 'Germany'
    else if (
      location.includes('austria') ||
      location.includes('österreich') ||
      location.includes('wien') ||
      location.includes('vienna')
    )
      country = 'Austria'
    else if (
      location.includes('france') ||
      location.includes('paris') ||
      location.includes('lyon') ||
      location.includes('toulouse') ||
      location.includes('bordeaux') ||
      location.includes('marseille')
    )
      country = 'France'
    else if (
      location.includes('belgium') ||
      location.includes('belgique') ||
      location.includes('brussels') ||
      location.includes('bruxelles') ||
      location.includes('antwerp')
    )
      country = 'Belgium'
    else if (
      location.includes('netherlands') ||
      location.includes('amsterdam') ||
      location.includes('rotterdam') ||
      location.includes('eindhoven')
    )
      country = 'Netherlands'
    else if (location.includes('luxembourg')) country = 'Luxembourg'
    else if (
      location.includes('united kingdom') ||
      location.includes('london') ||
      location.includes('uk ')
    )
      country = 'United Kingdom'

    results.push({
      company_name: job.company_name,
      domain: null,
      country,
      industry: null,
      employee_count: null,
      icp_score: 75,
      timing_score: 80,
      ai_summary: `Recrute activement pour des postes commerciaux (${job.title}). Signal fort d'investissement dans la croissance des ventes.`,
      source: 'linkedin',
      signals: [
        {
          type: 'HIRING',
          title: job.title,
          description: `Poste commercial ouvert — ${job.location}`,
          source_url: job.url,
        },
      ],
    })
  }

  console.log(`[SignalProcessor] LinkedIn processing done — ${results.length} unique companies`)
  return results
}
