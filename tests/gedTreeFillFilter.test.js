import { describe, expect, it } from 'vitest';
import { filterGedTaxonomyByFill } from '../src/lib/ged/gedTreeFillFilter.js';

const taxonomy = [
  {
    id: 'achats',
    modules: [
      {
        moduleId: 'notesDeFrais',
        sousRubriques: [
          { id: 'notes_de_frais', label: 'NDF' },
          { id: 'justificatifs', label: 'Tickets' },
        ],
      },
    ],
  },
];

describe('filterGedTaxonomyByFill', () => {
  it('laisse tout en mode all', () => {
    const counts = new Map([
      ['achats', 1],
      ['achats|notesDeFrais', 1],
      ['achats|notesDeFrais|notes_de_frais', 1],
    ]);
    expect(filterGedTaxonomyByFill(taxonomy, counts, 'all')).toHaveLength(1);
  });

  it('ne garde que les sous-rubriques complètes', () => {
    const counts = new Map([
      ['achats', 1],
      ['achats|notesDeFrais', 1],
      ['achats|notesDeFrais|notes_de_frais', 2],
      ['achats|notesDeFrais|justificatifs', 0],
    ]);
    const out = filterGedTaxonomyByFill(taxonomy, counts, 'filled');
    expect(out[0].modules[0].sousRubriques).toHaveLength(1);
    expect(out[0].modules[0].sousRubriques[0].id).toBe('notes_de_frais');
  });

  it('ne garde que les sous-rubriques vides', () => {
    const counts = new Map([
      ['achats', 0],
      ['achats|notesDeFrais', 0],
      ['achats|notesDeFrais|notes_de_frais', 0],
      ['achats|notesDeFrais|justificatifs', 0],
    ]);
    const out = filterGedTaxonomyByFill(taxonomy, counts, 'empty');
    expect(out[0].modules[0].sousRubriques).toHaveLength(2);
  });
});
