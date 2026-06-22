/**
 * Préférences vues / modules — store KV `FinaxisAppRegistry` (IndexedDB), hors quota localStorage.
 * @see ./storage/finaxisAppRegistryDb.js
 */
import { registryKvGet, registryKvSet } from './storage/finaxisAppRegistryDb.js';
import { dispatchFinaxisDataSavedEvent } from './finaxisEvents.js';

export const MODULES_REGISTRY_KV_KEY = 'dashboard:modulesV1';

/**
 * @returns {Promise<{ hiddenModuleIds: string[], moduleOrderIds: string[] }>}
 */
export async function readModulesRegistryPrefs() {
  const raw = await registryKvGet(MODULES_REGISTRY_KV_KEY);
  if (!raw || typeof raw !== 'object') {
    return { hiddenModuleIds: [], moduleOrderIds: [] };
  }
  const hidden = Array.isArray(raw.hiddenModuleIds) ? raw.hiddenModuleIds.map(String) : [];
  const order = Array.isArray(raw.moduleOrderIds) ? raw.moduleOrderIds.map(String) : [];
  return { hiddenModuleIds: hidden, moduleOrderIds: order };
}

/**
 * @param {{ hiddenModuleIds?: string[], moduleOrderIds?: string[] }} prefs — champs absents conservent l’existant
 */
export async function writeModulesRegistryPrefs(prefs) {
  let p = {};
  try {
    const prev = await registryKvGet(MODULES_REGISTRY_KV_KEY);
    if (prev && typeof prev === 'object') p = prev;
  } catch (_) {}
  const next = {
    hiddenModuleIds: Array.isArray(prefs.hiddenModuleIds)
      ? prefs.hiddenModuleIds.map(String)
      : Array.isArray(p.hiddenModuleIds)
        ? p.hiddenModuleIds.map(String)
        : [],
    moduleOrderIds: Array.isArray(prefs.moduleOrderIds)
      ? prefs.moduleOrderIds.map(String)
      : Array.isArray(p.moduleOrderIds)
        ? p.moduleOrderIds.map(String)
        : [],
    updatedAt: new Date().toISOString(),
  };
  await registryKvSet(MODULES_REGISTRY_KV_KEY, next);
  try {
    dispatchFinaxisDataSavedEvent();
  } catch (_) {}
}
