/**
 * Lignes hub (établissements + participations + filiales) pour la vue Espaces société / registre IndexedDB.
 */
import {
  getExercicesHubSnapshot,
  readExerciceEtablissementsHub,
  readExerciceParticipationsHub,
} from './storage/storageHubExercice.js';
import { formatDenominationSociale } from './formatDenominationSociale.js';
import { isParticipationFilialeRole } from './reseauTierUtils.js';
import { PlatformWorkspacesDB } from './storage/storagePlatformWorkspaces.js';

function normSiret14(s) {
  return String(s || '').replace(/\D/g, '').slice(0, 14);
}

/**
 * @param {string} userId
 * @param {string} societeCodeInterne
 * @returns {{ success: boolean, exerciceActifId: string|null, etablissements: object[], nombreEtablissements?: number, error?: string }}
 */
export function getEtablissementsPourSocieteHub(userId, societeCodeInterne) {
  const uid = String(userId || '').trim();
  const sc = String(societeCodeInterne || '').trim();
  if (!uid || !sc) {
    return { success: false, exerciceActifId: null, etablissements: [], error: 'Société ou session invalide.' };
  }
  const snap = getExercicesHubSnapshot(uid, sc);
  const activeId = snap.activeId || null;
  if (!activeId) {
    return { success: false, exerciceActifId: null, etablissements: [], error: 'Aucun exercice actif pour cette société.' };
  }
  const r = readExerciceEtablissementsHub(uid, sc, activeId);
  if (!r.success) {
    return {
      success: false,
      exerciceActifId: activeId,
      etablissements: [],
      error: r.error || 'Lecture des établissements impossible.',
    };
  }
  const etablissements = Array.isArray(r.etablissements) ? r.etablissements : [];
  return {
    success: true,
    exerciceActifId: activeId,
    etablissements,
    nombreEtablissements:
      typeof r.nombreEtablissements === 'number' ? r.nombreEtablissements : etablissements.length,
    siretSocietePrincipal: r.siretSocietePrincipal || '',
  };
}

function participationToRegistreRow(p, kind) {
  const siretRaw = String(p?.siret ?? p?.SIRET ?? '').replace(/\s/g, '');
  const societe = formatDenominationSociale(String(p?.societe ?? '').trim());
  return {
    __kind: kind,
    denomination: societe || '—',
    siret: siretRaw,
    numeroSIRET: siretRaw,
    codeInterne: String(p?.codeInterne ?? p?.code_interne ?? '').trim(),
  };
}

/**
 * Lignes fusionnées : établissements (exercice actif), participations hors filiales, filiales (même hub juridique).
 * @returns {{
 *   success: boolean,
 *   exerciceActifId: string|null,
 *   rows: object[],
 *   nombreEtablissements: number,
 *   nombreParticipations: number,
 *   countsDetail: { etablissements: number, participations: number, filiales: number },
 *   participationsReadError: string,
 *   siretSocietePrincipal: string,
 *   error?: string,
 * }}
 */
export function getLignesRegistreEspacesHub(userId, societeCodeInterne) {
  const uid = String(userId || '').trim();
  const sc = String(societeCodeInterne || '').trim();
  if (!uid || !sc) {
    return {
      success: false,
      exerciceActifId: null,
      rows: [],
      nombreEtablissements: 0,
      nombreParticipations: 0,
      countsDetail: { etablissements: 0, participations: 0, filiales: 0 },
      participationsReadError: '',
      siretSocietePrincipal: '',
      error: 'Société ou session invalide.',
    };
  }
  const et = getEtablissementsPourSocieteHub(uid, sc);
  if (!et.success || !et.exerciceActifId) {
    return {
      success: false,
      exerciceActifId: et.exerciceActifId || null,
      rows: [],
      nombreEtablissements: 0,
      nombreParticipations: 0,
      countsDetail: { etablissements: 0, participations: 0, filiales: 0 },
      participationsReadError: '',
      siretSocietePrincipal: '',
      error: et.error || 'Lecture impossible.',
    };
  }

  const partRes = readExerciceParticipationsHub(uid, sc, et.exerciceActifId);
  const parts = partRes.success && Array.isArray(partRes.participations) ? partRes.participations : [];
  const horsFil = parts.filter((p) => p && !isParticipationFilialeRole(p));
  const filiales = parts.filter((p) => p && isParticipationFilialeRole(p));

  const etRows = (Array.isArray(et.etablissements) ? et.etablissements : []).map((e) => ({
    ...e,
    __kind: 'etablissement',
  }));
  const partRows = horsFil.map((p) => participationToRegistreRow(p, 'participation'));
  const filRows = filiales.map((p) => participationToRegistreRow(p, 'filiale'));

  const rows = [...etRows, ...partRows, ...filRows];

  return {
    success: true,
    exerciceActifId: et.exerciceActifId,
    rows,
    nombreEtablissements:
      typeof et.nombreEtablissements === 'number' ? et.nombreEtablissements : etRows.length,
    nombreParticipations:
      partRes.success && typeof partRes.nombreParticipations === 'number'
        ? partRes.nombreParticipations
        : parts.length,
    countsDetail: {
      etablissements: etRows.length,
      participations: partRows.length,
      filiales: filRows.length,
    },
    participationsReadError: partRes.success ? '' : String(partRes.error || 'Lecture participations impossible.'),
    siretSocietePrincipal: et.siretSocietePrincipal || '',
  };
}

/** Clé stable pour sélection / cases à cocher (table Espaces société). */
export function registreRowSelectionKey(row, idx) {
  if (!row || typeof row !== 'object') return `row_${idx}`;
  const kind = String(row.__kind || 'etablissement');
  const code = String(row?.codeInterne || '').trim();
  if (code) return `${kind}_${code}`;
  const siret = normSiret14(row?.siret || row?.numeroSIRET);
  if (siret.length >= 9) return `${kind}_siret_${siret}`;
  return `${kind}_row_${idx}`;
}

/** Métadonnée `source` pour persistance registre IndexedDB (traçabilité). */
export function workspacePutSourceForRegistreRow(row) {
  if (row?.__kind === 'filiale') return 'workspaceAssignmentFiliale';
  if (row?.__kind === 'participation') return 'workspaceAssignmentParticipation';
  return 'workspaceAssignmentEtab';
}

export function workspacePutSourceBulkForRegistreRow(row) {
  if (row?.__kind === 'filiale') return 'workspaceAssignmentFilialeBulk';
  if (row?.__kind === 'participation') return 'workspaceAssignmentParticipationBulk';
  return 'workspaceAssignmentEtabBulk';
}

export function formatSiretEtabDisplay(raw) {
  const d = normSiret14(raw);
  if (d.length !== 14) return raw ? String(raw).trim() : '—';
  return `${d.slice(0, 9)} ${d.slice(9)}`;
}

function hubRowToRegistrySyncEntry(row, societeCode, raisonSocialeFallback) {
  const siretNorm = normSiret14(row?.siret || row?.numeroSIRET);
  if (siretNorm.length !== 14) return null;
  const raisonSociale = formatDenominationSociale(
    String(row?.denomination || '').trim() ||
      raisonSocialeFallback ||
      (row?.__kind === 'filiale'
        ? 'Filiale'
        : row?.__kind === 'participation'
          ? 'Participation'
          : 'Établissement')
  );
  if (!raisonSociale) return null;
  return {
    siretNorm,
    raisonSociale,
    payload: {
      source: 'sync_auto_registre_hub',
      hubKind: row?.__kind || 'etablissement',
      hubSource: workspacePutSourceForRegistreRow(row),
      siret: siretNorm,
      societeCode: String(societeCode || '').trim(),
    },
  };
}

/**
 * Lit le hub dossier (établ. / participations / filiales) et synchronise le registre en une passe.
 */
export async function syncRegistreEspacesHubToPlatformRegistry(
  userId,
  societeCodeInterne,
  opts = {}
) {
  const hub = getLignesRegistreEspacesHub(userId, societeCodeInterne);
  const sc = String(societeCodeInterne || '').trim();
  const fallback = String(opts.raisonSocialeFallback || '').trim() || 'Fiche réseau';
  const entries = [];
  for (const row of hub.rows || []) {
    const entry = hubRowToRegistrySyncEntry(row, sc, fallback);
    if (entry) entries.push(entry);
  }
  const sync =
    entries.length > 0
      ? await PlatformWorkspacesDB.syncRegistryFromHubEntries(entries)
      : { success: true, created: 0, updated: 0, skipped: 0, total: 0 };
  return { ...hub, sync };
}
