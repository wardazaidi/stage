import { describe, expect, it } from 'vitest';
import {
  appliquerContrepartieBanque,
  compteBanqueTresorerie,
  ecritureTresoreriePrette,
  newEcritureTresorerieVide,
  recalcEcritureDraft,
  splitLignesTresorerie,
  JOURNAL_SAISIE_MANUELLE,
  newEcritureManuelleVide,
} from '../src/lib/comptabilite/saisieEcritureManuelle.js';
import { numerosCompteEgaux } from '../src/lib/comptabilite/pcgDefaults.js';

const comptaBase = {
  parametres: { compteBanque: '51200000' },
  journaux: [{ id: 'j-bq', code: 'BQ', libelle: 'Banque', actif: true }],
};

describe('saisieEcritureManuelle trésorerie', () => {
  it('newEcritureTresorerieVide : une ligne mouvement + banque auto', () => {
    const ec = newEcritureTresorerieVide(comptaBase);
    expect(ec.journalCode).toBe('BQ');
    const cb = compteBanqueTresorerie(comptaBase);
    const { mouvements, banque } = splitLignesTresorerie(ec.lignes, cb);
    expect(mouvements).toHaveLength(1);
    expect(banque?.compteNumero).toBe(cb);
  });

  it('appliquerContrepartieBanque équilibre un débit mouvement', () => {
    const cb = compteBanqueTresorerie(comptaBase);
    const ec = appliquerContrepartieBanque(
      {
        journalCode: 'BQ',
        libelle: 'Virement',
        lignes: [
          {
            compteNumero: '40100000',
            libelle: 'Fournisseur',
            piece: 'BQ-001',
            debit: 0,
            credit: 100,
          },
        ],
      },
      comptaBase,
    );
    const { banque } = splitLignesTresorerie(ec.lignes, cb);
    expect(ec.totalDebit).toBe(ec.totalCredit);
    expect(ec.totalDebit).toBe(100);
    expect(banque?.debit).toBe(100);
    expect(banque?.credit).toBe(0);
  });

  it('ecritureTresoreriePrette exige compte, libellé et montant sur mouvement', () => {
    const ec = appliquerContrepartieBanque(
      {
        journalCode: 'BQ',
        libelle: 'Test',
        lignes: [
          {
            compteNumero: '60700000',
            libelle: 'Achat',
            piece: 'FAC-1',
            debit: 50,
            credit: 0,
          },
        ],
      },
      comptaBase,
    );
    expect(ecritureTresoreriePrette(ec, comptaBase)).toBe(true);
    expect(
      ecritureTresoreriePrette(
        {
          journalCode: 'BQ',
          lignes: [
            { compteNumero: '', libelle: 'X', piece: 'P1', debit: 50, credit: 0 },
          ],
        },
        comptaBase,
      ),
    ).toBe(false);
    expect(
      ecritureTresoreriePrette(
        {
          journalCode: 'BQ',
          libelle: 'Copié',
          lignes: [
            { compteNumero: '60700000', libelle: 'Ligne 1', piece: 'P1', debit: 50, credit: 0 },
            { compteNumero: '41100000', libelle: '', piece: 'P2', debit: 0, credit: 20 },
          ],
        },
        comptaBase,
      ),
    ).toBe(false);
  });

  it('recalc ne propage pas ec.piece sur les lignes BQ', () => {
    const ec = recalcEcritureDraft({
      journalCode: 'BQ',
      piece: 'PIECE-ECRITURE',
      lignes: [
        { compteNumero: '401', libelle: 'A', piece: 'P-A', debit: 0, credit: 10 },
        { compteNumero: '411', libelle: 'B', piece: '', debit: 5, credit: 0 },
      ],
    });
    expect(ec.lignes[1].piece).toBe('');
  });

  it('recalc ne propage pas ec.libelle sur les lignes BQ', () => {
    const ec = recalcEcritureDraft({
      journalCode: 'BQ',
      libelle: 'Libellé écriture',
      lignes: [
        { compteNumero: '401', libelle: 'Fournisseur A', debit: 0, credit: 10 },
        { compteNumero: '411', libelle: '', debit: 5, credit: 0 },
      ],
    });
    expect(ec.lignes[1].libelle).toBe('');
  });

  it('appliquerContrepartieBanque : une ligne 512 par date', () => {
    const cb = compteBanqueTresorerie(comptaBase);
    const ec = appliquerContrepartieBanque(
      {
        journalCode: 'BQ',
        libelle: 'Multi-dates',
        date: '2026-03-01',
        lignes: [
          {
            compteNumero: '40100000',
            libelle: 'F1',
            piece: 'F-01',
            debit: 0,
            credit: 100,
            date: '2026-03-01',
          },
          {
            compteNumero: '41100000',
            libelle: 'C1',
            piece: 'C-01',
            debit: 50,
            credit: 0,
            date: '2026-03-15',
          },
        ],
      },
      comptaBase,
    );
    const { banqueLignes } = splitLignesTresorerie(ec.lignes, cb);
    expect(banqueLignes).toHaveLength(2);
    expect(banqueLignes.find((l) => l.date === '2026-03-01')?.debit).toBe(100);
    expect(banqueLignes.find((l) => l.date === '2026-03-15')?.credit).toBe(50);
    expect(ec.totalDebit).toBe(ec.totalCredit);
  });

  it('CAI redirigé vers modèle BQ sans caisse 531', () => {
    const ec = newEcritureManuelleVide(comptaBase, JOURNAL_SAISIE_MANUELLE.CAISSE);
    expect(ec.journalCode).toBe('BQ');
    const cb = compteBanqueTresorerie(comptaBase);
    expect(ec.lignes.some((l) => l.compteNumero === '531000')).toBe(false);
    expect(ec.lignes.some((l) => numerosCompteEgaux(l.compteNumero, cb))).toBe(true);
  });
});
