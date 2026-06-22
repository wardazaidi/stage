import { describe, expect, it } from 'vitest';
import {
  ASSIETTE_TVA,
  REGIME_TVA,
  applyRegimeTvaToAssiette,
  assietteTvaRequiredForRegime,
  isRegimeTvaFranchise,
  libelleAssietteTva,
  libelleRegimeTvaAvecAssiette,
  normalizeAssietteTva,
} from '../src/lib/comptabilite/fiscalTvaAssiette.js';
import { ensureComptabiliteFromFiscal } from '../src/lib/comptabilite/comptabiliteEngine.js';
import { emptyComptabilite } from '../src/lib/comptabilite/comptabiliteTypes.js';

describe('fiscalTvaAssiette', () => {
  it('normalise Encaissement et Facturation', () => {
    expect(normalizeAssietteTva('Encaissement')).toBe(ASSIETTE_TVA.ENCAISSEMENT);
    expect(normalizeAssietteTva('Facturation')).toBe(ASSIETTE_TVA.FACTURATION);
    expect(normalizeAssietteTva('autre')).toBe('');
  });

  it('assiette liée au régime : réel défaut facturation, franchise vide', () => {
    expect(assietteTvaRequiredForRegime(REGIME_TVA.REEL_MENSUEL)).toBe(true);
    expect(applyRegimeTvaToAssiette(REGIME_TVA.REEL_MENSUEL, '')).toBe(
      ASSIETTE_TVA.FACTURATION,
    );
    expect(isRegimeTvaFranchise(REGIME_TVA.FRANCHISE)).toBe(true);
    expect(applyRegimeTvaToAssiette(REGIME_TVA.FRANCHISE, 'Encaissement')).toBe('');
    expect(libelleRegimeTvaAvecAssiette(REGIME_TVA.REEL_MENSUEL, 'Encaissement')).toContain(
      'encaissements',
    );
  });

  it('ensureComptabiliteFromFiscal recopie assietteTVA vers parametres', () => {
    const compta = ensureComptabiliteFromFiscal(emptyComptabilite(), {
      categorieRevenu: 'BIC',
      regimeTVA: 'Réel Mensuel',
      assietteTVA: 'Encaissement',
    });
    expect(compta.parametres.assietteTvaSource).toBe('Encaissement');
    expect(libelleAssietteTva(compta.parametres.assietteTvaSource)).toContain('encaissements');
  });

  it('franchise : pas d’assiette en compta', () => {
    const compta = ensureComptabiliteFromFiscal(emptyComptabilite(), {
      categorieRevenu: 'BIC',
      regimeTVA: REGIME_TVA.FRANCHISE,
      assietteTVA: 'Encaissement',
    });
    expect(compta.parametres.assietteTvaSource).toBe('');
  });
});
