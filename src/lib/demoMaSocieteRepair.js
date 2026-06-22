/**
 * Jeu DEMO — rattachement des collaborateurs au compte dirigeant demo@demo.com (createdBy).
 * Répare les données créées avant la synchro IndexedDB (adminMirror).
 */
import { getAdminAccounts, persistAdminAccountsPayload } from './storage/storageAdminAccounts.js';
import { getStored } from './storage/storageLayer.js';
import { STORAGE_KEYS } from './storage/storageConstants.js';

export const DEMO_OWNER_EMAIL = 'demo@demo.com';

/** Comptes Ma Société rattachés au dirigeant DEMO (hors compte établissement). */
export const DEMO_MA_SOCIETE_COLLABORATEUR_EMAILS = [
  'collaborateur@demo.com',
  'lucas.martin@demo.com',
  'sophie.bernard@demo.com',
  'karim.diallo@demo.com',
  'emma.petit@demo.com',
  'thomas.leroy@demo.com',
];

/** Noms affichés dans Utilisateurs Ma Société — aligner js/utils/test-data-seeder.js (seedDemoMaSocieteCollaborateurs). */
export const DEMO_MA_SOCIETE_DIRIGEANTS_BY_EMAIL = {
  'collaborateur@demo.com': {
    titre: 'Mme',
    nom: 'RENARD',
    prenom: 'Chloé',
    telephone: '0900000099',
  },
  'lucas.martin@demo.com': {
    titre: 'M.',
    nom: 'CHEVALIER',
    prenom: 'Adrien',
    telephone: '0900000101',
  },
  'sophie.bernard@demo.com': {
    titre: 'Mme',
    nom: 'MARCHAND',
    prenom: 'Margot',
    telephone: '0900000102',
  },
  'karim.diallo@demo.com': {
    titre: 'M.',
    nom: 'BONNET',
    prenom: 'Rémi',
    telephone: '0900000103',
  },
  'emma.petit@demo.com': {
    titre: 'Mme',
    nom: 'LEFEVRE',
    prenom: 'Louise',
    telephone: '0900000104',
  },
  'thomas.leroy@demo.com': {
    titre: 'M.',
    nom: 'PERRIN',
    prenom: 'Jules',
    telephone: '0900000105',
  },
};

const DEMO_COLLAB_EMAIL_SET = new Set(
  DEMO_MA_SOCIETE_COLLABORATEUR_EMAILS.map((e) => e.toLowerCase())
);

function sameAccountId(a, b) {
  if (a == null || b == null || a === '' || b === '') return false;
  return String(a) === String(b);
}

export function adminLoginEmail(admin) {
  return String(admin?.username || admin?.dirigeant?.email || '')
    .trim()
    .toLowerCase();
}

export function isDemoOwnerAccount(adminOrUser) {
  if (!adminOrUser) return false;
  const fromUser = adminOrUser.username ? String(adminOrUser.username).trim().toLowerCase() : '';
  if (fromUser === DEMO_OWNER_EMAIL) return true;
  return adminLoginEmail(adminOrUser) === DEMO_OWNER_EMAIL;
}

export function isDemoMaSocieteCollaborateurEmail(email) {
  return DEMO_COLLAB_EMAIL_SET.has(String(email || '').trim().toLowerCase());
}

/** Met à jour dirigeant.nom / prenom (et champs liés) pour un compte collaborateur démo. */
export function applyDemoMaSocieteDirigeantProfile(admin) {
  if (!admin) return false;
  const email = adminLoginEmail(admin);
  const def = DEMO_MA_SOCIETE_DIRIGEANTS_BY_EMAIL[email];
  if (!def) return false;
  if (!admin.dirigeant || typeof admin.dirigeant !== 'object') {
    admin.dirigeant = { email };
  }
  const dg = admin.dirigeant;
  if (def.titre) dg.titre = def.titre;
  if (def.nom) dg.nom = def.nom;
  if (def.prenom) dg.prenom = def.prenom;
  if (def.telephone) dg.telephone = def.telephone;
  if (!dg.email) dg.email = email;
  return true;
}

export function refreshAllDemoMaSocieteDirigeants(administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  let changed = 0;
  for (const admin of list) {
    if (applyDemoMaSocieteDirigeantProfile(admin)) changed += 1;
  }
  return changed;
}

/**
 * Corrige createdBy + métadonnées minimales sur les comptes démo collaborateurs.
 * @returns {{ changed: number, ownerId: string|null, administrateurs: object[] }}
 */
export function repairDemoMaSocieteCollaborateurs(administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  const owner = list.find((a) => a && isDemoOwnerAccount(a));
  if (!owner?.id) {
    return { changed: 0, ownerId: null, administrateurs: list };
  }
  const ownerId = String(owner.id);
  let changed = 0;

  for (const admin of list) {
    if (!admin || isDemoOwnerAccount(admin)) continue;
    const email = adminLoginEmail(admin);
    if (!DEMO_COLLAB_EMAIL_SET.has(email)) continue;

    let touched = false;
    if (!sameAccountId(admin.createdBy, ownerId)) {
      admin.createdBy = ownerId;
      touched = true;
    }
    if (admin.active === false) {
      admin.active = true;
      touched = true;
    }
    if (applyDemoMaSocieteDirigeantProfile(admin)) touched = true;
    if (touched) changed += 1;
  }

  return { changed, ownerId, administrateurs: list };
}

/**
 * Lit adminAccounts, répare si besoin, persiste (IndexedDB + cache React via setStored).
 * @returns {number} nombre de comptes corrigés
 */
export function loadRepairAndPersistDemoMaSociete() {
  const raw = getStored(STORAGE_KEYS.ADMIN_ACCOUNTS);
  if (!raw || Array.isArray(raw)) return 0;

  const administrateurs = Array.isArray(raw.administrateurs) ? raw.administrateurs : [];
  const { changed, administrateurs: next } = repairDemoMaSocieteCollaborateurs(administrateurs);
  if (changed > 0) {
    persistAdminAccountsPayload(raw, next);
  }
  return changed;
}

/** Comptes visibles pour le dirigeant DEMO (après réparation logique). */
export function listDemoMaSocieteCollaborators(administrateurs) {
  const list = Array.isArray(administrateurs) ? administrateurs : [];
  const owner = list.find((a) => a && isDemoOwnerAccount(a));
  if (!owner?.id) return [];

  const ownerId = String(owner.id);
  const out = [];
  const seen = new Set();

  for (const admin of list) {
    if (!admin?.id || seen.has(String(admin.id))) continue;
    const email = adminLoginEmail(admin);
    const byCreator = sameAccountId(admin.createdBy, ownerId);
    const byRoster = DEMO_COLLAB_EMAIL_SET.has(email);
    if (!byCreator && !byRoster) continue;
    if (isDemoOwnerAccount(admin)) continue;
    seen.add(String(admin.id));
    out.push(admin);
  }
  return out;
}

if (typeof window !== 'undefined') {
  window.__finaxisRepairDemoMaSociete = loadRepairAndPersistDemoMaSociete;
}
