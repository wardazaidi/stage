/**
 * Complétion alignée sur js/dashboard/dashboard.js :
 * calculerCompletudeJuridiqueTotale, calculerCompletudeFiscal, calculerCompletudeSocial (+ isChampRempli).
 * Source de vérité unique pour le hub React et les écrans qui affichent les mêmes % que l’iframe legacy.
 */

export function legacyIsChampRempli(c) {
  if (c === undefined || c === null) return false;
  if (typeof c === 'number') return true;
  if (typeof c === 'boolean') return true;
  if (typeof c === 'string') return String(c).trim() !== '';
  return false;
}

const JURIDIQUE_FIELD_META = [
  ['raisonSociale', 'Raison sociale'],
  ['formeJuridique', 'Forme juridique'],
  ['capitalSocial', 'Capital social'],
  ['siret', 'SIRET'],
  ['adresse', 'Adresse'],
  ['codePostal', 'Code postal'],
  ['ville', 'Ville'],
  ['dateCreation', 'Date de création'],
  ['numeroRCS', 'Numéro RCS'],
  ['objetSocial', 'Objet social'],
  ['dureeSociete', 'Durée de la société'],
  ['dateCloture', 'Date de clôture'],
];

/** @param {Record<string, unknown>|null|undefined} core — typiquement readExerciceJuridiqueHub().core */
export function juridiqueCompletenessDetails(core) {
  if (!core) return { pct: 0, checks: [] };
  const checks = JURIDIQUE_FIELD_META.map(([key, label]) => ({
    label,
    ok: legacyIsChampRempli(core[key]),
  }));
  const remplis = checks.filter((c) => c.ok).length;
  const pct = checks.length ? Math.round((remplis / checks.length) * 100) : 0;
  return { pct, checks };
}

const FISCAL_FIELD_META = [
  ['regimeFiscal', 'Régime fiscal'],
  ['typeImpot', 'Type d’impôt'],
  ['categorieRevenu', 'Catégorie de revenu'],
  ['regimeTVA', 'Régime TVA'],
  ['assietteTVA', 'Assiette TVA (encaissements / facturation)'],
  ['numeroTVA', 'Numéro de TVA'],
  ['jourDepotTVA', 'Jour de dépôt TVA'],
  ['centreImpots', 'Centre des impôts'],
  ['commentaireFiscal', 'Commentaire fiscal'],
  ['observationsFiscal', 'Observations fiscal'],
];

/** @param {Record<string, unknown>|null|undefined} f — objet fiscal (merged ou brut hub) */
export function fiscalCompletenessDetails(f) {
  if (!f) return { pct: 0, checks: [] };
  const checks = FISCAL_FIELD_META.map(([key, label]) => ({
    label,
    ok: legacyIsChampRempli(f[key]),
  }));
  const remplis = checks.filter((c) => c.ok).length;
  const pct = checks.length ? Math.round((remplis / checks.length) * 100) : 0;
  return { pct, checks };
}

/** Ordre identique à calculerCompletudeSocial dans dashboard.js */
export const LEGACY_SOCIAL_COMPLETION_KEYS = [
  'numeroURSSAF',
  'numeroSIRET',
  'codeNAF',
  'libelleNAF',
  'conventionCollective',
  'codeIDCC',
  'dateApplicationConvention',
  'nombreSalaries',
  'nombreCDI',
  'nombreCDD',
  'nombreTempsPlein',
  'nombreTempsPartiel',
  'nombreApprentis',
  'nombreStagiaires',
  'effectifMoyen',
  'masseSalarialeAnnuelle',
  'salaireMoyenBrut',
  'chargesSociales',
  'tauxCharges',
  'caisseRetraite',
  'numeroCaisseRetraite',
  'caissePrevoyance',
  'numeroPrevoyance',
  'mutuelleSante',
  'numeroMutuelle',
  'medecineduTravail',
  'numeroMedecineTravail',
  'comiteEntreprise',
  'deleguesSyndicaux',
  'comiteSocieteEconomique',
  'nombreRepresentants',
  'budgetFormation',
  'nombreHeuresFormation',
  'OPCO',
  'numeroOPCO',
  'documentUniqueEvaluation',
  'dateDerniereDUER',
  'tauxAccidentTravail',
  'nombreAccidentsTravail',
  'numeroRisqueProfessionnel',
  'contratsAides',
  'typeContratsAides',
  'aidesEmploi',
  'creditImpotApprentissage',
  'dureeTravailHebdo',
  'heuresSupplementaires',
  'joursFeries',
  'joursCongesPayes',
  'joursRTT',
  'inspectionTravail',
  'adresseInspection',
  'dateDernierControle',
  'observationsControle',
  'totalCotisationsPatronales',
  'totalCotisationsSalariales',
  'dateDeclarationDSN',
  'periodiciteDeclaration',
  'commentairesSocial',
  'observationsSocial',
  'particularites',
];

/**
 * @param {Record<string, unknown>|null|undefined} socialRaw
 * @returns {number} 0–100
 */
export function socialCompletenessPercentFromRaw(socialRaw) {
  const social = socialRaw && typeof socialRaw === 'object' ? socialRaw : {};
  const champs = LEGACY_SOCIAL_COMPLETION_KEYS.map((k) => social[k]);
  const remplis = champs.filter((c) => legacyIsChampRempli(c)).length;
  return champs.length ? Math.round((remplis / champs.length) * 100) : 0;
}

/**
 * @param {Record<string, unknown>|null|undefined} socialRaw
 * @param {string} [gestionSalaries]
 * @returns {number|null} null si rubrique social hors périmètre
 */
export function computeSocialCompletenessPercentAligned(socialRaw, gestionSalaries) {
  if (String(gestionSalaries || '').trim() !== 'Oui') return null;
  return socialCompletenessPercentFromRaw(socialRaw);
}
