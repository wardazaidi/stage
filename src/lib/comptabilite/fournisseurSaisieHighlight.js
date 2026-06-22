import { foldTiersSearchText } from './fournisseurSaisie.js';

/**
 * Découpe un libellé pour surligner la partie correspondant à la recherche.
 * @returns {Array<{ text: string, match: boolean }>}
 */
export function highlightLibelleTiersParts(libelle, query) {
  const text = String(libelle ?? '');
  const q = foldTiersSearchText(query).replace(/ /g, '');
  if (!q || q.length < 1) return [{ text, match: false }];

  const folded = foldTiersSearchText(text);
  const idx = folded.indexOf(q);
  if (idx < 0) {
    const tokens = foldTiersSearchText(query).split(' ').filter((t) => t.length >= 2);
    for (const t of tokens) {
      const i = folded.indexOf(t);
      if (i >= 0) {
        return [
          { text: text.slice(0, i), match: false },
          { text: text.slice(i, i + t.length), match: true },
          { text: text.slice(i + t.length), match: false },
        ].filter((p) => p.text.length > 0);
      }
    }
    return [{ text, match: false }];
  }

  return [
    { text: text.slice(0, idx), match: false },
    { text: text.slice(idx, idx + q.length), match: true },
    { text: text.slice(idx + q.length), match: false },
  ].filter((p) => p.text.length > 0);
}
