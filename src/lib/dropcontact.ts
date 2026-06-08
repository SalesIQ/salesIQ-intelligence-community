/**
 * Dropcontact API integration.
 *
 * Asynchronous API: POST to submit, then poll GET for results.
 * Used as primary enrichment source before Lusha (cheaper).
 *
 * Starter plan: email + phone only (no company data).
 */

import { recordProviderCall } from '@/lib/usage/record'
import { consumeCredits } from '@/lib/credits/service'
import { ENRICH_CREDIT_COST } from '@/lib/credits/cost'

const API_BASE = 'https://api.dropcontact.com/v1/enrich/all'
const MAX_POLL_ATTEMPTS = 10
const POLL_INTERVAL_MS = 2000

interface DropcontactEmail {
  email: string
  qualification: string // "nominative@pro", "generic@pro", etc.
}

export interface DropcontactResult {
  // Contact
  email: string | null // best nominative email
  genericEmail: string | null // generic company email (contact@, info@)
  phone: string | null
  mobilePhone: string | null
  jobTitle: string | null
  jobLevel: string | null
  jobFunction: string | null
  linkedin: string | null
  // Company
  website: string | null
  siren: string | null
  siret: string | null
  siretAddress: string | null
  siretZip: string | null
  siretCity: string | null
  country: string | null
  nbEmployees: string | null
  naf5Code: string | null
  naf5Description: string | null
  companyLinkedin: string | null
  companyTurnover: string | null
  companyResults: string | null
  vat: string | null
}

/**
 * Enrich a contact via Dropcontact.
 * Returns null if the API fails or no data found.
 */
export interface DropcontactInput {
  firstName: string
  lastName: string
  companyName: string
  email?: string | null
  phone?: string | null
  linkedin?: string | null
  website?: string | null
  companyLinkedin?: string | null
  siren?: string | null
  siret?: string | null
  country?: string | null
  jobTitle?: string | null
}

export async function dropcontactEnrich(
  input: DropcontactInput,
  workspaceId?: string,
): Promise<DropcontactResult | null> {
  const apiKey = process.env.DROPCONTACT_API_KEY
  if (!apiKey) {
    console.log('[dropcontact] No API key configured, skipping')
    return null
  }

  try {
    // Step 1: Submit enrichment request
    console.log(
      `[dropcontact] Submitting: "${input.firstName}" "${input.lastName}" @ "${input.companyName}"`,
    )

    // Build data object with all available fields for maximum precision
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const contactData: Record<string, any> = {
      first_name: input.firstName,
      last_name: input.lastName,
      company: input.companyName,
    }
    if (input.email) contactData.email = input.email
    if (input.phone) contactData.phone = input.phone
    if (input.linkedin) contactData.linkedin = input.linkedin
    if (input.website) contactData.website = input.website
    if (input.companyLinkedin) contactData.company_linkedin = input.companyLinkedin
    if (input.siren) contactData.num_siren = input.siren
    if (input.siret) contactData.siret = input.siret
    if (input.country) contactData.country = input.country
    if (input.jobTitle) contactData.job = input.jobTitle

    const submitRes = await fetch(API_BASE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Access-Token': apiKey,
      },
      body: JSON.stringify({
        data: [contactData],
        siren: true,
        language: 'fr',
      }),
    })

    if (!submitRes.ok) {
      console.error(`[dropcontact] Submit failed: ${submitRes.status}`)
      return null
    }

    const submitData = await submitRes.json()

    if (submitData.error || !submitData.request_id) {
      console.error('[dropcontact] Submit error:', submitData)
      return null
    }

    const requestId = submitData.request_id
    console.log(
      `[dropcontact] Request submitted: ${requestId}, credits left: ${submitData.credits_left}`,
    )

    // Step 2: Poll for results (up to 60s)
    for (let attempt = 0; attempt < MAX_POLL_ATTEMPTS; attempt++) {
      await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))

      const pollRes = await fetch(`${API_BASE}/${requestId}`, {
        headers: { 'X-Access-Token': apiKey },
      })

      if (pollRes.status === 200) {
        const pollData = await pollRes.json()
        console.log(
          `[dropcontact] Poll 200 response:`,
          JSON.stringify({
            success: pollData.success,
            dataLength: pollData.data?.length ?? 0,
            hasEmail: pollData.data?.[0]?.email ? true : false,
            error: pollData.error,
          }),
        )

        if (pollData.success && pollData.data?.length > 0) {
          const contact = pollData.data[0]
          const parsed = parseResult(contact)
          // Dropcontact bills only when an email is actually found.
          if (workspaceId && parsed.email) {
            await recordProviderCall(workspaceId, 'dropcontact', 'enrich-contact', 1)
            await consumeCredits(workspaceId, 'enrichment', ENRICH_CREDIT_COST, 'enrich-contact')
          }
          return parsed
        }

        // success:false with 200 can mean still processing (Dropcontact quirk)
        if (!pollData.success && !pollData.error) {
          console.log(
            `[dropcontact] 200 with success:false, treating as still processing (attempt ${attempt + 1}/${MAX_POLL_ATTEMPTS})`,
          )
          continue
        }

        // No data found
        console.log('[dropcontact] No data found')
        return null
      }

      if (pollRes.status === 202) {
        // Still processing
        console.log(`[dropcontact] Still processing (attempt ${attempt + 1}/${MAX_POLL_ATTEMPTS})`)
        continue
      }

      // Unexpected status
      console.error(`[dropcontact] Poll unexpected status: ${pollRes.status}`)
      return null
    }

    console.log('[dropcontact] Polling timeout after 60s')
    return null
  } catch (error) {
    console.error('[dropcontact] Error:', error instanceof Error ? error.message : error)
    return null
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function parseResult(data: any): DropcontactResult {
  // Email: separate nominative from generic
  let email: string | null = null
  let genericEmail: string | null = null
  if (data.email && Array.isArray(data.email)) {
    const nominative = data.email.find((e: DropcontactEmail) =>
      e.qualification?.includes('nominative'),
    )
    const generic = data.email.find((e: DropcontactEmail) => e.qualification?.includes('generic'))
    email = nominative?.email || null
    genericEmail = generic?.email || null
    // If no nominative found, use any pro email as direct
    if (!email) {
      const pro = data.email.find(
        (e: DropcontactEmail) =>
          e.qualification?.includes('pro') && !e.qualification?.includes('generic'),
      )
      email = pro?.email || null
    }
  }

  const result: DropcontactResult = {
    // Contact
    email,
    genericEmail,
    phone: data.phone || null,
    mobilePhone: data.mobile_phone || null,
    jobTitle: data.job || null,
    jobLevel: data.job_level || null,
    jobFunction: data.job_function || null,
    linkedin: data.linkedin || null,
    // Company
    website: data.website || null,
    siren: data.siren?.replace(/\s/g, '') || null,
    siret: data.siret?.replace(/\s/g, '') || null,
    siretAddress: data.siret_address || null,
    siretZip: data.siret_zip || null,
    siretCity: data.siret_city || null,
    country: data.country || null,
    nbEmployees: data.nb_employees || null,
    naf5Code: data.naf5_code || null,
    naf5Description: data.naf5_des || null,
    companyLinkedin: data.company_linkedin || null,
    companyTurnover: data.company_turnover || null,
    companyResults: data.company_results || null,
    vat: data.vat || null,
  }

  // Log all non-null fields for debugging
  const foundFields = Object.entries(result)
    .filter(([, v]) => v !== null)
    .map(([k]) => k)
  console.log(`[dropcontact] Result: ${foundFields.length} fields found: ${foundFields.join(', ')}`)
  return result
}
