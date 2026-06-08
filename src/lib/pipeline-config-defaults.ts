export const DEFAULT_PIPELINE_CONFIG = {
  signal_types: [] as string[],
  job_titles: [
    'VP Sales',
    'Head of Sales',
    'Sales Director',
    'Business Development Manager',
    'SDR / Sales Development Representative',
    'Account Executive',
    'Chief Revenue Officer',
  ],
  locations: ['Suisse', 'France', 'Allemagne', 'Autriche', 'Belgique', 'Pays-Bas'],
  sectors: [
    'SaaS B2B',
    'Hardware / Manufacturing',
    'Fintech',
    'Healthtech',
    'Industrie / Automatisation',
  ],
  max_results: 10,
}

export interface PipelineRunConfig {
  signal_types: string[]
  job_titles: string[]
  locations: string[]
  sectors: string[]
  max_results: number
}
