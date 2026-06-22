import { describe, expect, it } from 'vitest';
import { paletteLettrage, fondLigneGroupeLettrage } from '../src/lib/comptabilite/lettrageAffichage.js';

describe('lettrageAffichage', () => {
  it('même code LET → même palette', () => {
    expect(paletteLettrage('AAA')).toEqual(paletteLettrage('AAA'));
    expect(paletteLettrage('AAA')).not.toEqual(paletteLettrage('AAB'));
  });

  it('fondLigneGroupeLettrage ajoute une bande latérale', () => {
    const s = fondLigneGroupeLettrage('AAA', '#fff');
    expect(s.boxShadow).toContain('inset');
    expect(s.background).not.toBe('#fff');
  });
});
