import { describe, expect, it } from 'vitest';
import {
  buildGcDemoBundle,
  GC_DEMO_PIECES_COUNT,
  mergeGcDemoIntoBundle,
  exerciceHasGcWardaDemo,
} from '../src/lib/gestionCommerciale/gestionCommercialeDemo.js';
import { buildEmetteurFromJuridique } from '../src/lib/gestionCommerciale/gestionCommercialeDoc.js';

describe('gestionCommercialeDemo', () => {
  const baseOpts = {
    codeExercice: 'EX25',
    emetteur: buildEmetteurFromJuridique({ raisonSociale: 'DEMO SA', siret: '12345678901234' }),
    client: null,
    parametres: { modeReglement: 'virement', iban: '', bic: '', bonCommandeObligatoire: false },
  };

  it('buildGcDemoBundle produit ~30 articles, devis, factures et avoirs', () => {
    const demo = buildGcDemoBundle(baseOpts);
    expect(demo.articles).toHaveLength(GC_DEMO_PIECES_COUNT);
    expect(demo.devis).toHaveLength(GC_DEMO_PIECES_COUNT);
    expect(demo.factures).toHaveLength(GC_DEMO_PIECES_COUNT);
    expect(demo.avoirs).toHaveLength(GC_DEMO_PIECES_COUNT);
    expect(demo.devis.some((d) => d.statut === 'Brouillon')).toBe(true);
    expect(demo.devis.some((d) => d.statut === 'Transmis')).toBe(true);
    expect(demo.devis.some((d) => d.statut === 'Validé')).toBe(true);
    expect(demo.factures.some((f) => f.statut === 'Envoyée')).toBe(true);
    expect(demo.avoirs.some((a) => a.statut === 'Émis')).toBe(true);
    expect(demo.avoirs.some((a) => a.statut === 'Comptabilisé')).toBe(true);
    expect(demo.devis[0].montantTTC).toBeGreaterThan(0);
  });

  it('exerciceHasGcWardaDemo détecte un jeu déjà chargé', () => {
    const demo = buildGcDemoBundle({ ...baseOpts, count: 5 });
    expect(exerciceHasGcWardaDemo(demo, 5)).toBe(true);
    expect(exerciceHasGcWardaDemo({ devis: [] }, 30)).toBe(false);
  });

  it('mergeGcDemoIntoBundle évite les doublons d’articles', () => {
    const demo = buildGcDemoBundle({ ...baseOpts, count: 10 });
    const merged = mergeGcDemoIntoBundle(
      { articles: [demo.articles[0]], devis: [], factures: [], avoirs: [] },
      demo,
    );
    expect(merged.articles).toHaveLength(10);
    expect(merged.devis).toHaveLength(10);
  });
});
