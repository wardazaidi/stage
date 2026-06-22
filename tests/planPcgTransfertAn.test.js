import { describe, expect, it } from 'vitest';
import {
  appliquerCorrectionsPlanPcg,
  buildEcritureRegularisationPlanPcg,
  compterDoublonsOdRegulPlanPcg,
  isJournalAnCode,
  mapStatsMouvementsAnParComptesHorsPlan,
  previewOdReclassementAn,
  purgerDoublonsOdRegulPlanPcg,
  transfertEcrituresVersComptePlan,
} from '../src/lib/comptabilite/comptabiliteEngine.js';

const comptaBase = {
  planComptable: [
    { id: 'pcg607', numero: '60700000', libelle: 'Achats marchandises', classe: '6', actif: true },
  ],
  journaux: [
    { id: 'jan', code: 'AN', libelle: 'À-nouveaux', actif: true },
    { id: 'jach', code: 'ACH', libelle: 'Achats', actif: true },
    { id: 'jod', code: 'OD', libelle: 'Opérations diverses', actif: true },
  ],
  ecritures: [
    {
      id: 'e-an',
      journalId: 'jan',
      date: '2025-01-01',
      piece: 'AN-001',
      libelle: 'Report à nouveau',
      lignes: [{ compteNumero: '60799999', libelle: 'Solde AN', debit: 100, credit: 0 }],
    },
    {
      id: 'e-ach',
      journalId: 'jach',
      date: '2025-03-15',
      piece: 'FA-100',
      libelle: 'Facture achat',
      lignes: [{ compteNumero: '60799999', libelle: 'Achat', debit: 50, credit: 0 }],
    },
  ],
};

describe('planPcgTransfertAn', () => {
  it('isJournalAnCode reconnaît AN', () => {
    expect(isJournalAnCode('AN')).toBe(true);
    expect(isJournalAnCode('an')).toBe(true);
    expect(isJournalAnCode('ACH')).toBe(false);
    expect(isJournalAnCode('', 'À-nouveaux')).toBe(true);
    expect(isJournalAnCode('', 'Report a nouveau')).toBe(true);
  });

  it('mapStatsMouvementsAnParComptesHorsPlan distingue AN et autres', () => {
    const map = mapStatsMouvementsAnParComptesHorsPlan(comptaBase, [
      { numero: '60799999', numerosBruts: [] },
    ]);
    expect(map.get('60799999')).toEqual({ total: 2, nbAn: 1, nbAutres: 1 });
  });

  it('previewOdReclassementAn est désactivé (reclassement direct)', () => {
    const preview = previewOdReclassementAn(
      comptaBase,
      { sourceNumero: '60799999' },
      '60700000',
      { dateOd: '2025-01-01' },
    );
    expect(preview.applicable).toBe(false);
    expect(comptaBase.ecritures).toHaveLength(2);
  });

  it('transfert : lignes AN et autres journaux modifiées in situ, sans OD', () => {
    const { compta, fixed, errors, nbOdRegul } = transfertEcrituresVersComptePlan(
      comptaBase,
      [{ sourceNumero: '60799999', compteNumero: '60700000' }],
    );
    expect(errors).toEqual([]);
    expect(fixed).toBe(1);
    expect(nbOdRegul).toBe(0);

    const anEc = compta.ecritures.find((e) => e.id === 'e-an');
    expect(anEc.lignes[0].compteNumero).toBe('60700000');

    const achEc = compta.ecritures.find((e) => e.id === 'e-ach');
    expect(achEc.lignes[0].compteNumero).toBe('60700000');

    expect(compta.ecritures.some((e) => e.source === 'regul-plan-pcg')).toBe(false);
    expect((compta.saisieEcritures || []).filter((s) => s.ecriture?.source === 'regul-plan-pcg')).toHaveLength(0);
  });

  it('transfert sans date exercice : reclassement AN et ACH quand même', () => {
    const compta = JSON.parse(JSON.stringify(comptaBase));
    const { compta: next, fixed, errors, nbOdRegul } = transfertEcrituresVersComptePlan(compta, [
      { sourceNumero: '60799999', compteNumero: '60700000' },
    ]);
    expect(errors).toEqual([]);
    expect(fixed).toBe(1);
    expect(nbOdRegul).toBe(0);
    const anEc = next.ecritures.find((e) => e.id === 'e-an');
    expect(anEc.lignes[0].compteNumero).toBe('60700000');
    const achEc = next.ecritures.find((e) => e.id === 'e-ach');
    expect(achEc.lignes[0].compteNumero).toBe('60700000');
  });

  it('second transfert identique : aucune OD, pas de nouvelle opération', () => {
    const compta = JSON.parse(JSON.stringify(comptaBase));
    const row = [{ sourceNumero: '60799999', compteNumero: '60700000' }];
    const r1 = transfertEcrituresVersComptePlan(compta, row);
    expect(r1.nbOdRegul).toBe(0);
    expect(r1.fixed).toBe(1);

    const r2 = transfertEcrituresVersComptePlan(r1.compta, row);
    expect(r2.nbOdRegul).toBe(0);
    expect(r2.fixed).toBe(0);
    expect(r2.errors.some((e) => e.includes('Aucune écriture'))).toBe(true);
    expect(
      (r2.compta.saisieEcritures || []).filter((s) => s.ecriture?.source === 'regul-plan-pcg'),
    ).toHaveLength(0);
  });

  it('purge les OD regul-plan-pcg en double (garde la plus ancienne)', () => {
    const compta = JSON.parse(JSON.stringify(comptaBase));
    const od1 = buildEcritureRegularisationPlanPcg(compta, {
      date: '2025-01-01',
      libelle: 'Régularisation plan PCG 60799999 → 60700000',
      lignes: [
        { compteNumero: '60799999', debit: 0, credit: 100 },
        { compteNumero: '60700000', debit: 100, credit: 0 },
      ],
    });
    od1.createdAt = '2025-01-01T08:00:00.000Z';
    od1.id = 'od-1';
    const od2 = buildEcritureRegularisationPlanPcg(compta, {
      date: '2025-01-01',
      libelle: 'Régularisation plan PCG 60799999 → 60700000',
      lignes: [
        { compteNumero: '60799999', debit: 0, credit: 100 },
        { compteNumero: '60700000', debit: 100, credit: 0 },
      ],
    });
    od2.createdAt = '2025-01-02T08:00:00.000Z';
    od2.id = 'od-2';
    compta.ecritures.push(od1, od2);
    expect(compterDoublonsOdRegulPlanPcg(compta)).toBe(1);
    const { compta: next, removed } = purgerDoublonsOdRegulPlanPcg(compta);
    expect(removed).toBe(1);
    const ods = next.ecritures.filter((e) => e.source === 'regul-plan-pcg');
    expect(ods).toHaveLength(1);
    expect(ods[0].id).toBe('od-1');
  });

  it('correction plan avec changement de n° : AN et ACH reclasseés directement', () => {
    const { compta, fixed, nbOdRegul } = appliquerCorrectionsPlanPcg(comptaBase, [
      {
        sourceNumero: '60799999',
        compteNumero: '60700000',
        libelle: 'Achats marchandises',
      },
    ]);
    expect(fixed).toBe(1);
    expect(nbOdRegul).toBe(0);
    const anEc = compta.ecritures.find((e) => e.id === 'e-an');
    expect(anEc.lignes[0].compteNumero).toBe('60700000');
    const achEc = compta.ecritures.find((e) => e.id === 'e-ach');
    expect(achEc.lignes[0].compteNumero).toBe('60700000');
  });
});
