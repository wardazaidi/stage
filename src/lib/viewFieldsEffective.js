/**
 * Config « Gestion des champs » alignée sur SaveManager (save-manager.js).
 * Champs personnalisés pour les vues React Juridique, Social et Fiscal.
 */

export const STORAGE_VIEW_FIELDS_CONFIG = 'finaxis_view_fields_config';

/** Copie de VIEW_FIELDS.juridique (save-manager.js) */
export const VIEW_FIELDS_JURIDIQUE_BASE = {
  raisonSociale: 'viewRaisonSociale',
  formeJuridique: 'viewFormeJuridique',
  capitalSocial: { id: 'viewCapitalSocial', type: 'float', default: 0 },
  siret: 'viewSiret',
  adresse: 'viewAdresse',
  codePostal: 'viewCodePostal',
  ville: 'viewVille',
  dateCreation: 'viewDateCreation',
  objetSocial: 'viewObjetSocial',
  dureeSociete: { id: 'viewDureeSociete', type: 'number', default: 99 },
  dateCloture: 'viewDateCloture',
};

/** Copie de VIEW_FIELDS.social (save-manager.js) */
export const VIEW_FIELDS_SOCIAL_BASE = {
  numeroURSSAF: 'numeroURSSAF',
  numeroSIRET: 'numeroSIRET',
  codeNAF: 'codeNAF',
  libelleNAF: 'libelleNAF',
  conventionCollective: 'conventionCollective',
  codeIDCC: 'codeIDCC',
  dateApplicationConvention: 'dateApplicationConvention',
  nombreSalaries: { id: 'nombreSalaries', type: 'number', default: 0 },
  nombreCDI: { id: 'nombreCDI', type: 'number', default: 0 },
  nombreCDD: { id: 'nombreCDD', type: 'number', default: 0 },
  nombreTempsPlein: { id: 'nombreTempsPlein', type: 'number', default: 0 },
  nombreTempsPartiel: { id: 'nombreTempsPartiel', type: 'number', default: 0 },
  nombreApprentis: { id: 'nombreApprentis', type: 'number', default: 0 },
  nombreStagiaires: { id: 'nombreStagiaires', type: 'number', default: 0 },
  effectifMoyen: { id: 'effectifMoyen', type: 'float', default: 0 },
  masseSalarialeAnnuelle: { id: 'masseSalarialeAnnuelle', type: 'float', default: 0 },
  salaireMoyenBrut: { id: 'salaireMoyenBrut', type: 'float', default: 0 },
  chargesSociales: { id: 'chargesSociales', type: 'float', default: 0 },
  tauxCharges: { id: 'tauxCharges', type: 'float', default: 0 },
  caisseRetraite: 'caisseRetraite',
  numeroCaisseRetraite: 'numeroCaisseRetraite',
  caissePrevoyance: 'caissePrevoyance',
  numeroPrevoyance: 'numeroPrevoyance',
  mutuelleSante: 'mutuelleSante',
  numeroMutuelle: 'numeroMutuelle',
  medecineduTravail: 'medecineduTravail',
  numeroMedecineTravail: 'numeroMedecineTravail',
  comiteEntreprise: 'comiteEntreprise',
  deleguesSyndicaux: 'deleguesSyndicaux',
  comiteSocieteEconomique: 'comiteSocieteEconomique',
  nombreRepresentants: { id: 'nombreRepresentants', type: 'number', default: 0 },
  budgetFormation: { id: 'budgetFormation', type: 'float', default: 0 },
  nombreHeuresFormation: { id: 'nombreHeuresFormation', type: 'number', default: 0 },
  OPCO: 'OPCO',
  numeroOPCO: 'numeroOPCO',
  documentUniqueEvaluation: 'documentUniqueEvaluation',
  dateDerniereDUER: 'dateDerniereDUER',
  tauxAccidentTravail: { id: 'tauxAccidentTravail', type: 'float', default: 0 },
  nombreAccidentsTravail: { id: 'nombreAccidentsTravail', type: 'number', default: 0 },
  numeroRisqueProfessionnel: 'numeroRisqueProfessionnel',
  contratsAides: 'contratsAides',
  typeContratsAides: 'typeContratsAides',
  aidesEmploi: 'aidesEmploi',
  creditImpotApprentissage: { id: 'creditImpotApprentissage', type: 'float', default: 0 },
  dureeTravailHebdo: { id: 'dureeTravailHebdo', type: 'float', default: 35 },
  heuresSupplementaires: { id: 'heuresSupplementaires', type: 'number', default: 0 },
  joursFeries: { id: 'joursFeries', type: 'number', default: 0 },
  joursCongesPayes: { id: 'joursCongesPayes', type: 'number', default: 25 },
  joursRTT: { id: 'joursRTT', type: 'number', default: 0 },
  inspectionTravail: 'inspectionTravail',
  adresseInspection: 'adresseInspection',
  dateDernierControle: 'dateDernierControle',
  observationsControle: 'observationsControle',
  totalCotisationsPatronales: { id: 'totalCotisationsPatronales', type: 'float', default: 0 },
  totalCotisationsSalariales: { id: 'totalCotisationsSalariales', type: 'float', default: 0 },
  dateDeclarationDSN: 'dateDeclarationDSN',
  periodiciteDeclaration: 'periodiciteDeclaration',
  commentairesSocial: 'commentairesSocial',
  observationsSocial: 'observationsSocial',
  particularites: 'particularites',
};

/** Copie de VIEW_FIELDS.fiscal (save-manager.js) */
export const VIEW_FIELDS_FISCAL_BASE = {
  numeroTVA: 'viewNumeroTVA',
  regimeFiscal: 'viewRegimeFiscal',
  typeImpot: 'viewTypeImpot',
  categorieRevenu: 'viewCategorieRevenu',
  regimeTVA: 'viewRegimeTVA',
  assietteTVA: 'viewAssietteTVA',
  jourDepotTVA: 'viewJourDepotTVA',
  centreImpots: 'viewCentreImpots',
  commentaireFiscal: 'viewCommentaireFiscal',
  observationsFiscal: 'viewObservationsFiscal',
};

export const JURIDIQUE_STANDARD_MODEL_KEYS = new Set(Object.keys(VIEW_FIELDS_JURIDIQUE_BASE));
export const SOCIAL_STANDARD_MODEL_KEYS = new Set(Object.keys(VIEW_FIELDS_SOCIAL_BASE));
export const FISCAL_STANDARD_MODEL_KEYS = new Set(Object.keys(VIEW_FIELDS_FISCAL_BASE));

export function getViewFieldsConfig() {
  try {
    const raw =
      typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_VIEW_FIELDS_CONFIG);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (_) {
    return null;
  }
}

function effectiveMapForView(viewKey, baseMap) {
  const saved = getViewFieldsConfig();
  if (!saved || typeof saved !== 'object') return { ...baseMap };
  const part = saved[viewKey];
  if (part && typeof part === 'object' && Object.keys(part).length > 0) {
    return { ...part };
  }
  return { ...baseMap };
}

export function getEffectiveJuridiqueFieldMap() {
  return effectiveMapForView('juridique', VIEW_FIELDS_JURIDIQUE_BASE);
}

export function getEffectiveSocialFieldMap() {
  return effectiveMapForView('social', VIEW_FIELDS_SOCIAL_BASE);
}

export function getEffectiveFiscalFieldMap() {
  return effectiveMapForView('fiscal', VIEW_FIELDS_FISCAL_BASE);
}

export function formatChampLabel(key) {
  if (!key || typeof key !== 'string') return key;
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export function normalizeFieldDesc(modelKey, desc) {
  const id = typeof desc === 'string' ? desc : desc?.id;
  const type =
    typeof desc === 'object' && desc && desc.type ? desc.type : 'string';
  const def =
    typeof desc === 'object' && desc && desc.default !== undefined ? desc.default : '';
  const placeholder =
    typeof desc === 'object' && desc && typeof desc.placeholder === 'string'
      ? desc.placeholder
      : '';
  const hint =
    typeof desc === 'object' && desc && typeof desc.hint === 'string' ? desc.hint : '';
  return { modelKey, id, type, default: def, placeholder, hint };
}

export function listCustomJuridiqueDescriptors(effectiveMap) {
  const out = [];
  if (!effectiveMap || typeof effectiveMap !== 'object') return out;
  for (const modelKey of Object.keys(effectiveMap)) {
    if (JURIDIQUE_STANDARD_MODEL_KEYS.has(modelKey)) continue;
    out.push(normalizeFieldDesc(modelKey, effectiveMap[modelKey]));
  }
  return out;
}

export function listCustomSocialDescriptors(effectiveMap) {
  const out = [];
  if (!effectiveMap || typeof effectiveMap !== 'object') return out;
  for (const modelKey of Object.keys(effectiveMap)) {
    if (SOCIAL_STANDARD_MODEL_KEYS.has(modelKey)) continue;
    out.push(normalizeFieldDesc(modelKey, effectiveMap[modelKey]));
  }
  return out;
}

export function listCustomFiscalDescriptors(effectiveMap) {
  const out = [];
  if (!effectiveMap || typeof effectiveMap !== 'object') return out;
  for (const modelKey of Object.keys(effectiveMap)) {
    if (FISCAL_STANDARD_MODEL_KEYS.has(modelKey)) continue;
    out.push(normalizeFieldDesc(modelKey, effectiveMap[modelKey]));
  }
  return out;
}

export function valueToInputString(v, type, def) {
  if (v !== undefined && v !== null && (v !== '' || type === 'number' || type === 'float')) {
    if ((type === 'number' || type === 'float') && (Number(v) === 0 || v === 0)) {
      return String(v);
    }
    return String(v);
  }
  if (def !== undefined && def !== null) return String(def);
  return '';
}

/** Aligné sur collectFromFieldMap (save-manager.js). */
export function coerceFieldValueForPersist(valStr, type, def) {
  const s = String(valStr ?? '').trim();
  if (type === 'number') {
    const n = parseInt(s, 10);
    return Number.isNaN(n) ? (typeof def === 'number' ? def : 0) : n;
  }
  if (type === 'float') {
    const f = parseFloat(String(valStr).replace(/\s/g, '').replace(',', '.'));
    return Number.isNaN(f) ? (typeof def === 'number' ? def : 0) : f;
  }
  return s !== '' ? s : def !== undefined && def !== null ? String(def) : '';
}
