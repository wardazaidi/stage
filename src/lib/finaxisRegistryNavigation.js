/**
 * Dernière vue dashboard — IndexedDB `FinaxisAppRegistry` (store `registryKv`).
 * Migration depuis sessionStorage / localStorage ; sessionStorage conservé pour compat. iframe legacy.
 */
import {
  openFinaxisAppRegistry,
  registryKvGet,
  registryKvSet,
  registryKvDelete,
} from './storage/finaxisAppRegistryDb.js';
import { DEFAULT_VIEW, isKnownDashboardModule, normalizeDashboardViewId } from '../config/viewRegistry.js';

export const LAST_VIEW_REGISTRY_KEY = 'nav:lastViewV1';

let lastViewMirror = null;
let navWarmComplete = false;
let navWarmInflight = null;

export function resetNavigationRegistryState() {
  lastViewMirror = null;
  navWarmComplete = false;
  navWarmInflight = null;
}

export function getLastViewMirror() {
  return lastViewMirror;
}

export async function warmNavigationRegistry() {
  if (typeof window === 'undefined') return;
  if (navWarmComplete) return;
  if (navWarmInflight) {
    await navWarmInflight;
    return;
  }
  navWarmInflight = (async () => {
    let canon = DEFAULT_VIEW;
    try {
      await openFinaxisAppRegistry();
      const fromReg = await registryKvGet(LAST_VIEW_REGISTRY_KEY);
      if (typeof fromReg === 'string' && fromReg.trim() && isKnownDashboardModule(fromReg)) {
        canon = normalizeDashboardViewId(fromReg);
      } else {
        let legacy = '';
        try {
          legacy =
            (typeof sessionStorage !== 'undefined' && sessionStorage.getItem('lastView')) ||
            (typeof localStorage !== 'undefined' && localStorage.getItem('lastView')) ||
            '';
        } catch (_) {
          legacy = '';
        }
        if (legacy.trim() && isKnownDashboardModule(legacy)) {
          canon = normalizeDashboardViewId(legacy);
          await registryKvSet(LAST_VIEW_REGISTRY_KEY, canon);
          try {
            localStorage.removeItem('lastView');
          } catch (_) {}
        }
      }
    } catch (_) {
      canon = DEFAULT_VIEW;
    }
    lastViewMirror = canon;
    try {
      if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('lastView', canon);
    } catch (_) {}
    navWarmComplete = true;
  })();
  try {
    await navWarmInflight;
  } finally {
    navWarmInflight = null;
  }
}

export async function resolveDashboardIndexTarget() {
  await warmNavigationRegistry();
  const v = lastViewMirror && isKnownDashboardModule(lastViewMirror) ? lastViewMirror : DEFAULT_VIEW;
  return normalizeDashboardViewId(v);
}

/**
 * @param {string} viewId — segment d’URL ou id module
 */
export async function persistLastViewToRegistry(viewId) {
  const raw = String(viewId || '').trim();
  if (!raw || !isKnownDashboardModule(raw)) return;
  const v = normalizeDashboardViewId(raw);
  lastViewMirror = v;
  try {
    await openFinaxisAppRegistry();
    await registryKvSet(LAST_VIEW_REGISTRY_KEY, v);
  } catch (_) {}
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem('lastView', v);
  } catch (_) {}
  try {
    localStorage.removeItem('lastView');
  } catch (_) {}
}

export async function clearLastViewNavigationRegistry() {
  lastViewMirror = null;
  navWarmComplete = false;
  try {
    await registryKvDelete(LAST_VIEW_REGISTRY_KEY);
  } catch (_) {}
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('lastView');
    localStorage.removeItem('lastView');
  } catch (_) {}
}
