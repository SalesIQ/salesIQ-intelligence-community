# Rapport Pricing — Sales IQ Intelligence Engine

## Date : 2026-04-06

## Objectif : Modèle 3 plans + crédits avec marge 70-75%

---

## Résumé Exécutif

**Modèle recommandé :** Abonnement mensuel incluant un bucket de crédits + achat de crédits additionnels.

| Plan           | Prix/mois | Crédits inclus | Marge nette | Public cible                              |
| -------------- | --------- | -------------- | ----------- | ----------------------------------------- |
| **Starter**    | **€49**   | 300            | ~75%        | Solo founders, test de la plateforme      |
| **Pro**        | **€149**  | 1 500          | ~70%        | SDRs actifs, équipes commerciales petites |
| **Entreprise** | **€449**  | 4 000          | ~72%        | Équipes scale, multi-seat                 |

**Add-on crédits :**

- 500 crédits → €19 (marge 74%)
- 2 000 crédits → €69 (marge 71%)
- 5 000 crédits → €159 (marge 69%)

**Valorisation d'1 crédit :**

- Coût brut pour nous : **~$0.010**
- Prix de vente moyen : **€0.032 à €0.038** selon volume

---

## 1. Grille des Coûts Réels (post-migration Opus→Sonnet)

### Actions Claude (tokens estimés × tarifs actuels)

| Action                            | Modèle          | Coût/appel   | Crédits |
| --------------------------------- | --------------- | ------------ | ------- |
| Test API connection               | Haiku 4.5       | $0.00006     | Gratuit |
| Input Correction (typo)           | Haiku 4.5       | $0.00040     | Gratuit |
| Call Brief Coaching               | Haiku 4.5       | $0.00126     | 1       |
| ICP Score Quick                   | Haiku 4.5       | $0.00130     | 1       |
| Decision Maker Search             | Haiku 4.5 + web | $0.00260     | 1       |
| Call Summarization                | Haiku 4.5       | $0.00270     | 1       |
| Website Analyzer                  | Haiku 4.5       | $0.00350     | 1       |
| Lead Contact Suggestion           | Sonnet 4.6      | $0.00650     | 1       |
| **Message Generation** (ex-Opus)  | **Sonnet 4.6**  | **$0.00650** | **1**   |
| Call Opener (3 parts)             | Sonnet 4.6      | $0.00750     | 1       |
| Cadence Follow-up                 | Sonnet 4.6      | $0.00830     | 1       |
| Follow-up Suggestion              | Sonnet 4.6      | $0.00840     | 1       |
| Cadence Generation (par contact)  | Sonnet          | $0.01860     | 2       |
| Lead Summary + ICP (web search)   | Sonnet          | $0.03040     | 3       |
| Discovery Search (3 web searches) | Sonnet          | $0.07650     | 8       |

### Actions Call Coaching (Real-time)

| Action                             | Coût         | Crédits             |
| ---------------------------------- | ------------ | ------------------- |
| Call Coaching (Haiku, par segment) | $0.00325     | Inclus dans minutes |
| AssemblyAI transcription           | ~$0.0025/min | Inclus dans minutes |
| **Appel 15 min type**              | ~$0.20       | **20 crédits**      |
| **Appel 30 min type**              | ~$0.40       | **40 crédits**      |

### Actions Lusha (Enrichissement)

| Action       | Coût estimé | Crédits |
| ------------ | ----------- | ------- |
| Email Lookup | ~$0.10      | 10      |
| Phone Lookup | ~$0.40      | 40      |

### Actions Unipile / Microsoft Graph

| Action                       | Coût         | Crédits |
| ---------------------------- | ------------ | ------- |
| LinkedIn Invite/Message send | Forfait seat | Inclus  |
| Email Send via Graph         | Gratuit      | Inclus  |
| Webhook replies              | Gratuit      | Inclus  |

---

## 2. Coûts Fixes Mensuels (par workspace actif)

| Poste                                      | Coût/mois               |
| ------------------------------------------ | ----------------------- |
| Unipile seat (LinkedIn)                    | ~$25 par siège connecté |
| Supabase Pro (amortized)                   | ~$2                     |
| Vercel Pro (amortized)                     | ~$2                     |
| Anthropic support/overhead                 | ~$1                     |
| **Total fixe par workspace avec LinkedIn** | **~$30**                |
| **Total fixe par workspace sans LinkedIn** | **~$5**                 |

---

## 3. Plan STARTER — €49/mois

### Cible

Solo founders, freelances commerciaux, testeurs. Usage modéré, pas de coaching live, pas de LinkedIn automation.

### Features incluses

- ✅ CRM illimité (contacts, entreprises, deals)
- ✅ **Discovery Search** (limité à 10/mois inclus)
- ✅ **Email automation** via Microsoft Graph (Outlook/Gmail connecté)
- ✅ Cadences email-only (jusqu'à 3 cadences actives)
- ✅ Lead summaries + ICP scoring
- ✅ Website analyzer
- ✅ 1 user seat
- ❌ **Pas de call coaching**
- ❌ **Pas de LinkedIn automation** (Unipile seat non inclus)
- ❌ Pas de follow-up engine automatique
- ❌ Pas d'enrichissement Lusha automatique

### Crédits inclus

**300 crédits/mois** (roll-over 1 mois max)

Exemples d'usage avec 300 crédits :

- 10 Discovery searches (80 crédits)
- 20 Lead summaries (60 crédits)
- 50 messages générés (50 crédits)
- 20 cadence generations pour 5 contacts (200 crédits) — **ou** —
- Autres combinaisons

### Analyse financière

| Poste                       | Valeur        |
| --------------------------- | ------------- |
| Revenue                     | €49           |
| Coût infra (pas de Unipile) | $5            |
| Coût crédits (300 × $0.01)  | $3            |
| Coût support amortized      | $2            |
| **Coût total**              | **$10 (~€9)** |
| **Marge nette**             | **~82%**      |

> Marge supérieure à la cible car pas de Unipile. Laisse de la marge pour upgrade plan.

---

## 4. Plan PRO — €149/mois

### Cible

SDRs actifs, équipes commerciales petites (2-3 personnes), consultants sales.

### Features incluses

- ✅ Tout Starter
- ✅ **LinkedIn automation** (Unipile seat inclus)
- ✅ **Cadences multi-canal** (LinkedIn + Email, illimitées)
- ✅ **Call coaching live** (transcription + suggestions real-time)
- ✅ **Decision maker search** automatique
- ✅ **Follow-up engine** (suggestions IA automatiques)
- ✅ Lusha enrichissement (crédits débités du bucket)
- ✅ Webhook temps réel (replies LinkedIn + Email)
- ✅ 3 user seats

### Crédits inclus

**1 500 crédits/mois** + **5 heures de call coaching/mois**

Exemples d'usage avec 1 500 crédits :

- 50 Discovery searches (400 crédits)
- 100 Lead summaries (300 crédits)
- 10 cadences pour 20 contacts (400 crédits)
- 20 Lusha emails (200 crédits)
- 200 messages/follow-ups (200 crédits)
- **Total : 1 500 crédits**

### Analyse financière

| Poste                                      | Valeur         |
| ------------------------------------------ | -------------- |
| Revenue                                    | €149           |
| Coût infra                                 | $5             |
| Coût Unipile seat                          | $25            |
| Coût 5h call coaching (AssemblyAI + Haiku) | $2             |
| Coût crédits (1 500 × $0.01)               | $15            |
| Support amortized                          | $3             |
| **Coût total**                             | **$50 (~€46)** |
| **Marge nette**                            | **~69%**       |

> Cible 70% atteinte. Plan le plus équilibré, destiné à être le plan principal.

---

## 5. Plan ENTREPRISE — €449/mois

### Cible

Équipes scale (5+ commerciaux), startups Series A/B, agences sales.

### Features incluses

- ✅ Tout Pro
- ✅ **2 Unipile seats** inclus (LinkedIn multi-accounts)
- ✅ **Call coaching illimité**
- ✅ **Multi-seat** jusqu'à 10 users
- ✅ **SSO** (à implémenter)
- ✅ Priority support (Slack channel dédié)
- ✅ Custom onboarding (1h)
- ✅ Dashboard analytics avancé
- ✅ Export CSV/API access
- ✅ Custom ICP scoring

### Crédits inclus

**4 000 crédits/mois** + **call coaching illimité**

Exemples d'usage :

- 200 Discovery searches (1 600 crédits)
- 500 Lead summaries (1 500 crédits)
- 100 Lusha lookups mixtes (500 crédits)
- 400 messages/follow-ups (400 crédits)

### Analyse financière

| Poste                          | Valeur           |
| ------------------------------ | ---------------- |
| Revenue                        | €449             |
| Coût infra                     | $10              |
| Coût 2 Unipile seats           | $50              |
| Coût call coaching (~30h)      | $9               |
| Coût crédits (4 000 × $0.01)   | $40              |
| Support + onboarding amortized | $15              |
| **Coût total**                 | **$124 (~€115)** |
| **Marge nette**                | **~74%**         |

> Marge supérieure au Pro, justifie le niveau de support.

---

## 6. Add-ons Crédits

Pour les utilisateurs qui dépassent leur bucket mensuel sans upgrade.

| Pack                         | Prix | Prix/crédit | Coût pour nous | Marge |
| ---------------------------- | ---- | ----------- | -------------- | ----- |
| **Pack S — 500 crédits**     | €19  | €0.038      | $5             | 74%   |
| **Pack M — 2 000 crédits**   | €69  | €0.035      | $20            | 71%   |
| **Pack L — 5 000 crédits**   | €159 | €0.032      | $50            | 69%   |
| **Pack XL — 15 000 crédits** | €439 | €0.029      | $150           | 66%   |

**Logique :** plus tu achètes, meilleur est le prix unitaire (incitation volume).

---

## 7. Comparaison Rapide des 3 Plans

|                          | Starter     | Pro              | Entreprise       |
| ------------------------ | ----------- | ---------------- | ---------------- |
| **Prix/mois**            | €49         | €149             | €449             |
| **Seats**                | 1           | 3                | 10               |
| **Crédits inclus**       | 300         | 1 500            | 4 000            |
| **Discovery Search**     | ✅ (limité) | ✅               | ✅               |
| **Email Automation**     | ✅          | ✅               | ✅               |
| **LinkedIn Automation**  | ❌          | ✅               | ✅ (2 seats)     |
| **Call Coaching Live**   | ❌          | ✅ (5h)          | ✅ illimité      |
| **Enrichissement Lusha** | ❌          | ✅ (via crédits) | ✅ (via crédits) |
| **Follow-up Engine IA**  | ❌          | ✅               | ✅               |
| **Webhooks temps réel**  | ❌          | ✅               | ✅               |
| **Priority support**     | ❌          | ❌               | ✅               |
| **SSO / Custom ICP**     | ❌          | ❌               | ✅               |
| **Marge estimée**        | 82%         | 69%              | 74%              |

---

## 8. Stratégie de Pricing & Rationale

### Pourquoi pas de LinkedIn sur Starter

Unipile seat = $25/mois, non compressible. Inclure LinkedIn sur un plan à €49 écraserait la marge à 30-40%. Mieux vaut faire du Starter un plan "email-only lead intelligence" et upseller vers Pro pour LinkedIn.

### Pourquoi call coaching sur Pro (pas Starter)

Transcription AssemblyAI + Haiku coaching coûte ~€1-2 pour un appel 15 min. Ce n'est pas le problème principal : c'est une feature premium différenciante qui justifie l'écart €49 → €149.

### Pourquoi 300 crédits sur Starter

- Permet ~10 Discovery searches + 50 messages = assez pour évaluer la plateforme
- Évite que des utilisateurs exploitent Starter pour du usage Pro
- Pousse naturellement vers add-on ou upgrade

### Levers d'optimisation marge

1. **Batch Cadence Generation** : -60% coût par cadence → +5pts marge Pro
2. **Cache Discovery 24h** : -30% coût Discovery → +3pts marge
3. **Lusha plan Enterprise** (volume) : -30% coût lookups
4. **Haiku pour Lead Summary** au lieu de Sonnet : -60% coût sur cette action

---

## 9. Projections Revenue & Marge

### Hypothèses mix clients (sur 100 clients payants)

- 60 Starter (60%)
- 35 Pro (35%)
- 5 Entreprise (5%)

### Revenu mensuel

| Plan       | Clients | Revenue     | Coût total | Marge            |
| ---------- | ------- | ----------- | ---------- | ---------------- |
| Starter    | 60      | €2 940      | €540       | €2 400           |
| Pro        | 35      | €5 215      | €1 610     | €3 605           |
| Entreprise | 5       | €2 245      | €575       | €1 670           |
| **Total**  | **100** | **€10 400** | **€2 725** | **€7 675 (74%)** |

Revenue ARR : **€124 800/an**
Marge nette : **~74%**

### Avec add-ons crédits (estimation 15% des clients Pro en dépassement)

- 5 clients Pro achètent Pack M (€69) / mois : +€345
- 2 clients Starter achètent Pack S (€19) / mois : +€38
- **Revenue add-ons** : +€383/mois

Revenue total mensuel : **€10 783**
ARR : **€129 400**

---

## 10. Actions Recommandées

### À court terme (avant lancement pricing)

1. ✅ Migration Opus→Sonnet déjà effectuée (−82% sur Message Gen)
2. 🔧 Implémenter tracking de consommation crédits en DB (table `credit_ledger`)
3. 🔧 Afficher balance crédits en header + alerte à 20%
4. 🔧 Mapper chaque action IA à son coût en crédits (constante partagée)
5. 🔧 Intégrer Stripe subscriptions + one-time payments pour add-ons

### À moyen terme (optimisations)

1. 🔧 Batch cadence generation (multi-contact dans un seul prompt)
2. 🔧 Cache Discovery/Lead Summary avec TTL 24h
3. 🔧 Downgrade Lead Summary vers Haiku (A/B tester qualité)
4. 🔧 Migrer certaines actions Sonnet vers Haiku quand possible

### À long terme (scale)

1. Négocier volume Anthropic / Lusha / Unipile à 1000+ users
2. Implémenter usage caps automatiques pour éviter mauvaises surprises
3. Dashboard admin pour voir consommation par workspace
4. Plans Entreprise sur mesure (custom MSA)

---

**Fin du rapport pricing.**

**Plan d'action immédiat suggéré :** valider les 3 plans + tarifs, puis commencer l'intégration Stripe et le système de crédits.
