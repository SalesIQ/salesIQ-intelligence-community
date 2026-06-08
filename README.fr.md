<div align="center">

# SalesIQ

**Plateforme d'intelligence commerciale B2B alimentée par l'IA**

Trouvez des prospects. Générez des cadences ultra-personnalisées. Détectez les signaux d'achat. Self-hostez ou utilisez SalesIQ Cloud.

[![tests](https://github.com/SalesIQ/salesIQ-intelligence-community/actions/workflows/test.yml/badge.svg)](https://github.com/SalesIQ/salesIQ-intelligence-community/actions/workflows/test.yml)
[![licence : AGPL v3](https://img.shields.io/badge/licence-AGPL_v3-blue.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D20-brightgreen)](https://nodejs.org)

[Fonctionnalités](#fonctionnalités) · [Démarrage rapide](#démarrage-rapide) · [Self-hosting](#self-hosting) · [SalesIQ Cloud](#salesiq-cloud-vs-community) · [Contribuer](#contribuer) · [README in English](README.md)

</div>

---

## Qu'est-ce que SalesIQ ?

SalesIQ est une plateforme de prospection B2B opinionatée et AI-first. Elle remplace quatre outils par un :

- **Prospection deep** — recherche en langage naturel via Claude AI, qui fait remonter les entreprises matchant ton ICP, scorées par force de signal d'achat et timing.
- **Cadences multicanal** — invitations LinkedIn + messages LinkedIn + email, avec du copywriting généré par IA pour chaque contact, qui référence les vrais signaux détectés sur chaque lead.
- **Détection de signaux** — flux RSS, flux d'appels d'offres publics (BOAMP / simap.ch), et APIs d'enrichissement alimentent un pipeline de signaux qui re-score les entreprises en temps réel.
- **Pipeline / CRM léger** — création automatique de deals à la première réponse, sync Pipedrive, et un moteur de follow-up qui suggère la prochaine action pour chaque deal ouvert.

Tout est multi-tenant (isolation par workspace), tourne sur Vercel + Supabase + Inngest, et licencié AGPL v3 — donc la community edition est libre d'inspection, de modification et de self-hosting.

## Fonctionnalités

| Domaine       | Ce que ça fait                                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------------- |
| **Discovery** | Brainstorming de prospects via Claude avec grounding web, scoring ICP, enrichissement automatique             |
| **Cadences**  | Outreach email + LinkedIn via Unipile, génération IA par contact, limites quotidiennes, jitter anti-détection |
| **Signaux**   | Flux d'appels d'offres publics (BOAMP / simap.ch), recherche IA de prospects                                  |
| **Inbox**     | Sync bidirectionnelle LinkedIn + email (Gmail / Outlook), détection de réponses, création auto de deals       |
| **Pipeline**  | Kanban drag-and-drop, tracker de blocages, sync Pipedrive optionnelle                                         |
| **i18n**      | UI bilingue (français + anglais) avec prompts Claude localisés                                                |

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript 5 (strict) · Prisma 7 · PostgreSQL · Supabase Auth · Inngest 4 (jobs durables) · Anthropic Claude · Unipile (LinkedIn + email) · Pipedrive · Tailwind CSS 4 · Vitest 2 + Testcontainers · GitHub Actions CI.

## Démarrage rapide

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FSalesIQ%2FsalesIQ-intelligence-community&env=ENCRYPTION_SECRET,ANTHROPIC_API_KEY,NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,SUPABASE_SERVICE_ROLE_KEY&envDescription=Secrets%20requis%20—%20voir%20.env.example%20pour%20la%20liste%20complète&envLink=https%3A%2F%2Fgithub.com%2FSalesIQ%2FsalesIQ-intelligence-community%2Fblob%2Fmain%2F.env.example)

Ou en local — trois commandes :

```bash
git clone https://github.com/SalesIQ/salesIQ-intelligence-community.git
cd salesIQ-intelligence-community
make setup        # copie .env.example, démarre docker compose, install deps, prisma push
make dev          # next dev sur http://localhost:3000
```

Sans `make`, l'équivalent c'est :

```bash
cp .env.example .env.local
docker compose up -d
npm install
npx prisma db push
npm run dev
```

Ouvre <http://localhost:3000> et inscris-toi. Le premier utilisateur devient le owner du workspace.

> **Clés requises pour faire quoi que ce soit** : `ENCRYPTION_SECRET` (lance `openssl rand -hex 32`), `ANTHROPIC_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL` + anon + service-role keys. Tout le reste (Unipile, Pipedrive, Lusha, etc.) est optionnel — les features qui en dépendent se dégradent proprement.

## Lancer les tests

Une suite complète (124 cas entre unit et intégration DB) est dans le repo :

```bash
docker compose up -d        # postgres sur localhost:5432
npx prisma db push           # applique le schéma à la DB de test
npm test                     # suite complète, ~5 secondes
```

Détails dans [`tests/README.md`](tests/README.md).

## Localhost vs URL publique — ce qui marche où

SalesIQ s'appuie sur des webhooks entrants (Gmail Pub/Sub, Microsoft Graph, Unipile, Inngest Cloud) pour ses features temps-réel. Ces providers ne peuvent pas joindre `http://localhost:3000`, donc une installation en localhost a une surface réduite.

| Feature                                                       | Localhost                                              | URL publique (Vercel / VPS) |
| ------------------------------------------------------------- | ------------------------------------------------------ | --------------------------- |
| UI complète, gestion leads & contacts, brainstorming (Claude) | ✅                                                     | ✅                          |
| Génération de messages cadence (Claude)                       | ✅                                                     | ✅                          |
| Bouton `⇣ Synchroniser` pour pull les emails à la demande     | ✅                                                     | ✅                          |
| Auto-dispatch des cadences toutes les 15 min                  | ❌ — trigger manuel via `curl /api/cadences/cron-send` | ✅ Inngest Cloud free tier  |
| Webhooks inbox temps-réel (Gmail, Outlook)                    | ❌ — utilise le sync manuel                            | ✅                          |
| Détection réponse LinkedIn (webhook Unipile)                  | ❌                                                     | ✅                          |
| Crons quotidiens signaux + appels d'offres                    | ❌                                                     | ✅                          |

Pour évaluer / développer, localhost suffit. Pour un usage outreach réel, déploie sur une URL publique — le tier gratuit de Vercel marche pour un user solo, et Inngest Cloud free tier couvre les crons à coût zéro. Les power users peuvent percer le localhost avec ngrok (voir [`docs/getting-started.md`](docs/getting-started.md#using-ngrok-to-receive-webhooks-on-localhost)).

## Self-hosting

La community edition se déploie sur :

- **Vercel** — push sur GitHub, connecte le repo, configure les env vars. Voir [`docs/deployment/vercel.md`](docs/deployment/vercel.md).
- **Docker** — `docker compose up` avec le `docker-compose.yml` fourni. Voir [`docs/deployment/docker.md`](docs/deployment/docker.md).
- **VPS auto-géré** — Railway, Render, Fly.io, ou Postgres + Node bare-metal. Voir [`docs/deployment/self-hosted.md`](docs/deployment/self-hosted.md).

Tu as besoin de comptes **Supabase** (ou ton propre Postgres), **Anthropic** (IA), et **Inngest Cloud free tier** pour les features cron-based (dispatch cadences, détection signaux, import tenders). Les trois ont des tiers gratuits généreux. Les autres intégrations (Unipile, Pipedrive, Lusha…) sont optionnelles et dégradent proprement si absentes.

## SalesIQ Cloud vs Community

|                | **Cloud** (hébergé par nous)                        | **Community** (ce repo)                 |
| -------------- | --------------------------------------------------- | --------------------------------------- |
| Temps de setup | 1 minute, sans infra                                | 30 minutes, tu apportes ton infra       |
| Mises à jour   | Continues, automatiques                             | Pulls et migrations manuelles           |
| Intégrations   | OAuth pré-configuré pour LinkedIn / Outlook / Gmail | Tu enregistres tes propres apps OAuth   |
| Prix           | Abonnement                                          | Gratuit (tu paies ton infra + tes APIs) |
| Support        | Email + chat                                        | GitHub Issues / Discussions             |
| Customisation  | Limitée aux paramètres UI                           | Accès total au code, fork libre         |
| Licence        | Termes propriétaires                                | AGPL v3                                 |

Tu cherches la version cloud ? → <https://salesiq.ch>

## Contribuer

Les contributions sont bienvenues. Lis [CONTRIBUTING.md](CONTRIBUTING.md) avant d'ouvrir une PR. On suit le [Code de conduite Contributor Covenant](CODE_OF_CONDUCT.md).

Les problèmes de sécurité doivent être signalés en privé — voir [SECURITY.md](SECURITY.md).

## Licence

SalesIQ est publié sous la **GNU Affero General Public License v3.0 ou ultérieure** (AGPL-3.0-or-later). Texte intégral dans [LICENSE](LICENSE).

**Concrètement, ça veut dire :**

- Tu peux utiliser, modifier et self-hoster ce code librement, y compris pour des usages commerciaux.
- Si tu modifies SalesIQ et l'offres comme service hébergé à d'autres, tu **dois** rendre ton code modifié disponible sous la même licence.
- Si tu redistribues le code, tu dois conserver la licence AGPL et les notices de copyright.

Si les termes AGPL ne te conviennent pas, [SalesIQ Cloud](https://salesiq.ch) propose une alternative managée avec des termes commerciaux.

## Remerciements

Construit sur d'excellents projets open-source : Next.js, Prisma, Inngest, Supabase, Tailwind, Vitest, MSW. Plomberie outreach par Unipile. Génération IA par Anthropic Claude.
