/**
 * Purge totale avant réinitialisation du jeu DEMO (localStorage, cache API, IndexedDB registre).
 * Exposé sur `window.__finaxisPurgeAllDataForDemo` pour le seeder legacy.
 */
import { STORAGE_KEYS } from './storage/storageConstants.js';
import { resetPlatformWorkspacesRegistryForPurge } from './storage/storagePlatformWorkspaces.js';

/** Clés métier à effacer (aligné test-data-seeder + storageSession). */
const DEMO_PURGE_LS_KEYS = [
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
  'finaxis_admin_sections_state',
  'finaxis_storage_config',
  'finaxis_notifications_v4',
  'finaxis_messagerie_v1',
  'finaxis_notif_settings',
  'finaxis_acces_externes_v1',
  STORAGE_KEYS.ETAT_AVANCEMENT_FICHES,
  'notifications',
  'calendarReminders',
  'backupList',
  'fieldsConfiguration',
  STORAGE_KEYS.LAST_VIEW,
  'modificationHistory',
  'workflows',
  'gestionCommerciale',
  'gestionCommerciale_numeros',
  'taxesImpotsEcheances',
  'calendarEcheanceStatuts',
  'history',
  'searchHistory',
];

function removeLocalStorageKey(key) {
  try {
    localStorage.removeItem(key);
  } catch (_) {}
}

function purgeLocalStorageForDemo() {
  if (typeof localStorage === 'undefined') return;
  DEMO_PURGE_LS_KEYS.forEach(removeLocalStorageKey);
  try {
    Object.keys(localStorage).forEach((k) => {
      if (k.startsWith('finaxis_') || k.startsWith('backup_')) removeLocalStorageKey(k);
    });
  } catch (_) {}
}

function purgeApiCacheForDemo() {
  if (typeof window === 'undefined' || !window.__FINAXIS_API_CACHE__) return;
  try {
    Object.keys(window.__FINAXIS_API_CACHE__).forEach((k) => {
      delete window.__FINAXIS_API_CACHE__[k];
    });
  } catch (_) {}
}

/**
 * Efface toutes les données applicatives (y compris modifications, historique, espaces IDB).
 */
export async function purgeAllDataForDemoReset() {
  purgeLocalStorageForDemo();
  purgeApiCacheForDemo();
  await resetPlatformWorkspacesRegistryForPurge();
}

if (typeof window !== 'undefined') {
  window.__finaxisPurgeAllDataForDemo = purgeAllDataForDemoReset;
}
