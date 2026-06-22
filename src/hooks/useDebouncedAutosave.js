import { useEffect, useRef, useState } from 'react';
import { loadAppDelaisMerged } from '../lib/appDelaisStorage';

export function getAutosaveDelayMs(customDelay) {
  if (customDelay != null) return Math.max(400, Number(customDelay) || 1500);
  return Math.max(400, Number(loadAppDelaisMerged().autoSaveDelayMs) || 1500);
}

/** @param {'idle'|'saving'|'saved'|'error'} saveStatus */
export function autosaveStatusPresentation(saveStatus) {
  if (saveStatus === 'saving') {
    return { label: 'Enregistrement…', color: '#d97706' };
  }
  if (saveStatus === 'saved') {
    return { label: 'Enregistré', color: '#0d9488' };
  }
  if (saveStatus === 'error') {
    return { label: 'Erreur de sauvegarde', color: '#dc2626' };
  }
  return { label: 'Sauvegarde automatique', color: '#64748b' };
}

/**
 * Sauvegarde différée (debounce) — alignée sur Participations / État d'avancement.
 *
 * @param {{
 *   enabled?: boolean,
 *   resetKey?: string | number | null,
 *   deps: unknown[],
 *   onPersist: () => void | boolean | Promise<void | boolean | { success?: boolean }>,
 *   delayMs?: number,
 *   suppressReloadRef?: import('react').MutableRefObject<boolean>,
 * }} options
 */
export function useDebouncedAutosave({ enabled = true, resetKey, deps, onPersist, delayMs, suppressReloadRef: externalSuppressRef }) {
  const skipRef = useRef(true);
  const hideTimerRef = useRef(null);
  const internalSuppressRef = useRef(false);
  const suppressReloadRef = externalSuppressRef || internalSuppressRef;
  const [saveStatus, setSaveStatus] = useState('idle');

  useEffect(() => {
    skipRef.current = true;
    setSaveStatus('idle');
  }, [resetKey]);

  useEffect(() => {
    if (!enabled) return undefined;
    if (skipRef.current) {
      skipRef.current = false;
      return undefined;
    }

    const timer = setTimeout(() => {
      void (async () => {
        setSaveStatus('saving');
        suppressReloadRef.current = true;
        try {
          const result = await onPersist();
          const failed =
            result === false ||
            (result && typeof result === 'object' && result.success === false);
          if (failed) {
            setSaveStatus('error');
            return;
          }
          setSaveStatus('saved');
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          hideTimerRef.current = setTimeout(() => setSaveStatus('idle'), 2500);
        } catch {
          setSaveStatus('error');
        } finally {
          suppressReloadRef.current = false;
        }
      })();
    }, getAutosaveDelayMs(delayMs));

    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- deps fourni par l'appelant
  }, [enabled, delayMs, onPersist, ...deps]);

  const skipNextAutosave = () => {
    skipRef.current = true;
  };

  return {
    saveStatus,
    setSaveStatus,
    suppressReloadRef,
    skipNextAutosave,
    presentation: autosaveStatusPresentation(saveStatus),
  };
}
