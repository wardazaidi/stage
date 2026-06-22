import { describe, expect, it } from 'vitest';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';
import {
  ensureComptesProduitTvaAssociation,
  listComptesProduitSansTva,
  resolveTvaPourCompteProduit,
} from '../src/lib/comptabilite/compteProduitTva.js';
import { ventilerParTaux } from '../src/lib/comptabilite/declarationTva.js';

describe('compteProduitTva', () => {
  it('assigne TVA20 par défaut aux comptes produit', () => {
    const compta = {
      codesTva: buildCodesTvaDefault(),
      planComptable: [
        { id: 'p1', numero: '707000', libelle: 'Ventes', classe: '7', actif: true },
        { id: 'p2', numero: '606100', libelle: 'Achats', classe: '6', actif: true },
      ],
    };
    const r = ensureComptesProduitTvaAssociation(compta);
    expect(r.changed).toBe(true);
    expect(r.assignes).toBe(1);
    expect(compta.planComptable[0].codeTvaId).toBeTruthy();
    expect(compta.planComptable[1].codeTvaId).toBeUndefined();
  });

  it('résout le compte TVA collectée depuis le plan', () => {
    const codesTva = buildCodesTvaDefault();
    const tva10 = codesTva.find((c) => c.code === 'TVA10');
    const compta = {
      codesTva,
      planComptable: [
        {
          id: 'p1',
          numero: '707000',
          libelle: 'Ventes',
          classe: '7',
          actif: true,
          codeTvaId: tva10.id,
        },
      ],
    };
    const meta = resolveTvaPourCompteProduit(compta, '707000');
    expect(meta.code).toBe('TVA10');
    expect(meta.compteTvaCollectee).toBe('44571010');
  });

  it('ventile une vente sans libellé TVA via le compte produit', () => {
    const codesTva = buildCodesTvaDefault();
    const compta = {
      codesTva,
      planComptable: [
        {
          id: 'p1',
          numero: '707000',
          libelle: 'Ventes',
          classe: '7',
          actif: true,
          codeTvaId: codesTva.find((c) => c.code === 'TVA20').id,
        },
      ],
    };
    ensureComptesProduitTvaAssociation(compta);
    const mouvements = [
      {
        ecritureId: 'e1',
        compteNumero: '707000',
        libelleLigne: 'Facture client',
        debit: 0,
        credit: 1000,
      },
      {
        ecritureId: 'e1',
        compteNumero: '445710',
        libelleLigne: 'TVA collectée',
        debit: 0,
        credit: 200,
      },
    ];
    const v = ventilerParTaux(mouvements, compta);
    expect(v.lignes.find((r) => r.code === 'TVA20')?.htVentes).toBe(1000);
    expect(v.lignes.find((r) => r.code === 'TVA20')?.tvaCollectee).toBe(200);
    expect(listComptesProduitSansTva(compta).length).toBe(0);
  });
});
