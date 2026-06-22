import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeGcExerciseBlock } from '../src/lib/gestionCommerciale/gestionCommercialeDemo.js';

vi.mock('../src/lib/storageKeys.js', () => ({
  getAdminAccounts: vi.fn(),
}));

vi.mock('../src/lib/demoMaSocieteRepair.js', () => ({
  isDemoOwnerAccount: (a) => String(a?.email || '').toLowerCase() === 'demo@demo.com',
}));

import { getAdminAccounts } from '../src/lib/storageKeys.js';
import {
  applyGcCommercialDemoSeed,
  listGcCommercialDemoSeedTargets,
} from '../src/lib/gestionCommerciale/gestionCommercialeSeedApply.js';
import { GC_STORAGE_KEY } from '../src/lib/gestionCommerciale/gestionCommercialeParametres.js';

describe('gestionCommercialeSeedApply', () => {
  it('mergeGcExerciseBlock conserve et ajoute', () => {
    const prev = {
      articles: [{ reference: 'A1', designation: 'x' }],
      devis: [{ numero: 'DEV-0001' }],
      factures: [],
      avoirs: [],
    };
    const next = {
      articles: [
        { reference: 'A1', designation: 'dup' },
        { reference: 'A2', designation: 'y' },
      ],
      devis: [{ numero: 'DEV-0002' }],
      factures: [{ numero: 'FAC-0001' }],
      avoirs: [],
    };
    const m = mergeGcExerciseBlock(prev, next);
    expect(m.articles).toHaveLength(2);
    expect(m.devis).toHaveLength(2);
    expect(m.factures).toHaveLength(1);
  });

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(getAdminAccounts).mockReset();
  });

  it('listGcCommercialDemoSeedTargets inclut chaque exercice de chaque société démo', () => {
    vi.mocked(getAdminAccounts).mockReturnValue({
      administrateurs: [
        {
          email: 'demo@demo.com',
          societes: [
            {
              siret: '99911100000078',
              exercices: [
                { id: 'id-ex-n', codeExercice: 'EX-N', juridique: { raisonSociale: 'Alpha' } },
                { id: 'id-ex-n-1', codeExercice: 'EX-N-1', juridique: { raisonSociale: 'Alpha' } },
              ],
            },
            {
              siret: '88822200000045',
              exercices: [
                { id: 'id-ex-beta', codeExercice: 'EX-BETA', juridique: { raisonSociale: 'Beta' } },
              ],
            },
          ],
        },
      ],
    });
    const all = listGcCommercialDemoSeedTargets();
    expect(all.map((t) => t.codeExercice).sort()).toEqual(['EX-BETA', 'EX-N', 'EX-N-1']);

    const alphaOnly = listGcCommercialDemoSeedTargets({ siret: '99911100000078' });
    expect(alphaOnly).toHaveLength(2);
  });

  it('applyGcCommercialDemoSeed écrit un bloc par codeExercice', () => {
    vi.mocked(getAdminAccounts).mockReturnValue({
      administrateurs: [
        {
          email: 'demo@demo.com',
          societes: [
            {
              siret: '99911100000078',
              exercices: [
                { id: 'id-a', codeExercice: 'EX-A', juridique: { raisonSociale: 'A' } },
                { id: 'id-b', codeExercice: 'EX-B', juridique: { raisonSociale: 'B' } },
              ],
            },
          ],
        },
      ],
    });
    const res = applyGcCommercialDemoSeed();
    expect(res.exercicesEnrichis).toBe(2);
    const data = JSON.parse(localStorage.getItem(GC_STORAGE_KEY) || '{}');
    expect(data['EX-A']?.devis?.length).toBeGreaterThanOrEqual(28);
    expect(data['EX-B']?.factures?.length).toBeGreaterThanOrEqual(28);
  });
});
