import { useCallback, useEffect, useState } from 'react';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import {
  computeHubViewContentCounts,
  enrichHubViewContentCountsAsync,
} from '../lib/hubViewContentCounts.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

/**
 * Comptages par vue pour la barre de navigation (rafraîchis à chaque sauvegarde hub).
 */
export function useHubViewContentCounts(user, currentSociete) {
  const [counts, setCounts] = useState({});

  const refresh = useCallback(() => {
    const societeCode = readSocCode(currentSociete);
    const sync = computeHubViewContentCounts({ user, societeCode, currentSociete });
    setCounts(sync);
    let cancelled = false;
    enrichHubViewContentCountsAsync(sync, { user, societeCode, currentSociete }).then((merged) => {
      if (!cancelled) setCounts(merged);
    });
    return () => {
      cancelled = true;
    };
  }, [user, currentSociete]);

  useEffect(() => {
    const cancel = refresh();
    const onSaved = () => refresh();
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
    window.addEventListener('storage', onSaved);
    window.addEventListener('finaxis:pendingLienSiretChanged', onSaved);
    return () => {
      if (typeof cancel === 'function') cancel();
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
      window.removeEventListener('storage', onSaved);
      window.removeEventListener('finaxis:pendingLienSiretChanged', onSaved);
    };
  }, [refresh]);

  return counts;
}
