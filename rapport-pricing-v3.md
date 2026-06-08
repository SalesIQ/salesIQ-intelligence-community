# Rapport Pricing V3 — Sales IQ Intelligence Engine

## Date : 2026-04-06

## Prix relevés + explication économie des crédits

---

## PART 1 — Économie des Crédits : Nous vs Client

### Le principe fondamental

Quand un utilisateur déclenche une action (générer un message, chercher un prospect, enrichir un email), **nous payons un fournisseur** (Anthropic, Lusha) et **le client consomme des crédits** de son bucket.

Il y a donc **deux prix différents** pour chaque crédit :

|                                    | Crédit IA (Anthropic) | Crédit Enrich (Lusha) |
| ---------------------------------- | --------------------- | --------------------- |
| **Ce qu'on paie, nous**            | €0.009                | €0.012                |
| **Ce que le client paie (add-on)** | €0.030 à €0.038       | €0.040 à €0.050       |
| **Notre profit brut par crédit**   | €0.021 à €0.029       | €0.028 à €0.038       |
| **Marge sur add-on**               | 70-76%                | 70-76%                |

### Exemple concret : "Je vends un Pack IA S à €19"

Un client achète le Pack IA Small (500 crédits IA pour €19).

| Poste                                                                | Valeur     |
| -------------------------------------------------------------------- | ---------- |
| Ce que paie le client                                                | €19.00     |
| Ce qu'il consomme (500 crédits × €0.009 en coût réel chez Anthropic) | €4.50      |
| Notre profit brut                                                    | **€14.50** |
| Marge                                                                | **76%**    |

**Donc : chaque pack vendu nous rapporte €14.50 de profit.**

### Comment le client "perçoit" le prix d'un crédit

Le client voit le crédit de 2 manières :

**1. Dans son abonnement** (crédits inclus) — perçu comme "gratuit"
Le client ne voit pas le prix unitaire — il voit "1 200 crédits IA/mois inclus dans mon Pro à €249".

> Perception : "J'ai un budget mensuel pour mes actions IA."

**2. En add-on** (crédits supplémentaires) — prix visible
Quand il achète un pack : €19 pour 500 crédits = €0.038/crédit.

> Perception : "Chaque message coûte €0.04."

C'est normal que le prix unitaire du crédit en add-on soit **moins cher** que le prix unitaire du crédit inclus dans l'abonnement. L'abonnement inclut aussi : infrastructure, seats Unipile, support, features premium. Les add-ons sont de purs crédits.

---

## PART 2 — Coûts Détaillés Pour Nous

### Crédit IA (Anthropic)

Chaque action IA consomme X crédits. Chaque crédit nous coûte €0.009 en moyenne.

| Action                      | Modèle          | Coût réel | Crédits IA |
| --------------------------- | --------------- | --------- | ---------- |
| Call Brief                  | Haiku 4.5       | €0.0012   | 1          |
| Call Summary                | Haiku 4.5       | €0.0025   | 1          |
| ICP Score                   | Haiku 4.5       | €0.0012   | 1          |
| Website Analyzer            | Haiku 4.5       | €0.0032   | 1          |
| Call Opener                 | Sonnet 4.6      | €0.0069   | 1          |
| Message Generation          | Sonnet 4.6      | €0.0060   | 1          |
| Cadence Follow-up           | Sonnet 4.6      | €0.0076   | 1          |
| Cadence Gen (par contact)   | Sonnet          | €0.0171   | 2          |
| Lead Summary + ICP          | Sonnet + web    | €0.0280   | 3          |
| Discovery Search            | Sonnet + 3 web  | €0.0703   | 8          |
| Call Coaching live (15 min) | Haiku streaming | €0.046    | 5          |
| Call Coaching live (30 min) | Haiku streaming | €0.092    | 10         |

**Règle simple :** 1 crédit IA = ~€0.009 de coût réel moyen pour nous.

### Crédit Enrichissement (Lusha)

| Action       | Coût réel Lusha | Crédits Enrich |
| ------------ | --------------- | -------------- |
| Email Lookup | €0.074          | 6              |
| Phone Lookup | €0.368          | 30             |

**Règle simple :** 1 crédit Enrich = ~€0.012 de coût réel moyen pour nous.

---

## PART 3 — Nouvelle Grille Tarifaire (prix relevés)

### Les 3 plans

| Plan           | Prix/mois | User seats | Crédits IA | Crédits Enrich | Marge nette |
| -------------- | --------- | ---------- | ---------- | -------------- | ----------- |
| **Starter**    | **€79**   | 1          | 250        | 40             | ~83%        |
| **Pro**        | **€249**  | 3          | 1 500      | 200            | ~83%        |
| **Entreprise** | **€699**  | 10         | 5 000      | 700            | ~78%        |

---

## PART 4 — Analyse Plan par Plan

### PLAN STARTER — €79/mois

**Cible :** Solo founders, freelances commerciaux, premier SDR.

**Features :**

- ✅ CRM illimité (contacts, entreprises, deals)
- ✅ **LinkedIn + Email cadences** (1 seat Unipile inclus)
- ✅ Discovery Search (8 searches/mois via crédits)
- ✅ Lead summaries + ICP scoring
- ✅ Website analyzer
- ✅ Webhooks temps réel
- ❌ Pas de call coaching live
- ❌ Pas de follow-up engine automatique
- ❌ Pas de multi-seat

**Crédits inclus :**

- 250 crédits IA/mois (roll-over 1 mois)
- 40 crédits Enrich/mois (non roll-over)

**Exemple usage typique :**

- 6 Discovery searches = 48 IA
- 30 Lead summaries = 90 IA
- 80 messages personnalisés = 80 IA
- 20 cadences avec génération = 40 IA
- **Total : 258 IA** (aligné avec les 250 inclus)
- 5 emails enrichis = 30 Enrich
- **Reste 10 Enrich pour téléphones ou emails supplémentaires**

**Analyse financière :**
| Poste | Coût |
|---|---|
| Unipile 1 seat | €5.00 |
| Infrastructure (Supabase + Vercel) | €4.00 |
| 250 crédits IA (€0.009 × 250) | €2.25 |
| 40 crédits Enrich (€0.012 × 40) | €0.48 |
| Support amortized | €2.00 |
| **Coût total pour nous** | **€13.73** |
| **Revenue** | **€79.00** |
| **Profit brut par client** | **€65.27** |
| **Marge nette** | **83%** |

---

### PLAN PRO — €249/mois

**Cible :** SDR actif, équipes 2-3 personnes, consultants sales.

**Features :**

- ✅ **Tout Starter**
- ✅ **Call coaching live** (transcription + IA real-time, 10h/mois inclus)
- ✅ **Follow-up engine** (suggestions IA automatiques)
- ✅ **Decision maker search** automatique
- ✅ **Cadences illimitées**
- ✅ **3 user seats inclus** (Unipile)
- ✅ Priority in-app support

**Crédits inclus :**

- 1 500 crédits IA/mois
- 200 crédits Enrich/mois

**Exemple usage typique :**

- 50 Discovery searches = 400 IA
- 100 Lead summaries = 300 IA
- 150 messages = 150 IA
- 80 cadences (5 contacts) = 800 IA
- 3 heures coaching bonus (au-delà des 10h incluses) = 60 IA
- **Total : ~1 710 IA** (léger dépassement → upsell pack add-on)
- 25 emails enrichis = 150 Enrich
- 1 phone enrichi = 30 Enrich
- **Total : 180 Enrich** (dans le bucket)

**Analyse financière :**
| Poste | Coût |
|---|---|
| Unipile 3 seats (3 × €5) | €15.00 |
| Infrastructure | €5.00 |
| Call coaching 10h (AssemblyAI + Haiku) | €4.50 |
| 1 500 crédits IA | €13.50 |
| 200 crédits Enrich | €2.40 |
| Support amortized | €3.00 |
| **Coût total pour nous** | **€43.40** |
| **Revenue** | **€249.00** |
| **Profit brut par client** | **€205.60** |
| **Marge nette** | **83%** |

---

### PLAN ENTREPRISE — €699/mois

**Cible :** Équipes scale (5-10 commerciaux), startups Series A/B, agences sales.

**Features :**

- ✅ **Tout Pro**
- ✅ **10 user seats inclus**
- ✅ **Call coaching ILLIMITÉ**
- ✅ **SSO**
- ✅ **Priority support** (Slack channel dédié)
- ✅ **Custom onboarding** (2h)
- ✅ **Dashboard analytics avancé**
- ✅ **Export CSV + API access**
- ✅ **Custom ICP scoring** par workspace

**Crédits inclus :**

- 5 000 crédits IA/mois
- 700 crédits Enrich/mois

**Analyse financière :**
| Poste | Coût |
|---|---|
| Unipile 10 seats (10 × €5) | €50.00 |
| Infrastructure | €8.00 |
| Call coaching illimité (~40h) | €18.00 |
| 5 000 crédits IA | €45.00 |
| 700 crédits Enrich | €8.40 |
| Support + onboarding amortized | €25.00 |
| **Coût total pour nous** | **€154.40** |
| **Revenue** | **€699.00** |
| **Profit brut par client** | **€544.60** |
| **Marge nette** | **78%** |

---

## PART 5 — Add-ons Crédits (marge 70-76%)

### Packs Crédits IA

| Pack       | Crédits | Prix     | Prix/crédit | Coût pour nous | Notre profit | Marge   |
| ---------- | ------- | -------- | ----------- | -------------- | ------------ | ------- |
| Pack IA S  | 500     | **€19**  | €0.038      | €4.50          | **€14.50**   | **76%** |
| Pack IA M  | 2 000   | **€69**  | €0.035      | €18.00         | **€51.00**   | **74%** |
| Pack IA L  | 5 000   | **€159** | €0.032      | €45.00         | **€114.00**  | **72%** |
| Pack IA XL | 15 000  | **€449** | €0.030      | €135.00        | **€314.00**  | **70%** |

### Packs Crédits Enrichissement

| Pack           | Crédits | Prix     | Prix/crédit | Coût pour nous | Notre profit | Marge   |
| -------------- | ------- | -------- | ----------- | -------------- | ------------ | ------- |
| Pack Enrich S  | 100     | **€5**   | €0.050      | €1.20          | **€3.80**    | **76%** |
| Pack Enrich M  | 500     | **€22**  | €0.044      | €6.00          | **€16.00**   | **73%** |
| Pack Enrich L  | 1 500   | **€65**  | €0.043      | €18.00         | **€47.00**   | **72%** |
| Pack Enrich XL | 5 000   | **€209** | €0.042      | €60.00         | **€149.00**  | **71%** |

---

## PART 6 — Tableau Récapitulatif (ce que voit le client)

| Action                                 | Crédits consommés | Prix effectif (en add-on) |
| -------------------------------------- | ----------------- | ------------------------- |
| Générer un message IA                  | 1 crédit IA       | €0.038                    |
| Résumé entreprise + ICP                | 3 crédits IA      | €0.11                     |
| Discovery Search (recherche prospects) | 8 crédits IA      | €0.30                     |
| Cadence générée (par contact)          | 2 crédits IA      | €0.076                    |
| Call coaching 15 min                   | 5 crédits IA      | €0.19                     |
| Call coaching 30 min                   | 10 crédits IA     | €0.38                     |
| Email prospect enrichi (Lusha)         | 6 crédits Enrich  | €0.30                     |
| Téléphone prospect enrichi (Lusha)     | 30 crédits Enrich | €1.50                     |

---

## PART 7 — Seats Additionnels

| Plan       | Seats inclus | Coût/seat addition |
| ---------- | ------------ | ------------------ |
| Starter    | 1            | €49/mois           |
| Pro        | 3            | €59/mois           |
| Entreprise | 10           | €49/mois           |

**Notre coût par seat ajouté :** ~€10 (€5 Unipile + €4 infra + €1 support)
**Marge par seat :** ~80%

---

## PART 8 — Comparatif des 3 plans

| Feature                   | Starter €79 | Pro €249   | Entreprise €699 |
| ------------------------- | ----------- | ---------- | --------------- |
| User seats                | 1           | 3          | 10              |
| Crédits IA/mois           | 250         | 1 500      | 5 000           |
| Crédits Enrich/mois       | 40          | 200        | 700             |
| LinkedIn + Email cadences | ✅          | ✅         | ✅              |
| Discovery Search          | ✅ (8/mo)   | ✅ (50/mo) | ✅ (200+/mo)    |
| Lead Summaries + ICP      | ✅          | ✅         | ✅              |
| Call Coaching Live        | ❌          | ✅ (10h)   | ✅ illimité     |
| Follow-up Engine IA       | ❌          | ✅         | ✅              |
| Cadences illimitées       | ❌          | ✅         | ✅              |
| Decision maker auto       | ❌          | ✅         | ✅              |
| Webhooks temps réel       | ✅          | ✅         | ✅              |
| Priority Support          | ❌          | ❌         | ✅              |
| SSO                       | ❌          | ❌         | ✅              |
| API Access                | ❌          | ❌         | ✅              |
| Custom Onboarding         | ❌          | ❌         | ✅ (2h)         |
| **Marge nette**           | 83%         | 83%        | 78%             |

---

## PART 9 — Projections Revenue (100 clients)

### Mix client hypothèse

- 40 Starter (40%)
- 50 Pro (50%)
- 10 Entreprise (10%)

### Revenu mensuel base

| Plan           | Clients | Revenue     | Coût total | Profit            |
| -------------- | ------- | ----------- | ---------- | ----------------- |
| Starter        | 40      | €3 160      | €549       | €2 611            |
| Pro            | 50      | €12 450     | €2 170     | €10 280           |
| Entreprise     | 10      | €6 990      | €1 544     | €5 446            |
| **Total base** | **100** | **€22 600** | **€4 263** | **€18 337 (81%)** |

### Revenu add-ons estimé (20% des clients achètent mensuellement)

- 8 Starter → Pack IA S : 8 × €19 = €152
- 15 Pro → Pack IA M : 15 × €69 = €1 035
- 5 Entreprise → Pack IA L : 5 × €159 = €795
- 5 Pro → Pack Enrich M : 5 × €22 = €110
- 3 Entreprise → Pack Enrich L : 3 × €65 = €195
- **Total add-ons : ~€2 287/mois** (marge blended ~73%)

### Revenue total

- Abonnements : **€22 600/mois**
- Add-ons : **€2 287/mois**
- **TOTAL : €24 887/mois**
- **ARR projeté : €298 644**
- **Marge blended : ~80%**

---

## PART 10 — Explication Simple pour Sales Calls

Quand tu présentes le pricing à un prospect :

### "Combien ça coûte par action ?"

> "On raisonne en crédits. Chaque action IA coûte entre 1 et 8 crédits selon sa complexité. Un message généré = 1 crédit. Une recherche de prospects avec scoring IA complet = 8 crédits. C'est transparent dans l'app."

### "Je paie chaque fois que j'utilise la plateforme ?"

> "Non. Ton abonnement inclut un bucket mensuel de crédits — largement de quoi couvrir ton activité normale. Si tu dépasses, tu peux acheter un pack de crédits supplémentaires sans changer de plan."

### "Quel plan choisir ?"

> "Si tu prospectes seul(e) : Starter. Si tu as une petite équipe SDR : Pro, c'est le plan principal. Si tu scales avec 5+ commerciaux : Entreprise. On fait un essai gratuit 14 jours pour que tu voies ta consommation réelle avant de choisir."

---

## PART 11 — Points de Validation Avant Lancement

1. ✅ Valider les 3 tarifs (€79 / €249 / €699)
2. ✅ Valider les 2 pools de crédits séparés
3. ✅ Valider les règles de mapping crédits par action
4. 🔧 Implémenter la table `credit_ledger`
5. 🔧 Implémenter le middleware de debit avant chaque appel IA/Lusha
6. 🔧 UI : 2 barres de progression dans le header + alertes à 20%
7. 🔧 Page Billing : consommation, historique, upgrade, packs add-on
8. 🔧 Intégration Stripe (subscriptions + one-time payments)
9. 🔧 Cron mensuel de reset des crédits
10. 🔧 Dashboard admin (consommation par workspace, alertes upsell)

---

**Fin du rapport pricing V3.**
