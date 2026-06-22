import { describe, expect, it } from 'vitest';
import { emptyComptabilite } from '../src/lib/comptabilite/comptabiliteTypes.js';
import { numerosCompteEgaux } from '../src/lib/comptabilite/pcgDefaults.js';
import {
  basculerSaisieEcritureEnBrouillon,
  buildJournauxDefault,
  comptabiliserSaisieEcriture,
} from '../src/lib/comptabilite/comptabiliteEngine.js';
import {
  ajouterFicheImmobilisation,
  buildEcritureAcquisition,
  buildEcritureAmortissement,
  calculerEcartsImmobilisations,
  calculerPlanAmortissement,
  categoriserImmoParCompteNumero,
  coefProrataPremierMois,
  patchCategorieDepuisCompteImmo,
  suggererComptesLiesImmo,
  dureeMoisFromAnnees,
  genererDotationsMois,
  genererEcritureAcquisition,
  mettreAJourFicheImmobilisation,
  planAmortissementGlobal,
  planAmortissementGlobalParAnnee,
  recalculerFicheImmobilisation,
  IMMO_STATUT,
  normalizeSaisieImmobilisations,
  supprimerEtRecreerFicheImmobilisation,
  supprimerFicheImmobilisation,
} from '../src/lib/comptabilite/saisieImmobilisations.js';

function comptaBase() {
  const c = emptyComptabilite();
  c.journaux = buildJournauxDefault();
  c.journalAchatsId = c.journaux.find((j) => j.code === 'ACH')?.id;
  c.planComptable = [
    { numero: '218300', libelle: 'Matériel informatique', classe: '2', actif: true },
    { numero: '281830', libelle: 'Amort. matériel informatique', classe: '2', actif: true },
    { numero: '681120', libelle: 'Dotations amort. corporelles', classe: '6', actif: true },
    { numero: '404000', libelle: 'Fournisseurs immobilisations', classe: '4', actif: true },
    { numero: '445620', libelle: 'TVA déductible immobilisations', classe: '4', actif: true },
  ];
  return c;
}

describe('saisieImmobilisations', () => {
  it('ne complète pas les comptes à 8 chiffres pendant la saisie', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, { compteImmo: '2183' });
    expect(compta.immobilisations[0].compteImmo).toBe('2183');
    compta = ajouterFicheImmobilisation(compta, {
      compteImmo: '',
      compteAmort: '',
      compteDotation: '',
    });
    expect(compta.immobilisations[1].compteAmort).toBe('');
  });

  it('classe selon le n° de compte immobilisation PCG', () => {
    expect(categoriserImmoParCompteNumero('205000')).toBe('incorporelle');
    expect(categoriserImmoParCompteNumero('218300')).toBe('corporelle');
    expect(categoriserImmoParCompteNumero('275000')).toBe('financiere');
    expect(categoriserImmoParCompteNumero('281830')).toBe(null);
  });

  it('suggère comptes 28/681 uniquement sur demande', () => {
    const compta = comptaBase();
    const patch = suggererComptesLiesImmo(compta, { compteImmo: '205000', typeId: 'incorporelle' });
    expect(String(patch.compteAmort || '')).toMatch(/^2805/);
    expect(String(patch.compteDotation || '')).toMatch(/^68111/);
    expect(suggererComptesLiesImmo(compta, { compteImmo: '275000', typeId: 'financiere' })).toEqual({});
  });

  it('ne renvoie pas de préfixe nu (uniquement des comptes du référentiel PCG)', () => {
    const compta = comptaBase();
    const patch = suggererComptesLiesImmo(compta, { compteImmo: '218300', typeId: 'corporelle' });
    if (patch.compteAmort) expect(patch.compteAmort).not.toBe('2818');
    if (patch.compteDotation) expect(patch.compteDotation).not.toBe('68112');
  });

  it('refuse l\'enregistrement d\'un compte hors plan PCG', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta);
    const id = compta.immobilisations[0].id;
    const r = mettreAJourFicheImmobilisation(compta, id, { compteImmo: '99999999' });
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/plan PCG/i);
  });

  it('ne préremplit pas 28/681 lors de la mise à jour du seul compte immo', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta);
    const id = compta.immobilisations[0].id;
    const r = mettreAJourFicheImmobilisation(compta, id, { compteImmo: '218300' });
    expect(r.ok).toBe(true);
    const f = r.compta.immobilisations.find((x) => x.id === id);
    expect(String(f.compteImmo)).toMatch(/^218300/);
    expect(f.compteAmort).toBe('');
    expect(f.compteDotation).toBe('');
    expect(f.typeId).toBe('corporelle');
  });

  it('met à jour la catégorie sans préremplir les comptes', () => {
    const compta = comptaBase();
    const patch = patchCategorieDepuisCompteImmo(compta, { compteImmo: '205000' });
    expect(patch.typeId).toBe('incorporelle');
    expect(patch.compteAmort).toBeUndefined();
    expect(patch.compteDotation).toBeUndefined();
    const fin = patchCategorieDepuisCompteImmo(compta, {
      compteImmo: '275000',
      compteAmort: '281000',
      compteDotation: '681120',
    });
    expect(fin.typeId).toBe('financiere');
    expect(fin.compteAmort).toBe('');
    expect(fin.compteDotation).toBe('');
  });

  it('applique un prorata temporis sur le premier mois si décomposer', () => {
    const coef = coefProrataPremierMois('2026-01-15');
    expect(coef).toBeGreaterThan(0);
    expect(coef).toBeLessThan(1);
    const plan = calculerPlanAmortissement({
      typeId: 'corporelle',
      valeurOrigine: 12000,
      valeurResiduelle: 0,
      dureeMois: 12,
      dateMiseEnService: '2026-01-15',
      modeAmort: 'lineaire',
      decomposer: true,
      compteAmort: '281830',
      compteDotation: '681120',
    });
    expect(plan[0].montant).toBeLessThan(1000);
    expect(plan[11].cumul).toBe(12000);
  });

  it('recalcule la fiche (comptes, TVA, synthèse) depuis la saisie essentielle', () => {
    const compta = comptaBase();
    const { fiche, synthese } = recalculerFicheImmobilisation(compta, {
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      dateMiseEnService: '2026-06-01',
      valeurOrigine: '10000',
      dureeMois: dureeMoisFromAnnees(5),
      modeAmort: 'lineaire',
      decomposer: true,
      decomposerTva: true,
    });
    expect(fiche.typeId).toBe('corporelle');
    expect(fiche.compteImmo).toBe('218300');
    expect(fiche.tvaDeductible).toBe(true);
    expect(synthese.baseAmortissable).toBe(10000);
    expect(synthese.nbPeriodes).toBe(60);
    expect(synthese.ttcAcquisition).toBeGreaterThan(10000);
  });

  it('agrège le plan global par année calendaire', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, {
      libelle: 'Poste',
      dateAcquisition: '2025-11-01',
      dateMiseEnService: '2025-11-01',
      valeurOrigine: '12000',
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      fournisseur: 'Fournisseur',
      dureeMois: 24,
    });
    const mensuel = planAmortissementGlobal(compta);
    const parAnnee = planAmortissementGlobalParAnnee(compta);
    expect(parAnnee.length).toBeGreaterThanOrEqual(2);
    const sumMois2025 = mensuel
      .filter((r) => r.periodeYm.startsWith('2025'))
      .reduce((s, r) => s + r.montant, 0);
    const ligne2025 = parAnnee.find((r) => r.annee === '2025');
    expect(ligne2025).toBeTruthy();
    expect(ligne2025.montant).toBeCloseTo(sumMois2025, 2);
    expect(ligne2025.nbMois).toBe(mensuel.filter((r) => r.periodeYm.startsWith('2025')).length);
  });

  it('calcule un plan d\'amortissement linéaire sur 12 mois', () => {
    const plan = calculerPlanAmortissement({
      typeId: 'corporelle',
      valeurOrigine: 12000,
      valeurResiduelle: 0,
      dureeMois: 12,
      dateMiseEnService: '2026-01-15',
      modeAmort: 'lineaire',
      decomposer: false,
      compteAmort: '281830',
      compteDotation: '681120',
    });
    expect(plan).toHaveLength(12);
    expect(plan[0].montant).toBe(1000);
    expect(plan[11].cumul).toBe(12000);
  });

  it('génère une écriture d\'acquisition équilibrée', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, {
      libelle: 'Serveur',
      dateAcquisition: '2026-03-01',
      dateMiseEnService: '2026-03-01',
      valeurOrigine: '10000',
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      fournisseur: 'Dell France',
      dureeMois: 36,
    });
    const fiche = compta.immobilisations[0];
    const ec = buildEcritureAcquisition(compta, fiche);
    expect(ec.totalDebit).toBe(ec.totalCredit);
    expect(ec.totalDebit).toBe(10000);
    expect(ec.lignes.some((l) => numerosCompteEgaux(l.compteNumero, '218300') && l.debit === 10000)).toBe(
      true,
    );
  });

  it('passe acquisition et dotations en brouillard puis comptabilise', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, {
      libelle: 'Ordinateur',
      dateAcquisition: '2026-01-10',
      dateMiseEnService: '2026-01-10',
      valeurOrigine: '6000',
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      fournisseur: 'HP',
      dureeMois: 12,
    });
    const id = compta.immobilisations[0].id;

    const rAcq = genererEcritureAcquisition(compta, id);
    expect(rAcq.ok).toBe(true);
    compta = rAcq.compta;
    expect(compta.saisieEcritures).toHaveLength(1);

    const saisieAcqId = compta.immobilisations[0].saisieAcquisitionId;
    compta = basculerSaisieEcritureEnBrouillon(compta, saisieAcqId).compta;
    compta = comptabiliserSaisieEcriture(compta, saisieAcqId).compta;
    normalizeSaisieImmobilisations(compta);
    expect(compta.immobilisations[0].statut).toBe(IMMO_STATUT.ACTIF);

    const rDot = genererDotationsMois(compta, '2026-01');
    expect(rDot.ok).toBe(true);
    expect(rDot.created).toBe(1);
    compta = rDot.compta;
    const ecAmoOk = buildEcritureAmortissement(compta, compta.immobilisations[0], '2026-01', 500);
    expect(ecAmoOk.totalDebit).toBe(500);
    expect(ecAmoOk.totalCredit).toBe(500);
  });

  it('supprime une fiche sans OD et retire l\'acquisition en brouillard', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, {
      libelle: 'Test suppr',
      dateAcquisition: '2026-04-01',
      dateMiseEnService: '2026-04-01',
      valeurOrigine: '5000',
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      fournisseur: 'Fournisseur',
      dureeMois: 12,
    });
    const id = compta.immobilisations[0].id;
    const rAcq = genererEcritureAcquisition(compta, id);
    expect(rAcq.ok).toBe(true);
    compta = rAcq.compta;
    expect(compta.saisieEcritures.length).toBe(1);

    const rDel = supprimerFicheImmobilisation(compta, id);
    expect(rDel.ok).toBe(true);
    expect(rDel.compta.immobilisations).toHaveLength(0);
    expect(rDel.compta.saisieEcritures).toHaveLength(0);
  });

  it('refuse la suppression si une dotation OD existe', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, {
      libelle: 'Avec OD',
      dateAcquisition: '2026-01-01',
      dateMiseEnService: '2026-01-01',
      valeurOrigine: '12000',
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      fournisseur: 'X',
      dureeMois: 12,
    });
    const id = compta.immobilisations[0].id;
    compta = genererEcritureAcquisition(compta, id).compta;
    const rDot = genererDotationsMois(compta, '2026-01');
    expect(rDot.ok).toBe(true);
    compta = rDot.compta;
    const rDel = supprimerFicheImmobilisation(compta, id);
    expect(rDel.ok).toBe(false);
    expect(rDel.error).toMatch(/OD/i);
  });

  it('supprime et recrée une fiche avec les mêmes données', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, {
      libelle: 'Recréer',
      valeurOrigine: '8000',
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      fournisseur: 'Y',
      dureeMois: 24,
    });
    const id = compta.immobilisations[0].id;
    const r = supprimerEtRecreerFicheImmobilisation(compta, id);
    expect(r.ok).toBe(true);
    expect(r.compta.immobilisations).toHaveLength(1);
    expect(r.compta.immobilisations[0].libelle).toBe('Recréer');
    expect(r.compta.immobilisations[0].id).not.toBe(id);
    expect(r.compta.immobilisations[0].saisieAcquisitionId).toBeFalsy();
  });

  it('calcule les écarts entre module et compta', () => {
    let compta = comptaBase();
    compta = ajouterFicheImmobilisation(compta, {
      libelle: 'Imprimante',
      dateAcquisition: '2026-02-01',
      dateMiseEnService: '2026-02-01',
      valeurOrigine: '3000',
      compteImmo: '218300',
      compteAmort: '281830',
      compteDotation: '681120',
      fournisseur: 'Canon',
      dureeMois: 60,
    });
    compta.ecritures = [
      {
        id: 'ecr_test',
        journalId: compta.journaux.find((j) => j.code === 'ACH').id,
        date: '2026-02-01',
        libelle: 'Imprimante',
        lignes: [
          { compteNumero: '218300', libelle: 'Imprimante', debit: 3000, credit: 0 },
          { compteNumero: '404000', libelle: 'Canon', debit: 0, credit: 3000 },
        ],
      },
    ];
    normalizeSaisieImmobilisations(compta);
    const { lignes } = calculerEcartsImmobilisations(compta);
    const immo = lignes.find((l) => l.type === 'immobilisation');
    expect(immo).toBeTruthy();
    expect(immo.ecart).toBe(0);
  });
});
