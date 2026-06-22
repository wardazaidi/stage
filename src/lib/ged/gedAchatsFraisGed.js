/**
 * Archivage GED — Achats :
 * - NDF → Notes de frais › Notes de frais ;
 * - IK → Frais kilométriques › Documents mensuels IK.
 */
import {
  listAllDocuments,
  saveDocumentRecord,
  updateDocumentRecord,
} from '../documentIndexedDb.js';
import { encodeGedModuleHtmlForArchive, GED_MODULE_ARCHIVE_MIME } from './gedHtmlToPdf.js';
import { buildHtmlDocumentCommercial } from '../gestionCommerciale/gestionCommercialeGed.js';
import { formatDateFr } from '../gestionCommerciale/gestionCommercialeDoc.js';

export const ACHATS_NDF_GED = {
  rubriqueId: 'achats',
  moduleId: 'notesDeFrais',
  sousRubriqueId: 'notes_de_frais',
};

export const ACHATS_IK_GED = {
  rubriqueId: 'achats',
  moduleId: 'fraisKilometriques',
  sousRubriqueId: 'documents_mensuels',
};

/** @deprecated Préférer {@link ACHATS_NDF_GED} ou {@link gedLocationAchatsFrais}. */
export const ACHATS_FRAIS_GED = ACHATS_NDF_GED;

/** @param {'ndf'|'ik'} kind */
export function gedLocationAchatsFrais(kind) {
  return kind === 'ik' ? ACHATS_IK_GED : ACHATS_NDF_GED;
}

const TYPE_LABELS = {
  ndf: 'Note de frais',
  ik: 'Indemnités kilométriques',
};

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isPlaceholderAchatsGedId(documentId) {
  const s = String(documentId ?? '').trim();
  if (!s) return true;
  return (
    s.startsWith('demo-ged-ndf-') ||
    s.startsWith('demo-ged-ik-') ||
    s.startsWith('demo-ged-')
  );
}

/** @param {'ndf'|'ik'} kind */
export function gedTagsAchatsFrais(kind, numero, codeExercice = '', ym = '') {
  const tags = ['achats-frais', `type:${kind}`, `numero:${String(numero || '').trim()}`];
  const ex = String(codeExercice || '').trim();
  if (ex) tags.push(`exercice:${ex}`);
  if (ym) tags.push(`mois:${ym}`);
  return tags;
}

export function documentGedCorrespondAchatsFrais(doc, exerciceId, kind, numero, codeExercice = '', ym = '') {
  if (!doc) return false;
  if (exerciceId && String(doc.exerciceId || '') !== String(exerciceId)) return false;
  const tags = doc.tags || [];
  const need = gedTagsAchatsFrais(kind, numero, codeExercice, ym);
  return need.every((t) => tags.includes(t));
}

export async function findGedAchatsFraisArchive(exerciceId, kind, numero, codeExercice = '', ym = '') {
  const all = await listAllDocuments();
  return (
    all.find((d) => documentGedCorrespondAchatsFrais(d, exerciceId, kind, numero, codeExercice, ym)) ||
    null
  );
}

export async function resolveGedAchatsFraisDocumentId(
  exerciceId,
  kind,
  numero,
  storedDocumentId = null,
  codeExercice = '',
  ym = '',
) {
  if (storedDocumentId != null && storedDocumentId !== '' && !isPlaceholderAchatsGedId(storedDocumentId)) {
    return Number(storedDocumentId) || storedDocumentId;
  }
  const found = await findGedAchatsFraisArchive(exerciceId, kind, numero, codeExercice, ym);
  return found?.id ?? null;
}

function metaAchatsFraisGed({ exerciceId, kind, numero, codeExercice, ym, raisonSociale, fileSize }) {
  const loc = gedLocationAchatsFrais(kind);
  const label = TYPE_LABELS[kind] || 'Pièce achats';
  const ymPart = ym ? `_${ym}` : '';
  const fileName = `${label}_${String(numero || 'piece').trim()}_${codeExercice || 'EX'}${ymPart}.pdf`.replace(
    /\s+/g,
    '_',
  );
  return {
    name: ym ? `${label} ${ym} — ${numero || 'pièce'}` : `${label} ${numero || 'pièce'}`,
    rubriqueId: loc.rubriqueId,
    moduleId: loc.moduleId,
    sousRubriqueId: loc.sousRubriqueId,
    categorie: loc.sousRubriqueId,
    exerciceId: exerciceId || null,
    codeExercice: codeExercice || null,
    tags: gedTagsAchatsFrais(kind, numero, codeExercice, ym),
    description: `${label} — ${raisonSociale ? `${raisonSociale} · ` : ''}${codeExercice || ''} · ${numero}${ym ? ` · ${ym}` : ''}`,
    fileName,
    fileType: GED_MODULE_ARCHIVE_MIME,
    fileSize,
    dateUpload: new Date().toISOString(),
  };
}

function ndfLignesPourHtml(doc) {
  return (doc?.lignes || []).map((l) => ({
    designation: [l.libelle, l.fournisseur, l.lieu].filter(Boolean).join(' — ') || 'Ligne',
    quantite: 1,
    prixUnitaireHT: l.montantHT ?? 0,
    tauxTVA: l.tauxTva ?? l.tauxTVA ?? 20,
    unite: l.devise && l.devise !== 'EUR' ? l.devise : 'u',
  }));
}

function ikLignesPourHtml(doc) {
  return (doc?.lignes || []).map((l) => ({
    designation: l.designation || 'Indemnité kilométrique',
    quantite: l.quantite ?? 0,
    prixUnitaireHT: l.prixUnitaireHT ?? l.prixUnitaire ?? 0,
    tauxTVA: l.tauxTVA ?? 0,
    unite: 'km',
  }));
}

export function buildHtmlNdfDocument({ titre, emetteur, doc, extraLines = [] }) {
  const mapped = {
    ...doc,
    dateFacture: doc.dateCreation || doc.dateFacture,
    objet: `Note de frais ${doc.numero || ''}`,
    clientDenomination: doc.valideeParNom || 'Collaborateur',
    lignes: ndfLignesPourHtml(doc),
  };
  return buildHtmlDocumentCommercial({
    titre,
    emetteur,
    doc: mapped,
    type: 'facture',
    extraLines,
  });
}

export function buildHtmlIkMoisDocument({ titre, emetteur, doc, extraLines = [] }) {
  const ym = doc.objetMois || '';
  const mapped = {
    ...doc,
    dateFacture: doc.dateValidation || doc.dateCreation,
    objet: `Indemnités kilométriques — ${ym}`,
    lignes: ikLignesPourHtml(doc),
  };
  const moisLine = ym ? `<p><strong>Mois civil</strong> : ${escapeHtml(formatMoisLabel(ym))}</p>` : '';
  const base = buildHtmlDocumentCommercial({
    titre,
    emetteur,
    doc: mapped,
    type: 'facture',
    extraLines,
  });
  return base.replace('<div class="dates">', `${moisLine}<div class="dates">`);
}

function formatMoisLabel(ym) {
  const parts = String(ym || '').split('-');
  if (parts.length < 2) return ym;
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10) - 1;
  if (!Number.isFinite(y) || !Number.isFinite(mo)) return ym;
  const dt = new Date(y, mo, 1);
  const s = dt.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : ym;
}

export async function archiverAchatsFraisGed({
  html,
  exerciceId,
  kind,
  numero,
  codeExercice = '',
  ym = '',
  raisonSociale = '',
  documentId = null,
}) {
  const { buffer: buf } = await encodeGedModuleHtmlForArchive(html);
  const meta = metaAchatsFraisGed({
    exerciceId,
    kind,
    numero,
    codeExercice,
    ym,
    raisonSociale,
    fileSize: buf.byteLength,
  });

  if (documentId != null && documentId !== '') {
    try {
      const id = await updateDocumentRecord(documentId, meta, buf);
      return { documentId: id, fileName: meta.fileName, updated: true };
    } catch {
      /* recréer */
    }
  }

  const id = await saveDocumentRecord(meta, buf);
  return { documentId: id, fileName: meta.fileName, updated: false };
}
