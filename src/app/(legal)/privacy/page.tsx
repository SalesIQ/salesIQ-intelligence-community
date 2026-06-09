import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Privacy Policy — SalesIQ',
  description: 'How SalesIQ collects, uses, and protects personal data.',
}

const LAST_UPDATED = '2026-05-13'

export default function PrivacyPage() {
  return (
    <>
      <h1>Privacy Policy</h1>
      <p>
        <em>Last updated: {LAST_UPDATED}</em>
      </p>

      <p>
        SalesIQ (&ldquo;we&rdquo;, &ldquo;us&rdquo;) operates the SalesIQ Cloud service and
        publishes the SalesIQ open-source software. This policy describes the personal data we
        process when you use SalesIQ Cloud (the hosted SaaS at <code>app.salesiq.ch</code>). If you
        self-host SalesIQ Community Edition, you are the data controller of your own instance and
        this policy applies only to data you may share with us through support or community
        channels.
      </p>

      <h2>1. Data we collect</h2>
      <ul>
        <li>
          <strong>Account data</strong>: email address, hashed password, full name (optional),
          workspace name.
        </li>
        <li>
          <strong>Subscription data</strong>: Stripe customer ID, billing email, payment method
          metadata (we never store full card numbers — Stripe handles this).
        </li>
        <li>
          <strong>Content you create</strong>: leads, contacts, cadences, messages, notes, deals,
          and any text you input into the product.
        </li>
        <li>
          <strong>Integrations</strong>: when you connect Gmail, Outlook, LinkedIn (via Unipile), or
          Pipedrive, we store encrypted OAuth tokens to act on your behalf. Email and message bodies
          are fetched on demand and not persisted (only previews and metadata are stored).
        </li>
        <li>
          <strong>Usage data</strong>: API logs, error traces, feature usage counters. Used for
          billing, debugging, and improving the product.
        </li>
        <li>
          <strong>Cookies</strong>: a single Supabase authentication cookie. No advertising or
          third-party tracking cookies.
        </li>
      </ul>

      <h2>2. How we use your data</h2>
      <ul>
        <li>Provide and operate the service (sending your cadences, syncing your CRM, etc.).</li>
        <li>Authenticate you and secure your account.</li>
        <li>Bill you (via Stripe) and handle payment disputes.</li>
        <li>Send service notifications (trial expiry, payment failure, security alerts).</li>
        <li>Diagnose bugs and improve product quality.</li>
      </ul>

      <p>
        We do not sell your data. We do not train AI models on your content. We do not share your
        data with third parties except the sub-processors listed below.
      </p>

      <h2>3. Sub-processors</h2>
      <p>
        SalesIQ Cloud relies on the following sub-processors to operate the service. Each is bound
        by a data-processing agreement and standard contractual clauses where applicable.
      </p>
      <ul>
        <li>
          <strong>Vercel</strong> — application hosting and edge delivery (USA/EU regions).
        </li>
        <li>
          <strong>Supabase</strong> — Postgres database, file storage, authentication (EU region).
        </li>
        <li>
          <strong>Anthropic</strong> — AI inference for cadence generation, discovery, and
          enrichment. Prompts are not retained by Anthropic past the response (per their API ToS).
        </li>
        <li>
          <strong>Stripe</strong> — payment processing (USA + EU).
        </li>
        <li>
          <strong>Resend</strong> — transactional email delivery.
        </li>
        <li>
          <strong>Unipile</strong> — LinkedIn and email connectors (when you choose to enable them).
        </li>
        <li>
          <strong>Inngest</strong> — durable job execution.
        </li>
        <li>
          <strong>Sentry</strong> — error monitoring (we scrub personal data from traces).
        </li>
      </ul>

      <h2>3a. LinkedIn connection-status cache</h2>
      <p>
        To avoid repeated calls to LinkedIn every time you open a contact card, SalesIQ Cloud caches
        whether your LinkedIn account is already connected to that contact. This cached snapshot (
        <em>connected</em>, <em>pending</em>, or <em>not connected</em>) is refreshed at most every
        7 days and is deleted as soon as the underlying contact is removed from your workspace.
      </p>

      <h2>4. Your rights</h2>
      <p>Under GDPR and similar regulations, you have the right to:</p>
      <ul>
        <li>
          <strong>Access</strong> the personal data we hold about you.
        </li>
        <li>
          <strong>Rectify</strong> inaccurate data.
        </li>
        <li>
          <strong>Erase</strong> your account and associated data.
        </li>
        <li>
          <strong>Export</strong> your data in a portable format (JSON / CSV).
        </li>
        <li>
          <strong>Object</strong> to processing or restrict it.
        </li>
        <li>
          <strong>Lodge a complaint</strong> with your local supervisory authority.
        </li>
      </ul>
      <p>
        You can exercise these rights yourself from <code>Settings → Account</code>, or by
        contacting us through the channel listed at the bottom of this page. We respond within 30
        days.
      </p>

      <h2>5. Retention</h2>
      <p>
        We retain your data for as long as your account is active. When you delete your account, we
        erase your data within 30 days from primary storage and within 90 days from encrypted
        backups. Some metadata (billing records, audit logs) is kept for up to 7 years to meet Swiss
        tax and legal requirements.
      </p>

      <h2>6. Security</h2>
      <p>
        We encrypt OAuth tokens at rest with AES-256-GCM. All connections to SalesIQ Cloud use TLS
        1.2+. We perform automated dependency vulnerability scans (Dependabot) and code scans
        (CodeQL). Report a security issue privately: see{' '}
        <a
          href="https://github.com/SalesIQ/salesIQ-intelligence-community/blob/main/SECURITY.md"
          target="_blank"
          rel="noreferrer"
        >
          SECURITY.md
        </a>
        .
      </p>

      <h2>7. Changes</h2>
      <p>
        Material changes will be announced via email to account holders at least 30 days before they
        take effect.
      </p>

      <h2>Contact</h2>
      <p>
        SalesIQ — Canton of Vaud, Switzerland
        <br />
        Privacy contact: <a href="mailto:info@salesiq.ch">info@salesiq.ch</a>
      </p>
    </>
  )
}
