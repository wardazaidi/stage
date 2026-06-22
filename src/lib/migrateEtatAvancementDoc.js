/**
 * Migration localStorage état d'avancement v1 → v2 (IDs stables + fiche fiscal).
 */

import {
  ETAT_AVANCEMENT_CATALOG_VERSION,
  ETAT_AVANCEMENT_COMPTABLE_ITEMS,
  ETAT_AVANCEMENT_JURIDIQUE_ITEMS,
  ETAT_AVANCEMENT_SOCIAL_ITEMS,
  ETAT_AVANCEMENT_SECTION_KEYS,
  labelToStableId,
  LEGACY_V1_COMPTABLE_LABELS,
  LEGACY_V1_JURIDIQUE_LABELS,
  LEGACY_V1_SOCIAL_LABELS,
} from './etatAvancementFichesCatalog.js';
import {
  getIsoWeekKey,
  migrateSectionStateToMonthly,
  migrateSectionStateToWeekly,
} from './etatAvancementEcheances.js';

const SECTION_LEGACY = [
  { key: 'social', legacyLabels: LEGACY_V1_SOCIAL_LABELS, catalog: ETAT_AVANCEMENT_SOCIAL_ITEMS },
  { key: 'comptable', legacyLabels: LEGACY_V1_COMPTABLE_LABELS, catalog: ETAT_AVANCEMENT_COMPTABLE_ITEMS },
  { key: 'juridique', legacyLabels: LEGACY_V1_JURIDIQUE_LABELS, catalog: ETAT_AVANCEMENT_JURIDIQUE_ITEMS },
];

/**
 * @param {Record<string, boolean>} oldState
 * @param {string} prefix
 * @param {readonly string[]} legacyLabels
 * @param {Array<{ id: string, label: string }>} catalogItemsList
 */
export function migrateCheckboxState(oldState, prefix, legacyLabels, catalogItemsList) {
  if (!oldState || typeof oldState !== 'object') return {};
  const labelToId = new Map(catalogItemsList.map((it) => [it.label, it.id]));
  const validIds = new Set(catalogItemsList.map((it) => it.id));
  const next = {};

  for (const [oldId, checked] of Object.entries(oldState)) {
    if (!checked) continue;
    const m = /^(\w+)_(\d{3})$/.exec(oldId);
    if (m && m[1] === prefix) {
      const idx = parseInt(m[2], 10);
      const legacyLabel = legacyLabels[idx];
      if (legacyLabel) {
        const newId = labelToId.get(legacyLabel) || labelToStableId(prefix, legacyLabel);
        next[newId] = true;
      }
      continue;
    }
    if (validIds.has(oldId) || oldId.startsWith(`${prefix}_`)) {
      next[oldId] = true;
    }
  }
  return next;
}

function migrateV1ToV2(doc) {
  const scopes = doc.scopes && typeof doc.scopes === 'object' ? doc.scopes : {};
  const nextScopes = {};

  for (const [scopeKey, row] of Object.entries(scopes)) {
    if (!row || typeof row !== 'object') continue;
    const migrated = {
      social: {},
      comptable: {},
      fiscal: {},
      juridique: {},
      customLines: {
        social: [],
        comptable: [],
        fiscal: [],
        juridique: [],
      },
      updatedAt: row.updatedAt,
    };

    for (const { key, legacyLabels, catalog } of SECTION_LEGACY) {
      migrated[key] = migrateCheckboxState(row[key], key, legacyLabels, catalog);
    }

    const rawCustom = row.customLines;
    if (rawCustom && typeof rawCustom === 'object') {
      for (const k of ETAT_AVANCEMENT_SECTION_KEYS) {
        const arr = Array.isArray(rawCustom[k]) ? rawCustom[k] : [];
        migrated.customLines[k] = arr
          .filter((x) => x && typeof x === 'object' && x.id && String(x.label || '').trim())
          .map((x) => ({ id: String(x.id), label: String(x.label).trim() }));
      }
    }

    if (row.fiscal && typeof row.fiscal === 'object') {
      migrated.fiscal = { ...row.fiscal };
    }

    nextScopes[scopeKey] = migrated;
  }

  return { version: 2, scopes: nextScopes };
}

function migrateV2ToV3(doc) {
  const weekKey = getIsoWeekKey();
  const scopes = doc.scopes && typeof doc.scopes === 'object' ? doc.scopes : {};
  const nextScopes = {};

  for (const [scopeKey, row] of Object.entries(scopes)) {
    if (!row || typeof row !== 'object') continue;
    const migrated = { ...row, customLines: row.customLines || {} };
    for (const key of ETAT_AVANCEMENT_SECTION_KEYS) {
      migrated[key] = migrateSectionStateToWeekly(row[key], weekKey);
    }
    if (migrated.customLines && typeof migrated.customLines === 'object') {
      for (const k of ETAT_AVANCEMENT_SECTION_KEYS) {
        const arr = Array.isArray(migrated.customLines[k]) ? migrated.customLines[k] : [];
        migrated.customLines[k] = arr.map((x) => ({
          id: String(x.id),
          label: String(x.label).trim(),
        }));
      }
    }
    nextScopes[scopeKey] = migrated;
  }

  return { version: 3, scopes: nextScopes };
}

function migrateV3ToV4(doc) {
  const year = new Date().getFullYear();
  const scopes = doc.scopes && typeof doc.scopes === 'object' ? doc.scopes : {};
  const nextScopes = {};

  for (const [scopeKey, row] of Object.entries(scopes)) {
    if (!row || typeof row !== 'object') continue;
    const migrated = { ...row, customLines: row.customLines || {} };
    for (const key of ETAT_AVANCEMENT_SECTION_KEYS) {
      migrated[key] = migrateSectionStateToMonthly(row[key], year);
    }
    nextScopes[scopeKey] = migrated;
  }

  return { version: ETAT_AVANCEMENT_CATALOG_VERSION, scopes: nextScopes };
}

/** @param {{ version?: number, scopes?: Record<string, unknown> }} doc */
export function migrateEtatAvancementDoc(doc) {
  if (!doc || typeof doc !== 'object') {
    return { version: ETAT_AVANCEMENT_CATALOG_VERSION, scopes: {}, migrated: false };
  }

  let working = { version: doc.version || 1, scopes: { ...(doc.scopes || {}) } };
  let migrated = false;

  if (working.version < 2) {
    working = migrateV1ToV2(working);
    migrated = true;
  }
  if (working.version < 3) {
    working = migrateV2ToV3(working);
    migrated = true;
  }
  if (working.version < ETAT_AVANCEMENT_CATALOG_VERSION) {
    working = migrateV3ToV4(working);
    migrated = true;
  }

  if (!migrated) {
    return { ...working, migrated: false };
  }

  return {
    ...working,
    migrated: true,
    migratedAt: new Date().toISOString(),
  };
}
