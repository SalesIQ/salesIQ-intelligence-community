import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Data Processing Agreement — SalesIQ',
  description: 'GDPR-compliant DPA governing personal data processed by SalesIQ Cloud.',
}

const LAST_UPDATED = '2026-05-13'

export default function DpaPage() {
  return (
    <>
      <h1>Data Processing Agreement</h1>
      <p>
        <em>Last updated: {LAST_UPDATED}</em>
      </p>

      <p>
        This Data Processing Agreement (&ldquo;DPA&rdquo;) forms part of the contract between the
        Customer (&ldquo;Controller&rdquo;) and SalesIQ (&ldquo;Processor&rdquo;) when the Customer
        uses SalesIQ Cloud to process personal data subject to GDPR, the Swiss FADP, or equivalent
        regulations. By using SalesIQ Cloud, the Customer accepts this DPA. A signed copy is
        available on request via the contact channel listed at the bottom of this page.
      </p>

      <h2>1. Definitions</h2>
      <p>
        Terms not defined here have the meaning given in Article 4 GDPR. &ldquo;Personal Data&rdquo;
        means data the Customer uploads or generates in SalesIQ Cloud that identifies a natural
        person (typically prospect contact data and CRM records).
      </p>

      <h2>2. Subject matter, duration, nature, and purpose</h2>
      <ul>
        <li>
          <strong>Subject matter:</strong> Provision of the SalesIQ Cloud B2B sales intelligence
          platform.
        </li>
        <li>
          <strong>Duration:</strong> The term of the underlying subscription, plus the retention
          period defined in the Privacy Policy.
        </li>
        <li>
          <strong>Nature and purpose:</strong> Hosting, processing, and storing the
          Controller&apos;s Personal Data; sending the Controller&apos;s outreach messages via the
          Controller&apos;s own connected email/LinkedIn accounts; AI-assisted message generation
          and prospect discovery.
        </li>
        <li>
          <strong>Categories of data subjects:</strong> The Controller&apos;s prospects, leads,
          contacts, and team members.
        </li>
        <li>
          <strong>Categories of Personal Data:</strong> contact details (name, email, phone,
          LinkedIn URL, job title), company information, notes and messages exchanged.
        </li>
      </ul>

      <h2>3. Processor obligations</h2>
      <p>The Processor will:</p>
      <ul>
        <li>Process Personal Data only on documented instructions from the Controller.</li>
        <li>Ensure persons authorized to process Personal Data are bound by confidentiality.</li>
        <li>
          Implement appropriate technical and organizational measures (Annex II below) to protect
          Personal Data.
        </li>
        <li>
          Assist the Controller in responding to data subject requests, breach notifications, and
          DPIAs.
        </li>
        <li>
          Notify the Controller of a Personal Data breach without undue delay (within 72 hours of
          becoming aware).
        </li>
        <li>
          Delete or return all Personal Data at the end of the contract, subject to legal retention
          requirements.
        </li>
        <li>
          Make available to the Controller all information necessary to demonstrate compliance.
        </li>
      </ul>

      <h2>4. Sub-processors</h2>
      <p>
        The Controller authorizes the Processor to use the sub-processors listed in the{' '}
        <a href="/privacy">Privacy Policy</a>. The Processor will notify the Controller of any
        intended addition or replacement of sub-processors at least 30 days in advance, giving the
        Controller the opportunity to object on reasonable grounds.
      </p>

      <h2>5. International transfers</h2>
      <p>
        Some sub-processors are located outside the EEA / Switzerland. Where required, transfers are
        governed by the EU Standard Contractual Clauses (Module 2 or 3 as applicable) and the Swiss
        FADP equivalent. The Processor performs a transfer impact assessment for each non-adequacy
        country.
      </p>

      <h2>6. Audit rights</h2>
      <p>
        The Controller may audit compliance no more than once per year with 30 days&apos; notice,
        during business hours, at the Controller&apos;s expense. The Processor may satisfy audit
        requests by providing a recent SOC 2 or equivalent report.
      </p>

      <h2>7. Liability</h2>
      <p>
        Each party&apos;s liability under this DPA is subject to the limitations set out in the
        underlying Terms of Service.
      </p>

      <hr />

      <h2>Annex I — Description of processing</h2>
      <p>
        As described in sections 2 and the Privacy Policy. The Controller determines the purposes
        for which Personal Data is uploaded; the Processor acts only on the Controller&apos;s
        configured instructions through the Software.
      </p>

      <h2>Annex II — Technical and organizational measures</h2>
      <ul>
        <li>
          <strong>Encryption:</strong> AES-256-GCM for OAuth tokens at rest; TLS 1.2+ for data in
          transit.
        </li>
        <li>
          <strong>Access control:</strong> SSO + 2FA available for staff; least-privilege access to
          production systems.
        </li>
        <li>
          <strong>Tenant isolation:</strong> Per-workspace logical isolation enforced at the
          database and application layer.
        </li>
        <li>
          <strong>Backups:</strong> Daily encrypted backups, 30-day retention.
        </li>
        <li>
          <strong>Vulnerability management:</strong> Automated dependency scanning (Dependabot),
          static code analysis (CodeQL), responsible disclosure program.
        </li>
        <li>
          <strong>Monitoring:</strong> Error tracking with PII scrubbing; usage and audit logs.
        </li>
        <li>
          <strong>Incident response:</strong> Documented procedure with 72-hour breach notification
          SLA.
        </li>
        <li>
          <strong>Personnel:</strong> Background checks for staff with production access; annual
          security training.
        </li>
      </ul>

      <h2>Contact</h2>
      <p>
        SalesIQ — Canton of Vaud, Switzerland
        <br />
        DPA contact: <a href="mailto:info@salesiq.ch">info@salesiq.ch</a>
      </p>
    </>
  )
}
