// ============================================
// CPV (Common Procurement Vocabulary) reference codes
// EU standard used by both BOAMP (France) and SIMAP (Switzerland)
//
// Structure: 8-digit codes, hierarchical
//   - First 2 digits: division (e.g. 72 = IT services)
//   - First 4 digits: group (e.g. 7222 = IT consulting)
//   - Full 8 digits: specific class (e.g. 72221000 = IT consulting services)
//
// This list covers divisions (2-digit) and main groups (3-4 digit)
// for autocomplete in the tender rules UI.
// ============================================

export interface CpvCode {
  code: string
  label: string
}

/**
 * CPV divisions (2-digit) — top-level categories.
 */
export const CPV_DIVISIONS: CpvCode[] = [
  { code: '03', label: "Produits agricoles, d'élevage, de pêche et forestiers" },
  { code: '09', label: 'Produits pétroliers, combustibles et énergie' },
  { code: '14', label: 'Produits de mines et carrières' },
  { code: '15', label: 'Produits alimentaires et boissons' },
  { code: '16', label: 'Machines agricoles' },
  { code: '18', label: 'Vêtements, chaussures et accessoires' },
  { code: '19', label: 'Cuir et textiles' },
  { code: '22', label: 'Imprimés et produits connexes' },
  { code: '24', label: 'Produits chimiques' },
  { code: '30', label: 'Machines de bureau, équipement et fournitures informatiques' },
  { code: '31', label: 'Machines, appareils et matériel électrique' },
  { code: '32', label: 'Équipements de radio, télévision et communication' },
  { code: '33', label: 'Matériel médical et pharmaceutique' },
  { code: '34', label: 'Équipements de transport et produits auxiliaires' },
  { code: '35', label: 'Équipements de sécurité et de défense' },
  { code: '37', label: 'Instruments de musique, sport, jeux' },
  { code: '38', label: 'Instruments de laboratoire et de mesure' },
  { code: '39', label: 'Meubles, ameublement et fournitures' },
  { code: '42', label: 'Machines industrielles' },
  { code: '43', label: 'Machines pour mines et carrières, matériel de construction' },
  { code: '44', label: 'Structures et matériaux de construction' },
  { code: '45', label: 'Travaux de construction' },
  { code: '48', label: "Logiciels et systèmes d'information" },
  { code: '50', label: "Services de réparation et d'entretien" },
  { code: '51', label: "Services d'installation" },
  { code: '55', label: "Services d'hôtellerie et de restauration" },
  { code: '60', label: 'Services de transport terrestre' },
  { code: '63', label: 'Services auxiliaires de transport et entreposage' },
  { code: '64', label: 'Services postaux et de télécommunications' },
  { code: '65', label: 'Services publics (eau, énergie, déchets)' },
  { code: '66', label: "Services financiers et d'assurance" },
  { code: '70', label: 'Services immobiliers' },
  { code: '71', label: "Services d'architecture, d'ingénierie et de planification" },
  { code: '72', label: "Services de technologies de l'information" },
  { code: '73', label: 'Services de recherche et développement' },
  { code: '75', label: "Services d'administration publique" },
  { code: '76', label: 'Services liés au pétrole et au gaz' },
  { code: '77', label: 'Services agricoles et forestiers' },
  { code: '79', label: 'Services aux entreprises (conseil, comptabilité, juridique)' },
  { code: '80', label: "Services d'enseignement et de formation" },
  { code: '85', label: "Services de santé et d'action sociale" },
  { code: '90', label: "Services d'assainissement et d'environnement" },
  { code: '92', label: 'Services récréatifs, culturels et sportifs' },
  { code: '98', label: 'Autres services communautaires et personnels' },
]

/**
 * CPV groups (3-4 digits) — subcategories for the most common divisions.
 * Focused on divisions frequently seen in Swiss and French public tenders.
 */
export const CPV_GROUPS: CpvCode[] = [
  // 30 — Informatique / Bureau
  { code: '3012', label: 'Matériel informatique' },
  { code: '3021', label: 'Machines de traitement de données (matériel)' },
  { code: '3023', label: 'Écrans et consoles' },
  { code: '3024', label: 'Réseaux informatiques' },
  { code: '3025', label: 'Logiciels de stockage et de lecture' },

  // 32 — Télécommunications
  { code: '3220', label: 'Équipements de télécommunications' },
  { code: '3232', label: 'Matériel de vidéoconférence' },
  { code: '3241', label: 'Appareils de radiotéléphonie' },
  { code: '3242', label: 'Équipements radio' },

  // 33 — Médical
  { code: '3310', label: 'Appareils médicaux' },
  { code: '3314', label: 'Prothèses et orthèses' },
  { code: '3315', label: 'Dispositifs de contrôle et de surveillance' },
  { code: '3316', label: 'Instruments chirurgicaux' },
  { code: '3360', label: 'Produits pharmaceutiques' },

  // 34 — Transport
  { code: '3411', label: 'Automobiles' },
  { code: '3414', label: 'Véhicules utilitaires' },
  { code: '3415', label: 'Véhicules de transport en commun' },
  { code: '3422', label: 'Tramways et trolleybus' },
  { code: '3492', label: 'Pièces détachées pour véhicules' },

  // 44 — Construction (matériaux)
  { code: '4411', label: 'Produits de plomberie' },
  { code: '4416', label: 'Quincaillerie' },
  { code: '4421', label: 'Éléments de menuiserie' },
  { code: '4431', label: 'Accessoires de canalisations' },

  // 45 — Travaux de construction
  { code: '4521', label: 'Travaux de construction de bâtiments' },
  { code: '4522', label: 'Travaux de génie civil' },
  { code: '4523', label: 'Travaux de construction de routes et autoroutes' },
  { code: '4524', label: "Travaux de construction d'ouvrages hydrauliques" },
  { code: '4525', label: 'Travaux de construction spécialisés' },
  { code: '4526', label: 'Travaux de couverture et charpente' },
  { code: '4531', label: "Travaux d'installation électrique" },
  { code: '4533', label: 'Travaux de plomberie' },

  // 48 — Logiciels
  { code: '4810', label: "Progiciels et systèmes d'information" },
  { code: '4811', label: 'Logiciels système' },
  { code: '4812', label: 'Logiciels de gestion de contenu' },
  { code: '4813', label: 'Logiciels de cartographie' },
  { code: '4814', label: 'Logiciels médicaux' },
  { code: '4816', label: 'Logiciels de gestion documentaire' },
  { code: '4818', label: 'Logiciels de développement' },
  { code: '4819', label: 'Logiciels de communication' },
  { code: '4822', label: 'Logiciels ERP et CRM' },

  // 50 — Maintenance
  { code: '5021', label: "Réparation d'aéronefs" },
  { code: '5024', label: 'Réparation de machines et équipements' },
  { code: '5031', label: "Maintenance d'équipements informatiques" },
  { code: '5033', label: "Maintenance d'équipements de télécommunications" },
  { code: '5041', label: "Maintenance d'équipements médicaux" },

  // 66 — Finance / Assurance
  { code: '6611', label: 'Services bancaires' },
  { code: '6613', label: 'Services de gestion de fonds' },
  { code: '6651', label: "Services d'assurances" },

  // 71 — Architecture / Ingénierie
  { code: '7111', label: "Services d'architecture" },
  { code: '7112', label: "Services d'ingénierie" },
  { code: '7124', label: 'Services de gestion de la construction' },
  { code: '7131', label: "Services d'ingénierie liés à la construction" },
  { code: '7135', label: 'Services de conseil en environnement' },

  // 72 — IT Services
  { code: '7210', label: 'Services de conseil en matériel informatique' },
  { code: '7211', label: 'Services de programmation et de conseil en logiciels' },
  { code: '7212', label: 'Services de développement de logiciels' },
  { code: '7220', label: 'Services de conseil en systèmes et conseil technique' },
  { code: '7221', label: "Services de conseil en technologies de l'information" },
  { code: '7222', label: 'Services de conseil en systèmes informatiques' },
  { code: '7223', label: "Services d'analyse des exigences technologiques" },
  { code: '7224', label: 'Services de conseil en gestion de projets informatiques' },
  { code: '7225', label: "Services d'assurance qualité des systèmes" },
  { code: '7230', label: 'Services de soutien informatique' },
  { code: '7240', label: 'Services de bases de données et Internet' },
  { code: '7250', label: 'Services de maintenance de systèmes et assistance' },
  { code: '7260', label: 'Services relatifs aux logiciels' },
  { code: '7231', label: 'Services de réseaux informatiques' },
  { code: '7232', label: 'Services de développement de logiciels' },

  // 73 — R&D
  { code: '7310', label: 'Recherche et développement expérimental' },
  { code: '7330', label: 'Services de recherche et développement' },

  // 79 — Services aux entreprises
  { code: '7911', label: 'Services de conseil en gestion' },
  { code: '7921', label: "Services de comptabilité et d'audit" },
  { code: '7941', label: "Services de conseil en gestion d'entreprise" },
  { code: '7951', label: "Services d'organisation de séminaires" },
  { code: '7953', label: "Services d'organisation de voyages" },
  { code: '7960', label: "Services de traduction et d'interprétation" },
  { code: '7971', label: 'Services de nettoyage' },

  // 85 — Santé
  { code: '8510', label: 'Services de santé' },
  { code: '8514', label: 'Services de santé mentale' },

  // 90 — Environnement
  { code: '9051', label: 'Services de gestion des déchets' },
  { code: '9060', label: "Services de nettoyage et d'assainissement" },
  { code: '9071', label: 'Services de transport des déchets' },
]

/**
 * All CPV codes combined (divisions + groups), for autocomplete search.
 */
export const ALL_CPV_CODES: CpvCode[] = [...CPV_DIVISIONS, ...CPV_GROUPS]

/**
 * Search CPV codes by code prefix or label text.
 * Returns matching codes sorted by relevance.
 */
export function searchCpvCodes(query: string, limit = 15): CpvCode[] {
  if (!query.trim()) return CPV_DIVISIONS.slice(0, limit)

  const q = query.toLowerCase().trim()

  // Exact code prefix match first
  const codeMatches = ALL_CPV_CODES.filter((c) => c.code.startsWith(q))

  // Then label text match
  const labelMatches = ALL_CPV_CODES.filter(
    (c) => !c.code.startsWith(q) && c.label.toLowerCase().includes(q),
  )

  return [...codeMatches, ...labelMatches].slice(0, limit)
}
