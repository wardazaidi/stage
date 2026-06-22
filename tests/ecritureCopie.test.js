import { describe, expect, it } from 'vitest';
import {
  dupliquerEcritureVersBrouillard,
  extournerEcritureVersBrouillard,
  inverserEcritureDraft,
  inverserLignesEcriture,
  preparerEcritureCopie,
} from '../src/lib/comptabilite/ecritureCopie.js';
import { emptyComptabilite } from '../src/lib/comptabilite/comptabiliteTypes.js';

const comptaOd = {
  ...emptyComptabilite(),
  journaux: [{ id: 'j-od', code: 'OD', libelle: 'Opérations diverses', actif: true }],
  ecritures: [
    {
      id: 'ecr-src',
      journalId: 'j-od',
      journalCode: 'OD',
      date: '2025-03-15',
      piece: 'OD-100',
      libelle: 'Test copie',
      lignes: [
        { compteNumero: '607000', libelle: 'Achat', debit: 100, credit: 0, lettrage: 'AA' },
        { compteNumero: '401000', libelle: 'Fournisseur', debit: 0, credit: 100 },
      ],
      totalDebit: 100,
      totalCredit: 100,
    },
  ],
};

describe('ecritureCopie', () => {
  it('inverserLignesEcriture échange débit et crédit', () => {
    const out = inverserLignesEcriture([
      { compteNumero: '607', debit: 50, credit: 0, lettrage: 'X' },
      { compteNumero: '401', debit: 0, credit: 50 },
    ]);
    expect(out[0].debit).toBe(0);
    expect(out[0].credit).toBe(50);
    expect(out[0].lettrage).toBe('');
    expect(out[1].debit).toBe(50);
    expect(out[1].credit).toBe(0);
  });

  it('preparerEcritureCopie change date et retire lettrage', () => {
    const ec = preparerEcritureCopie(comptaOd.ecritures[0], { date: '2025-06-01' });
    expect(ec.id).not.toBe('ecr-src');
    expect(ec.date).toBe('2025-06-01');
    expect(ec.piece).toBe('OD-100-COPIE');
    expect(ec.lignes.every((ln) => !ln.lettrage)).toBe(true);
  });

  it('dupliquerEcritureVersBrouillard ajoute au brouillard équilibré', () => {
    const r = dupliquerEcritureVersBrouillard(comptaOd, 'ecr-src', '2025-06-10');
    expect(r.ok).toBe(true);
    expect(r.compta.saisieEcritures).toHaveLength(1);
    expect(r.compta.saisieEcritures[0].statut).toBe('brouillard');
    expect(r.compta.saisieEcritures[0].ecriture.date).toBe('2025-06-10');
    expect(r.compta.saisieEcritures[0].ecriture.totalDebit).toBe(100);
  });

  it('extournerEcritureVersBrouillard inverse les montants', () => {
    const r = extournerEcritureVersBrouillard(comptaOd, 'ecr-src', '2025-06-11');
    expect(r.ok).toBe(true);
    const ln607 = r.ecriture.lignes.find((l) => l.compteNumero === '607000');
    expect(ln607.debit).toBe(0);
    expect(ln607.credit).toBe(100);
    expect(r.ecriture.libelle).toContain('Extourne');
  });

  it('inverserEcritureDraft conserve l’équilibre OD', () => {
    const ec = inverserEcritureDraft(comptaOd.ecritures[0], comptaOd);
    expect(ec.totalDebit).toBe(ec.totalCredit);
    expect(ec.totalDebit).toBe(100);
  });
});
