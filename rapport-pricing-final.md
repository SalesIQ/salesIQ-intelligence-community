# Rapport Pricing Final — Sales IQ Intelligence Engine

## Date : 2026-04-06

## Version : V6 finale (mensuel/annuel)

---

## Résumé Exécutif

| Plan           | Mensuel           | Annuel (/mois) | Annuel total | Économie | Seats | IA     | Enrich |
| -------------- | ----------------- | -------------- | ------------ | -------- | ----- | ------ | ------ |
| **Starter**    | **€109**          | **€89**        | €1 068       | 18%      | 1     | 200    | 100    |
| **Pro**        | **€219**          | **€179**       | €2 148       | 18%      | 2     | 1 000  | 150    |
| **Business**   | **€349**          | **€279**       | €3 348       | 20%      | 5     | 2 000  | 200    |
| **Entreprise** | **Contact Sales** | —              | —            | —        | 10+   | custom | custom |

### Marges par plan

| Plan     | Coût   | Marge mensuel | Marge annuel |
| -------- | ------ | ------------- | ------------ |
| Starter  | €20.90 | **81%**       | **77%**      |
| Pro      | €40.65 | **81%**       | **77%**      |
| Business | €74.20 | **79%**       | **73%**      |

**Stratégie crédits :**

- Crédits IA (Anthropic) : marge 80% sur add-ons, généreux dans les plans (coûtent €0.009/unité)
- Crédits Enrich (Lusha) : marge 33% sur add-ons (facteur x1.5), conservateurs dans les plans (coûtent €0.081/unité)
- L'enrichissement est un loss leader qui tire la consommation IA (forte marge)

---

## 1. Coûts Réels Vérifiés

### Lusha (vérifié sur dashboard)

- Abonnement : $370/an pour 4 200 crédits
- **1 crédit Lusha = $0.088 ≈ €0.081**
- Email via API = 2 crédits Lusha (1 appel + 1 reveal) = **€0.162**
- Phone via API = 6 crédits Lusha (1 appel + 5 reveal) = **€0.486**

### Anthropic (post-migration Opus → Sonnet)

- Haiku 4.5 : €1/MTok input, €5/MTok output
- Sonnet 4.6 : €3/MTok input, €15/MTok output
- **Coût moyen par crédit IA : €0.009**

### Unipile

- **€5/seat/mois** (volume >10 users)

### AssemblyAI

- ~€0.135/heure de transcription (u3-rt-pro)

### Infrastructure

- Supabase Pro amortized : ~€2/workspace
- Vercel Pro amortized : ~€2/workspace

---

## 2. Analyse Financière Par Plan

### STARTER — €109/mois mensuel | €89/mois annuel

| Poste                        | Coût            |
| ---------------------------- | --------------- |
| Unipile 1 seat               | €5.00           |
| Infrastructure               | €4.00           |
| 200 crédits IA (×€0.009)     | €1.80           |
| 100 crédits Enrich (×€0.081) | €8.10           |
| Support amortized            | €2.00           |
| **Total coût**               | **€20.90**      |
| **Revenue mensuel**          | **€109.00**     |
| **Revenue annuel**           | **€89.00/mois** |
| **Profit mensuel**           | **€88.10**      |
| **Profit annuel**            | **€68.10**      |
| **Marge mensuel / annuel**   | **81% / 77%**   |

**Usage type (1 mois solo founder) :**

- 8 Discovery searches = 64 IA
- 30 Lead summaries = 90 IA
- 40 messages = 40 IA
- ~200 IA consommés
- 50 emails enrichis = 100 Enrich

### PRO — €219/mois mensuel | €179/mois annuel

| Poste                            | Coût             |
| -------------------------------- | ---------------- |
| Unipile 2 seats                  | €10.00           |
| Infrastructure                   | €4.00            |
| Coaching 5h (AssemblyAI + Haiku) | €2.50            |
| 1 000 crédits IA (×€0.009)       | €9.00            |
| 150 crédits Enrich (×€0.081)     | €12.15           |
| Support amortized                | €3.00            |
| **Total coût**                   | **€40.65**       |
| **Revenue mensuel**              | **€219.00**      |
| **Revenue annuel**               | **€179.00/mois** |
| **Profit mensuel**               | **€178.35**      |
| **Profit annuel**                | **€138.35**      |
| **Marge mensuel / annuel**       | **81% / 77%**    |

**Usage type (1 mois équipe 2 SDR) :**

- 30 Discovery searches = 240 IA
- 80 Lead summaries = 240 IA
- 150 messages = 150 IA
- 15 cadences × 5 contacts = 150 IA
- Coaching 20h = 200 IA
- ~980 IA consommés
- 75 emails enrichis = 150 Enrich

### BUSINESS — €349/mois mensuel | €279/mois annuel

| Poste                        | Coût             |
| ---------------------------- | ---------------- |
| Unipile 5 seats              | €25.00           |
| Infrastructure               | €5.00            |
| Coaching 15h                 | €5.00            |
| 2 000 crédits IA (×€0.009)   | €18.00           |
| 200 crédits Enrich (×€0.081) | €16.20           |
| Support amortized            | €5.00            |
| **Total coût**               | **€74.20**       |
| **Revenue mensuel**          | **€349.00**      |
| **Revenue annuel**           | **€279.00/mois** |
| **Profit mensuel**           | **€274.80**      |
| **Profit annuel**            | **€204.80**      |
| **Marge mensuel / annuel**   | **79% / 73%**    |

**Usage type (1 mois équipe 5 pers) :**

- 60 Discovery = 480 IA
- 200 Lead summaries = 600 IA
- 300 messages = 300 IA
- 30 cadences × 5 contacts = 300 IA
- Coaching 30h = 300 IA
- ~1 980 IA consommés
- 100 emails enrichis = 200 Enrich

---

## 3. Add-ons

### Packs Crédits IA (marge 80%)

| Pack   | Crédits | Prix | Coût    | Profit  | Marge |
| ------ | ------- | ---- | ------- | ------- | ----- |
| Small  | 500     | €25  | €4.50   | €20.50  | 82%   |
| Medium | 2 000   | €95  | €18.00  | €77.00  | 81%   |
| Large  | 5 000   | €229 | €45.00  | €184.00 | 80%   |
| XL     | 15 000  | €675 | €135.00 | €540.00 | 80%   |

### Packs Crédits Enrichissement (marge 33%, facteur x1.5)

| Pack   | Crédits | Usage                   | Prix | Coût    | Profit | Marge |
| ------ | ------- | ----------------------- | ---- | ------- | ------ | ----- |
| Small  | 50      | 25 emails / 8 phones    | €6   | €4.05   | €1.95  | 33%   |
| Medium | 200     | 100 emails / 33 phones  | €24  | €16.20  | €7.80  | 33%   |
| Large  | 500     | 250 emails / 83 phones  | €61  | €40.50  | €20.50 | 34%   |
| XL     | 1 500   | 750 emails / 250 phones | €182 | €121.50 | €60.50 | 33%   |

### Seats additionnels : €49/mois (coût réel ~€10, marge 80%)

---

## 4. Features Par Plan

| Feature                   | Starter €109/€89 | Pro €219/€179 | Business €349/€279 | Entreprise       |
| ------------------------- | ---------------- | ------------- | ------------------ | ---------------- |
| **Seats**                 | 1                | 2             | 5                  | 10+              |
| **Crédits IA**            | 200              | 1 000         | 2 000              | Sur devis        |
| **Crédits Enrich**        | 100              | 150           | 200                | Sur devis        |
| CRM illimité              | ✅               | ✅            | ✅                 | ✅               |
| LinkedIn + Email cadences | ✅ (5)           | ✅ (15)       | ✅ illimitées      | ✅ illimitées    |
| Discovery Search          | ✅               | ✅            | ✅                 | ✅               |
| Lead Summaries + ICP      | ✅               | ✅            | ✅                 | ✅               |
| Messages IA               | ✅               | ✅            | ✅                 | ✅               |
| Website Analyzer          | ✅               | ✅            | ✅                 | ✅               |
| Webhooks temps réel       | ✅               | ✅            | ✅                 | ✅               |
| **Call Coaching Live**    | ❌               | ✅ (5h)       | ✅ (15h)           | ✅ illimité      |
| **Connexion Agenda**      | ❌               | ✅            | ✅                 | ✅               |
| **Follow-up Engine IA**   | ❌               | ✅            | ✅                 | ✅               |
| **Decision Maker auto**   | ❌               | ✅            | ✅                 | ✅               |
| **Priority Support**      | ❌               | ❌            | ✅                 | ✅ (Slack + SLA) |
| **Dashboard Analytics**   | ❌               | ❌            | ✅                 | ✅               |
| **Export CSV**            | ❌               | ❌            | ✅                 | ✅               |
| **SSO**                   | ❌               | ❌            | ❌                 | ✅               |
| **API Access**            | ❌               | ❌            | ❌                 | ✅               |
| **Custom Onboarding**     | ❌               | ❌            | ❌                 | ✅ (2h)          |

---

## 5. Projections Revenue (100 clients)

### Mix client attendu

- 35 Starter (35%)
- 40 Pro (40%)
- 20 Business (20%)
- 5 Entreprise (5%, estimé à €699/mois moyen)

**Hypothèse billing :** 65% annuel / 35% mensuel (standard B2B SaaS)

### Prix moyen pondéré par plan (65% annuel / 35% mensuel)

| Plan     | Mensuel | Annuel | Prix moyen pondéré |
| -------- | ------- | ------ | ------------------ |
| Starter  | €109    | €89    | **€96**            |
| Pro      | €219    | €179   | **€193**           |
| Business | €349    | €279   | **€304**           |

### Revenu mensuel (abonnements)

| Plan             | Clients | MRR (pondéré) | Coût total | Profit            |
| ---------------- | ------- | ------------- | ---------- | ----------------- |
| Starter          | 35      | €3 360        | €732       | €2 628            |
| Pro              | 40      | €7 720        | €1 626     | €6 094            |
| Business         | 20      | €6 080        | €1 484     | €4 596            |
| Entreprise ~€699 | 5       | €3 495        | €770       | €2 725            |
| **Total**        | **100** | **€20 655**   | **€4 612** | **€16 043 (78%)** |

### Revenu add-ons estimé (mensuel)

- 20% Starter → Pack IA S : 7 × €25 = €175
- 30% Pro → Pack IA M : 12 × €95 = €1 140
- 40% Business → Pack IA M : 8 × €95 = €760
- 15% Pro → Pack Enrich M : 6 × €24 = €144
- 20% Business → Pack Enrich M : 4 × €24 = €96
- **Total add-ons : ~€2 315/mois**

### Revenue total

| Poste             | Mensuel     | Annuel       |
| ----------------- | ----------- | ------------ |
| Abonnements       | €20 655     | €247 860     |
| Add-ons           | €2 315      | €27 780      |
| **TOTAL**         | **€22 970** | **€275 640** |
| **Marge blended** |             | **~77%**     |

---

## 6. Parcours d'Upgrade Naturel

```
STARTER €109/€89 ──(+€110/€90)──→ PRO €219/€179 ──(+€130/€100)──→ BUSINESS €349/€279 ──→ ENTREPRISE
       │                                │                                  │
       │ Besoin coaching                │ Besoin +3 seats                 │ SSO/API/10+ seats
       │ Besoin agenda                  │ Cadences illimitées             │ Volume custom
       │ Besoin follow-up               │ Analytics + Export              │
       │ Besoin 2e seat                 │ Priority support                │
       └────────────────────────────────┴──────────────────────────────────┘
```

**Triggers d'upgrade identifiés :**

- Starter → Pro : "J'ai besoin du coaching pour mes appels" / "On est 2 maintenant"
- Pro → Business : "On est 5 maintenant" / "Je veux des cadences illimitées" / "J'ai besoin des analytics"
- Business → Entreprise : "On dépasse 5 users" / "On a besoin du SSO" / "Volume crédits important"

---

## 7. Actions Techniques Avant Lancement

1. ⚙️ Table `credit_ledger` : workspace_id, type (ai/enrich), amount, action, created_at
2. ⚙️ Table `subscription` : plan_id, period_start/end, ai_credits, enrich_credits
3. ⚙️ Middleware check + debit sur chaque route IA et Lusha
4. ⚙️ UI : 2 barres (IA + Enrich) dans le header + alertes 20%
5. ⚙️ Page Billing : consommation, historique, upgrade, acheter packs
6. ⚙️ Intégration Stripe : subscriptions + one-time payments
7. ⚙️ Stripe webhooks : renewals, échecs paiement, upgrades
8. ⚙️ Cron mensuel : reset crédits + roll-over IA (1 mois max)
9. ⚙️ Feature flags par plan (coaching, agenda, follow-up, analytics, export)
10. ⚙️ Dashboard admin : consommation par workspace, alertes upsell

---

**Fin du rapport pricing final.**
