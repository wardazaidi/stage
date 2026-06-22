/**
 * Orchestration robuste du seed démo (tentatives, validation, synchro hub).
 */
import {
  authenticateByEmailOnly,
  createSession,
  getAdminAccounts,
  getSession,
  setSocieteSession,
} from './storageKeys';
import { STORAGE_KEYS } from './storage/storageConstants.js';
import { findSocieteFromSession } from './hubManager';
import { loadRepairAndPersistDemoMaSociete } from './demoMaSocieteRepair';
import { dispatchFinaxisDataSaved, normalizeSocieteRecord } from './societeHubSync';
import { beginDemoSeedLocalMode, endDemoSeedLocalMode } from './demoSeedLocalMode';
import { DEMO_ACCOUNT_EMAIL, persistAppliedDemoSeedVersion } from './demoSeedVersion';
import { DEMO_ALPHA_SIRET, DEMO_SEED_MAX_ATTEMPTS } from './demoSeedConstants';
import { validateDemoSeedIntegrity } from './demoSeedValidate';

const DEMO_SEED_SCRIPTS = [
  '/js/core/logger.js',
  '/js/auth/security-utils.js',
  '/js/core/storage-keys.js',
  '/js/core/storage-manager.js',
  '/js/utils/migration-manager.js',
  '/js/core/dataManager.js',
  '/js/utils/test-data-seeder.js',
];

function loadScriptOnce(src) {
  return new Promise((resolve, reject) => {
    const key = src.replace(/[^a-zA-Z0-9]/g, '_');
    if (document.querySelector(`script[data-finaxis-demo-chain="${key}"]`)) {
      resolve();
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.dataset.finaxisDemoChain = key;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`Échec chargement: ${src}`));
    document.head.appendChild(s);
  });
}

/** Copie adminAccounts (IndexedDB / miroir React) vers localStorage pour dataManager legacy. */
export function syncHubAdminAccountsForLegacyRead() {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return false;
  const { administrateurs, comptesEtablissement } = getAdminAccounts();
  if (!administrateurs?.length) return false;
  const payload = {
    administrateurs,
    comptesEtablissement: comptesEtablissement || [],
  };
  try {
    localStorage.setItem(STORAGE_KEYS.ADMIN_ACCOUNTS, JSON.stringify(payload));
  } catch (_) {
    return false;
  }
  try {
    if (window.__FINAXIS_API_CACHE__) {
      window.__FINAXIS_API_CACHE__[STORAGE_KEYS.ADMIN_ACCOUNTS] = payload;
    }
  } catch (_) {}
  return true;
}

export async function ensureDemoSeederLoaded() {
  for (const src of DEMO_SEED_SCRIPTS) {
    await loadScriptOnce(src);
  }
  syncHubAdminAccountsForLegacyRead();
  if (window.dataManagerReady) await window.dataManagerReady;
  if (window.dataManager?.loadFromLocalStorage) {
    window.dataManager.loadFromLocalStorage();
  }
  for (let i = 0; i < 40; i += 1) {
    if (window.TestDataSeeder?.run && window.TestDataSeeder?.seedEnrichBySiret) break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  if (!window.TestDataSeeder || typeof window.TestDataSeeder.run !== 'function') {
    throw new Error('Moteur de seed indisponible');
  }
  if (typeof window.Exercice === 'undefined' || typeof window.Administrateur === 'undefined') {
    throw new Error('Classes métier legacy non chargées');
  }
}

export async function postSeedHubSync() {
  try {
    loadRepairAndPersistDemoMaSociete();
  } catch (e) {
    console.warn('[Finaxis] Réparation Ma Société (seed):', e);
  }

  try {
    if (typeof window.TestDataSeeder?.refreshMaSocieteDemoNoms === 'function') {
      window.TestDataSeeder.refreshMaSocieteDemoNoms({ siret: DEMO_ALPHA_SIRET });
    }
  } catch (e) {
    console.warn('[Finaxis] Noms Utilisateurs Ma Société (seed):', e);
  }

  if (typeof window.TestDataSeeder.syncReactHubAfterLegacyWrite === 'function') {
    window.TestDataSeeder.syncReactHubAfterLegacyWrite();
  }

  try {
    const { flushHubPrimaryAdminAccountsNow } = await import(
      './storage/finaxisHubPrimaryStorage.js'
    );
    await flushHubPrimaryAdminAccountsNow();
  } catch (e) {
    console.warn('[Finaxis] Flush IndexedDB (seed démo):', e);
  }

  try {
    const { applyGcCommercialDemoSeed } = await import('./gestionCommerciale/gestionCommercialeSeedApply.js');
    const { syncGcCommercialGedForDemoAccount } = await import(
      './gestionCommerciale/gestionCommercialeGedSync.js'
    );
    applyGcCommercialDemoSeed();
    await syncGcCommercialGedForDemoAccount();
    const { syncAchatsFraisGedForDemoAccount } = await import('./ged/gedAchatsFraisGedSync.js');
    await syncAchatsFraisGedForDemoAccount();
  } catch (e) {
    console.warn('[Finaxis] Seed démo / GED (commercial, NDF, IK):', e);
  }

  dispatchFinaxisDataSaved();
}

/**
 * @param {{ maxAttempts?: number, onAttempt?: (n: number) => void }} [options]
 * @returns {Promise<{ success: boolean, attempt: number, seedResult?: object, validation?: object, user?: object, societe?: object|null }>}
 */
export async function runRobustDemoSeed(options = {}) {
  const maxAttempts = options.maxAttempts ?? DEMO_SEED_MAX_ATTEMPTS;
  const priorSession = getSession();
  const priorSocieteCode = priorSession?.societeCode || null;

  beginDemoSeedLocalMode();
  let lastError = null;

  try {
    await ensureDemoSeederLoaded();

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (typeof options.onAttempt === 'function') options.onAttempt(attempt);
      try {
        const preserveExisting = options.preserveExisting === true;
        const seedResult = preserveExisting
          ? await window.TestDataSeeder.seedEnrichBySiret({ siret: DEMO_ALPHA_SIRET })
          : await window.TestDataSeeder.run('demo', {});
        if (!preserveExisting && typeof window.TestDataSeeder.seedEnrichBySiret === 'function') {
          await window.TestDataSeeder.seedEnrichBySiret({ siret: DEMO_ALPHA_SIRET });
        }
        await postSeedHubSync();

        const validation = validateDemoSeedIntegrity();
        if (!validation.ok) {
          throw new Error(validation.issues.join(' · '));
        }

        const auth = authenticateByEmailOnly(DEMO_ACCOUNT_EMAIL);
        if (!auth.success) {
          throw new Error(auth.error || 'Compte démo introuvable après seed');
        }
        createSession(auth.user);

        let societe = null;
        if (priorSocieteCode && auth.user?.id) {
          const found = findSocieteFromSession(auth.user.id, priorSocieteCode);
          if (found) {
            societe = normalizeSocieteRecord(found) || found;
            setSocieteSession(priorSocieteCode);
          }
        }

        persistAppliedDemoSeedVersion();

        return {
          success: true,
          attempt,
          seedResult,
          validation,
          user: getSession(),
          societe,
        };
      } catch (e) {
        lastError = e;
        console.warn(`[Finaxis] Seed démo tentative ${attempt}/${maxAttempts}:`, e);
        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }

    throw lastError || new Error('Seed démo échoué après plusieurs tentatives');
  } finally {
    endDemoSeedLocalMode();
  }
}
