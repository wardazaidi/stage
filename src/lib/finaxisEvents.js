/**
 * Noms et dispatch des événements window partagés entre React, legacy et stockage.
 * Préférer ces helpers aux chaînes en dur pour limiter le couplage implicite.
 */
export const FINAXIS_EVENT = {
  DATA_SAVED: 'finaxis:dataSaved',
  API_CACHE_READY: 'finaxis:apiCacheReady',
  MESSAGERIE_CHANGED: 'finaxis:messagerieChanged',
};

export function dispatchFinaxisDataSavedEvent() {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new Event(FINAXIS_EVENT.DATA_SAVED));
  } catch (_) {}
}

export function dispatchFinaxisApiCacheReady(detail = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.API_CACHE_READY, { detail }));
  } catch (_) {}
}

export function dispatchMessagerieChanged(detail = {}) {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.MESSAGERIE_CHANGED, { detail }));
    window.dispatchEvent(new Event(FINAXIS_EVENT.DATA_SAVED));
  } catch (_) {}
}
