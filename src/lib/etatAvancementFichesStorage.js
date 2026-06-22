/**
 * État d'avancement — fiches sociale / comptable / fiscale / juridique par entité.
 * Persistance : document JSON (localStorage via STORAGE_KEYS.ETAT_AVANCEMENT_FICHES).
 * Catalogue v2 : src/lib/etatAvancementFichesCatalog.js
 */

import { STORAGE_KEYS } from './storage/storageConstants.js';
import { getStored, setStored } from './storage/storageLayer.js';
import {
  ETAT_AVANCEMENT_CATALOG_VERSION,
  ETAT_AVANCEMENT_SOCIAL_ITEMS,
  ETAT_AVANCEMENT_COMPTABLE_ITEMS,
  ETAT_AVANCEMENT_FISCAL_ITEMS,
  ETAT_AVANCEMENT_JURIDIQUE_ITEMS,
  ETAT_AVANCEMENT_SECTION_KEYS,
} from './etatAvancementFichesCatalog.js';
import { migrateEtatAvancementDoc } from './migrateEtatAvancementDoc.js';

export {
  ETAT_AVANCEMENT_CATALOG_VERSION,
  ETAT_AVANCEMENT_SOCIAL_ITEMS,
  ETAT_AVANCEMENT_COMPTABLE_ITEMS,
  ETAT_AVANCEMENT_FISCAL_ITEMS,
  ETAT_AVANCEMENT_JURIDIQUE_ITEMS,
  ETAT_AVANCEMENT_SECTION_KEYS,
};

/** @param {{ userId: string, societeCode: string, exerciceId: string, entityKey: string }} p */
export function buildEtatAvancementScopeKey({ userId, societeCode, exerciceId, entityKey }) {
  return `${String(userId || '').trim()}|${String(societeCode || '').trim()}|${String(exerciceId || '').trim()}|${String(entityKey || '').trim()}`;
}

function emptyDoc() {
  return { version: ETAT_AVANCEMENT_CATALOG_VERSION, scopes: {} };
}

function emptyCustomLines() {
  return { social: [], comptable: [], fiscal: [], juridique: [] };
}

function sanitizeCustomLines(raw) {
  const base = emptyCustomLines();
  if (!raw || typeof raw !== 'object') return base;
  for (const k of ETAT_AVANCEMENT_SECTION_KEYS) {
    const arr = Array.isArray(raw[k]) ? raw[k] : [];
    base[k] = arr
      .filter((x) => x && typeof x === 'object' && x.id && String(x.label || '').trim())
      .map((x) => ({ id: String(x.id), label: String(x.label).trim() }));
  }
  return base;
}

function emptyScopeRow() {
  return {
    social: {},
    comptable: {},
    fiscal: {},
    juridique: {},
    customLines: emptyCustomLines(),
  };
}

let migrationPersisted = false;

function ensureDocMigrated(doc) {
  const migrated = migrateEtatAvancementDoc(doc);
  if (migrated.migrated && !migrationPersisted) {
    migrationPersisted = true;
    const { migrated: _m, migratedAt: _a, ...toStore } = migrated;
    setStored(STORAGE_KEYS.ETAT_AVANCEMENT_FICHES, toStore);
  }
  const { migrated: _m, migratedAt: _a, ...clean } = migrated;
  return clean;
}

export function loadEtatAvancementDoc() {
  try {
    const raw = getStored(STORAGE_KEYS.ETAT_AVANCEMENT_FICHES);
    if (!raw || typeof raw !== 'object') return emptyDoc();
    if (!raw.scopes || typeof raw.scopes !== 'object') return ensureDocMigrated({ version: raw.version || 1, scopes: {} });
    return ensureDocMigrated({ version: raw.version || 1, scopes: { ...raw.scopes } });
  } catch {
    return emptyDoc();
  }
}

/** @param {string} scopeKey */
export function readEtatAvancementScope(scopeKey) {
  const doc = loadEtatAvancementDoc();
  const row = doc.scopes[scopeKey];
  if (!row || typeof row !== 'object') {
    return emptyScopeRow();
  }
  return {
    social: row.social && typeof row.social === 'object' ? { ...row.social } : {},
    comptable: row.comptable && typeof row.comptable === 'object' ? { ...row.comptable } : {},
    fiscal: row.fiscal && typeof row.fiscal === 'object' ? { ...row.fiscal } : {},
    juridique: row.juridique && typeof row.juridique === 'object' ? { ...row.juridique } : {},
    customLines: sanitizeCustomLines(row.customLines),
  };
}

/**
 * @param {string} scopeKey
 * @param {{
 *   social: Record<string, boolean>,
 *   comptable: Record<string, boolean>,
 *   fiscal: Record<string, boolean>,
 *   juridique: Record<string, boolean>,
 *   customLines?: Record<string, Array<{ id: string, label: string }>>,
 * }} data
 */
export function persistEtatAvancementScope(scopeKey, data) {
  const doc = loadEtatAvancementDoc();
  const customLines = sanitizeCustomLines(data.customLines);
  doc.scopes[String(scopeKey)] = {
    social: { ...data.social },
    comptable: { ...data.comptable },
    fiscal: { ...(data.fiscal || {}) },
    juridique: { ...data.juridique },
    customLines,
    updatedAt: new Date().toISOString(),
  };
  doc.version = ETAT_AVANCEMENT_CATALOG_VERSION;
  setStored(STORAGE_KEYS.ETAT_AVANCEMENT_FICHES, doc);
}
