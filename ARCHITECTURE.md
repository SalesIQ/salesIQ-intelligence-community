# Architecture

This document explains how SalesIQ is structured and why. Read this before making non-trivial changes.

## Stack at a glance

```
┌────────────────────────────────────────────────────────────────────────┐
│  Next.js 16 (App Router, React 19, TypeScript strict)                  │
│  ├─ src/app/        pages + API routes (134 endpoints under api/)      │
│  ├─ src/components/ shared React UI                                    │
│  └─ src/hooks/      client-side hooks                                  │
├────────────────────────────────────────────────────────────────────────┤
│  src/lib/   server-side business logic                                 │
│  ├─ auth.ts                workspace + user context                    │
│  ├─ prisma.ts              DB client (with PrismaPg adapter)           │
│  ├─ encryption.ts          AES-256-GCM for OAuth tokens                │
│  ├─ cadence-send-utils.ts  dispatch / lock / send / cleanup            │
│  ├─ inngest/               durable jobs (workers + dispatchers)        │
│  ├─ signals/               RSS + tender pipeline                       │
│  ├─ enrichment/            Dropcontact + Lusha + website scrape        │
│  ├─ contact-sync/          Gmail + Outlook contact sync                │
│  └─ unipile.ts             LinkedIn + email outreach                   │
├────────────────────────────────────────────────────────────────────────┤
│  PostgreSQL (via Supabase or self-hosted) — 32 Prisma models           │
│  Inngest 4 — durable background jobs                                   │
│  External: Anthropic, Unipile, Pipedrive, Lusha, Dropcontact,          │
│            Microsoft Graph, Gmail, Serper, AssemblyAI                  │
└────────────────────────────────────────────────────────────────────────┘
```

## Multi-tenancy model

Every row in every table is scoped by `workspace_id`. The boundary is enforced at the query layer via `requireWorkspaceId()` (`src/lib/auth.ts`), which reads the Supabase auth session and resolves the active workspace.

Helper functions in `src/lib/auth.ts`:

- `requireWorkspaceId()` — used in API routes; throws if no auth.
- `requireUser()` — returns `{ userId, workspaceId }`.
- `getCurrentWorkspaceId()` — soft variant for optional auth paths.

**Every database query in API routes must include `workspace_id` in its WHERE clause.** This is enforced by code review, not by RLS today (planned for v0.2).

## Core flows

### 1. Cadence dispatch (the most critical flow)

A cadence is a sequence of outreach steps (LinkedIn invite → LinkedIn message → email follow-up, etc.) that a workspace runs against a list of contacts. The dispatcher runs every 15 minutes and decides what to send.

```mermaid
flowchart LR
  cron[Inngest cron */15min] --> dispatcher[cadence-dispatcher]
  dispatcher --> dueExecs[getDueExecutionsByWorkspace]
  dueExecs --> fanout[step.sendEvent<br/>cadence/send-batch per workspace]
  fanout --> worker[cadence-send-worker]
  worker --> jitter[sleep 0-15s jitter]
  worker --> claim[computeWindowBatch<br/>advisory lock + atomic claim]
  claim --> send[executeSingleSend × N]
  send --> unipile[Unipile / Gmail / Outlook]
  worker --> cleanup[postSendCleanup<br/>recover expired leases]
```

**Key safety properties** (each has a dedicated test):

- Per-workspace concurrency is enforced at three layers: Inngest `concurrency: { limit: 1, key: workspaceId }`, a Postgres advisory lock in `computeWindowBatch`, and a row-level `status='scheduled'` filter on the claim.
- A claimed row carries a `sending_lease_until` timestamp. If the worker dies, `postSendCleanup` recovers the row by checking the lease, not the original `scheduled_at`.
- Daily caps cannot be exceeded by concurrent dispatchers because the cap check counts rows in `'sending'` state too.

Files: `src/lib/inngest/cadence-dispatcher.ts`, `src/lib/inngest/cadence-send-worker.ts`, `src/lib/cadence-send-utils.ts`.

### 2. Signal detection

The signal pipeline scrapes external sources (RSS, BOAMP / simap.ch tenders, custom rules), extracts company entities, scores them, and routes notifications.

```mermaid
flowchart LR
  cron[Inngest cron hourly] --> runner[signals/runner]
  runner --> sources[RSS + tender fetchers]
  sources --> extract[entity-extractor<br/>Claude with web grounding]
  extract --> match[company-matcher<br/>fuzzy match against leads]
  match --> score[scoring<br/>composite ICP + timing]
  score --> route[routing-manager<br/>per-workspace rules]
  route --> notify[notifications + auto-add to pipeline]
```

Files: `src/lib/signals/runner.ts`, `src/lib/signals/{scoring,entity-extractor,company-matcher,routing-manager}.ts`.

### 3. Webhook reply detection → auto-deal creation

When a prospect replies to a cadence (LinkedIn DM or email), Unipile fires a webhook. We mark the execution as `replied`, skip subsequent steps for that contact, and auto-create a deal in the pipeline.

```mermaid
flowchart LR
  unipile[Unipile webhook] --> verify[verifyUnipileWebhook<br/>fail-closed on missing secret]
  verify --> handler[POST /api/webhooks/unipile]
  handler --> markReplied[markReplied<br/>skip remaining steps]
  markReplied --> autoCreate[autoCreateDeal<br/>unique constraint]
  autoCreate --> deal[(deals row)]
  autoCreate --> notif[createNotification]
```

The unique constraint `(workspace_id, lead_id)` on `deals` means two concurrent webhooks racing on the same lead produce exactly one deal — the loser catches `P2002` and reports a clean skip.

Files: `src/app/api/webhooks/unipile/route.ts`, `src/lib/unipile-webhook-auth.ts`, `src/lib/auto-create-deal.ts`.

## Why these choices

### Why Inngest (vs Trigger.dev, BullMQ, simple cron)

Inngest gives us durable, retryable, step-level memoization for free. The cadence dispatcher is naturally a series of "do work, send event, more workers pick it up" — Inngest's fan-out model matches that exactly. Each step result is cached, so a crash mid-flow replays the function but doesn't re-execute already-successful steps (critical for budget tracking in deep search).

The `concurrency: { limit: 1, key: workspaceId }` primitive is what makes per-workspace serialization actually work at the framework level rather than at the database. We still keep a DB advisory lock as defense in depth.

### Why Prisma 7 + driver adapters (vs Drizzle, raw SQL)

The Prisma client generation surface gives us strong typing for free across 32 models. The driver adapter (PrismaPg) lets us use a real `pg` connection pool and is what the test infrastructure needs to run advisory locks correctly (`pg_advisory_xact_lock` requires a session-scoped connection, which the adapter preserves inside `$transaction`).

Trade-off accepted: Prisma is heavier than Drizzle and slower to migrate (we use declarative `db push` rather than versioned migrations). Acceptable for an MVP-stage product.

### Why Anthropic Claude (vs OpenAI, local LLMs)

Cadence message generation requires long-context reasoning over a contact's profile + signals + workspace tone + cadence guidelines. Claude's instruction-following on multi-section prompts has been more consistent for us than GPT-4o in side-by-side testing.

### Why Supabase Auth (vs Clerk, NextAuth, custom)

Supabase Auth integrates with the same Postgres we already use for data, so we get row-level security primitives without a separate auth service. The OAuth flows for Google + Microsoft were the fastest to set up. We use `@supabase/ssr` for server-side session validation.

### Why Unipile (vs Phantombuster, manual LinkedIn API)

Unipile is one of the only providers that exposes a unified API for LinkedIn DMs + invitations + email, with stable webhooks for inbound traffic. LinkedIn's official API is too restrictive; Phantombuster's pricing scales poorly for outreach volumes.

## Test boundaries

We test what would lose money if it broke:

- **Encryption / auth** — pure-function unit tests with adversarial inputs.
- **Prompt sanitization** — pure-function with a 10-payload adversarial corpus.
- **Cadence dispatch** — DB-backed integration tests with real Postgres, including concurrent-race stress tests.
- **Auto-deal creation** — DB-backed with `Promise.all` concurrency.
- **Webhook signature verification** — unit tests cover the fail-closed behavior.

We deliberately do NOT test:

- Component render output (no value, breaks on every refactor).
- Prisma pass-through queries (testing Prisma, not us).
- The internal shape of LLM responses (would break on every model upgrade).

Test infrastructure docs: [`tests/README.md`](tests/README.md).

## Database schema notes

The Prisma schema lives in [`prisma/schema.prisma`](prisma/schema.prisma) and is the source of truth for the data model. Highlights:

- **`Workspace`** — multi-tenant boundary. Everything else relates back here.
- **`Lead`** — a company. Has `ai_summary`, `ai_reason`, scoring fields, optional `linkedin_company_id`.
- **`Contact`** — a person inside a Lead. Carries enrichment data and the LinkedIn URL used for outreach.
- **`Cadence` / `CadenceStep` / `CadenceContact` / `CadenceExecution`** — the outreach state machine. `CadenceExecution.status` is the key field: `scheduled → sending → sent | failed | replied | skipped`.
- **`Signal` / `SignalRule` / `DetectedSignal` / `SignalRouting`** — the signal pipeline. `DetectedSignal.score` is what surfaces leads in the discovery view.
- **`Deal` / `PipelineStage` / `DealAction`** — pipeline + activity log. The `(workspace_id, lead_id)` unique constraint on `Deal` is what prevents auto-deal duplicate creation.
- **`OAuthConnection`** — per-user OAuth tokens for Google / Microsoft / LinkedIn, encrypted with `encryption.ts`.

## Where to start reading the code

If you're a new contributor:

1. **`src/lib/auth.ts`** (50 lines) — understand how every API route resolves the workspace.
2. **`src/lib/prisma.ts`** (16 lines) — the DB client.
3. **`prisma/schema.prisma`** — the data model. Read the top-level models even if you skip the rest.
4. **`src/lib/cadence-send-utils.ts`** — the trickiest piece of logic in the codebase. Read it alongside its tests.
5. **`tests/README.md`** — how the test infrastructure works. Critical if you want your PRs to land.

For specific features, the API routes in `src/app/api/` are usually thin handlers; the heavy lifting is in `src/lib/`.
