/**
 * Version du schéma jeu démo — incrémenter dans demoSeedConstants.js (+ test-data-seeder.js).
 */
import { DEMO_SEED_VERSION as DEMO_SEED_VERSION_CONST } from './demoSeedConstants';

export const DEMO_ACCOUNT_EMAIL = 'demo@demo.com';
export const DEMO_SEED_VERSION = DEMO_SEED_VERSION_CONST;
/** Hors préfixe finaxis_ — non effacé par la purge démo (évite boucle de re-seed). */
export const DEMO_SEED_VERSION_KEY = 'demo_seed_version_applied';
const LEGACY_DEMO_SEED_VERSION_KEY = 'finaxis_demo_seed_version';

export function readAppliedDemoSeedVersion() {
  try {
    const cur = String(localStorage.getItem(DEMO_SEED_VERSION_KEY) || '').trim();
    if (cur) return cur;
    return String(localStorage.getItem(LEGACY_DEMO_SEED_VERSION_KEY) || '').trim();
  } catch {
    return '';
  }
}

export function persistAppliedDemoSeedVersion(version = DEMO_SEED_VERSION) {
  try {
    localStorage.setItem(DEMO_SEED_VERSION_KEY, version);
    localStorage.removeItem(LEGACY_DEMO_SEED_VERSION_KEY);
  } catch (_) {}
}

export function isDemoAccountEmail(email) {
  return String(email || '').trim().toLowerCase() === DEMO_ACCOUNT_EMAIL;
}

/** Session React ou legacy : compte dirigeant démo. */
export function isDemoSession(session) {
  if (!session) return false;
  if (isDemoAccountEmail(session.email)) return true;
  const id =
    String(session.username || session.identifiant || '').trim().toLowerCase();
  return id === DEMO_ACCOUNT_EMAIL;
}

export function needsDemoSeedRefresh() {
  return readAppliedDemoSeedVersion() !== DEMO_SEED_VERSION;
}
