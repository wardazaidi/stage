import { APP_DELAIS_STORAGE_KEY, DELAIS_DEFAULTS } from './delaisParametresDefaults';

export function loadAppDelaisMerged() {
  try {
    const raw = localStorage.getItem(APP_DELAIS_STORAGE_KEY);
    if (!raw) return { ...DELAIS_DEFAULTS };
    const parsed = JSON.parse(raw);
    return { ...DELAIS_DEFAULTS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DELAIS_DEFAULTS };
  }
}

export function saveAppDelais(partial) {
  const merged = { ...DELAIS_DEFAULTS, ...loadAppDelaisMerged(), ...(partial || {}) };
  localStorage.setItem(APP_DELAIS_STORAGE_KEY, JSON.stringify(merged));
  if (typeof window !== 'undefined') {
    try {
      if (typeof window.onDelaisParametresChanged === 'function') {
        window.onDelaisParametresChanged(merged);
      }
    } catch (_) {}
    try {
      window.dispatchEvent(new CustomEvent('finaxis:delaisChanged', { detail: merged }));
    } catch (_) {}
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
  }
  return merged;
}

export function resetAppDelais() {
  try {
    localStorage.removeItem(APP_DELAIS_STORAGE_KEY);
  } catch (_) {}
  const defs = { ...DELAIS_DEFAULTS };
  if (typeof window !== 'undefined') {
    try {
      if (typeof window.onDelaisParametresChanged === 'function') {
        window.onDelaisParametresChanged(defs);
      }
    } catch (_) {}
    try {
      dispatchFinaxisDataSavedEvent();
    } catch (_) {}
  }
  return defs;
}

/** Regroupe les clés pour l’UI (ordre d’affichage). */
export function sectionForDelaisKey(key) {
  if (key.startsWith('notification')) return 'Notifications';
  if (key.startsWith('toast')) return 'Toasts';
  if (key.startsWith('autoSave')) return 'Sauvegarde automatique';
  if (key.startsWith('data') || key.startsWith('loading') || key.startsWith('redirectAfter')) return 'Chargement / données';
  if (key.startsWith('init') || key.startsWith('collab') || key.startsWith('removeEntity')) return 'Init / démarrage';
  if (key.startsWith('donneesIncompletes')) return 'Données incomplètes';
  if (key.startsWith('login') || key.startsWith('autoLogout') || key.startsWith('login')) return 'Connexion / sécurité';
  if (key.startsWith('jours') || key.includes('Jours') || key.includes('rappel') || key.includes('notificationMois') || key.includes('notificationMax')) return 'Jours & quotas';
  if (key.startsWith('alerte')) return 'Alertes';
  if (key.startsWith('validation') || key.startsWith('visualValidation')) return 'Validation';
  if (key.startsWith('pageStability')) return 'Stabilité / navigation';
  if (key.startsWith('highlight') || key.startsWith('navSalaries') || key.startsWith('tryHighlight')) return 'Mise en évidence champs';
  if (
    key.includes('Debounce')
    || key.includes('Delay')
    || key.includes('Ms')
    || key.includes('Lock')
    || key.includes('sidebar')
    || key.includes('header')
    || key.includes('message')
    || key.includes('verrou')
    || key.includes('scroll')
    || key.includes('Refresh')
    || key.includes('switch')
    || key.includes('ums')
    || key.includes('search')
    || key.includes('maSociete')
  ) {
    return 'Interface / UX';
  }
  return 'Autres';
}
