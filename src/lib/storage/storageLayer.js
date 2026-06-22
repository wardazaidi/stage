import {
  isFinaxisApiCircuitOpen,
  registerFinaxisCircuitFailure,
  registerFinaxisCircuitSuccess,
} from '../finaxisApiCircuit';
import { dispatchFinaxisDataSavedEvent } from '../finaxisEvents.js';
import {
  hubPrimaryGetRawItem,
  hubPrimaryGetStored,
  hubPrimaryIsActiveForKey,
  hubPrimaryPersistKey,
} from './finaxisHubPrimaryStorage.js';
import { STORAGE_KEYS } from './storageConstants.js';

const SESSION_LOCAL_KEYS = new Set([
  'isLoggedIn',
  STORAGE_KEYS.CURRENT_USER_ID,
  STORAGE_KEYS.CURRENT_USER,
  STORAGE_KEYS.CURRENT_USER_TYPE,
  STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID,
  STORAGE_KEYS.CURRENT_SOCIETE_CODE,
  'currentSocieteSessionCode',
  'lastLoginTime',
]);

const PURGEABLE_KEYS = [
  'finaxis_audit',
  'finaxis_version_history',
  'lastView',
  'headerSessionStartByBucket',
  'entityType',
  'currentSocieteSessionCode',
];

/** Évite le cycle `setStored` ↔ `getSession` : défini depuis `storageKeys.js` à l’init du module. */
let resolveSession = () => null;

export function bindStorageSessionGetter(fn) {
  resolveSession = typeof fn === 'function' ? fn : () => null;
}

function currentSession() {
  try {
    return resolveSession();
  } catch (_) {
    return null;
  }
}

export function getStored(key) {
  try {
    if (hubPrimaryIsActiveForKey(key)) {
      return hubPrimaryGetStored(key);
    }
    if (SESSION_LOCAL_KEYS.has(key)) {
      const v = localStorage.getItem(key);
      if (v == null) return null;
      return JSON.parse(v);
    }

    if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__ && key in window.__FINAXIS_API_CACHE__) {
      const v = window.__FINAXIS_API_CACHE__[key];
      return v !== undefined ? v : null;
    }
    const v = localStorage.getItem(key);
    if (v == null) return null;
    return JSON.parse(v);
  } catch {
    return localStorage.getItem(key);
  }
}

/**
 * Tente localStorage.setItem. Si le quota est dépassé, purge les clés volumineuses
 * non-critiques (audit, version history, cache modules) puis réessaie une fois.
 */
export function safeLocalSet(key, serialized) {
  try {
    localStorage.setItem(key, serialized);
  } catch (e) {
    if (e && (e.name === 'QuotaExceededError' || e.code === 22 || e.code === 1014)) {
      PURGEABLE_KEYS.forEach((k) => {
        try {
          localStorage.removeItem(k);
        } catch (_) {}
      });
      if (key !== STORAGE_KEYS.ADMIN_ACCOUNTS) {
        try {
          const raw = localStorage.getItem(STORAGE_KEYS.ADMIN_ACCOUNTS);
          if (raw && raw.length > 50000) {
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.administrateurs)) {
              parsed.administrateurs = parsed.administrateurs.map((a) => {
                const { societes, ...rest } = a;
                return {
                  ...rest,
                  societes: (societes || []).map((s) => ({
                    id: s.id,
                    codeInterne: s.codeInterne,
                    raisonSociale: s.raisonSociale,
                    formeJuridique: s.formeJuridique,
                    siret: s.siret,
                  })),
                };
              });
              localStorage.setItem(STORAGE_KEYS.ADMIN_ACCOUNTS, JSON.stringify(parsed));
            }
          }
        } catch (_) {}
      }
      try {
        localStorage.setItem(key, serialized);
      } catch (e2) {
        console.error('localStorage quota exceeded even after purge — key:', key, e2);
      }
    } else {
      throw e;
    }
  }
}

export function setStored(key, value) {
  try {
    const hub = hubPrimaryIsActiveForKey(key);
    if (hub) {
      hubPrimaryPersistKey(key, value);
    }
    if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__) {
      window.__FINAXIS_API_CACHE__[key] = value;

      if (key === STORAGE_KEYS.ADMIN_ACCOUNTS && !hub) {
        try {
          safeLocalSet(key, typeof value === 'string' ? value : JSON.stringify(value));
        } catch (_) {}
      }

      if (SESSION_LOCAL_KEYS.has(key) && !hub) {
        safeLocalSet(key, typeof value === 'string' ? value : JSON.stringify(value));
      }

      const apiUrl = window.VITE_API_URL || '';
      if (
        apiUrl &&
        !window.__FINAXIS_DEMO_SEED_IN_PROGRESS__ &&
        !window.__FINAXIS_API_SYNC_PENDING__ &&
        !isFinaxisApiCircuitOpen()
      ) {
        const payload = typeof value === 'string' ? value : JSON.stringify(value);
        const sess = currentSession();
        const userId = window.__FINAXIS_API_USER_ID__ || (sess && sess.id) || null;
        const userType = window.__FINAXIS_API_USER_TYPE__ || (sess && sess.type) || null;
        fetch(`${apiUrl.replace(/\/$/, '')}/api/storage`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(userId ? { 'X-FINAXIS-User-Id': userId } : {}),
            ...(userType ? { 'X-FINAXIS-User-Type': userType } : {}),
          },
          body: JSON.stringify({
            key,
            value:
              typeof value === 'string'
                ? (() => {
                    try {
                      return JSON.parse(value);
                    } catch (_) {
                      return value;
                    }
                  })()
                : value,
          }),
        })
          .then((res) => {
            if (res.ok) registerFinaxisCircuitSuccess();
          })
          .catch((e) => registerFinaxisCircuitFailure(e));
      }
      if (key === STORAGE_KEYS.ADMIN_ACCOUNTS) {
        try {
          window.__FINAXIS_ADMIN_ACCOUNTS_LOCAL_TS__ = Date.now();
        } catch (_) {}
        try {
          import('../apiDataLoader.js')
            .then((m) => {
              try {
                m.persistSnapshotFromCache();
              } catch (_) {}
            })
            .catch(() => {});
        } catch (_) {}
        try {
          dispatchFinaxisDataSavedEvent();
        } catch (_) {}
      }
      return;
    }
    if (hub) {
      if (key === STORAGE_KEYS.ADMIN_ACCOUNTS && typeof window !== 'undefined') {
        try {
          window.__FINAXIS_ADMIN_ACCOUNTS_LOCAL_TS__ = Date.now();
        } catch (_) {}
        try {
          import('../apiDataLoader.js')
            .then((m) => {
              try {
                m.persistSnapshotFromCache();
              } catch (_) {}
            })
            .catch(() => {});
        } catch (_) {}
        try {
          dispatchFinaxisDataSavedEvent();
        } catch (_) {}
      }
      return;
    }
    safeLocalSet(key, typeof value === 'string' ? value : JSON.stringify(value));
    if (key === STORAGE_KEYS.ADMIN_ACCOUNTS && typeof window !== 'undefined') {
      try {
        window.__FINAXIS_ADMIN_ACCOUNTS_LOCAL_TS__ = Date.now();
      } catch (_) {}
      try {
        import('../apiDataLoader.js')
          .then((m) => {
            try {
              m.persistSnapshotFromCache();
            } catch (_) {}
          })
          .catch(() => {});
      } catch (_) {}
      try {
        dispatchFinaxisDataSavedEvent();
      } catch (_) {}
    }
  } catch (e) {
    console.warn('setStored', key, e);
  }
}

export function getRawItem(key) {
  if (hubPrimaryIsActiveForKey(key)) {
    return hubPrimaryGetRawItem(key);
  }
  if (SESSION_LOCAL_KEYS.has(key)) {
    return localStorage.getItem(key);
  }
  if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__ && key in window.__FINAXIS_API_CACHE__) {
    const v = window.__FINAXIS_API_CACHE__[key];
    return v !== undefined ? (typeof v === 'string' ? v : JSON.stringify(v)) : null;
  }
  return localStorage.getItem(key);
}
