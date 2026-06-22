import { describe, expect, it } from 'vitest';
import {
  buildPcg2026CatalogEntries,
  inferPcg2026Type,
  numeroPcg2026SousCompte,
  padNumeroPcg2026,
  PCG_2026_ACCOUNT_COUNT,
} from '../src/lib/comptabilite/pcgCatalog2026.js';
import { PCG_CATALOG_FULL, PCG_CATALOG_VERSION } from '../src/lib/comptabilite/pcgCatalog.js';

describe('pcgCatalog2026', () => {
  it('version ANC 2026', () => {
    expect(PCG_CATALOG_VERSION).toBe('2026-01-01');
    expect(PCG_2026_ACCOUNT_COUNT).toBeGreaterThan(800);
  });

  it('6231 → 62310000 (sous-compte publicité)', () => {
    expect(padNumeroPcg2026('6231')).toBe('62310000');
    expect(numeroPcg2026SousCompte('6231')).toBe('62310000');
    const hit = buildPcg2026CatalogEntries().find((c) => c.numero === '62310000');
    expect(hit?.libelle).toMatch(/Annonces et insertions/i);
  });

  it('6226 honoraires et 6251 voyages présents', () => {
    const nums = new Set(buildPcg2026CatalogEntries().map((c) => c.numero));
    expect(nums.has('62260000')).toBe(true);
    expect(nums.has('62510000')).toBe(true);
  });

  it('inferPcg2026Type classe 6 = charge', () => {
    expect(inferPcg2026Type('6231')).toBe('charge');
    expect(inferPcg2026Type('411')).toBe('actif');
    expect(inferPcg2026Type('401')).toBe('passif');
  });

  it('catalogue fusionné PCG 2026 + TVA', () => {
    expect(PCG_CATALOG_FULL.length).toBeGreaterThan(PCG_2026_ACCOUNT_COUNT);
    expect(PCG_CATALOG_FULL.some((c) => c.numero === '62310000')).toBe(true);
    expect(PCG_CATALOG_FULL.some((c) => c.numero === '44571020')).toBe(true);
  });
});
