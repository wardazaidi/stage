import { describe, expect, it } from 'vitest';
import { emptyComptabilite } from '../src/lib/comptabilite/comptabiliteTypes.js';
import {
  basculerSaisieEcritureEnBrouillon,
  buildJournauxDefault,
  comptabiliserSaisieEcriture,
} from '../src/lib/comptabilite/comptabiliteEngine.js';
import { numerosCompteEgaux } from '../src/lib/comptabilite/pcgDefaults.js';
import {
  EMPRUNT_MODE,
  EMPRUNT_STATUT,
  ajouterFicheEmprunt,
  buildEcritureDeblocage,
  buildEcritureEcheance,
  calculerTableauEmprunt,
  genererEcritureDeblocage,
  genererEcritureEcheance,
  normalizeSaisieEmprunts,
  regenererTableauEmprunt,
  totalInteretsTableau,
} from '../src/lib/comptabilite/saisieEmprunts.js';

function comptaBase() {
  const c = emptyComptabilite();
  c.journaux = buildJournauxDefault();
  c.planComptable = [
    { numero: '164000', libelle: 'Emprunt banque', classe: '1', actif: true },
    { numero: '661160', libelle: 'Intérêts emprunts', classe: '6', actif: true },
    { numero: '512000', libelle: 'Banque', classe: '5', actif: true },
    { numero: '627200', libelle: 'Frais emprunt', classe: '6', actif: true },
  ];
  return c;
}

const ficheTest = {
  montantEmprunte: 120000,
  tauxAnnuel: 3,
  dureeMois: 12,
  differeMois: 0,
  modeRemboursement: EMPRUNT_MODE.MENSUALITES_CONSTANTES,
  periodicite: 'mensuel',
  datePremiereEcheance: '2026-01-05',
  jourEcheance: 5,
};

describe('saisieEmprunts', () => {
  it('calcule un tableau mensualités constantes sur 12 mois', () => {
    const rows = calculerTableauEmprunt(ficheTest);
    expect(rows).toHaveLength(12);
    expect(rows[0].capitalDebut).toBe(120000);
    expect(rows[11].capitalFin).toBe(0);
    expect(totalInteretsTableau(ficheTest)).toBeGreaterThan(0);
  });

  it('calcule in fine : intérêts puis capital final', () => {
    const rows = calculerTableauEmprunt({
      ...ficheTest,
      modeRemboursement: EMPRUNT_MODE.IN_FINE,
    });
    expect(rows).toHaveLength(12);
    expect(rows[10].capitalRembourse).toBe(0);
    expect(rows[11].capitalRembourse).toBe(120000);
  });

  it('génère écriture de déblocage équilibrée', () => {
    let compta = comptaBase();
    compta = ajouterFicheEmprunt(compta, {
      libelle: 'Prêt immo',
      organisme: 'Crédit Agricole',
      montantEmprunte: '50000',
      tauxAnnuel: '2.5',
      dureeMois: 240,
      compteEmprunt: '164000',
      compteInterets: '661160',
      compteBanque: '512000',
      dateDeblocage: '2026-01-15',
      datePremiereEcheance: '2026-02-05',
    });
    const f = compta.emprunts[0];
    const ec = buildEcritureDeblocage(compta, f);
    expect(ec.totalDebit).toBe(ec.totalCredit);
    expect(ec.lignes.some((l) => numerosCompteEgaux(l.compteNumero, '164000') && l.credit === 50000)).toBe(
      true,
    );
  });

  it('déblocage + échéance en brouillard puis comptabilisation', () => {
    let compta = comptaBase();
    compta = ajouterFicheEmprunt(compta, {
      libelle: 'Crédit pro',
      organisme: 'BNP',
      montantEmprunte: '10000',
      tauxAnnuel: '4',
      dureeMois: 6,
      compteEmprunt: '164000',
      compteInterets: '661160',
      compteBanque: '512000',
      dateDeblocage: '2026-01-01',
      datePremiereEcheance: '2026-02-05',
    });
    const id = compta.emprunts[0].id;

    const rTab = regenererTableauEmprunt(compta, id);
    expect(rTab.ok).toBe(true);
    compta = rTab.compta;

    const rDeb = genererEcritureDeblocage(compta, id);
    expect(rDeb.ok).toBe(true);
    compta = rDeb.compta;
    expect(compta.saisieEcritures).toHaveLength(1);

    const saisieDebId = compta.emprunts[0].saisieDeblocageId;
    compta = basculerSaisieEcritureEnBrouillon(compta, saisieDebId).compta;
    compta = comptabiliserSaisieEcriture(compta, saisieDebId).compta;
    normalizeSaisieEmprunts(compta);
    expect(compta.emprunts[0].statut).toBe(EMPRUNT_STATUT.ACTIF);

    const ech1 = compta.emprunts[0].echeances[0];
    const ecEch = buildEcritureEcheance(compta, compta.emprunts[0], ech1);
    expect(ecEch.totalDebit).toBe(ecEch.totalCredit);

    const rEch = genererEcritureEcheance(compta, id, ech1.numero);
    expect(rEch.ok).toBe(true);
    expect(rEch.compta.saisieEcritures).toHaveLength(2);
  });
});
