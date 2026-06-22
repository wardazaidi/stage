/** Valeurs stockées (fiscal + compta.parametres.assietteTvaSource). */
export const ASSIETTE_TVA = {
  ENCAISSEMENT: 'Encaissement',
  FACTURATION: 'Facturation',
};

/** Valeurs {@link REGIMES_TVA} dans FiscalView. */
export const REGIME_TVA = {
  REEL_MENSUEL: 'Réel Mensuel',
  REEL_TRIMESTRIEL: 'Réel Trimestriel',
  REEL_EXERCICE: 'Réel par Exercice',
  FRANCHISE: 'Franchise',
};

export const ASSIETTE_TVA_OPTIONS = [
  ['', 'Sélectionnez…'],
  [ASSIETTE_TVA.ENCAISSEMENT, 'TVA sur les encaissements'],
  [ASSIETTE_TVA.FACTURATION, 'TVA au débit (sur facturation)'],
];

/** @param {string} [regimeTVA] */
export function isRegimeTvaFranchise(regimeTVA) {
  return String(regimeTVA ?? '').trim() === REGIME_TVA.FRANCHISE;
}

/** Assiette obligatoire pour les régimes réel (pas franchise). */
export function assietteTvaRequiredForRegime(regimeTVA) {
  const r = String(regimeTVA ?? '').trim();
  if (!r) return false;
  return !isRegimeTvaFranchise(r);
}

/** Défaut métier : réel → facturation (débits) ; franchise → vide. */
export function defaultAssietteForRegime(regimeTVA) {
  if (!assietteTvaRequiredForRegime(regimeTVA)) return '';
  return ASSIETTE_TVA.FACTURATION;
}

/**
 * Aligne l’assiette sur le régime TVA (changement de régime ou rechargement).
 * @param {string} regimeTVA
 * @param {string} [assietteTVA]
 */
export function applyRegimeTvaToAssiette(regimeTVA, assietteTVA) {
  if (!assietteTvaRequiredForRegime(regimeTVA)) return '';
  const cur = normalizeAssietteTva(assietteTVA);
  if (cur) return cur;
  return defaultAssietteForRegime(regimeTVA);
}

/** @param {string} [v] */
export function normalizeAssietteTva(v) {
  const s = String(v ?? '').trim();
  if (s === ASSIETTE_TVA.ENCAISSEMENT || s === ASSIETTE_TVA.FACTURATION) return s;
  return '';
}

/** Libellé affiché (compta, en-têtes). */
export function libelleAssietteTva(v) {
  const n = normalizeAssietteTva(v);
  if (n === ASSIETTE_TVA.ENCAISSEMENT) return 'TVA sur les encaissements';
  if (n === ASSIETTE_TVA.FACTURATION) return 'TVA au débit (sur facturation)';
  return '—';
}

/** En-tête / contexte : régime + assiette liés. */
export function libelleRegimeTvaAvecAssiette(regimeTVA, assietteTVA) {
  const r = String(regimeTVA ?? '').trim();
  if (!r) return '';
  if (isRegimeTvaFranchise(r)) {
    return `${r} (pas d’assiette TVA — exonération)`;
  }
  const a = libelleAssietteTva(assietteTVA);
  if (a === '—') return r;
  return `${r} — ${a}`;
}
