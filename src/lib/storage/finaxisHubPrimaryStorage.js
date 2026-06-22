/**
 * Persistance principale hub + session dans IndexedDB (`FinaxisAppRegistry` → `registryKv`),
 * avec miroir mémoire pour conserver `getStored` / `getRawItem` synchrones après hydratation.
 */
import { STORAGE_KEYS } from './storageConstants.js';
import {
  openFinaxisAppRegistry,
  registryKvGet,
  registryKvSet,
  registryKvDelete,
} from './finaxisAppRegistryDb.js';

const KV_ADMIN = 'hub:adminAccountsV1';

/** @param {string} k */
function kvSession(k) {
  return `session:${k}`;
}

const SESSION_KEYS = [
  'isLoggedIn',
  STORAGE_KEYS.CURRENT_USER_ID,
  STORAGE_KEYS.CURRENT_USER,
  STORAGE_KEYS.CURRENT_USER_TYPE,
  STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID,
  STORAGE_KEYS.CURRENT_SOCIETE_CODE,
  'currentSocieteSessionCode',
  'lastLoginTime',
];

const SESSION_KEY_SET = new Set(SESSION_KEYS);

let hydrated = false;
let useLocalStorageFallback = false;

/** @type {object | null} */
let adminMirror = null;

/** @type {Map<string, string>} valeur brute telle qu’en localStorage (string JSON ou littérale) */
const sessionMirror = new Map();

let adminWriteTimer = null;
let adminWritePending = null;

export function isHubPrimaryStorageHydrated() {
  return hydrated;
}

export function hubPrimaryUsesIndexedDb() {
  return hydrated && !useLocalStorageFallback;
}

function serializeSessionValue(value) {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch (_) {
    return String(value);
  }
}

function hubPrimaryHandlesKey(key) {
  return hydrated && !useLocalStorageFallback && (key === STORAGE_KEYS.ADMIN_ACCOUNTS || SESSION_KEY_SET.has(key));
}

/**
 * @returns {unknown|undefined} undefined = laisser la couche standard (localStorage)
 */
export function hubPrimaryGetStored(key) {
  if (!hubPrimaryHandlesKey(key)) return undefined;
  if (key === STORAGE_KEYS.ADMIN_ACCOUNTS) {
    return adminMirror;
  }
  const raw = sessionMirror.get(key);
  if (raw == null) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

/**
 * @returns {string|null|undefined} undefined = déléguer
 */
export function hubPrimaryGetRawItem(key) {
  if (!hubPrimaryHandlesKey(key)) return undefined;
  const raw = sessionMirror.get(key);
  return raw == null ? null : raw;
}

function scheduleAdminIdbWrite(payload) {
  adminWritePending = payload;
  if (adminWriteTimer != null) return;
  if (typeof window === 'undefined') return;
  adminWriteTimer = window.setTimeout(async () => {
    const p = adminWritePending;
    adminWritePending = null;
    adminWriteTimer = null;
    if (!p || useLocalStorageFallback) return;
    try {
      await openFinaxisAppRegistry();
      await registryKvSet(KV_ADMIN, p);
    } catch (e) {
      console.warn('hubPrimary: écriture adminAccounts IndexedDB', e);
    }
  }, 60);
}

async function writeSessionKeyToIdb(key, rawString) {
  if (useLocalStorageFallback) return;
  try {
    await openFinaxisAppRegistry();
    await registryKvSet(kvSession(key), rawString);
  } catch (e) {
    console.warn('hubPrimary: écriture session IndexedDB', key, e);
  }
}

/**
 * Met à jour miroirs + IndexedDB ; ne pas appeler si la clé n’est pas gérée par le hub primaire.
 */
/** Écriture immédiate adminAccounts en IndexedDB (évite course avec hydrate après seed). */
export async function flushHubPrimaryAdminAccountsNow() {
  if (adminWriteTimer != null && typeof window !== 'undefined') {
    window.clearTimeout(adminWriteTimer);
    adminWriteTimer = null;
  }
  const payload = adminWritePending != null ? adminWritePending : adminMirror;
  adminWritePending = null;
  if (!payload || useLocalStorageFallback) return;
  try {
    await openFinaxisAppRegistry();
    await registryKvSet(KV_ADMIN, payload);
  } catch (e) {
    console.warn('hubPrimary: flush adminAccounts IndexedDB', e);
  }
}

export function hubPrimaryPersistKey(key, value) {
  if (key === STORAGE_KEYS.ADMIN_ACCOUNTS) {
    adminMirror = value && typeof value === 'object' ? value : null;
    scheduleAdminIdbWrite(adminMirror);
    return;
  }
  if (SESSION_KEY_SET.has(key)) {
    if (value == null) {
      sessionMirror.delete(key);
      if (!useLocalStorageFallback) {
        void (async () => {
          try {
            await openFinaxisAppRegistry();
            await registryKvDelete(kvSession(key));
          } catch (_) {}
        })();
      }
      return;
    }
    const raw = serializeSessionValue(value);
    sessionMirror.set(key, raw);
    void writeSessionKeyToIdb(key, raw);
  }
}

export async function clearHubPrimarySessionInIndexedDb() {
  SESSION_KEYS.forEach((k) => sessionMirror.delete(k));
  if (useLocalStorageFallback) return;
  try {
    await openFinaxisAppRegistry();
    await Promise.all(SESSION_KEYS.map((k) => registryKvDelete(kvSession(k)).catch(() => {})));
  } catch (_) {}
}

export async function hydrateHubPrimaryStorageFromIndexedDb() {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    hydrated = true;
    return;
  }
  try {
    await openFinaxisAppRegistry();
    let admin = await registryKvGet(KV_ADMIN);
    if (admin == null) {
      const rawLs = localStorage.getItem(STORAGE_KEYS.ADMIN_ACCOUNTS);
      if (rawLs) {
        try {
          admin = JSON.parse(rawLs);
          await registryKvSet(KV_ADMIN, admin);
        } catch (_) {
          admin = null;
        }
      }
      try {
        localStorage.removeItem(STORAGE_KEYS.ADMIN_ACCOUNTS);
      } catch (_) {}
    } else {
      try {
        localStorage.removeItem(STORAGE_KEYS.ADMIN_ACCOUNTS);
      } catch (_) {}
    }
    adminMirror = admin && typeof admin === 'object' ? admin : null;

    for (const k of SESSION_KEYS) {
      let raw = null;
      const fromIdb = await registryKvGet(kvSession(k));
      if (typeof fromIdb === 'string') {
        raw = fromIdb;
      } else if (fromIdb != null) {
        raw = serializeSessionValue(fromIdb);
      }
      if (raw == null) {
        try {
          raw = localStorage.getItem(k);
        } catch (_) {
          raw = null;
        }
        if (raw != null) {
          await registryKvSet(kvSession(k), raw);
        }
        try {
          localStorage.removeItem(k);
        } catch (_) {}
      } else {
        try {
          localStorage.removeItem(k);
        } catch (_) {}
      }
      if (raw != null) sessionMirror.set(k, raw);
      else sessionMirror.delete(k);
    }

    useLocalStorageFallback = false;
  } catch (e) {
    console.warn('hubPrimary: hydratation IndexedDB impossible, repli localStorage.', e);
    useLocalStorageFallback = true;
    try {
      const rawLs = localStorage.getItem(STORAGE_KEYS.ADMIN_ACCOUNTS);
      if (rawLs) adminMirror = JSON.parse(rawLs);
    } catch (_) {
      adminMirror = null;
    }
    for (const k of SESSION_KEYS) {
      try {
        const r = localStorage.getItem(k);
        if (r != null) sessionMirror.set(k, r);
      } catch (_) {}
    }
  }
  hydrated = true;
}

export function hubPrimaryIsActiveForKey(key) {
  return hubPrimaryHandlesKey(key);
}

/** Pont legacy seed / dataManager → miroir React (IndexedDB + getStored). */
if (typeof window !== 'undefined') {
  window.__finaxisHubPrimaryPersistKey = hubPrimaryPersistKey;
  window.__finaxisHydrateHubPrimaryStorage = hydrateHubPrimaryStorageFromIndexedDb;
}

/** Après suppression de la base registre (purge origine / reset). */
export function resetHubPrimaryHydrationState() {
  hydrated = false;
  useLocalStorageFallback = false;
  adminMirror = null;
  sessionMirror.clear();
  if (adminWriteTimer != null && typeof window !== 'undefined') {
    window.clearTimeout(adminWriteTimer);
    adminWriteTimer = null;
  }
  adminWritePending = null;
}