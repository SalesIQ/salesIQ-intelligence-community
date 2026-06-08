# Documentation

Welcome to the SalesIQ docs. Pick the path that matches what you're trying to do.

## I want to run SalesIQ locally

→ [Getting started](getting-started.md) — 10-minute setup with Docker + Supabase + Anthropic

## I want to deploy it for real

- [Vercel](deployment/vercel.md) — fastest path to production
- [Docker self-host](deployment/docker.md) — single-machine setup
- [VPS self-host](deployment/self-hosted.md) — Ubuntu + systemd + Caddy

## I want to configure integrations

- [Anthropic / Claude](integrations/anthropic.md) — required for any AI feature
- [Unipile (LinkedIn + email)](integrations/unipile.md) — required for cadence outreach
- [Supabase](integrations/supabase.md) — auth + database
- [Pipedrive](integrations/pipedrive.md) — optional CRM sync
- [Microsoft Outlook / Entra](integrations/microsoft.md) — optional, Outlook email + calendar
- [Google Gmail / Workspace](integrations/google.md) — optional, Gmail + contacts
- [Enrichment providers](integrations/enrichment.md) — Lusha, Dropcontact, Serper, AssemblyAI

## I want to customize behavior

- [Claude prompts](customization/prompts.md) — where prompts live, how to override

> **Not yet documented**: cadence templates, signal rules. PRs welcome.

## I want to contribute code

- [Architecture overview](../ARCHITECTURE.md) — read this first
- [Contributing guide](../CONTRIBUTING.md) — fork, PR, sign-off
- [Test infrastructure](../tests/README.md) — running and writing tests

## I want to report a problem

- **Bug** → [open an issue](https://github.com/SalesIQ/salesIQ-intelligence-community/issues/new?template=bug_report.md)
- **Security vulnerability** → [SECURITY.md](../SECURITY.md) (private email, not a public issue)
- **Question** → [GitHub Discussions](https://github.com/SalesIQ/salesIQ-intelligence-community/discussions)
