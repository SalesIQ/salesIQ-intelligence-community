<div align="center">

# SalesIQ

**AI-powered B2B sales intelligence platform**

Find prospects. Generate hyper-personalized cadences. Track buying signals. Self-host or use SalesIQ Cloud.

[![tests](https://github.com/SalesIQ/salesIQ-intelligence-community/actions/workflows/test.yml/badge.svg)](https://github.com/SalesIQ/salesIQ-intelligence-community/actions/workflows/test.yml)
[![license: AGPL v3](https://img.shields.io/badge/license-AGPL_v3-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org)

[Features](#features) · [Quick start](#quick-start) · [Self-hosting](#self-hosting) · [SalesIQ Cloud](#salesiq-cloud-vs-community) · [Contributing](#contributing) · [README en français](README.fr.md)

</div>

---

## What is SalesIQ?

SalesIQ is an opinionated, AI-first prospecting platform for B2B sales teams. It combines four jobs that usually take four tools:

- **Deep prospecting** — natural-language search powered by Claude AI that surfaces companies matching your ICP, scored by buying-signal strength and timing.
- **Multichannel cadences** — LinkedIn invitations + LinkedIn messages + email, with per-contact AI-generated copy that references real signals from each lead.
- **Signal detection** — RSS feeds, public tender feeds (BOAMP / simap.ch), and enrichment APIs feed a signal pipeline that re-scores companies in real time.
- **Lightweight pipeline / CRM** — auto-deal creation on first reply, Pipedrive sync, and a follow-up engine that suggests the next action for every open deal.

The whole thing is multi-tenant (workspace-isolated), runs on Vercel + Supabase + Inngest, and is licensed AGPL v3 so the community edition is yours to inspect, modify, and self-host.

## Features

| Area          | What it does                                                                                                     |
| ------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Discovery** | Claude-powered prospect brainstorming with web grounding, ICP scoring, automatic enrichment                      |
| **Cadences**  | Email + LinkedIn outreach via Unipile, per-contact AI message generation, daily send caps, anti-detection jitter |
| **Signals**   | Public-tender feeds (BOAMP / simap.ch), AI-driven prospect search                                                |
| **Inbox**     | Two-way LinkedIn + email sync (Gmail / Outlook), reply detection, deal auto-creation                             |
| **Pipeline**  | Drag-and-drop kanban, blocking-status tracker, optional Pipedrive sync                                           |
| **i18n**      | Bilingual UI (English + French) with locale-aware Claude prompts                                                 |

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript 5 (strict) · Prisma 7 · PostgreSQL · Supabase Auth · Inngest 4 (durable jobs) · Anthropic Claude · Unipile (LinkedIn + email) · Pipedrive · Tailwind CSS 4 · Vitest 2 + Testcontainers · GitHub Actions CI.

## Quick start

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSalesIQ%2FsalesIQ-intelligence-community&env=ENCRYPTION_SECRET,ANTHROPIC_API_KEY,NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY&envDescription=Required%20secrets%20—%20see%20.env.example%20for%20full%20list&envLink=https%3A%2F%2Fgithub.com%2FSalesIQ%2FsalesIQ-intelligence-community%2Fblob%2Fmain%2F.env.example)

Or locally — three commands:

```bash
git clone https://github.com/SalesIQ/salesIQ-intelligence-community.git
cd salesIQ-intelligence-community
make setup        # copies .env.example, starts docker compose, installs deps, runs prisma push
make dev          # next dev on http://localhost:3000
```

If you do not have `make`, the equivalent is:

```bash
cp .env.example .env.local
docker compose up -d
npm install
npx prisma db push
npm run dev
```

Open <http://localhost:3000> and sign up. The first user becomes the workspace owner.

> **Required keys to actually do anything**: `ENCRYPTION_SECRET` (run `openssl rand -hex 32`), `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL` + anon + service-role keys. Everything else (Unipile, Pipedrive, Lusha, etc.) is optional — the features that depend on them degrade gracefully.

## Running tests

A full test suite (124 cases across unit and DB-backed integration) ships with the repo:

```bash
docker compose up -d        # starts postgres on localhost:5432
npx prisma db push           # apply the schema to the test DB
npm test                     # full suite, ~5 seconds
```

See [`tests/README.md`](tests/README.md) for details.

## Localhost vs public URL — what works where

SalesIQ relies on inbound webhooks (Gmail Pub/Sub, Microsoft Graph, Unipile, Inngest Cloud) for its real-time features. Those providers cannot reach `http://localhost:3000`, so a localhost-only install exposes a reduced surface.

| Feature                                                           | Localhost                                                | Public URL (Vercel / VPS)  |
| ----------------------------------------------------------------- | -------------------------------------------------------- | -------------------------- |
| Browse UI, manage leads & contacts, brainstorm prospects (Claude) | ✅                                                       | ✅                         |
| Generate cadence messages (Claude)                                | ✅                                                       | ✅                         |
| Manual `⇣ Synchroniser` button to pull recent emails              | ✅                                                       | ✅                         |
| Auto-dispatch of cadences every 15 min                            | ❌ — trigger manually via `curl /api/cadences/cron-send` | ✅ Inngest Cloud free tier |
| Real-time inbox webhooks (Gmail, Outlook)                         | ❌ — use manual sync                                     | ✅                         |
| LinkedIn reply detection (Unipile webhook)                        | ❌                                                       | ✅                         |
| Daily signal + tender crons                                       | ❌                                                       | ✅                         |

For evaluation/dev, localhost is enough. For real outreach use, deploy to a public URL — Vercel free tier works for a solo user, and Inngest Cloud free tier covers the cron scheduling at no cost. Power users can punch through localhost with ngrok (see [`docs/getting-started.md`](docs/getting-started.md#using-ngrok-to-receive-webhooks-on-localhost)).

## Self-hosting

The community edition is designed to be self-hosted on:

- **Vercel** — push to GitHub, connect the repo, set env vars. See [`docs/deployment/vercel.md`](docs/deployment/vercel.md).
- **Docker** — `docker compose up` with the bundled `docker-compose.yml`. See [`docs/deployment/docker.md`](docs/deployment/docker.md).
- **Self-managed VPS** — Railway, Render, Fly.io, or bare-metal Postgres + Node. See [`docs/deployment/self-hosted.md`](docs/deployment/self-hosted.md).

You'll need accounts with **Supabase** (or your own Postgres), **Anthropic** (AI), and **Inngest Cloud free tier** for the cron-based features (cadence dispatch, signal detection, tender import). All three have generous free tiers. Other integrations (Unipile, Pipedrive, Lusha…) are optional and degrade gracefully when absent.

## SalesIQ Cloud vs Community

|               | **Cloud** (hosted by us)                                        | **Community** (this repo)                     |
| ------------- | --------------------------------------------------------------- | --------------------------------------------- |
| Setup time    | 1 minute, no infrastructure                                     | 30 minutes, you bring your own infra          |
| Updates       | Continuous, no action required                                  | Manual pulls and migrations                   |
| Integrations  | Pre-configured OAuth credentials for LinkedIn / Outlook / Gmail | You register your own OAuth apps              |
| Cost          | Subscription                                                    | Free (you pay your own infra + API providers) |
| Support       | Email + chat                                                    | GitHub Issues / Discussions                   |
| Customization | Limited to UI settings                                          | Full source access, fork at will              |
| License       | Proprietary terms                                               | AGPL v3                                       |

Looking for the cloud version? → <https://salesiq.ch>

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a pull request. We follow the [Contributor Covenant Code of Conduct](CODE_OF_CONDUCT.md).

Security issues should be reported privately — see [SECURITY.md](SECURITY.md).

## License

SalesIQ is released under the **GNU Affero General Public License v3.0 or later** (AGPL-3.0-or-later). See [LICENSE](LICENSE) for the full text.

**What this means in practice:**

- You can use, modify, and self-host this code freely, including for commercial purposes.
- If you modify SalesIQ and offer it as a hosted service to other users, you **must** make your modified source code available to those users under the same license.
- If you redistribute the code, you must keep the AGPL license and copyright notices.

If the AGPL terms don't fit your use case, [SalesIQ Cloud](https://salesiq.ch) offers a managed alternative with commercial terms.

## Acknowledgements

Built on top of fantastic open-source projects: Next.js, Prisma, Inngest, Supabase, Tailwind, Vitest, MSW. Outreach plumbing courtesy of Unipile. AI generation powered by Anthropic Claude.
