import { describe, expect, it } from 'vitest';
import {
  buildPlanComptableForCategorie,
  getParametresDefaultsForCategorie,
} from '../src/lib/comptabilite/pcgDefaults.js';
import {
  compteVenteParRacineEtCodeTva,
  inferCodeTvaFromCompteVente,
  sousComptesVentesPcgPourCatalogue,
} from '../src/lib/comptabilite/tvaVentesPcg.js';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';
import { ensureComptesProduitTvaAssociation } from '../src/lib/comptabilite/compteProduitTva.js';
import { countSousComptesPcgCatalogue } from '../src/lib/comptabilite/pcgSousComptes.js';

describe('tvaVentesPcg', () => {
  it('génère 24 sous-comptes vente (4 racines × 6 taux)', () => {
    const rows = sousComptesVentesPcgPourCatalogue();
    expect(rows.length).toBe(24);
    expect(rows.some((r) => r.numero === '70700020' && r.codeTva === 'TVA20')).toBe(true);
    expect(rows.some((r) => r.numero === '70100001' && r.codeTva === 'EXO')).toBe(true);
    expect(rows.some((r) => r.numero === '70400098' && r.codeTva === 'EXPORT')).toBe(true);
    expect(rows.some((r) => r.numero === '70600055' && r.codeTva === 'TVA55')).toBe(true);
  });

  it('intègre les sous-comptes vente au plan PCG', () => {
    const plan = buildPlanComptableForCategorie('BIC');
    expect(plan.some((c) => c.numero === '70700020')).toBe(true);
    expect(plan.some((c) => c.numero === '70700098')).toBe(true);
    expect(countSousComptesPcgCatalogue()).toBe(33);
  });

  it('infère le code TVA depuis le numéro de compte', () => {
    expect(inferCodeTvaFromCompteVente('70700020')).toBe('TVA20');
    expect(inferCodeTvaFromCompteVente('70100001')).toBe('EXO');
    expect(inferCodeTvaFromCompteVente('70600098')).toBe('EXPORT');
    expect(inferCodeTvaFromCompteVente('60700000')).toBeNull();
  });

  it('associe automatiquement le code TVA aux sous-comptes vente', () => {
    const compta = {
      codesTva: buildCodesTvaDefault(),
      planComptable: [
        { id: 'p1', numero: '70700020', libelle: 'Ventes 20 %', classe: '7', actif: true },
        { id: 'p2', numero: '70700098', libelle: 'Ventes export', classe: '7', actif: true },
      ],
    };
    const r = ensureComptesProduitTvaAssociation(compta);
    expect(r.assignes).toBe(2);
    expect(
      compta.codesTva.find((c) => c.id === compta.planComptable[0].codeTvaId)?.code,
    ).toBe('TVA20');
    expect(
      compta.codesTva.find((c) => c.id === compta.planComptable[1].codeTvaId)?.code,
    ).toBe('EXPORT');
  });

  it('compte produit par défaut BIC = 70700020', () => {
    expect(getParametresDefaultsForCategorie('BIC').compteProduitDefault).toBe('70700020');
    expect(compteVenteParRacineEtCodeTva('707', 'TVA10')).toBe('70700010');
  });
});
