/**
 * AuthContext — État React de la session utilisateur + société courante.
 *
 * Toute la logique HUB (ESB, localStorage société, enregistrement admin)
 * est déléguée à hubManager.js — ce fichier ne connaît pas ESB.
 * Les écouteurs `finaxis:*` et `storage` sont centralisés dans useAuthFinaxisBridge.js.
 */
import React, { createContext, useState, useEffect, useCallback } from 'react';
import {
  getSession,
  authenticate as authLogin,
  authenticateByEmailOnly,
  createSession,
  logout as authLogout,
  ensureSuperAdmin,
  migrateSocietesCodesInternes,
  createSocieteForAdmin,
  appendHistoriqueConnexionActeur,
} from '../lib/storageKeys';
import {
  hubConnexion,
  hubDeconnexion,
  hubSwitch,
  hubAccumulerEtFlush,
  hubSessionStart,
  findSocieteFromSession,
} from '../lib/hubManager';
import { clearFinaxisApiSnapshot } from '../lib/apiDataLoader';
import { applyAndBroadcastHubHeader } from '../lib/finaxisHubHeader';
import {
  afterAdminAccountsPersisted,
  normalizeSocieteRecord,
  dispatchFinaxisDataSaved,
} from '../lib/societeHubSync';
import { useAuthFinaxisBridge } from './useAuthFinaxisBridge';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user,             setUser]            = useState(null);
  const [currentSociete,   setCurrentSociete]  = useState(null);
  const [connectionToken,  setConnectionToken] = useState(null);
  const [loading,          setLoading]         = useState(true);

  useAuthFinaxisBridge({ setUser, setCurrentSociete });

  /* ── Initialisation : données par défaut + session persistée uniquement (pas d’auto-login) ── */
  useEffect(() => {
    ensureSuperAdmin();
    migrateSocietesCodesInternes();
    const session = getSession();
    if (session) {
      setUser(session);
      if (session.societeCode) {
        const soc = findSocieteFromSession(session.id, session.societeCode);
        if (soc) setCurrentSociete(normalizeSocieteRecord(soc) || soc);
      }
    }
    setLoading(false);
  }, []);

  /**
   * Header React (`window` + data-*) + iframe legacy : suit currentSociete et les remontages d’iframe (token).
   * Délais 0 / 350 ms : l’iframe peut ne pas exister au premier rendu.
   */
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    applyAndBroadcastHubHeader(currentSociete);
    const t0 = window.setTimeout(() => applyAndBroadcastHubHeader(currentSociete), 0);
    const t1 = window.setTimeout(() => applyAndBroadcastHubHeader(currentSociete), 350);
    return () => {
      window.clearTimeout(t0);
      window.clearTimeout(t1);
    };
  }, [currentSociete, connectionToken]);

  /* ── login : authentification + démarrage session HUB global ── */
  const login = useCallback(async (email, password) => {
    migrateSocietesCodesInternes();
    const pwd = password == null ? '' : String(password);
    const result =
      pwd.trim() === '' ? authenticateByEmailOnly(email) : authLogin(email, password);
    if (!result.success) return { success: false, error: result.error };
    const cr = createSession(result.user);
    if (!cr.success) return { success: false, error: cr.error };
    hubSessionStart();                    // ESB.sessionStart('__HUB__')
    setUser(getSession());
    setCurrentSociete(null);

    return { success: true };
  }, []);

  /* ── connectSociete : connexion (ou switch) vers un HUB société ── */
  const connectSociete = useCallback((societe) => {
    const readCode = (s) => String(
      s?.codeInterne
      ?? s?.code_interne
      ?? s?.societeCodeInterne
      ?? s?.societe_code_interne
      ?? ''
    ).trim();
    const codeSuivant = readCode(societe);
    if (!codeSuivant) return;
    const codeCourant = readCode(currentSociete);
    const merged = {
      ...societe,
      codeInterne: codeSuivant,
      raisonSociale: societe?.raisonSociale ?? societe?.raison_sociale ?? '',
      formeJuridique: societe?.formeJuridique ?? societe?.forme_juridique ?? '',
      secteurActivite: societe?.secteurActivite ?? societe?.secteur_activite ?? '',
    };
    const societeNormalisee = normalizeSocieteRecord(merged) || merged;

    if (codeCourant && codeCourant !== codeSuivant) {
      // Changement de société → switch (déco ESB ancienne + co HUB nouvelle)
      hubSwitch(user?.id, currentSociete, societeNormalisee);
    } else {
      // Première connexion ou même code
      hubConnexion(user?.id, societeNormalisee);
    }
    setCurrentSociete(societeNormalisee);
    setConnectionToken(Date.now().toString(36));
    dispatchFinaxisDataSaved();
  }, [currentSociete, user]);

  /**
   * Crée une société (compte propriétaire), recharge le legacy, session HUB + état React.
   */
  const createSocieteAndEnterHub = useCallback((fields) => {
    const uid = user?.id;
    if (!uid) return { success: false, error: 'Session invalide' };
    const created = createSocieteForAdmin(uid, fields);
    if (!created.success) return created;
    afterAdminAccountsPersisted();
    const code = String(
      created.societe?.codeInterne
      ?? created.societe?.code_interne
      ?? ''
    ).trim();
    const fresh = code ? findSocieteFromSession(uid, code) : null;
    const normalized = normalizeSocieteRecord(fresh || created.societe);
    if (!normalized) return { success: false, error: 'Société créée mais synchronisation impossible' };

    const codeCourant = String(
      currentSociete?.codeInterne
      ?? currentSociete?.code_interne
      ?? ''
    ).trim();
    if (codeCourant && codeCourant !== normalized.codeInterne) {
      hubSwitch(uid, currentSociete, normalized);
    } else {
      hubConnexion(uid, normalized);
    }
    setCurrentSociete(normalized);
    setConnectionToken(Date.now().toString(36));
    dispatchFinaxisDataSaved();
    return { success: true, societe: normalized };
  }, [user?.id, currentSociete]);

  /* ── disconnectSociete : déconnexion du HUB sans logout global ── */
  const disconnectSociete = useCallback(() => {
    hubDeconnexion(user?.id, currentSociete);  // ESB + clearSession + updateAdmin
    setCurrentSociete(null);
    setConnectionToken(Date.now().toString(36));
    dispatchFinaxisDataSaved();
  }, [currentSociete, user]);

  /**
   * Alignement React quand la société courante change depuis l'iframe legacy
   * (switchSocieteCourante) — sans refaire tout le flux hub (déjà fait dans le legacy).
   */
  const syncSocieteFromLegacy = useCallback((societe) => {
    if (!societe || typeof societe !== 'object') return;
    const readCode = (s) => String(
      s?.codeInterne
      ?? s?.code_interne
      ?? s?.societeCodeInterne
      ?? s?.societe_code_interne
      ?? ''
    ).trim();
    const code = readCode(societe);
    if (!code) return;
    const merged = {
      ...societe,
      codeInterne: code,
      raisonSociale: societe?.raisonSociale ?? societe?.raison_sociale ?? '',
      formeJuridique: societe?.formeJuridique ?? societe?.forme_juridique ?? '',
      secteurActivite: societe?.secteurActivite ?? societe?.secteur_activite ?? '',
    };
    setCurrentSociete(normalizeSocieteRecord(merged) || merged);
    setConnectionToken(Date.now().toString(36));
    dispatchFinaxisDataSaved();
  }, []);

  /* ── logout : fermeture totale (retour à l’écran de connexion sur /login) ── */
  const logout = useCallback(() => {
    clearFinaxisApiSnapshot();
    hubDeconnexion(user?.id, currentSociete, true);
    try {
      const s = getSession();
      if (s?.id && !currentSociete) {
        appendHistoriqueConnexionActeur({
          actorId: s.id,
          actorType: s.type === 'compteEtablissement' ? 'compteEtablissement' : 'administrateur',
          type: 'déconnexion',
          societeCode: '',
          raisonSociale: 'Fin de session',
          nom:
            [s.prenom, s.nom].filter(Boolean).join(' ').trim()
            || (s.displayName ? String(s.displayName).trim() : ''),
          username: String(s.username || s.identifiant || s.email || '').trim(),
        });
        dispatchFinaxisDataSaved();
      }
    } catch (_) {}
    hubAccumulerEtFlush();
    authLogout();
    setUser(null);
    setCurrentSociete(null);
    hubSessionStart();
  }, [currentSociete, user]);

  const value = {
    user,
    currentSociete,
    connectionToken,
    isAuthenticated: !!user,
    hasSociete:      !!currentSociete,
    loading,
    login,
    logout,
    connectSociete,
    createSocieteAndEnterHub,
    disconnectSociete,
    syncSocieteFromLegacy,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export { AuthContext };
