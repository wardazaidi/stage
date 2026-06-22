import { describe, expect, it } from 'vitest';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';
import {
  buildJournauxDefault,
  ensureComptabiliteFromFiscal,
} from '../src/lib/comptabilite/comptabiliteEngine.js';

describe('import journal — plan PCG inchangé', () => {
  it('preservePlan ne crée pas de comptes auxiliaires dans le plan', () => {
    const compta = {
      planComptable: [{ id: 'p1', numero: '60700000', libelle: 'Achats', classe: '6', actif: true }],
      ecritures: [],
      codesTva: buildCodesTvaDefault(),
      journaux: buildJournauxDefault(),
      parametres: { auxiliairesImportTierSources: true },
      auxiliairesTiers: {
        fournisseurs: { racine: '401', entries: [] },
        clients: { racine: '411', entries: [] },
      },
    };

    const normal = ensureComptabiliteFromFiscal(compta, { categorieRevenu: 'BIC' }, {
      tierSources: { clients: ['Client Import Test'], fournisseurs: ['Fournisseur Import Test'] },
    });
    expect(normal.planComptable.some((c) => c.auxiliaireTiers)).toBe(true);

    const preserved = ensureComptabiliteFromFiscal(compta, { categorieRevenu: 'BIC' }, {
      preservePlan: true,
      tierSources: { clients: ['Client Import Test'], fournisseurs: ['Fournisseur Import Test'] },
    });
    expect(preserved.planComptable.length).toBe(1);
    expect(preserved.planComptable.some((c) => c.auxiliaireTiers)).toBe(false);
    expect(preserved.planComptable[0].numero).toBe('60700000');
  });

  it('preservePlan ne charge pas le catalogue PCG sur plan vide', () => {
    const compta = {
      planComptable: [],
      ecritures: [],
      codesTva: buildCodesTvaDefault(),
      journaux: buildJournauxDefault(),
      parametres: {},
    };

    const preserved = ensureComptabiliteFromFiscal(compta, { categorieRevenu: 'BIC' }, {
      preservePlan: true,
    });
    expect(preserved.planComptable).toEqual([]);
  });
});
