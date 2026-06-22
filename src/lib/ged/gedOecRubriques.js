/**
 * Plan de classement GED cabinet (Ordre des experts-comptables) :
 * — Dossier permanent : Généralités, Juridique, Comptabilité, Fiscal, Social, Correspondance
 * — Dossier annuel (cycles) : Trésorerie, Achats, Ventes, Immobilisations, Stocks
 */

/** Rubriques du dossier permanent puis cycles du dossier annuel. */
export const GED_OEC_RUBRIQUE_ORDER = [
  'generalites',
  'juridique',
  'comptabilite',
  'fiscal',
  'social',
  'correspondance',
  'tresorerie',
  'achats',
  'ventes',
  'immobilisations',
  'stocks',
];

export const GED_OEC_RUBRIQUES = {
  generalites: {
    code: '01',
    section: 'permanent',
    label: 'Généralités',
    icon: '📋',
    description:
      "Identification de l'entreprise et de la mission, organisation, établissements, exercices et paramètres du dossier.",
  },
  juridique: {
    code: '02',
    section: 'permanent',
    label: 'Juridique',
    icon: '⚖️',
    description:
      'Statuts, procès-verbaux, mandats, associés, participations, filiales et contrats structurants.',
  },
  comptabilite: {
    code: '03',
    section: 'permanent',
    label: 'Comptabilité',
    icon: '📒',
    description:
      'Tenue comptable, journaux, balances, grands livres, liasses exportées et organisation comptable.',
  },
  fiscal: {
    code: '04',
    section: 'permanent',
    label: 'Fiscal',
    icon: '💰',
    description: 'Régimes, déclarations, liasses, TVA, contrôles et options fiscales.',
  },
  social: {
    code: '05',
    section: 'permanent',
    label: 'Social',
    icon: '👷',
    description: 'Personnel, conventions, DSN, URSSAF et obligations déclaratives sociales.',
  },
  correspondance: {
    code: '06',
    section: 'permanent',
    label: 'Correspondance',
    icon: '✉️',
    description:
      'Courriers, échanges clients/cabinet, notifications, accès externes et archives de communication.',
  },
  tresorerie: {
    code: '07',
    section: 'annuel',
    label: 'Trésorerie',
    icon: '🏦',
    description:
      'Relevés bancaires, rapprochements, effets, concours bancaires, caisse et suivi des flux de trésorerie.',
  },
  achats: {
    code: '08',
    section: 'annuel',
    label: 'Achats & fournisseurs',
    icon: '🛒',
    description:
      'Factures fournisseurs, avoirs, bons de commande, contrats achats et pièces du cycle achats.',
  },
  ventes: {
    code: '09',
    section: 'annuel',
    label: 'Ventes & clients',
    icon: '🧾',
    description: 'Devis, factures clients, avoirs, contrats commerciaux et pièces du cycle ventes.',
  },
  immobilisations: {
    code: '10',
    section: 'annuel',
    label: 'Immobilisations',
    icon: '🏗️',
    description:
      'Acquisitions, cessions, amortissements, inventaires immobilisations, crédit-bail et prêts.',
  },
  stocks: {
    code: '11',
    section: 'annuel',
    label: 'Stocks & en-cours',
    icon: '📦',
    description: 'Inventaires physiques, fiches de stock, en-cours de production et cut-off stocks.',
  },
};

/**
 * Modules GED dédiés au dépôt de pièces par cycle (sans écran FINAXIS dédié).
 * `dashboardModule` = module lié pour « Ouvrir le module ».
 */
export const GED_CYCLE_MODULES = {
  tresorerie: {
    moduleId: 'gedPiecesTresorerie',
    label: 'Pièces trésorerie',
    icon: '🏦',
    dashboardModule: 'comptabiliteGenerale',
    sousRubriques: [
      { id: 'releves_bancaires', label: 'Relevés bancaires' },
      { id: 'rapprochements', label: 'Rapprochements bancaires' },
      { id: 'effets', label: 'Effets de commerce' },
      { id: 'concours', label: 'Concours bancaires & crédits CT' },
      { id: 'caisse', label: 'Caisse & fonds' },
      { id: 'virements', label: 'Virements & ordres' },
    ],
  },
  achats: {
    moduleId: 'gedPiecesAchats',
    label: 'Pièces achats & fournisseurs',
    icon: '🛒',
    dashboardModule: 'comptabiliteGenerale',
    sousRubriques: [
      { id: 'factures_fournisseurs', label: 'Factures fournisseurs' },
      { id: 'avoirs_fournisseurs', label: 'Avoirs fournisseurs' },
      { id: 'bons_commande', label: 'Bons de commande' },
      { id: 'contrats_fournisseurs', label: 'Contrats fournisseurs' },
      { id: 'notes_frais', label: 'Notes de frais & tickets' },
    ],
  },
  ventes: {
    moduleId: 'gedPiecesVentes',
    label: 'Pièces ventes & clients',
    icon: '🧾',
    dashboardModule: 'gestionCommerciale',
    sousRubriques: [
      { id: 'devis', label: 'Devis' },
      { id: 'factures_clients', label: 'Factures clients' },
      { id: 'avoirs_clients', label: 'Avoirs clients' },
      { id: 'contrats_clients', label: 'Contrats clients' },
      { id: 'relances', label: 'Relances & contentieux' },
    ],
  },
  immobilisations: {
    moduleId: 'gedPiecesImmobilisations',
    label: 'Pièces immobilisations',
    icon: '🏗️',
    dashboardModule: 'comptabiliteGenerale',
    sousRubriques: [
      { id: 'acquisitions', label: 'Acquisitions & factures' },
      { id: 'cessions', label: 'Cessions & sorties' },
      { id: 'amortissements', label: 'Tableaux d’amortissement' },
      { id: 'inventaires_immo', label: 'Inventaires immobilisations' },
      { id: 'credit_bail', label: 'Crédit-bail & locations' },
    ],
  },
  stocks: {
    moduleId: 'gedPiecesStocks',
    label: 'Pièces stocks',
    icon: '📦',
    dashboardModule: 'comptabiliteGenerale',
    sousRubriques: [
      { id: 'inventaires', label: 'Inventaires physiques' },
      { id: 'fiches_stock', label: 'Fiches de stock' },
      { id: 'en_cours', label: 'En-cours de production' },
      { id: 'cut_off', label: 'Cut-off & provisions stocks' },
    ],
  },
};

/** Anciennes rubriques GED (familles modules UI) → rubrique OEC. */
export const LEGACY_UI_RUBRIQUE_TO_OEC = {
  espace: 'generalites',
  societe: null,
  reseau: 'generalites',
  exercices: 'generalites',
  commercial: 'comptabilite',
  documents: 'correspondance',
  pilotage: 'correspondance',
  outils: 'generalites',
  messagerie: 'correspondance',
  'historique-sauvegarde': 'correspondance',
  parametrage: 'generalites',
  'admin-compte': 'correspondance',
  aide: 'generalites',
};

/** Rubrique principale par module FINAXIS. */
export const MODULE_TO_OEC_RUBRIQUE = {
  maSocieteModules: 'generalites',
  dashboardAnalytics: 'generalites',
  statistiques: 'generalites',
  juridique: 'juridique',
  associes: 'juridique',
  participations: 'juridique',
  filiales: 'juridique',
  social: 'social',
  fiscal: 'fiscal',
  taxesImpots: 'fiscal',
  comptabiliteGenerale: 'comptabilite',
  gestionCommerciale: 'ventes',
  importExcel: 'comptabilite',
  importsEnAttente: 'comptabilite',
  export: 'comptabilite',
  notesDeFrais: 'achats',
  fraisKilometriques: 'achats',
  vehicules: 'achats',
  etablissements: 'generalites',
  etatAvancementFiches: 'generalites',
  liensEtablissements: 'generalites',
  lierSiret: 'generalites',
  lierEtablissementSociete: 'generalites',
  exercices: 'generalites',
  exerciceActions: 'generalites',
  exerciceCompletionIncomplete: 'generalites',
  gestionDonneesExercices: 'generalites',
  documents: 'correspondance',
  documentsGen: 'correspondance',
  calendrier: 'correspondance',
  calendrierTaches: 'correspondance',
  workflow: 'correspondance',
  notifications: 'correspondance',
  accesExterne: 'correspondance',
  connexionsHistorique: 'correspondance',
  sauvegarde: 'correspondance',
  historique: 'correspondance',
  historiqueModifications: 'correspondance',
  diagnostic: 'generalites',
  donneesIncompletes: 'generalites',
  calculatrice: 'generalites',
  comparaison: 'generalites',
  parametres: 'generalites',
  delaisParametres: 'generalites',
  customTitles: 'generalites',
  fieldsConfiguration: 'generalites',
  gestionChamps: 'generalites',
  profile: 'generalites',
  utilisateursMaSociete: 'correspondance',
  gestionComptes: 'correspondance',
  workspaceAssignment: 'correspondance',
  administration: 'correspondance',
  about: 'generalites',
};

/** Modules également classés dans d’autres rubriques (cycle annuel). */
export const MODULE_EXTRA_OEC_RUBRIQUES = {
  comptabiliteGenerale: ['achats', 'tresorerie', 'immobilisations', 'stocks'],
  gestionCommerciale: ['ventes'],
  importExcel: ['achats'],
  export: ['tresorerie'],
  notesDeFrais: ['achats'],
  fraisKilometriques: ['achats'],
};

const SOCIETE_MODULE_OEC = {
  juridique: 'juridique',
  social: 'social',
  fiscal: 'fiscal',
  associes: 'juridique',
  vehicules: 'achats',
  participations: 'juridique',
  filiales: 'juridique',
  etablissements: 'generalites',
};

/** Modules virtuels GED → module dashboard pour le lien. */
export const GED_VIRTUAL_DASHBOARD_MODULE = Object.fromEntries(
  Object.values(GED_CYCLE_MODULES).map((c) => [c.moduleId, c.dashboardModule]),
);

export function oecRubriqueForModule(moduleId, legacyRubriqueId = '') {
  const direct = MODULE_TO_OEC_RUBRIQUE[moduleId];
  if (direct) return direct;

  if (legacyRubriqueId === 'societe' && SOCIETE_MODULE_OEC[moduleId]) {
    return SOCIETE_MODULE_OEC[moduleId];
  }

  const fromLegacy = LEGACY_UI_RUBRIQUE_TO_OEC[legacyRubriqueId];
  if (fromLegacy) return fromLegacy;

  if (GED_VIRTUAL_DASHBOARD_MODULE[moduleId]) {
    const cycle = Object.entries(GED_CYCLE_MODULES).find(([, c]) => c.moduleId === moduleId);
    return cycle?.[0] || 'generalites';
  }

  return 'generalites';
}

/** Toutes les rubriques où un module apparaît dans l’arbre GED. */
export function oecRubriquesForModule(moduleId, legacyRubriqueId = '') {
  const primary = oecRubriqueForModule(moduleId, legacyRubriqueId);
  const extra = MODULE_EXTRA_OEC_RUBRIQUES[moduleId] || [];
  return [...new Set([primary, ...extra])];
}

export function oecRubriqueLabel(rubriqueId) {
  return GED_OEC_RUBRIQUES[rubriqueId]?.label || rubriqueId;
}

export function oecRubriqueDisplayLabel(rubriqueId) {
  const r = GED_OEC_RUBRIQUES[rubriqueId];
  if (!r) return rubriqueId;
  return `${r.code} · ${r.label}`;
}

export function isGedVirtualModule(moduleId) {
  return Boolean(GED_VIRTUAL_DASHBOARD_MODULE[moduleId]);
}

export function gedVirtualDashboardModule(moduleId) {
  return GED_VIRTUAL_DASHBOARD_MODULE[moduleId] || moduleId;
}
