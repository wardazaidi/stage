/**
 * Registre applicatif FINAXIS — IndexedDB (espaces société, préférences modules / vues).
 * Les comptes hub restent dans localStorage (`adminAccounts` sans `platformWorkspaces`).
 */

const DB_NAME = 'FinaxisAppRegistry';
const DB_VERSION = 1;
const STORE_WORKSPACES = 'platformWorkspaces';
const STORE_KV = 'registryKv';

let openPromise = null;

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB'));
  });
}

export function openFinaxisAppRegistry() {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(new Error('IndexedDB indisponible'));
  }
  if (!openPromise) {
    openPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onerror = () => {
        openPromise = null;
        reject(req.error || new Error('IndexedDB'));
      };
      req.onsuccess = () => resolve(req.result);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_WORKSPACES)) {
          db.createObjectStore(STORE_WORKSPACES, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_KV)) {
          db.createObjectStore(STORE_KV, { keyPath: 'key' });
        }
      };
    });
  }
  return openPromise;
}

export function deleteFinaxisAppRegistryDatabase() {
  openPromise = null;
  if (typeof indexedDB === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const req = indexedDB.deleteDatabase(DB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

/** @returns {Promise<object[]>} */
export async function registryGetAllWorkspaces() {
  try {
    const db = await openFinaxisAppRegistry();
    const tx = db.transaction(STORE_WORKSPACES, 'readonly');
    const st = tx.objectStore(STORE_WORKSPACES);
    return await reqToPromise(st.getAll());
  } catch {
    return [];
  }
}

/** @param {object[]} rows */
export async function registryReplaceAllWorkspaces(rows) {
  const list = Array.isArray(rows) ? rows.filter((w) => w && typeof w === 'object' && w.id) : [];
  const db = await openFinaxisAppRegistry();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_WORKSPACES, 'readwrite');
    const st = tx.objectStore(STORE_WORKSPACES);
    st.clear();
    for (const w of list) {
      try {
        st.put(JSON.parse(JSON.stringify(w)));
      } catch (_) {}
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('registryReplaceAllWorkspaces'));
    tx.onabort = () => reject(tx.error || new Error('registryReplaceAllWorkspaces'));
  });
}

/** @returns {Promise<object|null>} */
export async function registryGetWorkspace(id) {
  if (!id) return null;
  try {
    const db = await openFinaxisAppRegistry();
    const tx = db.transaction(STORE_WORKSPACES, 'readonly');
    return await reqToPromise(tx.objectStore(STORE_WORKSPACES).get(String(id)));
  } catch {
    return null;
  }
}

/** @param {string} key */
export async function registryKvGet(key) {
  const k = String(key || '').trim();
  if (!k) return undefined;
  try {
    const db = await openFinaxisAppRegistry();
    const tx = db.transaction(STORE_KV, 'readonly');
    const row = await reqToPromise(tx.objectStore(STORE_KV).get(k));
    return row && typeof row === 'object' ? row.value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * @param {string} key
 * @param {unknown} value — valeur JSON-serialisable
 */
export async function registryKvSet(key, value) {
  const k = String(key || '').trim();
  if (!k) return;
  const db = await openFinaxisAppRegistry();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_KV, 'readwrite');
    const st = tx.objectStore(STORE_KV);
    st.put({
      key: k,
      value,
      updatedAt: new Date().toISOString(),
    });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('registryKvSet'));
    tx.onabort = () => reject(tx.error || new Error('registryKvSet'));
  });
}

export async function registryKvDelete(key) {
  const k = String(key || '').trim();
  if (!k) return;
  try {
    const db = await openFinaxisAppRegistry();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_KV, 'readwrite');
      tx.objectStore(STORE_KV).delete(k);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('registryKvDelete'));
      tx.onabort = () => reject(tx.error || new Error('registryKvDelete'));
    });
  } catch {
    /* ignore */
  }
}

export const FINAXIS_APP_REGISTRY = {
  DB_NAME,
  STORE_WORKSPACES,
  STORE_KV,
};
