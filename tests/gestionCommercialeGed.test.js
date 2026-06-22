import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/documentIndexedDb.js', () => ({
  listAllDocuments: vi.fn().mockResolvedValue([]),
  saveDocumentRecord: vi.fn().mockResolvedValue(101),
  updateDocumentRecord: vi.fn().mockResolvedValue(101),
}));

import {
  buildHtmlDocumentCommercial,
  documentGedCorrespondCommercial,
  gedTagsCommercial,
  GC_COMMERCIAL_GED,
  isPlaceholderGedDocumentId,
} from '../src/lib/gestionCommerciale/gestionCommercialeGed.js';

describe('gestionCommercialeGed', () => {
  it('gedTagsCommercial et correspondance document', () => {
    const tags = gedTagsCommercial('facture', 'FAC-0001', 'EX2025');
    const doc = { exerciceId: 'ex1', tags };
    expect(documentGedCorrespondCommercial(doc, 'ex1', 'facture', 'FAC-0001', 'EX2025')).toBe(true);
    expect(documentGedCorrespondCommercial(doc, 'ex2', 'facture', 'FAC-0001', 'EX2025')).toBe(false);
    expect(documentGedCorrespondCommercial(doc, 'ex1', 'devis', 'FAC-0001', 'EX2025')).toBe(false);
  });

  it('isPlaceholderGedDocumentId détecte les ids factices démo', () => {
    expect(isPlaceholderGedDocumentId('demo-ged-dev-1')).toBe(true);
    expect(isPlaceholderGedDocumentId(42)).toBe(false);
    expect(isPlaceholderGedDocumentId('')).toBe(true);
  });

  it('GC_COMMERCIAL_GED pointe vers ventes / gedPiecesVentes', () => {
    expect(GC_COMMERCIAL_GED.rubriqueId).toBe('ventes');
    expect(GC_COMMERCIAL_GED.moduleId).toBe('gedPiecesVentes');
    expect(GC_COMMERCIAL_GED.sousRubriqueByType.facture).toBe('factures_clients');
  });

  it('buildHtmlDocumentCommercial contient titre et client', () => {
    const html = buildHtmlDocumentCommercial({
      titre: 'Devis DEV-0001',
      emetteur: { denomination: 'ACME', siret: '12345678901234' },
      doc: {
        clientDenomination: 'Client Test',
        montantHT: 100,
        montantTVA: 20,
        montantTTC: 120,
        statut: 'Transmis',
        lignes: [{ designation: 'Prestation', quantite: 1, prixUnitaireHT: 100, tauxTVA: 20 }],
      },
      type: 'devis',
      extraLines: ['Transmis le 2025-06-01'],
    });
    expect(html).toContain('Devis DEV-0001');
    expect(html).toContain('Client Test');
    expect(html).toContain('Transmis le 2025-06-01');
  });
});
