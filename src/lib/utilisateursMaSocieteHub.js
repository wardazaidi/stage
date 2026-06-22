/**
 * Logique « Utilisateurs Ma Société » alignée sur dashboard.js (getUtilisateursMaSociete, en attente identifiants).
 */
import {
  isDemoOwnerAccount,
  listDemoMaSocieteCollaborators,
} from './demoMaSocieteRepair.js';

/** Aligné MODULES_PERMISSIONS_EXCLUDED (dashboard.js) */
export const UMS_PERMISSIONS_EXCLUDED = [
  'profile',
  'administration',
  'workspaceAssignment',
  'dashboardAnalytics',
  'diagnostic',
  'gestionCommerciale',
  'about',
  'evolutionsRoadmap',
];

/** Aligné STATIC_UMS_RESTRICTABLE_VIEWS (dashboard.js) */
export const UMS_RESTRICTABLE_MODULES = [
  'maSocieteModules',
  'exercices',
  'etablissements',
  'participations',
  'filiales',
  'importExport',
  'juridique',
  'social',
  'fiscal',
  'donneesIncompletes',
  'associes',
  'vehicules',
  'fraisKilometriques',
  'comptabiliteGenerale',
  'documents',
  'documentsGen',
  'calendrier',
  'calendrierTaches',
  'taxesImpots',
  'workflow',
  'historique',
  'connexionsHistorique',
  'calculatrice',
  'comparaison',
  'sauvegarde',
  'messagerie',
  'parametres',
  'customTitles',
  'fieldsConfiguration',
  'gestionChamps',
  'gestionDonneesExercices',
  'utilisateursMaSociete',
  'gestionComptes',
  'historiqueModifications',
];

/** Libellés FR pour la modale « droits modules » (alignés sur le registre des vues). */
export const UMS_MODULE_LABELS = {
  maSocieteModules: 'Modules Ma Société',
  exercices: 'Exercices',
  etablissements: 'Établissements',
  participations: 'Participations',
  filiales: 'Filiales',
  importExport: 'Import / Export',
  juridique: 'Informations juridiques',
  social: 'Social',
  fiscal: 'Fiscal',
  donneesIncompletes: 'Données incomplètes',
  associes: 'Associés',
  vehicules: 'Véhicules',
  fraisKilometriques: 'Frais kilométriques',
  notesDeFrais: 'Notes de frais',
  comptabiliteGenerale: 'Comptabilité générale',
  documents: 'Documents',
  documentsGen: 'Génération de documents',
  calendrier: 'Calendrier fiscal',
  calendrierTaches: 'Calendrier des tâches',
  taxesImpots: 'Taxes et impôts',
  workflow: 'Workflow',
  historique: 'Historique',
  connexionsHistorique: 'Connexions',
  calculatrice: 'Calculatrice',
  comparaison: 'Comparaison',
  sauvegarde: 'Sauvegarde',
  messagerie: 'Messagerie',
  notifications: 'Messagerie',
  parametres: 'Paramètres',
  customTitles: 'Titres personnalisés',
  fieldsConfiguration: 'Configuration des champs',
  gestionChamps: 'Gestion des champs',
  gestionDonneesExercices: 'Données par exercice',
  utilisateursMaSociete: 'Utilisateurs Ma Société',
  gestionComptes: 'Gestion des comptes',
  historiqueModifications: 'Historique des modifications',
};

/**
 * Identifiant de connexion déjà pris (tous administrateurs — cohérent avec la connexion).
 * @param {string} [excludeUserId] — exclure cet id du contrôle (mise à jour d’un compte existant).
 */
export function identifiantDejaUtiliseMaSociete(identifiant, administrateurs, excludeUserId) {
  const id = String(identifiant || '').trim().toLowerCase();
  if (!id) return false;
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  return list.some((a) => {
    if (!a) return false;
    if (excludeUserId != null && String(a.id) === String(excludeUserId)) return false;
    return String(a.username || '').trim().toLowerCase() === id;
  });
}

/** Validation email côté client (dataManager exige au moins 5 caractères sans SecurityUtils). */
export function validateMaSocieteEmailForCreate(email) {
  const raw = String(email || '').trim();
  const e = raw.toLowerCase();
  if (!e) return { ok: false, message: 'Email requis.' };
  if (e.length < 5) return { ok: false, message: 'Email trop court.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return { ok: false, message: 'Format email invalide.' };
  return { ok: true, email: e };
}

export function genererMotDePasseMaSociete(len = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  let pwd = '';
  for (let i = 0; i < len; i += 1) pwd += chars.charAt(Math.floor(Math.random() * chars.length));
  return pwd;
}

export function genererIdentifiantMaSociete(len = 10) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  let id = '';
  for (let i = 0; i < len; i += 1) id += chars.charAt(Math.floor(Math.random() * chars.length));
  return id;
}

function societeCodesOnAdmin(admin) {
  const codes = new Set();
  const cur = String(admin?.societeCouranteCodeInterne ?? admin?.societe_courante_code_interne ?? '').trim().toLowerCase();
  if (cur) codes.add(cur);
  const s0 = admin?.societe;
  if (s0 && typeof s0 === 'object') {
    const c = String(s0.codeInterne ?? s0.code_interne ?? '').trim().toLowerCase();
    if (c) codes.add(c);
  }
  (admin?.societes || []).forEach((s) => {
    if (!s || typeof s !== 'object') return;
    const c = String(s.codeInterne ?? s.code_interne ?? '').trim().toLowerCase();
    if (c) codes.add(c);
  });
  return codes;
}

/** Évite doublons d’id (super-admin / règles d’ajout cumulées). */
function dedupeAdministrateursById(list) {
  const seen = new Set();
  const out = [];
  for (const u of list || []) {
    if (!u) continue;
    const id = u.id != null && u.id !== '' ? String(u.id) : null;
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(u);
  }
  return out;
}

function sharesSocieteCode(admin, codeInterne) {
  if (!codeInterne) return false;
  const w = String(codeInterne).trim().toLowerCase();
  return societeCodesOnAdmin(admin).has(w);
}

function sameAccountId(a, b) {
  if (a == null || b == null || a === '' || b === '') return false;
  return String(a) === String(b);
}

function isSuperRole(admin) {
  return admin?.role === 'super-admin' || admin?.role === 'superAdmin';
}

function isAdminRole(admin) {
  return isSuperRole(admin) || admin?.role === 'admin';
}

export function getPremierUtilisateurMaSociete(actor, administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  const myCode = String(actor?.societeCouranteCodeInterne || '').trim().toLowerCase();
  if (!actor?.id || !myCode) return null;
  const admin = list.find(
    (u) =>
      u &&
      !isSuperRole(u) &&
      sharesSocieteCode(u, myCode) &&
      (u.role || '') === 'admin' &&
      u.id !== actor.id
  );
  return admin || null;
}

/**
 * @param {object} actor — enregistrement administrateur complet (getAdministrateurRecord)
 * @param {object[]} administrateurs — liste brute
 * @param {string} societeCodeInterne — société courante (code interne)
 */
export function listUtilisateursMaSociete(actor, administrateurs, societeCodeInterne) {
  if (!actor?.id) return [];
  const all = Array.isArray(administrateurs) ? administrateurs.filter(Boolean) : [];
  const superAdmin = all.find((u) => isSuperRole(u));
  const myCode = String(societeCodeInterne || actor.societeCouranteCodeInterne || '').trim().toLowerCase();

  const addSuperAdmin = (arr) => {
    if (superAdmin && superAdmin.id !== actor.id && !arr.some((u) => u.id === superAdmin.id)) {
      arr.push(superAdmin);
    }
    return arr;
  };
  const addAdminSociete = (arr) => {
    const adm = getPremierUtilisateurMaSociete(actor, all);
    if (adm && !arr.some((u) => u.id === adm.id)) arr.push(adm);
    return arr;
  };
  const addCreateur = (arr) => {
    if (actor.createdBy) {
      const createur = all.find((a) => a && a.id === actor.createdBy);
      if (createur && (createur.role === 'admin' || isSuperRole(createur)) && !arr.some((u) => u.id === createur.id)) {
        arr.push(createur);
      }
    }
    return arr;
  };

  if (actor.role === 'user') {
    let result = [actor];
    addAdminSociete(result);
    if (!result.some((u) => u.role === 'admin' || isSuperRole(u))) addCreateur(result);
    return dedupeAdministrateursById(addSuperAdmin(result));
  }
  if (!isAdminRole(actor)) {
    let result = [actor];
    addAdminSociete(result);
    if (!result.some((u) => u.role === 'admin' || isSuperRole(u))) addCreateur(result);
    return dedupeAdministrateursById(addSuperAdmin(result));
  }

  let result = all.filter((u) => {
    if (!u) return false;
    if (sameAccountId(u.id, actor.id)) return true;
    if (sameAccountId(u.createdBy, actor.id)) return true;
    if (!myCode) return false;
    return sharesSocieteCode(u, myCode);
  });
  if (isDemoOwnerAccount(actor)) {
    for (const u of listDemoMaSocieteCollaborators(all)) {
      if (u && !result.some((x) => sameAccountId(x.id, u.id))) result.push(u);
    }
  }
  return dedupeAdministrateursById(addSuperAdmin(result));
}

export function emailDejaUtiliseMaSociete(email, excludeUserId, scopeUsers) {
  if (!email || !String(email).trim()) return false;
  const emailNorm = String(email).trim().toLowerCase();
  return (scopeUsers || []).some((u) => {
    if (!u || (excludeUserId && u.id === excludeUserId)) return false;
    const uEmail = String(u.dirigeant?.email || '').trim().toLowerCase();
    return uEmail && uEmail === emailNorm;
  });
}

function keyUtilisateurEnAttente(u) {
  const email = String(u?.email || '').trim().toLowerCase();
  if (email) return email;
  return `${String(u?.prenom || '').trim()}|${String(u?.nom || '').trim()}`.toLowerCase().trim() || '';
}

/** Migre juridique.utilisateurs → utilisateursEnAttente (aligné dashboard.js). */
export function migrateUtilisateursVersEnAttente(juridique) {
  if (!juridique || typeof juridique !== 'object') return;
  if (!Array.isArray(juridique.utilisateursEnAttente)) juridique.utilisateursEnAttente = [];
  const legacy = juridique.utilisateurs;
  if (!Array.isArray(legacy) || legacy.length === 0) return;
  const map = new Map();
  (juridique.utilisateursEnAttente || []).forEach((u) => {
    const k = keyUtilisateurEnAttente(u);
    if (k) map.set(k, u);
  });
  legacy.forEach((u) => {
    const k = keyUtilisateurEnAttente(u);
    if (k && !map.has(k)) map.set(k, u);
  });
  juridique.utilisateursEnAttente = Array.from(map.values());
  juridique.utilisateurs = [];
  juridique.nombreUtilisateursEnAttente = juridique.utilisateursEnAttente.length;
  juridique.nombreUtilisateurs = juridique.nombreUtilisateursEnAttente;
}

/**
 * Utilisateurs importés sans compte admin (aligné getUtilisateursEnAttenteIdentifiants).
 */
export function listUtilisateursEnAttenteIdentifiants(scopeUsers, juridiqueCore) {
  if (!juridiqueCore || typeof juridiqueCore !== 'object') return [];
  migrateUtilisateursVersEnAttente(juridiqueCore);
  const importes = juridiqueCore.utilisateursEnAttente || [];
  if (!Array.isArray(importes) || importes.length === 0) return [];
  const emailsAdmins = new Set(
    (scopeUsers || []).map((a) => String(a?.dirigeant?.email || '').trim().toLowerCase()).filter(Boolean)
  );
  const seen = new Set();
  return importes.filter((u) => {
    const email = String(u?.email || '').trim().toLowerCase();
    const nom = String(u?.nom || '').trim();
    const prenom = String(u?.prenom || '').trim();
    const hasEmail = !!email;
    const hasNomPrenom = !!(nom || prenom);
    if (!hasEmail && !hasNomPrenom) return false;
    if (hasEmail && emailsAdmins.has(email)) return false;
    const dedupKey = hasEmail ? email : `${prenom}|${nom}`.toLowerCase();
    if (seen.has(dedupKey)) return false;
    seen.add(dedupKey);
    return true;
  });
}

export function defaultPermissionsPremierAdmin() {
  return UMS_RESTRICTABLE_MODULES.filter((m) => !UMS_PERMISSIONS_EXCLUDED.includes(m));
}

/**
 * Droits par défaut pour un compte « utilisateur » créé depuis Utilisateurs Ma Société
 * (pas le premier admin de la société). Inclut notamment **frais kilométriques** et les modules
 * métier courants ; exclut la gestion des comptes et la création d’utilisateurs.
 */
export function defaultPermissionsUtilisateurMaSociete() {
  const excludeForStandardUser = new Set([
    'utilisateursMaSociete',
    'gestionComptes',
    'historiqueModifications',
    'fieldsConfiguration',
    'gestionChamps',
  ]);
  return UMS_RESTRICTABLE_MODULES.filter(
    (m) => !UMS_PERMISSIONS_EXCLUDED.includes(m) && !excludeForStandardUser.has(m)
  );
}

export function canAccessUtilisateursMaSocieteHub(sessionUser, actorRecord) {
  if (!sessionUser || sessionUser.type !== 'administrateur') return false;
  if (sessionUser.role === 'super-admin' || sessionUser.role === 'admin') return true;
  const perms = Array.isArray(actorRecord?.permissions) ? actorRecord.permissions : [];
  return perms.includes('utilisateursMaSociete');
}

export function countCreesParActor(actorId, scopeUsers) {
  return (scopeUsers || []).filter((u) => u && u.createdBy === actorId).length;
}
