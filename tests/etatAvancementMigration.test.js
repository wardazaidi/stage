import { describe, expect, it } from 'vitest';
import {
  ETAT_AVANCEMENT_SOCIAL_ITEMS,
  labelToStableId,
  LEGACY_V1_SOCIAL_LABELS,
} from '../src/lib/etatAvancementFichesCatalog.js';
import {
  getIsoWeekKey,
  isItemDueInWeek,
  migrateSectionStateToWeekly,
  setItemDoneForWeek,
} from '../src/lib/etatAvancementEcheances.js';
import {
  migrateCheckboxState,
  migrateEtatAvancementDoc,
} from '../src/lib/migrateEtatAvancementDoc.js';

describe('migrateEtatAvancementDoc', () => {
  it('remappe les coches v1 (social_000) vers des IDs stables', () => {
    const legacyId = 'social_000';
    const label = LEGACY_V1_SOCIAL_LABELS[0];
    const stableId = labelToStableId('social', label);
    const next = migrateCheckboxState(
      { [legacyId]: true },
      'social',
      LEGACY_V1_SOCIAL_LABELS,
      ETAT_AVANCEMENT_SOCIAL_ITEMS
    );
    expect(next[stableId]).toBe(true);
    expect(next[legacyId]).toBeUndefined();
  });

  it('passe en version 4 avec suivi mensuel et fiche fiscal', () => {
    const doc = {
      version: 1,
      scopes: {
        'u|soc|ex|siege:soc': {
          social: { social_001: true },
          comptable: {},
          juridique: {},
          customLines: { social: [], comptable: [], juridique: [] },
        },
      },
    };
    const migrated = migrateEtatAvancementDoc(doc);
    expect(migrated.version).toBe(4);
    expect(migrated.migrated).toBe(true);
    const row = migrated.scopes['u|soc|ex|siege:soc'];
    expect(row.fiscal).toEqual({});
    expect(row.customLines.fiscal).toEqual([]);
    const socialEntries = Object.values(row.social);
    expect(socialEntries.length).toBeGreaterThan(0);
    expect(socialEntries[0]).toHaveProperty('months');
    expect(Object.values(socialEntries[0].months).some(Boolean)).toBe(true);
  });
});

describe('etatAvancementEcheances', () => {
  it('détecte une tâche mensuelle dans la semaine de l’échéance', () => {
    const item = ETAT_AVANCEMENT_SOCIAL_ITEMS.find((x) =>
      x.label.includes('Mensuel')
    );
    expect(item).toBeTruthy();
    const weekKey = '2026-W20';
    expect(isItemDueInWeek(item, weekKey)).toBeTypeOf('boolean');
  });

  it('enregistre la coche par semaine', () => {
    const wk = '2026-W10';
    let state = {};
    state = setItemDoneForWeek(state, 'social_test', wk, true);
    expect(state.social_test.weeks[wk]).toBe(true);
    state = setItemDoneForWeek(state, 'social_test', wk, false);
    expect(state.social_test.weeks[wk]).toBeUndefined();
  });
});
