import { describe, expect, it } from 'vitest';
import {
  LONGUEUR_NUMERO_COMPTE_PCG,
  alignComptabiliteNumerosComptes,
  alignPlanComptableNumeros,
  buildPlanComptableForCategorie,
  formatNumeroComptePcg,
  getParametresDefaultsForCategorie,
  numerosCompteEgaux,
} from '../src/lib/comptabilite/pcgDefaults.js';
import { ensureComptabiliteFromFiscal } from '../src/lib/comptabilite/comptabiliteEngine.js';

describe('formatNumeroComptePcg', () => {
  it('complète à 8 caractères avec des zéros finaux', () => {
    expect(LONGUEUR_NUMERO_COMPTE_PCG).toBe(8);
    expect(formatNumeroComptePcg('607000')).toBe('60700000');
    expect(formatNumeroComptePcg('44571020')).toBe('44571020');
    expect(formatNumeroComptePcg('401FREE')).toBe('401FREE');
  });

  it('conserve l’égalité 607000 ↔ 60700000', () => {
    expect(numerosCompteEgaux('607000', '60700000')).toBe(true);
  });
});

describe('plan comptable par défaut', () => {
  it('expose des numéros de compte sur 8 caractères', () => {
    const plan = buildPlanComptableForCategorie('BIC');
    const nums = plan.map((c) => c.numero);
    expect(nums.every((n) => /^\d+$/.test(n) && n.length >= 8)).toBe(true);
    expect(nums).toContain('60700000');
    expect(nums).toContain('70700000');
    expect(nums).toContain('44571020');
    expect(nums).toContain('44571000');
    expect(nums).toContain('44566020');
    expect(nums).toContain('44566010');
    expect(nums).toContain('62310000');
  });

  it('paramètres par défaut sur 8 caractères', () => {
    const p = getParametresDefaultsForCategorie('BIC');
    expect(p.compteChargeDefault).toBe('60700000');
    expect(p.compteProduitDefault).toBe('70700020');
  });
});

describe('alignComptabiliteNumerosComptes', () => {
  it('aligne les lignes d’écriture sur le plan 8 chiffres', () => {
    const compta = {
      planComptable: [{ id: 'p1', numero: '70700000', libelle: 'Ventes', classe: '7', actif: true }],
      ecritures: [
        {
          id: 'e1',
          lignes: [{ compteNumero: '707000', libelle: 'Vente', debit: 0, credit: 100 }],
        },
      ],
    };
    const { compta: next, changed } = alignComptabiliteNumerosComptes(compta);
    expect(changed).toBe(true);
    expect(next.ecritures[0].lignes[0].compteNumero).toBe('70700000');
  });
});

describe('ensureComptabiliteFromFiscal', () => {
  it('initialise un plan 8 chiffres', () => {
    const r = ensureComptabiliteFromFiscal({}, { categorieRevenu: 'BIC' });
    const plan = alignPlanComptableNumeros(r.planComptable);
    expect(plan.some((c) => c.numero === '51200000')).toBe(true);
  });
});
