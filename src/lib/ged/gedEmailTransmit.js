/**
 * Transmission GED par e-mail (partage natif ou mailto + téléchargements).
 */
import { getFileArrayBuffer } from '../documentIndexedDb.js';
import {
  resolveGedFileName,
  resolveGedDisplayName,
  ensureGedDocumentNames,
  buildGedEmailDefaultSubject,
  sanitizeGedEmailSubject,
} from './gedDocumentNames.js';
import { resolveGedDocumentMime } from './gedDocumentPreview.js';

export async function loadGedDocumentAsFile(meta, fetchBuffer = getFileArrayBuffer) {
  const norm = ensureGedDocumentNames(meta);
  const buf = await fetchBuffer(norm.id);
  const label = resolveGedDisplayName(norm);
  if (!buf || buf.byteLength === 0) {
    throw new Error(`Fichier vide ou absent : ${label} (id ${norm.id})`);
  }
  const mime = resolveGedDocumentMime(norm);
  const name = resolveGedFileName(norm);
  return new File([buf], name, { type: mime, lastModified: Date.now() });
}

export function buildGedEmailBody({ documents, locationLines = [], intro = '' }) {
  const lines = [
    intro,
    '',
    'Pièces jointes GED :',
    ...documents.map((d, i) => {
      const loc = locationLines[i] || '';
      const n = ensureGedDocumentNames(d);
      return `• ${resolveGedDisplayName(n)} (${resolveGedFileName(n)})${loc ? ` — ${loc}` : ''}`;
    }),
  ].filter((l, i) => i > 0 || l);
  return lines.join('\n').trim();
}

/**
 * @param {{ to: string, subject: string, body: string, documents: object[] }} opts
 * @returns {Promise<{ method: 'share'|'mailto' }>}
 */
export async function transmitGedDocumentsByEmail({ to, subject, body, documents }) {
  if (!documents?.length) throw new Error('Aucun document sélectionné');

  const subj = sanitizeGedEmailSubject(
    String(subject || '').trim() || buildGedEmailDefaultSubject(documents),
  );

  const results = await Promise.allSettled(documents.map((d) => loadGedDocumentAsFile(d)));
  const files = [];
  const errors = [];
  for (const r of results) {
    if (r.status === 'fulfilled') files.push(r.value);
    else errors.push(r.reason?.message || String(r.reason));
  }
  if (!files.length) {
    throw new Error(errors[0] || 'Aucun fichier transmissible');
  }
  const canShareFiles =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    (typeof navigator.canShare !== 'function' || navigator.canShare({ files }));

  if (canShareFiles) {
    await navigator.share({
      files,
      title: subj,
      text: body,
    });
    return { method: 'share', filesCount: files.length, errors };
  }

  const dest = String(to || '').trim();
  const params = new URLSearchParams();
  if (subj) params.set('subject', subj);
  if (body) {
    params.set(
      'body',
      `${body}\n\n—\nLes fichiers ont été téléchargés : joignez-les à votre message depuis le dossier Téléchargements.`,
    );
  }
  const mailto = dest
    ? `mailto:${encodeURIComponent(dest)}?${params.toString()}`
    : `mailto:?${params.toString()}`;
  window.location.href = mailto;

  for (const file of files) {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = file.name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    await new Promise((r) => setTimeout(r, 280));
  }

  return { method: 'mailto', filesCount: files.length, errors };
}
