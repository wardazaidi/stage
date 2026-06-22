/**
 * Helpers « Administration » / « Gestion des comptes » — alignés sur admin-manager / gestion-comptes-manager (fusion par email, filtres, exports).
 */

import { getAdminAccounts } from './storageKeys';
import { formatDenominationSociale } from './formatDenominationSociale.js';

const SEED_TAG = 'finaxis_test_seed';

export function roleRank(role) {
  const r = String(role || 'user').trim();
  if (r === 'super-admin') return 3;
  if (r === 'admin') return 2;
  return 1;
}

/** Même logique que fusionnerComptesMemePersonne (plain JSON). */
export function mergeAdministrateursByEmail(administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs.filter(Boolean) : [];
  const byKey = new Map();
  for (const acc of list) {
    const email = String(acc.dirigeant?.email || '').trim().toLowerCase();
    const key = email || acc.id;
    const prev = byKey.get(key);
    const rr = roleRank(acc.role);
    if (!prev || rr > roleRank(prev.role)) byKey.set(key, acc);
  }
  return Array.from(byKey.values());
}

export function adminDisplayName(admin) {
  if (!admin) return '';
  const d = admin.dirigeant;
  try {
    if (d && typeof d.getNomComplet === 'function') {
      const gc = String(d.getNomComplet() || '').trim();
      if (gc) return gc;
    }
  } catch (_) {
    /* instance legacy partielle */
  }
  const plain = d && typeof d === 'object' ? d : {};
  const full = `${plain.prenom || ''} ${plain.nom || ''}`.trim();
  if (full) return full;
  try {
    if (d && typeof d.getEmail === 'function') {
      const em = String(d.getEmail() || '').trim();
      if (em) return em;
    }
  } catch (_) {}
  return String(plain.email || admin.username || admin.id || '').trim() || '—';
}

export function adminPrimarySocieteLabel(admin) {
  if (!admin) return '—';
  const societes = Array.isArray(admin.societes) ? admin.societes : [];
  if (!societes.length) return '—';
  const cur = String(admin.societeCouranteCodeInterne || '').trim();
  let pick = societes[0];
  if (cur) {
    const found = societes.find((s) => s && String(s.codeInterne || '').trim() === cur);
    if (found) pick = found;
  }
  const rs = formatDenominationSociale(pick?.raisonSociale ?? pick?.raison_sociale ?? '');
  return rs || String(pick?.siret || '').trim() || '—';
}

export function societesCount(admin) {
  if (!admin || !Array.isArray(admin.societes)) return 0;
  const seen = new Set();
  let n = 0;
  for (const s of admin.societes) {
    if (!s) continue;
    const k = String(s.codeInterne || s.id || s.siret || s.raisonSociale || '').trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    n += 1;
  }
  return n;
}

export function sortMergedAdministrateurs(rows) {
  const order = (r) => (r === 'super-admin' ? 0 : r === 'admin' ? 1 : 2);
  return rows.slice().sort((a, b) => {
    const ro = order(a.role) - order(b.role);
    if (ro !== 0) return ro;
    return adminDisplayName(a).localeCompare(adminDisplayName(b), 'fr');
  });
}

export function isActiveLastLogin(iso, sevenDaysMs = 7 * 24 * 60 * 60 * 1000) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t < sevenDaysMs;
}

/**
 * Dernière connexion « effective » (global + map par société), pour filtres Actifs / Inactifs alignés legacy.
 */
export function getEffectiveLastConnectionMs(admin) {
  if (!admin) return NaN;
  let max = NaN;
  const bump = (iso) => {
    if (iso == null || iso === '') return;
    const t = new Date(iso).getTime();
    if (Number.isNaN(t)) return;
    max = Number.isNaN(max) ? t : Math.max(max, t);
  };
  bump(admin.derniereConnexion);
  const map = admin.derniereConnexionParSociete;
  if (map && typeof map === 'object') {
    Object.values(map).forEach((v) => bump(v));
  }
  return max;
}

export function formatEffectiveLastConnection(admin, locale = 'fr-FR') {
  const ms = getEffectiveLastConnectionMs(admin);
  if (Number.isNaN(ms)) return '—';
  try {
    return new Date(ms).toLocaleString(locale);
  } catch {
    return '—';
  }
}

export function filterAdministrateursMerged(merged, { search, roleFilter, statusFilter }) {
  const q = String(search || '').trim().toLowerCase();
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  return merged.filter((a) => {
    const fullName = adminDisplayName(a).toLowerCase();
    const email = String(a.dirigeant?.email || '').toLowerCase();
    const username = String(a.username || '').toLowerCase();
    const sName = adminPrimarySocieteLabel(a).toLowerCase();
    const textOk =
      !q ||
      fullName.includes(q) ||
      email.includes(q) ||
      username.includes(q) ||
      sName.includes(q);
    const role =
      a.role === 'super-admin' ? 'super-admin' : a.role === 'admin' ? 'admin' : 'user';
    const roleOk = roleFilter === 'all' || role === roleFilter;
    const lastMs = getEffectiveLastConnectionMs(a);
    const active = !Number.isNaN(lastMs) && lastMs > sevenDaysAgo;
    const statusOk =
      statusFilter === 'all' || (statusFilter === 'active' ? active : !active);
    return textOk && roleOk && statusOk;
  });
}

export function countManagedAdministrateurs(currentAdminId, administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  return list.filter((u) => {
    if (!u || u.id === currentAdminId) return false;
    return u.createdBy === currentAdminId || u.__seedTag === SEED_TAG;
  }).length;
}

export function exportAdministrateursCsv(rows, filenamePrefix = 'comptes') {
  const headers = ['id', 'username', 'nom', 'prenom', 'email', 'role', 'societe', 'dateCreation', 'derniereConnexion'];
  const lines = rows.map((a) => {
    const d = a.dirigeant || {};
    return [
      a.id || '',
      a.username || '',
      d.nom || '',
      d.prenom || '',
      d.email || '',
      a.role || '',
      adminPrimarySocieteLabel(a),
      a.dateCreation || '',
      a.derniereConnexion || '',
    ].map((v) => `"${String(v).replace(/"/g, '""')}"`);
  });
  const csv = [headers.join(',')].concat(lines.map((r) => r.join(','))).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function exportAdministrateursJson(rows, filenamePrefix = 'comptes') {
  const payload = rows.map((a) => {
    const d = a.dirigeant || {};
    return {
      id: a.id,
      username: a.username || '',
      nom: d.nom || '',
      prenom: d.prenom || '',
      email: d.email || '',
      role: a.role || '',
      societe: adminPrimarySocieteLabel(a),
      dateCreation: a.dateCreation || '',
      derniereConnexion: a.derniereConnexion || '',
    };
  });
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  const el = document.createElement('a');
  el.href = URL.createObjectURL(blob);
  el.download = `${filenamePrefix}-${new Date().toISOString().slice(0, 10)}.json`;
  el.click();
  URL.revokeObjectURL(el.href);
}

/** Résumé léger (export hero administration legacy). */
export function exportAdministrationSummaryPayload(administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  const accounts = list.map((a) => ({
    id: a.id,
    username: a.username,
    role: a.role,
    societe: adminPrimarySocieteLabel(a),
    dateCreation: a.dateCreation,
    derniereConnexion: a.derniereConnexion,
  }));
  return {
    date: new Date().toISOString(),
    count: accounts.length,
    accounts,
  };
}

export function downloadAdministrationSummary(administrateurs) {
  const payload = exportAdministrationSummaryPayload(administrateurs);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `administration-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Export massif super-admin (structure proche exportAllData legacy). */
export async function downloadFullAppDataExport() {
  try {
    const { warmFinaxisAppRegistry } = await import('./storage/storagePlatformWorkspaces.js');
    await warmFinaxisAppRegistry();
  } catch (_) {}
  const { administrateurs, comptesEtablissement, platformWorkspaces } = getAdminAccounts();
  let fieldsConfiguration = null;
  try {
    const fc = typeof localStorage !== 'undefined' ? localStorage.getItem('fieldsConfiguration') : null;
    if (fc) fieldsConfiguration = JSON.parse(fc);
  } catch {
    fieldsConfiguration = null;
  }
  const payload = {
    exportedAt: new Date().toISOString(),
    source: 'FINAXIS',
    adminAccounts: {
      administrateurs,
      comptesEtablissement,
      platformWorkspaces: Array.isArray(platformWorkspaces) ? platformWorkspaces : [],
    },
    ...(fieldsConfiguration != null ? { fieldsConfiguration } : {}),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `export-donnees-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function getAdministrateurRecord(adminId) {
  if (!adminId) return null;
  try {
    const { administrateurs } = getAdminAccounts();
    const list = Array.isArray(administrateurs) ? administrateurs : [];
    return list.find((a) => a && String(a.id) === String(adminId)) || null;
  } catch {
    return null;
  }
}

export function getCompteEtablissementRecord(compteId) {
  if (!compteId) return null;
  try {
    const { comptesEtablissement } = getAdminAccounts();
    const list = Array.isArray(comptesEtablissement) ? comptesEtablissement : [];
    return list.find((c) => c && c.id === compteId) || null;
  } catch {
    return null;
  }
}

export function canAccessAdministrationHub(user) {
  return !!(user && user.type === 'administrateur' && (user.role === 'admin' || user.role === 'super-admin'));
}

export function canAccessGestionComptesHub(user) {
  if (!user || user.type !== 'administrateur') return false;
  if (user.role === 'super-admin' || user.role === 'admin') return true;
  const rec = getAdministrateurRecord(user.id);
  const perms = Array.isArray(rec?.permissions) ? rec.permissions : [];
  return perms.includes('gestionComptes');
}

/** Modules « Liens des sociétés » / « Lier les sociétés (SIRET) » : non accessibles au rôle utilisateur (administrateur). */
export const LIENS_SIRET_DASHBOARD_MODULE_IDS = new Set([
  'liensEtablissements',
  'lierSiret',
  'lierEtablissementSociete',
]);

export function canAccessHubLiensSiretViews(user) {
  if (!user) return false;
  if (user.type === 'compteEtablissement') return true;
  if (user.type !== 'administrateur') return false;
  return user.role === 'admin' || user.role === 'super-admin';
}

export function filterDashboardModulesForLiensSiretAccess(rows, user) {
  if (!Array.isArray(rows)) return [];
  if (canAccessHubLiensSiretViews(user)) return rows;
  return rows.filter((r) => r && !LIENS_SIRET_DASHBOARD_MODULE_IDS.has(r.id));
}
