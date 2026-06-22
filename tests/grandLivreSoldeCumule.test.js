import { describe, expect, it } from 'vitest';
import {
  mouvementsAvecSoldeCumule,
  adjacentGrandLivreCompteNumero,
  grandLivreCompteNavDelta,
  grandLivreComptePageIndex,
  resolveGrandLivreCompteActif,
  buildGrandLivreEdition,
} from '../src/lib/comptabilite/comptabiliteEngine.js';

describe('mouvementsAvecSoldeCumule', () => {
  it('calcule le solde cumulé débit − crédit', () => {
    const rows = mouvementsAvecSoldeCumule([
      { debit: 100, credit: 0 },
      { debit: 0, credit: 30 },
      { debit: 0, credit: 20 },
    ]);
    expect(rows[0].soldeCumule).toBe(100);
    expect(rows[1].soldeCumule).toBe(70);
    expect(rows[2].soldeCumule).toBe(50);
  });
});

describe('pagination grand livre par compte', () => {
  const gl = [{ compteNumero: '40100000' }, { compteNumero: '60700000' }, { compteNumero: '70700000' }];

  it('resolveGrandLivreCompteActif retourne le focus ou le premier', () => {
    expect(resolveGrandLivreCompteActif(gl, null)).toBe('40100000');
    expect(resolveGrandLivreCompteActif(gl, '60700000')).toBe('60700000');
    expect(resolveGrandLivreCompteActif(gl, '99999999')).toBe('40100000');
  });

  it('grandLivreComptePageIndex', () => {
    expect(grandLivreComptePageIndex(gl, '60700000')).toBe(1);
    expect(grandLivreComptePageIndex(gl, '40100000')).toBe(0);
  });
});

describe('adjacentGrandLivreCompteNumero', () => {
  const gl = [{ compteNumero: '40100000' }, { compteNumero: '60700000' }, { compteNumero: '70700000' }];

  it('P puis S naviguent dans l’ordre', () => {
    expect(adjacentGrandLivreCompteNumero(gl, null, 1)).toBe('40100000');
    expect(adjacentGrandLivreCompteNumero(gl, '40100000', 1)).toBe('60700000');
    expect(adjacentGrandLivreCompteNumero(gl, '60700000', -1)).toBe('40100000');
    expect(adjacentGrandLivreCompteNumero(gl, '70700000', 1)).toBeNull();
    expect(adjacentGrandLivreCompteNumero(gl, '40100000', -1)).toBeNull();
  });
});

describe('grandLivreCompteNavDelta', () => {
  it('détecte P et S', () => {
    expect(grandLivreCompteNavDelta({ key: 'P', altKey: false, metaKey: false, ctrlKey: false })).toBe(
      -1,
    );
    expect(grandLivreCompteNavDelta({ key: 's', altKey: false, metaKey: false, ctrlKey: false })).toBe(
      1,
    );
    expect(
      grandLivreCompteNavDelta({ key: 'S', altKey: false, metaKey: false, ctrlKey: true }),
    ).toBeNull();
  });
});

describe('buildGrandLivreEdition', () => {
  it('expose soldeCumule sur chaque mouvement', () => {
    const compta = {
      planComptable: [{ numero: '60700000', libelle: 'Achats', classe: '6' }],
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats' }],
      ecritures: [
        {
          id: 'e1',
          journalId: 'j1',
          date: '2025-01-10',
          piece: 'F1',
          libelle: 'Facture',
          lignes: [
            { compteNumero: '60700000', debit: 100, credit: 0, libelle: 'A' },
            { compteNumero: '40100000', debit: 0, credit: 100, libelle: 'F' },
          ],
        },
        {
          id: 'e2',
          journalId: 'j1',
          date: '2025-02-01',
          piece: 'F2',
          libelle: 'Facture 2',
          lignes: [{ compteNumero: '60700000', debit: 50, credit: 0, libelle: 'B' }],
        },
      ],
    };
    const gl = buildGrandLivreEdition(compta);
    const c607 = gl.find((c) => c.compteNumero === '60700000');
    expect(c607.mouvements).toHaveLength(2);
    expect(c607.mouvements[0].soldeCumule).toBe(100);
    expect(c607.mouvements[1].soldeCumule).toBe(150);
  });
});
