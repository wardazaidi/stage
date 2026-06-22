import { describe, expect, it } from 'vitest';
import { emptyComptabilite } from '../src/lib/comptabilite/comptabiliteTypes.js';
import {
  comptesAmortDuPlan,
  comptesDotationImmoDuPlan,
  comptesImmoDuPlan,
  compteExisteDansReferentielImmo,
  fusionnerComptesPlanEtSaisis,
  referentielPlanImmo,
  resoudreCompteImmoPcg,
} from '../src/lib/comptabilite/planComptableImmoListes.js';

const plan = [
  { numero: '218300', libelle: 'Matériel', actif: true },
  { numero: '281830', libelle: 'Amort matériel', actif: true },
  { numero: '681120', libelle: 'Dotation corp.', actif: true },
  { numero: '401000', libelle: 'Fournisseur', actif: true },
  { numero: '512000', libelle: 'Banque', actif: true },
];

describe('planComptableImmoListes', () => {
  it('extrait les comptes immo, amort et dotation du plan PCG', () => {
    expect(comptesImmoDuPlan(plan).map((c) => c.numero)).toContain('21830000');
    expect(comptesImmoDuPlan(plan).some((c) => c.numero.startsWith('401'))).toBe(false);
    expect(comptesAmortDuPlan(plan)[0].numero).toMatch(/^281/);
    expect(comptesDotationImmoDuPlan(plan)[0].numero).toMatch(/^681/);
  });

  it('n\'ajoute pas à la liste des comptes hors plan PCG', () => {
    const immo = fusionnerComptesPlanEtSaisis(comptesImmoDuPlan(plan), ['219100']);
    expect(immo.some((c) => c.numero === '21830000')).toBe(true);
    expect(immo.some((c) => String(c.numero).startsWith('219100'))).toBe(false);
  });

  it('refuse un compte absent du plan PCG', () => {
    const compta = emptyComptabilite();
    compta.parametres.categorieRevenuSource = 'BIC';
    expect(resoudreCompteImmoPcg(compta, '99999999', 'compteImmo').ok).toBe(false);
    expect(resoudreCompteImmoPcg(compta, '218300', 'compteImmo').ok).toBe(true);
  });

  it('expose le catalogue PCG si le plan dossier est vide', () => {
    const compta = emptyComptabilite();
    compta.parametres.categorieRevenuSource = 'BIC';
    const ref = referentielPlanImmo(compta);
    expect(comptesImmoDuPlan(ref).length).toBeGreaterThan(20);
    expect(comptesAmortDuPlan(ref).length).toBeGreaterThan(10);
    expect(compteExisteDansReferentielImmo(compta, '218300', { classeImmo: true })).toBe(true);
    expect(compteExisteDansReferentielImmo(compta, '281830', { classeImmo: true })).toBe(false);
  });
});
