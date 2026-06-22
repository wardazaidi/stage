/**
 * Abonnements window (`finaxis:*`, `storage`) pour la session Auth — hors du fichier contexte pour lisibilité.
 */
import { useEffect } from 'react';
import { getSession } from '../lib/storageKeys';
import { findSocieteFromSession } from '../lib/hubManager';
import { FINAXIS_EVENT } from '../lib/finaxisEvents';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';

function readSocieteCode(s) {
  return String(
    s?.codeInterne
      ?? s?.code_interne
      ?? s?.societeCodeInterne
      ?? s?.societe_code_interne
      ?? ''
  ).trim();
}

export function useAuthFinaxisBridge({ setUser, setCurrentSociete }) {
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onApiReady = () => {
      const session = getSession();
      if (session) setUser(session);
    };
    window.addEventListener(FINAXIS_EVENT.API_CACHE_READY, onApiReady);
    return () => window.removeEventListener(FINAXIS_EVENT.API_CACHE_READY, onApiReady);
  }, [setUser]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncSocieteFromStorage = () => {
      const session = getSession();
      if (!session?.id || !session.societeCode) return;
      const fresh = findSocieteFromSession(session.id, session.societeCode);
      if (!fresh) return;
      setCurrentSociete((prev) => {
        if (!prev) return prev;
        if (readSocieteCode(prev) !== readSocieteCode(fresh)) return prev;
        return {
          ...prev,
          ...fresh,
          codeInterne: readSocieteCode(fresh),
          raisonSociale: formatDenominationSociale(
            fresh.raisonSociale ?? fresh.raison_sociale ?? prev.raisonSociale ?? ''
          ),
          formeJuridique: fresh.formeJuridique ?? fresh.forme_juridique ?? prev.formeJuridique,
          secteurActivite: fresh.secteurActivite ?? fresh.secteur_activite ?? prev.secteurActivite,
        };
      });
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, syncSocieteFromStorage);
    window.addEventListener('storage', syncSocieteFromStorage);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, syncSocieteFromStorage);
      window.removeEventListener('storage', syncSocieteFromStorage);
    };
  }, [setCurrentSociete]);
}
