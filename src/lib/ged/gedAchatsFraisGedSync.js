/**
 * Synchronisation NDF / IK vers la GED (IndexedDB).
 */
import { dispatchFinaxisDataSaved } from '../societeHubSync.js';
import { getAdminAccounts } from '../storageKeys.js';
import { isDemoOwnerAccount } from '../demoMaSocieteRepair.js';
import {
  readExerciceFraisKmHub,
  readExerciceNotesDeFraisHub,
  persistExerciceJuridiqueNotesDeFraisHub,
  persistExerciceJuridiqueFraisKmHub,
} from '../storage/storageHubExercice.js';
import { buildEmetteurFromJuridique } from '../gestionCommerciale/gestionCommercialeDoc.js';
import { recalcNdfDocumentTotals } from '../ndfHubDocument.js';
import {
  archiverAchatsFraisGed,
  buildHtmlIkMoisDocument,
  buildHtmlNdfDocument,
  isPlaceholderAchatsGedId,
  resolveGedAchatsFraisDocumentId,
} from './gedAchatsFraisGed.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? '',
  ).trim();
}

/** NDF archivée en GED à la transmission (statut Envoyée). */
export function ndfShouldSyncToGed(doc) {
  return String(doc?.statut || '').trim() === 'Envoyée';
}

/** IK : document mensuel validé pour la saisie. */
export function ikShouldSyncToGed(doc) {
  const st = String(doc?.statut || '').trim();
  return st === 'Validée' || st === 'Envoyée';
}

/**
 * @returns {{ codeExercice: string, exerciceId: string, societeCode: string, adminId: string, emetteur: object }[]}
 */
export function listDemoHubExerciceTargets(options = {}) {
  const targetSiret = options.siret
    ? String(options.siret || '')
        .replace(/\D/g, '')
        .slice(0, 14)
    : null;
  const seen = new Set();
  const targets = [];
  const { administrateurs } = getAdminAccounts();

  for (const admin of administrateurs || []) {
    if (!isDemoOwnerAccount(admin)) continue;
    const adminId = String(admin.id || '').trim();
    const list = admin?.getSocietes?.() ?? admin?.societes ?? [];
    for (const soc of list) {
      if (!soc) continue;
      const socSiret = String(soc.siret || '')
        .replace(/\D/g, '')
        .slice(0, 14);
      if (targetSiret && socSiret !== targetSiret) continue;
      const societeCode = readSocCode(soc);
      const exercices = Array.isArray(soc.exercices) ? soc.exercices : [];
      for (const ex of exercices) {
        const codeExercice = String(ex?.codeExercice ?? ex?.id ?? '').trim();
        const exerciceId = String(ex?.id ?? '').trim();
        if (!codeExercice || !exerciceId || !societeCode || !adminId || seen.has(codeExercice)) continue;
        seen.add(codeExercice);
        const core = ex.juridique || soc.juridique || {};
        const fiscal = ex.fiscal || {};
        const emetteur = buildEmetteurFromJuridique(core, fiscal.numeroTVA);
        targets.push({ codeExercice, exerciceId, societeCode, adminId, emetteur });
      }
    }
  }
  return targets;
}

export async function syncNdfDocumentToGed({ doc, exerciceId, codeExercice, emetteur }) {
  if (!doc || !exerciceId || !ndfShouldSyncToGed(doc)) return doc;

  const em = {
    denomination: emetteur?.denomination || emetteur?.raisonSociale || doc.raisonSocialeSnapshot || '',
    siret: emetteur?.siret || '',
  };
  const cy = doc.cycleCommercial || {};
  const extraLines = [
    doc.dateValidation ? `Validée le ${doc.dateValidation}` : '',
    cy.envoyeLe ? `Transmise le ${cy.envoyeLe}` : '',
    cy.canalEnvoi ? `Canal : ${cy.canalEnvoi}` : '',
    doc.statut ? `Statut : ${doc.statut}` : '',
  ].filter(Boolean);

  const html = buildHtmlNdfDocument({
    titre: `Note de frais ${doc.numero}`,
    emetteur: em,
    doc,
    extraLines,
  });

  const documentId = await resolveGedAchatsFraisDocumentId(
    exerciceId,
    'ndf',
    doc.numero,
    isPlaceholderAchatsGedId(doc.gedDocumentId) ? null : doc.gedDocumentId,
    codeExercice,
  );

  const { documentId: newId } = await archiverAchatsFraisGed({
    html,
    exerciceId,
    kind: 'ndf',
    numero: doc.numero,
    codeExercice,
    raisonSociale: em.denomination,
    documentId,
  });

  return {
    ...doc,
    gedDocumentId: newId,
    gedArchiveAt: doc.gedArchiveAt || new Date().toISOString(),
  };
}

export async function syncIkMoisDocumentToGed({ doc, ym, exerciceId, codeExercice, emetteur }) {
  if (!doc || !exerciceId || !ym || !ikShouldSyncToGed(doc)) return doc;

  const em = {
    denomination: emetteur?.denomination || emetteur?.raisonSociale || doc.raisonSocialeSnapshot || '',
    siret: emetteur?.siret || '',
  };
  const extraLines = [
    doc.dateValidation ? `Validée le ${doc.dateValidation}` : '',
    doc.valideeParNom ? `Validée par : ${doc.valideeParNom}` : '',
    doc.statut ? `Statut : ${doc.statut}` : '',
  ].filter(Boolean);

  const html = buildHtmlIkMoisDocument({
    titre: `Indemnités kilométriques ${ym}`,
    emetteur: em,
    doc,
    extraLines,
  });

  const documentId = await resolveGedAchatsFraisDocumentId(
    exerciceId,
    'ik',
    doc.numero,
    isPlaceholderAchatsGedId(doc.gedDocumentId) ? null : doc.gedDocumentId,
    codeExercice,
    ym,
  );

  const { documentId: newId } = await archiverAchatsFraisGed({
    html,
    exerciceId,
    kind: 'ik',
    numero: doc.numero,
    codeExercice,
    ym,
    raisonSociale: em.denomination,
    documentId,
  });

  return {
    ...doc,
    gedDocumentId: newId,
    gedArchiveAt: doc.gedArchiveAt || new Date().toISOString(),
  };
}

/** Synchronise tous les documents IK d’un map mois → doc. */
export async function syncIkDocumentsMoisMap(docsMap, ctx) {
  const out = { ...(docsMap || {}) };
  for (const [ym, doc] of Object.entries(out)) {
    if (!doc || typeof doc !== 'object') continue;
    out[ym] = await syncIkMoisDocumentToGed({ doc, ym, ...ctx });
  }
  return out;
}

/**
 * Synchronise NDF + IK pour le compte démo (tous exercices).
 */
export async function syncAchatsFraisGedForDemoAccount(options = {}) {
  const targets = listDemoHubExerciceTargets(options);
  let ndfSynced = 0;
  let ikSynced = 0;

  for (const { adminId, societeCode, exerciceId, codeExercice, emetteur } of targets) {
    const ndfPack = readExerciceNotesDeFraisHub(adminId, societeCode, exerciceId);
    if (ndfPack.success && ndfPack.document) {
      const rawDoc = ndfPack.document;
      if (ndfShouldSyncToGed(rawDoc)) {
        const synced = await syncNdfDocumentToGed({
          doc: rawDoc,
          exerciceId,
          codeExercice,
          emetteur,
        });
        persistExerciceJuridiqueNotesDeFraisHub(adminId, societeCode, exerciceId, {
          document: recalcNdfDocumentTotals(synced),
        });
        ndfSynced += 1;
      }
    }

    const ikPack = readExerciceFraisKmHub(adminId, societeCode, exerciceId);
    if (ikPack.success) {
      const docs = ikPack.fraisKmDocumentsMois || {};
      const trajets = ikPack.trajetsParDate || {};
      const moisV = ikPack.fraisKmMoisValides || [];
      const moisVer = ikPack.fraisKmMoisVerrouilles || [];
      const decl = ikPack.fraisKmDeclotureRequests || [];
      let changed = false;
      const nextDocs = { ...docs };
      for (const ym of Object.keys(nextDocs)) {
        const doc = nextDocs[ym];
        if (!ikShouldSyncToGed(doc)) continue;
        const synced = await syncIkMoisDocumentToGed({
          doc,
          ym,
          exerciceId,
          codeExercice,
          emetteur,
        });
        if (synced.gedDocumentId !== doc.gedDocumentId) changed = true;
        nextDocs[ym] = synced;
        ikSynced += 1;
      }
      if (changed) {
        persistExerciceJuridiqueFraisKmHub(adminId, societeCode, exerciceId, trajets, moisVer, {
          fraisKmMoisValides: moisV,
          fraisKmDeclotureRequests: decl,
          fraisKmDocumentsMois: nextDocs,
        });
      }
    }
  }

  dispatchFinaxisDataSaved();
  return { ok: true, ndfSynced, ikSynced, exercices: targets.length };
}
