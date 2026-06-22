import { describe, expect, it } from 'vitest';
import {
  supprimerEcritures,
  decomptabiliserEcritures,
  viderToutesLesEcritures,
  filtrerEcrituresSupprimables,
  ecritureEstLettree,
} from '../src/lib/comptabilite/comptabiliteEngine.js';
import {
  previewSupprimerEcritures,
  previewViderEcritures,
} from '../src/lib/comptabilite/planPcgActionImpact.js';

const compta = {
  ecritures: [
    {
      id: 'ec-1',
      journalId: 'jach',
      journalCode: 'ACH',
      date: '2025-03-01',
      piece: 'FA-1',
      libelle: 'Achat 1',
      lignes: [{ compteNumero: '60700000', debit: 100, credit: 0 }],
    },
    {
      id: 'ec-2',
      journalId: 'jach',
      journalCode: 'ACH',
      date: '2025-03-02',
      piece: 'FA-2',
      libelle: 'Achat 2',
      lignes: [{ compteNumero: '60700000', debit: 50, credit: 0 }],
    },
  ],
  saisieAchats: [
    { id: 'l1', statut: 'comptabilise', ecritureId: 'ec-1' },
    { id: 'l2', statut: 'brouillon', ecritureId: null },
  ],
  saisieEcritures: [{ id: 's1', statut: 'comptabilise', ecritureId: 'ec-2', ecriture: {} }],
};

describe('supprimerEcritures', () => {
  it('supprime les écritures demandées et repasse les saisies liées en brouillard', () => {
    const { compta: next, removedCount, achatsReouverts, saisiesReouvertes } = supprimerEcritures(
      compta,
      ['ec-1', 'ec-2'],
    );
    expect(removedCount).toBe(2);
    expect(next.ecritures).toHaveLength(0);
    expect(achatsReouverts).toBe(1);
    expect(saisiesReouvertes).toBe(1);
    expect(next.saisieAchats.find((l) => l.id === 'l1').statut).toBe('brouillard');
    expect(next.saisieAchats.find((l) => l.id === 'l1').ecritureId).toBeNull();
    expect(next.saisieEcritures.find((s) => s.id === 's1').statut).toBe('brouillard');
  });

  it('previewSupprimerEcritures liste les impacts', () => {
    const p = previewSupprimerEcritures(compta, ['ec-1'], 'EX2025');
    expect(p.kind).toBe('supprimer-ecritures');
    expect(p.stats.ecritures).toBe(1);
    expect(p.stats.achatsReouverts).toBe(1);
    expect(p.blocked).toBe(false);
    expect(p.requireOui).toBe(true);
  });
});

const comptaAvecAn = {
  journaux: [{ id: 'jan', code: 'AN', libelle: 'À-nouveaux' }],
  ecritures: [
    {
      id: 'ec-an',
      journalId: 'jan',
      journalCode: 'AN',
      date: '2025-01-01',
      piece: 'AN-1',
      libelle: 'Report',
      lignes: [{ compteNumero: '10100000', debit: 0, credit: 0 }],
    },
    {
      id: 'ec-ach',
      journalId: 'jach',
      journalCode: 'ACH',
      date: '2025-03-01',
      piece: 'FA-1',
      libelle: 'Achat',
      lignes: [{ compteNumero: '60700000', debit: 100, credit: 0 }],
    },
  ],
  saisieAchats: [],
  saisieEcritures: [],
};

describe('suppression AN (conformité)', () => {
  it('filtrerEcrituresSupprimables exclut les écritures AN', () => {
    const { ids, nbAn } = filtrerEcrituresSupprimables(comptaAvecAn, ['ec-an', 'ec-ach']);
    expect(nbAn).toBe(1);
    expect(ids).toEqual(['ec-ach']);
  });

  it('supprimerEcritures ne supprime pas les écritures AN', () => {
    const { compta: next, removedCount, nbAnBloquees } = supprimerEcritures(comptaAvecAn, [
      'ec-an',
    ]);
    expect(removedCount).toBe(0);
    expect(nbAnBloquees).toBe(1);
    expect(next.ecritures).toHaveLength(2);
    expect(next.ecritures.some((e) => e.id === 'ec-an')).toBe(true);
  });

  it('supprimerEcritures supprime le reste si AN mélangé', () => {
    const { compta: next, removedCount, nbAnBloquees } = supprimerEcritures(comptaAvecAn, [
      'ec-an',
      'ec-ach',
    ]);
    expect(removedCount).toBe(1);
    expect(nbAnBloquees).toBe(1);
    expect(next.ecritures.map((e) => e.id)).toEqual(['ec-an']);
  });

  it('viderToutesLesEcritures conserve les AN', () => {
    const { compta: next, removedCount, nbAnConservees } = viderToutesLesEcritures(comptaAvecAn);
    expect(removedCount).toBe(1);
    expect(nbAnConservees).toBe(1);
    expect(next.ecritures).toHaveLength(1);
    expect(next.ecritures[0].id).toBe('ec-an');
  });

  it('preview signale les AN exclues ou conservées', () => {
    const pSup = previewSupprimerEcritures(comptaAvecAn, ['ec-an', 'ec-ach'], 'EX2025');
    expect(pSup.stats.nbAnExclues).toBe(1);
    expect(pSup.stats.ecritures).toBe(1);

    const pVider = previewViderEcritures(comptaAvecAn, 'EX2025');
    expect(pVider.stats.nbAnConservees).toBe(1);
  });
});

const comptaLettree = {
  ecritures: [
    {
      id: 'ec-let',
      journalId: 'jach',
      journalCode: 'ACH',
      date: '2025-03-10',
      piece: 'FA-L',
      libelle: 'Facture lettrée',
      lignes: [
        { compteNumero: '40100000', debit: 0, credit: 100, lettrage: 'AAA' },
        { compteNumero: '60700000', debit: 100, credit: 0 },
      ],
    },
    {
      id: 'ec-libre',
      journalId: 'jach',
      journalCode: 'ACH',
      date: '2025-03-11',
      piece: 'FA-N',
      libelle: 'Sans lettrage',
      lignes: [{ compteNumero: '60700000', debit: 50, credit: 0 }],
    },
  ],
  saisieAchats: [],
  saisieEcritures: [],
};

describe('suppression écritures lettrées (conformité)', () => {
  it('ecritureEstLettree détecte un code LET', () => {
    expect(ecritureEstLettree(comptaLettree.ecritures[0])).toBe(true);
    expect(ecritureEstLettree(comptaLettree.ecritures[1])).toBe(false);
  });

  it('filtrerEcrituresSupprimables exclut les lettrées', () => {
    const { ids, nbLettrees } = filtrerEcrituresSupprimables(comptaLettree, [
      'ec-let',
      'ec-libre',
    ]);
    expect(nbLettrees).toBe(1);
    expect(ids).toEqual(['ec-libre']);
  });

  it('supprimerEcritures ne supprime pas une écriture lettrée', () => {
    const { compta: next, removedCount, nbLettreesBloquees } = supprimerEcritures(comptaLettree, [
      'ec-let',
    ]);
    expect(removedCount).toBe(0);
    expect(nbLettreesBloquees).toBe(1);
    expect(next.ecritures).toHaveLength(2);
  });

  it('viderToutesLesEcritures conserve les lettrées', () => {
    const { compta: next, removedCount, nbLettreesConservees } =
      viderToutesLesEcritures(comptaLettree);
    expect(removedCount).toBe(1);
    expect(nbLettreesConservees).toBe(1);
    expect(next.ecritures.map((e) => e.id)).toEqual(['ec-let']);
  });

  it('preview signale les lettrées exclues', () => {
    const p = previewSupprimerEcritures(comptaLettree, ['ec-let', 'ec-libre'], 'EX2025');
    expect(p.stats.nbLettreesExclues).toBe(1);
    expect(p.stats.ecritures).toBe(1);
  });
});

describe('decomptabiliserEcritures', () => {
  it('retire du journal et repasse les saisies liées en brouillon', () => {
    const { compta: next, removedCount, achatsReouverts, saisiesReouvertes } =
      decomptabiliserEcritures(compta, ['ec-1', 'ec-2']);
    expect(removedCount).toBe(2);
    expect(next.ecritures).toHaveLength(0);
    expect(achatsReouverts).toBe(1);
    expect(saisiesReouvertes).toBe(1);
    expect(next.saisieAchats.find((l) => l.id === 'l1').statut).toBe('brouillon');
    expect(next.saisieAchats.find((l) => l.id === 'l1').ecritureId).toBeNull();
    expect(next.saisieEcritures.find((s) => s.id === 's1').statut).toBe('brouillon');
  });

  it('ne décomptabilise pas une écriture lettrée', () => {
    const { compta: next, removedCount, nbLettreesBloquees } = decomptabiliserEcritures(
      comptaLettree,
      ['ec-let'],
    );
    expect(removedCount).toBe(0);
    expect(nbLettreesBloquees).toBe(1);
    expect(next.ecritures).toHaveLength(2);
  });
});
