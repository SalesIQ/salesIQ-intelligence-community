# Rapport Pricing V2 — Sales IQ Intelligence Engine

## Date : 2026-04-06

## Ajustements : Unipile €5/seat + LinkedIn dans Starter + 2 pools de crédits

---

## Résumé Exécutif

**Changements clés V2 :**

1. **Unipile à €5/seat** (volume >10 users) → LinkedIn devient accessible à tous les plans
2. **Starter inclut LinkedIn** comme différenciateur
3. **2 pools de crédits séparés :**
   - **Crédits IA** (Anthropic) — pour génération de messages, analyses, discovery
   - **Crédits Enrichissement** (Lusha) — pour emails + téléphones prospects

**Modèle recommandé :**

| Plan           | Prix/mois | Crédits IA | Crédits Enrich | Marge |
| -------------- | --------- | ---------- | -------------- | ----- |
| **Starter**    | **€49**   | 200        | 30             | ~78%  |
| **Pro**        | **€149**  | 1 200      | 150            | ~76%  |
| **Entreprise** | **€449**  | 4 000      | 500            | ~71%  |

---

## 1. Valorisation des Crédits

### Crédit IA (Anthropic)

- **Coût réel pour nous :** $0.010 / crédit (~€0.009)
- **Prix de vente add-on :** €0.032 à €0.038 / crédit selon volume
- **Marge add-on :** 72% à 76%

### Crédit Enrichissement (Lusha)

- **Coût réel pour nous :** $0.013 / crédit (~€0.012)
  - Basé sur coût Lusha moyen : email $0.08, phone $0.40
- **Prix de vente add-on :** €0.040 à €0.050 / crédit selon volume
- **Marge add-on :** 70% à 76%

---

## 2. Mapping des Actions → Crédits

### Crédits IA (Anthropic)

| Action                      | Modèle         | Coût réel | Crédits IA |
| --------------------------- | -------------- | --------- | ---------- |
| Input Correction (typo)     | Haiku 4.5      | $0.0004   | Gratuit    |
| Call Brief Coaching         | Haiku 4.5      | $0.00126  | 1          |
| Call Summarization          | Haiku 4.5      | $0.0027   | 1          |
| ICP Score Quick             | Haiku 4.5      | $0.0013   | 1          |
| Decision Maker Search       | Haiku + web    | $0.0026   | 1          |
| Website Analyzer            | Haiku 4.5      | $0.0035   | 1          |
| Call Opener (3 parts)       | Sonnet 4.6     | $0.0075   | 1          |
| Lead Contact Suggestion     | Sonnet 4.6     | $0.0065   | 1          |
| Message Generation          | Sonnet 4.6     | $0.0065   | 1          |
| Cadence Follow-up           | Sonnet 4.6     | $0.0083   | 1          |
| Follow-up Suggestion        | Sonnet 4.6     | $0.0084   | 1          |
| Cadence Gen (par contact)   | Sonnet         | $0.0186   | 2          |
| Lead Summary + ICP (web)    | Sonnet + web   | $0.0304   | 3          |
| Discovery Search (3 web)    | Sonnet + 3 web | $0.0765   | 8          |
| Call Coaching live (15 min) | Haiku stream   | ~$0.05    | 5          |
| Call Coaching live (30 min) | Haiku stream   | ~$0.10    | 10         |

### Crédits Enrichissement (Lusha)

| Action       | Coût réel | Crédits Enrich |
| ------------ | --------- | -------------- |
| Email Lookup | ~$0.08    | 6              |
| Phone Lookup | ~$0.40    | 30             |

> Phone coûte 5× plus cher qu'email chez Lusha → reflété dans le ratio 6 vs 30.

---

## 3. Coûts Fixes Mensuels (par workspace)

| Poste                    | Coût                           |
| ------------------------ | ------------------------------ |
| Unipile seat             | **€5/seat** (volume >10 users) |
| Supabase Pro (amortized) | €2                             |
| Vercel Pro (amortized)   | €2                             |
| Support amortized        | €2-20 selon plan               |

---

## 4. Plan STARTER — €49/mois

### Cible

Solo founders, freelances commerciaux, petites équipes en test. Besoin de LinkedIn + Email mais usage modéré.

### Features incluses

- ✅ CRM illimité (contacts, entreprises, deals)
- ✅ **LinkedIn + Email cadences** (Unipile seat inclus)
- ✅ Discovery Search (limité à 8 searches/mois via crédits IA)
- ✅ Lead summaries + ICP scoring
- ✅ Website analyzer
- ✅ Webhooks temps réel (replies LinkedIn + Email)
- ✅ 1 user seat
- ❌ **Pas de call coaching live** (différenciateur Pro)
- ❌ Pas de follow-up engine automatique
- ❌ Pas d'enrichissement Lusha automatique sur cadences

### Crédits inclus

- **200 crédits IA/mois** (roll-over 1 mois)
- **30 crédits Enrichissement/mois**

### Exemple d'usage (200 IA + 30 Enrich)

- 5 Discovery searches → 40 IA
- 20 Lead summaries → 60 IA
- 20 cadences personnalisées (5 contacts chacune) → 200 IA ... **overrun !**

> Starter est calibré pour **~50-80 prospects/mois** en activité modérée.
> Au-delà, besoin d'acheter un pack de crédits ou upgrade vers Pro.

### Analyse financière

| Poste                                | Valeur     |
| ------------------------------------ | ---------- |
| Revenue                              | €49.00     |
| Unipile 1 seat                       | €5.00      |
| Infra (Supabase + Vercel)            | €4.00      |
| Coût 200 crédits IA (€0.009 × 200)   | €1.80      |
| Coût 30 crédits Enrich (€0.012 × 30) | €0.35      |
| Support amortized                    | €2.00      |
| **Coût total**                       | **€13.15** |
| **Marge nette**                      | **73%**    |

---

## 5. Plan PRO — €149/mois

### Cible

SDRs actifs, équipes commerciales 2-3 personnes, consultants sales qui font du prospecting quotidien.

### Features incluses

- ✅ **Tout Starter**
- ✅ **Call coaching live** (transcription + suggestions real-time, 10h/mois inclus)
- ✅ **Follow-up engine** (suggestions IA automatiques)
- ✅ **Decision maker search** automatique
- ✅ **Cadences illimitées**
- ✅ Lusha enrichissement intégré dans cadences
- ✅ **3 user seats inclus** (seats additionnels : €15/mois)
- ✅ Priority in-app support

### Crédits inclus

- **1 200 crédits IA/mois**
- **150 crédits Enrichissement/mois**

### Exemple d'usage (1 200 IA + 150 Enrich)

- 40 Discovery searches → 320 IA
- 100 Lead summaries → 300 IA
- 100 messages personnalisés → 100 IA
- 50 cadences personnalisées (5 contacts chacune) → 500 IA
- **Total : ~1 220 IA crédits** (aligné avec inclus)

- 20 Lusha emails → 120 Enrich
- 1 Lusha phone → 30 Enrich
- **Total : 150 Enrich** (aligné)

> Pro est calibré pour **~200-300 prospects/mois** en activité soutenue.

### Analyse financière

| Poste                                  | Valeur     |
| -------------------------------------- | ---------- |
| Revenue                                | €149.00    |
| Unipile 3 seats (3 × €5)               | €15.00     |
| Infra                                  | €5.00      |
| Call coaching 10h (AssemblyAI + Haiku) | €4.50      |
| Coût 1 200 crédits IA                  | €10.80     |
| Coût 150 crédits Enrich                | €1.80      |
| Support amortized                      | €3.00      |
| **Coût total**                         | **€40.10** |
| **Marge nette**                        | **73%**    |

---

## 6. Plan ENTREPRISE — €449/mois

### Cible

Équipes scale (5-10 commerciaux), startups Series A/B, agences sales.

### Features incluses

- ✅ **Tout Pro**
- ✅ **10 user seats inclus**
- ✅ **Call coaching illimité**
- ✅ **SSO** (à implémenter)
- ✅ **Priority support** (Slack channel dédié)
- ✅ **Custom onboarding** (2h)
- ✅ **Dashboard analytics avancé**
- ✅ **Export CSV + API access**
- ✅ **Custom ICP scoring** par workspace

### Crédits inclus

- **4 000 crédits IA/mois**
- **500 crédits Enrichissement/mois**

### Exemple d'usage

- 150 Discovery searches → 1 200 IA
- 400 Lead summaries → 1 200 IA
- 400 messages/follow-ups → 400 IA
- 500 cadences personnalisées → 1 000 IA
- 60 Lusha emails → 360 Enrich
- 5 Lusha phones → 150 Enrich

### Analyse financière

| Poste                          | Valeur      |
| ------------------------------ | ----------- |
| Revenue                        | €449.00     |
| Unipile 10 seats (10 × €5)     | €50.00      |
| Infra                          | €8.00       |
| Call coaching illimité (~40h)  | €18.00      |
| Coût 4 000 crédits IA          | €36.00      |
| Coût 500 crédits Enrich        | €6.00       |
| Support + onboarding amortized | €20.00      |
| **Coût total**                 | **€138.00** |
| **Marge nette**                | **69%**     |

> Marge légèrement sous 70% compensée par le positionnement premium et la longue durée de vie client attendue.

---

## 7. Add-ons : Packs de Crédits

**Objectif marge add-on : 70-80%**

### Packs Crédits IA (Anthropic)

| Pack                            | Prix | Prix/crédit | Coût pour nous | Marge   |
| ------------------------------- | ---- | ----------- | -------------- | ------- |
| **Pack IA S — 500 crédits**     | €19  | €0.038      | €4.50          | **76%** |
| **Pack IA M — 2 000 crédits**   | €69  | €0.035      | €18.00         | **74%** |
| **Pack IA L — 5 000 crédits**   | €159 | €0.032      | €45.00         | **72%** |
| **Pack IA XL — 15 000 crédits** | €449 | €0.030      | €135.00        | **70%** |

### Packs Crédits Enrichissement (Lusha)

| Pack                               | Prix | Prix/crédit | Coût pour nous | Marge   |
| ---------------------------------- | ---- | ----------- | -------------- | ------- |
| **Pack Enrich S — 100 crédits**    | €5   | €0.050      | €1.20          | **76%** |
| **Pack Enrich M — 500 crédits**    | €22  | €0.044      | €6.00          | **73%** |
| **Pack Enrich L — 1 500 crédits**  | €65  | €0.043      | €18.00         | **72%** |
| **Pack Enrich XL — 5 000 crédits** | €209 | €0.042      | €60.00         | **71%** |

**Logique :** plus de volume = meilleur prix unitaire, marge toujours >70%.

---

## 8. Grille Comparative des 3 Plans

| Feature                  | Starter                   | Pro        | Entreprise  |
| ------------------------ | ------------------------- | ---------- | ----------- |
| **Prix/mois**            | €49                       | €149       | €449        |
| **User seats**           | 1                         | 3          | 10          |
| **Crédits IA/mois**      | 200                       | 1 200      | 4 000       |
| **Crédits Enrich/mois**  | 30                        | 150        | 500         |
| **LinkedIn Automation**  | ✅                        | ✅         | ✅          |
| **Email Automation**     | ✅                        | ✅         | ✅          |
| **Discovery Search**     | ✅ (8/mo)                 | ✅ (40/mo) | ✅ (150/mo) |
| **Lead Summaries IA**    | ✅                        | ✅         | ✅          |
| **Cadences illimitées**  | ❌ (limitées via crédits) | ✅         | ✅          |
| **Call Coaching Live**   | ❌                        | ✅ (10h)   | ✅ illimité |
| **Follow-up Engine IA**  | ❌                        | ✅         | ✅          |
| **Enrichissement Lusha** | ✅ (via crédits)          | ✅ (auto)  | ✅ (auto)   |
| **Webhooks temps réel**  | ✅                        | ✅         | ✅          |
| **Priority Support**     | ❌                        | ❌         | ✅          |
| **SSO**                  | ❌                        | ❌         | ✅          |
| **API Access**           | ❌                        | ❌         | ✅          |
| **Custom Onboarding**    | ❌                        | ❌         | ✅ (2h)     |
| **Marge nette**          | 73%                       | 73%        | 69%         |

---

## 9. Projections Revenue & Marge

### Hypothèses mix clients (sur 100 clients payants)

- 50 Starter (50%)
- 40 Pro (40%)
- 10 Entreprise (10%)

### Revenu mensuel base

| Plan           | Clients | Revenue     | Coût total | Marge            |
| -------------- | ------- | ----------- | ---------- | ---------------- |
| Starter        | 50      | €2 450      | €658       | €1 792           |
| Pro            | 40      | €5 960      | €1 604     | €4 356           |
| Entreprise     | 10      | €4 490      | €1 380     | €3 110           |
| **Total base** | **100** | **€12 900** | **€3 642** | **€9 258 (72%)** |

### Revenu add-ons estimé

- 20% des Starter achètent Pack IA S (€19) : 10 × €19 = €190
- 15% des Starter achètent Pack Enrich S (€5) : 7 × €5 = €35
- 25% des Pro achètent Pack IA M (€69) : 10 × €69 = €690
- 15% des Pro achètent Pack Enrich M (€22) : 6 × €22 = €132
- 40% des Entreprise achètent Pack IA L (€159) : 4 × €159 = €636
- 30% des Entreprise achètent Pack Enrich L (€65) : 3 × €65 = €195

**Total add-ons/mois : ~€1 878** (marge ~72%)

### Revenue total mensuel

- Abonnements : **€12 900**
- Add-ons : **€1 878**
- **Total : €14 778/mois**

**ARR projeté : €177 336**

**Marge nette blended : ~72%**

---

## 10. Pricing seats additionnels

Pour les clients qui veulent ajouter des users sans upgrader :

| Plan       | Seats inclus | Coût/seat additionnel                       |
| ---------- | ------------ | ------------------------------------------- |
| Starter    | 1            | €29/mois (couvre Unipile + petit crédit IA) |
| Pro        | 3            | €39/mois                                    |
| Entreprise | 10           | €29/mois                                    |

> Coût réel par seat additionnel : ~€10 (Unipile + amortized infra + mini-bucket crédits) → marge ~70%

---

## 11. Stratégie de Pricing & Rationale

### Pourquoi €49/€149/€449

- **€49 Starter** : prix psychologique pour solo, inclut LinkedIn = différenciateur fort
- **€149 Pro** : ratio 3× vers Starter, justifié par coaching + follow-up engine + 6× les crédits
- **€449 Entreprise** : ratio 3× vers Pro, justifié par multi-seat + SSO + support

### Pourquoi 2 pools de crédits séparés

- **Transparence :** l'utilisateur voit clairement ce qu'il consomme IA vs Lusha
- **Monétisation différenciée :** marge différente sur chaque pool
- **UX :** barre de progression par pool avec alertes indépendantes
- **Évite les surprises :** un user qui abuse de Discovery n'épuise pas ses crédits Lusha

### Levers d'optimisation marge (roadmap)

1. **Batch cadence generation** : un seul appel Claude multi-contact → -60% coût cadence → +4pts marge Pro
2. **Cache Discovery 24h** : -30% coût discovery → +2pts marge globale
3. **Migrer Lead Summary vers Haiku** : -60% coût (A/B qualité)
4. **Négocier Lusha volume** (>500 lookups/mois) : -20% coût enrich
5. **Négocier Unipile volume** (>50 seats) : passer sous €5/seat

---

## 12. Actions Recommandées Avant Lancement

### Infrastructure Pricing (CODE à faire)

1. ⚙️ Table `credit_ledger` avec colonnes : workspace_id, type (ai/enrich), amount, action, created_at
2. ⚙️ Table `subscription` : plan_id, period_start/end, ai_credits_allowance, enrich_credits_allowance
3. ⚙️ Middleware sur chaque route IA : check balance + debit avant appel, block si insufficient
4. ⚙️ Middleware sur Lusha : same pattern
5. ⚙️ UI : header avec 2 barres de progression (IA + Enrich) + alerte à 20%
6. ⚙️ Page Billing : voir consommation mois en cours, historique, upgrade, acheter packs
7. ⚙️ Intégration Stripe : subscriptions (recurring) + one-time payments (packs)
8. ⚙️ Stripe webhooks : gérer renewals, échecs de paiement, upgrades
9. ⚙️ Cron mensuel : reset crédits au début de chaque période + roll-over logic

### Dashboard Admin

1. ⚙️ Vue consommation par workspace (crédits IA + Enrich + coaching minutes)
2. ⚙️ Alertes : workspace >80% consommation → push upsell email
3. ⚙️ Reporting marge réelle vs projetée par plan

---

**Fin du rapport pricing V2.**

Prochaine étape suggérée : valider les 3 plans (tarifs + features + crédits), puis commencer l'implémentation Stripe + credit ledger.
