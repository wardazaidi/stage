/**
 * Bootstrap et synchronisation du cache PostgreSQL (__FINAXIS_API_CACHE__).
 * - Instantané sessionStorage (même utilisateur) pour un premier rendu rapide
 * - Puis synchronisation réseau avec timeout et tentatives avec backoff
 */
import { getSession } from './storageKeys';
import { dispatchFinaxisApiCacheReady } from './finaxisEvents.js';
import {
  closeFinaxisApiCircuit,
  isFinaxisApiCircuitOpen,
  isLikelyUnreachableApiError,
  registerFinaxisCircuitFailure,
  registerFinaxisCircuitSuccess,
} from './finaxisApiCircuit';

export const FINAXIS_API_SNAPSHOT_KEY = '__finaxis_api_snap_v1__';

const MAX_SNAPSHOT_CHARS = 4_500_000;
/** Évite de répéter le même message « API hors ligne » en prod (migrate + /api/storage) */
let finaxisUnreachableLogged = false;

function parseEnvInt(name, fallback) {
  try {
    const v = import.meta.env[name];
    if (v == null || v === '') return fallback;
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
  } catch {
    return fallback;
  }
}

function parseEnvBool(name) {
  try {
    const v = import.meta.env[name];
    if (v == null || v === '') return false;
    return String(v).toLowerCase() === 'true' || v === '1';
  } catch {
    return false;
  }
}

function logFinaxisApiSoftFailure(context, err) {
  if (isLikelyUnreachableApiError(err)) {
    if (import.meta.env.DEV) {
      console.debug(`[FINAXIS] ${context} — API non joignable, poursuite avec cache local / hors ligne.`);
    } else if (!finaxisUnreachableLogged) {
      finaxisUnreachableLogged = true;
      console.info('[FINAXIS] API non joignable — poursuite en mode dégradé (cache local).');
    }
    return;
  }
  console.warn(`FINAXIS: ${context}`, err?.message || err);
}

export function clearFinaxisApiSnapshot() {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(FINAXIS_API_SNAPSHOT_KEY);
  } catch (_) {}
}

async function fetchWithTimeout(url, init, timeoutMs) {
  const ctrl = new AbortController();
  const id = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    window.clearTimeout(id);
  }
}

async function fetchJsonWithRetry(url, init, { timeoutMs, maxAttempts, baseDelayMs }) {
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetchWithTimeout(url, init, timeoutMs);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      registerFinaxisCircuitSuccess();
      return await res.json();
    } catch (e) {
      lastErr = e;
      registerFinaxisCircuitFailure(e);
      if (isLikelyUnreachableApiError(e)) break;
      if (attempt < maxAttempts - 1) {
        const delay = baseDelayMs * 2 ** attempt;
        await new Promise((r) => window.setTimeout(r, delay));
      }
    }
  }
  throw lastErr;
}

async function postMigrateWithRetry(baseUrl, headers, timeoutMs, maxAttempts) {
  const url = `${baseUrl}/api/storage/migrate-namespace`;
  let lastErr;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const res = await fetchWithTimeout(url, { method: 'POST', headers }, timeoutMs);
      if (!res.ok) throw new Error(`migrate ${res.status}`);
      return;
    } catch (e) {
      lastErr = e;
      if (attempt < maxAttempts - 1) {
        await new Promise((r) => window.setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  logFinaxisApiSoftFailure('migration namespace utilisateur (POST /api/storage/migrate-namespace)', lastErr);
}

/**
 * Restaure le cache depuis sessionStorage si l’utilisateur courant correspond.
 * @returns {boolean} true si un instantané valide a été appliqué
 */
export function readSnapshotIntoCache() {
  const session = getSession();
  if (typeof sessionStorage === 'undefined') return false;
  try {
    const raw = sessionStorage.getItem(FINAXIS_API_SNAPSHOT_KEY);
    if (!raw) return false;
    const snap = JSON.parse(raw);
    if (!snap || typeof snap !== 'object' || !snap.payload || typeof snap.payload !== 'object') return false;
    const uid = snap.userId == null ? null : String(snap.userId);
    const sid = session?.id == null ? null : String(session.id);
    if (uid !== sid) return false;
    window.__FINAXIS_API_CACHE__ = { ...snap.payload };
    return true;
  } catch {
    return false;
  }
}

export function persistSnapshotFromCache() {
  const session = getSession();
  if (typeof sessionStorage === 'undefined' || !window.__FINAXIS_API_CACHE__) return;
  try {
    const payload = window.__FINAXIS_API_CACHE__;
    const body = JSON.stringify({
      userId: session ? String(session.id) : null,
      ts: Date.now(),
      payload,
    });
    if (body.length > MAX_SNAPSHOT_CHARS) return;
    sessionStorage.setItem(FINAXIS_API_SNAPSHOT_KEY, body);
  } catch (_) {}
}

/**
 * Télécharge l’état serveur et remplace le cache global.
 */
export async function syncFinaxisApiStorage(apiUrl) {
  const base = apiUrl.replace(/\/$/, '');
  window.VITE_API_URL = apiUrl;

  if (isFinaxisApiCircuitOpen()) {
    dispatchFinaxisApiCacheReady({ source: 'circuit-open' });
    return;
  }

  const timeoutMs = parseEnvInt('VITE_API_FETCH_TIMEOUT_MS', 45000);
  const maxAttempts = parseEnvInt('VITE_API_FETCH_RETRIES', 3);
  const baseDelayMs = parseEnvInt('VITE_API_RETRY_BASE_MS', 600);

  const session = getSession();
  const headers = {};
  if (session && session.id) {
    headers['X-FINAXIS-User-Id'] = session.id;
    headers['X-FINAXIS-User-Type'] = session.type;
  }

  if (session && session.id) {
    await postMigrateWithRetry(base, headers, timeoutMs, maxAttempts);
  }

  if (isFinaxisApiCircuitOpen()) {
    throw new Error('FINAXIS API non joignable (circuit ouvert après migrate)');
  }

  const data = await fetchJsonWithRetry(
    `${base}/api/storage`,
    { headers },
    { timeoutMs, maxAttempts, baseDelayMs }
  );
  const obj = data && typeof data === 'object' ? data : {};
  const prev = window.__FINAXIS_API_CACHE__ && typeof window.__FINAXIS_API_CACHE__ === 'object' ? window.__FINAXIS_API_CACHE__ : {};
  let merged = { ...prev, ...obj };
  try {
    const ts = typeof window.__FINAXIS_ADMIN_ACCOUNTS_LOCAL_TS__ === 'number' ? window.__FINAXIS_ADMIN_ACCOUNTS_LOCAL_TS__ : 0;
    const recentLocal = ts && Date.now() - ts < 45000;
    if (
      recentLocal &&
      prev.adminAccounts != null &&
      obj.adminAccounts != null &&
      JSON.stringify(prev.adminAccounts).length > JSON.stringify(obj.adminAccounts).length
    ) {
      merged = { ...merged, adminAccounts: prev.adminAccounts };
    }
  } catch (_) {}
  window.__FINAXIS_API_CACHE__ = merged;
  persistSnapshotFromCache();

  dispatchFinaxisApiCacheReady({ source: 'network' });
}

/**
 * Hydrate le cache (instantané), lance le premier rendu React, puis synchronise le serveur.
 * Pendant la synchro initiale, `window.__FINAXIS_API_SYNC_PENDING__` est true pour éviter
 * une rafale de POST /api/storage (legacy + React) alors que le circuit n’est pas encore ouvert.
 */
export async function bootstrapFinaxisApiData(apiUrl, { render }) {
  if (!apiUrl || typeof fetch === 'undefined') return;
  if (!window.__FINAXIS_API_CACHE__) window.__FINAXIS_API_CACHE__ = {};
  readSnapshotIntoCache();

  window.__FINAXIS_API_SYNC_PENDING__ = true;
  try {
    render();

    try {
      await syncFinaxisApiStorage(apiUrl);
    } catch (e) {
      logFinaxisApiSoftFailure('synchronisation stockage API (/api/storage)', e);
      registerFinaxisCircuitFailure(e);
      if (!window.__FINAXIS_API_CACHE__) window.__FINAXIS_API_CACHE__ = {};
      dispatchFinaxisApiCacheReady({ source: 'error', error: String(e?.message || e) });
    }
  } finally {
    window.__FINAXIS_API_SYNC_PENDING__ = false;
  }
}
