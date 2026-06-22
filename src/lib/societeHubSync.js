/**
 * Effets de bord après écriture des comptes / sociétés (legacy dataManager + React).
 * Utilisé par la création de société et le raccordement HUB.
 */

import { dispatchFinaxisDataSavedEvent } from './finaxisEvents.js';
import { formatDenominationSociale } from './formatDenominationSociale.js';

/**
 * Objet société stable pour le contexte React, le header et hubManager.
 */
export function normalizeSocieteRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const codeInterne = String(
    raw.codeInterne
      ?? raw.code_interne
      ?? raw.societeCodeInterne
      ?? raw.societe_code_interne
      ?? ''
  ).trim();
  if (!codeInterne) return null;
  return {
    ...raw,
    codeInterne,
    raisonSociale: formatDenominationSociale(raw.raisonSociale ?? raw.raison_sociale ?? ''),
    formeJuridique: String(raw.formeJuridique ?? raw.forme_juridique ?? '').trim(),
    secteurActivite: String(raw.secteurActivite ?? raw.secteur_activite ?? '').trim(),
  };
}

export function dispatchFinaxisDataSaved() {
  dispatchFinaxisDataSavedEvent();
}

/** Recharge l’admin courant côté legacy (iframe / scripts dashboard.js). */
export function refreshLegacyAdministratorSnapshot() {
  if (typeof window === 'undefined') return;
  try {
    if (window.dataManager && typeof window.dataManager.loadFromLocalStorage === 'function') {
      window.dataManager.loadFromLocalStorage();
    }
    if (window.dataManager && typeof window.dataManager.getCurrentAdministrateur === 'function') {
      const adm = window.dataManager.getCurrentAdministrateur();
      if (adm) window.currentAdmin = adm;
    }
  } catch (_) {}
}

/**
 * Après création / fusion JSON adminAccounts : aligner la mémoire legacy et notifier React + autres écoutes.
 */
export function afterAdminAccountsPersisted() {
  refreshLegacyAdministratorSnapshot();
  dispatchFinaxisDataSaved();
}
