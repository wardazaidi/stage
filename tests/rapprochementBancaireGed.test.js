import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  ensureSessionRapprochement,
  getSessionRapprochement,
  sessionMoisClotureGed,
  upsertSessionRapprochement,
  gedTagsRapprochement,
} from '../src/lib/comptabilite/rapprochementBancaire.js';

vi.mock('../src/lib/documentIndexedDb.js', () => ({
  removeDocumentRecord: vi.fn().mockResolvedValue(undefined),
  listAllDocuments: vi.fn().mockResolvedValue([]),
  saveDocumentRecord: vi.fn(),
  updateDocumentRecord: vi.fn(),
}));

import { documentGedCorrespondRapprochement, deverrouillerRapprochementGed } from '../src/lib/comptabilite/rapprochementBancaireGed.js';
import { removeDocumentRecord } from '../src/lib/documentIndexedDb.js';

const comptaDemo = { rapprochementsBancaires: [] };

describe('rapprochementBancaireGed', () => {
  beforeEach(() => {
    vi.mocked(removeDocumentRecord).mockClear();
  });

  it('deverrouillerRapprochementGed supprime le document GED', async () => {
    let compta = upsertSessionRapprochement(comptaDemo, {
      ...ensureSessionRapprochement(comptaDemo, '512000', '2025-06'),
      gedDocumentId: 42,
      gedArchiveAt: '2025-06-01T12:00:00Z',
    });
    const r = await deverrouillerRapprochementGed(compta, '512000', '2025-06');
    expect(r.ok).toBe(true);
    expect(removeDocumentRecord).toHaveBeenCalledWith(42);
    expect(sessionMoisClotureGed(getSessionRapprochement(r.compta, '512000', '2025-06'))).toBe(false);
    expect(r.gedDocumentSupprime).toBe(true);
  });

  it('documentGedCorrespondRapprochement par tags', () => {
    const tags = gedTagsRapprochement('512000', '2025-05');
    const doc = { exerciceId: 'ex1', tags };
    expect(documentGedCorrespondRapprochement(doc, 'ex1', '512000', '2025-05')).toBe(true);
    expect(documentGedCorrespondRapprochement(doc, 'ex2', '512000', '2025-05')).toBe(false);
    expect(documentGedCorrespondRapprochement(doc, 'ex1', '512001', '2025-05')).toBe(false);
  });
});
