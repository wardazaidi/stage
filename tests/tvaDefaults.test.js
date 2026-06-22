import { describe, expect, it } from 'vitest';
import {
  buildCodesTvaDefault,
  compteTvaCollecteeParTaux,
  isCodeTvaIntracom,
  mergeMissingCodesTvaDefault,
} from '../src/lib/comptabilite/tvaDefaults.js';
import {
  buildEcritureFromAchat,
  ensureComptabiliteFromFiscal,
  syncLigneAchatMontants,
} from '../src/lib/comptabilite/comptabiliteEngine.js';
import { emptyComptabilite } from '../src/lib/comptabilite/comptabiliteTypes.js';

describe('tvaDefaults', () => {
  it('inclut le code INTRACOM avec compte 445200', () => {
    const codes = buildCodesTvaDefault();
    const intra = codes.find((c) => c.code === 'INTRACOM');
    expect(intra).toBeTruthy();
    expect(intra.taux).toBe(20);
    expect(intra.compteTvaCollectee).toBe('44520000');
    expect(isCodeTvaIntracom(intra)).toBe(true);
    expect(codes.some((c) => c.code === 'EXPORT')).toBe(true);
    expect(codes.length).toBe(8);
  });

  it('associe un sous-compte 445710 par taux', () => {
    const codes = buildCodesTvaDefault();
    expect(codes.find((c) => c.code === 'TVA20')?.compteTvaCollectee).toBe('44571020');
    expect(codes.find((c) => c.code === 'TVA10')?.compteTvaCollectee).toBe('44571010');
    expect(codes.find((c) => c.code === 'TVA55')?.compteTvaCollectee).toBe('44571055');
    expect(codes.find((c) => c.code === 'TVA21')?.compteTvaCollectee).toBe('44571021');
    expect(codes.find((c) => c.code === 'TVA20')?.compteTvaDeductible).toBe('44566020');
    expect(codes.find((c) => c.code === 'TVA10')?.compteTvaDeductible).toBe('44566010');
    expect(compteTvaCollecteeParTaux(20)).toBe('44571020');
  });

  it('mergeMissingCodesTvaDefault aligne les comptes 445710 sur anciens dossiers', () => {
    const legacy = buildCodesTvaDefault().map((c) =>
      c.code === 'INTRACOM' ? c : { ...c, compteTvaCollectee: '445710' },
    );
    const merged = mergeMissingCodesTvaDefault(legacy);
    expect(merged.find((c) => c.code === 'TVA20')?.compteTvaCollectee).toBe('44571020');
    expect(merged.find((c) => c.code === 'INTRACOM')?.compteTvaCollectee).toBe('44520000');
    expect(merged.some((c) => c.code === 'EXPORT')).toBe(true);
  });

  it('mergeMissingCodesTvaDefault ajoute INTRACOM sur un ancien jeu', () => {
    const legacy = buildCodesTvaDefault().filter((c) => c.code !== 'INTRACOM');
    const merged = mergeMissingCodesTvaDefault(legacy);
    expect(merged.some((c) => c.code === 'INTRACOM')).toBe(true);
    expect(merged.length).toBe(buildCodesTvaDefault().length);
  });

  it('écriture achat intracom : HT = montant facture, TVA due + déductible', () => {
    const compta = ensureComptabiliteFromFiscal(emptyComptabilite(), {
      categorieRevenu: 'BIC',
    });
    const intra = compta.codesTva.find((c) => c.code === 'INTRACOM');
    const ligne = {
      id: 'ach-test',
      statut: 'brouillon',
      dateFacture: '2026-03-15',
      fournisseur: 'FOURNISSEUR UE',
      numeroFacture: 'UE-001',
      ttc: 1000,
      compteCharge: '607000',
      codeTvaId: intra.id,
      compteFournisseurAux: '401FOURNISSEURUE',
    };
    const synced = syncLigneAchatMontants(ligne, compta.codesTva);
    expect(synced.ht).toBe(1000);
    const ecr = buildEcritureFromAchat(synced, compta);
    expect(ecr.totalDebit).toBe(ecr.totalCredit);
    const nums = ecr.lignes.map((l) => l.compteNumero);
    expect(nums).toContain('44520000');
    expect(nums).toContain('44566020');
    const frs = ecr.lignes.find((l) => l.credit > 0 && String(l.compteNumero).startsWith('401'));
    expect(frs.credit).toBe(1000);
  });
});
