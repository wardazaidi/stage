export const KV_GLOBAL_KEYS = new Set();

export const KV_SESSION_KEYS = new Set([
  'isLoggedIn',
  'currentUserId',
  'currentUser',
  'currentUserType',
  'currentCompteEtablissementId',
  'lastLoginTime',
]);

export const KV_MIGRATION_FLAG_PREFIX = '__ns_migration_done__:';
export const KV_NAMESPACE_MIGRATION_VERSION = '1.0.0';

export function isGlobalKvKey(key) {
  return KV_GLOBAL_KEYS.has(key);
}

export function namespacedKvKey(userId, key) {
  return `user:${userId}:${key}`;
}

export function migrationFlagKey(userId) {
  return `${KV_MIGRATION_FLAG_PREFIX}${userId}`;
}
