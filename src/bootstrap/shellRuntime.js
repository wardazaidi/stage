/**
 * Bootstrap du shell client : origine, cache API global, premier rendu React.
 */
import { bootstrapFinaxisApiData } from '../lib/apiDataLoader.js';

export const FINAXIS_ORIGIN_STORAGE_KEY = '__finaxis_origin__';

/** Purge `localStorage` si l’origine (port / hôte) a changé depuis la dernière visite. */
export function purgeLocalStorageIfOriginChanged() {
  if (typeof window === 'undefined') return;
  const current = window.location.origin;
  try {
    const stored = localStorage.getItem(FINAXIS_ORIGIN_STORAGE_KEY);
    if (stored && stored !== current) {
      localStorage.clear();
      console.info(`FINAXIS: cache purgé (origine précédente : ${stored} → ${current})`);
      import('../lib/storage/storagePlatformWorkspaces.js')
        .then((m) => m.resetPlatformWorkspacesRegistryForPurge?.())
        .catch(() => {});
    }
    localStorage.setItem(FINAXIS_ORIGIN_STORAGE_KEY, current);
  } catch (_) {}
}

export function ensureFinaxisApiCacheObject() {
  if (typeof window === 'undefined') return;
  window.__FINAXIS_API_CACHE__ = window.__FINAXIS_API_CACHE__ || {};
}

/**
 * @param {{ apiUrl?: string; render: () => void }} opts
 */
export function startFinaxisClient({ apiUrl, render }) {
  ensureFinaxisApiCacheObject();
  if (apiUrl) {
    bootstrapFinaxisApiData(apiUrl, { render });
  } else {
    render();
  }
}
