# Sales IQ — Pricing Context Document (FINAL)

**Ce document est la source de vérité sur le pricing de Sales IQ. Il est destiné à être fourni à un assistant IA (Claude ou autre) pour qu'il puisse répondre précisément à toutes les questions pricing, commerciales, et techniques.**

**Version :** V6 finale — 2026-04-06 (avec pricing mensuel/annuel)

---

## 1. Qu'est-ce que Sales IQ

Sales IQ est une plateforme B2B de Sales Intelligence et d'automatisation commerciale. Elle combine :

- CRM natif (contacts, entreprises, deals)
- Discovery & Lead Intelligence par IA (recherche de prospects avec scoring ICP automatique)
- Cadences multi-canal (LinkedIn + Email via Outlook/Gmail)
- Enrichissement de contacts (emails + téléphones via Lusha)
- Call Coaching live (transcription real-time + suggestions IA pendant les appels)
- Génération de messages IA personnalisés (Claude Anthropic)

**Cible :** équipes commerciales B2B (SDR, Account Executive), consultants sales, founders qui font leur propre prospecting.

**Positionnement :** alternative premium intégrée aux stacks fragmentés (Apollo + Lemlist + Gong + Salesforce).

---

## 2. Philosophie du Pricing

### Mécanisme 1 : Abonnement mensuel récurrent

L'utilisateur paie un forfait qui inclut :

- Accès à la plateforme et aux features correspondant au plan
- Des "seats" utilisateurs (avec connexion LinkedIn via Unipile)
- Un bucket mensuel de **crédits IA** (Anthropic)
- Un bucket mensuel de **crédits Enrichissement** (Lusha)

### Mécanisme 2 : Crédits add-on (one-time purchase)

Si l'utilisateur épuise son bucket mensuel, il peut acheter des packs de crédits supplémentaires sans changer de plan.

---

## 3. Les Deux Types de Crédits

### Crédits IA (Anthropic)

Consommés à chaque action IA (génération de messages, analyses, discovery, coaching).

- **Coût réel pour Sales IQ :** €0.009 par crédit
- **Marge add-on :** 80%

### Crédits Enrichissement (Lusha)

Consommés à chaque enrichissement de contact (email ou téléphone).

- **1 crédit Enrich Sales IQ = 1 crédit Lusha** (mapping 1:1)
- **Coût réel pour Sales IQ :** €0.081 par crédit ($370/an pour 4 200 crédits)
- **Marge add-on :** 33% (facteur x1.5 sur le coût, l'enrichissement est un loss leader qui tire la consommation IA)
- Email = 2 crédits Enrich (1 appel API + 1 email)
- Phone = 6 crédits Enrich (1 appel API + 5 phone)

**Pourquoi 2 pools distincts ?** Transparence pour l'utilisateur, marge différenciée par source, évite qu'un gros usage IA épuise le budget enrichissement (ou l'inverse).

---

## 4. Les 4 Plans

### Plan STARTER — €109/mois (ou €89/mois en annuel)

**Cible :** Solo founders, freelances commerciaux, premier SDR.

**Tarification :**

- Mensuel : €109/mois
- Annuel : €89/mois (facturé €1 068/an) — économie 18%

**Features incluses :**

- ✅ CRM illimité (contacts, entreprises, deals)
- ✅ LinkedIn + Email cadences (5 cadences actives max)
- ✅ Discovery Search
- ✅ Lead summaries + ICP scoring automatique
- ✅ Website analyzer
- ✅ Webhooks temps réel (replies LinkedIn + Email)
- ✅ Génération de messages IA
- ❌ Call coaching live
- ❌ Connexion agenda/calendrier
- ❌ Follow-up engine IA
- ❌ Decision maker search automatique

**Crédits inclus :** 200 IA + 100 Enrich (= 50 emails OU 16 phones)
**Seats :** 1

**Structure financière :**

- Unipile 1 seat : €5 | Infra : €4 | 200 IA : €1.80 | 100 Enrich : €8.10 | Support : €2
- **Coût total : €20.90 | Marge mensuel : 81% | Marge annuel : 77%**

---

### Plan PRO — €219/mois (ou €179/mois en annuel)

**Cible :** SDR actif, petite équipe 2 personnes, usage quotidien.

**Tarification :**

- Mensuel : €219/mois
- Annuel : €179/mois (facturé €2 148/an) — économie 18%

**Features incluses :**

- ✅ Tout Starter
- ✅ **Call coaching live** (5h/mois incluses)
- ✅ **Connexion agenda/calendrier**
- ✅ **Follow-up engine IA** (suggestions automatiques de relances)
- ✅ **Decision maker search automatique**
- ✅ Cadences : jusqu'à 15 actives

**Crédits inclus :** 1 000 IA + 150 Enrich (= 75 emails OU 25 phones)
**Seats :** 2

**Structure financière :**

- Unipile 2 seats : €10 | Infra : €4 | Coaching 5h : €2.50 | 1 000 IA : €9 | 150 Enrich : €12.15 | Support : €3
- **Coût total : €40.65 | Marge mensuel : 81% | Marge annuel : 77%**

---

### Plan BUSINESS — €349/mois (ou €279/mois en annuel)

**Cible :** Équipe commerciale en croissance, 3-5 personnes.

**Tarification :**

- Mensuel : €349/mois
- Annuel : €279/mois (facturé €3 348/an) — économie 20%

**Features incluses :**

- ✅ Tout Pro
- ✅ **Call coaching** (15h/mois incluses)
- ✅ **Cadences illimitées**
- ✅ **Priority support**
- ✅ **Dashboard analytics avancé**
- ✅ **Export CSV**
- ✅ 5 user seats

**Crédits inclus :** 2 000 IA + 200 Enrich (= 100 emails OU 33 phones)
**Seats :** 5

**Structure financière :**

- Unipile 5 seats : €25 | Infra : €5 | Coaching 15h : €5 | 2 000 IA : €18 | 200 Enrich : €16.20 | Support : €5
- **Coût total : €74.20 | Marge mensuel : 79% | Marge annuel : 73%**

---

### Plan ENTREPRISE — Contact Sales

**Cible :** Équipes scale (10+ commerciaux), startups Series A/B, agences.

**Pas de prix public affiché.** Point d'entrée typique : ~€699/mois.

**Features incluses :**

- ✅ Tout Business
- ✅ 10+ user seats
- ✅ Call coaching illimité
- ✅ SSO (Single Sign-On)
- ✅ Priority support (Slack dédié + SLA)
- ✅ Custom onboarding (2h)
- ✅ API access
- ✅ Custom ICP scoring
- ✅ Crédits IA et Enrichissement sur devis

---

## 5. Mapping des Actions → Crédits

### Actions IA (consomment des crédits IA)

| Action utilisateur                                     | Crédits IA  |
| ------------------------------------------------------ | ----------- |
| Input correction / typo fix                            | 0 (gratuit) |
| Test de connexion API                                  | 0           |
| Générer un brief de coaching d'appel                   | 1           |
| Résumé d'appel après enregistrement                    | 1           |
| Calcul rapide de score ICP                             | 1           |
| Recherche de décideur (noms)                           | 1           |
| Analyser un site web                                   | 1           |
| Générer un cold call opener (3 parties)                | 1           |
| Générer un message personnalisé                        | 1           |
| Génération de suggestion de follow-up                  | 1           |
| Génération d'une cadence (par contact)                 | 2           |
| Résumé entreprise complet + ICP + signaux (web search) | 3           |
| Call coaching live — 15 minutes                        | 5           |
| Discovery Search (3 web searches)                      | 8           |
| Call coaching live — 30 minutes                        | 10          |

### Actions Enrichissement (consomment des crédits Enrich)

| Action utilisateur                            | Crédits Enrich |
| --------------------------------------------- | -------------- |
| Rechercher l'email professionnel d'un contact | 2              |
| Rechercher le téléphone mobile d'un contact   | 6              |

---

## 6. Add-on Packs

### Packs Crédits IA (marge 80%)

| Pack           | Crédits | Prix | Prix/crédit |
| -------------- | ------- | ---- | ----------- |
| Pack IA Small  | 500     | €25  | €0.050      |
| Pack IA Medium | 2 000   | €95  | €0.048      |
| Pack IA Large  | 5 000   | €229 | €0.046      |
| Pack IA XL     | 15 000  | €675 | €0.045      |

### Packs Crédits Enrichissement (marge 33%, facteur x1.5)

| Pack               | Crédits | Usage client            | Prix | Prix/crédit |
| ------------------ | ------- | ----------------------- | ---- | ----------- |
| Pack Enrich Small  | 50      | 25 emails / 8 phones    | €6   | €0.12       |
| Pack Enrich Medium | 200     | 100 emails / 33 phones  | €24  | €0.12       |
| Pack Enrich Large  | 500     | 250 emails / 83 phones  | €61  | €0.12       |
| Pack Enrich XL     | 1 500   | 750 emails / 250 phones | €182 | €0.12       |

---

## 7. Comparatif Rapide

| Feature                   | Starter €109/€89 | Pro €219/€179   | Business €349/€279 | Entreprise       |
| ------------------------- | ---------------- | --------------- | ------------------ | ---------------- |
| Seats                     | 1                | 2               | 5                  | 10+              |
| Crédits IA/mois           | 200              | 1 000           | 2 000              | Sur devis        |
| Crédits Enrich/mois       | 100              | 150             | 200                | Sur devis        |
| LinkedIn + Email cadences | ✅ (5 actives)   | ✅ (15 actives) | ✅ illimitées      | ✅ illimitées    |
| Discovery Search          | ✅               | ✅              | ✅                 | ✅               |
| Lead Summaries + ICP      | ✅               | ✅              | ✅                 | ✅               |
| Messages IA               | ✅               | ✅              | ✅                 | ✅               |
| Webhooks temps réel       | ✅               | ✅              | ✅                 | ✅               |
| Call Coaching Live        | ❌               | ✅ (5h)         | ✅ (15h)           | ✅ illimité      |
| Connexion Agenda          | ❌               | ✅              | ✅                 | ✅               |
| Follow-up Engine IA       | ❌               | ✅              | ✅                 | ✅               |
| Decision Maker auto       | ❌               | ✅              | ✅                 | ✅               |
| Priority Support          | ❌               | ❌              | ✅                 | ✅ (Slack + SLA) |
| Dashboard Analytics       | ❌               | ❌              | ✅                 | ✅               |
| Export CSV                | ❌               | ❌              | ✅                 | ✅               |
| SSO                       | ❌               | ❌              | ❌                 | ✅               |
| API Access                | ❌               | ❌              | ❌                 | ✅               |
| Custom Onboarding         | ❌               | ❌              | ❌                 | ✅ (2h)          |

---

## 8. Seats Additionnels

| Plan       | Seats inclus | Prix/seat additionnel |
| ---------- | ------------ | --------------------- |
| Starter    | 1            | €49/mois              |
| Pro        | 2            | €49/mois              |
| Business   | 5            | €49/mois              |
| Entreprise | 10+          | Sur devis             |

Coût réel par seat additionnel : ~€10 (€5 Unipile + €4 infra + €1 support). Marge ~80%.

---

## 9. Règles de Consommation

1. Chaque action IA/Enrich débite automatiquement le bucket correspondant avant l'appel API.
2. Si le bucket est épuisé → action bloquée avec CTA "Acheter un pack" ou "Upgrader".
3. Alerte à 20% restants (toast in-app + email).
4. Crédits réinitialisés le 1er du mois à 00h UTC.
5. Roll-over crédits IA : 1 mois max. Crédits Enrich : pas de roll-over.

---

## 10. Coûts Détaillés (interne)

### Coûts fixes par workspace

| Poste                    | Coût    |
| ------------------------ | ------- |
| Unipile seat             | €5/seat |
| Supabase Pro (amortized) | ~€2     |
| Vercel Pro (amortized)   | ~€2     |

### Coûts variables

| Poste                                   | Coût          |
| --------------------------------------- | ------------- |
| 1 crédit IA (Claude Anthropic, moyenne) | €0.009        |
| 1 crédit Enrich (Lusha, vérifié)        | €0.081        |
| AssemblyAI transcription                | ~€0.135/heure |

### Modèles Claude utilisés

| Modèle            | Usage                                                               | Tarif input | Tarif output |
| ----------------- | ------------------------------------------------------------------- | ----------- | ------------ |
| Claude Haiku 4.5  | Call brief, summary, ICP, coaching, website analyzer, corrections   | €1/MTok     | €5/MTok      |
| Claude Sonnet 4.6 | Messages, openers, follow-ups, cadence gen, discovery, lead summary | €3/MTok     | €15/MTok     |

---

## 11. FAQ Commerciale

**Q: Combien coûte une action précise ?**
Les actions sont exprimées en crédits. Générer un message = 1 crédit IA. Rechercher un prospect = 8 crédits IA. Enrichir un email = 2 crédits Enrich. L'app affiche la consommation en temps réel.

**Q: Que se passe-t-il si je dépasse mes crédits ?**
Achetez un pack de crédits supplémentaires (les crédits s'ajoutent au bucket actuel) ou passez au plan supérieur.

**Q: Les crédits non utilisés sont-ils perdus ?**
Crédits IA : reportés 1 mois max. Crédits Enrich : non reportés (incentive à consommer).

**Q: Pourquoi 2 types de crédits ?**
L'IA (Anthropic) et l'enrichissement (Lusha) sont des ressources différentes. Les séparer permet une meilleure transparence et évite qu'un gros usage IA bloque l'enrichissement.

**Q: Y a-t-il un essai gratuit ?**
Oui, 14 jours d'essai sur tous les plans pour tester sa consommation réelle.

**Q: Pourquoi le call coaching n'est pas dans Starter ?**
C'est notre feature la plus différenciante. La positionner comme exclusive à Pro crée un vrai incentive d'upgrade.

**Q: Je peux upgrader à tout moment ?**
Oui, l'écart de prix est prorata du mois/de l'année restant. Les crédits non consommés sont conservés.

**Q: Quelle est la différence entre mensuel et annuel ?**
L'engagement annuel offre 18-20% d'économie. Starter passe de €109 à €89/mois, Pro de €219 à €179/mois, Business de €349 à €279/mois. Mêmes features, mêmes crédits, juste le prix qui change.

---

## 12. Résumé Express

```
STARTER — €109/mo mensuel | €89/mo annuel (€1 068/an)
├─ 1 seat, LinkedIn + Email (5 cadences)
├─ 200 crédits IA + 100 crédits Enrich
├─ Pas de coaching, pas d'agenda, pas de follow-up auto
└─ Marge 81% mensuel / 77% annuel

PRO — €219/mo mensuel | €179/mo annuel (€2 148/an)
├─ 2 seats, tout Starter
├─ 1 000 crédits IA + 150 crédits Enrich
├─ + Call coaching live (5h)
├─ + Connexion agenda
├─ + Follow-up engine IA
├─ + Decision maker auto
├─ + 15 cadences actives
└─ Marge 81% mensuel / 77% annuel

BUSINESS — €349/mo mensuel | €279/mo annuel (€3 348/an)
├─ 5 seats, tout Pro
├─ 2 000 crédits IA + 200 crédits Enrich
├─ + Coaching 15h
├─ + Cadences illimitées
├─ + Priority support + Analytics + Export CSV
└─ Marge 79% mensuel / 73% annuel

ENTREPRISE — Contact Sales
├─ 10+ seats, tout Business
├─ Coaching illimité, SSO, API, custom ICP
├─ Crédits sur devis
└─ Marge 75-80%

ADD-ONS
IA (marge 80%):     500@€25 | 2000@€95 | 5000@€229 | 15k@€675
Enrich (marge 33%): 50@€6   | 200@€24  | 500@€61   | 1500@€182

COÛTS RÉELS
1 crédit IA     = €0.009
1 crédit Enrich = €0.081
1 seat Unipile  = €5/mois
```

---

**Fin du document pricing de référence.**

_Ce document est auto-suffisant. Toute question pricing ou commerciale sur Sales IQ devrait trouver sa réponse ici._
