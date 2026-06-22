/**
 * Synchronisation des pièces gestion commerciale vers la GED (IndexedDB).
 */
import { dispatchFinaxisDataSaved } from '../societeHubSync.js';
import {
  archiverDocumentCommercialGed,
  buildHtmlDocumentCommercial,
  isPlaceholderGedDocumentId,
  resolveGedCommercialDocumentId,
} from './gestionCommercialeGed.js';
import {
  GC_STORAGE_KEY,
  GC_STORAGE_NUMEROS_KEY,
} from './gestionCommercialeParametres.js';
import { listGcCommercialDemoSeedTargets } from './gestionCommercialeSeedApply.js';

function loadGcStorage() {
  let data = {};
  let numeros = {};
  try {
    const raw = localStorage.getItem(GC_STORAGE_KEY);
    data = raw ? JSON.parse(raw) : {};
    const rawN = localStorage.getItem(GC_STORAGE_NUMEROS_KEY);
    numeros = rawN ? JSON.parse(rawN) : {};
  } catch (_) {}
  return { data, numeros };
}

function saveGcStorage(data, numeros) {
  localStorage.setItem(GC_STORAGE_KEY, JSON.stringify(data));
  localStorage.setItem(GC_STORAGE_NUMEROS_KEY, JSON.stringify(numeros));
  dispatchFinaxisDataSaved();
}

/** Pièce éligible à l’archivage GED (aligné sur le cycle métier). */
export function pieceShouldSyncToGed(type, doc) {
  const st = String(doc?.statut || '').trim();
  if (type === 'devis') return st === 'Transmis';
  if (type === 'facture') return st === 'Envoyée';
  if (type === 'avoir') return st === 'Émis' || st === 'Comptabilisé';
  return false;
}

function extraLinesForPiece(type, doc) {
  if (type === 'devis' && doc.transmisLe) {
    return [`Transmis le ${doc.transmisLe}`];
  }
  if (type === 'facture') {
    const cy = doc.cycleCommercial || {};
    const lines = [];
    if (cy.envoyeLe) lines.push(`Envoyée le ${cy.envoyeLe}`);
    if (cy.canalEnvoi) lines.push(`Canal : ${cy.canalEnvoi}`);
    return lines;
  }
  if (type === 'avoir') {
    return [
      doc.dateAvoir ? `Émis le ${doc.dateAvoir}` : '',
      `Type : ${doc.type === 'partiel' ? 'partiel' : 'total'}`,
      doc.statut ? `Statut : ${doc.statut}` : '',
    ].filter(Boolean);
  }
  return [];
}

function titreForPiece(type, doc) {
  const label = type === 'devis' ? 'Devis' : type === 'facture' ? 'Facture' : 'Avoir';
  return `${label} ${doc.numero}`;
}

/**
 * Archive ou met à jour une pièce en GED ; retourne le document enrichi.
 */
export async function syncGcPieceToGed({ type, doc, exerciceId, codeExercice, emetteur }) {
  if (!doc || !exerciceId || !pieceShouldSyncToGed(type, doc)) {
    return doc;
  }

  const em = doc.emetteur || emetteur || {};
  const titre = titreForPiece(type, doc);
  const extraLines = extraLinesForPiece(type, doc);
  const html = buildHtmlDocumentCommercial({
    titre,
    emetteur: em,
    doc,
    type,
    extraLines,
  });

  const storedId = isPlaceholderGedDocumentId(doc.gedDocumentId) ? null : doc.gedDocumentId;
  const documentId = await resolveGedCommercialDocumentId(
    exerciceId,
    type,
    doc.numero,
    storedId,
    codeExercice,
  );

  const { documentId: newId } = await archiverDocumentCommercialGed({
    html,
    exerciceId,
    codeExercice,
    type,
    numero: doc.numero,
    raisonSociale: em.denomination || em.raisonSociale || '',
    documentId,
  });

  return {
    ...doc,
    gedDocumentId: newId,
    gedArchiveAt: doc.gedArchiveAt || new Date().toISOString(),
  };
}

async function mapSyncList(list, type, ctx) {
  const out = [];
  for (const item of list || []) {
    out.push(await syncGcPieceToGed({ type, doc: item, ...ctx }));
  }
  return out;
}

/**
 * Synchronise devis / factures / avoirs d’un bloc exercice vers la GED.
 */
export async function syncGcExerciseBlockToGed({ block, exerciceId, codeExercice, emetteur }) {
  if (!block || !exerciceId) return block;
  const ctx = { exerciceId, codeExercice, emetteur };
  return {
    articles: block.articles || [],
    devis: await mapSyncList(block.devis, 'devis', ctx),
    factures: await mapSyncList(block.factures, 'facture', ctx),
    avoirs: await mapSyncList(block.avoirs, 'avoir', ctx),
  };
}

/**
 * Met à jour la GED pour toutes les pièces éligibles du compte démo (tous exercices).
 * @param {{ siret?: string, codeExercices?: string[] }} [options]
 */
export async function syncGcCommercialGedForDemoAccount(options = {}) {
  const targets = listGcCommercialDemoSeedTargets(options);
  const { data, numeros } = loadGcStorage();
  let piecesSynced = 0;
  let exercicesTraites = 0;

  const countGedPieces = (block) => {
    let n = 0;
    for (const d of block.devis || []) {
      if (pieceShouldSyncToGed('devis', d) && d.gedDocumentId && !isPlaceholderGedDocumentId(d.gedDocumentId)) {
        n += 1;
      }
    }
    for (const f of block.factures || []) {
      if (pieceShouldSyncToGed('facture', f) && f.gedDocumentId && !isPlaceholderGedDocumentId(f.gedDocumentId)) {
        n += 1;
      }
    }
    for (const a of block.avoirs || []) {
      if (pieceShouldSyncToGed('avoir', a) && a.gedDocumentId && !isPlaceholderGedDocumentId(a.gedDocumentId)) {
        n += 1;
      }
    }
    return n;
  };

  for (const { codeExercice, exerciceId, emetteur } of targets) {
    if (!exerciceId || !data[codeExercice]) continue;
    const updated = await syncGcExerciseBlockToGed({
      block: data[codeExercice],
      exerciceId,
      codeExercice,
      emetteur,
    });
    data[codeExercice] = updated;
    exercicesTraites += 1;
    piecesSynced += countGedPieces(updated);
  }

  saveGcStorage(data, numeros);
  return { ok: true, exercicesTraites, piecesSynced, targets: targets.length };
}
