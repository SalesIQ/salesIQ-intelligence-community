/**
 * Pre-flight LinkedIn action estimates for bulk operations.
 *
 * These are upper bounds shown to the user before launching an operation
 * that may generate many Unipile calls. Backend doesn't enforce them — the
 * estimate just informs the confirmation modal.
 */

/** Sales Navigator search returns ~20 people per page. */
const SALES_NAV_PEOPLE_PER_PAGE = 20

/** `searchLinkedInPeople` modes. */
export type FindContactsMode = 'decision_makers' | 'all_employees' | 'specific_title'

/** Estimate # LinkedIn actions a Sales Navigator import will generate. */
export function estimateSalesNavImport(pages: number): number {
  if (!Number.isFinite(pages) || pages <= 0) return 0
  // One search call per page + roughly one profile view per person returned.
  // The actual import code does a single search per page; the per-person
  // profile fetch happens later via enrich-cadence-contacts if needed. The
  // user-visible estimate uses the worst case so they're not surprised.
  return Math.ceil(pages) * (1 + SALES_NAV_PEOPLE_PER_PAGE)
}

/** Estimate # LinkedIn actions for find-contacts at a company. */
export function estimateFindContacts(mode: FindContactsMode): number {
  switch (mode) {
    case 'all_employees':
      // Up to 20 results returned, each may need a profile follow-up.
      return 1 + 20
    case 'decision_makers':
    case 'specific_title':
      // Capped at 5 results; one search + up to 5 profile views.
      return 1 + 5
  }
}

/** Estimate # LinkedIn actions for bulk-enriching N contacts missing a LinkedIn URL. */
export function estimateBulkEnrich(contactsMissingLinkedIn: number): number {
  if (!Number.isFinite(contactsMissingLinkedIn) || contactsMissingLinkedIn <= 0) return 0
  return Math.ceil(contactsMissingLinkedIn)
}
