/**
 * Espaces société — registre IndexedDB `FinaxisAppRegistry` (store `platformWorkspaces`).
 * Migration : payload `adminAccounts.platformWorkspaces` (localStorage) puis ancienne base
 * `FinaxisPlatformWorkspaces` si le registre IDB est vide.
 */
import { STORAGE_KEYS } from './storageConstants.js';
import { getStored } from './storageLayer.js';
import { persistAdminAccountsPayload } from './storageAdminAccounts.js';
import { getWorkspacesMirror, resetWorkspacesMirror, setWorkspacesMirror } from '../finaxisAppRegistryMirror.js';
import { resetNavigationRegistryState } from '../finaxisRegistryNavigation.js';
import {
  openFinaxisAppRegistry,
  registryGetAllWorkspaces,
  registryReplaceAllWorkspaces,
  registryGetWorkspace,
  deleteFinaxisAppRegistryDatabase,
} from './finaxisAppRegistryDb.js';
import { formatDenominationSociale } from '../formatDenominationSociale.js';
import { resetHubPrimaryHydrationState } from './finaxisHubPrimaryStorage.js';

const KEY = STORAGE_KEYS.ADMIN_ACCOUNTS;

/** Clé historique dans l’objet `adminAccounts` (migration one-shot hors localStorage). */
export const PLATFORM_WORKSPACES_PAYLOAD_KEY = 'platformWorkspaces';

export const PLATFORM_WORKSPACES_STORAGE_LABEL = 'IndexedDB · FinaxisAppRegistry → platformWorkspaces';

const LEGACY_IDB_NAME = 'FinaxisPlatformWorkspaces';
const LEGACY_IDB_STORE = 'workspaces';

let registryUsable = true;
let warmComplete = false;
let warmInflight = null;

function hubSliceAdministrateurs(rawData) {
  return Array.isArray(rawData.administrateurs)
    ? rawData.administrateurs
    : Array.isArray(rawData)
      ? rawData
      : [];
}

function readWorkspacesArrayFromLs(raw) {
  if (!raw || typeof raw !== 'object') return [];
  const w = raw[PLATFORM_WORKSPACES_PAYLOAD_KEY];
  return Array.isArray(w) ? w.map((x) => (x && typeof x === 'object' ? x : null)).filter(Boolean) : [];
}

function stripWorkspacesFromLocalAdminAccounts() {
  try {
    const raw = getStored(KEY) || {};
    if (!raw.platformWorkspaces) return;
    const administrateurs = hubSliceAdministrateurs(raw);
    const merged = { ...raw };
    delete merged.platformWorkspaces;
    persistAdminAccountsPayload(merged, administrateurs);
  } catch (_) {}
}

function openLegacyDb() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(LEGACY_IDB_NAME, 1);
    req.onerror = () => resolve(null);
    req.onsuccess = () => resolve(req.result);
    req.onupgradeneeded = () => {};
  });
}

async function readLegacyIndexedDbAll() {
  const db = await openLegacyDb();
  if (!db || !db.objectStoreNames.contains(LEGACY_IDB_STORE)) {
    try {
      db?.close();
    } catch (_) {}
    return [];
  }
  return new Promise((resolve) => {
    const out = [];
    try {
      const tx = db.transaction(LEGACY_IDB_STORE, 'readonly');
      const st = tx.objectStore(LEGACY_IDB_STORE);
      const cur = st.openCursor();
      cur.onsuccess = () => {
        const r = cur.result;
        if (!r) {
          resolve(out);
          try {
            db.close();
          } catch (_) {}
          return;
        }
        if (r.value) out.push(r.value);
        r.continue();
      };
      cur.onerror = () => {
        resolve(out);
        try {
          db.close();
        } catch (_) {}
      };
    } catch {
      resolve([]);
      try {
        db.close();
      } catch (_) {}
    }
  });
}

function deleteLegacyIndexedDb() {
  return new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve();
      return;
    }
    const req = indexedDB.deleteDatabase(LEGACY_IDB_NAME);
    req.onsuccess = () => resolve();
    req.onerror = () => resolve();
    req.onblocked = () => resolve();
  });
}

async function persistWorkspacesListIdb(list) {
  await registryReplaceAllWorkspaces(list);
  setWorkspacesMirror(list);
  stripWorkspacesFromLocalAdminAccounts();
}

async function persistWorkspacesListLsFallback(list) {
  const rawData = getStored(KEY) || {};
  const administrateurs = hubSliceAdministrateurs(rawData);
  const merged = {
    ...rawData,
    [PLATFORM_WORKSPACES_PAYLOAD_KEY]: list,
  };
  persistAdminAccountsPayload(merged, administrateurs, { keepPlatformWorkspacesInLocalStorage: true });
  setWorkspacesMirror(list);
}

async function persistWorkspacesList(list) {
  if (!registryUsable) {
    await persistWorkspacesListLsFallback(list);
    return;
  }
  try {
    await persistWorkspacesListIdb(list);
  } catch (e) {
    console.warn('PlatformWorkspaces: IndexedDB indisponible, repli localStorage.', e);
    registryUsable = false;
    await persistWorkspacesListLsFallback(list);
  }
}

/**
 * Au démarrage client : migre vers IndexedDB et hydrate le miroir pour `getAdminAccounts()`.
 */
export async function warmFinaxisAppRegistry() {
  if (typeof window === 'undefined') return;
  if (warmComplete) return;
  if (warmInflight) {
    await warmInflight;
    return;
  }
  warmInflight = (async () => {
    try {
      await openFinaxisAppRegistry();
    } catch (e) {
      console.warn('FinaxisAppRegistry: ouverture impossible.', e);
      registryUsable = false;
      const fromLs = readWorkspacesArrayFromLs(getStored(KEY) || {});
      setWorkspacesMirror(fromLs);
      warmComplete = true;
      return;
    }
    try {
      let rows = await registryGetAllWorkspaces();
      if (rows.length === 0) {
        const fromLs = readWorkspacesArrayFromLs(getStored(KEY) || {});
        if (fromLs.length > 0) {
          await registryReplaceAllWorkspaces(fromLs);
          stripWorkspacesFromLocalAdminAccounts();
          rows = fromLs;
        }
      }
      if (rows.length === 0) {
        const legacyRows = await readLegacyIndexedDbAll();
        if (legacyRows.length > 0) {
          await registryReplaceAllWorkspaces(legacyRows);
          rows = legacyRows;
        }
        await deleteLegacyIndexedDb();
      } else {
        await deleteLegacyIndexedDb();
      }
      const finalRows = rows.length ? rows : await registryGetAllWorkspaces();
      setWorkspacesMirror(finalRows);
      stripWorkspacesFromLocalAdminAccounts();
    } catch (e) {
      console.warn('FinaxisAppRegistry: migration / lecture.', e);
      registryUsable = false;
      const fromLs = readWorkspacesArrayFromLs(getStored(KEY) || {});
      setWorkspacesMirror(fromLs);
    }
    warmComplete = true;
  })();
  try {
    await warmInflight;
  } finally {
    warmInflight = null;
  }
}

function sortMeta(rows) {
  return [...rows].sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function mapMetaDenominationUpper(rows) {
  return rows.map((w) =>
    w && typeof w === 'object'
      ? { ...w, raisonSociale: formatDenominationSociale(w.raisonSociale ?? w.raison_sociale ?? '') }
      : w
  );
}

/**
 * @returns {Promise<object[]>}
 */
export async function listAllWorkspacesMeta() {
  await warmFinaxisAppRegistry();
  let rows;
  if (!registryUsable) {
    const raw = getStored(KEY) || {};
    rows = sortMeta(readWorkspacesArrayFromLs(raw));
    return mapMetaDenominationUpper(rows);
  }
  try {
    rows = await registryGetAllWorkspaces();
    setWorkspacesMirror(rows);
    return mapMetaDenominationUpper(sortMeta(rows));
  } catch {
    const raw = getStored(KEY) || {};
    rows = sortMeta(readWorkspacesArrayFromLs(raw));
    return mapMetaDenominationUpper(rows);
  }
}

export async function listMetaPage(opts = {}) {
  const offset = Math.max(0, parseInt(opts.offset, 10) || 0);
  const limit = Math.min(200, Math.max(1, parseInt(opts.limit, 10) || 50));
  const all = await listAllWorkspacesMeta();
  return { rows: all.slice(offset, offset + limit), total: all.length };
}

export async function getWorkspaceRaw(id) {
  await warmFinaxisAppRegistry();
  if (!id) return null;
  let w = null;
  if (registryUsable) {
    try {
      w = await registryGetWorkspace(id);
    } catch (_) {}
  }
  if (!w) {
    const rows = readWorkspacesArrayFromLs(getStored(KEY) || {});
    w = rows.find((row) => row && String(row.id) === String(id)) || null;
  }
  if (!w || typeof w !== 'object') return null;
  return {
    ...w,
    raisonSociale: formatDenominationSociale(w.raisonSociale ?? w.raison_sociale ?? ''),
  };
}

function normSiretDigits(s) {
  return String(s || '').replace(/\D/g, '').slice(0, 14);
}

function genWorkspaceId() {
  return `ws_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function buildSiretNormIndex(workspaces) {
  const bySiret = new Map();
  for (const w of workspaces || []) {
    if (!w || typeof w !== 'object') continue;
    const n = normSiretDigits(w.siretNorm || w.siret);
    if (n.length === 14 && !bySiret.has(n)) bySiret.set(n, w);
  }
  return bySiret;
}

/**
 * Synchronise le registre IndexedDB en une passe : 1 lecture, 0..1 écriture.
 * @param {Array<{ siretNorm: string, raisonSociale: string, payload?: object }>} entries
 * @returns {Promise<{ success: boolean, created: number, updated: number, skipped: number, total: number }>}
 */
export async function syncRegistryFromHubEntries(entries) {
  await warmFinaxisAppRegistry();
  const list = await listAllWorkspacesMeta();
  const bySiret = buildSiretNormIndex(list);
  const now = new Date().toISOString();
  let created = 0;
  let updated = 0;
  let skipped = 0;
  const seenSiret = new Set();

  for (const entry of Array.isArray(entries) ? entries : []) {
    const siretNorm = normSiretDigits(entry?.siretNorm);
    if (siretNorm.length !== 14 || seenSiret.has(siretNorm)) {
      skipped += 1;
      continue;
    }
    seenSiret.add(siretNorm);
    const raisonSociale = formatDenominationSociale(entry?.raisonSociale || '');
    if (!raisonSociale) {
      skipped += 1;
      continue;
    }

    const existing = bySiret.get(siretNorm);
    if (existing) {
      const prevRs = formatDenominationSociale(existing.raisonSociale || '');
      if (raisonSociale !== prevRs) {
        existing.raisonSociale = raisonSociale;
        existing.updatedAt = now;
        if (existing.payload && typeof existing.payload === 'object') {
          existing.payload = { ...existing.payload, lastHubSyncAt: now };
        }
        updated += 1;
      } else {
        skipped += 1;
      }
      continue;
    }

    const payload =
      entry?.payload && typeof entry.payload === 'object'
        ? JSON.parse(JSON.stringify(entry.payload))
        : { source: 'sync_auto_registre_hub', siret: siretNorm };
    const rec = {
      id: genWorkspaceId(),
      raisonSociale,
      siret: siretNorm,
      siretNorm,
      createdAt: now,
      updatedAt: now,
      payload,
    };
    list.push(rec);
    bySiret.set(siretNorm, rec);
    created += 1;
  }

  if (created > 0 || updated > 0) {
    await persistWorkspacesList(sortMeta(list));
  }

  return { success: true, created, updated, skipped, total: list.length };
}

export async function findWorkspaceBySiretNorm(siretNorm) {
  const n = normSiretDigits(siretNorm);
  if (n.length !== 14) return null;
  await warmFinaxisAppRegistry();
  const mirror = getWorkspacesMirror();
  const all = mirror ?? (await listAllWorkspacesMeta());
  return all.find((w) => w && w.siretNorm === n) || null;
}

export async function putWorkspace(meta, rawPayload) {
  await warmFinaxisAppRegistry();
  const raisonSociale = formatDenominationSociale(meta?.raisonSociale ?? meta?.raison_sociale ?? '');
  if (!raisonSociale) {
    return { success: false, error: 'La raison sociale est obligatoire.' };
  }
  const siret = String(meta?.siret || '').trim();
  const siretNorm = normSiretDigits(siret);
  if (siretNorm.length > 0 && siretNorm.length !== 14) {
    return { success: false, error: 'SIRET : saisir 14 chiffres ou laisser vide.' };
  }
  if (siretNorm.length === 14) {
    const dup = await findWorkspaceBySiretNorm(siretNorm);
    if (dup) {
      return {
        success: false,
        error: `Un espace existe déjà pour ce SIRET (${dup.raisonSociale || dup.id}).`,
      };
    }
  }
  const now = new Date().toISOString();
  const id = genWorkspaceId();
  const payload =
    rawPayload && typeof rawPayload === 'object'
      ? JSON.parse(JSON.stringify(rawPayload))
      : { raisonSociale, siret: siretNorm || siret };
  const rec = {
    id,
    raisonSociale,
    siret: siretNorm || siret,
    siretNorm: siretNorm.length === 14 ? siretNorm : '',
    createdAt: now,
    updatedAt: now,
    payload,
  };
  const list = await listAllWorkspacesMeta();
  list.push(rec);
  await persistWorkspacesList(list);
  return { success: true, id };
}

export async function deleteWorkspace(id) {
  await warmFinaxisAppRegistry();
  if (!id) return { success: false, error: 'Identifiant manquant.' };
  const list = (await listAllWorkspacesMeta()).filter((w) => w && String(w.id) !== String(id));
  await persistWorkspacesList(list);
  return { success: true };
}

/** Purge complète (changement d’origine) : efface le registre IDB + miroir. */
export async function resetPlatformWorkspacesRegistryForPurge() {
  warmComplete = false;
  registryUsable = true;
  resetWorkspacesMirror();
  resetNavigationRegistryState();
  resetHubPrimaryHydrationState();
  await deleteFinaxisAppRegistryDatabase();
}

export const PlatformWorkspacesDB = {
  putWorkspace,
  getWorkspaceRaw,
  listMetaPage,
  listAllWorkspacesMeta,
  deleteWorkspace,
  findWorkspaceBySiretNorm,
  syncRegistryFromHubEntries,
  warmFinaxisAppRegistry,
};
