/**
 * ═══════════════════════════════════════════════════════════════════════
 * HubManager — Point d'entrée UNIQUE pour toutes les opérations HUB.
 * ═══════════════════════════════════════════════════════════════════════
 *
 * Centralise :
 *   • Connexion / déconnexion au HUB d'une société
 *   • Switch entre sociétés (déconnexion propre + reconnexion)
 *   • Mise à jour de l'enregistrement admin (societeCouranteCodeInterne)
 *   • Session localStorage : currentSocieteCode + currentSocieteSessionCode
 *     + horodatage headerSessionStartByBucket (timer React + legacy)
 *   • Événements EspaceSessionBus : connexion, deconnexion,
 *     sessionStart, accumulateCumul, flush
 *   • Recherche de société depuis une session persistée
 *
 * Règle : tout code qui touche au HUB passe exclusivement par ce module.
 * AuthContext.jsx, SelectCompany.jsx, DashboardLayout.jsx n'ont plus
 * besoin de connaître ESB ni les clés localStorage société.
 */
import {
  setSocieteSession,
  clearSocieteSession,
  updateAdminSocieteCourante,
  getAdminAccounts,
} from './storageKeys';
import { appendHistoriqueConnexionActeur } from './storage/storageHubAdminAccounts.js';
import { getSession } from './storage/storageSession.js';

/* ═══════════════════════════════════════════════════════════════════════
   ESB — EspaceSessionBus (accès sécurisé, ne lève jamais d'exception)
═══════════════════════════════════════════════════════════════════════ */

function esb(method, code, meta) {
  try {
    if (window?.EspaceSessionBus?.[method]) {
      window.EspaceSessionBus[method](code, meta ?? {});
    }
  } catch (_) {}
}

/** Compat import: accepte codeInterne legacy et variantes importées. */
function getSocieteCode(societe) {
  if (!societe || typeof societe !== 'object') return '';
  const raw = societe.codeInterne
    ?? societe.code_interne
    ?? societe.societeCodeInterne
    ?? societe.societe_code_interne
    ?? '';
  return String(raw).trim();
}

function appendHistoriqueConnexionHubSilencieux(type, societe) {
  const session = getSession();
  if (!session?.id) return;
  const actorType = session.type === 'compteEtablissement' ? 'compteEtablissement' : 'administrateur';
  const societeCode = societe ? getSocieteCode(societe) : '';
  const rs = societe ? String(societe.raisonSociale ?? societe.raison_sociale ?? '').trim() : '';
  const nom =
    [session.prenom, session.nom].filter(Boolean).join(' ').trim() ||
    (session.displayName ? String(session.displayName).trim() : '');
  const username = String(session.username || session.identifiant || session.email || '').trim();
  appendHistoriqueConnexionActeur({
    actorId: session.id,
    actorType,
    type,
    societeCode,
    raisonSociale: rs,
    nom,
    username,
  });
}

/**
 * Persiste immédiatement l'état ESB dans localStorage.
 * À appeler avant toute navigation (80 ms debounce ESB natif court-circuité).
 */
export function flushESB() {
  try {
    if (window?.EspaceSessionBus?.flush) window.EspaceSessionBus.flush();
  } catch (_) {}
}

/* ═══════════════════════════════════════════════════════════════════════
   UTILITAIRES
═══════════════════════════════════════════════════════════════════════ */

/**
 * Retrouve l'objet société depuis les données admin persistées.
 * Utilisé par AuthProvider pour restaurer currentSociete au rechargement.
 */
export function findSocieteFromSession(actorId, societeCode) {
  if (!actorId || !societeCode) return null;
  try {
    const { administrateurs, comptesEtablissement } = getAdminAccounts();
    const want = String(societeCode || '').trim();
    const admin = administrateurs.find((a) => a && a.id === actorId);
    if (admin) {
      return (admin.societes || []).find((s) => getSocieteCode(s) === want) ?? null;
    }
    const compte = (comptesEtablissement || []).find((c) => c && c.id === actorId);
    if (compte) {
      return (compte.societes || []).find((s) => getSocieteCode(s) === want) ?? null;
    }
    return null;
  } catch (_) {
    return null;
  }
}

/* ═══════════════════════════════════════════════════════════════════════
   OPÉRATIONS HUB
═══════════════════════════════════════════════════════════════════════ */

/**
 * Connexion complète au HUB d'une société.
 *
 * Séquence :
 *   1. setSocieteSession(code)         — session localStorage + timer HUB
 *   2. updateAdminSocieteCourante()    — enregistrement admin (lecture iframe)
 *   3. ESB.connexion(code)             — événement bus de session
 *   4. flushESB()                      — persist immédiat
 */
export function hubConnexion(adminId, societe) {
  const code = getSocieteCode(societe);
  if (!code) return;
  setSocieteSession(code);
  if (adminId) updateAdminSocieteCourante(adminId, code);
  esb('connexion', code, { raisonSociale: societe.raisonSociale ?? '' });
  flushESB();
  appendHistoriqueConnexionHubSilencieux('connexion', societe);
}

/**
 * Déconnexion complète du HUB d'une société.
 *
 * Séquence :
 *   1. ESB.deconnexion(code)           — événement bus de session
 *   2. flushESB()                      — persist immédiat
 *   3. clearSocieteSession()           — vide session + supprime timer
 *   4. updateAdminSocieteCourante(null)— efface l'enregistrement admin (sauf si skipAdminUpdate)
 *
 * @param {boolean} [skipAdminUpdate=false] — passer true lors d'un logout complet
 *   (authLogout nettoie la session ; inutile d'écrire null dans adminAccounts)
 */
export function hubDeconnexion(adminId, societe, skipAdminUpdate = false) {
  const code = getSocieteCode(societe);
  if (code) {
    esb('deconnexion', code, { raisonSociale: societe?.raisonSociale ?? societe?.raison_sociale ?? '' });
    flushESB();
    appendHistoriqueConnexionHubSilencieux('déconnexion', societe);
  }
  clearSocieteSession();
  if (!skipAdminUpdate && adminId) updateAdminSocieteCourante(adminId, null);
}

/**
 * Passage d'une société à une autre (switch HUB).
 *
 * Si les deux codes sont différents :
 *   → ESB.deconnexion(ancienne)  (pas de clearSocieteSession : écrasé dans hubConnexion)
 * Puis connexion complète à la nouvelle (hubConnexion).
 */
export function hubSwitch(adminId, societePrecedente, societeSuivante) {
  const codePrec = getSocieteCode(societePrecedente);
  const codeSuiv = getSocieteCode(societeSuivante);
  if (!codeSuiv) return;
  if (codePrec && codePrec !== codeSuiv) {
    esb('deconnexion', codePrec, { raisonSociale: societePrecedente.raisonSociale ?? '' });
    flushESB();
    appendHistoriqueConnexionHubSilencieux('déconnexion', societePrecedente);
  }
  hubConnexion(adminId, societeSuivante);
}

/**
 * Accumule le cumul de connexion HUB global et flush.
 * À appeler juste avant un logout total (avant authLogout).
 */
export function hubAccumulerEtFlush() {
  esb('accumulateCumul', '__HUB__');
  flushESB();
}

/**
 * Démarre la session HUB globale (__HUB__).
 * À appeler après login ou après un logout→bootstrap.
 */
export function hubSessionStart() {
  esb('sessionStart', '__HUB__');
}
