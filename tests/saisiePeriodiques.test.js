import { describe, expect, it } from 'vitest';
import { emptyComptabilite } from '../src/lib/comptabilite/comptabiliteTypes.js';
import {
  ajouterSaisiePeriodique,
  deployerPeriodiqueVersAchats,
  listerEcheancesPeriodique,
  newSaisiePeriodiqueVide,
  SAISIE_PERIODICITE,
} from '../src/lib/comptabilite/saisiePeriodiques.js';
import { SAISIE_ACHAT_STATUT } from '../src/lib/comptabilite/comptabiliteEngine.js';

describe('saisiePeriodiques', () => {
  it('liste les échéances mensuelles sur une année', () => {
    const e = listerEcheancesPeriodique({
      dateDebut: '2026-01-01',
      dateFin: '2026-12-31',
      periodicite: SAISIE_PERIODICITE.MENSUEL,
      jourDuMois: 5,
    });
    expect(e).toHaveLength(12);
    expect(e[0].dateFacture).toBe('2026-01-05');
    expect(e[11].periodeYm).toBe('2026-12');
  });

  it('génère des lignes achats en brouillard sans doublon', () => {
    let compta = emptyComptabilite();
    compta.codesTva = [{ id: 'tva20', code: 'TVA20', taux: 20, actif: true }];
    compta.planComptable = [{ numero: '613000', libelle: 'Loyers', classe: '6', actif: true }];
    const row = {
      ...newSaisiePeriodiqueVide(compta.codesTva, 'loyer'),
      compteCharge: '613000',
      fournisseur: 'Bailleur SA',
      dateDebut: '2026-01-01',
      dateFin: '2026-03-31',
      montantTtc: '1200',
      codeTvaId: 'tva20',
      refPiece: 'LOYER',
    };
    compta = ajouterSaisiePeriodique(compta, row);
    const id = compta.saisiePeriodiques[0].id;

    const r1 = deployerPeriodiqueVersAchats(compta, id);
    expect(r1.ok).toBe(true);
    expect(r1.created).toBe(3);
    expect(r1.compta.saisieAchats).toHaveLength(3);
    expect(r1.compta.saisieAchats.every((l) => l.statut === SAISIE_ACHAT_STATUT.BROUILLARD)).toBe(
      true,
    );

    const r2 = deployerPeriodiqueVersAchats(r1.compta, id);
    expect(r2.ok).toBe(true);
    expect(r2.created).toBe(0);
    expect(r2.skipped).toBe(3);
  });
});
