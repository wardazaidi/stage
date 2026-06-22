import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate,
  buildClientFromEtablissement,
  buildEmetteurFromJuridique,
  enrichirDocumentCommercial,
  normalizeIban,
  recalcTvaParTaux,
  validerMetaCommercial,
  validateIbanFormat,
} from '../src/lib/gestionCommerciale/gestionCommercialeDoc.js';

describe('gestionCommercialeDoc', () => {
  it('buildEmetteurFromJuridique inclut adresse et TVA', () => {
    const e = buildEmetteurFromJuridique(
      {
        raisonSociale: 'ACME',
        siret: '12345678901234',
        formeJuridique: 'SAS',
        capitalSocial: 1000,
        adresse: '1 rue Test',
        codePostal: '75001',
        ville: 'Paris',
        numeroRCS: '123456789',
      },
      'FR12345678901',
    );
    expect(e.denomination).toBe('ACME');
    expect(e.numeroTVA).toBe('FR12345678901');
    expect(e.ville).toBe('Paris');
  });

  it('enrichirDocumentCommercial calcule validité devis', () => {
    const doc = enrichirDocumentCommercial({
      doc: {
        numero: 'DEV-0001',
        lignes: [{ quantite: 1, prixUnitaireHT: 100, tauxTVA: 20 }],
        dateCreation: '2025-06-01',
      },
      type: 'devis',
      codeExercice: 'EX25',
      emetteur: buildEmetteurFromJuridique({ raisonSociale: 'X' }),
      client: buildClientFromEtablissement({ denomination: 'Client', siret: '98765432109876' }),
      meta: { validiteJours: 15, objet: 'Mission' },
    });
    expect(doc.dateValidite).toBe('2025-06-16');
    expect(doc.objet).toBe('Mission');
    expect(doc.tvaParTaux).toHaveLength(1);
    expect(doc.tvaParTaux[0].taux).toBe(20);
  });

  it('addDaysToIsoDate', () => {
    expect(addDaysToIsoDate('2025-01-31', 1)).toBe('2025-02-01');
  });

  it('recalcTvaParTaux ventile plusieurs taux', () => {
    const rows = recalcTvaParTaux([
      { quantite: 1, prixUnitaireHT: 100, tauxTVA: 20 },
      { quantite: 2, prixUnitaireHT: 50, tauxTVA: 10 },
    ]);
    expect(rows).toHaveLength(2);
  });

  it('validerMetaCommercial exige le bon de commande si obligatoire', () => {
    expect(
      validerMetaCommercial({ bonCommandeObligatoire: true, referenceCommande: '' }).ok,
    ).toBe(false);
    expect(
      validerMetaCommercial({ bonCommandeObligatoire: true, referenceCommande: 'BC-99' }).ok,
    ).toBe(true);
  });

  it('normalizeIban et validateIbanFormat', () => {
    expect(normalizeIban('fr76 3000')).toBe('FR763000');
    expect(validateIbanFormat('FR7630006000011234567890189').ok).toBe(true);
  });

  it('enrichirDocumentCommercial inclut IBAN et mode règlement', () => {
    const doc = enrichirDocumentCommercial({
      doc: { numero: 'FAC-1', lignes: [] },
      type: 'facture',
      codeExercice: 'EX',
      emetteur: buildEmetteurFromJuridique({ raisonSociale: 'X', siret: '12345678901234' }),
      client: buildClientFromEtablissement({ denomination: 'C', siret: '98765432109876' }),
      meta: {
        modeReglement: 'virement',
        iban: 'FR7630006000011234567890189',
        bic: 'BNPAFRPP',
      },
    });
    expect(doc.modeReglement).toBe('virement');
    expect(doc.emetteur.iban).toBe('FR7630006000011234567890189');
  });
});
