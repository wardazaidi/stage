import { STORAGE_KEYS } from './storage/storageConstants.js';
import { normalizeSiret, findSiretConflict } from './storage/siretUtils.js';
import {
  getStored,
  setStored,
  bindStorageSessionGetter,
} from './storage/storageLayer.js';
import { getAdminAccounts, persistAdminAccountsPayload } from './storage/storageAdminAccounts.js';
import {
  getSession,
  createSession,
  logout,
  resetAllData,
  setSocieteSession,
  clearSocieteSession,
  getCurrentSocieteCode,
} from './storage/storageSession.js';

/** Ré-exports : les consommateurs importent toujours depuis `storageKeys.js`. */
export { STORAGE_KEYS };
export {
  hubExercisePeriodIsExactlyTwelveMonths,
  hubFindChronologicallyFirstExercice,
  hubFindExercicePrecedent,
  hubSuggestTwelveMonthPeriodAfterExerciseEnd,
  hubSuggestTwelveMonthPeriodBeforeExerciseStart,
  hubSuggestTwelveMonthPeriodAfterExerciseEndSafe,
  hubSuggestTwelveMonthPeriodBeforeExerciseStartSafe,
} from './storage/hubExercisePeriods.js';
export { getAdminAccounts } from './storage/storageAdminAccounts.js';
export {
  getSession,
  createSession,
  logout,
  resetAllData,
  setSocieteSession,
  clearSocieteSession,
  getCurrentSocieteCode,
} from './storage/storageSession.js';
export {
  getExercicesHubSnapshot,
  ensureDefaultExerciceForSocieteHub,
  setSocieteExerciceActifId,
  createExerciceHub,
  updateExerciceMetaHub,
  deleteExerciceHub,
  readExerciceJuridiqueAssocies,
  persistExerciceJuridiqueAssocies,
  readExerciceJuridiqueHub,
  persistExerciceJuridiqueHub,
  readExerciceVehiculesHub,
  persistExerciceJuridiqueVehicules,
  readExerciceFraisKmHub,
  persistExerciceJuridiqueFraisKmHub,
  readExerciceNotesDeFraisHub,
  persistExerciceJuridiqueNotesDeFraisHub,
  readExerciceEtablissementsHub,
  persistExerciceJuridiqueEtablissements,
  readExerciceParticipationsHub,
  persistExerciceJuridiqueParticipations,
  appendLiensToEtablissements,
  appendLiensToParticipations,
  removeEtablissementLienAt,
  removeEtablissementLiensVersSiret,
  removeParticipationLiensVersSiret,
  collectKnownSiretEntriesForLiens,
  findKnownSiretEntryForLiens,
  lierAuSiretPresentDansDossier,
  readExerciceSocialHub,
  persistExerciceSocialHub,
  readExerciceFiscalHub,
  persistExerciceFiscalHub,
  mutateExerciceJuridiqueHub,
} from './storage/storageHubExercice.js';
export {
  readExerciceComptabiliteHub,
  persistExerciceComptabiliteHub,
  resetComptabiliteFromFiscalHub,
  mergeComptabilitePlanPcgHub,
  collectComptesMouvementesSocieteHub,
} from './storage/storageHubComptabilite.js';
export {
  clearHistoriqueConnexionsHub,
  clearHistoriqueConnexionsForActor,
  appendHistoriqueConnexionActeur,
  mergeAdminCustomTitles,
  getAdminCustomTitles,
  setAdminCustomTitles,
  hubDeleteAdministrateur,
  hubChangeAdministrateurRole,
  hubUpdateAdministrateurPassword,
  hubUpdateAdministrateurProfil,
  hubSwitchAdministrateurSession,
  DEFAULT_FRAIS_KM_USER_RULES,
  getFraisKmUserRules,
  mergeFraisKmUserRules,
} from './storage/storageHubAdminAccounts.js';

const KEY = STORAGE_KEYS.ADMIN_ACCOUNTS;

const DEFAULT_HEADER_QUICK = { statut: true };

/**
 * Option d’affichage du taux global (%) dans le header (legacy + shell React), alignée sur administrateur.headerConfig.
 */
export function getHeaderQuickConfig() {
  const session = getSession();
  if (!session?.id) return { ...DEFAULT_HEADER_QUICK };
  try {
    const { administrateurs } = getAdminAccounts();
    const adm = (administrateurs || []).find((a) => a && a.id === session.id);
    if (!adm || !adm.headerConfig || typeof adm.headerConfig !== 'object') return { ...DEFAULT_HEADER_QUICK };
    return { ...DEFAULT_HEADER_QUICK, ...adm.headerConfig };
  } catch {
    return { ...DEFAULT_HEADER_QUICK };
  }
}

function readSocieteCode(societe) {
  if (!societe || typeof societe !== 'object') return '';
  return String(
    societe.codeInterne
    ?? societe.code_interne
    ?? societe.societeCodeInterne
    ?? societe.societe_code_interne
    ?? ''
  ).trim();
}

function buildSocieteCode() {
  return `soc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Migration: attribue automatiquement un codeInterne à toutes les sociétés
 * qui n'en possèdent pas (cas imports / anciens formats).
 */
export function migrateSocietesCodesInternes() {
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    if (!administrateurs.length) return { updated: 0 };

    const used = new Set();
    administrateurs.forEach((admin) => {
      (admin?.societes || []).forEach((soc) => {
        const c = readSocieteCode(soc);
        if (c) used.add(c);
      });
    });

    let updated = 0;
    administrateurs.forEach((admin) => {
      if (!Array.isArray(admin?.societes)) return;
      admin.societes.forEach((soc) => {
        if (!soc || typeof soc !== 'object') return;
        let code = readSocieteCode(soc);
        if (!code || used.has(code) && soc.codeInterne !== code) {
          do { code = buildSocieteCode(); } while (used.has(code));
          updated++;
        } else if (!soc.codeInterne) {
          // Normaliser la clé legacy vers codeInterne
          updated++;
        }
        used.add(code);
        soc.codeInterne = code;
      });
    });

    if (updated > 0) {
      const payload = Object.assign({}, rawData, {
        administrateurs,
        comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
          ? rawData.comptesEtablissement
          : [],
      });
      setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    }
    return { updated };
  } catch (_) {
    return { updated: 0 };
  }
}

/** Identifiants du compte Super-Admin par défaut (alignés sur l'ancienne app) */
const DEFAULT_SUPER_ADMIN_EMAIL = 'superadmin@demba.com';
const DEFAULT_SUPER_ADMIN_PASSWORD = 'SuperAdmin2024!';

/**
 * Crée le compte Super-Admin par défaut dans localStorage s'il n'existe aucun compte.
 * Permet de se connecter avec superadmin@demba.com / SuperAdmin2024! au premier lancement.
 */
export function ensureSuperAdmin() {
  const { administrateurs } = getAdminAccounts();
  if (administrateurs && administrateurs.length > 0) return;
  const id = 'admin_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
  const admin = {
    id,
    username: DEFAULT_SUPER_ADMIN_EMAIL,
    password: DEFAULT_SUPER_ADMIN_PASSWORD,
    role: 'super-admin',
    dirigeant: {
      titre: 'M.',
      nom: 'Admin',
      prenom: 'Super',
      email: DEFAULT_SUPER_ADMIN_EMAIL,
      telephone: '',
      adresse: '',
      codePostal: '',
      ville: '',
      estAssocie: false,
    },
    societes: [],
    societeCouranteCodeInterne: null,
    customTitles: null,
    createdBy: null,
    permissions: [],
    active: true,
    dateCreation: new Date().toISOString(),
    derniereConnexion: null,
  };
  const payload = { administrateurs: [admin], comptesEtablissement: [] };
  try {
    setStored(KEY, payload);
  } catch (e) {
    console.warn('ensureSuperAdmin: impossible d\'écrire les comptes', e);
  }
}

/**
 * Authentification : même logique que dataManager.authenticate (email + password)
 * Retourne { success, user, error } avec user = { id, displayName, role, type: 'administrateur'|'compteEtablissement' }
 */
export function authenticate(emailOrIdentifier, password) {
  if (!emailOrIdentifier || typeof emailOrIdentifier !== 'string' || !password || typeof password !== 'string') {
    return { success: false, error: 'Email et mot de passe requis' };
  }
  const cleanEmail = emailOrIdentifier.trim().toLowerCase();
  if (cleanEmail.length < 5) {
    return { success: false, error: 'Email invalide' };
  }

  // S'il n'y a aucun compte, créer le Super-Admin par défaut (comme l'ancienne app)
  ensureSuperAdmin();

  let { administrateurs, comptesEtablissement } = getAdminAccounts();

  const getAdminEmail = (a) =>
    (a.dirigeant?.email || '').trim().toLowerCase() || (a.username || '').trim().toLowerCase();

  let admin = administrateurs.find((a) => {
    const em = getAdminEmail(a);
    return em && em === cleanEmail;
  });
  if (!admin) {
    admin = administrateurs.find((a) => (a.username || '').trim().toLowerCase() === cleanEmail);
  }
  // Accepter aussi "superadmin" comme identifiant (legacy)
  if (!admin && (cleanEmail === 'superadmin' || cleanEmail === DEFAULT_SUPER_ADMIN_EMAIL)) {
    admin = administrateurs.find((a) => {
      const em = getAdminEmail(a);
      return em === DEFAULT_SUPER_ADMIN_EMAIL || (a.username || '').trim().toLowerCase() === 'superadmin';
    });
  }

  if (admin) {
    if (admin.password !== password) {
      return { success: false, error: 'Identifiants incorrects.' };
    }
    const displayName =
      (admin.dirigeant?.prenom && admin.dirigeant?.nom
        ? `${admin.dirigeant.prenom} ${admin.dirigeant.nom}`.trim()
        : admin.dirigeant?.email || admin.username || 'Utilisateur');
    return {
      success: true,
      user: {
        id: admin.id,
        displayName,
        role: admin.role || 'user',
        type: 'administrateur',
        raw: admin,
      },
    };
  }

  const compte = comptesEtablissement.find(
    (c) => (c.email || c.username || '').trim().toLowerCase() === cleanEmail
  );
  if (compte && compte.password === password) {
    const displayName = (compte.prenom && compte.nom ? `${compte.prenom} ${compte.nom}`.trim() : null) || compte.email || compte.username || 'Utilisateur';
    return {
      success: true,
      user: {
        id: compte.id,
        displayName,
        role: 'user',
        type: 'compteEtablissement',
        raw: compte,
      },
    };
  }

  return { success: false, error: 'Identifiants incorrects.' };
}

/**
 * Connexion par identifiant (e-mail ou username) uniquement : le mot de passe est lu
 * sur l’enregistrement admin / compte établissement en stockage local (mode démo / sans IdP).
 */
export function authenticateByEmailOnly(emailOrIdentifier) {
  if (!emailOrIdentifier || typeof emailOrIdentifier !== 'string') {
    return { success: false, error: 'Email requis' };
  }
  const cleanEmail = emailOrIdentifier.trim().toLowerCase();
  if (cleanEmail.length < 5) {
    return { success: false, error: 'Email invalide' };
  }

  ensureSuperAdmin();

  const { administrateurs, comptesEtablissement } = getAdminAccounts();

  const getAdminEmail = (a) =>
    (a.dirigeant?.email || '').trim().toLowerCase() || (a.username || '').trim().toLowerCase();

  let admin = administrateurs.find((a) => {
    const em = getAdminEmail(a);
    return em && em === cleanEmail;
  });
  if (!admin) {
    admin = administrateurs.find((a) => (a.username || '').trim().toLowerCase() === cleanEmail);
  }
  if (!admin && (cleanEmail === 'superadmin' || cleanEmail === DEFAULT_SUPER_ADMIN_EMAIL)) {
    admin = administrateurs.find((a) => {
      const em = getAdminEmail(a);
      return em === DEFAULT_SUPER_ADMIN_EMAIL || (a.username || '').trim().toLowerCase() === 'superadmin';
    });
  }

  if (admin) {
    const pwd = admin.password;
    if (pwd == null || typeof pwd !== 'string' || pwd === '') {
      return { success: false, error: 'Aucun mot de passe enregistré pour ce compte.' };
    }
    return authenticate(cleanEmail, pwd);
  }

  const compte = comptesEtablissement.find(
    (c) => (c.email || c.username || '').trim().toLowerCase() === cleanEmail
  );
  if (compte) {
    const pwd = compte.password;
    if (pwd == null || typeof pwd !== 'string' || pwd === '') {
      return { success: false, error: 'Aucun mot de passe enregistré pour ce compte.' };
    }
    return authenticate(cleanEmail, pwd);
  }

  return { success: false, error: 'Aucun compte associé à cet e-mail ou identifiant.' };
}

/**
 * Crée une session locale avec le super-admin par défaut (sans formulaire de connexion).
 */
export function bootstrapDefaultAdminSession() {
  ensureSuperAdmin();
  const result = authenticate(DEFAULT_SUPER_ADMIN_EMAIL, DEFAULT_SUPER_ADMIN_PASSWORD);
  if (!result.success) return { success: false, error: result.error };
  const cr = createSession(result.user);
  if (!cr.success) return { success: false, error: cr.error };
  return { success: true };
}

/**
 * Met à jour societeCouranteCodeInterne sur l'objet admin dans adminAccounts,
 * pour que le dashboard legacy (iframe) puisse lire la société active.
 */
export function updateAdminSocieteCourante(actorId, code) {
  if (!actorId) return;
  try {
    // Lire la valeur brute pour préserver TOUS les champs (dont viewFieldsConfig)
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const comptes = Array.isArray(rawData.comptesEtablissement) ? rawData.comptesEtablissement : [];
    const admin = administrateurs.find((a) => a && a.id === actorId);
    if (admin) {
      admin.societeCouranteCodeInterne = code || null;
      if (code) {
        // Connexion : effacer le flag "hub sans société" pour que getSocieteCourante() fonctionne
        admin.hubMaSocieteSansSocieteCourante = false;
      } else {
        // Déconnexion : poser le flag pour bloquer l'auto-sélection dans migrerMultiSocietes
        admin.hubMaSocieteSansSocieteCourante = true;
      }
      // Reconstruire le payload en préservant viewFieldsConfig et tout champ supplémentaire
      const payload = Object.assign({}, rawData, {
        administrateurs,
        comptesEtablissement: comptes,
      });
      setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
      return;
    }
    const compte = comptes.find((c) => c && c.id === actorId);
    if (compte) {
      compte.societeCouranteCodeInterne = code || null;
      if (code) {
        compte.hubMaSocieteSansSocieteCourante = false;
      } else {
        compte.hubMaSocieteSansSocieteCourante = true;
      }
      const payload = Object.assign({}, rawData, {
        administrateurs,
        comptesEtablissement: comptes,
      });
      setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    }
  } catch (e) {
    console.warn('updateAdminSocieteCourante', e);
  }
}

/**
 * Crée la première société d’un administrateur propriétaire (tableau vide).
 * Le code interne est le SIRET normalisé (14 chiffres), aligné sur l’identifiant légal.
 * Inadapté aux comptes délégués (createdBy).
 */
export function createFirstSocieteForAdmin(adminId, { raisonSociale, siret }) {
  if (!adminId) return { success: false, error: 'Session invalide' };
  const rs = String(raisonSociale || '').trim();
  if (!rs) return { success: false, error: 'La raison sociale est obligatoire' };
  const siretNorm = normalizeSiret(siret);
  if (!/^\d{14}$/.test(siretNorm)) {
    return { success: false, error: 'Le SIRET doit comporter exactement 14 chiffres' };
  }
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const idx = administrateurs.findIndex((a) => a && a.id === adminId);
    if (idx < 0) return { success: false, error: 'Administrateur introuvable' };
    const prev = administrateurs[idx];
    if (prev.createdBy) {
      return { success: false, error: 'Ce compte ne peut pas créer de société depuis cet écran' };
    }
    const existingSocietes = Array.isArray(prev.societes) ? prev.societes : [];
    if (existingSocietes.length > 0) {
      return { success: false, error: 'Une société existe déjà pour ce compte' };
    }
    const conflict = findSiretConflict(administrateurs, siretNorm);
    if (conflict) {
      return {
        success: false,
        error:
          'Ce SIRET est déjà enregistré pour « ' +
          conflict.raisonSociale +
          ' » (compte : ' +
          conflict.adminUsername +
          ').',
      };
    }

    const codeInterne = siretNorm;
    const societe = {
      id: `soc_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
      raisonSociale: rs.toUpperCase(),
      siret: siretNorm,
      codeInterne,
      exercices: [],
      exerciceActifId: null,
      clients: [],
      parametres: {
        gestionSalaries: 'Non',
        etablissementsSecondaires: 'Non',
        filialesParticipations: 'Non',
      },
    };

    const admin = { ...prev, societes: [...existingSocietes, societe] };
    if (!Array.isArray(admin.droitsAccesSociete)) admin.droitsAccesSociete = [];
    if (!admin.droitsAccesSociete.some((d) => d && d.societeCodeInterne === codeInterne)) {
      admin.droitsAccesSociete.push({
        societeCodeInterne: codeInterne,
        typeAcces: 'propriétaire',
        dateAttribution: new Date().toISOString(),
        attribuePar: null,
      });
    }
    admin.societeCouranteCodeInterne = codeInterne;
    admin.hubMaSocieteSansSocieteCourante = false;

    const administrateursNext = administrateurs.slice();
    administrateursNext[idx] = admin;

    const payload = Object.assign({}, rawData, {
      administrateurs: administrateursNext,
      comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
        ? rawData.comptesEtablissement
        : [],
    });
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    return { success: true, societe };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lors de la création' };
  }
}

/**
 * Crée une société pour un administrateur propriétaire (depuis le changement d'espace).
 * Le code interne est le SIRET normalisé (14 chiffres), aligné sur l’identifiant légal.
 * Paramètres : raisonSociale, formeJuridique (obligatoire), siret (14 chiffres).
 * Inadapté aux comptes délégués (createdBy).
 */
export function createSocieteForAdmin(adminId, { raisonSociale, siret, formeJuridique }) {
  if (!adminId) return { success: false, error: 'Session invalide' };
  const rs = String(raisonSociale || '').trim();
  if (!rs) return { success: false, error: 'La raison sociale est obligatoire' };
  const fj = String(formeJuridique || '').trim();
  if (!fj) return { success: false, error: 'La forme juridique est obligatoire' };
  const siretNorm = normalizeSiret(siret);
  if (!/^\d{14}$/.test(siretNorm)) {
    return { success: false, error: 'Le SIRET doit comporter exactement 14 chiffres' };
  }
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const idx = administrateurs.findIndex((a) => a && a.id === adminId);
    if (idx < 0) return { success: false, error: 'Administrateur introuvable' };
    const prev = administrateurs[idx];
    if (prev.createdBy) {
      return { success: false, error: 'Ce compte ne peut pas créer de société depuis cet écran' };
    }
    const existingSocietes = Array.isArray(prev.societes) ? prev.societes : [];
    const conflict = findSiretConflict(administrateurs, siretNorm);
    if (conflict) {
      return {
        success: false,
        error:
          'Ce SIRET est déjà enregistré pour « ' +
          conflict.raisonSociale +
          ' » (compte : ' +
          conflict.adminUsername +
          ').',
      };
    }

    const codeInterne = siretNorm;
    const societe = {
      id: `soc_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`,
      raisonSociale: rs.toUpperCase(),
      formeJuridique: fj,
      siret: siretNorm,
      codeInterne,
      exercices: [],
      exerciceActifId: null,
      clients: [],
      parametres: {
        gestionSalaries: 'Non',
        etablissementsSecondaires: 'Non',
        filialesParticipations: 'Non',
      },
    };

    const admin = { ...prev, societes: [...existingSocietes, societe] };
    if (!Array.isArray(admin.droitsAccesSociete)) admin.droitsAccesSociete = [];
    if (!admin.droitsAccesSociete.some((d) => d && d.societeCodeInterne === codeInterne)) {
      admin.droitsAccesSociete.push({
        societeCodeInterne: codeInterne,
        typeAcces: 'propriétaire',
        dateAttribution: new Date().toISOString(),
        attribuePar: null,
      });
    }
    admin.societeCouranteCodeInterne = codeInterne;
    admin.hubMaSocieteSansSocieteCourante = false;

    const administrateursNext = administrateurs.slice();
    administrateursNext[idx] = admin;

    const payload = Object.assign({}, rawData, {
      administrateurs: administrateursNext,
      comptesEtablissement: Array.isArray(rawData.comptesEtablissement)
        ? rawData.comptesEtablissement
        : [],
    });
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    return { success: true, societe };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lors de la création' };
  }
}

bindStorageSessionGetter(() => getSession());
