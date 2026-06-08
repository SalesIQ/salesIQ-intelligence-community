// One-shot runner for the leads → global_companies backfill.
// Usage: npx tsx --env-file=.env scripts/backfill-global-companies.ts
import { backfillFromLeads } from '../src/lib/global-companies/backfill-from-leads'

backfillFromLeads()
  .then((result) => {
    console.log('\nResult:', JSON.stringify(result, null, 2))
    process.exit(0)
  })
  .catch((err) => {
    console.error('Fatal:', err)
    process.exit(1)
  })
