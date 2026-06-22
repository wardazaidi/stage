/**
 * Archivage GED des pièces gestion commerciale (ventes › devis / factures / avoirs).
 */
import {
  listAllDocuments,
  saveDocumentRecord,
  updateDocumentRecord,
} from '../documentIndexedDb.js';
import { encodeGedModuleHtmlForArchive, GED_MODULE_ARCHIVE_MIME } from '../ged/gedHtmlToPdf.js';
import { formatDateFr, labelModeReglementCommercial } from './gestionCommercialeDoc.js';

export const GC_COMMERCIAL_GED = {
  rubriqueId: 'ventes',
  moduleId: 'gedPiecesVentes',
  sousRubriqueByType: {
    devis: 'devis',
    facture: 'factures_clients',
    avoir: 'avoirs_clients',
  },
};

const TYPE_LABELS = {
  devis: 'Devis',
  facture: 'Facture',
  avoir: 'Avoir',
};

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Tags pour retrouver un document commercial en GED. */
export function gedTagsCommercial(type, numero, codeExercice = '') {
  const tags = ['gestion-commerciale', `type:${type}`, `numero:${String(numero || '').trim()}`];
  const ex = String(codeExercice || '').trim();
  if (ex) tags.push(`exercice:${ex}`);
  return tags;
}

export function documentGedCorrespondCommercial(doc, exerciceId, type, numero, codeExercice = '') {
  if (!doc) return false;
  if (exerciceId && String(doc.exerciceId || '') !== String(exerciceId)) return false;
  const tags = doc.tags || [];
  const need = gedTagsCommercial(type, numero, codeExercice);
  return need.every((t) => tags.includes(t));
}

export async function findGedCommercialArchive(exerciceId, type, numero, codeExercice = '') {
  const all = await listAllDocuments();
  return (
    all.find((d) => documentGedCorrespondCommercial(d, exerciceId, type, numero, codeExercice)) ||
    null
  );
}

/** Identifiants factices du seed démo (à remplacer par un id IndexedDB réel). */
export function isPlaceholderGedDocumentId(documentId) {
  const s = String(documentId ?? '').trim();
  if (!s) return true;
  return s.startsWith('demo-ged-');
}

export async function resolveGedCommercialDocumentId(
  exerciceId,
  type,
  numero,
  storedDocumentId = null,
  codeExercice = '',
) {
  if (
    storedDocumentId != null &&
    storedDocumentId !== '' &&
    !isPlaceholderGedDocumentId(storedDocumentId)
  ) {
    return Number(storedDocumentId) || storedDocumentId;
  }
  const found = await findGedCommercialArchive(exerciceId, type, numero, codeExercice);
  return found?.id ?? null;
}

function sousRubriqueForType(type) {
  return GC_COMMERCIAL_GED.sousRubriqueByType[type] || 'devis';
}

function metaDocumentCommercialGed({
  exerciceId,
  codeExercice,
  type,
  numero,
  raisonSociale = '',
  fileSize,
}) {
  const sousRubriqueId = sousRubriqueForType(type);
  const labelType = TYPE_LABELS[type] || type;
  const fileName = `${labelType}_${String(numero || 'piece').trim()}_${codeExercice || 'EX'}.pdf`.replace(
    /\s+/g,
    '_',
  );
  const name = `${labelType} ${numero || 'pièce'}`;
  return {
    name,
    rubriqueId: GC_COMMERCIAL_GED.rubriqueId,
    moduleId: GC_COMMERCIAL_GED.moduleId,
    sousRubriqueId,
    categorie: sousRubriqueId,
    exerciceId: exerciceId || null,
    codeExercice: codeExercice || null,
    tags: gedTagsCommercial(type, numero, codeExercice),
    description: `${labelType} client — ${raisonSociale ? `${raisonSociale} · ` : ''}${codeExercice || ''} · ${numero}`,
    fileName,
    fileType: GED_MODULE_ARCHIVE_MIME,
    fileSize,
    dateUpload: new Date().toISOString(),
  };
}

function lignesTableHtml(doc) {
  const lignes = doc?.lignes;
  if (!Array.isArray(lignes) || !lignes.length) return '';
  const rows = lignes
    .map((l) => {
      const qty = l.quantite || 0;
      const puHT = l.prixUnitaireHT ?? l.prixUnitaire ?? 0;
      const taux = l.tauxTVA ?? 20;
      const unite = l.unite ? ` ${escapeHtml(l.unite)}` : '';
      const mtHT = qty * puHT;
      const mtTVA = Math.round(mtHT * (taux / 100) * 100) / 100;
      const mtTTC = mtHT + mtTVA;
      return `<tr><td>${escapeHtml(l.designation || '')}</td><td>${qty}${unite}</td><td>${Number(puHT).toFixed(2)} € HT</td><td>${taux}%</td><td>${mtTTC.toFixed(2)} €</td></tr>`;
    })
    .join('');
  return `<table><thead><tr><th>Désignation</th><th>Qté</th><th>P.U. HT</th><th>TVA</th><th>Montant TTC</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function blocPartieHtml(titre, lines) {
  const body = (lines || []).filter(Boolean).map((l) => `<div>${l}</div>`).join('');
  if (!body) return '';
  return `<div class="partie"><strong>${escapeHtml(titre)}</strong>${body}</div>`;
}

function buildEmetteurHtml(emetteur, docEmetteur) {
  const e = { ...emetteur, ...(docEmetteur || {}) };
  const addr = [e.adresse, [e.codePostal, e.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return blocPartieHtml('Émetteur', [
    escapeHtml(e.denomination || '—'),
    e.formeJuridique ? escapeHtml(e.formeJuridique) : '',
    e.siret ? `SIRET ${escapeHtml(e.siret)}` : '',
    e.numeroRCS ? `RCS ${escapeHtml(e.numeroRCS)}` : '',
    e.numeroTVA ? `N° TVA ${escapeHtml(e.numeroTVA)}` : '',
    e.capitalSocial !== '' && e.capitalSocial != null
      ? `Capital social : ${escapeHtml(String(e.capitalSocial))} €`
      : '',
    addr ? escapeHtml(addr) : '',
    e.iban ? `IBAN : ${escapeHtml(e.iban)}` : '',
    e.bic ? `BIC : ${escapeHtml(e.bic)}` : '',
  ]);
}

function reglementHtml(doc) {
  const mode = doc.modeReglement ? labelModeReglementCommercial(doc.modeReglement) : '';
  const lines = [];
  if (mode) lines.push(`Mode de règlement : ${escapeHtml(mode)}`);
  const iban = doc.iban || doc.emetteur?.iban;
  const bic = doc.bic || doc.emetteur?.bic;
  if (iban) lines.push(`IBAN : ${escapeHtml(iban)}`);
  if (bic) lines.push(`BIC : ${escapeHtml(bic)}`);
  if (!lines.length) return '';
  return blocPartieHtml('Règlement', lines);
}

function buildClientHtml(doc) {
  const c = doc.client || {};
  const denom = c.denomination || doc.clientDenomination || '—';
  const siret = c.siret || doc.clientSiret || '';
  const addr = [c.adresse, [c.codePostal, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return blocPartieHtml('Client', [
    escapeHtml(denom),
    siret ? `SIRET ${escapeHtml(siret)}` : '',
    addr ? escapeHtml(addr) : '',
    c.email ? `E-mail : ${escapeHtml(c.email)}` : '',
    c.telephone ? `Tél. : ${escapeHtml(c.telephone)}` : '',
  ]);
}

function tvaRecapHtml(doc) {
  const rows = doc.tvaParTaux || [];
  if (!rows.length) return '';
  const trs = rows
    .map(
      (r) =>
        `<tr><td>${r.taux} %</td><td>${Number(r.baseHT).toFixed(2)} €</td><td>${Number(r.montantTVA).toFixed(2)} €</td></tr>`,
    )
    .join('');
  return `<table class="recap-tva"><caption>Ventilation TVA</caption><thead><tr><th>Taux</th><th>Base HT</th><th>TVA</th></tr></thead><tbody>${trs}</tbody></table>`;
}

/**
 * HTML imprimable d’une pièce commerciale (devis, facture, avoir).
 */
export function buildHtmlDocumentCommercial({
  titre,
  emetteur = {},
  doc = {},
  type = 'devis',
  extraLines = [],
}) {
  const mt = (parseFloat(doc.montantTTC) || 0).toFixed(2);
  const mHT = (parseFloat(doc.montantHT) || 0).toFixed(2);
  const mTVA = (parseFloat(doc.montantTVA) || 0).toFixed(2);
  const metaBlock = (extraLines || [])
    .filter(Boolean)
    .map((line) => `<p class="meta-line">${escapeHtml(line)}</p>`)
    .join('');
  const table = lignesTableHtml(doc);
  const montantsBlock =
    type === 'avoir'
      ? `<p><span class="mt">Montant avoir TTC : ${mt} €</span></p>`
      : `<p>Montant HT : ${mHT} € | Montant TVA : ${mTVA} € | <span class="mt">Total TTC : ${mt} €</span></p>`;
  const refFacture =
    type === 'avoir' && doc.factureNumero
      ? `<p><strong>Facture d’origine</strong> : ${escapeHtml(doc.factureNumero)}</p>`
      : '';
  const statutLine = doc.statut ? `<p><strong>Statut</strong> : ${escapeHtml(doc.statut)}</p>` : '';

  const dates = [];
  if (doc.codeExercice) dates.push(`Exercice : ${escapeHtml(doc.codeExercice)}`);
  if (type === 'devis') {
    if (doc.dateCreation) dates.push(`Date du devis : ${formatDateFr(doc.dateCreation)}`);
    if (doc.dateValidite) dates.push(`Validité jusqu’au : ${formatDateFr(doc.dateValidite)}`);
  }
  if (type === 'facture') {
    if (doc.dateFacture) dates.push(`Date facture : ${formatDateFr(doc.dateFacture)}`);
    if (doc.dateEcheance) dates.push(`Échéance : ${formatDateFr(doc.dateEcheance)}`);
    if (doc.devisNumero) dates.push(`Devis d’origine : ${escapeHtml(doc.devisNumero)}`);
  }
  if (type === 'avoir' && doc.dateAvoir) dates.push(`Date avoir : ${formatDateFr(doc.dateAvoir)}`);

  const objetBlock = doc.objet ? `<p><strong>Objet</strong> : ${escapeHtml(doc.objet)}</p>` : '';
  const refCmd = doc.referenceCommande
    ? `<p><strong>Réf. commande</strong> : ${escapeHtml(doc.referenceCommande)}</p>`
    : '';
  const condPaiement = doc.conditionsPaiement
    ? `<p><strong>Conditions de paiement</strong> : ${escapeHtml(doc.conditionsPaiement)}</p>`
    : '';
  const mentions = doc.mentionsLegales
    ? `<p class="mentions"><em>${escapeHtml(doc.mentionsLegales)}</em></p>`
    : '';

  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(titre)}</title><style>
body{font-family:system-ui,sans-serif;padding:24px;color:#0f172a;max-width:900px;margin:0 auto}
.partie{margin:14px 0;padding:12px 14px;border:1px solid #e2e8f0;border-radius:8px;background:#f8fafc;font-size:14px;line-height:1.5}
.partie strong{display:block;margin-bottom:6px;color:#0f172a}
table{width:100%;border-collapse:collapse;margin:12px 0}
th,td{border:1px solid #e2e8f0;padding:8px;text-align:left}
th{background:#f8fafc}
.recap-tva{max-width:420px}
.mt{font-weight:700;font-size:1.1em}
.meta{color:#475569;font-size:14px}
.mentions{font-size:12px;color:#64748b;margin-top:16px}
.dates{font-size:14px;color:#475569;margin:8px 0}
@media print{button{display:none}}
</style></head><body>
<h1>${escapeHtml(titre)}</h1>
<p class="meta">Archivé GED — Ventes › ${escapeHtml(TYPE_LABELS[type] || type)}</p>
<div class="dates">${dates.map((d) => `<div>${d}</div>`).join('')}</div>
${buildEmetteurHtml(emetteur, doc.emetteur)}
${buildClientHtml(doc)}
${statutLine}
${objetBlock}
${refCmd}
${refFacture}
${metaBlock}
${table}
${tvaRecapHtml(doc)}
${montantsBlock}
${reglementHtml(doc)}
${condPaiement}
${mentions}
<p><button type="button" onclick="window.print()">Imprimer</button></p>
</body></html>`;
}

/**
 * Enregistre ou met à jour une pièce commerciale en GED.
 */
export async function archiverDocumentCommercialGed({
  html,
  exerciceId,
  codeExercice,
  type,
  numero,
  raisonSociale = '',
  documentId = null,
}) {
  const { buffer: buf } = await encodeGedModuleHtmlForArchive(html);
  const meta = metaDocumentCommercialGed({
    exerciceId,
    codeExercice,
    type,
    numero,
    raisonSociale,
    fileSize: buf.byteLength,
  });

  if (documentId != null && documentId !== '') {
    try {
      const id = await updateDocumentRecord(documentId, meta, buf);
      return { documentId: id, fileName: meta.fileName, updated: true };
    } catch {
      /* document supprimé — nouvel enregistrement */
    }
  }

  const id = await saveDocumentRecord(meta, buf);
  return { documentId: id, fileName: meta.fileName, updated: false };
}
