/**
 * Archivage GED des états de rapprochement bancaire (trésorerie › rapprochements).
 */
import {
  listAllDocuments,
  removeDocumentRecord,
  saveDocumentRecord,
  updateDocumentRecord,
} from '../documentIndexedDb.js';
import { encodeGedModuleHtmlForArchive, GED_MODULE_ARCHIVE_MIME } from '../ged/gedHtmlToPdf.js';
import {
  RAPPROCHEMENT_GED,
  gedTagsRapprochement,
  peutDeverrouillerRapprochementGed,
  deverrouillerSessionRapprochementGed,
  upsertSessionRapprochement,
  indexDocumentsGedRapprochementVerrouilles,
  peutSupprimerDocumentGedRapprochement,
} from './rapprochementBancaire.js';

export { indexDocumentsGedRapprochementVerrouilles, peutSupprimerDocumentGedRapprochement };

export function documentGedCorrespondRapprochement(doc, exerciceId, compteNumero, periodeYm) {
  if (!doc) return false;
  if (exerciceId && String(doc.exerciceId || '') !== String(exerciceId)) return false;
  const tags = doc.tags || [];
  const need = gedTagsRapprochement(compteNumero, periodeYm);
  return need.every((t) => tags.includes(t));
}

export async function findGedRapprochementArchive(exerciceId, compteNumero, periodeYm) {
  const all = await listAllDocuments();
  return (
    all.find((d) =>
      documentGedCorrespondRapprochement(d, exerciceId, compteNumero, periodeYm),
    ) || null
  );
}

function metaEtatRapprochementGed({
  exerciceId,
  codeExercice,
  compteNumero,
  periodeYm,
  raisonSociale = '',
  fileSize,
}) {
  const fileName = `Rapprochement_${compteNumero}_${periodeYm}_${codeExercice || 'EX'}.pdf`;
  const name = `Rapprochement ${compteNumero} — ${periodeYm}`;
  return {
    name,
    rubriqueId: RAPPROCHEMENT_GED.rubriqueId,
    moduleId: RAPPROCHEMENT_GED.moduleId,
    sousRubriqueId: RAPPROCHEMENT_GED.sousRubriqueId,
    categorie: RAPPROCHEMENT_GED.sousRubriqueId,
    exerciceId: exerciceId || null,
    codeExercice: codeExercice || null,
    tags: gedTagsRapprochement(compteNumero, periodeYm),
    description: `État de rapprochement bancaire — ${raisonSociale ? `${raisonSociale} · ` : ''}${codeExercice || ''} · compte ${compteNumero} · ${periodeYm}`,
    fileName,
    fileType: GED_MODULE_ARCHIVE_MIME,
    fileSize,
    dateUpload: new Date().toISOString(),
  };
}

/**
 * Enregistre ou met à jour l’état HTML en GED (même compte + mois).
 * @param {object} opts
 * @param {string} opts.html
 * @param {string} opts.exerciceId
 * @param {string} opts.codeExercice
 * @param {string} opts.compteNumero
 * @param {string} opts.periodeYm
 * @param {string} [opts.raisonSociale]
 * @param {number|string} [opts.documentId] — si fourni, remplace le fichier existant
 */
export async function archiverEtatRapprochementGed({
  html,
  exerciceId,
  codeExercice,
  compteNumero,
  periodeYm,
  raisonSociale = '',
  documentId = null,
}) {
  const { buffer: buf } = await encodeGedModuleHtmlForArchive(html);
  const meta = metaEtatRapprochementGed({
    exerciceId,
    codeExercice,
    compteNumero,
    periodeYm,
    raisonSociale,
    fileSize: buf.byteLength,
  });
  const fileName = meta.fileName;

  if (documentId != null && documentId !== '') {
    try {
      const id = await updateDocumentRecord(documentId, meta, buf);
      return { documentId: id, fileName, updated: true };
    } catch {
      /* document supprimé — nouvel enregistrement */
    }
  }

  const id = await saveDocumentRecord(meta, buf);
  return { documentId: id, fileName, updated: false };
}

/**
 * Déverrouille le rapprochement (dernier mois archivé) et supprime le document GED associé.
 * Un nouvel archivage recréera l’état.
 */
export async function deverrouillerRapprochementGed(compta, compteNumero, periodeYm) {
  const check = peutDeverrouillerRapprochementGed(compta, compteNumero, periodeYm);
  if (!check.ok) return { ok: false, message: check.message };
  const docId = check.session.gedDocumentId;
  if (docId != null && docId !== '') {
    try {
      await removeDocumentRecord(docId);
    } catch (e) {
      return {
        ok: false,
        message: e?.message || 'Impossible de supprimer le document GED du rapprochement.',
      };
    }
  }
  const session = deverrouillerSessionRapprochementGed(check.session);
  return {
    ok: true,
    compta: upsertSessionRapprochement(compta, session),
    session,
    gedDocumentSupprime: Boolean(docId),
  };
}

/** Fusionne les index verrouillés de plusieurs exercices (GED). */
export function fusionnerIndexDocumentsGedRapprochementVerrouilles(comptaList) {
  const merged = new Map();
  for (const compta of comptaList || []) {
    if (!compta) continue;
    for (const [id, info] of indexDocumentsGedRapprochementVerrouilles(compta)) {
      merged.set(id, info);
    }
  }
  return merged;
}

/** Id du document GED rapprochement (session ou recherche par tags). */
export async function resolveGedRapprochementDocumentId(
  exerciceId,
  compteNumero,
  periodeYm,
  sessionDocumentId = null,
) {
  if (sessionDocumentId != null && sessionDocumentId !== '') {
    return Number(sessionDocumentId) || sessionDocumentId;
  }
  const found = await findGedRapprochementArchive(exerciceId, compteNumero, periodeYm);
  return found?.id ?? null;
}
