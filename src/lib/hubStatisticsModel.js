/**
 * Agrégations pour la vue Statistiques (hub local) : commercial + fiscal + réseau.
 */
import {
  getAdministrateurRecord,
  getCompteEtablissementRecord,
} from './adminAccountsHub';
import { formatDenominationSociale } from './formatDenominationSociale.js';
import { buildHubSessionDurationModel, getEsbCumulMilliseconds } from './esbConnectionDuration.js';
import {
  getExercicesHubSnapshot,
  readExerciceEtablissementsHub,
  readExerciceFiscalHub,
  readExerciceJuridiqueHub,
} from './storageKeys';

const GC_STORAGE_KEY = 'gestionCommerciale';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function gcStorageKeyForExercice(ex) {
  return String(ex?.codeExercice ?? ex?.code_exercice ?? ex?.id ?? 'default').trim();
}

function loadGcBundleForKey(codeExo) {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(GC_STORAGE_KEY) : null;
    const all = raw ? JSON.parse(raw) : {};
    const block = all[codeExo] || {};
    return {
      articles: Array.isArray(block.articles) ? block.articles : [],
      devis: Array.isArray(block.devis) ? block.devis : [],
      factures: Array.isArray(block.factures) ? block.factures : [],
      avoirs: Array.isArray(block.avoirs) ? block.avoirs : [],
    };
  } catch {
    return { articles: [], devis: [], factures: [], avoirs: [] };
  }
}

function bump(map, label, n = 1) {
  const k =
    label != null && String(label).trim() !== '' ? String(label).trim() : 'Non renseigné';
  map[k] = (map[k] || 0) + n;
}

function mapToRows(map, max = 14) {
  return Object.entries(map)
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'fr'))
    .slice(0, max);
}

function sortKeyDateFin(ex) {
  const d = String(ex?.dateFin ?? ex?.date_fin ?? '').trim();
  return d || '0000-00-00';
}

/**
 * @param {string} userId
 * @param {object|null} currentSociete
 * @param {string} [userType] — `'administrateur'` | `'compteEtablissement'`
 * @returns {object|null}
 */
export function buildHubStatisticsModel(userId, currentSociete, userType = 'administrateur') {
  if (!userId) return null;
  const actor =
    userType === 'compteEtablissement'
      ? getCompteEtablissementRecord(userId)
      : getAdministrateurRecord(userId);
  const societes = actor && Array.isArray(actor.societes) ? actor.societes.filter(Boolean) : [];
  const socCode = readSocCode(currentSociete);

  const formeMap = {};
  const typeImpotMap = {};
  const factureStatutMap = {};

  for (const soc of societes) {
    const sc = readSocCode(soc);
    if (!sc) continue;
    const snap = getExercicesHubSnapshot(userId, sc);
    const activeId = snap.activeId;
    let forme = String(soc.formeJuridique || soc.forme_juridique || '').trim();
    if (activeId) {
      const jur = readExerciceJuridiqueHub(userId, sc, activeId);
      if (jur.success && jur.core?.formeJuridique) {
        forme = String(jur.core.formeJuridique).trim() || forme;
      }
    }
    bump(formeMap, forme || 'Non renseignée', 1);

    const exs = Array.isArray(snap.exercices) ? snap.exercices : [];
    for (const ex of exs) {
      if (!ex?.id) continue;
      const fis = readExerciceFiscalHub(userId, sc, ex.id);
      const ti =
        fis.success && fis.fiscal
          ? String(fis.fiscal.typeImpot || fis.fiscal.type_impot || '').trim()
          : '';
      bump(typeImpotMap, ti || 'Non renseigné', 1);

      const gcKey = gcStorageKeyForExercice(ex);
      const gc = loadGcBundleForKey(gcKey);
      for (const f of gc.factures) {
        const st = String(f?.statut || 'Sans statut').trim();
        bump(factureStatutMap, st, 1);
      }
    }
  }

  const evolution = [];
  if (socCode) {
    const snap = getExercicesHubSnapshot(userId, socCode);
    const exs = Array.isArray(snap.exercices) ? [...snap.exercices].filter(Boolean) : [];
    exs.sort((a, b) => sortKeyDateFin(a).localeCompare(sortKeyDateFin(b)));
    for (const ex of exs) {
      const et = readExerciceEtablissementsHub(userId, socCode, ex.id);
      const nEtab =
        et.success && typeof et.nombreEtablissements === 'number' && et.nombreEtablissements > 0
          ? et.nombreEtablissements
          : et.success && Array.isArray(et.etablissements)
            ? et.etablissements.length
            : 0;
      const gcKey = gcStorageKeyForExercice(ex);
      const gc = loadGcBundleForKey(gcKey);
      evolution.push({
        exerciceId: String(ex.id),
        gcStorageKey: gcKey,
        dateFin: String(ex.dateFin || ex.date_fin || '').trim(),
        dateDebut: String(ex.dateDebut || ex.date_debut || '').trim(),
        codeExercice: String(ex.codeExercice || ex.code_exercice || '').trim(),
        dossiersReseau: nEtab,
        factures: gc.factures.length,
        devis: gc.devis.length,
        articles: gc.articles.length,
        avoirs: gc.avoirs.length,
      });
    }
  }

  const rs = formatDenominationSociale(
    currentSociete?.raisonSociale || currentSociete?.raison_sociale || ''
  );
  const siretRaw = currentSociete?.siret ?? currentSociete?.SIRET ?? '';
  const siretDigits = String(siretRaw || '').replace(/\D/g, '').slice(0, 14);
  const siretFmt =
    siretDigits.length === 14
      ? `${siretDigits.slice(0, 3)} ${siretDigits.slice(3, 6)} ${siretDigits.slice(6, 9)} ${siretDigits.slice(9)}`
      : '';

  const dur = buildHubSessionDurationModel(societes, readSocCode);
  const societesDurRows = dur.societesRows.map((row) => {
    const soc = societes.find((s) => readSocCode(s) === row.codeInterne);
    const label =
      formatDenominationSociale(soc?.raisonSociale || soc?.raison_sociale || '') || row.codeInterne;
    return { ...row, label };
  });
  const currentSocieteMs = socCode ? getEsbCumulMilliseconds(socCode) : 0;

  return {
    societesInAccount: societes.length,
    scope: {
      codeInterne: socCode,
      raisonSociale: rs,
      siretFormatted: siretFmt,
    },
    evolution,
    repartitionFormeJuridique: mapToRows(formeMap),
    repartitionTypeImpot: mapToRows(typeImpotMap),
    repartitionStatutFactures: mapToRows(factureStatutMap),
    sessionDurations: {
      hubMs: dur.hubMs,
      societesTotalMs: dur.societesTotalMs,
      grandTotalMs: dur.grandTotalMs,
      societesRows: societesDurRows,
      currentSocieteCode: socCode,
      currentSocieteMs,
    },
  };
}
