import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/lib/documentIndexedDb.js', () => ({
  listAllDocuments: vi.fn().mockResolvedValue([]),
  saveDocumentRecord: vi.fn().mockResolvedValue(501),
  updateDocumentRecord: vi.fn().mockResolvedValue(501),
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
  pieceShouldSyncToGed,
  syncGcPieceToGed,
} from '../src/lib/gestionCommerciale/gestionCommercialeGedSync.js';

describe('gestionCommercialeGedSync', () => {
  it('pieceShouldSyncToGed suit le cycle métier', () => {
    expect(pieceShouldSyncToGed('devis', { statut: 'Transmis' })).toBe(true);
    expect(pieceShouldSyncToGed('devis', { statut: 'Brouillon' })).toBe(false);
    expect(pieceShouldSyncToGed('facture', { statut: 'Envoyée' })).toBe(true);
    expect(pieceShouldSyncToGed('facture', { statut: 'Validée' })).toBe(false);
    expect(pieceShouldSyncToGed('avoir', { statut: 'Émis' })).toBe(true);
  });

  it('syncGcPieceToGed enregistre en GED et retourne un id réel', async () => {
    const doc = {
      numero: 'DEV-0001',
      statut: 'Transmis',
      transmisLe: '2025-06-01',
      clientDenomination: 'Client',
      montantTTC: 120,
      lignes: [],
    };
    const out = await syncGcPieceToGed({
      type: 'devis',
      doc,
      exerciceId: 'ex-demo-1',
      codeExercice: 'EX25',
      emetteur: { denomination: 'DEMO SA' },
    });
    expect(saveDocumentRecord).toHaveBeenCalled();
    const meta = saveDocumentRecord.mock.calls[0]?.[0];
    expect(meta?.fileType).toBe('application/pdf');
    expect(String(meta?.fileName || '')).toMatch(/\.pdf$/i);
    expect(out.gedDocumentId).toBe(501);
    expect(out.gedArchiveAt).toBeTruthy();
  });
});
