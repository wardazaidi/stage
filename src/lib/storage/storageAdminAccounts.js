import { STORAGE_KEYS } from './storageConstants.js';
import { getStored, setStored } from './storageLayer.js';import { getWorkspacesMirror } from '../finaxisAppRegistryMirror.js';

const KEY = STORAGE_KEYS.ADMIN_ACCOUNTS;

export function getAdminAccounts() {
  const data = getStored(KEY);
  if (!data) return { administrateurs: [], comptesEtablissement: [], platformWorkspaces: [] };
  if (Array.isArray(data)) {
    return { administrateurs: data, comptesEtablissement: [], platformWorkspaces: [] };
  }
  const mirror = getWorkspacesMirror();
  const fromLs = Array.isArray(data.platformWorkspaces) ? data.platformWorkspaces : [];
  return {
    administrateurs: data.administrateurs || [],
    comptesEtablissement: data.comptesEtablissement || [],
    platformWorkspaces: mirror !== null ? mirror : fromLs,
  };
}

/**
 * @param {object} rawData
 * @param {object[]} administrateurs
 * @param {{ keepPlatformWorkspacesInLocalStorage?: boolean }} [opts] — repli si IndexedDB indisponible
 */
export function persistAdminAccountsPayload(rawData, administrateurs, opts = {}) {
  const keepWs = !!opts.keepPlatformWorkspacesInLocalStorage;
  const payload = Object.assign({}, rawData, {
    administrateurs,
    comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
      ? rawData.comptesEtablissement
      : [],
  });
  if (!keepWs) {
    try {
      delete payload.platformWorkspaces;
    } catch (_) {}
  }
  setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
}
