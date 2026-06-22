/**
 * Détection du type de prévisualisation GED (sans téléchargement).
 */

const EXT_MIME = {
  pdf: 'application/pdf',
  html: 'text/html',
  htm: 'text/html',
  txt: 'text/plain',
  csv: 'text/csv',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
};

/** @param {{ fileType?: string, fileName?: string, name?: string }} meta */
export function resolveGedDocumentMime(meta = {}) {
  const raw = String(meta.fileType || '').trim().toLowerCase();
  const base = raw.split(';')[0].trim();
  if (base && base !== 'application/octet-stream') return base;
  const name = String(meta.fileName || meta.name || '');
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : '';
  return EXT_MIME[ext] || base || 'application/octet-stream';
}

/** @returns {'pdf'|'image'|'html'|'text'|'unsupported'} */
export function gedPreviewKind(mime) {
  const m = String(mime || '').toLowerCase();
  if (m === 'application/pdf') return 'pdf';
  if (m.startsWith('image/')) return 'image';
  if (m === 'text/html') return 'html';
  if (m.startsWith('text/')) return 'text';
  return 'unsupported';
}

export function gedPreviewKindFromMeta(meta) {
  return gedPreviewKind(resolveGedDocumentMime(meta));
}
