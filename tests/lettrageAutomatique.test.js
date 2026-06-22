import { describe, expect, it } from 'vitest';
import {
  compteEstClasse4,
  compteEstClasseLettrable,
  classeComptePcg,
  CLASSES_LETTRABLES,
  compteEstLettrableExercice,
  buildComptesLettrablesExercice,
  buildComptesLettrablesClasse4Exercice,
  formatCodeLettrage,
  formatCodeLettrageLetters3,
  parseSeqFromLettrageCode,
  runLettrageAutomatique,
  appliquerLettrageSurCompta,
  appliquerLettrageLignesRapide,
  parseLigneLettrageKey,
  buildLignesLettrageClasse4,
  buildPreLettrageAutomatique,
  previewLettrageAutomatiqueImpact,
  effacerLettrageClasse4,
  prepareLettrageManuel,
  previewLettrageManuelImpact,
  prochainCodeLettrageCompte,
  normalizeCodeLettrageManuel,
  LETTRAGE_TOLERANCE_ECART,
  montantsLettrageCompatibles,
  buildEcritureEcartLettrage,
  lignesEcritureEcartLettrage,
  trouverCombinaisonMontantLettrage,
} from '../src/lib/comptabilite/lettrageAutomatique.js';

const plan = [
  { numero: '40100000', libelle: 'Fournisseurs', classe: '4' },
  { numero: '60700000', libelle: 'Achats', classe: '6' },
  { numero: '21100000', libelle: 'Immobilisations corporelles', classe: '2' },
  { numero: '10100000', libelle: 'Capital', classe: '1' },
  { numero: '37100000', libelle: 'Stocks', classe: '3' },
];

const comptaBase = {
  planComptable: plan,
  journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats' }],
  ecritures: [
    {
      id: 'e1',
      journalId: 'j1',
      date: '2025-03-01',
      piece: 'FA-100',
      numeroFacture: 'FA-100',
      libelle: 'Facture fournisseur',
      lignes: [
        { compteNumero: '60700000', debit: 100, credit: 0 },
        { compteNumero: '40100000', debit: 0, credit: 100 },
      ],
    },
    {
      id: 'e2',
      journalId: 'j1',
      date: '2025-03-15',
      piece: 'REG-100',
      numeroFacture: 'FA-100',
      libelle: 'Règlement',
      lignes: [
        { compteNumero: '40100000', debit: 100, credit: 0 },
        { compteNumero: '51200000', debit: 0, credit: 100 },
      ],
    },
  ],
};

describe('lettrageAutomatique', () => {
  it('compteEstClasse4 et compteEstClasseLettrable', () => {
    expect(compteEstClasse4('40100000', plan)).toBe(true);
    expect(compteEstClasse4('60700000', plan)).toBe(false);
    expect(compteEstClasse4('411', [])).toBe(true);
    expect(compteEstClasseLettrable('10100000', plan)).toBe(true);
    expect(compteEstClasseLettrable('21100000', plan)).toBe(true);
    expect(compteEstClasseLettrable('37100000', plan)).toBe(true);
    expect(compteEstClasseLettrable('40100000', plan)).toBe(true);
    expect(compteEstClasseLettrable('60700000', plan)).toBe(false);
    expect(classeComptePcg('21100000', plan)).toBe('2');
    expect(CLASSES_LETTRABLES).toEqual(['1', '2', '3', '4']);
  });

  it('formatCodeLettrage — 3 lettres par séquence compte', () => {
    expect(formatCodeLettrageLetters3(1)).toBe('AAA');
    expect(formatCodeLettrage('40100000', 1)).toBe('AAA');
    expect(formatCodeLettrage('41100000', 2)).toBe('AAB');
    expect(formatCodeLettrage('40100000', 12)).toBe('AAL');
    expect(parseSeqFromLettrageCode('AAB')).toBe(2);
    expect(parseSeqFromLettrageCode('401-012')).toBe(12);
  });

  it('lettrage auto par facture / montant sur compte lettrable', () => {
    const { assignments, stats } = runLettrageAutomatique(comptaBase);
    expect(stats.lignesLettrees).toBeGreaterThanOrEqual(2);
    const next = appliquerLettrageSurCompta(comptaBase, assignments);
    const lignes4 = buildLignesLettrageClasse4(next).filter((l) => l.compteNumero === '40100000');
    expect(lignes4.every((l) => l.lettrage)).toBe(true);
    const codes = new Set(lignes4.map((l) => l.lettrage));
    expect(codes.size).toBeGreaterThanOrEqual(1);
  });

  it('seuls les comptes classes 1–4 mouvementés dans l’exercice sont lettrables', () => {
    const compta = {
      planComptable: [
        { numero: '40100000', libelle: 'Fournisseurs', classe: '4' },
        { numero: '41100000', libelle: 'Clients', classe: '4' },
        { numero: '21100000', libelle: 'Immobilisations', classe: '2' },
      ],
      ecritures: comptaBase.ecritures,
    };
    const lettrables = buildComptesLettrablesExercice(compta);
    expect(lettrables.has('40100000')).toBe(true);
    expect(compteEstLettrableExercice(compta, '40100000', lettrables)).toBe(true);
    expect(compteEstLettrableExercice(compta, '41100000', lettrables)).toBe(false);
    expect(compteEstLettrableExercice(compta, '21100000', lettrables)).toBe(false);
    expect(buildComptesLettrablesClasse4Exercice(compta)).toStrictEqual(lettrables);
    expect(buildLignesLettrageClasse4(compta).every((l) => l.compteNumero === '40100000')).toBe(true);
    const horsExercice = runLettrageAutomatique(compta, { compteNumero: '41100000' });
    expect(horsExercice.stats.erreur).toBeTruthy();
    expect(horsExercice.stats.lignesLettrees).toBe(0);
  });

  it('lettrage auto sur compte classe 2 mouvementé', () => {
    const compta = {
      planComptable: plan,
      journaux: comptaBase.journaux,
      ecritures: [
        {
          id: 'im1',
          journalId: 'j1',
          date: '2025-01-10',
          piece: 'IMMO-1',
          libelle: 'Dotation immo',
          lignes: [
            { compteNumero: '21100000', debit: 5000, credit: 0 },
            { compteNumero: '51200000', debit: 0, credit: 5000 },
          ],
        },
        {
          id: 'im2',
          journalId: 'j1',
          date: '2025-02-01',
          piece: 'IMMO-2',
          libelle: 'Cession partielle immo',
          lignes: [
            { compteNumero: '21100000', debit: 0, credit: 5000 },
            { compteNumero: '51200000', debit: 5000, credit: 0 },
          ],
        },
      ],
    };
    const lettrables = buildComptesLettrablesExercice(compta);
    expect(lettrables.has('21100000')).toBe(true);
    const { assignments } = runLettrageAutomatique(compta, { compteNumero: '21100000' });
    const next = appliquerLettrageSurCompta(compta, assignments);
    const l211 = buildLignesLettrageClasse4(next).filter((l) => l.compteNumero === '21100000');
    expect(l211.length).toBe(2);
    expect(l211.every((l) => /^[A-Z]{3}$/.test(l.lettrage))).toBe(true);
  });

  it('buildPreLettrageAutomatique propose des modifications sans appliquer', () => {
    const pre = buildPreLettrageAutomatique(comptaBase);
    expect(pre.ok).toBe(true);
    expect(pre.stats.nbModifications).toBeGreaterThan(0);
    expect(pre.lignesPreview[0].lettragePropose).toMatch(/^[A-Z]{3}$/);
    const avant = JSON.parse(JSON.stringify(comptaBase));
    expect(buildLignesLettrageClasse4(avant).filter((l) => l.lettrage).length).toBe(0);
    const impact = previewLettrageAutomatiqueImpact(pre, 'EX2025');
    expect(impact.kind).toBe('lettrage-auto');
    expect(impact.requireOui).toBe(false);
    expect(impact.blocked).toBe(false);
  });

  it('lettrage manuel sur un même compte', () => {
    const lignes = buildLignesLettrageClasse4(comptaBase).filter((l) => l.compteNumero === '40100000');
    const keys = lignes.map((l) => l.key);
    expect(keys.length).toBeGreaterThanOrEqual(2);
    const prepared = prepareLettrageManuel(comptaBase, {
      compteNumero: '40100000',
      ligneKeys: keys,
      codeLet: 'ZZZ',
    });
    expect(prepared.ok).toBe(true);
    expect(prepared.codeLet).toBe('ZZZ');
    expect(prepared.stats.nbModifications).toBe(keys.length);
    const impact = previewLettrageManuelImpact(prepared, 'EX2025');
    expect(impact.kind).toBe('lettrage-manuel');
    expect(impact.requireOui).toBe(false);
    const next = appliquerLettrageSurCompta(comptaBase, prepared.assignments);
    const apres = buildLignesLettrageClasse4(next).filter((l) => keys.includes(l.key));
    expect(apres.every((l) => l.lettrage === 'ZZZ')).toBe(true);
    expect(normalizeCodeLettrageManuel('ab')).toBe(null);
    expect(prochainCodeLettrageCompte(next, '40100000')).toBe('AAA');
  });

  it('effacerLettrageClasse4', () => {
    const { assignments } = runLettrageAutomatique(comptaBase);
    const avec = appliquerLettrageSurCompta(comptaBase, assignments);
    const { compta: vide, cleared } = effacerLettrageClasse4(avec);
    expect(cleared).toBeGreaterThan(0);
    expect(buildLignesLettrageClasse4(vide).every((l) => !l.lettrage)).toBe(true);
  });

  it('montantsLettrageCompatibles — tolérance 9 centimes', () => {
    expect(LETTRAGE_TOLERANCE_ECART).toBe(0.09);
    expect(montantsLettrageCompatibles(100, 100.07)).toBe(true);
    expect(montantsLettrageCompatibles(100, 100.1)).toBe(false);
  });

  it('lettrage avec écart ≤ 9 c — propose écriture OD 658/758', () => {
    const compta = {
      planComptable: [
        { numero: '40100000', libelle: 'Fournisseurs', classe: '4' },
        { numero: '65800000', libelle: 'Charges diverses', classe: '6' },
      ],
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats' }, { id: 'jod', code: 'OD', libelle: 'OD' }],
      ecritures: [
        {
          id: 'e1',
          journalId: 'j1',
          date: '2025-03-01',
          piece: 'FA-200',
          numeroFacture: 'FA-200',
          libelle: 'Facture',
          lignes: [
            { compteNumero: '60700000', debit: 100, credit: 0 },
            { compteNumero: '40100000', debit: 0, credit: 100 },
          ],
        },
        {
          id: 'e2',
          journalId: 'j1',
          date: '2025-03-20',
          piece: 'REG-200',
          numeroFacture: 'FA-200',
          libelle: 'Règlement avec écart',
          lignes: [
            { compteNumero: '40100000', debit: 100.07, credit: 0 },
            { compteNumero: '51200000', debit: 0, credit: 100.07 },
          ],
        },
      ],
    };
    const { assignments, ecrituresProposees, stats } = runLettrageAutomatique(compta);
    expect(stats.groupesAvecEcart).toBeGreaterThanOrEqual(1);
    expect(ecrituresProposees.length).toBeGreaterThanOrEqual(1);
    expect(ecrituresProposees[0].ecart).toBe(0.07);
    expect(ecrituresProposees[0].ecriture.source).toBe('lettrage-ecart');
    const next = appliquerLettrageSurCompta(compta, assignments, ecrituresProposees);
    expect(next.ecritures.length).toBe(compta.ecritures.length);
    expect((next.saisieEcritures || []).some((s) => s.statut === 'brouillard')).toBe(true);
    const lignes4 = buildLignesLettrageClasse4(next).filter((l) => l.compteNumero === '40100000');
    expect(lignes4.every((l) => l.lettrage)).toBe(true);
  });

  it('lignesEcritureEcartLettrage — charge si excès débit', () => {
    const lignes = lignesEcritureEcartLettrage('40100000', 0.05, 'Test', 'AAA');
    expect(lignes).toHaveLength(2);
    expect(lignes[0].compteNumero).toBe('65800000');
    expect(lignes[0].debit).toBe(0.05);
    expect(lignes[1].lettrage).toBe('AAA');
  });

  it('buildEcritureEcartLettrage refuse écart > tolérance', () => {
    expect(
      buildEcritureEcartLettrage(comptaBase, {
        compteNumero: '40100000',
        ecart: 0.15,
        date: '2025-03-01',
        codeLet: 'AAA',
      }),
    ).toBeNull();
  });

  it('buildPreLettrageAutomatique inclut ecrituresPreview si écart', () => {
    const compta = {
      ...comptaBase,
      ecritures: [
        ...comptaBase.ecritures.slice(0, 1),
        {
          id: 'e2b',
          journalId: 'j1',
          date: '2025-03-15',
          piece: 'REG-100',
          numeroFacture: 'FA-100',
          libelle: 'Règlement écart',
          lignes: [
            { compteNumero: '40100000', debit: 100.03, credit: 0 },
            { compteNumero: '51200000', debit: 0, credit: 100.03 },
          ],
        },
      ],
    };
    const pre = buildPreLettrageAutomatique(compta);
    expect(pre.ok).toBe(true);
    expect(pre.ecrituresPreview?.length).toBeGreaterThanOrEqual(1);
    const impact = previewLettrageAutomatiqueImpact(pre, 'EX2025');
    expect(impact.samples.ecritures.total).toBeGreaterThanOrEqual(1);
  });

  it('1 règlement lettré contre N factures sur le même compte', () => {
    const mkFacture = (id, piece, montant, date) => ({
      id,
      journalId: 'j1',
      date,
      piece,
      numeroFacture: piece,
      libelle: `Facture ${piece}`,
      lignes: [
        { compteNumero: '60700000', debit: montant, credit: 0 },
        { compteNumero: '40100000', debit: 0, credit: montant },
      ],
    });
    const compta = {
      planComptable: plan,
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats' }, { id: 'jbq', code: 'BQ', libelle: 'Banque' }],
      ecritures: [
        mkFacture('fa1', 'FA-301', 100, '2025-02-01'),
        mkFacture('fa2', 'FA-302', 150, '2025-02-10'),
        mkFacture('fa3', 'FA-303', 50, '2025-02-15'),
        {
          id: 'reg1',
          journalId: 'jbq',
          date: '2025-03-01',
          piece: 'VIR-LOT',
          libelle: 'Règlement groupé fournisseur',
          lignes: [
            { compteNumero: '40100000', debit: 300, credit: 0 },
            { compteNumero: '51200000', debit: 0, credit: 300 },
          ],
        },
      ],
    };
    const { assignments, stats } = runLettrageAutomatique(compta);
    expect(stats.groupesReglementMulti).toBeGreaterThanOrEqual(1);
    const next = appliquerLettrageSurCompta(compta, assignments);
    const lignes4 = buildLignesLettrageClasse4(next).filter((l) => l.compteNumero === '40100000');
    expect(lignes4).toHaveLength(4);
    expect(lignes4.every((l) => l.lettrage)).toBe(true);
    const codes = new Set(lignes4.map((l) => l.lettrage));
    expect(codes.size).toBe(1);
  });

  it('N règlements lettrés contre 1 facture', () => {
    const compta = {
      planComptable: plan,
      journaux: [{ id: 'j1', code: 'ACH', libelle: 'Achats' }, { id: 'jbq', code: 'BQ', libelle: 'Banque' }],
      ecritures: [
        {
          id: 'fa1',
          journalId: 'j1',
          date: '2025-02-01',
          piece: 'FA-400',
          numeroFacture: 'FA-400',
          libelle: 'Facture unique',
          lignes: [
            { compteNumero: '60700000', debit: 200, credit: 0 },
            { compteNumero: '40100000', debit: 0, credit: 200 },
          ],
        },
        {
          id: 'reg1',
          journalId: 'jbq',
          date: '2025-03-01',
          piece: 'REG-A',
          libelle: 'Acompte 1',
          lignes: [
            { compteNumero: '40100000', debit: 80, credit: 0 },
            { compteNumero: '51200000', debit: 0, credit: 80 },
          ],
        },
        {
          id: 'reg2',
          journalId: 'jbq',
          date: '2025-03-15',
          piece: 'REG-B',
          libelle: 'Acompte 2',
          lignes: [
            { compteNumero: '40100000', debit: 120, credit: 0 },
            { compteNumero: '51200000', debit: 0, credit: 120 },
          ],
        },
      ],
    };
    const { assignments, stats } = runLettrageAutomatique(compta);
    expect(stats.groupesReglementMulti).toBeGreaterThanOrEqual(1);
    const lignes4 = buildLignesLettrageClasse4(appliquerLettrageSurCompta(compta, assignments)).filter(
      (l) => l.compteNumero === '40100000',
    );
    expect(lignes4.every((l) => l.lettrage)).toBe(true);
    expect(new Set(lignes4.map((l) => l.lettrage)).size).toBe(1);
  });

  it('trouverCombinaisonMontantLettrage — 3 crédits = 1 débit', () => {
    const credits = [
      { key: 'c1', credit: 100, debit: 0, date: '2025-01-01', piece: 'FA-1' },
      { key: 'c2', credit: 150, debit: 0, date: '2025-01-02', piece: 'FA-2' },
      { key: 'c3', credit: 50, debit: 0, date: '2025-01-03', piece: 'FA-3' },
    ];
    const anchor = { key: 'd1', debit: 300, credit: 0, date: '2025-02-01' };
    const hit = trouverCombinaisonMontantLettrage(credits, 300, new Set(), anchor, {
      sens: 'credit',
    });
    expect(hit).not.toBeNull();
    expect(hit.membres).toHaveLength(3);
    expect(hit.ecart).toBe(0);
  });

  it('appliquerLettrageLignesRapide — même résultat sans clone JSON', () => {
    const { assignments } = runLettrageAutomatique(comptaBase);
    const viaRapide = appliquerLettrageLignesRapide(comptaBase, assignments);
    const viaLegacy = appliquerLettrageSurCompta(comptaBase, assignments);
    const lRapide = buildLignesLettrageClasse4(viaRapide).filter((l) => l.compteNumero === '40100000');
    const lLegacy = buildLignesLettrageClasse4(viaLegacy).filter((l) => l.compteNumero === '40100000');
    expect(lRapide.map((l) => [l.key, l.lettrage])).toEqual(lLegacy.map((l) => [l.key, l.lettrage]));
    expect(parseLigneLettrageKey('e1:0')?.ecritureId).toBe('e1');
  });
});
