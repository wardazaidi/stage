import { describe, expect, it } from 'vitest';
import {
  appliquerRegularisationTva,
  buildSoldesPeriodeControleTva,
  runControleTva,
  tvaDepuisTtc,
} from '../src/lib/comptabilite/controleTva.js';
import {
  appliquerCorrectionsPlanPcgMixte,
  buildJournauxDefault,
  transfertEcrituresVersComptePlan,
} from '../src/lib/comptabilite/comptabiliteEngine.js';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';
import { ASSIETTE_TVA, REGIME_TVA } from '../src/lib/comptabilite/fiscalTvaAssiette.js';

function planComptableTvaTest() {
  return [
    { id: 'p707', numero: '707000', libelle: 'Ventes de marchandises', classe: '7', type: 'produit', actif: true },
    { id: 'p411', numero: '411000', libelle: 'Clients', classe: '4', type: 'actif', actif: true },
    { id: 'p418', numero: '418100', libelle: 'Factures à établir', classe: '4', type: 'actif', actif: true },
    { id: 'p4457', numero: '445710', libelle: 'TVA collectée', classe: '4', type: 'passif', actif: true },
  ];
}

function comptaAvecEcriture(lignes, date = '2026-06-15') {
  const journaux = buildJournauxDefault();
  const jVte = journaux.find((j) => j.code === 'VTE') || journaux[0];
  return {
    codesTva: buildCodesTvaDefault(),
    journaux,
    planComptable: planComptableTvaTest(),
    ecritures: [
      {
        id: 'ecr1',
        journalId: jVte.id,
        date,
        piece: 'VTE-001',
        libelle: 'Test',
        lignes,
      },
    ],
  };
}

describe('controleTva', () => {
  it('tvaDepuisTtc extrait la TVA 20 %', () => {
    expect(tvaDepuisTtc(120, 20)).toBe(20);
    expect(tvaDepuisTtc(100, 20)).toBeCloseTo(16.67, 1);
  });

  it('facturation : écart CA vs TVA collectée', () => {
    const compta = comptaAvecEcriture([
      { compteNumero: '707000', libelle: 'Vente', debit: 0, credit: 1000 },
      { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 150 },
    ]);
    const r = runControleTva(compta, {
      regimeTVA: REGIME_TVA.REEL_MENSUEL,
      assietteTVA: ASSIETTE_TVA.FACTURATION,
    });
    expect(r.applicable).toBe(true);
    const ctrl = r.controles.find((c) => c.id === 'facturation-ca-tva');
    expect(ctrl).toBeTruthy();
    expect(ctrl.assietteFiscale).toBe(true);
    expect(ctrl.ecart).toBe(-50);
    expect(ctrl.calculDetail?.length).toBeGreaterThan(3);
    expect(ctrl.calculDetail.some((e) => e.highlight)).toBe(true);
    expect(r.regularisationsProposees.length).toBeGreaterThan(0);
    const ctrlEnc = r.controles.find((c) => c.id === 'encaissement-paiements-tva');
    expect(ctrlEnc).toBeTruthy();
    expect(ctrlEnc.assietteFiscale).toBe(false);
  });

  it('encaissement : contrôle sur paiements 411', () => {
    const compta = comptaAvecEcriture([
      { compteNumero: '411000', libelle: 'Encaissement', debit: 1200, credit: 0 },
      { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 180 },
    ]);
    const r = runControleTva(compta, {
      regimeTVA: REGIME_TVA.REEL_MENSUEL,
      assietteTVA: ASSIETTE_TVA.ENCAISSEMENT,
    });
    const ctrl = r.controles.find((c) => c.id === 'encaissement-paiements-tva');
    expect(ctrl).toBeTruthy();
    expect(ctrl.assietteFiscale).toBe(true);
    expect(ctrl.attendu).toBe(200);
    expect(ctrl.ecart).toBe(-20);
    const ctrlFact = r.controles.find((c) => c.id === 'facturation-ca-tva');
    expect(ctrlFact).toBeTruthy();
    expect(ctrlFact.assietteFiscale).toBe(false);
  });

  it('encaissement : intègre les comptes 418 (FAE) dans la base TTC', () => {
    const compta = comptaAvecEcriture([
      { compteNumero: '418100', libelle: 'FAE client', debit: 1200, credit: 0 },
      { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 200 },
    ]);
    const r = runControleTva(compta, {
      regimeTVA: REGIME_TVA.REEL_MENSUEL,
      assietteTVA: ASSIETTE_TVA.ENCAISSEMENT,
    });
    const ctrl = r.controles.find((c) => c.id === 'encaissement-paiements-tva');
    expect(ctrl).toBeTruthy();
    expect(r.indicateurs.clients418DebitTtc).toBe(1200);
    expect(r.indicateurs.encaissementsClientsElargisTtc).toBe(1200);
    expect(ctrl.attendu).toBe(200);
  });

  it('encaissement : base TTC via soldes début/fin 411', () => {
    const journaux = buildJournauxDefault();
    const compta = {
      codesTva: buildCodesTvaDefault(),
      journaux,
      planComptable: planComptableTvaTest(),
      ecritures: [
        {
          id: 'e0',
          journalId: journaux[0].id,
          date: '2026-05-31',
          piece: 'OUV',
          libelle: 'Report créances',
          lignes: [
            { compteNumero: '411000', libelle: 'Client', debit: 600, credit: 0 },
          ],
        },
        {
          id: 'e1',
          journalId: journaux[0].id,
          date: '2026-06-10',
          piece: 'FAC',
          libelle: 'Facture',
          lignes: [
            { compteNumero: '411000', libelle: 'Client', debit: 0, credit: 1200 },
            { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 200 },
          ],
        },
        {
          id: 'e2',
          journalId: journaux[0].id,
          date: '2026-06-20',
          piece: 'REG',
          libelle: 'Encaissement',
          lignes: [
            { compteNumero: '411000', libelle: 'Client', debit: 1200, credit: 0 },
            { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 200 },
          ],
        },
      ],
    };
    const r = runControleTva(
      compta,
      { regimeTVA: REGIME_TVA.REEL_MENSUEL, assietteTVA: ASSIETTE_TVA.ENCAISSEMENT },
      {
        periodeId: '2026-06',
        exercice: { dateDebut: '2026-01-01', dateFin: '2026-12-31' },
      },
    );
    expect(r.indicateurs.enc411ParSoldes).toBe(1200);
    expect(r.indicateurs.solde411DebutNet).toBe(600);
    const ctrl = r.controles.find((c) => c.id === 'encaissement-paiements-tva');
    expect(ctrl?.attendu).toBe(200);
  });

  it('soldes début et fin sur la période', () => {
    const journaux = buildJournauxDefault();
    const compta = {
      codesTva: buildCodesTvaDefault(),
      journaux,
      planComptable: planComptableTvaTest(),
      ecritures: [
        {
          id: 'e0',
          journalId: journaux[0].id,
          date: '2026-05-31',
          piece: 'OUV',
          libelle: 'Report',
          lignes: [
            { compteNumero: '411000', libelle: 'Client', debit: 500, credit: 0 },
            { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 100 },
          ],
        },
        {
          id: 'e1',
          journalId: journaux[0].id,
          date: '2026-06-10',
          piece: 'V1',
          libelle: 'Vente',
          lignes: [
            { compteNumero: '411000', libelle: 'Client', debit: 0, credit: 240 },
            { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 40 },
          ],
        },
      ],
    };
    const r = runControleTva(
      compta,
      { regimeTVA: REGIME_TVA.REEL_MENSUEL, assietteTVA: ASSIETTE_TVA.FACTURATION },
      {
        periodeId: '2026-06',
        exercice: { dateDebut: '2026-01-01', dateFin: '2026-12-31' },
      },
    );
    const s411 = r.soldesPeriode.lignes.find((l) => l.id === '411');
    expect(s411?.soldeDebut).toBe(500);
    expect(s411?.soldeDebutSens).toBe('D');
    expect(s411?.soldeFin).toBe(260);
    expect(s411?.soldeFinSens).toBe('D');
    const s4457 = r.soldesPeriode.lignes.find((l) => l.id === '4457');
    expect(s4457?.soldeDebut).toBe(100);
    expect(s4457?.soldeFin).toBe(140);
  });

  it('bloque le contrôle si compte hors plan PCG', () => {
    const compta = comptaAvecEcriture([
      { compteNumero: '999999', libelle: 'Compte inconnu', debit: 0, credit: 1000 },
      { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 200 },
    ]);
    const r = runControleTva(compta, {
      regimeTVA: REGIME_TVA.REEL_MENSUEL,
      assietteTVA: ASSIETTE_TVA.FACTURATION,
    });
    expect(r.applicable).toBe(false);
    expect(r.comptesHorsPlan?.length).toBe(1);
    expect(r.comptesHorsPlan[0].numero).toBe('99999900');
    expect(r.message).toMatch(/plan PCG/i);
  });

  it('appliquerCorrectionsPlanPcgMixte : transfert puis contrôle TVA', () => {
    const journaux = buildJournauxDefault();
    const compta = {
      codesTva: buildCodesTvaDefault(),
      journaux,
      planComptable: planComptableTvaTest(),
      ecritures: [
        {
          id: 'e1',
          journalId: journaux[0].id,
          date: '2026-06-01',
          piece: 'V1',
          libelle: 'Vente',
          lignes: [
            { compteNumero: '707999', libelle: 'Hors plan', debit: 0, credit: 1000 },
            { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 200 },
          ],
        },
      ],
    };
    const r = appliquerCorrectionsPlanPcgMixte(compta, {
      transferts: [{ sourceNumero: '707999', compteNumero: '707000' }],
      corrections: [],
    });
    expect(r.fixed).toBe(1);
    expect(r.compta.ecritures[0].lignes[0].compteNumero).toBe('70700000');
    const ctrl = runControleTva(r.compta, {
      regimeTVA: REGIME_TVA.REEL_MENSUEL,
      assietteTVA: ASSIETTE_TVA.FACTURATION,
    });
    expect(ctrl.applicable).toBe(true);
  });

  it('transfertEcrituresVersComptePlan bascule vers compte existant', () => {
    const journaux = buildJournauxDefault();
    const compta = {
      codesTva: buildCodesTvaDefault(),
      journaux,
      planComptable: planComptableTvaTest(),
      ecritures: [
        {
          id: 'e1',
          journalId: journaux[0].id,
          date: '2026-06-01',
          piece: 'V1',
          libelle: 'Vente',
          lignes: [
            { compteNumero: '707999', libelle: 'Hors plan', debit: 0, credit: 1000 },
            { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 200 },
          ],
        },
      ],
    };
    const r = transfertEcrituresVersComptePlan(compta, [
      { sourceNumero: '707999', compteNumero: '707000' },
    ]);
    expect(r.fixed).toBe(1);
    expect(r.errors).toHaveLength(0);
    expect(r.compta.ecritures[0].lignes[0].compteNumero).toBe('70700000');
    expect(r.compta.ecritures[0].lignes[0].libelle).toBe('Ventes de marchandises');
    const ctrl = runControleTva(r.compta, {
      regimeTVA: REGIME_TVA.REEL_MENSUEL,
      assietteTVA: ASSIETTE_TVA.FACTURATION,
    });
    expect(ctrl.applicable).toBe(true);
  });

  it('transfertEcrituresVersComptePlan refuse un préfixe différent (2 chiffres)', () => {
    const journaux = buildJournauxDefault();
    const compta = {
      codesTva: buildCodesTvaDefault(),
      journaux,
      planComptable: planComptableTvaTest(),
      ecritures: [
        {
          id: 'e1',
          journalId: journaux[0].id,
          date: '2026-06-01',
          piece: 'V1',
          libelle: 'Vente',
          lignes: [{ compteNumero: '799999', libelle: 'Hors plan', debit: 0, credit: 100 }],
        },
      ],
    };
    const r = transfertEcrituresVersComptePlan(compta, [
      { sourceNumero: '799999', compteNumero: '707000' },
    ]);
    expect(r.fixed).toBe(0);
    expect(r.errors[0]).toMatch(/préfixe/i);
  });

  it('transfertEcrituresVersComptePlan refuse compte absent du plan', () => {
    const compta = comptaAvecEcriture([
      { compteNumero: '999999', libelle: 'Hors plan', debit: 0, credit: 100 },
    ]);
    const r = transfertEcrituresVersComptePlan(compta, [
      { sourceNumero: '999999', compteNumero: '888888' },
    ]);
    expect(r.fixed).toBe(0);
    expect(r.errors[0]).toMatch(/absent du plan PCG/i);
  });

  it('appliquerRegularisationTva ajoute une OD', () => {
    const compta = comptaAvecEcriture([
      { compteNumero: '707000', libelle: 'Vente', debit: 0, credit: 1000 },
      { compteNumero: '445710', libelle: 'TVA', debit: 0, credit: 100 },
    ]);
    const r = runControleTva(compta, {
      regimeTVA: REGIME_TVA.REEL_MENSUEL,
      assietteTVA: ASSIETTE_TVA.FACTURATION,
    });
    const prop = r.regularisationsProposees[0];
    const applied = appliquerRegularisationTva(compta, prop);
    expect(applied.ok).toBe(true);
    expect(applied.compta.ecritures.length).toBe(1);
    expect(applied.enBrouillard).toBe(true);
    expect((applied.compta.saisieEcritures || []).length).toBe(1);
    expect(applied.compta.saisieEcritures[0].statut).toBe('brouillard');
    expect(applied.ecriture.source).toBe('controle-tva');
  });
});
