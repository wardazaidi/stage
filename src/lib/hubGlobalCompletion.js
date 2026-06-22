/**

 * Complétion globale du dossier (exercice actif) — alignée sur le dashboard legacy (dashboard.js).

 */

import {

  getExercicesHubSnapshot,

  readExerciceJuridiqueHub,

  readExerciceSocialHub,

  readExerciceFiscalHub,

} from './storageKeys';

import {

  juridiqueCompletenessDetails,

  fiscalCompletenessDetails,

  computeSocialCompletenessPercentAligned,

} from './legacyAlignedCompletion';



export {

  juridiqueCompletenessDetails,

  fiscalCompletenessDetails,

} from './legacyAlignedCompletion';



export function emptyFiscalDraft() {

  return {

    numeroTVA: '',

    regimeFiscal: '',

    typeImpot: '',

    categorieRevenu: '',

    regimeTVA: '',

    assietteTVA: '',

    jourDepotTVA: '',

    centreImpots: '',

    commentaireFiscal: '',

    observationsFiscal: '',

  };

}



export function mergeFiscalDraftFromRaw(raw) {

  const base = emptyFiscalDraft();

  if (!raw || typeof raw !== 'object') return base;

  for (const k of Object.keys(base)) {

    const v = raw[k];

    base[k] = v === undefined || v === null ? '' : String(v);

  }

  return base;

}



/**

 * @param {string} userId

 * @param {string} societeCode code interne société

 * @param {{ exercices?: unknown[], activeId?: string|null }} [hubSnapshot] snapshot déjà lu (évite double lecture)

 * @param {{ exerciceId?: string|null }} [options] si `exerciceId` est un id valide dans le hub, la complétion est calculée pour cet exercice (vue Actions)

 */

export function computeHubGlobalCompletionBreakdown(userId, societeCode, hubSnapshot = null, options = undefined) {

  const hub = hubSnapshot || getExercicesHubSnapshot(userId, societeCode);

  const exercises = hub.exercices || [];

  let effectiveId = hub.activeId;

  if (options && options.exerciceId != null && String(options.exerciceId).trim()) {

    const want = String(options.exerciceId).trim();

    if (exercises.some((e) => e && String(e.id) === want)) {

      effectiveId = want;

    }

  }



  if (!effectiveId) {

    return {

      globalPct: 0,

      jurPct: 0,

      fisPct: 0,

      socPct: null,

      jurChecks: [],

      fisChecks: [],

      jurCore: null,

      fiscalMerged: null,

      gestionSalariesLabel: '',

      gestionSalariesRaw: '',

      socialRaw: null,

      socSuccess: false,

      exerciceSnapshot: null,

      hubExercices: exercises,

      activeId: null,

    };

  }



  const jur = readExerciceJuridiqueHub(userId, societeCode, effectiveId);

  const jurCore = jur.success && jur.core ? jur.core : null;

  const jurD = juridiqueCompletenessDetails(jurCore);



  let fisD = { pct: 0, checks: [] };

  let fiscalMerged = null;

  const fisR = readExerciceFiscalHub(userId, societeCode, effectiveId);

  if (fisR.success && fisR.fiscal) {

    fiscalMerged = mergeFiscalDraftFromRaw(fisR.fiscal);

    fisD = fiscalCompletenessDetails(fiscalMerged);

  }



  const socR = readExerciceSocialHub(userId, societeCode, effectiveId);

  let socPct = null;

  let gestionSalariesLabel = '';

  /** Valeur brute hub (affichage / détail social). */

  let gestionSalariesRaw = '';

  let socialRaw = null;

  let socSuccess = false;

  if (socR.success) {

    socSuccess = true;

    gestionSalariesRaw = socR.gestionSalaries;

    gestionSalariesLabel = String(socR.gestionSalaries || '').trim();

    socialRaw = socR.social;

    socPct = computeSocialCompletenessPercentAligned(socR.social, socR.gestionSalaries);

  }



  // Moyenne des rubriques « actives » : Social uniquement si gestion salariés = Oui (socPct !== null).

  const rubrics = [jurD.pct, fisD.pct];

  if (socPct !== null && Number.isFinite(socPct)) rubrics.push(socPct);

  const globalPct = rubrics.length

    ? Math.round(rubrics.reduce((a, b) => a + b, 0) / rubrics.length)

    : 0;



  return {

    globalPct,

    jurPct: jurD.pct,

    fisPct: fisD.pct,

    socPct,

    jurChecks: jurD.checks,

    fisChecks: fisD.checks,

    jurCore,

    fiscalMerged,

    gestionSalariesLabel,

    gestionSalariesRaw,

    socialRaw,

    socSuccess,

    exerciceSnapshot: jur.success ? jur.exerciceSnapshot : null,

    hubExercices: exercises,

    /** Exercice pour lequel les pourcentages ont été calculés (actif du hub ou override). */

    activeId: String(effectiveId),

  };

}


