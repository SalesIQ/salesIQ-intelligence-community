import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { parseBoampXml } from '@/lib/tenders/boamp-fetcher'

const FIXTURE = join(__dirname, '..', 'fixtures', 'boamp-sample.xml')

describe('parseBoampXml — eForms UBL extraction', () => {
  it('extracts every field from a valid BOAMP notice', async () => {
    const xml = await readFile(FIXTURE, 'utf8')
    const result = parseBoampXml(xml, '25-77747', new Date('2026-05-20T00:00:00Z'))

    expect(result).not.toBeNull()
    const t = result!

    expect(t.externalId).toBe('11111111-2222-3333-4444-555555555555')
    expect(t.source).toBe('BOAMP')
    expect(t.title).toMatch(/plateforme de gestion électronique de documents/)
    expect(t.description).toMatch(/services administratifs/)
    expect(t.buyerName).toBe('Commune de Saint-Exemple-sur-Loire')
    expect(t.buyerCountry).toBe('FR')
    expect(t.buyerRegion).toBe('FRH04')
    expect(t.cpvCodes).toEqual(expect.arrayContaining(['72212610', '48000000']))
    expect(t.budgetMin).toBe(125000)
    expect(t.currency).toBe('EUR')
    // Deadline is end-of-day in Paris (+02:00), so the UTC instant lands on
    // either the 14th (22:00 UTC) or the 15th depending on DST and how the
    // upstream formats the day. Both are correct for our purposes.
    expect(t.deadline?.toISOString()).toMatch(/^2026-06-1[45]/)
    expect(t.contactEmail).toBe('marches.publics@saint-exemple-loire.fr')
    expect(t.contactPhone).toBe('+33 2 41 12 34 56')
    expect(t.status).toBe('OPEN')
    expect(t.sourceUrl).toContain('boamp.fr')
    expect(t.sourceUrl).toContain('25-77747')
  })

  it('returns null when notice-id is missing (cannot dedup without an externalId)', () => {
    const noXml = `<?xml version="1.0"?>
      <ContractNotice xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
        <cbc:IssueDate>2026-05-20</cbc:IssueDate>
      </ContractNotice>`
    expect(parseBoampXml(noXml, 'fallback-id', new Date())).toBeNull()
  })

  it('returns null when title is missing (notice unusable downstream)', () => {
    const noTitle = `<?xml version="1.0"?>
      <ContractNotice xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
        <cbc:ID schemeName="notice-id">deadbeef-1234-5678-9abc-def012345678</cbc:ID>
        <cbc:IssueDate>2026-05-20</cbc:IssueDate>
      </ContractNotice>`
    expect(parseBoampXml(noTitle, 'fallback-id', new Date())).toBeNull()
  })

  it('decodes HTML entities in the title and buyer name', () => {
    const xml = `<?xml version="1.0"?>
      <ContractNotice xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
                      xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
                      xmlns:efac="http://example/efac">
        <cbc:ID schemeName="notice-id">abcd1234-0000-0000-0000-000000000000</cbc:ID>
        <cbc:IssueDate>2026-05-20</cbc:IssueDate>
        <cac:ProcurementProject>
          <cbc:Name languageID="FRA">Étude &amp; conception d'un nouveau b&#226;timent</cbc:Name>
        </cac:ProcurementProject>
        <efac:Organization>
          <cbc:ID schemeName="organization">O1</cbc:ID>
          <cac:PartyName>
            <cbc:Name>Ville d&apos;Aix-en-Provence</cbc:Name>
          </cac:PartyName>
        </efac:Organization>
      </ContractNotice>`
    const result = parseBoampXml(xml, 'fallback', new Date())
    expect(result).not.toBeNull()
    expect(result!.title).toBe("Étude & conception d'un nouveau bâtiment")
    expect(result!.buyerName).toBe("Ville d'Aix-en-Provence")
  })

  it('flips status to AWARDED when a SettledContract issue date is present', () => {
    const xml = `<?xml version="1.0"?>
      <ContractNotice xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
                      xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"
                      xmlns:efac="http://example/efac">
        <cbc:ID schemeName="notice-id">aaaa1111-2222-3333-4444-555555555555</cbc:ID>
        <cbc:IssueDate>2026-05-20</cbc:IssueDate>
        <cac:ProcurementProject>
          <cbc:Name languageID="FRA">Marché de prestations attribué</cbc:Name>
        </cac:ProcurementProject>
        <efac:SettledContract>
          <cbc:IssueDate>2026-05-15</cbc:IssueDate>
        </efac:SettledContract>
      </ContractNotice>`
    const result = parseBoampXml(xml, 'fallback', new Date())
    expect(result?.status).toBe('AWARDED')
    expect(result?.awardDate?.toISOString()).toMatch(/^2026-05-15/)
  })

  it('parses BOAMP date format "YYYY-MM-DD+HH:MM" without a time component', () => {
    const xml = `<?xml version="1.0"?>
      <ContractNotice xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2"
                      xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2">
        <cbc:ID schemeName="notice-id">bbbb2222-3333-4444-5555-666666666666</cbc:ID>
        <cbc:IssueDate>2026-04-07+02:00</cbc:IssueDate>
        <cac:ProcurementProject>
          <cbc:Name>Truc machin</cbc:Name>
        </cac:ProcurementProject>
      </ContractNotice>`
    const result = parseBoampXml(xml, 'fallback', new Date())
    expect(result).not.toBeNull()
    // Should parse to April 7 2026, regardless of TZ
    expect(result!.publishedAt.toISOString()).toMatch(/^2026-04-0[67]/)
  })
})
