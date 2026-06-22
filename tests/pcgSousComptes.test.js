import { describe, expect, it } from 'vitest';
import {
  buildPlanComptableForCategorie,
  ensureSousComptesPcgInPlan,
  mergePlanWithCatalog,
} from '../src/lib/comptabilite/pcgDefaults.js';
import {
  countSousComptesPcgCatalogue,
  sousComptesPcgPourCatalogue,
} from '../src/lib/comptabilite/pcgSousComptes.js';

describe('pcgSousComptes', () => {
  it('expose collectée, déductible et ventes par taux', () => {
    const rows = sousComptesPcgPourCatalogue();
    expect(countSousComptesPcgCatalogue()).toBe(rows.length);
    expect(rows.some((r) => r.numero === '44571020')).toBe(true);
    expect(rows.some((r) => r.numero === '44571000')).toBe(true);
    expect(rows.some((r) => r.numero === '44566020')).toBe(true);
    expect(rows.some((r) => r.numero === '44566055')).toBe(true);
    expect(rows.some((r) => r.numero === '70700020')).toBe(true);
    expect(rows.some((r) => r.numero === '70100098')).toBe(true);
  });

  it('mergePlanWithCatalog ajoute les sous-comptes manquants', () => {
    const merged = mergePlanWithCatalog(
      [{ id: 'p1', numero: '60700000', libelle: 'Achats', classe: '6', actif: true }],
      'BIC',
    );
    expect(merged.some((c) => c.numero === '44571020')).toBe(true);
    expect(merged.some((c) => c.numero === '44566021')).toBe(true);
  });

  it('ensureSousComptesPcgInPlan complète un plan partiel', () => {
    const plan = buildPlanComptableForCategorie('BIC').filter(
      (c) => !c.numero.startsWith('44571') && !c.numero.startsWith('44566'),
    );
    const next = ensureSousComptesPcgInPlan(plan);
    expect(next.some((c) => c.numero === '44571010')).toBe(true);
    expect(next.some((c) => c.numero === '44566010')).toBe(true);
  });
});
