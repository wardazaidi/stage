import { describe, expect, it } from 'vitest';
import {
  FORMULAIRE_TVA,
  listPeriodesDeclaration,
  typeFormulaireTva,
} from '../src/lib/comptabilite/fiscalTvaPeriodes.js';
import { ASSIETTE_TVA, REGIME_TVA } from '../src/lib/comptabilite/fiscalTvaAssiette.js';
import {
  analyserComptesTva,
  buildRapprochementFormulaire,
  inferTvaMetaFromLibelle,
  ventilerParTaux,
} from '../src/lib/comptabilite/declarationTva.js';
import { buildCodesTvaDefault } from '../src/lib/comptabilite/tvaDefaults.js';
import { runControleTva } from '../src/lib/comptabilite/controleTva.js';
import { buildJournauxDefault } from '../src/lib/comptabilite/comptabiliteEngine.js';

describe('fiscalTvaPeriodes', () => {
  it('mensuel : 12 mois sur un exercice calendaire', () => {
    const p = listPeriodesDeclaration(REGIME_TVA.REEL_MENSUEL, '2026-01-01', '2026-12-31');
    expect(p.length).toBe(12);
    expect(p[0].id).toBe('2026-01');
    expect(p[11].id).toBe('2026-12');
  });

  it('trimestriel : 4 trimestres', () => {
    const p = listPeriodesDeclaration(REGIME_TVA.REEL_TRIMESTRIEL, '2026-01-01', '2026-12-31');
    expect(p.length).toBe(4);
    expect(p[0].label).toBe('T1 2026');
  });

  it('CA12 pour réel par exercice ou RSI', () => {
    expect(typeFormulaireTva(REGIME_TVA.REEL_EXERCICE, '')).toBe(FORMULAIRE_TVA.CA12);
    expect(typeFormulaireTva(REGIME_TVA.REEL_MENSUEL, 'Réel Simplifié')).toBe(FORMULAIRE_TVA.CA12);
    expect(typeFormulaireTva(REGIME_TVA.REEL_MENSUEL, 'Réel Normal')).toBe(FORMULAIRE_TVA.CA3);
  });
});

describe('declarationTva', () => {
  const codesTva = buildCodesTvaDefault();

  it('infère le code TVA depuis le libellé achat', () => {
    const m = inferTvaMetaFromLibelle('TVA 20 % — TVA20', codesTva);
    expect(m.code).toBe('TVA20');
    expect(m.taux).toBe(20);
  });

  it('ventile deux taux sur des écritures distinctes', () => {
    const mouvements = [
      {
        ecritureId: 'e1',
        date: '2026-03-10',
        compteNumero: '707000',
        libelleLigne: 'Vente',
        debit: 0,
        credit: 1000,
      },
      {
        ecritureId: 'e1',
        date: '2026-03-10',
        compteNumero: '445710',
        libelleLigne: 'TVA 20 % — TVA20',
        debit: 0,
        credit: 200,
      },
      {
        ecritureId: 'e2',
        date: '2026-03-15',
        compteNumero: '707000',
        libelleLigne: 'Vente resto',
        debit: 0,
        credit: 500,
      },
      {
        ecritureId: 'e2',
        date: '2026-03-15',
        compteNumero: '445710',
        libelleLigne: 'TVA 10 % — TVA10',
        debit: 0,
        credit: 50,
      },
    ];
    const v = ventilerParTaux(mouvements, { codesTva });
    expect(v.lignes.length).toBe(2);
    expect(v.lignes.find((r) => r.code === 'TVA20')?.tvaCollectee).toBe(200);
    expect(v.lignes.find((r) => r.code === 'TVA10')?.tvaCollectee).toBe(50);
  });

  it('analyse les comptes TVA 445…', () => {
    const mouvements = [
      {
        compteNumero: '445710',
        libelleLigne: 'TVA 20 % — TVA20',
        debit: 0,
        credit: 200,
      },
      {
        compteNumero: '445660',
        libelleLigne: 'TVA 20 % — TVA20',
        debit: 80,
        credit: 0,
      },
    ];
    const a = analyserComptesTva(mouvements, { codesTva: buildCodesTvaDefault() });
    expect(a.synthese.totalCollectee).toBe(200);
    expect(a.synthese.totalDeductible).toBe(80);
    expect(a.parCompte.length).toBe(2);
  });

  it('rapproche théorique vs comptes TVA avec écart', () => {
    const mouvements = [
      {
        ecritureId: 'e1',
        compteNumero: '707000',
        libelleLigne: 'Vente',
        debit: 0,
        credit: 1000,
      },
      {
        ecritureId: 'e1',
        compteNumero: '445710',
        libelleLigne: 'TVA 20 % — TVA20',
        debit: 0,
        credit: 180,
      },
    ];
    const codesTva = buildCodesTvaDefault();
    const v = ventilerParTaux(mouvements, { codesTva });
    const analyse = analyserComptesTva(mouvements, { codesTva });
    const ind = { caHt: 1000, achatsHt: 0, tvaDeductibleImmo: 0 };
    const r = buildRapprochementFormulaire(FORMULAIRE_TVA.CA3, v, ind, analyse);
    expect(r.montantsDeclareComptes['16']).toBe(180);
    const ligne16 = r.lignes.find((l) => l.case === '16');
    expect(ligne16?.declare).toBe(180);
    expect(ligne16?.compta).toBe(200);
    expect(ligne16?.ecart).toBe(20);
  });
});

describe('controleTva période et multi-taux', () => {
  it('filtre par mois', () => {
    const journaux = buildJournauxDefault();
    const compta = {
      codesTva: buildCodesTvaDefault(),
      journaux,
      planComptable: [
        { id: 'p707', numero: '70700000', libelle: 'Ventes', classe: '7', actif: true },
        { id: 'p4457', numero: '44571000', libelle: 'TVA collectée', classe: '4', actif: true },
      ],
      ecritures: [
        {
          id: 'e1',
          journalId: journaux[0].id,
          date: '2026-01-15',
          piece: 'V1',
          libelle: 'Jan',
          lignes: [
            { compteNumero: '707000', libelle: 'Vente', debit: 0, credit: 1000 },
            { compteNumero: '445710', libelle: 'TVA 20 % — TVA20', debit: 0, credit: 200 },
          ],
        },
        {
          id: 'e2',
          journalId: journaux[0].id,
          date: '2026-02-10',
          piece: 'V2',
          libelle: 'Fév',
          lignes: [
            { compteNumero: '707000', libelle: 'Vente', debit: 0, credit: 500 },
            { compteNumero: '445710', libelle: 'TVA 20 % — TVA20', debit: 0, credit: 100 },
          ],
        },
      ],
    };
    const r = runControleTva(
      compta,
      { regimeTVA: REGIME_TVA.REEL_MENSUEL, assietteTVA: ASSIETTE_TVA.FACTURATION },
      { periodeId: '2026-01', exercice: { dateDebut: '2026-01-01', dateFin: '2026-12-31' } },
    );
    expect(r.indicateurs.caHt).toBe(1000);
    expect(r.indicateurs.tvaCollectee).toBe(200);
    expect(r.ventilation.lignes.find((x) => x.code === 'TVA20')?.tvaCollectee).toBe(200);
    expect(r.formulaire).toBe(FORMULAIRE_TVA.CA3);
  });
});
