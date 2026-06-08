import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Terms of Service — SalesIQ',
  description: 'Terms governing use of SalesIQ Cloud and the SalesIQ open-source software.',
}

const LAST_UPDATED = '2026-05-21'

export default function TermsPage() {
  return (
    <>
      <h1>Terms of Service</h1>
      <p>
        <em>Last updated: {LAST_UPDATED}</em>
      </p>

      <p>
        These terms (&ldquo;Terms&rdquo;) govern your use of <strong>SalesIQ Cloud</strong>, the
        hosted SaaS operated by SalesIQ at <code>app.salesiq.ch</code>. If you self-host SalesIQ
        Community Edition under the AGPL v3 license, your usage is governed by that license, not
        these Terms.
      </p>

      <h2>1. Account</h2>
      <p>
        You must be at least 18 years old. You are responsible for the security of your account
        credentials and for all activity that occurs under your account. Notify us immediately if
        you suspect unauthorized access.
      </p>

      <h2>2. Acceptable use</h2>
      <p>You agree NOT to use SalesIQ Cloud to:</p>
      <ul>
        <li>Send unsolicited commercial email in violation of CAN-SPAM, GDPR, LPD or similar.</li>
        <li>
          Harvest contact data from sources that prohibit it (e.g., scraping in violation of ToS).
        </li>
        <li>Send spam, malware, phishing, harassment, or illegal content.</li>
        <li>Attempt to circumvent rate limits, billing, or security controls.</li>
        <li>
          Reverse engineer the service or attempt to extract source code beyond what AGPL allows.
        </li>
        <li>Resell, white-label, or sublicense SalesIQ Cloud without a written agreement.</li>
      </ul>
      <p>
        Violations may result in immediate suspension or termination without refund. You remain
        responsible for compliance with anti-spam and data protection laws in your jurisdiction.
      </p>

      <h2>3. Trial &amp; subscription</h2>
      <ul>
        <li>
          New accounts include a <strong>14-day free trial</strong> with usage caps (AI message
          generation, deep search, enrichment). Caps are visible in <code>Settings → Billing</code>.
        </li>
        <li>
          At trial end, you must choose a paid plan to continue. Unpaid accounts are locked
          (read-only) for 30 days then deleted.
        </li>
        <li>
          Paid subscriptions renew monthly. Pricing is shown at checkout and may change with 30 days
          notice.
        </li>
        <li>
          You can cancel at any time from <code>Settings → Billing</code>. Cancellation takes effect
          at the end of the current billing period. We do not pro-rate refunds.
        </li>
      </ul>

      <h2>4. Usage limits</h2>
      <p>
        Each plan includes a monthly quota of AI-generated messages, deep search queries, and
        enrichment lookups. Exceeding the quota blocks further calls until the next billing cycle or
        until you upgrade. We may rate-limit abusive usage patterns at our discretion.
      </p>

      <h2>5. Your data</h2>
      <p>
        You retain all rights to data you upload to SalesIQ Cloud. We process it solely to operate
        the service. See our <a href="/privacy">Privacy Policy</a> and{' '}
        <a href="/dpa">Data Processing Agreement</a>.
      </p>

      <h2>6. AI-generated content</h2>
      <p>
        SalesIQ uses Anthropic Claude to generate cadence messages and discovery suggestions. AI
        output may contain errors, hallucinations, or misrepresentations. You are responsible for
        reviewing and approving any AI-generated content before sending it to third parties. We
        disclaim warranties on AI accuracy.
      </p>

      <h2>7. Your LinkedIn account</h2>
      <p>
        SalesIQ Cloud connects to <strong>your personal LinkedIn account</strong> via Unipile to
        search for contacts, enrich company profiles, and (optionally) send invites and messages on
        your behalf. LinkedIn applies its own daily limits on invitations, messages, profile views,
        and searches. These limits are set by LinkedIn, evolve over time, and are not controlled by
        SalesIQ.
      </p>
      <p>
        To reduce the risk that LinkedIn flags or restricts your account, we recommend you do not
        exceed:
      </p>
      <ul>
        <li>50 connection invitations per day</li>
        <li>100 outbound messages per day</li>
        <li>30 Sales Navigator-style searches per hour</li>
        <li>A reasonable, human-like cadence (the built-in cadence scheduler does this for you)</li>
      </ul>
      <p>
        SalesIQ displays a live counter of your daily LinkedIn actions (searches, profile views,
        company views, imports) in the left sidebar and warns you at 80% of the recommended ceiling
        (150 for LinkedIn Classic, 300 for Sales Navigator). Cadence sends have their own anti-ban
        pipeline (randomized daily caps + 30–90s spacing + escalating cooldown on restriction).
      </p>
      <p>
        <strong>
          You are solely responsible for how you use your LinkedIn account through SalesIQ.
        </strong>{' '}
        SalesIQ cannot be held liable for any restriction, suspension, or termination of your
        LinkedIn account, nor for any data loss or business impact resulting from such an event. If
        LinkedIn restricts your account, you remain liable for your active SalesIQ subscription.
      </p>

      <h2>8. Open source license</h2>
      <p>
        The SalesIQ source code is published under the GNU Affero General Public License v3 or
        later. You may self-host, modify, and redistribute the code under those terms. The AGPL does
        not grant trademark rights — &ldquo;SalesIQ&rdquo; remains our trademark.
      </p>

      <h2>9. Service availability</h2>
      <p>
        We aim for 99.5% monthly uptime. We do not guarantee uninterrupted service. Scheduled
        maintenance is announced via email or in-app banner with at least 24 hours notice.
        Unscheduled outages will be communicated as soon as practical.
      </p>

      <h2>10. Limitation of liability</h2>
      <p>
        To the maximum extent permitted by law, SalesIQ&apos;s aggregate liability for any claim
        related to the service is limited to the fees you paid in the 12 months preceding the claim.
        We are not liable for indirect, incidental, special, or consequential damages, including
        lost profits or lost data.
      </p>

      <h2>11. Termination</h2>
      <p>
        You may terminate your account at any time via <code>Settings → Billing</code>. We may
        terminate or suspend your account for violation of these Terms, non-payment, or risk to the
        service. We will refund any unused prepaid amount unless termination is for material breach.
      </p>

      <h2>12. Governing law</h2>
      <p>
        These Terms are governed by Swiss law. Disputes are subject to the exclusive jurisdiction of
        the courts of the Canton of Vaud, Switzerland, except where mandatory consumer protection
        law applies otherwise.
      </p>

      <h2>13. Changes</h2>
      <p>
        We may update these Terms. Material changes take effect 30 days after we notify you by email
        or in-app banner. Continued use after the effective date constitutes acceptance.
      </p>

      <h2>Contact</h2>
      <p>
        SalesIQ — Canton of Vaud, Switzerland
        <br />
        Legal contact: <a href="mailto:info@salesiq.ch">info@salesiq.ch</a>
      </p>
    </>
  )
}
