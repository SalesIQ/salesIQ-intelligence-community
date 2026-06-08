# Changelog

All notable changes to SalesIQ are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Pre-invite billing notice. When an admin invites a teammate, a confirmation
  now spells out the billing impact before the invite is sent: for a
  subscribed workspace, the exact per-seat price (read live from Stripe) and
  that it is charged prorated when the invitee accepts; for a trial workspace,
  that no charge applies yet. No more surprise on the next invoice.

- Subscription management is now reachable from Settings. The billing page
  (plan, trial status, credits, subscribe, Stripe customer portal) already
  existed but was unlinked — only reachable by typing the URL. The Settings
  page now shows an "Abonnement & crédits" card, with the current plan, that
  links to it. No change to the billing page itself.

- Owner business alerts. The product owner now gets an email on each key
  account event: a new free-trial signup, a new paid subscription, and a
  credit-pack purchase. Delivery runs through Inngest (durable retries) and
  uses Resend. The alerts are gated on env (`RESEND_API_KEY`,
  `RESEND_FROM_EMAIL`, `OWNER_NOTIFICATION_EMAIL`) — unset, every alert is a
  silent no-op, so self-hosted deployments are unaffected. Emitting the
  events is best-effort and never blocks signup or the Stripe webhook.

- Card-free 14-day trial. New workspaces can try SalesIQ without entering a
  credit card: every signup starts a 14-day trial with a starter package of
  15 AI credits and 1 enrichment credit. When the trial ends — 14 days elapsed
  or the AI credits used up — the productive features (AI generation,
  enrichment, cadences, email sending, imports) lock until the workspace
  subscribes. Browsing existing data (companies, contacts, leads, pipeline)
  stays available. The billing page shows a trial countdown and an
  "essai terminé" prompt; the sidebar shows a trial pill.

### Changed

- Per-seat billing sync is now durable. When an invited user joins or a member
  is (de)activated, the Stripe subscription quantity is updated via an Inngest
  job with retries instead of a fire-and-forget call. If every retry fails the
  product owner is emailed, and a daily reconciliation re-checks every
  subscribed workspace — so a seat can no longer be silently left unbilled.
- The seat price shown on the billing page is read from Stripe instead of a
  hardcoded string (the page previously showed €89 while the configured price
  could differ).

- Subscribing to Pro now charges immediately, per seat. The trial is handled
  in-app (card-free) instead of via a Stripe trial period, so checkout no
  longer advertises "14 jours d'essai".

- Voice call coaching is no longer exposed in the UI. The `/calls` page and
  the sidebar entry are removed, but all backend (CallSession model,
  transcription, coaching, summarize, opener APIs) remains functional. The
  feature can be re-enabled by restoring `src/app/calls/page.tsx` and
  `src/app/calls/CallsClient.tsx` plus the nav entry in `Nav.tsx`.
- Discovery page (`/discovery`) collapsed to render `BrainstormPanel`
  directly. The previous tab-based UI with deep-search is gone.

### Removed

- Deep Search feature (LLM agent for free-form prospect discovery) and its
  budget tracking module. The code was experimental and removed before the
  public release. Surface affected:
  - `src/lib/deep-search/` (entire folder), `src/lib/inngest/deep-search.ts`
  - `src/app/api/deep-search/*`
  - `src/components/{DeepSearchPanel,DiscoveryTabs}.tsx`
  - `tests/unit/deep-search-budget.test.ts`
  - Inngest registration in `src/app/api/inngest/route.ts`
  - The `SearchHistory` Prisma model is **kept** because `/api/brainstorm`
    and `/api/search` still use it for their own search history.
- "News" tab from the signals page (`/signals`). The Recherche IA and
  Appels d'offres tabs remain. The signal pipeline still runs in the
  background (gated TODO in `src/lib/signals/runner.ts`) — news signals
  accumulate but have no UI surface.

### Fixed

### Security

---

## [0.1.0] — 2026-05-12

Initial release.

### Added

- **Discovery pipeline** with Claude-powered prospect search, ICP scoring, and automatic enrichment via Dropcontact / Lusha.
- **Cadence engine** with email + LinkedIn (invitation + message) outreach via Unipile, per-contact AI message generation, daily send caps, anti-detection jitter, and Inngest fan-out dispatch.
- **Signal detection** via RSS feeds, BOAMP and simap.ch public tender feeds, with entity extraction, scoring, and routing rules.
- **Pipeline / CRM** with drag-and-drop kanban, blocking-status tracker, auto-deal creation on first reply, and optional Pipedrive sync.
- **Inbox** with two-way Gmail and Outlook sync, LinkedIn message tracking via Unipile webhooks, and reply detection.
- **Call sessions** with AssemblyAI live transcription, in-call coaching, and post-call AI summary.
- **Deep search** multi-iteration LLM agent for free-form company discovery.
- **Test infrastructure**: Vitest 2 + MSW 2 + Testcontainers Postgres, 124 tests across unit and DB-backed integration, GitHub Actions CI with Postgres 16 service.

### Security

These fixes were the focus of the v0.1.0 hardening pass. Each ships with a dedicated test that documents the failure mode it prevents:

- **Encryption fallback removed** — `signCallbackParams` previously fell back to the literal string `'fallback'` when `ENCRYPTION_SECRET` was unset, making callback signatures deterministic and trivially forgeable. The new behavior throws at first use.
- **Webhook verification fail-closed** — the Unipile webhook handler now refuses to process inbound traffic when `UNIPILE_WEBHOOK_SECRET` is missing, instead of silently skipping the check.
- **Prompt-injection defenses** — user-controlled and third-party-enriched fields (company names, signals, lead summaries, job titles) flow through a sanitizer before reaching Claude prompts. Control characters stripped, lengths capped, fake section headers neutralized.
- **Daily-cap race resolved** — cadence dispatch now runs under a workspace-scoped Postgres advisory lock with atomic claim semantics, preventing concurrent dispatchers from collectively exceeding the daily send cap.
- **Send-lock cleanup fixed** — `postSendCleanup` previously used `scheduled_at` as the stale-lock signal, which is the original send time rather than when the lock was acquired. A new `sending_lease_until` column records the actual lock time.
- **Auto-deal race resolved** — added a unique constraint on `(workspace_id, lead_id)` so concurrent webhook callers cannot both create duplicate deals; the loser catches `P2002` and reports a clean skip.
- **CSV import deduplication hardened** — added NFC unicode normalization and case-insensitive equality lookups, so `"Acme Corp"` and `"ACME CORP"` and `"café"` (NFC vs NFD) no longer create duplicate leads.

### Documentation

- Initial README in English (primary) and French.
- `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `SECURITY.md`.
- `tests/README.md` covering local Postgres setup, test patterns, and MSW usage.

[Unreleased]: https://github.com/SalesIQ/salesIQ-intelligence-community/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/SalesIQ/salesIQ-intelligence-community/releases/tag/v0.1.0
