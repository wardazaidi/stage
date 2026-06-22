/**
 * File d’attente locale (localStorage) des sociétés à lier par SIRET.
 * Clé : utilisateur + société dossier + exercice — voir Liens des sociétés / Lier les sociétés.
 */

export const PENDING_LIEN_SIRET_KEY_PREFIX = 'finaxis:pendingLienSiret:v1:';

/** Pour réécouter les changements de file entre vues / onglets (voir LiensEtablissementsView). */
export function isPendingLienSiretStorageKey(storageKey) {
  return typeof storageKey === 'string' && storageKey.startsWith(PENDING_LIEN_SIRET_KEY_PREFIX);
}

function notifyPendingQueueChanged() {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent('finaxis:pendingLienSiretChanged'));
  } catch (_) {}
}

const STORAGE_PREFIX = PENDING_LIEN_SIRET_KEY_PREFIX;

function buildKey(adminId, societeCodeInterne, exerciceId) {
  return `${STORAGE_PREFIX}${encodeURIComponent(String(adminId || ''))}:${encodeURIComponent(String(societeCodeInterne || ''))}:${encodeURIComponent(String(exerciceId || ''))}`;
}

function normalizeEntries(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  const seen = new Set();
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue;
    const kind = x.kind === 'participation' ? 'participation' : 'etab';
    const codeInterne = String(x.codeInterne || '').trim();
    if (!codeInterne) continue;
    const k = `${kind}:${codeInterne}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push({ kind, codeInterne });
  }
  return out;
}

export function readPendingLienEntries(adminId, societeCodeInterne, exerciceId) {
  if (!adminId || !societeCodeInterne || !exerciceId) return [];
  try {
    const raw = localStorage.getItem(buildKey(adminId, societeCodeInterne, exerciceId));
    if (!raw) return [];
    const j = JSON.parse(raw);
    return normalizeEntries(j?.entries);
  } catch {
    return [];
  }
}

function writePending(adminId, societeCodeInterne, exerciceId, entries) {
  const next = normalizeEntries(entries);
  localStorage.setItem(buildKey(adminId, societeCodeInterne, exerciceId), JSON.stringify({ entries: next }));
  notifyPendingQueueChanged();
}

export function pendingLienStorageKey(kind, codeInterne) {
  const k = kind === 'participation' ? 'participation' : 'etab';
  return `${k}:${String(codeInterne || '').trim()}`;
}

/** Ajoute ou met à jour des entrées (dédoublonnage par kind+codeInterne). */
export function addPendingLienEntries(adminId, societeCodeInterne, exerciceId, newEntries) {
  const cur = readPendingLienEntries(adminId, societeCodeInterne, exerciceId);
  const map = new Map(cur.map((e) => [pendingLienStorageKey(e.kind, e.codeInterne), e]));
  normalizeEntries(newEntries).forEach((e) => {
    map.set(pendingLienStorageKey(e.kind, e.codeInterne), e);
  });
  const next = [...map.values()];
  writePending(adminId, societeCodeInterne, exerciceId, next);
  return next;
}

/** Retire des entrées exactes (kind + codeInterne). */
export function removePendingLienEntries(adminId, societeCodeInterne, exerciceId, toRemove) {
  const removeKeys = new Set(
    normalizeEntries(toRemove).map((e) => pendingLienStorageKey(e.kind, e.codeInterne))
  );
  if (removeKeys.size === 0) return readPendingLienEntries(adminId, societeCodeInterne, exerciceId);
  const cur = readPendingLienEntries(adminId, societeCodeInterne, exerciceId);
  const next = cur.filter((e) => !removeKeys.has(pendingLienStorageKey(e.kind, e.codeInterne)));
  writePending(adminId, societeCodeInterne, exerciceId, next);
  return next;
}

/** Après liaison réussie : retire les fiches concernées de la file. */
export function removePendingAfterSuccessfulLink(
  adminId,
  societeCodeInterne,
  exerciceId,
  rows,
  participationRows,
  lienKind,
  indices
) {
  const toRemove = [];
  const idxs = Array.isArray(indices) ? indices.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0) : [];
  if (lienKind === 'participation') {
    idxs.forEach((pi) => {
      const p = participationRows?.[pi];
      const c = String(p?.codeInterne || '').trim();
      if (c) toRemove.push({ kind: 'participation', codeInterne: c });
    });
  } else {
    idxs.forEach((idx) => {
      const e = rows?.[idx];
      const c = String(e?.codeInterne || '').trim();
      if (c) toRemove.push({ kind: 'etab', codeInterne: c });
    });
  }
  return removePendingLienEntries(adminId, societeCodeInterne, exerciceId, toRemove);
}
