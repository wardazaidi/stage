import { describe, expect, it } from 'vitest';
import {
  buildPlanComptableForCategorie,
  getParametresDefaultsForCategorie,
  rebuildPlanPcgPreservingMouvementes,
} from '../src/lib/comptabilite/pcgDefaults.js';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';
import {
  previewAlignNumerosPcg,
  previewMergePlanPcg,
  previewReloadPlanPcg,
} from '../src/lib/comptabilite/planPcgActionImpact.js';

describe('planPcgActionImpact', () => {
  it('previewMergePcg liste les comptes ajoutés', () => {
    const compta = {
      planComptable: [{ id: 'c1', numero: '99999900', libelle: 'Perso', classe: '6', custom: true, actif: true }],
      ecritures: [],
      codesTva: [],
    };
    const p = previewMergePlanPcg(compta, 'BIC');
    expect(p.kind).toBe('merge-pcg');
    expect(p.stats.comptesPersonnalises).toBe(1);
    expect(p.stats.planApres).toBeGreaterThan(p.stats.planActuel);
    expect(p.stats.comptesAjoutes).toBeGreaterThan(0);
    expect(p.requireOui).toBe(true);
    expect(p.zonesImpactees?.length).toBeGreaterThan(0);
  });

  it('previewMerge indique hasChanges false si plan déjà fusionné', () => {
    const plan = buildPlanComptableForCategorie('BIC');
    const compta = {
      planComptable: plan,
      ecritures: [],
      codesTva: buildCodesTvaDefault(),
      parametres: getParametresDefaultsForCategorie('BIC'),
    };
    const p = previewMergePlanPcg(compta, 'BIC');
    expect(p.hasChanges).toBe(false);
  });

  it('previewReload signale les comptes retirés non mouvementés et conserve les mouvementés', () => {
    const compta = {
      planComptable: [
        { id: 'c1', numero: '99999900', libelle: 'Hors catalogue', classe: '6', custom: true, actif: true },
      ],
      ecritures: [
        {
          id: 'e1',
          lignes: [{ compteNumero: '99999900', debit: 10, credit: 0 }],
        },
      ],
    };
    const p = previewReloadPlanPcg(compta, 'BIC');
    expect(p.stats.comptesMouvementesConserves).toBe(1);
    expect(p.stats.comptesMouvementesRetires).toBe(0);
    expect(p.safe).toBe(true);
  });

  it('previewReload conserve un compte mouvementé dans un autre exercice', () => {
    const compta = {
      planComptable: [],
      ecritures: [],
    };
    const mouvementesSociete = {
      numeros: new Set(['88888800']),
      planRows: [
        { id: 'c2', numero: '88888800', libelle: 'Ex N-1', classe: '6', custom: true, actif: true },
      ],
    };
    const p = previewReloadPlanPcg(compta, 'BIC', mouvementesSociete);
    expect(p.stats.comptesMouvementesRetires).toBe(0);
    expect(p.safe).toBe(true);
    const planApres = rebuildPlanPcgPreservingMouvementes('BIC', mouvementesSociete);
    const hit = planApres.find((c) => c.numero === '88888800');
    expect(hit?.libelle).toBe('Ex N-1');
  });

  it('previewAlign sans changement si plan déjà 8 caractères', () => {
    const plan = buildPlanComptableForCategorie('BIC').slice(0, 5);
    const compta = { planComptable: plan, ecritures: [], codesTva: [], parametres: {} };
    const p = previewAlignNumerosPcg(compta);
    expect(p.kind).toBe('align-numeros');
    expect(p.changed).toBe(false);
  });
});
