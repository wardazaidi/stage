import { describe, expect, it } from 'vitest';
import {
  buildCalculRapprochement,
  buildHtmlEtatRapprochement,
  calculSiComptaToutPointe,
  ecrituresComptaPointeesRapprochement,
  totauxMouvementsComptaRapprochement,
  compteEligibleRapprochementBancaire,
  ecritureMouvementModifiable,
  ensureSessionRapprochement,
  getSessionRapprochement,
  indexPointagesRapprochementGrandLivre,
  isCompteBanque512,
  modifierLigneMouvementCompta,
  appliquerFinalisationAutoSession,
  appliquerVentilationEcriture,
  buildVentilationDraft,
  moisPrecedent,
  moisRapprochementRequis,
  moisSuivant,
  mouvementComptaKey,
  mouvementEstPointeRapprochement,
  mouvementsComptaPourRapprochementMois,
  peutAccederMoisRapprochement,
  rapprochementMoisCloture,
  sessionMoisClotureGed,
  dernierMoisRapprochementArchiveGed,
  peutDeverrouillerRapprochementGed,
  peutSupprimerDocumentGedRapprochement,
  indexDocumentsGedRapprochementVerrouilles,
  soldeComptaFinMois,
  upsertSessionRapprochement,
} from '../src/lib/comptabilite/rapprochementBancaire.js';

const comptaDemo = {
  planComptable: [{ numero: '512000', libelle: 'Banque', classe: '5' }],
  journaux: [{ id: 'j1', code: 'BQ', libelle: 'Banque' }],
  ecritures: [
    {
      id: 'ec1',
      journalId: 'j1',
      date: '2025-05-10',
      piece: 'VIR1',
      libelle: 'Encaissement',
      lignes: [
        { compteNumero: '512000', libelle: 'Client', debit: 1000, credit: 0 },
        { compteNumero: '411000', libelle: 'Client', debit: 0, credit: 1000 },
      ],
    },
    {
      id: 'ec2',
      journalId: 'j1',
      date: '2025-06-02',
      piece: 'VIR2',
      libelle: 'Juin',
      lignes: [{ compteNumero: '512000', libelle: 'Fournisseur', debit: 0, credit: 200 }],
    },
  ],
  rapprochementsBancaires: [],
};

describe('rapprochementBancaire', () => {
  it('isCompteBanque512', () => {
    expect(isCompteBanque512('512000')).toBe(true);
    expect(isCompteBanque512('51200000')).toBe(true);
    expect(isCompteBanque512('531000')).toBe(false);
    expect(isCompteBanque512('401000')).toBe(false);
  });

  it('soldeComptaFinMois', () => {
    expect(soldeComptaFinMois(comptaDemo, '512000', '2025-05')).toBe(1000);
    expect(soldeComptaFinMois(comptaDemo, '512000', '2025-06')).toBe(800);
  });

  it('sessionMoisClotureGed', () => {
    const s = ensureSessionRapprochement(comptaDemo, '512000', '2025-05');
    expect(sessionMoisClotureGed(s)).toBe(false);
    expect(sessionMoisClotureGed({ ...s, gedDocumentId: 1, gedArchiveAt: 'x' })).toBe(true);
  });

  it('peutAccederMois bloque si mai non archivé', () => {
    const periode = { min: '2025-05-01', max: '2025-12-31' };
    const r = peutAccederMoisRapprochement(comptaDemo, '512000', '2025-06', periode);
    expect(r.ok).toBe(false);
    expect(r.bloqueParYm).toBe('2025-05');
  });

  it('indexDocumentsGedRapprochementVerrouilles — suppression GED bloquée', () => {
    const arch = (ym, id) => ({
      ...ensureSessionRapprochement(comptaDemo, '512000', ym),
      gedDocumentId: id,
      gedArchiveAt: `${ym}-01T12:00:00Z`,
    });
    let compta = upsertSessionRapprochement(comptaDemo, arch('2025-05', 10));
    compta = upsertSessionRapprochement(compta, arch('2025-06', 20));
    const idx = indexDocumentsGedRapprochementVerrouilles(compta);
    expect(idx.has(10)).toBe(true);
    expect(idx.has(20)).toBe(true);
    expect(peutSupprimerDocumentGedRapprochement(compta, 20).ok).toBe(false);
    expect(peutSupprimerDocumentGedRapprochement(compta, 99).ok).toBe(true);
    expect(peutDeverrouillerRapprochementGed(compta, '512000', '2025-05').ok).toBe(false);
    expect(peutDeverrouillerRapprochementGed(compta, '512000', '2025-06').ok).toBe(true);
  });

  it('peutAccederMois ok si mai archivé GED', () => {
    const periode = { min: '2025-05-01', max: '2025-12-31' };
    let compta = upsertSessionRapprochement(comptaDemo, {
      ...ensureSessionRapprochement(comptaDemo, '512000', '2025-05'),
      gedDocumentId: 42,
      gedArchiveAt: '2025-05-31T12:00:00Z',
    });
    expect(rapprochementMoisCloture(compta, '512000', '2025-05')).toBe(true);
    const r = peutAccederMoisRapprochement(compta, '512000', '2025-06', periode);
    expect(r.ok).toBe(true);
  });

  it('appliquerFinalisationAutoSession — compta et releve', () => {
    const mv = [{ ecritureId: 'ec1', ligneIndex: 0, debit: 100, credit: 0 }];
    const session = {
      pointages: {},
      pointagesBanque: {},
      lignesBanque: [{ id: 'lb1', debit: 0, credit: 50 }],
    };
    const next = appliquerFinalisationAutoSession(session, mv, {
      compta: true,
      releve: true,
    });
    expect(next.pointages['ec1:0']).toBe(true);
    expect(next.pointagesBanque.lb1).toBe(true);
  });

  it('totaux et écart si compta tout pointé', () => {
    const mv = [
      { ecritureId: 'ec1', ligneIndex: 0, debit: 1000, credit: 0 },
      { ecritureId: 'ec2', ligneIndex: 0, debit: 0, credit: 200 },
    ];
    expect(totauxMouvementsComptaRapprochement(mv)).toEqual({
      totalDebit: 1000,
      totalCredit: 200,
      net: 800,
    });
    const session = {
      pointages: {},
      pointagesBanque: {},
      lignesBanque: [{ id: 'lb1', debit: 0, credit: 50 }],
      soldeReleveFin: 750,
    };
    const calc = buildCalculRapprochement(session, mv, 800);
    const siTout = calculSiComptaToutPointe(calc);
    expect(siTout.soldeCalculeReleve).toBe(750);
    expect(siTout.ecart).toBe(0);
    expect(siTout.equilibre).toBe(true);
  });

  it('annexe — écritures pointées dans calcul et HTML', () => {
    const mv = [
      {
        ecritureId: 'ec1',
        ligneIndex: 0,
        date: '2025-05-10',
        journalCode: 'BQ',
        piece: 'VIR1',
        libelleLigne: 'Encaissement',
        debit: 1000,
        credit: 0,
      },
      {
        ecritureId: 'ec2',
        ligneIndex: 0,
        date: '2025-05-12',
        journalCode: 'BQ',
        piece: 'CHQ',
        libelleLigne: 'Règlement',
        debit: 0,
        credit: 200,
      },
    ];
    const session = {
      pointages: { 'ec1:0': 'lb1', 'ec2:0': true },
      pointagesBanque: { lb1: 'ec1:0' },
      lignesBanque: [
        {
          id: 'lb1',
          date: '2025-05-10',
          libelle: 'VIR client',
          reference: 'REF1',
          debit: 1000,
          credit: 0,
        },
      ],
      soldeReleveFin: 800,
    };
    const calc = buildCalculRapprochement(session, mv, 1000);
    expect(calc.pointeesCompta).toHaveLength(2);
    expect(calc.nonPointesCompta).toHaveLength(0);
    expect(calc.totauxPointeesCompta.totalDebit).toBe(1000);
    expect(calc.totauxPointeesCompta.totalCredit).toBe(200);
    const pt = ecrituresComptaPointeesRapprochement(session, mv);
    expect(pt[0].liaisonReleve).toContain('VIR client');
    expect(pt[1].liaisonReleve).toContain('sans ligne relevé');
    const html = buildHtmlEtatRapprochement({
      compteNumero: '512000',
      periodeYm: '2025-05',
      calcul: calc,
      session,
    });
    expect(html).toContain('Annexe — Écritures comptables pointées');
    expect(html).toContain('Encaissement');
    expect(html).toContain('Règlement');
    expect(html).toContain('VIR client');
  });

  it('buildCalculRapprochement écart', () => {
    const session = {
      pointages: { 'ec1:0': true },
      pointagesBanque: {},
      lignesBanque: [],
      soldeReleveFin: 1000,
    };
    const mv = [
      {
        ecritureId: 'ec1',
        ligneIndex: 0,
        date: '2025-05-10',
        debit: 1000,
        credit: 0,
      },
    ];
    const calc = buildCalculRapprochement(session, mv, 1000);
    expect(calc.equilibre).toBe(true);
    expect(calc.ecart).toBe(0);
  });

  it('moisPrecedent / moisSuivant', () => {
    expect(moisPrecedent('2025-01')).toBe('2024-12');
    expect(moisSuivant('2025-12')).toBe('2026-01');
  });

  it('mouvementComptaKey', () => {
    expect(mouvementComptaKey({ ecritureId: 'a', ligneIndex: 1 })).toBe('a:1');
  });

  it('mouvementsComptaPourRapprochementMois inclut reports non pointés', () => {
    const periode = { min: '2025-05-01', max: '2025-12-31' };
    const juin = mouvementsComptaPourRapprochementMois(comptaDemo, '512000', '2025-06', periode);
    expect(juin.some((m) => !m.rapportMoisPrecedent && m.date === '2025-06-02')).toBe(true);
    const reports = juin.filter((m) => m.rapportMoisPrecedent);
    expect(reports.length).toBe(1);
    expect(reports[0].date).toBe('2025-05-10');
    let comptaPointe = upsertSessionRapprochement(comptaDemo, {
      ...ensureSessionRapprochement(comptaDemo, '512000', '2025-05'),
      pointages: { 'ec1:0': true },
    });
    expect(mouvementEstPointeRapprochement(comptaPointe, '512000', 'ec1:0')).toBe(true);
    const juin2 = mouvementsComptaPourRapprochementMois(comptaPointe, '512000', '2025-06', periode);
    expect(juin2.filter((m) => m.rapportMoisPrecedent).length).toBe(0);
  });

  it('appliquerVentilationEcriture répartit sur deux comptes', () => {
    const m = { ecritureId: 'ec1', ligneIndex: 0 };
    const draft = buildVentilationDraft(comptaDemo, m, '512000');
    expect(draft.lignesVentilation.length).toBeGreaterThan(0);
    const vent = [
      { id: 'v1', compteNumero: '401000', libelle: 'Fournisseur A', debit: 0, credit: 600 },
      { id: 'v2', compteNumero: '607000', libelle: 'Achats', debit: 0, credit: 400 },
    ];
    const r = appliquerVentilationEcriture(comptaDemo, 'ec1', '512000', vent);
    expect(r.ok).toBe(true);
    expect(r.compta.ecritures[0].lignes).toHaveLength(3);
    expect(r.compta.ecritures[0].totalDebit).toBe(r.compta.ecritures[0].totalCredit);
  });

  it('modifierLigneMouvementCompta met à jour la ligne 512', () => {
    const m = {
      ecritureId: 'ec1',
      ligneIndex: 0,
      date: '2025-05-10',
      debit: 1000,
      credit: 0,
    };
    const r = modifierLigneMouvementCompta(comptaDemo, m, 'libelle', 'Virement client corrigé');
    expect(r.ok).toBe(true);
    expect(r.compta.ecritures[0].lignes[0].libelle).toBe('Virement client corrigé');
  });

  it('écriture lettrée non modifiable', () => {
    const comptaLettree = JSON.parse(JSON.stringify(comptaDemo));
    comptaLettree.ecritures[0].lignes[0].lettrage = 'AAA';
    expect(ecritureMouvementModifiable(comptaLettree, 'ec1').modifiable).toBe(false);
  });

  it('seuls les comptes 512 mouvementés sont éligibles', () => {
    expect(compteEligibleRapprochementBancaire(comptaDemo, '531000')).toBe(false);
    expect(compteEligibleRapprochementBancaire(comptaDemo, '512000')).toBe(true);
    const avecCaisse = {
      ...comptaDemo,
      ecritures: [
        ...comptaDemo.ecritures,
        {
          id: 'ec3',
          journalId: 'j1',
          date: '2025-05-15',
          lignes: [{ compteNumero: '531000', debit: 50, credit: 0 }],
        },
      ],
    };
    expect(compteEligibleRapprochementBancaire(avecCaisse, '531000')).toBe(false);
  });

  it('indexPointagesRapprochementGrandLivre — P + date fin de mois', () => {
    const key = mouvementComptaKey({
      ecritureId: 'ec1',
      ligneIndex: 0,
    });
    let compta = upsertSessionRapprochement(comptaDemo, {
      ...ensureSessionRapprochement(comptaDemo, '512000', '2025-12'),
      pointages: { [key]: true },
      dateReleve: '2025-12-31',
    });
    const idx = indexPointagesRapprochementGrandLivre(compta, '512000');
    expect(idx.get(key)).toEqual({ dateYmd: '2025-12-31', periodeYm: '2025-12' });
  });

  it('mois sans mouvement — rapprochement non requis même avec session', () => {
    let compta = upsertSessionRapprochement(comptaDemo, {
      ...ensureSessionRapprochement(comptaDemo, '512000', '2025-07'),
      soldeReleveFin: 500,
      lignesBanque: [{ id: 'rbq1', date: '2025-07-01', libelle: 'test', debit: 0, credit: 0 }],
    });
    expect(moisRapprochementRequis(compta, '512000', '2025-07')).toBe(false);
    expect(rapprochementMoisCloture(compta, '512000', '2025-07')).toBe(true);
    const periode = { min: '2025-05-01', max: '2025-12-31' };
    const r = peutAccederMoisRapprochement(compta, '512000', '2025-07', periode);
    expect(r.ok).toBe(false);
    expect(r.bloqueParYm).toBe('2025-05');
  });
});
