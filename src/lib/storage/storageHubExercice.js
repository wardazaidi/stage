import { dispatchFinaxisDataSavedEvent } from '../finaxisEvents.js';
import { STORAGE_KEYS } from './storageConstants.js';
import { normalizeSiret, findSiretConflict } from './siretUtils.js';
import {
  hubExercisePeriodIsExactlyTwelveMonths,
  hubFindChronologicallyFirstExercice,
  hubSuggestTwelveMonthPeriodAfterExerciseEnd,
  hubSuggestTwelveMonthPeriodBeforeExerciseStart,
  hubSuggestTwelveMonthPeriodAfterExerciseEndSafe,
  hubSuggestTwelveMonthPeriodBeforeExerciseStartSafe,
} from './hubExercisePeriods.js';
import { getStored, setStored } from './storageLayer.js';
import { getAdminAccounts, persistAdminAccountsPayload } from './storageAdminAccounts.js';
import {
  defaultNdfCycleCommercial,
  mergeNdfCycleCommercial,
  normalizeHubNotesDeFraisToDocument,
  recalcNdfDocumentTotals,
} from '../ndfHubDocument.js';
import { formatDenominationSociale } from '../formatDenominationSociale.js';

const KEY = STORAGE_KEYS.ADMIN_ACCOUNTS;

function normSocCodeHub(v) {
  return String(v ?? '').trim().toLowerCase();
}

/**
 * Liste des exercices + id actif pour la société courante (données adminAccounts, format JSON).
 */
export function getExercicesHubSnapshot(adminId, societeCodeInterne) {
  if (!adminId || !societeCodeInterne) return { exercices: [], activeId: null };
  const want = normSocCodeHub(societeCodeInterne);
  try {
    const { administrateurs } = getAdminAccounts();
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !Array.isArray(admin.societes)) return { exercices: [], activeId: null };
    const soc = admin.societes.find((s) => {
      if (!s) return false;
      const c = normSocCodeHub(s.codeInterne ?? s.code_interne ?? '');
      return c === want;
    });
    if (!soc) return { exercices: [], activeId: null };
    const raw = Array.isArray(soc.exercices) ? soc.exercices : [];
    const seen = new Set();
    const exercices = raw.filter((ex) => {
      if (!ex || !ex.id || seen.has(ex.id)) return false;
      seen.add(ex.id);
      return true;
    });
    let activeId = soc.exerciceActifId || (exercices[0] && exercices[0].id) || null;
    if (activeId && !exercices.some((ex) => ex.id === activeId)) {
      activeId = exercices[0] && exercices[0].id ? exercices[0].id : null;
    }
    return { exercices, activeId };
  } catch (_) {
    return { exercices: [], activeId: null };
  }
}

/** Code exercice type EX202512 (aligné dataManager.Exercice.genererCodeExercice). */
function hubCodeExerciceFromDateFin(dateFinIso) {
  const str = String(dateFinIso || '').trim();
  const match = str.match(/^(\d{4})-(\d{2})/);
  if (match) return `EX${match[1]}${match[2]}`;
  try {
    const d = new Date(str);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      return `EX${y}${m}`;
    }
  } catch (_) {}
  const y = new Date().getFullYear();
  return `EX${y}12`;
}

/**
 * Si la société n’a aucun exercice (ex. créée depuis React), crée un exercice civil de l’année en cours
 * et le définit comme actif — indispensable pour la vue Informations juridiques et le legacy.
 */
export function ensureDefaultExerciceForSocieteHub(adminId, societeCodeInterne) {
  if (!adminId || !societeCodeInterne) return { success: false, error: 'Paramètres invalides', created: false };
  const want = normSocCodeHub(societeCodeInterne);
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const idxAdmin = administrateurs.findIndex((a) => a && a.id === adminId);
    if (idxAdmin < 0) return { success: false, error: 'Administrateur introuvable', created: false };
    const admin = administrateurs[idxAdmin];
    if (!Array.isArray(admin.societes)) return { success: false, error: 'Aucune société', created: false };
    const idxSoc = admin.societes.findIndex((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (idxSoc < 0) return { success: false, error: 'Société introuvable', created: false };
    const soc = admin.societes[idxSoc];
    const raw = Array.isArray(soc.exercices) ? soc.exercices : [];
    const seen = new Set();
    const exercices = raw.filter((ex) => {
      if (!ex || !ex.id || seen.has(ex.id)) return false;
      seen.add(ex.id);
      return true;
    });
    if (exercices.length > 0) {
      return { success: true, created: false };
    }

    const year = new Date().getFullYear();
    const dateDebut = `${year}-01-01`;
    const dateFin = `${year}-12-31`;
    const exId = `ex_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    const codeExercice = hubCodeExerciceFromDateFin(dateFin);
    const rs = String(soc.raisonSociale ?? soc.raison_sociale ?? '').trim().toUpperCase();
    const fj = String(soc.formeJuridique ?? soc.forme_juridique ?? '').trim();
    const siretNorm = normalizeSiret(soc.siret ?? soc.SIRET ?? '');
    const newEx = {
      id: exId,
      dateDebut,
      dateFin,
      codeExercice,
      statut: 'en_cours',
      dateCreation: new Date().toISOString(),
      juridique: {
        raisonSociale: rs,
        formeJuridique: fj,
        siret: siretNorm || String(soc.siret ?? '').trim(),
        capitalSocial: 0,
        numeroRCS: siretNorm.length >= 9 ? siretNorm.slice(0, 9) : '',
        associes: [],
        nombreAssocies: 0,
        dureeSociete: 99,
      },
      social: {},
      fiscal: {},
    };
    soc.exercices = [newEx];
    soc.exerciceActifId = exId;

    const payload = Object.assign({}, rawData, {
      administrateurs,
      comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
        ? rawData.comptesEtablissement
        : [],
    });
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true, created: true, exerciceId: exId };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur', created: false };
  }
}

/**
 * Définit l’exercice actif sur la société (persistance adminAccounts), sans passer par dataManager.
 */
export function setSocieteExerciceActifId(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId).trim();
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !Array.isArray(admin.societes)) {
      return { success: false, error: 'Administrateur introuvable' };
    }
    const soc = admin.societes.find((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (!soc) return { success: false, error: 'Société introuvable' };
    const list = Array.isArray(soc.exercices) ? soc.exercices : [];
    if (!list.some((ex) => ex && ex.id === exId)) {
      return { success: false, error: 'Exercice invalide' };
    }
    soc.exerciceActifId = exId;
    const payload = Object.assign({}, rawData, {
      administrateurs,
      comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
        ? rawData.comptesEtablissement
        : [],
    });
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

function hubNormalizeStatutExercice(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'cloture' || s === 'clos' || s === 'fermé' || s === 'ferme') return 'cloture';
  return 'en_cours';
}

function hubBlankJuridiqueForNewExercice(soc, lastEx) {
  const rs = String(soc?.raisonSociale ?? soc?.raison_sociale ?? '').trim().toUpperCase();
  const fj = String(soc?.formeJuridique ?? soc?.forme_juridique ?? '').trim();
  const siretNorm = normalizeSiret(soc?.siret ?? soc?.SIRET ?? '');
  let raisonSociale = rs;
  let siret = siretNorm || String(soc?.siret ?? '').trim();
  let formeJuridique = fj;
  if (lastEx?.juridique && typeof lastEx.juridique === 'object') {
    const lj = lastEx.juridique;
    if (lj.raisonSociale) raisonSociale = String(lj.raisonSociale).trim().toUpperCase();
    if (lj.siret) siret = normalizeSiret(lj.siret) || siret;
    const fjL = String(lj.formeJuridique ?? lj.forme_juridique ?? '').trim();
    if (fjL) formeJuridique = fjL;
  }
  const sn = normalizeSiret(siret);
  return {
    raisonSociale,
    formeJuridique,
    siret: sn || String(siret).trim(),
    capitalSocial: 0,
    numeroRCS: sn.length >= 9 ? sn.slice(0, 9) : '',
    associes: [],
    nombreAssocies: 0,
    dureeSociete: 99,
  };
}

/**
 * Crée un exercice (pas de chevauchement ; 1er exercice = année civile courante par défaut ; tout ajout lorsqu’il existe déjà au moins un exercice = exactement 12 mois civils).
 * @param {{ dateDebut?: string, dateFin?: string, copyFromExerciceId?: string|null, setActive?: boolean }} opts
 */
export function createExerciceHub(adminId, societeCodeInterne, opts = {}) {
  if (!adminId || !societeCodeInterne) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const want = normSocCodeHub(societeCodeInterne);
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !Array.isArray(admin.societes)) {
      return { success: false, error: 'Administrateur introuvable' };
    }
    const soc = admin.societes.find((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (!soc) return { success: false, error: 'Société introuvable' };

    const list = Array.isArray(soc.exercices) ? [...soc.exercices] : [];
    const seen = new Set();
    const cleanList = list.filter((ex) => {
      if (!ex || !ex.id || seen.has(ex.id)) return false;
      seen.add(ex.id);
      return true;
    });

    let dateDebut = String(opts.dateDebut || '').trim();
    let dateFin = String(opts.dateFin || '').trim();
    const copyFrom = opts.copyFromExerciceId != null ? String(opts.copyFromExerciceId).trim() : '';

    if (cleanList.length === 0 && copyFrom) {
      return { success: false, error: 'Duplication impossible : créez d’abord un premier exercice.' };
    }

    if (cleanList.length === 0) {
      const y = new Date().getFullYear();
      dateDebut = `${y}-01-01`;
      dateFin = `${y}-12-31`;
    } else {
      if (!dateDebut || !dateFin) {
        return { success: false, error: 'Indiquez une date de début et une date de fin.' };
      }
      const ov = hubFindOverlappingExercice(cleanList, dateDebut, dateFin, null);
      if (ov) {
        const code = ov.codeExercice || ov.id;
        return {
          success: false,
          error: `Période incompatible : chevauchement avec l’exercice ${code}.`,
        };
      }
      if (!hubExercisePeriodIsExactlyTwelveMonths(dateDebut, dateFin)) {
        return {
          success: false,
          error:
            'Durée invalide : à partir du deuxième exercice, la période doit couvrir exactement 12 mois (de la date de début à la veille du même jour l’année suivante).',
        };
      }
    }

    const exId = `ex_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
    let newEx;

    if (copyFrom) {
      const src = cleanList.find((e) => e && String(e.id) === copyFrom);
      if (!src) return { success: false, error: 'Exercice source introuvable.' };
      newEx = JSON.parse(JSON.stringify(src));
      newEx.id = exId;
      newEx.dateDebut = dateDebut;
      newEx.dateFin = dateFin;
      newEx.codeExercice = hubCodeExerciceFromDateFin(dateFin);
      newEx.statut = 'en_cours';
      newEx.dateCreation = new Date().toISOString();
    } else {
      const last = cleanList.length > 0 ? cleanList[cleanList.length - 1] : null;
      newEx = {
        id: exId,
        dateDebut,
        dateFin,
        codeExercice: hubCodeExerciceFromDateFin(dateFin),
        statut: 'en_cours',
        dateCreation: new Date().toISOString(),
        juridique: hubBlankJuridiqueForNewExercice(soc, last),
        social: {},
        fiscal: {},
      };
    }

    soc.exercices = [...cleanList, newEx];
    const setActive = opts.setActive === true;
    if (cleanList.length === 0 || setActive) {
      soc.exerciceActifId = exId;
    }

    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true, exerciceId: exId };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

/**
 * Met à jour les métadonnées d’un exercice (dates, code, statut). Recalcule le code depuis la date de fin si besoin.
 */
export function updateExerciceMetaHub(adminId, societeCodeInterne, exerciceId, patch = {}) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId).trim();
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !Array.isArray(admin.societes)) {
      return { success: false, error: 'Administrateur introuvable' };
    }
    const soc = admin.societes.find((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (!soc) return { success: false, error: 'Société introuvable' };
    const list = Array.isArray(soc.exercices) ? soc.exercices : [];
    const idx = list.findIndex((e) => e && String(e.id) === exId);
    if (idx < 0) return { success: false, error: 'Exercice introuvable' };
    const ex = list[idx];

    const prevDebut = String(ex.dateDebut || '').split('T')[0];
    const prevFin = String(ex.dateFin || '').split('T')[0];
    const nextDebut =
      patch.dateDebut != null ? String(patch.dateDebut).trim().split('T')[0] : prevDebut;
    const nextFin = patch.dateFin != null ? String(patch.dateFin).trim().split('T')[0] : prevFin;
    const datesChanged = nextDebut !== prevDebut || nextFin !== prevFin;

    if (datesChanged && hubFindOverlappingExercice(list, nextDebut, nextFin, exId)) {
      const ov = hubFindOverlappingExercice(list, nextDebut, nextFin, exId);
      const code = ov?.codeExercice || ov?.id;
      return { success: false, error: `Chevauchement avec l’exercice ${code}.` };
    }

    const firstChrono = hubFindChronologicallyFirstExercice(list);
    const isPremierChrono = firstChrono && String(firstChrono.id) === exId;
    if (
      datesChanged &&
      !isPremierChrono &&
      !hubExercisePeriodIsExactlyTwelveMonths(nextDebut, nextFin)
    ) {
      return {
        success: false,
        error:
          'Durée réservée au premier exercice : les autres doivent couvrir exactement 12 mois (de la date de début à la veille du même jour l’année suivante).',
      };
    }

    ex.dateDebut = nextDebut;
    ex.dateFin = nextFin;
    if (patch.statut != null) {
      ex.statut = hubNormalizeStatutExercice(patch.statut);
    }
    if (patch.codeExercice != null && String(patch.codeExercice).trim() !== '') {
      ex.codeExercice = String(patch.codeExercice).trim();
    } else if (datesChanged) {
      ex.codeExercice = hubCodeExerciceFromDateFin(nextFin);
    }

    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

/**
 * Supprime un exercice (interdit s’il ne reste qu’un exercice).
 */
export function deleteExerciceHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId).trim();
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !Array.isArray(admin.societes)) {
      return { success: false, error: 'Administrateur introuvable' };
    }
    const soc = admin.societes.find((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (!soc) return { success: false, error: 'Société introuvable' };
    const list = Array.isArray(soc.exercices) ? soc.exercices : [];
    const uniq = list.filter((e, i, a) => e && e.id && a.findIndex((x) => x?.id === e.id) === i);
    if (uniq.length <= 1) {
      return { success: false, error: 'Impossible de supprimer le dernier exercice.' };
    }
    const next = uniq.filter((e) => String(e.id) !== exId);
    if (next.length === uniq.length) return { success: false, error: 'Exercice introuvable.' };
    soc.exercices = next;
    if (String(soc.exerciceActifId || '') === exId) {
      soc.exerciceActifId = next[0] && next[0].id ? next[0].id : null;
    }
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

/**
 * Lecture des associés (exercice.juridique.associes) depuis adminAccounts JSON.
 */
export function readExerciceJuridiqueAssocies(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId).trim();
  try {
    const { administrateurs } = getAdminAccounts();
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !Array.isArray(admin.societes)) {
      return { success: false, error: 'Administrateur introuvable' };
    }
    const soc = admin.societes.find((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (!soc) return { success: false, error: 'Société introuvable' };
    const list = Array.isArray(soc.exercices) ? soc.exercices : [];
    const ex = list.find((e) => e && String(e.id) === exId);
    if (!ex) return { success: false, error: 'Exercice introuvable' };
    const jur =
      ex.juridique && typeof ex.juridique === 'object'
        ? ex.juridique
        : {};
    const associes = hubReadAssocies(ex, jur, soc);
    const nombreAssocies =
      jur.nombreAssocies != null ? jur.nombreAssocies : associes.length;
    const siretPrincipal = normalizeSiret(jur.siret || soc.siret || '');
    return {
      success: true,
      associes,
      nombreAssocies,
      siretPrincipal,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

function enrichMoralesSiretPrincipal(associes, siretDigits) {
  if (!siretDigits || siretDigits.length !== 14 || siretDigits === '00000000000000') {
    return associes;
  }
  return associes.map((row) => {
    const o = row && typeof row === 'object' ? { ...row } : {};
    if ((o.typeAssocie || 'physique') !== 'morale') return o;
    const cur = normalizeSiret(o.societeSIRET || '');
    if (cur.length === 14) return o;
    o.societeSIRET = siretDigits;
    return o;
  });
}

/**
 * Met à jour juridique.associes (+ nombreAssocies) pour un exercice (persistance adminAccounts).
 * Compatible avec le rechargement dataManager dans l’iframe legacy.
 */
export function persistExerciceJuridiqueAssocies(
  adminId,
  societeCodeInterne,
  exerciceId,
  associesInput,
  options = {}
) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const applySiretMorales = options.applySiretMorales !== false;
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId).trim();
  let serialized = [];
  try {
    serialized = JSON.parse(
      JSON.stringify(Array.isArray(associesInput) ? associesInput : [])
    );
  } catch {
    return { success: false, error: 'Données associés invalides' };
  }

  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const idxAdmin = administrateurs.findIndex((a) => a && a.id === adminId);
    if (idxAdmin < 0) return { success: false, error: 'Administrateur introuvable' };
    const admin = administrateurs[idxAdmin];
    if (!Array.isArray(admin.societes)) {
      return { success: false, error: 'Aucune société sur ce compte' };
    }
    const idxSoc = admin.societes.findIndex((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (idxSoc < 0) return { success: false, error: 'Société introuvable' };
    const soc = admin.societes[idxSoc];
    if (!Array.isArray(soc.exercices)) soc.exercices = [];
    const idxEx = soc.exercices.findIndex((e) => e && String(e.id) === exId);
    if (idxEx < 0) return { success: false, error: 'Exercice introuvable' };
    const ex = soc.exercices[idxEx];

    if (!ex.juridique || typeof ex.juridique !== 'object') {
      ex.juridique = {
        raisonSociale: String(soc.raisonSociale || '').trim().toUpperCase(),
        formeJuridique: String(soc.formeJuridique ?? soc.forme_juridique ?? '').trim(),
        siret: soc.siret || '',
        associes: [],
        nombreAssocies: 0,
      };
    } else {
      if (!ex.juridique.raisonSociale && soc.raisonSociale) {
        ex.juridique.raisonSociale = String(soc.raisonSociale).trim().toUpperCase();
      }
      if (!ex.juridique.siret && soc.siret) ex.juridique.siret = soc.siret;
      const fjSoc = String(soc.formeJuridique ?? soc.forme_juridique ?? '').trim();
      if (fjSoc && !String(ex.juridique.formeJuridique ?? ex.juridique.forme_juridique ?? '').trim()) {
        ex.juridique.formeJuridique = fjSoc;
      }
    }

    const principal = normalizeSiret(ex.juridique.siret || soc.siret || '');
    let nextAssocies = serialized;
    if (applySiretMorales) {
      nextAssocies = enrichMoralesSiretPrincipal(serialized, principal);
    }

    ex.juridique.associes = nextAssocies;
    const nMerged = Math.max(
      ex.juridique.nombreAssocies != null ? ex.juridique.nombreAssocies : 0,
      nextAssocies.length
    );
    ex.juridique.nombreAssocies =
      options.nombreAssocies != null ? options.nombreAssocies : nMerged;

    const payload = Object.assign({}, rawData, {
      administrateurs,
      comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
        ? rawData.comptesEtablissement
        : [],
    });
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

function computeDateFinSocieteISO(dateCreationStr, dureeYears) {
  const duree = parseInt(dureeYears, 10);
  if (!dateCreationStr || !duree || Number.isNaN(duree)) return '';
  try {
    const d = new Date(String(dateCreationStr).split('T')[0]);
    if (Number.isNaN(d.getTime())) return '';
    const fin = new Date(d);
    fin.setFullYear(fin.getFullYear() + duree);
    return fin.toISOString().split('T')[0];
  } catch (_) {
    return '';
  }
}

/** Clés déjà gérées par persistExerciceJuridiqueHub ou réservées (pas fusion « champs perso »). */
const JURIDIQUE_HUB_MERGE_SKIP = new Set([
  'raisonSociale',
  'formeJuridique',
  'capitalSocial',
  'siret',
  'adresse',
  'codePostal',
  'ville',
  'dateCreation',
  'objetSocial',
  'dureeSociete',
  'dateCloture',
  'gestionSalaries',
  'numeroRCS',
  'dateFinSociete',
  'associes',
  'nombreAssocies',
  'vehicules',
  'vehiculeUtilisateur',
]);

/**
 * Lecture des champs « informations juridiques » (exercice.juridique) pour l’UI React.
 */
export function readExerciceJuridiqueHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId).trim();
  try {
    const { administrateurs } = getAdminAccounts();
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !Array.isArray(admin.societes)) {
      return { success: false, error: 'Administrateur introuvable' };
    }
    const soc = admin.societes.find((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (!soc) return { success: false, error: 'Société introuvable' };
    const list = Array.isArray(soc.exercices) ? soc.exercices : [];
    const ex = list.find((e) => e && String(e.id) === exId);
    if (!ex) return { success: false, error: 'Exercice introuvable' };
    const jur =
      ex.juridique && typeof ex.juridique === 'object'
        ? ex.juridique
        : {};
    const siretSoc = normalizeSiret(soc.siret || '');
    const siretJur = normalizeSiret(jur.siret || '');
    const siret = siretJur || siretSoc || '';
    const core = {
      raisonSociale: formatDenominationSociale(jur.raisonSociale || soc.raisonSociale || ''),
      formeJuridique: String(jur.formeJuridique || soc.formeJuridique || '').trim(),
      capitalSocial:
        jur.capitalSocial !== undefined && jur.capitalSocial !== null
          ? jur.capitalSocial
          : '',
      siret,
      adresse: String(jur.adresse || '').trim(),
      codePostal: String(jur.codePostal || '').trim(),
      ville: String(jur.ville || '').trim(),
      dateCreation: String(jur.dateCreation || '').trim(),
      numeroRCS: String(jur.numeroRCS || '').trim(),
      objetSocial: String(jur.objetSocial || '').trim(),
      dureeSociete:
        jur.dureeSociete !== undefined && jur.dureeSociete !== null
          ? jur.dureeSociete
          : 99,
      dateCloture: String(jur.dateCloture || '').trim(),
      dateFinSociete: String(jur.dateFinSociete || '').trim(),
      gestionSalaries: String(jur.gestionSalaries || '').trim(),
    };
    return {
      success: true,
      core,
      jurRaw: { ...jur },
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

/**
 * Enregistre les champs juridiques principaux (sans toucher aux tableaux métier : associés, véhicules, etc.).
 * Recalcule RCS (9 premiers chiffres du SIRET) et date de fin de société. Synchronise raison sociale / SIRET sur la société.
 */
export function persistExerciceJuridiqueHub(adminId, societeCodeInterne, exerciceId, coreInput) {
  if (!adminId || !societeCodeInterne || !exerciceId || !coreInput || typeof coreInput !== 'object') {
    return { success: false, error: 'Paramètres invalides' };
  }
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId).trim();
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const idxAdmin = administrateurs.findIndex((a) => a && a.id === adminId);
    if (idxAdmin < 0) return { success: false, error: 'Administrateur introuvable' };
    const admin = administrateurs[idxAdmin];
    if (!Array.isArray(admin.societes)) {
      return { success: false, error: 'Aucune société sur ce compte' };
    }
    const idxSoc = admin.societes.findIndex((s) => {
      if (!s) return false;
      return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
    });
    if (idxSoc < 0) return { success: false, error: 'Société introuvable' };
    const soc = admin.societes[idxSoc];
    if (!Array.isArray(soc.exercices)) soc.exercices = [];
    const idxEx = soc.exercices.findIndex((e) => e && String(e.id) === exId);
    if (idxEx < 0) return { success: false, error: 'Exercice introuvable' };
    const ex = soc.exercices[idxEx];

    if (!ex.juridique || typeof ex.juridique !== 'object') {
      ex.juridique = {
        raisonSociale: String(soc.raisonSociale || '').trim().toUpperCase(),
        formeJuridique: String(soc.formeJuridique ?? soc.forme_juridique ?? '').trim(),
        siret: soc.siret || '',
        associes: [],
        nombreAssocies: 0,
      };
    } else {
      const fjSoc = String(soc.formeJuridique ?? soc.forme_juridique ?? '').trim();
      if (
        fjSoc
        && !String(ex.juridique.formeJuridique ?? ex.juridique.forme_juridique ?? '').trim()
      ) {
        ex.juridique.formeJuridique = fjSoc;
      }
    }

    const jur = ex.juridique;
    const preservedAssocies = Array.isArray(jur.associes) ? jur.associes : [];

    const rs = String(coreInput.raisonSociale ?? '').trim().toUpperCase();
    if (rs) jur.raisonSociale = rs;
    if (coreInput.formeJuridique != null) {
      jur.formeJuridique = String(coreInput.formeJuridique).trim();
      soc.formeJuridique = jur.formeJuridique;
      const fjAll = jur.formeJuridique;
      if (Array.isArray(soc.exercices)) {
        for (const exO of soc.exercices) {
          if (!exO?.juridique || typeof exO.juridique !== 'object') continue;
          exO.juridique.formeJuridique = fjAll;
        }
      }
    }
    if (coreInput.capitalSocial !== undefined && coreInput.capitalSocial !== null) {
      const cap = parseFloat(coreInput.capitalSocial, 10);
      jur.capitalSocial = Number.isFinite(cap) ? cap : 0;
    }
    const siretNorm = normalizeSiret(coreInput.siret ?? jur.siret ?? soc.siret ?? '');
    if (siretNorm && siretNorm.length !== 14) {
      return { success: false, error: 'Le SIRET doit comporter exactement 14 chiffres' };
    }
    if (siretNorm === '00000000000000') {
      return { success: false, error: 'SIRET invalide' };
    }
    if (siretNorm) {
      jur.siret = siretNorm;
      soc.siret = siretNorm;
    }
    if (coreInput.adresse != null) jur.adresse = String(coreInput.adresse).trim();
    if (coreInput.codePostal != null) jur.codePostal = String(coreInput.codePostal).trim();
    if (coreInput.ville != null) jur.ville = String(coreInput.ville).trim();
    if (coreInput.dateCreation != null) jur.dateCreation = String(coreInput.dateCreation).trim();
    if (coreInput.objetSocial != null) jur.objetSocial = String(coreInput.objetSocial).trim();
    if (coreInput.dureeSociete !== undefined && coreInput.dureeSociete !== '') {
      const du = parseInt(coreInput.dureeSociete, 10);
      jur.dureeSociete = Number.isFinite(du) ? Math.min(99, Math.max(1, du)) : 99;
    }
    if (coreInput.dateCloture != null) jur.dateCloture = String(coreInput.dateCloture).trim();
    if (coreInput.gestionSalaries != null) {
      jur.gestionSalaries = String(coreInput.gestionSalaries).trim();
    }

    jur.numeroRCS = siretNorm.length >= 9 ? siretNorm.slice(0, 9) : '';
    jur.dateFinSociete = computeDateFinSocieteISO(jur.dateCreation, jur.dureeSociete);

    jur.associes = preservedAssocies;

    for (const k of Object.keys(coreInput)) {
      if (JURIDIQUE_HUB_MERGE_SKIP.has(k)) continue;
      const v = coreInput[k];
      if (v !== undefined) jur[k] = v;
    }

    if (rs) soc.raisonSociale = rs;

    const payload = Object.assign({}, rawData, {
      administrateurs,
      comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
        ? rawData.comptesEtablissement
        : [],
    });
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

export function locateExerciceForHub(adminId, societeCodeInterne, exerciceId) {
  const want = normSocCodeHub(societeCodeInterne);
  const exId = String(exerciceId || '').trim();
  const rawData = getStored(KEY) || {};
  const administrateurs = Array.isArray(rawData.administrateurs)
    ? rawData.administrateurs
    : Array.isArray(rawData)
      ? rawData
      : [];
  const idxAdmin = administrateurs.findIndex((a) => a && a.id === adminId);
  if (idxAdmin < 0) return { error: 'Administrateur introuvable' };
  const adm = administrateurs[idxAdmin];
  if (!Array.isArray(adm.societes)) return { error: 'Aucune société sur ce compte' };
  const idxSoc = adm.societes.findIndex((s) => {
    if (!s) return false;
    return normSocCodeHub(s.codeInterne ?? s.code_interne ?? '') === want;
  });
  if (idxSoc < 0) return { error: 'Société introuvable' };
  const soc = adm.societes[idxSoc];
  if (!Array.isArray(soc.exercices)) soc.exercices = [];
  const idxEx = soc.exercices.findIndex((e) => e && String(e.id) === exId);
  if (idxEx < 0) return { error: 'Exercice introuvable' };
  const ex = soc.exercices[idxEx];
  return {
    rawData,
    administrateurs,
    adm,
    soc,
    ex,
    payload: () =>
      Object.assign({}, rawData, {
        administrateurs,
        comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
          ? rawData.comptesEtablissement
          : [],
      }),
  };
}

/**
 * Applique une mutation sur `exercice.juridique` (référence live dans adminAccounts) puis persiste.
 * Utilisé notamment par la vue React « Imports en attente » (files `*EnAttente`).
 */
export function mutateExerciceJuridiqueHub(adminId, societeCodeInterne, exerciceId, mutator) {
  if (typeof mutator !== 'function') {
    return { success: false, error: 'Mutator invalide' };
  }
  const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
  if (loc.error) return { success: false, error: loc.error };
  if (!loc.ex.juridique || typeof loc.ex.juridique !== 'object') {
    loc.ex.juridique = {
      raisonSociale: String(loc.soc.raisonSociale || '').trim().toUpperCase(),
      formeJuridique: String(loc.soc.formeJuridique ?? loc.soc.forme_juridique ?? '').trim(),
      siret: loc.soc.siret || '',
      associes: [],
      nombreAssocies: 0,
      associesEnAttente: [],
      etablissementsSecondaires: [],
      etablissementsEnAttente: [],
      participations: [],
      participationsEnAttente: [],
      utilisateursEnAttente: [],
    };
  }
  try {
    mutator(loc.ex.juridique);
    persistAdminAccountsPayload(loc.rawData, loc.administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e?.message || 'Erreur mutation juridique' };
  }
}

/* ── Véhicules (exercice.juridique.vehicules + synchro vehiculeUtilisateur / champs associés) ── */

function genererCodeInterneVehicule() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 50; i += 1) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

function normalizeVehiclePlain(v) {
  if (!v || typeof v !== 'object') return null;
  const proprietaireAssocieCodeInterne =
    v.proprietaireAssocieCodeInterne != null && String(v.proprietaireAssocieCodeInterne).trim() !== ''
      ? String(v.proprietaireAssocieCodeInterne).trim()
      : null;
  let codeInterne = String(v.codeInterne || '').trim();
  if (!codeInterne) codeInterne = genererCodeInterneVehicule();
  return {
    codeInterne,
    immatriculation: String(v.immatriculation || v.immatriculationVehicule || '').trim(),
    marque: String(v.marque || v.marqueVehicule || '').trim(),
    modele: String(v.modele || v.modeleVehicule || '').trim(),
    typeVehicule: String(v.typeVehicule || '').trim(),
    energieVehicule: String(v.energieVehicule || '').trim(),
    dateAchatVehicule: String(v.dateAchatVehicule || '').trim(),
    kilometrageVehicule: parseInt(v.kilometrageVehicule, 10) || 0,
    proprietaireVehicule: String(v.proprietaireVehicule || '').trim(),
    usageProPourcent: parseInt(v.usageProPourcent, 10) || 0,
    puissanceFiscaleCV: parseInt(v.puissanceFiscaleCV, 10) || 0,
    dateDebutRemboursementFraisKm: String(v.dateDebutRemboursementFraisKm || '').trim(),
    proprietaireAssocieCodeInterne,
  };
}

function buildVehiculesListeFromJur(jur, associes) {
  const jurV = Array.isArray(jur.vehicules) ? jur.vehicules : [];
  if (jurV.length > 0) {
    return jurV.map(normalizeVehiclePlain).filter(Boolean);
  }
  const out = [];
  const vu = jur.vehiculeUtilisateur && typeof jur.vehiculeUtilisateur === 'object' ? jur.vehiculeUtilisateur : null;
  if (
    vu
    && (vu.marque || vu.marqueVehicule || vu.modele || vu.modeleVehicule || vu.immatriculation || vu.immatriculationVehicule)
  ) {
    out.push(
      normalizeVehiclePlain({
        immatriculation: vu.immatriculation || vu.immatriculationVehicule,
        marque: vu.marque || vu.marqueVehicule,
        modele: vu.modele || vu.modeleVehicule,
        typeVehicule: vu.typeVehicule,
        energieVehicule: vu.energieVehicule,
        dateAchatVehicule: vu.dateAchatVehicule,
        kilometrageVehicule: vu.kilometrageVehicule,
        proprietaireVehicule: vu.proprietaireVehicule,
        usageProPourcent: vu.usageProPourcent,
        puissanceFiscaleCV: vu.puissanceFiscaleCV,
        dateDebutRemboursementFraisKm: vu.dateDebutRemboursementFraisKm,
        proprietaireAssocieCodeInterne: null,
      })
    );
  }
  const associesArr = Array.isArray(associes) ? associes : [];
  for (const a of associesArr) {
    if (!a || String(a.utiliseVehicule || '').trim() !== 'Oui') continue;
    if (!a.marqueVehicule && !a.modeleVehicule && !a.immatriculationVehicule) continue;
    out.push(
      normalizeVehiclePlain({
        immatriculation: a.immatriculationVehicule,
        marque: a.marqueVehicule,
        modele: a.modeleVehicule,
        typeVehicule: a.typeVehicule,
        energieVehicule: a.energieVehicule,
        dateAchatVehicule: a.dateAchatVehicule,
        kilometrageVehicule: a.kilometrageVehicule,
        proprietaireVehicule: a.proprietaireVehicule,
        usageProPourcent: a.usageProPourcent,
        puissanceFiscaleCV: a.puissanceFiscaleCV,
        dateDebutRemboursementFraisKm: a.dateDebutRemboursementFraisKm,
        proprietaireAssocieCodeInterne: a.codeInterne,
      })
    );
  }
  return out;
}

function listeVehiculesAvecProprio(vehicules, associes) {
  const associesArr = Array.isArray(associes) ? associes : [];
  const out = [];
  for (const v of vehicules) {
    if (!v) continue;
    const isDirigeant = v.proprietaireAssocieCodeInterne == null || v.proprietaireAssocieCodeInterne === '';
    let prenom = '';
    let nom = '';
    if (!isDirigeant) {
      const associe = associesArr.find(
        (a) => a && String(a.codeInterne) === String(v.proprietaireAssocieCodeInterne)
      );
      if (associe) {
        prenom = associe.prenom || '';
        nom = associe.nom || '';
      }
    }
    out.push({ vehicle: v, isDirigeant, prenom, nom });
  }
  return out;
}

function clearAssocieVehiculeFields(a) {
  if (!a || typeof a !== 'object') return a;
  return {
    ...a,
    utiliseVehicule: 'Non',
    typeVehicule: '',
    marqueVehicule: '',
    modeleVehicule: '',
    immatriculationVehicule: '',
    energieVehicule: '',
    dateAchatVehicule: '',
    kilometrageVehicule: 0,
    proprietaireVehicule: '',
    usageProPourcent: 0,
    puissanceFiscaleCV: 0,
    dateDebutRemboursementFraisKm: '',
  };
}

/**
 * Lecture du parc véhicules (juridique) pour l’UI React — même agrégation que le legacy (vehicules[], véhicule utilisateur, associés).
 */
export function readExerciceVehiculesHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      return {
        success: true,
        items: [],
        vehicules: [],
        associes: [],
        exerciceSnapshot: {
          id: ex.id,
          codeExercice: ex.codeExercice,
          dateDebut: ex.dateDebut,
          dateFin: ex.dateFin,
          statut: ex.statut,
        },
      };
    }
    const jur = ex.juridique;
    const associes = hubReadAssocies(ex, jur, soc);
    const vehicules = buildVehiculesListeFromJur(
      Object.assign({}, jur, { vehicules: hubReadVehicules(ex, jur, soc) }),
      associes
    );
    const items = listeVehiculesAvecProprio(vehicules, associes);
    return {
      success: true,
      items,
      vehicules,
      associes,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

/**
 * Enregistre juridique.vehicules et synchronise vehiculeUtilisateur + champs véhicule sur les associés (compatibilité legacy).
 */
export function persistExerciceJuridiqueVehicules(adminId, societeCodeInterne, exerciceId, vehiculesInput) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  let serialized = [];
  try {
    serialized = JSON.parse(JSON.stringify(Array.isArray(vehiculesInput) ? vehiculesInput : []));
  } catch {
    return { success: false, error: 'Données véhicules invalides' };
  }

  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, payload } = loc;

    if (!ex.juridique || typeof ex.juridique !== 'object') {
      ex.juridique = {
        raisonSociale: '',
        formeJuridique: '',
        siret: '',
        associes: [],
        nombreAssocies: 0,
      };
    }
    const jur = ex.juridique;
    const associes = Array.isArray(jur.associes) ? JSON.parse(JSON.stringify(jur.associes)) : [];

    const normalized = serialized
      .map((raw) => normalizeVehiclePlain(raw))
      .filter(Boolean);

    jur.vehicules = normalized.map((v) => ({
      codeInterne: v.codeInterne,
      immatriculation: v.immatriculation || '',
      marque: v.marque || '',
      modele: v.modele || '',
      typeVehicule: v.typeVehicule || '',
      energieVehicule: v.energieVehicule || '',
      dateAchatVehicule: v.dateAchatVehicule || '',
      kilometrageVehicule: parseInt(v.kilometrageVehicule, 10) || 0,
      proprietaireVehicule: v.proprietaireVehicule || '',
      usageProPourcent: parseInt(v.usageProPourcent, 10) || 0,
      puissanceFiscaleCV: parseInt(v.puissanceFiscaleCV, 10) || 0,
      dateDebutRemboursementFraisKm: v.dateDebutRemboursementFraisKm || '',
      proprietaireAssocieCodeInterne:
        v.proprietaireAssocieCodeInterne != null && String(v.proprietaireAssocieCodeInterne).trim() !== ''
          ? String(v.proprietaireAssocieCodeInterne).trim()
          : null,
      estProprietaireDirigeant:
        v.proprietaireAssocieCodeInterne == null || String(v.proprietaireAssocieCodeInterne).trim() === '',
    }));

    const dirigeantVeh = jur.vehicules.find((vv) => vv.proprietaireAssocieCodeInterne == null);
    if (dirigeantVeh && (dirigeantVeh.marque || dirigeantVeh.modele || dirigeantVeh.immatriculation)) {
      jur.vehiculeUtilisateur = {
        utiliseVehicule: 'Oui',
        typeVehicule: dirigeantVeh.typeVehicule,
        proprietaireVehicule: dirigeantVeh.proprietaireVehicule,
        usageProPourcent: dirigeantVeh.usageProPourcent,
        marqueVehicule: dirigeantVeh.marque,
        modeleVehicule: dirigeantVeh.modele,
        immatriculationVehicule: dirigeantVeh.immatriculation,
        puissanceFiscaleCV: dirigeantVeh.puissanceFiscaleCV,
        energieVehicule: dirigeantVeh.energieVehicule,
        dateAchatVehicule: dirigeantVeh.dateAchatVehicule,
        kilometrageVehicule: dirigeantVeh.kilometrageVehicule,
        dateDebutRemboursementFraisKm: dirigeantVeh.dateDebutRemboursementFraisKm || '',
      };
    } else {
      jur.vehiculeUtilisateur = null;
    }

    const assocCodeToFirstVehicle = new Map();
    for (const vv of jur.vehicules) {
      if (!vv.proprietaireAssocieCodeInterne) continue;
      const c = String(vv.proprietaireAssocieCodeInterne);
      if (!assocCodeToFirstVehicle.has(c)) assocCodeToFirstVehicle.set(c, vv);
    }

    const nextAssocies = associes.map((a) => {
      if (!a || typeof a !== 'object') return a;
      const code = String(a.codeInterne || '');
      const vv = assocCodeToFirstVehicle.get(code);
      if (vv) {
        return {
          ...a,
          utiliseVehicule: 'Oui',
          typeVehicule: vv.typeVehicule || '',
          marqueVehicule: vv.marque || '',
          modeleVehicule: vv.modele || '',
          immatriculationVehicule: vv.immatriculation || '',
          energieVehicule: vv.energieVehicule || '',
          dateAchatVehicule: vv.dateAchatVehicule || '',
          kilometrageVehicule: vv.kilometrageVehicule || 0,
          proprietaireVehicule: vv.proprietaireVehicule || '',
          usageProPourcent: vv.usageProPourcent || 0,
          puissanceFiscaleCV: vv.puissanceFiscaleCV || 0,
          dateDebutRemboursementFraisKm: vv.dateDebutRemboursementFraisKm || '',
        };
      }
      return clearAssocieVehiculeFields(a);
    });

    jur.associes = nextAssocies;
    jur.nombreAssocies = Math.max(
      jur.nombreAssocies != null ? jur.nombreAssocies : 0,
      nextAssocies.length
    );

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

/**
 * Lecture trajets kilométriques (exercice.juridique.trajetsParDate + fraisKmMoisVerrouilles).
 */
export function readExerciceFraisKmHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc } = loc;
    const jur = ex.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
    const trajPack = hubReadTrajetsKmPack(ex, jur, soc);
    const trajetsParDate = trajPack.trajetsParDate;
    const fraisKmMoisVerrouilles = Array.isArray(jur.fraisKmMoisVerrouilles)
      ? [...jur.fraisKmMoisVerrouilles]
      : [];
    const fraisKmMoisValides = Array.isArray(jur.fraisKmMoisValides) ? [...jur.fraisKmMoisValides] : [];
    const fraisKmDeclotureRequests = Array.isArray(jur.fraisKmDeclotureRequests)
      ? JSON.parse(JSON.stringify(jur.fraisKmDeclotureRequests))
      : [];
    const fraisKmDocumentsMois =
      jur.fraisKmDocumentsMois && typeof jur.fraisKmDocumentsMois === 'object'
        ? JSON.parse(JSON.stringify(jur.fraisKmDocumentsMois))
        : {};
    return {
      success: true,
      trajetsParDate,
      fraisKmMoisVerrouilles,
      fraisKmMoisValides,
      fraisKmDeclotureRequests,
      fraisKmDocumentsMois,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

/**
 * Enregistre trajets kilométriques, mois verrouillés (paiement), mois validés (saisie) et demandes de déclôture.
 * @param {object} [fraisKmMore] — si fourni : `fraisKmMoisValides`, `fraisKmDeclotureRequests` (sinon conservés depuis le stockage).
 */
export function persistExerciceJuridiqueFraisKmHub(
  adminId,
  societeCodeInterne,
  exerciceId,
  trajetsParDateInput,
  fraisKmMoisVerrouillesInput,
  fraisKmMore
) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  let trajetsParDate = {};
  let fraisKmMoisVerrouilles = [];
  try {
    trajetsParDate = JSON.parse(
      JSON.stringify(
        trajetsParDateInput && typeof trajetsParDateInput === 'object' ? trajetsParDateInput : {}
      )
    );
  } catch {
    return { success: false, error: 'Données trajets invalides' };
  }
  try {
    fraisKmMoisVerrouilles = JSON.parse(
      JSON.stringify(Array.isArray(fraisKmMoisVerrouillesInput) ? fraisKmMoisVerrouillesInput : [])
    );
  } catch {
    return { success: false, error: 'Données mois verrouillés invalides' };
  }

  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc, payload } = loc;

    if (!ex.juridique || typeof ex.juridique !== 'object') {
      ex.juridique = {
        raisonSociale: '',
        formeJuridique: '',
        siret: '',
        associes: [],
        nombreAssocies: 0,
      };
    }
    const jurPrev = ex.juridique;
    let prevValides = [];
    let prevDecl = [];
    let prevDocs = {};
    try {
      prevValides = Array.isArray(jurPrev.fraisKmMoisValides)
        ? JSON.parse(JSON.stringify(jurPrev.fraisKmMoisValides))
        : [];
      prevDecl = Array.isArray(jurPrev.fraisKmDeclotureRequests)
        ? JSON.parse(JSON.stringify(jurPrev.fraisKmDeclotureRequests))
        : [];
      prevDocs =
        jurPrev.fraisKmDocumentsMois && typeof jurPrev.fraisKmDocumentsMois === 'object'
          ? JSON.parse(JSON.stringify(jurPrev.fraisKmDocumentsMois))
          : {};
    } catch (_) {
      prevValides = [];
      prevDecl = [];
      prevDocs = {};
    }

    ex.juridique.trajetsParDate = trajetsParDate;
    ex.juridique.fraisKmMoisVerrouilles = fraisKmMoisVerrouilles;
    hubWriteTrajetsKmPack(
      soc,
      ex.id,
      Array.isArray(ex.juridique.trajets) ? ex.juridique.trajets : [],
      trajetsParDate
    );

    let fraisKmMoisValides = prevValides;
    if (fraisKmMore && fraisKmMore.fraisKmMoisValides !== undefined) {
      fraisKmMoisValides = JSON.parse(
        JSON.stringify(Array.isArray(fraisKmMore.fraisKmMoisValides) ? fraisKmMore.fraisKmMoisValides : [])
      );
    }
    let fraisKmDeclotureRequests = prevDecl;
    if (fraisKmMore && fraisKmMore.fraisKmDeclotureRequests !== undefined) {
      fraisKmDeclotureRequests = JSON.parse(
        JSON.stringify(
          Array.isArray(fraisKmMore.fraisKmDeclotureRequests) ? fraisKmMore.fraisKmDeclotureRequests : []
        )
      );
    }
    let fraisKmDocumentsMois = prevDocs;
    if (fraisKmMore && Object.prototype.hasOwnProperty.call(fraisKmMore, 'fraisKmDocumentsMois')) {
      if (fraisKmMore.fraisKmDocumentsMois === null) {
        fraisKmDocumentsMois = {};
      } else if (fraisKmMore.fraisKmDocumentsMois && typeof fraisKmMore.fraisKmDocumentsMois === 'object') {
        fraisKmDocumentsMois = JSON.parse(JSON.stringify(fraisKmMore.fraisKmDocumentsMois));
      } else {
        return { success: false, error: 'fraisKmDocumentsMois invalides' };
      }
    }
    ex.juridique.fraisKmMoisValides = fraisKmMoisValides;
    ex.juridique.fraisKmDeclotureRequests = fraisKmDeclotureRequests;
    ex.juridique.fraisKmDocumentsMois = fraisKmDocumentsMois;

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

const HUB_NOTES_DE_FRAIS_KEY = 'hubNotesDeFrais';

/**
 * Notes de frais (hub React) : document unique par exercice (`hubNotesDeFrais`), même logique métier qu’une facture
 * (statuts Brouillon / Validée / Envoyée, totaux, cycleCommercial).
 */
export function readExerciceNotesDeFraisHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex } = loc;
    const jur = ex.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
    const codeEx = String(ex.codeExercice ?? ex.id ?? '');
    const pack = normalizeHubNotesDeFraisToDocument(jur[HUB_NOTES_DE_FRAIS_KEY], codeEx, ex.id);
    const document = JSON.parse(JSON.stringify(pack.document));
    const lignes = JSON.parse(JSON.stringify(document.lignes || []));
    return {
      success: true,
      document,
      lignes,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

/**
 * Enregistre les notes de frais (`hubNotesDeFrais`) : document v3 (facture-like), ou tableau de lignes (brouillon seulement).
 * Objet accepté : `{ document }` (document complet) ou `{ lignes }` (même effet qu’un tableau, uniquement si statut Brouillon).
 */
export function persistExerciceJuridiqueNotesDeFraisHub(adminId, societeCodeInterne, exerciceId, input) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      ex.juridique = {
        raisonSociale: '',
        formeJuridique: '',
        siret: '',
        associes: [],
        nombreAssocies: 0,
      };
    }
    const codeEx = String(ex.codeExercice ?? ex.id ?? '');
    const prevPack = normalizeHubNotesDeFraisToDocument(ex.juridique[HUB_NOTES_DE_FRAIS_KEY], codeEx, ex.id);
    let doc = JSON.parse(JSON.stringify(prevPack.document));

    if (Array.isArray(input)) {
      if (doc.statut !== 'Brouillon') {
        return {
          success: false,
          error: 'Note validée ou transmise : impossible de modifier les lignes depuis ce mode.',
        };
      }
      doc = recalcNdfDocumentTotals({ ...doc, lignes: JSON.parse(JSON.stringify(input)) });
    } else if (input && typeof input === 'object') {
      if (input.document && typeof input.document === 'object') {
        const incoming = JSON.parse(JSON.stringify(input.document));
        doc = recalcNdfDocumentTotals(incoming);
        doc.cycleCommercial = { ...defaultNdfCycleCommercial(), ...mergeNdfCycleCommercial(doc) };
      } else if (input.lignes !== undefined) {
        if (doc.statut !== 'Brouillon') {
          return {
            success: false,
            error: 'Note validée ou transmise : impossible de modifier les lignes.',
          };
        }
        if (!Array.isArray(input.lignes)) return { success: false, error: 'Données lignes invalides' };
        doc = recalcNdfDocumentTotals({ ...doc, lignes: JSON.parse(JSON.stringify(input.lignes)) });
      } else {
        return { success: false, error: 'Données notes de frais invalides' };
      }
    } else {
      return { success: false, error: 'Données notes de frais invalides' };
    }

    ex.juridique[HUB_NOTES_DE_FRAIS_KEY] = {
      version: 3,
      document: doc,
    };

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

/* ── Établissements secondaires & participations (juridique) ── */

function genererCodeInterneEntiteHub() {
  const c = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let r = '';
  for (let i = 0; i < 50; i += 1) {
    r += c.charAt(Math.floor(Math.random() * c.length));
  }
  return r;
}

function hubNormSiretLen14(v) {
  const d = String(v || '').replace(/\D/g, '');
  return d.length >= 14 ? d.slice(0, 14) : d;
}

/** Siège annuaire : même critères que la vue Établissements (ETAB_SIEGE_, libellé, SIRET = siège juridique). */
function hubIsSiegeEtablissement(e, siretSocietePrincipalRaw) {
  if (!e || typeof e !== 'object') return false;
  const code = String(e.codeInterne || '');
  if (code.startsWith('ETAB_SIEGE_')) return true;
  const denom = String(e.denomination || '').toLowerCase();
  if (denom.includes('siège social') || denom.includes('siege social')) return true;
  const ps = hubNormSiretLen14(siretSocietePrincipalRaw);
  const es = hubNormSiretLen14(e.siret || e.numeroSIRET || '');
  return ps.length === 14 && es.length === 14 && ps === es;
}

/**
 * SIRET siège 14 ch. déduit de l’annuaire quand le juridique n’a que le SIREN (9 ch.) ou un référent incomplet.
 */
function inferSiegeSiret14FromAnnuaire(annuaireList, siren9) {
  if (!siren9 || siren9.length !== 9 || !Array.isArray(annuaireList)) return '';
  const candidates = [];
  for (let i = 0; i < annuaireList.length; i += 1) {
    const row = annuaireList[i];
    if (!row || typeof row !== 'object') continue;
    const es = hubNormSiretLen14(row.siret || row.numeroSIRET || '');
    if (es.length !== 14 || es.slice(0, 9) !== siren9) continue;
    const code = String(row.codeInterne || '');
    const denom = String(row.denomination || '').toLowerCase();
    let score = 0;
    if (code.startsWith('ETAB_SIEGE_')) score += 100;
    if (denom.includes('siège social') || denom.includes('siege social')) score += 50;
    candidates.push({ es, score });
  }
  if (candidates.length === 0) return '';
  candidates.sort((a, b) => b.score - a.score || a.es.localeCompare(b.es));
  return candidates[0].es;
}

/**
 * Référent siège pour les liaisons auto : d’abord le SIRET **profil société** (souvent à jour),
 * puis le bloc juridique exercice (peut être vide ou désynchronisé), puis SIREN isolé.
 */
function resolveReferentSiretDigits(jur, soc) {
  const j = jur && typeof jur === 'object' ? jur : {};
  const s = soc && typeof soc === 'object' ? soc : {};
  const fromSoc = normalizeSiret(s.siret || s.SIRET || '');
  if (fromSoc.length >= 14) return fromSoc;
  const fromJur = normalizeSiret(
    j.siret || j.numeroSIRET || j.siretSocietePrincipal || j.siren || ''
  );
  if (fromJur.length >= 14) return fromJur;
  if (fromJur.length === 9) return fromJur;
  if (fromSoc.length === 9) return fromSoc;
  return fromSoc || fromJur;
}

/**
 * Établissements secondaires : lien automatique vers le SIRET du siège lorsque la fiche partage le même SIREN
 * que le référent (juridique et/ou société dossier). Hors ligne siège et hors opt-out `ignoreAutoLienSiege`.
 * Si le juridique n’a que 9 chiffres (SIREN), le SIRET siège cible est déduit de la ligne siège dans l’annuaire.
 */
function applyAutoLiensSecondairesVersSiege(etablissements, jur, socOpt) {
  const list = Array.isArray(etablissements) ? etablissements : [];
  const j = jur && typeof jur === 'object' ? jur : {};
  const soc = socOpt && typeof socOpt === 'object' ? socOpt : {};

  const rawRef = resolveReferentSiretDigits(j, soc);
  let siretSiege = '';
  let sirenSiege = '';

  if (rawRef.length >= 14) {
    siretSiege = rawRef.slice(0, 14);
    sirenSiege = siretSiege.slice(0, 9);
  } else if (rawRef.length === 9) {
    sirenSiege = rawRef.slice(0, 9);
    siretSiege = inferSiegeSiret14FromAnnuaire(list, sirenSiege);
    if (!siretSiege) return list;
  } else {
    return list;
  }

  let siegeDenom = formatDenominationSociale(j.raisonSociale || j.raison_sociale || '');
  for (let i = 0; i < list.length; i += 1) {
    const row = list[i];
    if (row && hubIsSiegeEtablissement(row, siretSiege)) {
      const d = String(row.denomination || '').trim();
      if (d) {
        siegeDenom = formatDenominationSociale(d);
        break;
      }
    }
  }
  if (!siegeDenom) siegeDenom = siretSiege;

  return list.map((e) => {
    if (!e || typeof e !== 'object') return e;
    /** Opt-out explicite (ex. décochage dans Siège & établissements) : ne pas réinjecter le lien siège automatique. */
    if (e.ignoreAutoLienSiege === true) return e;
    if (hubIsSiegeEtablissement(e, siretSiege)) return e;
    const es = hubNormSiretLen14(e.siret || e.numeroSIRET || '');
    if (!es || es.length < 14) return e;
    if (es.slice(0, 9) !== sirenSiege) return e;

    const prevLiens = Array.isArray(e.etablissementLiens) ? e.etablissementLiens : [];
    const liens = prevLiens.map((x) => (x && typeof x === 'object' ? { ...x } : x));
    const target = siretSiege;
    if (liens.some((l) => hubNormSiretLen14(l?.siret) === target)) {
      return {
        ...e,
        etablissementLiens: liens,
        etablissementLie:
          e.etablissementLie === true || e.etablissementLie === 'true' || liens.length > 0,
      };
    }
    liens.push({
      siret: target,
      denomination: siegeDenom,
    });
    return {
      ...e,
      etablissementLiens: liens,
      etablissementLie: true,
    };
  });
}

/**
 * Aligné sur Societe.fromJSON + Juridique.toJSON : listes dénormalisées au niveau société.
 */
function hubReadAssocies(ex, jur, soc) {
  const j = jur && typeof jur === 'object' ? jur : {};
  const s = soc && typeof soc === 'object' ? soc : {};
  const table =
    s.associesTable && typeof s.associesTable === 'object'
      ? s.associesTable[ex.id]
      : undefined;
  if (table != null) {
    return Array.isArray(table) ? JSON.parse(JSON.stringify(table)) : [];
  }
  const raw = j.associes;
  return Array.isArray(raw) ? JSON.parse(JSON.stringify(raw)) : [];
}

function hubReadVehicules(ex, jur, soc) {
  const j = jur && typeof jur === 'object' ? jur : {};
  const s = soc && typeof soc === 'object' ? soc : {};
  const table =
    s.vehiculesTable && typeof s.vehiculesTable === 'object'
      ? s.vehiculesTable[ex.id]
      : undefined;
  if (table != null) {
    return Array.isArray(table) ? JSON.parse(JSON.stringify(table)) : [];
  }
  const raw = j.vehicules;
  return Array.isArray(raw) ? JSON.parse(JSON.stringify(raw)) : [];
}

/** Aligné Societe.trajetsTable — Juridique.toJSON n’embarque plus trajetsParDate (souvent {}). */
function hubReadTrajetsKmPack(ex, jur, soc) {
  const j = jur && typeof jur === 'object' ? jur : {};
  const s = soc && typeof soc === 'object' ? soc : {};
  const table =
    s.trajetsTable && typeof s.trajetsTable === 'object' ? s.trajetsTable[ex.id] : undefined;
  if (table != null && typeof table === 'object') {
    const trajets = Array.isArray(table.trajets) ? JSON.parse(JSON.stringify(table.trajets)) : [];
    const trajetsParDate =
      table.trajetsParDate && typeof table.trajetsParDate === 'object'
        ? JSON.parse(JSON.stringify(table.trajetsParDate))
        : {};
    if (Object.keys(trajetsParDate).length > 0 || trajets.length > 0) {
      return { trajets, trajetsParDate };
    }
  }
  const trajets = Array.isArray(j.trajets) ? JSON.parse(JSON.stringify(j.trajets)) : [];
  const trajetsParDate =
    j.trajetsParDate && typeof j.trajetsParDate === 'object'
      ? JSON.parse(JSON.stringify(j.trajetsParDate))
      : {};
  return { trajets, trajetsParDate };
}

function hubWriteTrajetsKmPack(soc, exId, trajets, trajetsParDate) {
  if (!soc || typeof soc !== 'object' || !exId) return;
  if (!soc.trajetsTable || typeof soc.trajetsTable !== 'object') soc.trajetsTable = {};
  soc.trajetsTable[exId] = {
    trajets: Array.isArray(trajets) ? JSON.parse(JSON.stringify(trajets)) : [],
    trajetsParDate:
      trajetsParDate && typeof trajetsParDate === 'object'
        ? JSON.parse(JSON.stringify(trajetsParDate))
        : {},
  };
}

/**
 * Aligné sur Societe.fromJSON + Juridique.toJSON : les établissements sont surtout dans
 * `societe.etablissementsTable[exercice.id]` ; le bloc juridique embarqué les exporte souvent en [].
 */
function hubReadEtablissementsSecondaires(ex, jur, soc) {
  const j = jur && typeof jur === 'object' ? jur : {};
  const s = soc && typeof soc === 'object' ? soc : {};
  const table =
    s.etablissementsTable && typeof s.etablissementsTable === 'object'
      ? s.etablissementsTable[ex.id]
      : undefined;
  if (table != null) {
    return Array.isArray(table) ? JSON.parse(JSON.stringify(table)) : [];
  }
  const raw = j.etablissementsSecondaires;
  return Array.isArray(raw) ? JSON.parse(JSON.stringify(raw)) : [];
}

/** Même logique que Societe.fromJSON / Juridique.toJSON (participations dénormalisées dans participationsTable). */
function hubReadParticipations(ex, jur, soc) {
  const j = jur && typeof jur === 'object' ? jur : {};
  const s = soc && typeof soc === 'object' ? soc : {};
  const table =
    s.participationsTable && typeof s.participationsTable === 'object'
      ? s.participationsTable[ex.id]
      : undefined;
  if (table != null) {
    return Array.isArray(table) ? JSON.parse(JSON.stringify(table)) : [];
  }
  const raw = j.participations;
  return Array.isArray(raw) ? JSON.parse(JSON.stringify(raw)) : [];
}

export function readExerciceEtablissementsHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc } = loc;
    const jur = ex.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
    const etablissementsRaw = applyAutoLiensSecondairesVersSiege(
      hubReadEtablissementsSecondaires(ex, jur, soc),
      jur,
      soc
    );
    const etablissements = etablissementsRaw.map((row) =>
      row && typeof row === 'object'
        ? { ...row, denomination: formatDenominationSociale(row.denomination ?? '') }
        : row
    );
    const nombreEtablissements = Math.max(
      etablissements.length,
      jur.nombreEtablissements != null ? Number(jur.nombreEtablissements) : 0
    );
    let siretSoc = resolveReferentSiretDigits(jur, soc);
    if (siretSoc.length !== 14 && siretSoc.length === 9) {
      const inf = inferSiegeSiret14FromAnnuaire(etablissements, siretSoc.slice(0, 9));
      if (inf) siretSoc = inf;
    }
    return {
      success: true,
      etablissements,
      nombreEtablissements,
      siretSocietePrincipal: siretSoc.length === 14 ? siretSoc : '',
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

export function persistExerciceJuridiqueEtablissements(
  adminId,
  societeCodeInterne,
  exerciceId,
  listInput,
  options = {}
) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  let raw = [];
  try {
    raw = JSON.parse(JSON.stringify(Array.isArray(listInput) ? listInput : []));
  } catch {
    return { success: false, error: 'Données établissements invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      ex.juridique = {
        raisonSociale: '',
        formeJuridique: '',
        siret: '',
        associes: [],
        nombreAssocies: 0,
      };
    }
    const jur = ex.juridique;
    const existing = hubReadEtablissementsSecondaires(ex, jur, soc);
    const existingByCode = new Map(
      existing.filter((e) => e && e.codeInterne).map((e) => [String(e.codeInterne), e])
    );

    const next = raw.map((e) => {
      let codeInterne =
        e.codeInterne && String(e.codeInterne).length === 50 ? String(e.codeInterne) : '';
      const prev = codeInterne ? existingByCode.get(codeInterne) : undefined;
      if (!codeInterne) codeInterne = genererCodeInterneEntiteHub();

      const item = {
        denomination: formatDenominationSociale(e.denomination ?? ''),
        siret: String(e.siret ?? '').replace(/\s/g, ''),
        adresse: String(e.adresse ?? '').trim(),
        codePostal: String(e.codePostal ?? '').trim(),
        ville: String(e.ville ?? '').trim(),
        telephone: String(e.telephone ?? '').trim(),
        email: String(e.email ?? '').trim(),
        activite: String(e.activite ?? '').trim(),
        nombreSalaries: parseInt(e.nombreSalaries, 10) || 0,
        codeInterne,
      };

      if (e.ignoreAutoLienSiege === false) item.ignoreAutoLienSiege = false;
      else if (e.ignoreAutoLienSiege === true) item.ignoreAutoLienSiege = true;
      else if (prev && prev.ignoreAutoLienSiege === true) item.ignoreAutoLienSiege = true;

      if (Array.isArray(e.etablissementLiens)) {
        item.etablissementLiens = JSON.parse(JSON.stringify(e.etablissementLiens));
        item.etablissementLie =
          e.etablissementLie === true ||
          e.etablissementLie === 'true' ||
          item.etablissementLiens.length > 0;
      } else if (prev && Array.isArray(prev.etablissementLiens)) {
        item.etablissementLiens = JSON.parse(JSON.stringify(prev.etablissementLiens));
        item.etablissementLie =
          prev.etablissementLie === true || prev.etablissementLie === 'true';
      } else {
        item.etablissementLiens = [];
        item.etablissementLie = false;
      }
      if (!Array.isArray(item.etablissementLiens)) item.etablissementLiens = [];

      let dateSortie = String(e.dateSortie ?? prev?.dateSortie ?? '').trim().slice(0, 10);
      if (dateSortie && !/^\d{4}-\d{2}-\d{2}$/.test(dateSortie)) dateSortie = '';
      item.dateSortie = dateSortie;

      return item;
    });

    const nextWithSiegeLiens = applyAutoLiensSecondairesVersSiege(next, jur, soc);

    jur.etablissementsSecondaires = nextWithSiegeLiens;
    const nombreActuel = jur.nombreEtablissements != null ? Number(jur.nombreEtablissements) : 0;
    jur.nombreEtablissements =
      options.nombreEtablissements != null
        ? Math.max(0, Number(options.nombreEtablissements)) || 0
        : Math.max(nombreActuel, nextWithSiegeLiens.length);

    if (!soc.etablissementsTable || typeof soc.etablissementsTable !== 'object') {
      soc.etablissementsTable = {};
    }
    soc.etablissementsTable[ex.id] = JSON.parse(JSON.stringify(nextWithSiegeLiens));

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

export function readExerciceParticipationsHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc } = loc;
    const jur = ex.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
    const participations = hubReadParticipations(ex, jur, soc);
    const nombreParticipations = Math.max(
      participations.length,
      jur.nombreParticipations != null ? Number(jur.nombreParticipations) : 0
    );
    return {
      success: true,
      participations,
      nombreParticipations,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

export function persistExerciceJuridiqueParticipations(adminId, societeCodeInterne, exerciceId, listInput) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  let raw = [];
  try {
    raw = JSON.parse(JSON.stringify(Array.isArray(listInput) ? listInput : []));
  } catch {
    return { success: false, error: 'Données participations invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      ex.juridique = {
        raisonSociale: '',
        formeJuridique: '',
        siret: '',
        associes: [],
        nombreAssocies: 0,
      };
    }
    const jur = ex.juridique;
    const existing = hubReadParticipations(ex, jur, soc);
    const existingByCode = new Map(
      existing.filter((p) => p && p.codeInterne).map((p) => [String(p.codeInterne), p])
    );

    const next = raw.map((p) => {
      let codeInterne =
        p.codeInterne && String(p.codeInterne).length === 50 ? String(p.codeInterne) : '';
      const prev = codeInterne ? existingByCode.get(codeInterne) : undefined;
      if (!codeInterne) codeInterne = genererCodeInterneEntiteHub();

      const item = {
        societe: String(p.societe ?? '').trim(),
        forme: String(p.forme ?? '').trim(),
        siren: String(p.siren ?? '').trim(),
        siret: String(p.siret ?? '').replace(/\s/g, ''),
        pourcentageCapital: parseFloat(p.pourcentageCapital) || 0,
        pourcentageVote: parseFloat(p.pourcentageVote) || 0,
        role: String(p.role ?? '').trim(),
        codeInterne,
      };

      let dateSortie = String(p.dateSortie ?? prev?.dateSortie ?? '').trim().slice(0, 10);
      if (dateSortie && !/^\d{4}-\d{2}-\d{2}$/.test(dateSortie)) dateSortie = '';
      item.dateSortie = dateSortie;

      if (Array.isArray(p.participationLiens)) {
        item.participationLiens = JSON.parse(JSON.stringify(p.participationLiens));
        item.participationLie =
          p.participationLie === true ||
          p.participationLie === 'true' ||
          item.participationLiens.length > 0;
      } else if (prev && Array.isArray(prev.participationLiens)) {
        item.participationLiens = JSON.parse(JSON.stringify(prev.participationLiens));
        item.participationLie =
          prev.participationLie === true || prev.participationLie === 'true';
      } else {
        item.participationLiens = [];
        item.participationLie = false;
      }
      if (!Array.isArray(item.participationLiens)) item.participationLiens = [];
      return item;
    });

    jur.participations = next;
    const nombreActuel = jur.nombreParticipations != null ? Number(jur.nombreParticipations) : 0;
    jur.nombreParticipations =
      options.nombreParticipations != null
        ? Math.max(0, Number(options.nombreParticipations)) || 0
        : Math.max(nombreActuel, next.length);

    if (!soc.participationsTable || typeof soc.participationsTable !== 'object') {
      soc.participationsTable = {};
    }
    soc.participationsTable[ex.id] = JSON.parse(JSON.stringify(next));

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

/**
 * Ajoute un lien SIRET sur une ou plusieurs fiches établissement du hub.
 * @returns {{ success: boolean, error?: string, summary?: { linksAdded: number, duplicateRows: number, selfSkipped: number, siegeSkipped: number, invalidIndex: number } }}
 */
export function appendLiensToEtablissements(adminId, societeCodeInterne, exerciceId, etabIndices, lien) {
  const emptySummary = () => ({
    linksAdded: 0,
    duplicateRows: 0,
    selfSkipped: 0,
    siegeSkipped: 0,
    invalidIndex: 0,
  });
  if (!adminId || !societeCodeInterne || !exerciceId || !lien) {
    return { success: false, error: 'Paramètres invalides', summary: emptySummary() };
  }
  const siretNorm = hubNormSiretLen14(lien.siret);
  if (!siretNorm || siretNorm.length !== 14 || siretNorm === '00000000000000') {
    return { success: false, error: 'SIRET lié invalide (14 chiffres)', summary: emptySummary() };
  }
  const denomination = String(lien.denomination || '').trim();
  const indices = Array.isArray(etabIndices)
    ? etabIndices.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0)
    : [];
  if (indices.length === 0) return { success: false, error: 'Aucun établissement cible', summary: emptySummary() };

  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error, summary: emptySummary() };
    const { ex, soc, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      return { success: false, error: 'Bloc juridique absent', summary: emptySummary() };
    }
    const jur = ex.juridique;
    const siretSiegeJur = jur.siret || '';
    const etabs = hubReadEtablissementsSecondaires(ex, jur, soc);

    let linksAdded = 0;
    let duplicateRows = 0;
    let selfSkipped = 0;
    let siegeSkipped = 0;
    let invalidIndex = 0;
    let eligibleRows = 0;

    for (const idx of indices) {
      if (idx >= etabs.length || !etabs[idx] || typeof etabs[idx] !== 'object') {
        invalidIndex += 1;
        continue;
      }
      const e = etabs[idx];
      if (hubIsSiegeEtablissement(e, siretSiegeJur)) {
        siegeSkipped += 1;
        continue;
      }
      const ownNorm = hubNormSiretLen14(e.siret || e.numeroSIRET || '');
      if (ownNorm && ownNorm.length === 14 && ownNorm === siretNorm) {
        selfSkipped += 1;
        continue;
      }

      eligibleRows += 1;
      if (!Array.isArray(e.etablissementLiens)) e.etablissementLiens = [];
      const dup = e.etablissementLiens.some((l) => hubNormSiretLen14(l?.siret) === siretNorm);
      if (!dup) {
        e.etablissementLiens.push({
          siret: siretNorm,
          denomination: denomination || siretNorm,
        });
        linksAdded += 1;
      } else {
        duplicateRows += 1;
      }
      e.etablissementLie = e.etablissementLiens.length > 0;
      e.ignoreAutoLienSiege = false;
    }

    const summary = {
      linksAdded,
      duplicateRows,
      selfSkipped,
      siegeSkipped,
      invalidIndex,
    };

    if (eligibleRows === 0) {
      let err = 'Aucune fiche éligible pour cette liaison.';
      if (invalidIndex === indices.length) err = 'Aucune fiche valide pour ces indices.';
      else if (siegeSkipped > 0 && selfSkipped === 0) err = 'Le siège social ne peut pas recevoir de liaison manuelle.';
      else if (selfSkipped > 0 && siegeSkipped === 0) err = 'Impossible de lier une société à son propre SIRET.';
      else if (siegeSkipped > 0 && selfSkipped > 0) err = 'Aucune fiche éligible (siège ou SIRET identique à la cible).';
      return { success: false, error: err, summary };
    }

    const merged = applyAutoLiensSecondairesVersSiege(etabs, jur, soc);
    jur.etablissementsSecondaires = merged;
    if (!soc.etablissementsTable || typeof soc.etablissementsTable !== 'object') {
      soc.etablissementsTable = {};
    }
    soc.etablissementsTable[ex.id] = JSON.parse(JSON.stringify(merged));
    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true, summary };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde', summary: emptySummary() };
  }
}

/**
 * Ajoute un lien SIRET sur une ou plusieurs fiches participation du hub (participationLiens / participationLie).
 * @returns {{ success: boolean, error?: string, summary?: { linksAdded: number, duplicateRows: number, selfSkipped: number, siegeSkipped: number, invalidIndex: number } }}
 */
export function appendLiensToParticipations(adminId, societeCodeInterne, exerciceId, participationIndices, lien) {
  const emptySummary = () => ({
    linksAdded: 0,
    duplicateRows: 0,
    selfSkipped: 0,
    siegeSkipped: 0,
    invalidIndex: 0,
  });
  if (!adminId || !societeCodeInterne || !exerciceId || !lien) {
    return { success: false, error: 'Paramètres invalides', summary: emptySummary() };
  }
  const siretNorm = hubNormSiretLen14(lien.siret);
  if (!siretNorm || siretNorm.length !== 14 || siretNorm === '00000000000000') {
    return { success: false, error: 'SIRET lié invalide (14 chiffres)', summary: emptySummary() };
  }
  const denomination = String(lien.denomination || '').trim();
  const indices = Array.isArray(participationIndices)
    ? participationIndices.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0)
    : [];
  if (indices.length === 0) return { success: false, error: 'Aucune participation cible', summary: emptySummary() };

  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error, summary: emptySummary() };
    const { ex, soc, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      return { success: false, error: 'Bloc juridique absent', summary: emptySummary() };
    }
    const jur = ex.juridique;

    const list = hubReadParticipations(ex, jur, soc);
    let linksAdded = 0;
    let duplicateRows = 0;
    let selfSkipped = 0;
    let invalidIndex = 0;
    let eligibleRows = 0;

    for (const idx of indices) {
      if (idx >= list.length || !list[idx] || typeof list[idx] !== 'object') {
        invalidIndex += 1;
        continue;
      }
      const p = list[idx];
      const ownNorm = hubNormSiretLen14(p.siret || '');
      if (ownNorm && ownNorm.length === 14 && ownNorm === siretNorm) {
        selfSkipped += 1;
        continue;
      }

      eligibleRows += 1;
      if (!Array.isArray(p.participationLiens)) p.participationLiens = [];
      const dup = p.participationLiens.some((l) => hubNormSiretLen14(l?.siret) === siretNorm);
      if (!dup) {
        p.participationLiens.push({
          siret: siretNorm,
          denomination: denomination || siretNorm,
        });
        linksAdded += 1;
      } else {
        duplicateRows += 1;
      }
      p.participationLie = p.participationLiens.length > 0;
    }

    const summary = {
      linksAdded,
      duplicateRows,
      selfSkipped,
      siegeSkipped: 0,
      invalidIndex,
    };

    if (eligibleRows === 0) {
      let err = 'Aucune participation éligible pour cette liaison.';
      if (invalidIndex === indices.length) err = 'Aucune participation valide pour ces indices.';
      else if (selfSkipped > 0) err = 'Impossible de lier une participation à son propre SIRET.';
      return { success: false, error: err, summary };
    }

    jur.participations = list;
    const nombreActuel = jur.nombreParticipations != null ? Number(jur.nombreParticipations) : 0;
    jur.nombreParticipations = Math.max(nombreActuel, list.length);

    if (!soc.participationsTable || typeof soc.participationsTable !== 'object') {
      soc.participationsTable = {};
    }
    soc.participationsTable[ex.id] = JSON.parse(JSON.stringify(list));

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true, summary };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde', summary: emptySummary() };
  }
}

export function removeEtablissementLienAt(adminId, societeCodeInterne, exerciceId, etabIndex, lienIndex) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  const ei = Number(etabIndex);
  const li = Number(lienIndex);
  if (!Number.isFinite(ei) || ei < 0 || !Number.isFinite(li) || li < 0) {
    return { success: false, error: 'Index invalide' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      return { success: false, error: 'Bloc juridique absent' };
    }
    const jur = ex.juridique;
    const etabs = hubReadEtablissementsSecondaires(ex, jur, soc);
    if (ei >= etabs.length) return { success: false, error: 'Établissement introuvable' };
    const e = etabs[ei];
    if (!Array.isArray(e.etablissementLiens) || li >= e.etablissementLiens.length) {
      return { success: false, error: 'Lien introuvable' };
    }
    e.etablissementLiens.splice(li, 1);
    e.etablissementLie = e.etablissementLiens.length > 0;
    const merged = applyAutoLiensSecondairesVersSiege(etabs, jur, soc);
    jur.etablissementsSecondaires = merged;
    if (!soc.etablissementsTable || typeof soc.etablissementsTable !== 'object') {
      soc.etablissementsTable = {};
    }
    soc.etablissementsTable[ex.id] = JSON.parse(JSON.stringify(merged));

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

/**
 * Retire tout lien dont le SIRET correspond à la cible sur les fiches établissement indiquées (indices hub).
 * Réapplique ensuite les liaisons automatiques siège ↔ secondaires du même SIREN.
 * @returns {{ success: boolean, error?: string, summary?: { removedLinks: number, rowsAffected: number, invalidIndex: number } }}
 */
export function removeEtablissementLiensVersSiret(adminId, societeCodeInterne, exerciceId, etabIndices, siretCibleRaw) {
  const emptySummary = () => ({ removedLinks: 0, rowsAffected: 0, invalidIndex: 0 });
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides', summary: emptySummary() };
  }
  const siretNorm = hubNormSiretLen14(siretCibleRaw);
  if (!siretNorm || siretNorm.length !== 14 || siretNorm === '00000000000000') {
    return { success: false, error: 'SIRET cible invalide (14 chiffres)', summary: emptySummary() };
  }
  const indices = Array.isArray(etabIndices)
    ? etabIndices.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0)
    : [];
  if (indices.length === 0) return { success: false, error: 'Aucun établissement cible', summary: emptySummary() };

  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error, summary: emptySummary() };
    const { ex, soc, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      return { success: false, error: 'Bloc juridique absent', summary: emptySummary() };
    }
    const jur = ex.juridique;
    const etabs = hubReadEtablissementsSecondaires(ex, jur, soc);

    let removedLinks = 0;
    let rowsAffected = 0;
    let invalidIndex = 0;

    for (const idx of indices) {
      if (idx >= etabs.length || !etabs[idx] || typeof etabs[idx] !== 'object') {
        invalidIndex += 1;
        continue;
      }
      const e = etabs[idx];
      if (!Array.isArray(e.etablissementLiens)) e.etablissementLiens = [];
      const before = e.etablissementLiens.length;
      e.etablissementLiens = e.etablissementLiens.filter((l) => hubNormSiretLen14(l?.siret) !== siretNorm);
      const rm = before - e.etablissementLiens.length;
      if (rm > 0) {
        removedLinks += rm;
        rowsAffected += 1;
      }
      e.etablissementLie = e.etablissementLiens.length > 0;
    }

    const summary = { removedLinks, rowsAffected, invalidIndex };

    if (removedLinks === 0) {
      return {
        success: false,
        error:
          invalidIndex === indices.length
            ? 'Aucune fiche valide pour ces indices.'
            : 'Aucun lien correspondant au SIRET cible sur les fiches sélectionnées.',
        summary,
      };
    }

    const merged = applyAutoLiensSecondairesVersSiege(etabs, jur, soc);
    jur.etablissementsSecondaires = merged;
    if (!soc.etablissementsTable || typeof soc.etablissementsTable !== 'object') {
      soc.etablissementsTable = {};
    }
    soc.etablissementsTable[ex.id] = JSON.parse(JSON.stringify(merged));

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true, summary };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde', summary: emptySummary() };
  }
}

/**
 * Retire tout lien dont le SIRET correspond à la cible sur les participations indiquées (indices hub).
 * @returns {{ success: boolean, error?: string, summary?: { removedLinks: number, rowsAffected: number, invalidIndex: number } }}
 */
export function removeParticipationLiensVersSiret(adminId, societeCodeInterne, exerciceId, participationIndices, siretCibleRaw) {
  const emptySummary = () => ({ removedLinks: 0, rowsAffected: 0, invalidIndex: 0 });
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides', summary: emptySummary() };
  }
  const siretNorm = hubNormSiretLen14(siretCibleRaw);
  if (!siretNorm || siretNorm.length !== 14 || siretNorm === '00000000000000') {
    return { success: false, error: 'SIRET cible invalide (14 chiffres)', summary: emptySummary() };
  }
  const indices = Array.isArray(participationIndices)
    ? participationIndices.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0)
    : [];
  if (indices.length === 0) return { success: false, error: 'Aucune participation cible', summary: emptySummary() };

  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error, summary: emptySummary() };
    const { ex, soc, payload } = loc;
    if (!ex.juridique || typeof ex.juridique !== 'object') {
      return { success: false, error: 'Bloc juridique absent', summary: emptySummary() };
    }
    const jur = ex.juridique;

    const list = hubReadParticipations(ex, jur, soc);
    let removedLinks = 0;
    let rowsAffected = 0;
    let invalidIndex = 0;

    for (const idx of indices) {
      if (idx >= list.length || !list[idx] || typeof list[idx] !== 'object') {
        invalidIndex += 1;
        continue;
      }
      const p = list[idx];
      if (!Array.isArray(p.participationLiens)) p.participationLiens = [];
      const before = p.participationLiens.length;
      p.participationLiens = p.participationLiens.filter((l) => hubNormSiretLen14(l?.siret) !== siretNorm);
      const rm = before - p.participationLiens.length;
      if (rm > 0) {
        removedLinks += rm;
        rowsAffected += 1;
      }
      p.participationLie = p.participationLiens.length > 0;
    }

    const summary = { removedLinks, rowsAffected, invalidIndex };

    if (removedLinks === 0) {
      return {
        success: false,
        error:
          invalidIndex === indices.length
            ? 'Aucune participation valide pour ces indices.'
            : 'Aucun lien correspondant au SIRET cible sur les participations sélectionnées.',
        summary,
      };
    }

    jur.participations = list;
    const nombreActuel = jur.nombreParticipations != null ? Number(jur.nombreParticipations) : 0;
    jur.nombreParticipations = Math.max(nombreActuel, list.length);

    if (!soc.participationsTable || typeof soc.participationsTable !== 'object') {
      soc.participationsTable = {};
    }
    soc.participationsTable[ex.id] = JSON.parse(JSON.stringify(list));

    const fullPayload = payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, fullPayload);
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
    return { success: true, summary };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde', summary: emptySummary() };
  }
}

/**
 * SIRET connus dans l’exercice (société, associés moraux, établissements, participations, liens).
 */
export function collectKnownSiretEntriesForLiens(adminId, societeCodeInterne, exerciceId) {
  const entries = [];
  const seen = new Set();
  const push = (raw, label) => {
    const n = hubNormSiretLen14(raw);
    if (!n || n.length !== 14 || n === '00000000000000') return;
    if (seen.has(n)) return;
    seen.add(n);
    entries.push({
      siret: n,
      denomination: String(label || '').trim() || n,
    });
  };

  try {
    const { administrateurs } = getAdminAccounts();
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (admin && Array.isArray(admin.societes)) {
      for (const s of admin.societes) {
        if (!s) continue;
        push(s.siret, s.raisonSociale || s.raison_sociale);
      }
    }

    const jur = readExerciceJuridiqueHub(adminId, societeCodeInterne, exerciceId);
    if (jur.success) {
      push(jur.core?.siret, jur.core?.raisonSociale);
    }

    const ass = readExerciceJuridiqueAssocies(adminId, societeCodeInterne, exerciceId);
    if (ass.success) {
      for (const a of ass.associes || []) {
        if (!a || String(a.typeAssocie || '').toLowerCase() !== 'morale') continue;
        push(a.societeSIRET, a.societeDenomination);
      }
    }

    const et = readExerciceEtablissementsHub(adminId, societeCodeInterne, exerciceId);
    if (et.success) {
      for (const e of et.etablissements || []) {
        push(e.siret || e.numeroSIRET, e.denomination);
        for (const l of e.etablissementLiens || []) {
          push(l?.siret, l?.denomination);
        }
      }
    }

    const pr = readExerciceParticipationsHub(adminId, societeCodeInterne, exerciceId);
    if (pr.success) {
      for (const p of pr.participations || []) {
        push(p.siret, p.societe);
        for (const l of p.participationLiens || []) {
          push(l?.siret, l?.denomination);
        }
      }
    }
  } catch (_) {}

  entries.sort((a, b) => a.denomination.localeCompare(b.denomination, 'fr'));
  return entries;
}

/**
 * Retourne l’entrée « SIRET connu » si le numéro est déjà répertorié dans le dossier (voir collectKnownSiretEntriesForLiens).
 * @returns {{ siret: string, denomination: string } | null}
 */
export function findKnownSiretEntryForLiens(adminId, societeCodeInterne, exerciceId, siretRaw) {
  const n = hubNormSiretLen14(siretRaw);
  if (!n || n.length !== 14 || n === '00000000000000') return null;
  const list = collectKnownSiretEntriesForLiens(adminId, societeCodeInterne, exerciceId);
  const hit = list.find((e) => e && e.siret === n);
  return hit || null;
}

/**
 * Lie une ou plusieurs fiches établissement ou participation à un SIRET **déjà présent** dans le dossier
 * (même périmètre que la liste déroulante « SIRET connu »). Sinon erreur explicite.
 * @param {{ lienKind?: 'etab'|'participation', indices: number[], siret: string, denominationHint?: string }} opts
 */
export function lierAuSiretPresentDansDossier(adminId, societeCodeInterne, exerciceId, opts) {
  const lienKind =
    opts && typeof opts === 'object' && opts.lienKind === 'participation' ? 'participation' : 'etab';
  const indices = Array.isArray(opts?.indices)
    ? opts.indices.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0)
    : [];
  const entry = findKnownSiretEntryForLiens(adminId, societeCodeInterne, exerciceId, opts?.siret);
  if (!entry) {
    return {
      success: false,
      error:
        'Ce SIRET ne figure pas parmi les fiches déjà présentes dans le dossier (compte administrateur, juridique, établissements, participations, associés moraux, liens existants). Ajoutez la société ou le SIRET, puis réessayez.',
    };
  }
  const hint = String(opts?.denominationHint ?? '').trim();
  const lien = {
    siret: entry.siret,
    denomination: hint || entry.denomination || entry.siret,
  };
  return lienKind === 'participation'
    ? appendLiensToParticipations(adminId, societeCodeInterne, exerciceId, indices, lien)
    : appendLiensToEtablissements(adminId, societeCodeInterne, exerciceId, indices, lien);
}

/** Lecture bloc social + gestion salariés (juridique). */
export function readExerciceSocialHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex } = loc;
    const jur = ex.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
    const social =
      ex.social && typeof ex.social === 'object'
        ? JSON.parse(JSON.stringify(ex.social))
        : {};
    const gestionSalaries = String(jur.gestionSalaries || '').trim();
    return {
      success: true,
      social,
      gestionSalaries,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

/** Fusionne les champs sociaux (objet complet ou partiel). */
export function persistExerciceSocialHub(adminId, societeCodeInterne, exerciceId, socialPatch) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex } = loc;
    const prev =
      ex.social && typeof ex.social === 'object'
        ? JSON.parse(JSON.stringify(ex.social))
        : {};
    const inc =
      socialPatch && typeof socialPatch === 'object'
        ? JSON.parse(JSON.stringify(socialPatch))
        : {};
    ex.social = Object.assign({}, prev, inc);

    const payload = loc.payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}

export function readExerciceFiscalHub(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex, soc } = loc;
    const jur = ex.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
    const siret = normalizeSiret(jur.siret || soc.siret || '');
    const fiscal =
      ex.fiscal && typeof ex.fiscal === 'object'
        ? JSON.parse(JSON.stringify(ex.fiscal))
        : {};
    return {
      success: true,
      fiscal,
      siretPrincipal: siret,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture' };
  }
}

export function persistExerciceFiscalHub(adminId, societeCodeInterne, exerciceId, fiscalPatch) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex } = loc;
    const prev =
      ex.fiscal && typeof ex.fiscal === 'object'
        ? JSON.parse(JSON.stringify(ex.fiscal))
        : {};
    const inc =
      fiscalPatch && typeof fiscalPatch === 'object'
        ? JSON.parse(JSON.stringify(fiscalPatch))
        : {};
    ex.fiscal = Object.assign({}, prev, inc);

    const payload = loc.payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur de sauvegarde' };
  }
}
