/**
 * Noms de fichiers GED — évite no_name, extensions manquantes, libellés vides.
 */
import { normalizeGedMeta, gedLocationLabel } from './gedTaxonomy.js';
import { resolveGedDocumentMime } from './gedDocumentPreview.js';

const INVALID_BASE_NAMES = new Set([
  '',
  'document',
  'no_name',
  'no-name',
  'noname',
  'untitled',
  'sans_nom',
  'sans nom',
  'fichier',
  'file',
  'undefined',
  'null',
]);

const MIME_EXT = {
  'application/pdf': '.pdf',
  'text/html': '.html',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
};

function tagValue(tags, prefix) {
  if (!Array.isArray(tags)) return '';
  const t = tags.find((x) => String(x).startsWith(prefix));
  return t ? String(t).slice(prefix.length).trim() : '';
}

/** Caractères interdits (fichiers Windows / e-mail), alignés sur sanitizeBaseName. */
const FORBIDDEN_CHARS_RE = /[/\\?%*:|"<>]/g;

function sanitizeBaseName(raw) {
  let s = String(raw ?? '')
    .trim()
    .replace(FORBIDDEN_CHARS_RE, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^\.+/, '')
    .slice(0, 180);
  return s;
}

/**
 * Libellé d’objet e-mail à partir d’un document GED (même règles que le nom de fichier, espaces lisibles).
 * @param {object} meta
 */
export function resolveGedSubjectLabel(meta = {}) {
  const norm = ensureGedDocumentNames(meta);
  let base = resolveGedFileName(norm).replace(/\.[a-z0-9]{2,8}$/i, '');
  base = sanitizeBaseName(base);
  if (isInvalidBaseName(base)) {
    base = sanitizeBaseName(buildGedFallbackBaseName(norm));
  }
  if (!base) base = 'document';
  return base.replace(/_/g, ' ').trim();
}

/**
 * Objet e-mail par défaut pour une sélection GED.
 * @param {object[]} documents
 * @param {{ societeLabel?: string }} [opts]
 */
export function buildGedEmailDefaultSubject(documents = [], opts = {}) {
  const list = Array.isArray(documents) ? documents : [];
  if (!list.length) return 'Documents_GED';

  const labels = list.map((d) => resolveGedSubjectLabel(d)).filter(Boolean);
  const socRaw = String(opts.societeLabel || '').trim();
  const soc = socRaw
    ? sanitizeBaseName(socRaw).replace(/_/g, ' ').trim()
    : '';

  if (labels.length === 1) {
    return soc ? `${labels[0]} — ${soc}` : labels[0];
  }
  if (labels.length === 2) {
    const core = `${labels[0]} et ${labels[1]}`;
    return soc ? `${core} — ${soc}` : core;
  }
  const core = `${labels[0]} et ${labels.length - 1} autre${labels.length > 2 ? 's' : ''}`;
  return soc ? `${core} — ${soc}` : core;
}

/**
 * Nettoie un objet saisi ou composé (suppression des caractères interdits).
 * @param {string} raw
 */
export function sanitizeGedEmailSubject(raw) {
  const chunks = String(raw ?? '')
    .split(/\s*—\s*/)
    .map((part) => {
      let s = String(part || '')
        .trim()
        .replace(FORBIDDEN_CHARS_RE, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (!s) return '';
      const underscored = sanitizeBaseName(s).replace(/_/g, ' ').trim();
      return underscored || s.slice(0, 180);
    })
    .filter(Boolean);
  const joined = chunks.join(' — ').slice(0, 200);
  return joined || 'Documents_GED';
}

function isInvalidBaseName(base) {
  const lower = String(base || '').toLowerCase();
  return INVALID_BASE_NAMES.has(lower) || INVALID_BASE_NAMES.has(lower.replace(/\.[a-z0-9]+$/i, ''));
}

/** @param {object} meta */
export function buildGedFallbackBaseName(meta = {}) {
  const tags = meta.tags || [];
  const type = tagValue(tags, 'type:') || meta.categorie || meta.sousRubriqueId || 'piece';
  const numero = tagValue(tags, 'numero:');
  const mois = tagValue(tags, 'mois:');
  const ex = String(meta.codeExercice || tagValue(tags, 'exercice:') || '').trim();
  const id = meta.id != null ? String(meta.id) : '';

  const g = normalizeGedMeta(meta);
  const loc = gedLocationLabel(g.rubriqueId, g.moduleId, g.sousRubriqueId)
    .replace(/\s*›\s*/g, '_')
    .replace(/[^a-zA-Z0-9_àâäéèêëïîôùûüçÀÂÄÉÈÊËÏÎÔÙÛÜÇ-]+/g, '_');

  const parts = [loc, type, numero || mois, ex, id ? `id${id}` : ''].filter(Boolean);
  const joined = parts.join('_').replace(/_+/g, '_');
  return joined || `document_${id || 'ged'}`;
}

/**
 * Nom de fichier avec extension (téléchargement, e-mail, partage).
 * @param {object} meta
 */
export function resolveGedFileName(meta = {}) {
  const mime = resolveGedDocumentMime(meta);
  const ext = MIME_EXT[mime] || '';

  let base = sanitizeBaseName(meta.fileName || meta.name || '');
  if (base && /\.\w{2,8}$/i.test(base)) {
    if (!isInvalidBaseName(base.replace(/\.[a-z0-9]+$/i, ''))) {
      return base;
    }
  }

  if (isInvalidBaseName(base.replace(/\.[a-z0-9]+$/i, ''))) {
    base = sanitizeBaseName(buildGedFallbackBaseName(meta));
  }

  if (!base) base = sanitizeBaseName(buildGedFallbackBaseName(meta));

  if (ext && !base.toLowerCase().endsWith(ext.toLowerCase())) {
    base = base.replace(/\.[a-z0-9]+$/i, '');
    base += ext;
  } else if (!/\.\w{2,8}$/i.test(base) && ext) {
    base += ext;
  }

  return base || `document_${meta.id || 'ged'}${ext || '.bin'}`;
}

/** Libellé affiché (sans extension obligatoire). */
export function resolveGedDisplayName(meta = {}) {
  const file = resolveGedFileName(meta);
  const fromMeta = String(meta.name || '').trim();
  if (fromMeta && !isInvalidBaseName(fromMeta)) return fromMeta;
  return file.replace(/\.[a-z0-9]{2,8}$/i, '').replace(/_/g, ' ') || file;
}

/**
 * Normalise name + fileName sur un enregistrement GED (lecture ou écriture).
 * @param {object} meta
 */
export function ensureGedDocumentNames(meta = {}) {
  const ged = normalizeGedMeta(meta);
  const merged = { ...meta, ...ged };
  const fileName = resolveGedFileName(merged);
  const name = (() => {
    const n = String(meta.name || '').trim();
    if (n && !isInvalidBaseName(n)) return n;
    return resolveGedDisplayName({ ...merged, fileName });
  })();
  return { ...merged, name, fileName };
}
