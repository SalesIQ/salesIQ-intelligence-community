// ============================================
// Templates de Signal Rules pré-configurés
// Les clients peuvent les activer en un clic
// ============================================

export const SIGNAL_RULE_TEMPLATES = [
  {
    id: 'funding_ch',
    name: 'Levées de fonds (Suisse)',
    description:
      'Soyez alerté quand une entreprise suisse lève des fonds. Signal très fort — une entreprise qui lève va recruter et acheter des outils.',
    signalType: 'FUNDING' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['CH'], sectors: [] },
    scoreWeight: 30,
    frequency: 'DAILY' as const,
  },
  {
    id: 'funding_fr',
    name: 'Levées de fonds (France)',
    description: "Soyez alerté des levées de fonds d'entreprises françaises.",
    signalType: 'FUNDING' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['FR_COUNTRY'], sectors: [] },
    scoreWeight: 30,
    frequency: 'DAILY' as const,
  },
  {
    id: 'hiring_sales_ch',
    name: 'Recrutement commercial (Suisse)',
    description:
      'Détecte les entreprises suisses qui recrutent un directeur commercial ou VP Sales.',
    signalType: 'HIRING_KEY_ROLE' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { jobTitles: ['sales_director'], geo: ['CH'] },
    scoreWeight: 25,
    frequency: 'WEEKLY' as const,
  },
  {
    id: 'hiring_sales_fr',
    name: 'Recrutement commercial (France)',
    description: 'Détecte les entreprises françaises qui recrutent un poste commercial clé.',
    signalType: 'HIRING_KEY_ROLE' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { jobTitles: ['sales_director'], geo: ['FR_COUNTRY'] },
    scoreWeight: 25,
    frequency: 'WEEKLY' as const,
  },
  {
    id: 'new_executive_ch',
    name: 'Nouveau dirigeant (Suisse)',
    description:
      "Détecte quand un nouveau CEO, CTO ou directeur commercial arrive. Fenêtre d'opportunité de 90 jours.",
    signalType: 'NEW_EXECUTIVE' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { roles: ['CEO', 'directeur commercial', 'CTO'], geo: ['CH'] },
    scoreWeight: 20,
    frequency: 'WEEKLY' as const,
  },
  {
    id: 'expansion_ch_fr',
    name: 'Expansion / Nouveau site',
    description: 'Détecte les entreprises qui ouvrent un nouveau bureau ou une nouvelle usine.',
    signalType: 'EXPANSION_SIGNAL' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['CH', 'FR_COUNTRY'], sectors: [] },
    scoreWeight: 15,
    frequency: 'WEEKLY' as const,
  },
  {
    id: 'ma_ch_fr',
    name: 'Fusions & acquisitions',
    description: 'Détecte les fusions et acquisitions. Période de consolidation = opportunités.',
    signalType: 'MERGER_ACQUISITION' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['CH', 'FR_COUNTRY'], sectors: [] },
    scoreWeight: 25,
    frequency: 'DAILY' as const,
  },
  // NOTE: 'job_change_linkedin' template removed in étape 14.
  // JOB_CHANGE via Unipile requires dedicated infrastructure (snapshot storage,
  // refetch strategy, anti-ban rate limiting) not yet built. Reintroduce when
  // the tracking layer exists.

  // ── ÉTAPE 15 — Pain/Risk signals ────────────────────────────────────────────
  {
    id: 'data_breach_ch_fr',
    name: 'Cyberattaques & fuites de données',
    description:
      "Détecte les entreprises victimes d'une cyberattaque, ransomware ou fuite de données. Signal immédiat pour les vendeurs de cybersécurité ou de reprise d'activité.",
    signalType: 'DATA_BREACH' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['CH', 'FR_COUNTRY'], sectors: [] },
    scoreWeight: 30,
    frequency: 'DAILY' as const,
  },
  {
    id: 'regulatory_sanction_fr',
    name: 'Sanctions CNIL / RGPD',
    description:
      'Détecte les entreprises sanctionnées par la CNIL ou pour non-conformité RGPD. Opportunité pour les vendeurs de compliance, DPO, conseil juridique.',
    signalType: 'REGULATORY_SANCTION' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['FR_COUNTRY'], sectors: [] },
    scoreWeight: 25,
    frequency: 'DAILY' as const,
  },
  {
    id: 'regulatory_sanction_ch',
    name: 'Sanctions PFPDT / LPD (Suisse)',
    description:
      'Détecte les entreprises sanctionnées par le préposé fédéral suisse pour non-conformité à la LPD. Opportunité compliance/DPO.',
    signalType: 'REGULATORY_SANCTION' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['CH'], sectors: [] },
    scoreWeight: 25,
    frequency: 'DAILY' as const,
  },
  {
    id: 'profit_warning_ch_fr',
    name: 'Profit warnings / Résultats en baisse',
    description:
      "Détecte les entreprises qui annoncent des résultats en baisse ou un avertissement sur résultats. Moment où les décideurs cherchent à optimiser — prime pour les vendeurs d'outils d'optimisation, consulting, restructuration.",
    signalType: 'PROFIT_WARNING' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['CH', 'FR_COUNTRY'], sectors: [] },
    scoreWeight: 20,
    frequency: 'DAILY' as const,
  },
  {
    id: 'partnership_ch_fr',
    name: 'Partenariats stratégiques',
    description:
      'Détecte les annonces de partenariats stratégiques. Une entreprise qui noue un nouveau partenariat étend souvent son périmètre = budget débloqué, nouvelle orientation.',
    signalType: 'PARTNERSHIP' as const,
    sourceType: 'GOOGLE_NEWS_RSS' as const,
    mode: 'DISCOVERY' as const,
    defaultParameters: { geo: ['CH', 'FR_COUNTRY'], sectors: [] },
    scoreWeight: 15,
    frequency: 'WEEKLY' as const,
  },

  // ── ÉTAPE 16 — Public tenders ───────────────────────────────────────────────
  {
    id: 'public_tenders_ch_fr',
    name: "Appels d'offres publics (Suisse + France)",
    description:
      'Détecte les marchés publics ouverts en Suisse (simap.ch) et en France (BOAMP). Filtrage par codes CPV, mots-clés et budget minimum. Données officielles mises à jour quotidiennement.',
    signalType: 'PUBLIC_TENDER' as const,
    sourceType: 'TENDER_API' as const,
    mode: 'DISCOVERY' as const,
    // parameters shape: { countries: ['CH','FR'], cpvPrefixes?: ['72','73'], keywords?: [...], budgetMin?: 50000 }
    defaultParameters: { countries: ['CH', 'FR'], cpvPrefixes: [], keywords: [], budgetMin: 0 },
    scoreWeight: 35,
    frequency: 'DAILY' as const,
  },
]
