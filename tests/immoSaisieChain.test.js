import { describe, expect, it } from 'vitest';
import { IMMO_SAISIE_FIELDS, focusNextImmoField } from '../src/lib/comptabilite/immoSaisieChain.js';

describe('immoSaisieChain', () => {
  it('définit l’ordre Tab / Entrée', () => {
    expect(IMMO_SAISIE_FIELDS[0]).toBe('libelle');
    expect(IMMO_SAISIE_FIELDS).toContain('compteImmo');
    expect(IMMO_SAISIE_FIELDS[IMMO_SAISIE_FIELDS.length - 1]).toBe('pieceFacture');
  });

  it('focusNextImmoField saute les champs absents du DOM', () => {
    const root = {
      querySelector: (sel) => {
        const id = sel.match(/data-immo-field="([^"]+)"/)?.[1];
        if (id === 'libelle' || id === 'valeurOrigine') {
          return { focus: () => {}, select: () => {}, disabled: false, tagName: 'INPUT' };
        }
        return null;
      },
    };
    expect(focusNextImmoField(root, 'libelle')).toBe(true);
  });
});
