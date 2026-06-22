import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/documentIndexedDb.js', () => ({
  listAllDocuments: vi.fn().mockResolvedValue([]),
  saveDocumentRecord: vi.fn().mockResolvedValue(701),
  updateDocumentRecord: vi.fn().mockResolvedValue(701),
}));

vi.mock('../src/lib/ged/gedHtmlToPdf.js', () => ({
  GED_MODULE_ARCHIVE_MIME: 'application/pdf',
  encodeGedModuleHtmlForArchive: vi.fn(async () => ({
    buffer: new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]).buffer,
    fileType: 'application/pdf',
  })),
}));

import { saveDocumentRecord } from '../src/lib/documentIndexedDb.js';
import {
  ndfShouldSyncToGed,
  ikShouldSyncToGed,
  syncNdfDocumentToGed,
  syncIkMoisDocumentToGed,
} from '../src/lib/ged/gedAchatsFraisGedSync.js';

describe('gedAchatsFraisGedSync', () => {
  it('ndfShouldSyncToGed et ikShouldSyncToGed', () => {
    expect(ndfShouldSyncToGed({ statut: 'Envoyée' })).toBe(true);
    expect(ndfShouldSyncToGed({ statut: 'Validée' })).toBe(false);
    expect(ikShouldSyncToGed({ statut: 'Validée' })).toBe(true);
    expect(ikShouldSyncToGed({ statut: 'Brouillon' })).toBe(false);
  });

  it('syncNdfDocumentToGed enregistre en GED', async () => {
    const out = await syncNdfDocumentToGed({
      doc: {
        numero: 'NDF-EX25',
        statut: 'Envoyée',
        dateCreation: '2025-01-01',
        lignes: [{ libelle: 'Repas', montantHT: 50, montantTVA: 10, montantTTC: 60, tauxTva: 20 }],
        montantHT: 50,
        montantTVA: 10,
        montantTTC: 60,
      },
      exerciceId: 'ex1',
      codeExercice: 'EX25',
      emetteur: { denomination: 'DEMO SA', siret: '12345678901234' },
    });
    expect(saveDocumentRecord).toHaveBeenCalled();
    const ndfMeta = saveDocumentRecord.mock.calls.at(-1)?.[0];
    expect(ndfMeta?.moduleId).toBe('notesDeFrais');
    expect(ndfMeta?.sousRubriqueId).toBe('notes_de_frais');
    expect(out.gedDocumentId).toBe(701);
    expect(ndfMeta?.fileType).toBe('application/pdf');
    expect(String(ndfMeta?.fileName || '')).toMatch(/\.pdf$/i);
  });

  it('syncIkMoisDocumentToGed enregistre en GED', async () => {
    const out = await syncIkMoisDocumentToGed({
      doc: {
        numero: 'IK-EX25-2025-03',
        statut: 'Validée',
        objetMois: '2025-03',
        dateValidation: '2025-03-31',
        lignes: [{ designation: 'IK pro', quantite: 100, prixUnitaireHT: 0.5, tauxTVA: 0, montantHT: 50, montantTVA: 0, montantTTC: 50 }],
        montantHT: 50,
        montantTVA: 0,
        montantTTC: 50,
      },
      ym: '2025-03',
      exerciceId: 'ex1',
      codeExercice: 'EX25',
      emetteur: { denomination: 'DEMO SA' },
    });
    expect(saveDocumentRecord).toHaveBeenCalled();
    const ikMeta = saveDocumentRecord.mock.calls.at(-1)?.[0];
    expect(ikMeta?.moduleId).toBe('fraisKilometriques');
    expect(ikMeta?.sousRubriqueId).toBe('documents_mensuels');
    expect(out.gedDocumentId).toBe(701);
    expect(ikMeta?.fileType).toBe('application/pdf');
    expect(String(ikMeta?.fileName || '')).toMatch(/\.pdf$/i);
  });
});
