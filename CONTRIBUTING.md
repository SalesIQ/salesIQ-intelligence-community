# Contributing to SalesIQ

Thank you for your interest in contributing. This document tells you how.

## TL;DR

1. Fork the repo, create a branch off `dev`.
2. Run `make setup` then `make dev` to get a local environment.
3. Make your change. Add a test for it. Run `make test && make lint`.
4. Open a pull request against `dev`. Sign your commits (DCO — see below).

## Code of conduct

This project follows the [Contributor Covenant 2.1](CODE_OF_CONDUCT.md). Be kind. Disagreements about technical decisions are welcome; personal attacks are not.

## How to find something to work on

- **Issues labelled `good first issue`** — small, well-scoped tasks ideal for newcomers.
- **Issues labelled `help wanted`** — meaningful contributions the maintainers don't have time for.
- **Discussions** — propose new features or get clarification before writing code.

If you have an idea that isn't an open issue, **please open a Discussion first** rather than going straight to a PR. It saves you time if the change would not be accepted for reasons that aren't obvious from the outside.

## Development setup

See [`docs/development/getting-started.md`](docs/development/getting-started.md) for the canonical guide. The short version:

```bash
git clone https://github.com/SalesIQ/salesIQ-intelligence-community.git
cd salesIQ-intelligence-community
cp .env.example .env.local
# Fill in the required keys (see README "Required keys" section)
docker compose up -d
npm install
npx prisma db push
npm run dev
```

## Running tests

```bash
npm test               # full suite, ~5s
npm run test:watch     # while developing
npm run test:coverage  # with HTML coverage report
```

DB-backed integration tests require Postgres running (provided by `docker compose up -d`). The test setup is documented in [`tests/README.md`](tests/README.md).

## Code style

We use **Prettier** for formatting and **ESLint** for static analysis. CI rejects PRs that fail either.

```bash
npm run format         # auto-format all files
npm run format:check   # CI-equivalent check
npm run lint           # lint
npm run lint -- --fix  # auto-fix what's auto-fixable
```

Editor tip: install the Prettier and ESLint extensions for your editor and enable format-on-save. The repo ships with `.editorconfig` so spacing and line endings are consistent across machines.

## Logging

Use the helpers in `src/lib/logger.ts`:

- `log(context, message, data?)` — informational, always shown. For events users should see in their server logs (cadence sent, deal created, etc.).
- `logDebug(context, message, data?)` — only shown when the `DEBUG` env var includes the context (or `DEBUG=*`). For verbose tracing.
- `logWarn(context, message, data?)` — warnings, always shown.
- `logError(context, error)` — errors with stack, always shown.

Migration pattern from raw `console.log`:

```ts
// Before
console.log(`[cadence] sent message to ${contact.id}`)
console.log(`[cadence] processing item ${i}/${n}`) // verbose tracing

// After
log('cadence', `sent message to ${contact.id}`) // important info
logDebug('cadence', `processing item ${i}/${n}`) // hidden unless DEBUG=cadence
```

The legacy codebase still has ~170 raw `console.log` calls. New code uses the helpers. Migrating an existing module is a welcomed contribution — see `src/lib/cadence-send-utils.ts` for the reference pattern.

## Commit messages

We aim for **conventional commits** style, but it's a soft requirement:

```
type(scope): short description

Optional longer body that explains the why, not the what.
The diff already shows the what.
```

Types: `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `perf`. Scope is the area touched (e.g. `cadences`, `signals`, `auth`, `tests`).

**Examples:**

- `fix(cadences): prevent double-send when cron retries during lease window`
- `feat(signals): add LinkedIn job-posting source`
- `docs(deployment): add Fly.io guide`

## Pull requests

- Target the **`dev`** branch, not `main`.
- Keep PRs small. If you have to add a checklist explaining the changes, the PR is probably too big.
- Include a test for behavior changes. If you can't (e.g. visual change), explain why.
- Update the relevant docs if you change a user-visible feature.
- Add an entry to `CHANGELOG.md` under the `[Unreleased]` section.

## Developer Certificate of Origin (DCO)

To keep AGPL licensing clean, every commit must be signed off:

```bash
git commit -s -m "fix: ..."
```

This adds a `Signed-off-by: Your Name <you@example.com>` line that certifies you wrote the code (or have the right to submit it) and agree to license it under the AGPL.

Use `git commit -s --amend` to add a sign-off to a commit you forgot, or `git rebase --signoff` for a series.

## Architecture overview

See [ARCHITECTURE.md](ARCHITECTURE.md) for the high-level design and why we made the choices we did. Worth reading before you touch:

- the cadence dispatch pipeline (`src/lib/cadence-send-utils.ts` + `src/lib/inngest/cadence-*`)
- the signal detection runner (`src/lib/signals/runner.ts`)
- the deep-search orchestrator (`src/lib/inngest/deep-search.ts`)
- the workspace auth boundary (`src/lib/auth.ts`)

## Translations

We ship English and French. To add a new locale or fix translations:

1. Edit `messages/{locale}.json`.
2. If adding a new locale, register it in `i18n.ts` and `next.config.ts`.
3. For Claude prompts, copy `src/lib/prompts/{name}/fr.ts` to your locale and translate. Set `Workspace.locale` accordingly to test.

See [`docs/development/contributing-translations.md`](docs/development/contributing-translations.md).

## Reporting bugs

Use the **Bug report** issue template. Include:

- What you expected vs what happened
- Steps to reproduce (the smallest reproducible case wins)
- Your environment: self-hosted vs cloud, Node version, OS
- Logs (with secrets redacted)

## Reporting security vulnerabilities

**Do not open a public issue.** See [SECURITY.md](SECURITY.md) for the responsible disclosure process.

## License

By contributing, you agree that your contributions will be licensed under the AGPL-3.0-or-later license, same as the rest of the project.
