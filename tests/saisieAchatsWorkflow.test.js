import { describe, expect, it } from 'vitest';
import {
  SAISIE_ACHAT_STATUT,
  basculerLigneBrouillardEnBrouillon,
  basculerBrouillardValideVersBrouillon,
  comptabiliserLigneAchat,
  libelleEcritureEffectifAchat,
  previewEcritureFromAchat,
  normalizeSaisieAchatsStatuts,
  normalizeSaisieEcrituresStatuts,
} from '../src/lib/comptabilite/comptabiliteEngine.js';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';

describe('saisieAchatsWorkflow', () => {
  it('normalize migre les anciennes lignes brouillon vers brouillard', () => {
    const compta = {
      saisieAchats: [{ id: 'a1', ht: 10 }],
    };
    normalizeSaisieAchatsStatuts(compta);
    expect(compta.saisieAchats[0].statut).toBe(SAISIE_ACHAT_STATUT.BROUILLARD);
  });

  it('normalize conserve le brouillon après bascule depuis le brouillard', () => {
    const compta = {
      saisieAchats: [{ id: 'a2', statut: SAISIE_ACHAT_STATUT.BROUILLON, ht: 20 }],
      saisieEcritures: [
        {
          id: 's1',
          statut: SAISIE_ACHAT_STATUT.BROUILLON,
          ecriture: { libelle: 'OD test', lignes: [], totalDebit: 0, totalCredit: 0 },
        },
      ],
    };
    normalizeSaisieAchatsStatuts(compta);
    normalizeSaisieEcrituresStatuts(compta);
    expect(compta.saisieAchats[0].statut).toBe(SAISIE_ACHAT_STATUT.BROUILLON);
    expect(compta.saisieEcritures[0].statut).toBe(SAISIE_ACHAT_STATUT.BROUILLON);
  });

  it('basculer puis normalize — le brouillon reste en brouillon', () => {
    const codesTva = buildCodesTvaDefault();
    const tva20 = codesTva.find((c) => c.code === 'TVA20');
    const compta = {
      planComptable: [{ id: 'p1', numero: '606300', libelle: 'Fournitures', classe: '6', actif: true }],
      codesTva,
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats', actif: true }],
      journalAchatsId: 'j1',
      parametres: { compteFournisseur: '401000' },
      auxiliairesTiers: {
        fournisseurs: {
          entries: [
            {
              id: 'f1',
              numero: '401FREE',
              libelle: 'FREE',
              actif: true,
              codeTvaId: tva20?.id,
              compteContrepartie: '606300',
            },
          ],
        },
      },
      saisieAchats: [
        {
          id: 'ach-1',
          statut: SAISIE_ACHAT_STATUT.BROUILLARD,
          dateFacture: '2025-03-01',
          fournisseur: 'FREE',
          auxiliaireFournisseurId: 'f1',
          compteFournisseurAux: '401FREE',
          ttc: 120,
          codeTvaId: tva20?.id,
          compteCharge: '606300',
        },
      ],
    };
    const bascule = basculerBrouillardValideVersBrouillon(compta);
    expect(bascule.count).toBe(1);
    normalizeSaisieAchatsStatuts(bascule.compta);
    expect(bascule.compta.saisieAchats[0].statut).toBe(SAISIE_ACHAT_STATUT.BROUILLON);
  });

  it('bascule brouillard → brouillon si ligne complète', () => {
    const codesTva = buildCodesTvaDefault();
    const tva20 = codesTva.find((c) => c.code === 'TVA20');
    const compta = {
      planComptable: [{ id: 'p1', numero: '606300', libelle: 'Fournitures', classe: '6', actif: true }],
      codesTva,
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats', actif: true }],
      journalAchatsId: 'j1',
      parametres: { compteFournisseur: '401000' },
      auxiliairesTiers: {
        fournisseurs: {
          entries: [
            {
              id: 'f1',
              numero: '401FREE',
              libelle: 'FREE',
              actif: true,
              codeTvaId: tva20?.id,
              compteContrepartie: '606300',
            },
          ],
        },
        clients: { entries: [] },
      },
      saisieAchats: [
        {
          id: 'ach-1',
          statut: SAISIE_ACHAT_STATUT.BROUILLARD,
          dateFacture: '2026-05-01',
          fournisseur: 'FREE',
          auxiliaireFournisseurId: 'f1',
          compteFournisseurAux: '401FREE',
          numeroFacture: 'F-1',
          ttc: 120,
          codeTvaId: tva20?.id,
          compteCharge: '606300',
        },
      ],
      ecritures: [],
    };
    const r = basculerLigneBrouillardEnBrouillon(compta, 'ach-1');
    expect(r.ok).toBe(true);
    expect(r.compta.saisieAchats[0].statut).toBe(SAISIE_ACHAT_STATUT.BROUILLON);
    expect(r.compta.saisieAchats[0].ht).toBe(100);
  });

  it('même compte de charge et même fournisseur — chaque ligne conserve son code TVA', () => {
    const codesTva = buildCodesTvaDefault();
    const tva20 = codesTva.find((c) => c.code === 'TVA20');
    const tva10 = codesTva.find((c) => c.code === 'TVA10');
    const comptaBase = {
      planComptable: [{ id: 'p1', numero: '606300', libelle: 'Fournitures', classe: '6', actif: true }],
      codesTva,
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats', actif: true }],
      journalAchatsId: 'j1',
      parametres: { compteFournisseur: '401000' },
      auxiliairesTiers: {
        fournisseurs: {
          entries: [
            {
              id: 'f1',
              numero: '401FREE',
              libelle: 'FREE',
              actif: true,
              codeTvaId: tva20?.id,
              compteContrepartie: '606300',
            },
          ],
        },
        clients: { entries: [] },
      },
      ecritures: [],
    };
    const ligne20 = {
      id: 'ach-20',
      statut: SAISIE_ACHAT_STATUT.BROUILLARD,
      dateFacture: '2026-05-01',
      fournisseur: 'FREE',
      auxiliaireFournisseurId: 'f1',
      compteFournisseurAux: '401FREE',
      ttc: 120,
      codeTvaId: tva20?.id,
      compteCharge: '606300',
    };
    const ligne10 = {
      id: 'ach-10',
      statut: SAISIE_ACHAT_STATUT.BROUILLARD,
      dateFacture: '2026-05-02',
      fournisseur: 'FREE',
      auxiliaireFournisseurId: 'f1',
      compteFournisseurAux: '401FREE',
      ttc: 110,
      codeTvaId: tva10?.id,
      compteCharge: '606300',
    };
    const compta = { ...comptaBase, saisieAchats: [ligne20, ligne10] };

    const bascule = basculerBrouillardValideVersBrouillon(compta);
    expect(bascule.count).toBe(2);
    expect(bascule.compta.saisieAchats[0].codeTvaId).toBe(tva20?.id);
    expect(bascule.compta.saisieAchats[0].ht).toBe(100);
    expect(bascule.compta.saisieAchats[1].codeTvaId).toBe(tva10?.id);
    expect(bascule.compta.saisieAchats[1].ht).toBe(100);

    const preview10 = previewEcritureFromAchat(bascule.compta, bascule.compta.saisieAchats[1]);
    expect(preview10.ok).toBe(true);
    expect(preview10.ecriture.lignes.some((l) => l.libelle.includes('10 %'))).toBe(true);

    const comptaResult = comptabiliserLigneAchat(bascule.compta, 'ach-10');
    const tvaLigne = comptaResult.ecriture.lignes.find((l) => l.libelle.includes('TVA'));
    expect(tvaLigne?.libelle).toContain('10 %');
  });

  it('libellé écriture reprend le libellé tiers si champ vide', () => {
    const codesTva = buildCodesTvaDefault();
    const tva20 = codesTva.find((c) => c.code === 'TVA20');
    const ligne = {
      id: 'ach-2',
      dateFacture: '2026-05-01',
      fournisseur: 'EDF',
      numeroFacture: 'F-99',
      ttc: 120,
      codeTvaId: tva20?.id,
      compteCharge: '606300',
      compteFournisseurAux: '401EDF',
      libelle: '',
    };
    expect(libelleEcritureEffectifAchat(ligne)).toBe('EDF');
    const compta = {
      planComptable: [{ id: 'p1', numero: '606300', libelle: 'Fournitures', classe: '6', actif: true }],
      codesTva,
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats', actif: true }],
      journalAchatsId: 'j1',
      parametres: { compteFournisseur: '401000' },
      auxiliairesTiers: {
        fournisseurs: {
          entries: [
            {
              id: 'f-edf',
              numero: '401EDF',
              nomTiers: 'EDF',
              libelle: 'EDF',
              actif: true,
              codeTvaId: tva20?.id,
              compteContrepartie: '606300',
            },
          ],
        },
        clients: { entries: [] },
      },
      saisieAchats: [],
      ecritures: [],
    };
    const preview = previewEcritureFromAchat(compta, ligne);
    expect(preview.ok).toBe(true);
    expect(preview.ecriture.libelle).toBe('EDF');
    expect(preview.ecriture.lignes[0].libelle).toBe('EDF');
  });
});
