import { describe, expect, it } from 'vitest';
import {
  resolveCompteCatalogueCharge,
  resolveComptePlanParSaisie,
} from '../src/lib/comptabilite/pcgDefaults.js';
import {
  ensureCompteChargeInPlan,
  htDepuisTtc,
  previewEcritureFromAchat,
  syncLigneAchatMontants,
} from '../src/lib/comptabilite/comptabiliteEngine.js';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';

const plan606300 = [
  { id: '1', numero: '60630000', libelle: 'Achats — fournitures d’entretien', classe: '6', actif: true },
  { id: '2', numero: '60700000', libelle: 'Achats de marchandises', classe: '6', actif: true },
];

describe('resolveComptePlanParSaisie', () => {
  it('6063 et 606300 pointent vers le même compte du plan', () => {
    expect(resolveComptePlanParSaisie(plan606300, '606300', { classePrefix: '6' })?.numero).toBe(
      '60630000',
    );
    expect(resolveComptePlanParSaisie(plan606300, '6063', { classePrefix: '6' })?.numero).toBe(
      '60630000',
    );
  });
});

describe('resolveCompteCatalogueCharge', () => {
  it('résout 6063 vers 606300 dans le catalogue PCG', () => {
    expect(resolveCompteCatalogueCharge('606300')).toBe('60630000');
    expect(resolveCompteCatalogueCharge('6063')).toBe('60630000');
  });
});

describe('syncLigneAchatMontants', () => {
  it('calcule le HT à partir du TTC saisi', () => {
    const codesTva = buildCodesTvaDefault();
    const tva20 = codesTva.find((c) => c.code === 'TVA20');
    expect(htDepuisTtc(120, 20)).toBe(100);
    const synced = syncLigneAchatMontants(
      { ttc: 120, codeTvaId: tva20?.id },
      codesTva,
    );
    expect(synced.ht).toBe(100);
    expect(synced.ttc).toBe(120);
  });
});

describe('previewEcritureFromAchat', () => {
  it('affiche une écriture équilibrée quand la ligne est complète', () => {
    const codesTva = buildCodesTvaDefault();
    const tva20 = codesTva.find((c) => c.code === 'TVA20');
    const compta = {
      planComptable: [...plan606300],
      codesTva,
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats', actif: true }],
      journalAchatsId: 'j1',
      parametres: { compteFournisseur: '40100000' },
      auxiliairesTiers: {
        fournisseurs: {
          entries: [
            {
              id: 'f1',
              numero: '401FREE',
              libelle: 'FREE',
              actif: true,
              codeTvaId: tva20?.id,
              compteContrepartie: '60630000',
            },
          ],
        },
        clients: { entries: [] },
      },
    };
    const ligne = {
      id: 'ach-1',
      dateFacture: '2026-05-01',
      fournisseur: 'FREE',
      auxiliaireFournisseurId: 'f1',
      compteFournisseurAux: '401FREE',
      numeroFacture: 'F-100',
      ttc: 120,
      codeTvaId: tva20?.id,
      compteCharge: '60630000',
      libelle: '',
      statut: 'brouillon',
    };
    const r = previewEcritureFromAchat(compta, ligne);
    expect(r.ok).toBe(true);
    expect(r.equilibree).toBe(true);
    expect(r.ecriture.totalDebit).toBe(r.ecriture.totalCredit);
    expect(r.ecriture.lignes).toHaveLength(3);
    expect(r.ecriture.tiersLibelle).toBe('FREE');
  });
});

describe('ensureCompteChargeInPlan', () => {
  it('ne duplique pas un compte déjà présent sous une saisie courte', () => {
    const compta = { planComptable: [...plan606300] };
    const r = ensureCompteChargeInPlan(compta, '6063', 'test');
    expect(r.ok).toBe(true);
    expect(r.created).toBe(false);
    expect(r.compte.numero).toBe('60630000');
    expect(compta.planComptable).toHaveLength(2);
  });
});
