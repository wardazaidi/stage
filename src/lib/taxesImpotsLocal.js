/**
 * Taxes & impôts — même schéma localStorage que js/fiscal/taxes-impots-manager.js
 */
const STORAGE_KEY = 'taxesImpotsEcheances';

export const TAXES_IMPOTS_DEFAULTS = [
  { id: 'is', label: 'Impôt sur les sociétés (IS)', category: 'fiscal', day: 15, month: 4, periodicite: 'annuel' },
  { id: 'tva', label: 'Déclaration TVA', category: 'fiscal', day: 24, month: 4, periodicite: 'annuel' },
  { id: 'cfe', label: 'Cotisation foncière des entreprises (CFE)', category: 'fiscal', day: 15, month: 12, periodicite: 'annuel' },
  { id: 'cvae', label: 'CVAE - Déclaration annuelle', category: 'fiscal', day: 30, month: 4, periodicite: 'annuel' },
  { id: 'taxe-salarial', label: 'Taxe sur les salaires', category: 'fiscal', day: 15, month: 2, periodicite: 'annuel' },
  { id: 'if', label: 'Imposition forfaitaire annuelle', category: 'fiscal', day: 15, month: 12, periodicite: 'annuel' },
  { id: 'urssaf-mensuel', label: 'URSSAF - Échéance mensuelle', category: 'social', day: 15, month: 1, periodicite: 'mensuel' },
  { id: 'dsn', label: 'Déclaration sociale nominative (DSN)', category: 'social', day: 5, month: 1, periodicite: 'mensuel' },
  { id: 'cotisation-retraite', label: 'Cotisations retraite complémentaire', category: 'social', day: 15, month: 1, periodicite: 'mensuel' },
  { id: 'taxe-apprentissage', label: 'Taxe apprentissage / Formation pro', category: 'social', day: 28, month: 2, periodicite: 'annuel' },
  { id: 'participation-formation', label: 'Participation formation continue', category: 'social', day: 1, month: 3, periodicite: 'annuel' },
  { id: 'ago', label: 'Assemblée générale ordinaire (AGO)', category: 'juridique', day: 30, month: 6, periodicite: 'annuel' },
  { id: 'depot-comptes', label: 'Dépôt des comptes au greffe', category: 'juridique', day: 30, month: 6, periodicite: 'annuel' },
  { id: 'bilan-societe', label: 'Bilan société - Dépôt RCS', category: 'juridique', day: 31, month: 12, periodicite: 'annuel' },
  { id: 'renouvellement-mandat', label: 'Renouvellement mandats (gérance, etc.)', category: 'juridique', day: 31, month: 12, periodicite: 'annuel' },
];

function loadAllRaw() {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return { default: parsed };
    }
    if (parsed && typeof parsed === 'object' && parsed.bySiret) {
      return parsed.bySiret;
    }
  } catch (_) {}
  return {};
}

function saveAll(bySiret) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ bySiret }));
    }
    if (typeof window !== 'undefined' && typeof window.onTaxesImpotsChanged === 'function') {
      window.onTaxesImpotsChanged(bySiret);
    }
  } catch (_) {}
}

export function normSiretTaxesImpots(siret) {
  const n = String(siret || '').replace(/\D/g, '');
  return n && n.length === 14 ? n : (siret || 'default');
}

export function taxesImpotsLoadItems(siret) {
  const key = normSiretTaxesImpots(siret);
  const all = loadAllRaw();
  const items = all[key];
  return Array.isArray(items) && items.length > 0 ? [...items] : [...TAXES_IMPOTS_DEFAULTS];
}

export function taxesImpotsSaveItems(siret, items) {
  const key = normSiretTaxesImpots(siret);
  const all = loadAllRaw();
  all[key] = items;
  saveAll(all);
  return items;
}

export function taxesImpotsAddItem(opts) {
  const siret = normSiretTaxesImpots(opts?.siret);
  const items = taxesImpotsLoadItems(siret);
  const id = `custom-${Date.now()}`;
  const newItem = {
    id,
    label: opts?.label || 'Nouvelle échéance',
    category: opts?.category || 'fiscal',
    day: Math.min(31, Math.max(1, parseInt(opts?.day, 10) || 15)),
    month: Math.min(12, Math.max(1, parseInt(opts?.month, 10) || 1)),
    periodicite: ['mensuel', 'trimestriel', 'semestriel', 'annuel'].includes(opts?.periodicite)
      ? opts.periodicite
      : 'annuel',
  };
  items.push(newItem);
  taxesImpotsSaveItems(siret, items);
  return newItem;
}

export function taxesImpotsRemoveItem(itemId, siret) {
  if (!itemId || !String(itemId).startsWith('custom-')) return false;
  const key = normSiretTaxesImpots(siret);
  const items = taxesImpotsLoadItems(siret).filter((i) => i.id !== itemId);
  const all = loadAllRaw();
  all[key] = items;
  saveAll(all);
  return true;
}

export function taxesImpotsResetToDefaults(siret) {
  const key = normSiretTaxesImpots(siret);
  const all = loadAllRaw();
  delete all[key];
  saveAll(all);
}

/** Clés SIRET présentes dans le stockage (pour calendrier / agrégation multi-barèmes). */
export function taxesImpotsListBucketKeys() {
  return Object.keys(loadAllRaw());
}
