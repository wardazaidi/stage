/**
 * Paramètres commerciaux par exercice (localStorage).
 */
import { dispatchFinaxisDataSaved } from '../societeHubSync.js';

export const GC_STORAGE_KEY = 'gestionCommerciale';
export const GC_STORAGE_NUMEROS_KEY = 'gestionCommerciale_numeros';
export const GC_STORAGE_PARAMETRES_KEY = 'gestionCommerciale_parametres';

export function defaultGcParametres() {
  return {
    modeReglement: 'virement',
    iban: '',
    bic: '',
    bonCommandeObligatoire: false,
  };
}

export function loadGcParametres(codeExo) {
  try {
    const raw = localStorage.getItem(GC_STORAGE_PARAMETRES_KEY);
    const all = raw ? JSON.parse(raw) : {};
    const block = all[codeExo] || {};
    const d = defaultGcParametres();
    return {
      modeReglement: String(block.modeReglement || d.modeReglement).trim() || d.modeReglement,
      iban: String(block.iban || '').trim(),
      bic: String(block.bic || '').trim(),
      bonCommandeObligatoire: Boolean(block.bonCommandeObligatoire),
    };
  } catch {
    return defaultGcParametres();
  }
}

export function saveGcParametres(codeExo, parametres) {
  const raw = localStorage.getItem(GC_STORAGE_PARAMETRES_KEY);
  const all = raw ? JSON.parse(raw) : {};
  all[codeExo] = { ...defaultGcParametres(), ...parametres };
  localStorage.setItem(GC_STORAGE_PARAMETRES_KEY, JSON.stringify(all));
  dispatchFinaxisDataSaved();
}
