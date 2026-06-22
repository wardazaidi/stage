import { STORAGE_KEYS } from './storageConstants.js';
import { getStored } from './storageLayer.js';
import { getAdminAccounts, persistAdminAccountsPayload } from './storageAdminAccounts.js';
import { createSession, setSocieteSession, clearSocieteSession } from './storageSession.js';

const KEY = STORAGE_KEYS.ADMIN_ACCOUNTS;

const HISTO_CONN_MAX = 2000;

function sliceAdministrateurs(rawData) {
  return Array.isArray(rawData.administrateurs)
    ? rawData.administrateurs
    : Array.isArray(rawData)
      ? rawData
      : [];
}

function dedupHistoriqueRecent(list, entry) {
  const n = list.length;
  for (let i = Math.max(0, n - 6); i < n; i++) {
    const x = list[i];
    if (!x) continue;
    if (x.type !== entry.type) continue;
    if (String(x.societeCode || '') !== String(entry.societeCode || '')) continue;
    const d0 = Date.parse(x.date);
    const d1 = Date.parse(entry.date);
    if (!Number.isNaN(d0) && !Number.isNaN(d1) && Math.abs(d1 - d0) < 2500) return true;
  }
  return false;
}

/**
 * Ajoute une entrée dans `historiqueConnexions` de l’administrateur ou du compte établissement courant (données locales).
 */
export function appendHistoriqueConnexionActeur({
  actorId,
  actorType,
  type,
  societeCode,
  raisonSociale,
  nom,
  username,
}) {
  if (!actorId) return { success: false, error: 'Acteur invalide' };
  const t = type === 'déconnexion' || type === 'deconnexion' ? 'déconnexion' : 'connexion';
  const date = new Date().toISOString();
  const entry = {
    type: t,
    date,
    societeCode: societeCode != null ? String(societeCode).trim() : '',
    raisonSociale: raisonSociale != null ? String(raisonSociale).trim() : '',
    nom: nom != null ? String(nom).trim() : '',
    username: username != null ? String(username).trim() : '',
  };
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = sliceAdministrateurs(rawData);
    const comptes = Array.isArray(rawData.comptesEtablissement) ? rawData.comptesEtablissement : [];
    if (actorType === 'compteEtablissement') {
      const c = comptes.find((x) => x && x.id === actorId);
      if (!c) return { success: false, error: 'Compte introuvable' };
      if (!Array.isArray(c.historiqueConnexions)) c.historiqueConnexions = [];
      if (dedupHistoriqueRecent(c.historiqueConnexions, entry)) return { success: true, skipped: true };
      c.historiqueConnexions.push(entry);
      if (c.historiqueConnexions.length > HISTO_CONN_MAX) {
        c.historiqueConnexions = c.historiqueConnexions.slice(-HISTO_CONN_MAX);
      }
    } else {
      const admin = administrateurs.find((a) => a && a.id === actorId);
      if (!admin) return { success: false, error: 'Administrateur introuvable' };
      if (!Array.isArray(admin.historiqueConnexions)) admin.historiqueConnexions = [];
      if (dedupHistoriqueRecent(admin.historiqueConnexions, entry)) return { success: true, skipped: true };
      admin.historiqueConnexions.push(entry);
      if (admin.historiqueConnexions.length > HISTO_CONN_MAX) {
        admin.historiqueConnexions = admin.historiqueConnexions.slice(-HISTO_CONN_MAX);
      }
    }
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

/**
 * Vide `historiqueConnexions` pour un administrateur ou un compte établissement.
 */
export function clearHistoriqueConnexionsForActor(actorId, actorType) {
  if (!actorId) return { success: false, error: 'Session invalide' };
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = sliceAdministrateurs(rawData);
    const comptes = Array.isArray(rawData.comptesEtablissement) ? rawData.comptesEtablissement : [];
    if (actorType === 'compteEtablissement') {
      const c = comptes.find((x) => x && x.id === actorId);
      if (!c) return { success: false, error: 'Compte introuvable' };
      c.historiqueConnexions = [];
    } else {
      const admin = administrateurs.find((a) => a && a.id === actorId);
      if (!admin) return { success: false, error: 'Administrateur introuvable' };
      admin.historiqueConnexions = [];
    }
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

/**
 * Vide `historiqueConnexions` pour un administrateur (aligné initConnexionsHistoriqueView).
 * À combiner avec `EspaceSessionBus.clearHistory()` côté UI pour le buffer mémoire.
 */
export function clearHistoriqueConnexionsHub(adminId) {
  return clearHistoriqueConnexionsForActor(adminId, 'administrateur');
}

/**
 * Fusionne les titres de modules personnalisés sur le compte administrateur (customTitles).
 */
export function mergeAdminCustomTitles(adminId, partial) {
  if (!adminId || !partial || typeof partial !== 'object') {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin) return { success: false, error: 'Administrateur introuvable' };
    const prev = admin.customTitles && typeof admin.customTitles === 'object' ? admin.customTitles : {};
    admin.customTitles = { ...prev, ...partial };
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

export function getAdminCustomTitles(adminId) {
  if (!adminId) return {};
  try {
    const { administrateurs } = getAdminAccounts();
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin || !admin.customTitles || typeof admin.customTitles !== 'object') return {};
    return { ...admin.customTitles };
  } catch {
    return {};
  }
}

/** Remplace entièrement le map customTitles (objet plat string → string). */
export function setAdminCustomTitles(adminId, titles) {
  if (!adminId || !titles || typeof titles !== 'object') {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = Array.isArray(rawData.administrateurs)
      ? rawData.administrateurs
      : Array.isArray(rawData)
        ? rawData
        : [];
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin) return { success: false, error: 'Administrateur introuvable' };
    admin.customTitles = { ...titles };
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

function hubSliceAdministrateurs(rawData) {
  return Array.isArray(rawData.administrateurs)
    ? rawData.administrateurs
    : Array.isArray(rawData)
      ? rawData
      : [];
}

/**
 * Supprime un administrateur (dataManager.deleteAdministrateur — pas le super-admin).
 */
export function hubDeleteAdministrateur(actorAdminId, targetAdminId) {
  if (!actorAdminId || !targetAdminId) {
    return { success: false, error: 'Session invalide' };
  }
  if (actorAdminId === targetAdminId) {
    return { success: false, error: 'Vous ne pouvez pas supprimer votre propre compte depuis cet écran.' };
  }
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const idx = administrateurs.findIndex((a) => a && a.id === targetAdminId);
    if (idx < 0) return { success: false, error: 'Administrateur introuvable' };
    const admin = administrateurs[idx];
    if (admin.role === 'super-admin') {
      return { success: false, error: 'Impossible de supprimer le super-administrateur.' };
    }
    administrateurs.splice(idx, 1);
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

/**
 * Change le rôle (user | admin — pas le super-admin).
 */
export function hubChangeAdministrateurRole(_actorAdminId, targetAdminId, newRole) {
  const nr = String(newRole || '').trim();
  if (nr !== 'user' && nr !== 'admin') {
    return { success: false, error: 'Rôle invalide (user ou admin).' };
  }
  if (!targetAdminId) return { success: false, error: 'Cible invalide' };
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const admin = administrateurs.find((a) => a && a.id === targetAdminId);
    if (!admin) return { success: false, error: 'Administrateur introuvable' };
    if (admin.role === 'super-admin') {
      return { success: false, error: 'Le rôle super-admin ne peut pas être modifié.' };
    }
    admin.role = nr;
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

/**
 * Met à jour le mot de passe (interdit pour le super-admin).
 */
export function hubUpdateAdministrateurPassword(_actorAdminId, targetAdminId, newPassword) {
  const pwd = String(newPassword ?? '');
  if (!targetAdminId) return { success: false, error: 'Cible invalide' };
  if (!pwd.length) return { success: false, error: 'Mot de passe vide.' };
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const admin = administrateurs.find((a) => a && a.id === targetAdminId);
    if (!admin) return { success: false, error: 'Administrateur introuvable' };
    if (admin.role === 'super-admin') {
      return { success: false, error: 'Le mot de passe du super-admin ne peut pas être modifié ici.' };
    }
    admin.password = pwd;
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

/**
 * Met à jour identifiant, mot de passe (optionnel, ≥ 8 car.) et champs dirigeant sur le JSON adminAccounts.
 * Compte **super-admin** : uniquement si `opts.editingAsUserId` correspond au compte cible (auto-édition).
 * Recharge `dataManager` en mémoire si disponible.
 * @param {string} targetAdminId
 * @param {object} fields — titre, prenom, nom, email, telephone, adresse, codePostal, ville, estAssocie, username ; motDePasse si changement souhaité (non vide).
 * @param {{ editingAsUserId?: string }} [opts]
 */
export function hubUpdateAdministrateurProfil(targetAdminId, fields, opts) {
  const fid = String(targetAdminId || '').trim();
  if (!fid) return { success: false, error: 'Cible invalide.' };
  const f = fields && typeof fields === 'object' ? fields : {};
  const options = opts && typeof opts === 'object' ? opts : {};
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const idx = administrateurs.findIndex((a) => a && String(a.id) === fid);
    if (idx < 0) return { success: false, error: 'Administrateur introuvable.' };
    const admin = administrateurs[idx];
    if (admin.role === 'super-admin') {
      const actorId = options.editingAsUserId != null ? String(options.editingAsUserId).trim() : '';
      if (!actorId || actorId !== String(admin.id)) {
        return {
          success: false,
          error:
            'Le compte super-administrateur : seul le titulaire du compte peut le modifier depuis cet écran (auto-édition).',
        };
      }
    }

    if (f.username != null) {
      const unTrim = String(f.username).trim();
      if (!unTrim) return { success: false, error: 'Identifiant vide.' };
      const taken = administrateurs.some(
        (u) =>
          u &&
          String(u.id) !== fid &&
          String(u.username || '').trim().toLowerCase() === unTrim.toLowerCase()
      );
      if (taken) return { success: false, error: 'Cet identifiant est déjà utilisé.' };
      admin.username = unTrim;
    }

    const pwd = f.motDePasse != null ? String(f.motDePasse) : '';
    if (pwd) {
      if (pwd.length < 8) return { success: false, error: 'Le mot de passe doit contenir au moins 8 caractères.' };
      admin.password = pwd;
    }

    const prev = admin.dirigeant && typeof admin.dirigeant === 'object' ? admin.dirigeant : {};
    const d = { ...prev };
    if (f.titre != null) d.titre = String(f.titre).trim() === 'Mme' ? 'Mme' : 'M.';
    if (f.prenom != null) d.prenom = String(f.prenom || '').trim();
    if (f.nom != null) d.nom = String(f.nom || '').trim();
    if (f.email != null) d.email = String(f.email || '').trim().toLowerCase();
    if (f.telephone != null) d.telephone = String(f.telephone || '').trim();
    if (f.adresse != null) d.adresse = String(f.adresse || '').trim();
    if (f.codePostal != null) d.codePostal = String(f.codePostal || '').trim();
    if (f.ville != null) d.ville = String(f.ville || '').trim();
    if (f.estAssocie != null) d.estAssocie = !!f.estAssocie;

    const finalEmail = String(d.email || '').trim().toLowerCase();
    if (finalEmail.length < 5 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(finalEmail)) {
      return { success: false, error: 'E-mail invalide.' };
    }
    const dup = administrateurs.some(
      (u) =>
        u &&
        String(u.id) !== fid &&
        String(u.dirigeant?.email || '').trim().toLowerCase() === finalEmail
    );
    if (dup) return { success: false, error: 'Cet e-mail est déjà utilisé par un autre compte.' };

    if (!String(d.prenom || '').trim() || !String(d.nom || '').trim()) {
      return { success: false, error: 'Prénom et nom sont requis.' };
    }

    admin.dirigeant = d;
    administrateurs[idx] = admin;
    persistAdminAccountsPayload(rawData, administrateurs);
    try {
      if (
        typeof window !== 'undefined' &&
        window.dataManager &&
        typeof window.dataManager.loadFromLocalStorage === 'function'
      ) {
        window.dataManager.loadFromLocalStorage();
      }
    } catch (_) {
      /* ignore */
    }
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

/**
 * Bascule la session sur un autre administrateur (switchToUser) + société courante optionnelle.
 * Après appel : recharger la page pour resynchroniser React (AuthProvider).
 */

/** Règles IK / frais km personnalisables par administrateur (champ `fraisKmUserRules` sur le compte). */
export const DEFAULT_FRAIS_KM_USER_RULES = {
  /** Exiger un véhicule déclaré (parc) pour la saisie — rappel renforcé si activé. */
  vehiculeObligatoire: true,
  /** Rappel une fois par jour ouvré d’enregistrer les trajets. */
  rappelTrajetsQuotidien: true,
  /** Si vrai : remboursement / saisie week-end sans case d’exception. */
  remboursementWeekendPossible: false,
  /** Si vrai : bouton « Dupliquer le dernier trajet » dans le formulaire. */
  autoriserDuplicationSaisie: false,
  /**
   * Calendrier fiscal (agenda) : `weekend_ferme` = samedi/dimanche mis en évidence (pas de saisie prioritaire) ;
   * `weekend_ouvert` = week-end affiché comme un jour ouvré.
   */
  calendrierWeekendMode: 'weekend_ferme',
  /**
   * Plafond km professionnels / mois et calendrier, par conducteur (dirigeant ou associé).
   * `null` ou valeur non positive = pas de plafond.
   */
  plafondKmMois: null,
  /** Plafond indemnités IK (€) / mois calendrier, par conducteur. `null` = pas de plafond. */
  plafondIndemnitesMois: null,
  /**
   * Période pendant laquelle l’utilisateur peut déclarer des trajets (jj/mm/aaaa via contrôle date).
   * Les deux vides = pas de contrainte côté fiche. Sinon la date du trajet doit être comprise dans l’intervalle.
   */
  fraisKmDeclarationPeriodeDebut: '',
  fraisKmDeclarationPeriodeFin: '',
};

export function getFraisKmUserRules(adminId) {
  if (!adminId) return { ...DEFAULT_FRAIS_KM_USER_RULES };
  try {
    const { administrateurs } = getAdminAccounts();
    const admin = administrateurs.find((a) => a && a.id === adminId);
    const raw = admin?.fraisKmUserRules && typeof admin.fraisKmUserRules === 'object' ? admin.fraisKmUserRules : {};
    return { ...DEFAULT_FRAIS_KM_USER_RULES, ...raw };
  } catch {
    return { ...DEFAULT_FRAIS_KM_USER_RULES };
  }
}

/**
 * Fusionne les règles frais km sur l’administrateur connecté (persist adminAccounts).
 */
export function mergeFraisKmUserRules(adminId, partial) {
  if (!adminId || !partial || typeof partial !== 'object') {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const admin = administrateurs.find((a) => a && a.id === adminId);
    if (!admin) return { success: false, error: 'Administrateur introuvable' };
    const prev = getFraisKmUserRules(adminId);
    admin.fraisKmUserRules = { ...prev, ...partial };
    persistAdminAccountsPayload(rawData, administrateurs);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}

export function hubSwitchAdministrateurSession(targetAdminId, societeCodeInterne) {
  if (!targetAdminId) return { success: false, error: 'Compte invalide' };
  try {
    const rawData = getStored(KEY) || {};
    const administrateurs = hubSliceAdministrateurs(rawData);
    const admin = administrateurs.find((a) => a && a.id === targetAdminId);
    if (!admin) return { success: false, error: 'Administrateur introuvable' };

    const societes = Array.isArray(admin.societes) ? admin.societes : [];
    const codeOpt = societeCodeInterne != null ? String(societeCodeInterne).trim() : '';

    if (codeOpt) {
      const ok = societes.some((s) => s && String(s.codeInterne || '').trim() === codeOpt);
      if (!ok) return { success: false, error: 'Code société inconnu pour ce compte.' };
      admin.societeCouranteCodeInterne = codeOpt;
      admin.hubMaSocieteSansSocieteCourante = false;
    } else if (societes.length > 0) {
      const cur = String(admin.societeCouranteCodeInterne || '').trim();
      const curLower = cur.toLowerCase();
      const couranteOk =
        cur &&
        societes.some((s) => s && String(s.codeInterne || '').trim().toLowerCase() === curLower);
      if (!couranteOk) {
        admin.societeCouranteCodeInterne = String(societes[0].codeInterne || '').trim();
      }
      admin.hubMaSocieteSansSocieteCourante = false;
    }

    persistAdminAccountsPayload(rawData, administrateurs);

    const d = admin.dirigeant || {};
    const displayName =
      (d.prenom && d.nom ? `${String(d.prenom).trim()} ${String(d.nom).trim()}`.trim() : '') ||
      String(d.email || '').trim() ||
      String(admin.username || '').trim() ||
      'Utilisateur';

    const sessionUser = {
      id: admin.id,
      displayName,
      role: admin.role || 'user',
      type: 'administrateur',
      raw: admin,
    };
    const cr = createSession(sessionUser);
    if (!cr.success) return { success: false, error: cr.error || 'Session impossible' };

    const finalCode = String(admin.societeCouranteCodeInterne || '').trim();
    if (finalCode) setSocieteSession(finalCode);
    else clearSocieteSession();

    return { success: true, societeCode: finalCode || null };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur' };
  }
}
