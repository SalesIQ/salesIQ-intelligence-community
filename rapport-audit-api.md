# Rapport d'Audit API Complet — Sales IQ Intelligence Engine

## Date : 2026-04-06

---

## Résumé Exécutif

- **Nombre total d'intégrations API externes : 6** (Claude/Anthropic, Lusha, Unipile, Microsoft Graph, AssemblyAI, Supabase)
- **Nombre total de points d'appel dans le code : 47+ endpoints actifs**
- **Services facturés à l'usage : Anthropic Claude, Lusha, AssemblyAI**
- **Services forfaitaires : Unipile, Supabase, Vercel, Microsoft Graph (gratuit)**
- **Variables d'environnement critiques : 16 principales**

---

## 1. API Claude (Anthropic)

### 1.1 — Test de Connexion

- **Fichier** : `src/app/api/settings/test-anthropic/route.ts` ligne 14
- **Fonction** : POST handler (test endpoint)
- **Modèle** : `claude-haiku-4-5-20251001`
- **Type** : Completion simple
- **Contexte** : Vérification de validité de la clé API Anthropic
- **Tokens** : ~30 input / ~10 output
- **Coût** : $0.00006/appel
- **Fréquence** : À la demande (Settings page)
- **Déclencheur** : Bouton manual "Test Anthropic Connection"

### 1.2 — Call Brief Generation (Coaching)

- **Fichier** : `src/app/api/calls/generate-brief/route.ts` ligne 35
- **Modèle** : `claude-haiku-4-5-20251001`
- **Type** : Completion simple
- **Contexte** : Génère un brief vendeur (200 mots max) basé sur profil entreprise pour coaching d'appel
- **Tokens** : ~800 input / ~400 output
- **Coût** : $0.00126/appel (Haiku 4.5: $1/MTok in, $5/MTok out)
- **Fréquence** : Par prospect contacté
- **Déclencheur** : Bouton "Générer Brief Coaching"

### 1.3 — Call Summarization

- **Fichier** : `src/app/api/calls/summarize/route.ts` ligne 67
- **Modèle** : `claude-haiku-4-5-20251001`
- **Type** : Completion simple
- **Contexte** : Résume transcription d'appel (3-5 lignes) : objet, points clés, résultat, next action
- **Tokens** : ~1200 input / ~300 output
- **Coût** : $0.00270/appel
- **Fréquence** : Après chaque appel enregistré
- **Déclencheur** : End-of-call handler dans CallCompanion

### 1.4 — Call Opener Generation (Cold Call Scripts)

- **Fichier** : `src/app/api/calls/generate-opener/route.ts` ligne 12
- **Modèle** : `claude-sonnet-4-6`
- **Type** : Completion simple (3 parties séparées)
- **Contexte** : Génère 3 éléments cold call (phrase secrétaire, intro décideur, accroche prospect)
- **Tokens** : ~1500 input / ~200 output
- **Coût** : $0.0075/appel (Sonnet: $3/MTok in, $15/MTok out)
- **Fréquence** : Par appel
- **Déclencheur** : Bouton "Generate Opener" avant appel

### 1.5 — Call Coaching Real-time (Streaming)

- **Fichier** : `src/app/api/calls/coaching/route.ts` lignes 69-86
- **Modèle** : `claude-haiku-4-5-20251001` ou `claude-sonnet-4-6`
- **Type** : Streaming completion (raw fetch)
- **Contexte** : Real-time coaching suggestions pendant appel (Cialdini, SPIN, MEDDIC)
- **Tokens** : ~2500 input / ~150 output (streamé)
- **Coût** : $0.00325/appel (Haiku) ou $0.00975/appel (Sonnet)
- **Fréquence** : Continu pendant l'appel (1-2 sec)
- **Note** : Coût multiplié par nombre de segments de transcription

### 1.6 — Lead Summary + ICP Scoring (Web Search)

- **Fichier** : `src/app/api/leads/[id]/generate-summary/route.ts` ligne 32
- **Modèle** : `claude-sonnet-4-20250514`
- **Type** : Completion + web_search tool (max 1 use)
- **Contexte** : Analyse entreprise, cherche infos récentes, retourne résumé + signaux (FUNDRAISING/HIRING/EXPANSION/NEWS) + scores ICP/Timing
- **Tokens** : ~1800 input / ~1000 output
- **Coût** : ~$0.0204/appel + web_search ($10/1000 searches = $0.01)
- **Fréquence** : Par lead analysé
- **Déclencheur** : Bouton "Generate Summary" ou auto

### 1.7 — Lead Contact Suggestion

- **Fichier** : `src/app/api/leads/[id]/contact/route.ts` ligne 48
- **Modèle** : `claude-sonnet-4-6`
- **Contexte** : Message d'accroche court (3-4 phrases) basé sur signaux lead
- **Tokens** : ~900 input / ~250 output
- **Coût** : $0.0065/appel
- **Fréquence** : À la demande

### 1.8 — Message Generation (Lead Outreach)

- **Fichier** : `src/app/api/leads/[id]/generate-message/route.ts` ligne 36
- **Modèle** : `claude-opus-4-6` ⚠️ **LE PLUS COÛTEUX**
- **Contexte** : Message de relance personnalisé (max 3 phrases), orienté valeur business
- **Tokens** : ~1200 input / ~250 output
- **Coût** : **$0.0368/appel** (Opus: $15/MTok in, $75/MTok out)
- **Fréquence** : À la demande
- **Recommandation** : Évaluer migration vers Sonnet pour -75% coût

### 1.9 — ICP Score Quick Calculation

- **Fichier** : `src/app/api/leads/[id]/generate-icp-score/route.ts` ligne 38
- **Modèle** : `claude-haiku-4-5-20251001`
- **Type** : Completion simple (JSON output)
- **Contexte** : Scores ICP/Timing (0-100) rapides basés sur profil workspace
- **Tokens** : ~800 input / ~100 output
- **Coût** : $0.0013/appel
- **Fréquence** : À la demande

### 1.10 — Cadence Message Generation

- **Fichier** : `src/app/api/cadences/[id]/generate/route.ts` ligne 98
- **Modèle** : `claude-sonnet-4-20250514`
- **Type** : Completion (loop par contact)
- **Contexte** : Génère messages PERSONNALISÉS pour chaque étape de cadence (email subject+body, LinkedIn) pour TOUS les contacts
- **Tokens** : ~2200 input / ~800 output par contact
- **Coût** : **$0.0186 × N_contacts** par cadence
- **Fréquence** : Par cadence lancée
- **Note** : Délai 300ms entre contacts (anti-rate-limit)
- **Exemple** : Cadence de 20 contacts = $0.37/cadence

### 1.11 — Cadence Follow-up Generation

- **Fichier** : `src/app/api/cadences/[id]/follow-up/route.ts` ligne 193
- **Modèle** : `claude-sonnet-4-6`
- **Contexte** : Suggestion follow-up basé sur conversation existante
- **Tokens** : ~1500 input / ~250 output
- **Coût** : $0.0083/appel
- **Fréquence** : À la demande

### 1.12 — Input Correction (Spell Check)

- **Fichier** : `src/app/api/pipeline/correct-input/route.ts` ligne 17
- **Modèle** : `claude-haiku-4-5-20251001`
- **Contexte** : Corrige typos sur job title / sector / geography
- **Tokens** : ~150 input / ~50 output
- **Coût** : $0.00040/appel
- **Fréquence** : À chaque input blur (potentiellement très fréquent)
- **⚠️ Attention** : Volume élevé si utilisé sur chaque saisie

### 1.13 — Decision Maker Web Search

- **Fichier** : `src/lib/decision-maker-search.ts` ligne 17
- **Modèle** : `claude-haiku-4-5-20251001`
- **Type** : Completion + web_search tool (max 1 use)
- **Contexte** : Recherche noms CEO/founders/VP Sales (pas emails/URLs)
- **Tokens** : ~600 input / ~400 output
- **Coût** : $0.00260/appel + web_search
- **Fréquence** : Par entreprise enrichie

### 1.14 — Discovery Lead Search

- **Fichier** : `src/lib/claude-search.ts` ligne 175
- **Modèle** : `claude-sonnet-4-6`
- **Type** : Completion + web_search tool (max 3 uses)
- **Contexte** : Recherche complète leads (company, signals, ICP/timing) depuis query texte
- **Tokens** : ~3000 input / ~2500 output
- **Coût** : **$0.0465/appel** + 3 web searches (~$0.03)
- **Fréquence** : Par recherche Discovery
- **Note** : Action la plus lourde en tokens output

### 1.15 — Follow-up Suggestion

- **Fichier** : `src/lib/learning.ts` ligne 146
- **Modèle** : `claude-sonnet-4-6`
- **Contexte** : Follow-up intelligent basé sur lead history + signals
- **Tokens** : ~1300 input / ~300 output
- **Coût** : $0.0084/appel
- **Fréquence** : Auto batch ou manuel

### 1.16 — Website Analyzer (Sender Profile)

- **Fichier** : `src/app/api/sender-profile/analyze/route.ts` ligne 84
- **Modèle** : `claude-haiku-4-5-20251001`
- **Contexte** : Analyse HTML site (strip+truncate), extrait company_name, description, value_prop
- **Tokens** : ~2000 input (truncated 8000 chars) / ~300 output
- **Coût** : $0.00350/appel
- **Fréquence** : Setup (une fois par workspace)
- **Déclencheur** : Bouton "Pré-remplir depuis site web"

---

## 2. API Lusha (Enrichissement)

### 2.1 — Email Lookup

- **Fichier** : `src/lib/lusha.ts` lignes 1-46 (`lushaLookupEmail`)
- **Endpoint** : `https://api.lusha.com/v2/person?firstName=X&lastName=Y&companyName=Z&revealEmails=true`
- **Contexte** : Enrichit contact avec email pro + job title + location
- **Facturation** : 1 crédit Lusha par lookup réussi (~$0.50-2 selon plan)
- **Points d'appel** :
  - `src/app/api/contacts/[id]/enrich-lusha/route.ts` ligne 56
  - `src/app/api/contacts/[id]/enrich-full/route.ts`
- **Fréquence** : Par contact enrichi

### 2.2 — Phone Lookup

- **Fichier** : `src/lib/lusha.ts` lignes 48-84 (`lushaLookupPhone`)
- **Endpoint** : `https://api.lusha.com/v2/person?...&revealPhones=true`
- **Contexte** : Enrichit contact avec numéro mobile
- **Facturation** : 1 crédit Lusha (téléphone = souvent 5-10 crédits selon plan)
- **Points d'appel** :
  - `src/app/api/contacts/[id]/enrich-lusha/route.ts` ligne 40
- **Fréquence** : À la demande

### 2.3 — Legacy Combined Lookup (Deprecated)

- **Fichier** : `src/lib/lusha.ts` lignes 87-137 (`lushaLookup`)
- **Contexte** : Fonction legacy combinant email + phone + LinkedIn
- **Note** : Gardée pour compatibilité

---

## 3. API Unipile (LinkedIn + Email)

### 3.1 — LinkedIn Profile Search

- **Fichier** : `src/lib/unipile.ts` lignes 89-143
- **Endpoint** : `https://{UNIPILE_DSN}/api/v1/linkedin/search?account_id=X` (POST)
- **Contexte** : Recherche profil par nom + entreprise
- **Facturation** : Forfait Unipile (pas de crédits)

### 3.2 — Decision Makers Search (2-step)

- **Fichier** : `src/lib/unipile.ts` lignes 158-257
- **Contexte** : Cherche CEO/CTO/CRO/CMO/Founders + VP Sales (2 requêtes)
- **Anti-ban** : Délai 500ms entre requêtes (ligne 224)

### 3.3 — LinkedIn Jobs Search

- **Fichier** : `src/lib/unipile.ts` lignes 294-349
- **Contexte** : Cherche job openings = signal d'embauche
- **Points d'appel** : `src/app/api/pipeline/linkedin-jobs/route.ts` (cron)

### 3.4 — LinkedIn Company Search

- **Fichier** : `src/lib/unipile.ts` lignes 354-392

### 3.5 — LinkedIn Invite Send

- **Fichier** : `src/lib/unipile.ts` lignes 403-444
- **Endpoint** : `/api/v1/users/invite` (POST)
- **Anti-ban** : Quota quotidien 8-15 invites/jour randomisé
- **Points d'appel** : `src/app/api/cadences/cron-send/route.ts`

### 3.6 — LinkedIn Message Send

- **Fichier** : `src/lib/unipile.ts` lignes 451-515
- **Endpoint** : `/api/v1/chats/message` (POST)
- **Anti-ban** : Quota 15-40 messages/jour randomisé
- **Points d'appel** : `src/app/api/cadences/cron-send/route.ts`

### 3.7 — Connection Acceptance Check

- **Fichier** : `src/lib/unipile.ts` lignes 525-553
- **Endpoint** : `/api/v1/users/{identifier}?account_id=X` (GET)

### 3.8 — LinkedIn Reply Check

- **Fichier** : `src/lib/unipile.ts` lignes 559-589
- **Endpoint** : `/api/v1/chats/{chatId}/messages` (GET)

### 3.9 — LinkedIn Conversation History

- **Fichier** : `src/lib/unipile.ts` lignes 609-637
- **Endpoint** : `/api/v1/chats/{chatId}/messages` (GET)
- **Contexte** : Récupère historique pour follow-up intelligent

### 3.10 — Email Send via Unipile (Legacy)

- **Fichier** : `src/app/api/emails/send/route.ts` ligne 27
- **Note** : En transition vers Microsoft Graph
- **Anti-ban** : Quota 100 emails/jour

### 3.11 — Webhook Registration

- **Fichier** : `src/app/api/webhooks/unipile/register/route.ts` lignes 46 + 99
- **Endpoint** : `/api/v1/webhooks` (POST/GET)

---

## 4. API Microsoft Graph

### 4.1 — Token Refresh

- **Fichier** : `src/lib/microsoft-graph.ts` lignes 54-97
- **Endpoint** : `https://login.microsoftonline.com/{tenantId}/oauth2/v2.0/token`
- **Facturation** : Gratuit
- **Fréquence** : Auto toutes les ~1h (5 min buffer)

### 4.2 — Send Email via Graph

- **Fichier** : `src/lib/email.ts` lignes 87-131
- **Endpoint** : `https://graph.microsoft.com/v1.0/me/sendMail`
- **Facturation** : Gratuit (throttling ~10000 requests/10min)
- **Points d'appel** :
  - `src/lib/email.ts` (wrapper)
  - `src/app/api/emails/send/route.ts`
  - `src/app/api/cadences/cron-send/route.ts`

### 4.3 — Get Sent Items

- **Fichier** : `src/lib/email.ts` lignes 155-175
- **Endpoint** : `/me/mailFolders/SentItems/messages`
- **Contexte** : Affichage emails envoyés dans UI

### 4.4 — Check Email Replies

- **Fichier** : `src/lib/email.ts` lignes 181-294
- **Endpoint** : `/me/mailFolders/Inbox/messages` (filter last 24h)
- **Points d'appel** : `src/app/api/cadences/cron-replies/route.ts`

### 4.5 — Subscribe to Inbox Notifications

- **Fichier** : `src/lib/microsoft-graph.ts` lignes 180-211
- **Endpoint** : `/subscriptions` (POST)
- **Contexte** : Webhooks temps réel nouveaux emails (expire 3 jours, auto-renew)

### 4.6 — Renew Subscription

- **Fichier** : `src/lib/microsoft-graph.ts` lignes 216-229
- **Endpoint** : `/subscriptions/{id}` (PATCH)

---

## 5. API AssemblyAI (Speech-to-Text)

### 5.1 — Stream Token Generation

- **Fichier** : `src/app/api/calls/stream-token/route.ts` ligne 14
- **Endpoint** : `https://streaming.assemblyai.com/v3/token?expires_in_seconds=600`
- **Contexte** : Token temporaire (10 min) pour WebSocket real-time transcription
- **Facturation** : ~$0.15/heure (u3-rt-pro model) de transcription
- **Fréquence** : Une fois par appel démarré

---

## 6. Autres Services Externes

### 6.1 — Supabase

- **Service** : PostgreSQL + Auth
- **Facturation** : Forfaitaire (Pro: $25/mois)
- **Variables** : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`

### 6.2 — Vercel

- **Service** : Hosting + Crons
- **Facturation** : Forfaitaire (Pro: $20/mois)
- **Note** : `vercel.json` → crons configurés via cron-job.org externe

---

## 7. Routes Internes Consommatrices

### Cron Jobs

#### Cadence Send Cron

- **Route** : `src/app/api/cadences/cron-send/route.ts`
- **Trigger** : cron-job.org (15 min, 8h-18h weekdays)
- **Auth** : Bearer `CRON_SECRET`
- **Services** : Unipile (invite/message/connection-check), Microsoft Graph (sendMail)
- **Anti-ban** : Jitter 0-15s, quotas quotidiens randomisés

#### Cadence Replies Check Cron

- **Route** : `src/app/api/cadences/cron-replies/route.ts`
- **Services** : Unipile (checkLinkedInReply, max 50), Microsoft Graph (checkEmailReplies)
- **Fréquence recommandée** : 30-60 min

#### Pipeline Daily Cron

- **Route** : `src/app/api/pipeline/daily/route.ts`
- **Services** : Unipile jobs search, Claude analyze

### Webhooks

#### Unipile Webhook

- **Route** : `src/app/api/webhooks/unipile/route.ts`
- **Events** : `message_received`, `new_relation`, `relation_created`
- **Action** : Stocke message DB, marque cadence "replied", skip steps restants

#### Microsoft Graph Webhook

- **Route** : `src/app/api/webhooks/microsoft/route.ts`
- **Events** : `created` (new email)
- **Validation** : Echo validationToken (GET)

---

## 8. TABLEAU RÉCAPITULATIF DES COÛTS

| Action utilisateur                | Service    | Modèle/Endpoint          | Coût unitaire | Crédits suggérés |
| --------------------------------- | ---------- | ------------------------ | ------------- | ---------------- |
| Analyser site web (sender)        | Claude     | Haiku 4.5                | $0.0035       | 1 crédit         |
| Test API connection               | Claude     | Haiku 4.5                | $0.00006      | Gratuit          |
| Correction input (typo)           | Claude     | Haiku 4.5                | $0.0004       | Gratuit          |
| Call Brief coaching               | Claude     | Haiku 4.5                | $0.00126      | 1 crédit         |
| Call Summarization                | Claude     | Haiku 4.5                | $0.0027       | 1 crédit         |
| ICP Score Quick                   | Claude     | Haiku 4.5                | $0.0013       | 1 crédit         |
| Decision Maker Search             | Claude     | Haiku 4.5 + tool         | $0.0026       | 2 crédits        |
| Call Coaching (live, par segment) | Claude     | Haiku 4.5                | $0.00325      | Inclus forfait   |
| Cold Call Opener (3 parties)      | Claude     | Sonnet 4.6               | $0.0075       | 2 crédits        |
| Lead Contact Suggestion           | Claude     | Sonnet 4.6               | $0.0065       | 2 crédits        |
| Follow-up Suggestion              | Claude     | Sonnet 4.6               | $0.0084       | 3 crédits        |
| Cadence Follow-up                 | Claude     | Sonnet 4.6               | $0.0083       | 3 crédits        |
| Cadence Gen (par contact)         | Claude     | Sonnet 4-20250514        | $0.0186       | 5 crédits        |
| Lead Summary + ICP (web)          | Claude     | Sonnet 4-20250514 + tool | $0.0304       | 8 crédits        |
| **Message Gen (Opus)** ⚠️         | Claude     | **Opus 4.6**             | **$0.0368**   | **10 crédits**   |
| **Discovery Search** ⚠️           | Claude     | Sonnet 4.6 + 3 tools     | **$0.0765**   | **15 crédits**   |
| Email Lookup                      | Lusha      | /v2/person               | ~$0.50-2      | 3 crédits        |
| Phone Lookup                      | Lusha      | /v2/person               | ~$0.50-2      | 5 crédits        |
| LinkedIn Invite                   | Unipile    | /users/invite            | Forfait       | Inclus           |
| LinkedIn Message                  | Unipile    | /chats/message           | Forfait       | Inclus           |
| Email Send (Graph)                | MS Graph   | /sendMail                | Gratuit       | Inclus           |
| Live Call Transcription           | AssemblyAI | u3-rt-pro                | ~$0.15/h      | Par minute       |

---

## 9. RECOMMANDATIONS PRICING CRÉDITS

### Modèle Hybride Recommandé

**Forfait de Base (mensuel) + Crédits Add-on**

#### Plan Starter — $49/mois

- 50 Discovery searches
- 10 cadences actives (≤10 contacts chacune)
- Call coaching illimité (AssemblyAI + Haiku)
- LinkedIn/Email sending illimité (Unipile/Graph forfait)
- 100 crédits inclus
- Pas d'enrichissement Lusha

#### Plan Pro — $149/mois

- 300 Discovery searches
- 50 cadences actives (illimité contacts)
- Call coaching (Sonnet pour meilleure qualité)
- 500 crédits inclus
- 50 Lusha lookups inclus

#### Plan Scale — $399/mois

- Discovery illimité
- Cadences illimitées
- 2000 crédits inclus
- 250 Lusha lookups inclus
- Priority support

#### Crédits Add-on

- **1000 crédits = $39** (marge 70% vs coûts directs moyens)
- **5000 crédits = $149** (meilleure valeur)

### Actions Coûteuses à Surveiller ⚠️

1. **Discovery Search** : $0.0765/recherche + 3 web searches
   - Mitigation : Cache 24h des résultats, limiter à 2 web searches
   - Migration possible : Pre-compute + stockage DB

2. **Message Generation (Opus 4.6)** : $0.0368/message
   - **Recommandation forte** : Migrer vers Sonnet 4.6 → $0.0065 (**-82% coût**)
   - Tester qualité A/B avant migration

3. **Cadence Generation** : $0.0186 × N_contacts
   - Cadence de 50 contacts = $0.93
   - Mitigation : Batch multi-contact en un seul appel (prompt plus long mais output combiné)

4. **Lead Summary + ICP** : $0.0304/lead
   - Volume important si utilisé sur tous les leads
   - Mitigation : Lazy loading (on-demand seulement)

### Actions Quasi-Gratuites (à inclure en base)

- Input Correction ($0.0004)
- Test API ($0.00006)
- Call Brief ($0.00126)
- ICP Score Quick ($0.0013)
- Call Summarization ($0.0027)
- Website Analyzer ($0.0035)
- LinkedIn send (forfait)
- Email send (gratuit Graph)

### Optimisations Techniques Recommandées

1. **Batch cadence generation** : Un seul appel Claude avec tous les contacts
   - Économie estimée : -60% coût cadence

2. **Cache web_search results** : TTL 24h pour queries identiques
   - Économie estimée : -30% coût Discovery

3. **Downgrade Message Generation** : Opus → Sonnet
   - Économie estimée : -82% sur cette action

4. **Pre-compute ICP scores** : Batch nightly cron au lieu de on-demand
   - Meilleure UX + coût amorti

5. **Réduire Decision Maker search** : 2 requêtes Unipile → 1 avec query optimisée

---

## 10. VARIABLES D'ENVIRONNEMENT

### Anthropic

- `ANTHROPIC_API_KEY` ⚠️ Required

### Lusha

- `LUSHA_API_KEY` ⚠️ Required

### Unipile

- `UNIPILE_DSN` ⚠️ Required (ex: "api30.unipile.com:16079")
- `UNIPILE_API_KEY` ⚠️ Required
- `UNIPILE_ACCOUNT_ID` (optional)
- `UNIPILE_WEBHOOK_SECRET` (optional)

### Microsoft

- `MICROSOFT_CLIENT_ID` ⚠️ Required
- `MICROSOFT_CLIENT_SECRET` ⚠️ Required
- `MICROSOFT_TENANT_ID` (defaults "common")
- `MICROSOFT_REDIRECT_URI` ⚠️ Required

### AssemblyAI

- `ASSEMBLYAI_API_KEY` ⚠️ Required

### Supabase

- `NEXT_PUBLIC_SUPABASE_URL` (public)
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` (public)
- `SUPABASE_SERVICE_ROLE_KEY` ⚠️ Server-only

### Database & Security

- `DATABASE_URL` ⚠️ Required
- `CRON_SECRET` ⚠️ Required
- `ENCRYPTION_SECRET` ⚠️ Required
- `ADMIN_API_SECRET` (optional)

### App

- `APP_URL`, `NEXT_PUBLIC_APP_URL`
- `VERCEL_URL`, `VERCEL_BRANCH_URL`, `VERCEL_PROJECT_PRODUCTION_URL` (auto)
- `DEFAULT_WORKSPACE_NAME`

---

## 11. POINTS DE SURVEILLANCE

1. **Coûts Claude** : Monitoring mensuel par modèle (Haiku vs Sonnet vs Opus)
2. **Anti-ban Unipile** : Vérifier respect des quotas quotidiens (8-15 invites, 15-40 messages, 100 emails)
3. **Microsoft Graph subscriptions** : Expiration 3 jours → s'assurer que le renewal cron tourne
4. **Token refresh** : Graph token debounced correctement
5. **Rate limits Unipile** : Délai 500ms implémenté, augmenter si nécessaire
6. **Web search costs** : $10/1000 searches = à comptabiliser séparément
7. **AssemblyAI** : Coût à la minute de transcription, peut exploser si utilisation intensive

---

**Fin du rapport d'audit complet.**
