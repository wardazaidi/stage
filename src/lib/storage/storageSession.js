import {
  isFinaxisApiCircuitOpen,
  registerFinaxisCircuitFailure,
  registerFinaxisCircuitSuccess,
} from '../finaxisApiCircuit';
import { STORAGE_KEYS } from './storageConstants.js';
import { getAdminAccounts } from './storageAdminAccounts.js';
import { getRawItem, getStored, safeLocalSet, setStored } from './storageLayer.js';

/** Clés à supprimer pour une réinitialisation complète (alignées sur l'ancienne app) */
const ALL_APP_KEYS = [
  STORAGE_KEYS.ADMIN_ACCOUNTS,
  'adminAccounts_backup',
  STORAGE_KEYS.CURRENT_USER_ID,
  STORAGE_KEYS.CURRENT_USER,
  STORAGE_KEYS.CURRENT_USER_TYPE,
  STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID,
  STORAGE_KEYS.CURRENT_SOCIETE_CODE,
  'currentSocieteSessionCode',
  'isLoggedIn',
  'lastLoginTime',
  'entityType',
  'finaxis_audit',
  'finaxis_view_fields_config',
  'notifications',
  'calendarReminders',
  'backupList',
  'fieldsConfiguration',
  STORAGE_KEYS.LAST_VIEW,
  'finaxis_admin_sections_state',
  'finaxis_storage_config',
];

/**
 * Crée la session (écrit dans localStorage, aligné sur l’ancien flux de connexion)
 */
export function createSession(user) {
  if (!user || !user.id) return { success: false, error: 'Utilisateur invalide' };
  try {
    const isCompteEtablissement = user.type === 'compteEtablissement';

    if (typeof window !== 'undefined') {
      window.__FINAXIS_API_USER_ID__ = user.id;
      window.__FINAXIS_API_USER_TYPE__ = isCompteEtablissement ? 'compteEtablissement' : 'administrateur';
    }

    setStored('isLoggedIn', 'true');
    setStored(STORAGE_KEYS.CURRENT_USER, user.displayName);
    setStored(STORAGE_KEYS.CURRENT_USER_TYPE, isCompteEtablissement ? 'compteEtablissement' : 'administrateur');
    setStored('lastLoginTime', new Date().toISOString());
    if (isCompteEtablissement) {
      setStored(STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID, user.id);
      setStored(STORAGE_KEYS.CURRENT_USER_ID, '');
    } else {
      setStored(STORAGE_KEYS.CURRENT_USER_ID, user.id);
      setStored(STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID, '');
    }
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message };
  }
}

/**
 * Déconnexion : nettoie la session
 */
export function logout() {
  if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__) {
    const keys = [
      'isLoggedIn',
      STORAGE_KEYS.CURRENT_USER_ID,
      STORAGE_KEYS.CURRENT_USER,
      STORAGE_KEYS.CURRENT_USER_TYPE,
      STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID,
      STORAGE_KEYS.CURRENT_SOCIETE_CODE,
    ];
    keys.forEach((k) => {
      delete window.__FINAXIS_API_CACHE__[k];
    });
    const apiUrl = window.VITE_API_URL;
    if (apiUrl && !isFinaxisApiCircuitOpen()) {
      const userId = window.__FINAXIS_API_USER_ID__ || (getSession() && getSession().id) || null;
      const userType = window.__FINAXIS_API_USER_TYPE__ || (getSession() && getSession().type) || null;
      const headers = {
        'Content-Type': 'application/json',
        ...(userId ? { 'X-FINAXIS-User-Id': userId } : {}),
        ...(userType ? { 'X-FINAXIS-User-Type': userType } : {}),
      };
      keys.forEach((k) =>
        fetch(`${apiUrl.replace(/\/$/, '')}/api/storage`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ key: k, value: null }),
        })
          .then((res) => {
            if (res.ok) registerFinaxisCircuitSuccess();
          })
          .catch((e) => registerFinaxisCircuitFailure(e))
      );
    }

    keys.forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch (_) {}
    });
    try {
      localStorage.removeItem('currentSocieteSessionCode');
    } catch (_) {}
    try {
      import('../finaxisRegistryNavigation.js').then((m) => m.clearLastViewNavigationRegistry?.()).catch(() => {});
    } catch (_) {}
    try {
      import('./finaxisHubPrimaryStorage.js').then((m) => m.clearHubPrimarySessionInIndexedDb?.()).catch(() => {});
    } catch (_) {}
    return;
  }
  localStorage.removeItem('isLoggedIn');
  localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
  localStorage.removeItem(STORAGE_KEYS.CURRENT_USER);
  localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_TYPE);
  localStorage.removeItem(STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID);
  localStorage.removeItem(STORAGE_KEYS.CURRENT_SOCIETE_CODE);
  try {
    localStorage.removeItem('currentSocieteSessionCode');
  } catch (_) {}
  try {
    import('../finaxisRegistryNavigation.js').then((m) => m.clearLastViewNavigationRegistry?.()).catch(() => {});
  } catch (_) {}
  try {
    import('./finaxisHubPrimaryStorage.js').then((m) => m.clearHubPrimarySessionInIndexedDb?.()).catch(() => {});
  } catch (_) {}
}

/**
 * Supprime toutes les données de l'application (comptes, session, config, etc.).
 * Au prochain login, le Super-Admin par défaut sera recréé automatiquement.
 */
export function resetAllData() {
  if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__) {
    ALL_APP_KEYS.forEach((k) => {
      delete window.__FINAXIS_API_CACHE__[k];
    });
    Object.keys(window.__FINAXIS_API_CACHE__).forEach((k) => {
      if (k.startsWith('finaxis_')) delete window.__FINAXIS_API_CACHE__[k];
    });
    const apiUrl = window.VITE_API_URL;
    if (apiUrl && !isFinaxisApiCircuitOpen()) {
      const userId = window.__FINAXIS_API_USER_ID__ || (getSession() && getSession().id) || null;
      const userType = window.__FINAXIS_API_USER_TYPE__ || (getSession() && getSession().type) || null;
      const headers = {
        'Content-Type': 'application/json',
        ...(userId ? { 'X-FINAXIS-User-Id': userId } : {}),
        ...(userType ? { 'X-FINAXIS-User-Type': userType } : {}),
      };
      const toRemove = [
        ...ALL_APP_KEYS,
        ...Object.keys(window.__FINAXIS_API_CACHE__).filter((k) => k.startsWith('finaxis_')),
      ];
      toRemove.forEach((k) =>
        fetch(`${apiUrl.replace(/\/$/, '')}/api/storage`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ key: k, value: null }),
        })
          .then((res) => {
            if (res.ok) registerFinaxisCircuitSuccess();
          })
          .catch((e) => registerFinaxisCircuitFailure(e))
      );
    }
    if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem('lastView');
    try {
      import('./storagePlatformWorkspaces.js').then((m) => m.resetPlatformWorkspacesRegistryForPurge?.()).catch(() => {});
    } catch (_) {}
    return;
  }
  ALL_APP_KEYS.forEach((k) => localStorage.removeItem(k));
  if (typeof sessionStorage !== 'undefined') {
    sessionStorage.removeItem('lastView');
  }
  try {
    const keys = Object.keys(localStorage);
    keys.forEach((k) => {
      if (k.startsWith('finaxis_')) localStorage.removeItem(k);
    });
  } catch (_) {}
  try {
    import('./storagePlatformWorkspaces.js').then((m) => m.resetPlatformWorkspacesRegistryForPurge?.()).catch(() => {});
  } catch (_) {}
}

/**
 * Vérifie si l'utilisateur est connecté (lit localStorage ou cache API)
 */
export function getSession() {
  const isLoggedIn = getRawItem('isLoggedIn');
  if (isLoggedIn !== 'true' && isLoggedIn !== true) return null;
  const userId = getRawItem(STORAGE_KEYS.CURRENT_USER_ID);
  const compteId = getRawItem(STORAGE_KEYS.CURRENT_COMPTE_ETABLISSEMENT_ID);
  if (!userId && !compteId) return null;
  const displayName = getStored(STORAGE_KEYS.CURRENT_USER) || 'Utilisateur';
  const userType = getRawItem(STORAGE_KEYS.CURRENT_USER_TYPE) || 'administrateur';
  const societeCode = getRawItem(STORAGE_KEYS.CURRENT_SOCIETE_CODE) || null;
  const session = {
    id: userId || compteId,
    displayName,
    type: userType,
    societeCode,
  };
  if (userType === 'administrateur' && userId) {
    try {
      const { administrateurs } = getAdminAccounts();
      const admin = administrateurs.find((a) => a && a.id === userId);
      if (admin) {
        if (admin.role) session.role = admin.role;
        const d = admin.dirigeant;
        if (d && typeof d === 'object') {
          const pr = d.prenom != null ? String(d.prenom).trim() : '';
          const nm = d.nom != null ? String(d.nom).trim() : '';
          if (pr) session.prenom = pr;
          if (nm) session.nom = nm;
          const email = d.email != null ? String(d.email).trim() : '';
          if (email) session.email = email;
        }
        const username = admin.username != null ? String(admin.username).trim() : '';
        if (username) session.username = username;
        const ident =
          username || (d && typeof d === 'object' ? String(d.email || '').trim() : '') || '';
        if (ident) session.identifiant = ident;
      }
    } catch (_) {}
  }
  if (userType === 'compteEtablissement' && compteId) {
    try {
      const { comptesEtablissement } = getAdminAccounts();
      const compte = comptesEtablissement.find((c) => c && c.id === compteId);
      if (compte) {
        session.role = compte.role || 'user';
        const pr = compte.prenom != null ? String(compte.prenom).trim() : '';
        const nm = compte.nom != null ? String(compte.nom).trim() : '';
        if (pr) session.prenom = pr;
        if (nm) session.nom = nm;
        const username = compte.username != null ? String(compte.username).trim() : '';
        if (username) session.username = username;
        const email = compte.email != null ? String(compte.email).trim() : '';
        if (email) session.email = email;
        const ident = username || email || '';
        if (ident) session.identifiant = ident;
      } else {
        session.role = 'user';
      }
    } catch (_) {
      session.role = 'user';
    }
  }
  return session;
}

/**
 * Enregistre la société sélectionnée dans la session.
 * Écrit aussi la clé legacy `currentSocieteSessionCode` pour compatibilité avec dashboard.html.
 * Initialise `headerSessionStartByBucket[code]` pour que le timer React ait une valeur immédiate.
 */
export function setSocieteSession(code) {
  const c = code ? String(code).trim() : null;
  setStored(STORAGE_KEYS.CURRENT_SOCIETE_CODE, c);
  try {
    setStored('currentSocieteSessionCode', c || null);
  } catch (_) {}
  if (c) {
    try {
      const rawMap = localStorage.getItem('headerSessionStartByBucket');
      const map = rawMap ? JSON.parse(rawMap) : {};
      map[c] = new Date().toISOString();
      safeLocalSet('headerSessionStartByBucket', JSON.stringify(map));
    } catch (_) {}
  }
}

/**
 * Efface la société courante de la session (sans déconnecter l'utilisateur).
 */
export function clearSocieteSession() {
  const codeActuel = (() => {
    try {
      return getRawItem(STORAGE_KEYS.CURRENT_SOCIETE_CODE);
    } catch (_) {
      return null;
    }
  })();
  setStored(STORAGE_KEYS.CURRENT_SOCIETE_CODE, null);
  try {
    setStored('currentSocieteSessionCode', null);
  } catch (_) {}
  if (codeActuel) {
    try {
      const rawMap = localStorage.getItem('headerSessionStartByBucket');
      if (rawMap) {
        const map = JSON.parse(rawMap);
        delete map[codeActuel];
        safeLocalSet('headerSessionStartByBucket', JSON.stringify(map));
      }
    } catch (_) {}
  }
}

/**
 * Retourne le code interne de la société active.
 */
export function getCurrentSocieteCode() {
  return getRawItem(STORAGE_KEYS.CURRENT_SOCIETE_CODE) || null;
}
