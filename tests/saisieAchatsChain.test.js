import { describe, expect, it } from 'vitest';
import {
  adjacentBrouillardRowIndex,
  adjacentIndexInOrder,
  brouillardRowIndicesFromDisplayOrder,
  confirmSuppressionLigneAchatParOui,
  formatMontantHtAffichage,
  htValeurPourEdition,
  isConfirmationOuiSaisie,
  isSaisieAchatMinusKey,
  isSaisieAchatPlusKey,
  resolveBrouillardNavTarget,
  saisieAchatColNavDelta,
  saisieAchatLigneFieldFilled,
  saisieAchatRowNavDelta,
  listBrouillardRowIndices,
  nextSaisieAchatField,
  parseMontantSaisie,
  partitionBrouillardParValidation,
  previewSuppressionLigneSaisie,
  SAISIE_ACHAT_FIELDS,
} from '../src/lib/comptabilite/saisieAchatsChain.js';
import { supprimerLigneAchat } from '../src/lib/comptabilite/comptabiliteEngine.js';

describe('saisieAchatsChain', () => {
  it('ordre des champs couvre la chaîne date → libellé', () => {
    expect(SAISIE_ACHAT_FIELDS[0]).toBe('date');
    expect(SAISIE_ACHAT_FIELDS.at(-1)).toBe('libelle');
    expect(nextSaisieAchatField('date')).toBe('fournisseur');
    expect(nextSaisieAchatField('libelle')).toBeNull();
  });

  it('partitionBrouillardParValidation sépare prêtes et en cours', () => {
    const lignes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const { presentes, enCours } = partitionBrouillardParValidation(
      lignes,
      (l) => l.id === 'a' || l.id === 'c',
    );
    expect(presentes.map((x) => x.id)).toEqual(['a', 'c']);
    expect(enCours.map((x) => x.id)).toEqual(['b']);
  });

  it('previewSuppressionLigneSaisie pour modale moderne', () => {
    const impact = previewSuppressionLigneSaisie(
      {
        statut: 'comptabilise',
        ecritureId: 'ecr-1',
        dateFacture: '2026-03-15',
        fournisseur: 'EDF',
        numeroFacture: 'F-42',
        ttc: 120,
        compteCharge: '60610000',
        libelle: 'Électricité',
      },
      { kindLabel: 'ligne achat' },
    );
    expect(impact.kind).toBe('supprimer-ligne-saisie');
    expect(impact.requireOui).toBe(true);
    expect(impact.comptabilisee).toBe(true);
    expect(impact.stats.tier).toBe('EDF');
  });

  it('confirmation suppression par saisie OUI', () => {
    expect(isConfirmationOuiSaisie('oui')).toBe(true);
    expect(isConfirmationOuiSaisie(' Oui ')).toBe(true);
    expect(isConfirmationOuiSaisie('NON')).toBe(false);
    expect(
      confirmSuppressionLigneAchatParOui(
        { statut: 'brouillard' },
        { prompt: () => 'OUI' },
      ),
    ).toBe('confirmed');
    expect(
      confirmSuppressionLigneAchatParOui(
        { statut: 'comptabilise' },
        { prompt: () => 'non' },
      ),
    ).toBe('rejected');
    expect(
      confirmSuppressionLigneAchatParOui(
        { statut: 'brouillard' },
        { prompt: () => null },
      ),
    ).toBe('cancelled');
  });

  it('navigation entre lignes brouillard', () => {
    const compta = {
      saisieAchats: [
        { statut: 'brouillon' },
        { statut: 'brouillard' },
        { statut: 'brouillard' },
        { statut: 'comptabilise' },
      ],
    };
    expect(listBrouillardRowIndices(compta)).toEqual([1, 2]);
    expect(adjacentBrouillardRowIndex(compta, 1, 1)).toBe(2);
    expect(adjacentBrouillardRowIndex(compta, 2, -1)).toBe(1);
    expect(adjacentBrouillardRowIndex(compta, 1, -1)).toBeNull();
    expect(saisieAchatRowNavDelta({ key: 'ArrowDown' }, 'date')).toBe(1);
    expect(saisieAchatRowNavDelta({ key: 'ArrowDown' }, 'codeTva')).toBe(1);
    expect(saisieAchatRowNavDelta({ key: 'Home' }, 'date')).toBe('first');
    expect(saisieAchatRowNavDelta({ key: 'End' }, 'libelle')).toBe('last');
    expect(saisieAchatColNavDelta({ key: 'ArrowRight' }, 'date')).toBe(1);
    expect(saisieAchatColNavDelta({ key: 'ArrowLeft' }, 'date')).toBeNull();
    expect(saisieAchatColNavDelta({ key: 'ArrowLeft' }, 'codeTva')).toBeNull();
    expect(
      saisieAchatRowNavDelta(
        { key: 'p', target: { tagName: 'INPUT', value: '' } },
        'date',
        { fieldFilled: false },
      ),
    ).toBeNull();
    expect(
      saisieAchatRowNavDelta(
        { key: 'p' },
        'date',
        { fieldFilled: true },
      ),
    ).toBe(-1);
    expect(
      saisieAchatRowNavDelta(
        { key: 'p', target: { tagName: 'INPUT', value: '15/03/2026' } },
        'date',
      ),
    ).toBe(-1);
    expect(
      saisieAchatRowNavDelta(
        { key: 's', ctrlKey: true, target: { tagName: 'INPUT', value: '' } },
        'fournisseur',
      ),
    ).toBe(1);
    expect(
      saisieAchatRowNavDelta(
        { key: 'S', target: { tagName: 'SELECT', value: 'tva20' } },
        'codeTva',
      ),
    ).toBe(1);
  });

  it('navigation suit l’ordre d’affichage (groupes)', () => {
    const compta = {
      saisieAchats: [
        { id: 'a', statut: 'brouillard' },
        { id: 'b', statut: 'brouillard' },
        { id: 'c', statut: 'brouillard' },
      ],
    };
    const order = brouillardRowIndicesFromDisplayOrder(compta.saisieAchats, ['c', 'a', 'b']);
    expect(order).toEqual([2, 0, 1]);
    expect(adjacentBrouillardRowIndex(compta, 2, 1, order)).toBe(0);
    expect(adjacentBrouillardRowIndex(compta, 0, -1, order)).toBe(2);
    expect(adjacentIndexInOrder(order, 1, 'first')).toBe(2);
    expect(adjacentIndexInOrder(order, 1, 'last')).toBe(1);
  });

  it('resolveBrouillardNavTarget sans focus champ (ligne mémorisée)', () => {
    const compta = {
      saisieAchats: [
        { statut: 'brouillard', dateFacture: '2026-03-15', fournisseur: 'EDF' },
        { statut: 'brouillard', dateFacture: '', fournisseur: '' },
      ],
    };
    const ctx = resolveBrouillardNavTarget({
      tableEl: null,
      activeElement: document.body,
      fallbackRow: 0,
      fallbackField: 'fournisseur',
      compta,
    });
    expect(ctx?.rowIndex).toBe(0);
    expect(ctx?.fieldId).toBe('fournisseur');
    expect(ctx?.fieldFilled).toBe(true);
    expect(saisieAchatLigneFieldFilled(compta.saisieAchats[1], 'date')).toBe(false);
  });

  it('isSaisieAchatPlusKey et isSaisieAchatMinusKey', () => {
    expect(isSaisieAchatPlusKey({ key: '+', code: '' })).toBe(true);
    expect(isSaisieAchatPlusKey({ key: '+', code: 'NumpadAdd' })).toBe(true);
    expect(isSaisieAchatMinusKey({ key: '-', code: 'NumpadSubtract' })).toBe(true);
    expect(isSaisieAchatMinusKey({ key: 'Enter' })).toBe(false);
  });

  it('parseMontantSaisie accepte virgule et espaces', () => {
    expect(parseMontantSaisie('1 234,50')).toBe(1234.5);
    expect(parseMontantSaisie('')).toBe('');
    expect(parseMontantSaisie('abc')).toBe('abc');
  });

  it('parseMontantSaisie : point traité comme virgule décimale', () => {
    expect(parseMontantSaisie('1234.56')).toBe(1234.56);
    expect(parseMontantSaisie('5000.50')).toBe(5000.5);
    expect(parseMontantSaisie('1.234,50')).toBe(1234.5);
    expect(parseMontantSaisie('5.000,50')).toBe(5000.5);
    expect(parseMontantSaisie('-1 234,50')).toBe(-1234.5);
  });

  it('formatMontantHtAffichage et htValeurPourEdition', () => {
    expect(formatMontantHtAffichage(1234.5)).toBe('1\u202f234,50');
    expect(htValeurPourEdition(1234.5)).toBe('1234,5');
  });
});

describe('supprimerLigneAchat', () => {
  it('retire la ligne et l’écriture liée', () => {
    const compta = {
      saisieAchats: [
        { id: 'ach-1', statut: 'comptabilise', ecritureId: 'ecr-1' },
        { id: 'ach-2', statut: 'brouillon', ecritureId: null },
      ],
      ecritures: [{ id: 'ecr-1', libelle: 'test' }],
    };
    const r = supprimerLigneAchat(compta, 'ach-1');
    expect(r.ok).toBe(true);
    expect(r.ecritureSupprimee).toBe(true);
    expect(r.compta.saisieAchats).toHaveLength(1);
    expect(r.compta.saisieAchats[0].id).toBe('ach-2');
    expect(r.compta.ecritures).toHaveLength(0);
  });
});
