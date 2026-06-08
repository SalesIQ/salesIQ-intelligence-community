// ============================================
// Flux RSS pré-configurés — surveillés par la plateforme
// Nombre FIXE de fetches, indépendant du nombre de clients
// ============================================

export const FIXED_FEED_SOURCES = [
  // === FUNDING ===
  {
    name: 'Levées de fonds Suisse (FR)',
    signalType: 'FUNDING' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22lev%C3%A9e+de+fonds%22+OR+%22tour+de+table%22+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },
  {
    name: 'Fundraising Switzerland (EN)',
    signalType: 'FUNDING' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22fundraising%22+OR+%22funding+round%22+Switzerland&hl=en&gl=CH&ceid=CH:en',
    language: 'en',
    geo: ['CH'],
  },
  {
    name: 'Levées de fonds France (FR)',
    signalType: 'FUNDING' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22lev%C3%A9e+de+fonds%22+OR+%22tour+de+table%22+OR+%22s%C3%A9rie+A%22+France&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },
  {
    name: 'Startupticker (RSS natif)',
    signalType: 'FUNDING' as const,
    rssUrl: 'https://www.startupticker.ch/index/rss.xml',
    language: 'en',
    geo: ['CH'],
  },

  // === HIRING KEY ROLE ===
  {
    name: 'Recrutement directeur commercial Suisse',
    signalType: 'HIRING_KEY_ROLE' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22recrute%22+%22directeur+commercial%22+OR+%22head+of+sales%22+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },
  {
    name: 'Recrutement directeur commercial France',
    signalType: 'HIRING_KEY_ROLE' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22recrute%22+%22directeur+commercial%22+OR+%22VP+sales%22+France&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },
  {
    name: 'Hiring CTO/CXO Switzerland',
    signalType: 'HIRING_KEY_ROLE' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22hiring%22+%22CTO%22+OR+%22VP+Engineering%22+OR+%22CRO%22+Switzerland&hl=en&gl=CH&ceid=CH:en',
    language: 'en',
    geo: ['CH'],
  },

  // === NEW EXECUTIVE ===
  {
    name: 'Nouveau dirigeant Suisse',
    signalType: 'NEW_EXECUTIVE' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22nomme%22+OR+%22rejoint%22+OR+%22nouveau+directeur%22+OR+%22nouveau+CEO%22+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },
  {
    name: 'Nouveau dirigeant France',
    signalType: 'NEW_EXECUTIVE' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22nomme%22+OR+%22nouveau+directeur%22+OR+%22rejoint+en+tant+que%22+France&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },

  // === EXPANSION ===
  {
    name: 'Expansion Suisse/France',
    signalType: 'EXPANSION_SIGNAL' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22nouveau+bureau%22+OR+%22nouvelle+usine%22+OR+%22agrandissement%22+OR+%22inauguration%22+Suisse+OR+France&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH', 'FR'],
  },

  // === MERGER & ACQUISITION ===
  {
    name: 'Fusions acquisitions Suisse',
    signalType: 'MERGER_ACQUISITION' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22acquisition%22+OR+%22fusion%22+OR+%22rachat%22+OR+%22rach%C3%A8te%22+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },
  {
    name: 'Fusions acquisitions France',
    signalType: 'MERGER_ACQUISITION' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22acquisition%22+OR+%22fusion%22+OR+%22rachat%22+France&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },
  {
    name: 'M&A Switzerland (EN)',
    signalType: 'MERGER_ACQUISITION' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22acquisition%22+OR+%22merger%22+OR+%22acquires%22+Switzerland&hl=en&gl=CH&ceid=CH:en',
    language: 'en',
    geo: ['CH'],
  },

  // === DATA BREACH / CYBERATTAQUE (étape 15) ===
  {
    name: 'Cyberattaques Suisse',
    signalType: 'DATA_BREACH' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22cyberattaque%22+OR+%22ransomware%22+OR+%22piratage%22+OR+%22data+breach%22+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },
  {
    name: 'Cyberattaques France',
    signalType: 'DATA_BREACH' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22cyberattaque%22+OR+%22ransomware%22+OR+%22piratage%22+OR+%22fuite+de+donn%C3%A9es%22+France&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },

  // === REGULATORY SANCTIONS (étape 15) ===
  {
    name: 'Sanctions CNIL / RGPD France',
    signalType: 'REGULATORY_SANCTION' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22sanction+CNIL%22+OR+%22amende+RGPD%22+OR+%22CNIL+condamne%22+OR+%22CNIL+sanctionne%22&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },
  {
    name: 'Sanctions PFPDT Suisse',
    signalType: 'REGULATORY_SANCTION' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22PFPDT%22+OR+%22pr%C3%A9pos%C3%A9+f%C3%A9d%C3%A9ral%22+OR+%22LPD%22+sanction+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },

  // === PROFIT WARNING / RÉSULTATS EN BAISSE (étape 15) ===
  {
    name: 'Profit warnings Suisse',
    signalType: 'PROFIT_WARNING' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22profit+warning%22+OR+%22avertissement+sur+r%C3%A9sultats%22+OR+%22chiffre+d%27affaires+en+baisse%22+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },
  {
    name: 'Profit warnings France',
    signalType: 'PROFIT_WARNING' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22profit+warning%22+OR+%22avertissement+sur+r%C3%A9sultats%22+OR+%22r%C3%A9sultats+en+baisse%22+France&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },

  // === PARTNERSHIPS / PARTENARIATS STRATÉGIQUES (étape 15) ===
  {
    name: 'Partenariats stratégiques Suisse',
    signalType: 'PARTNERSHIP' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22partenariat+strat%C3%A9gique%22+OR+%22annonce+un+partenariat%22+OR+%22s%27associe+avec%22+Suisse&hl=fr&gl=CH&ceid=CH:fr',
    language: 'fr',
    geo: ['CH'],
  },
  {
    name: 'Partenariats stratégiques France',
    signalType: 'PARTNERSHIP' as const,
    rssUrl:
      'https://news.google.com/rss/search?q=%22partenariat+strat%C3%A9gique%22+OR+%22annonce+un+partenariat%22+OR+%22s%27associe+avec%22+France&hl=fr&gl=FR&ceid=FR:fr',
    language: 'fr',
    geo: ['FR'],
  },
]
