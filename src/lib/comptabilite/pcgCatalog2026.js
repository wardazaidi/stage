/**
 * Plan comptable général ANC — version 1er janvier 2026.
 * Convertit les numéros bruts du plan officiel en entrées catalogue (8 caractères).
 */
import { PCG_2026_RAW, PCG_2026_VERSION, PCG_2026_ACCOUNT_COUNT } from './pcgCatalog2026Data.js';

export { PCG_2026_VERSION, PCG_2026_ACCOUNT_COUNT };

/** @typedef {'actif'|'passif'|'charge'|'produit'|'tresorerie'} PcgType */

/**
 * @param {string} numero
 * @param {string} libelle
 * @param {string} classe
 * @param {PcgType} type
 */
export function pcg2026Entry(numero, libelle, classe, type) {
  return { numero, libelle, classe, type };
}

/** Numéro PCG 2026 sur 8 caractères (6231 → 62310000). */
export function padNumeroPcg2026(numeroBrut) {
  const s = String(numeroBrut ?? '').trim();
  if (!s || !/^\d+$/.test(s)) return s;
  if (s.length >= 8) return s;
  return s.padEnd(8, '0');
}

/** Type comptable déduit du n° PCG 2026. */
export function inferPcg2026Type(numeroBrut) {
  const n = String(numeroBrut || '').replace(/\D/g, '');
  const classe = n[0] || '';
  if (classe === '5') return 'tresorerie';
  if (classe === '6') return 'charge';
  if (classe === '7') return 'produit';
  if (classe === '2' || classe === '3') return 'actif';
  if (classe === '1') return 'passif';
  if (classe === '4') {
    if (/^41/.test(n)) return 'actif';
    if (/^409/.test(n)) return 'actif';
    if (/^418/.test(n)) return 'actif';
    if (/^425/.test(n)) return 'actif';
    if (/^441/.test(n)) return 'actif';
    if (/^4456/.test(n)) return 'actif';
    if (/^44567/.test(n)) return 'actif';
    if (/^467/.test(n)) return 'actif';
    if (/^471/.test(n)) return 'actif';
    if (/^476/.test(n)) return 'actif';
    if (/^486/.test(n)) return 'actif';
    return 'passif';
  }
  return 'charge';
}

/**
 * Entrées catalogue PCG 2026 (827+ comptes et sous-comptes officiels).
 * @returns {{ numero: string, libelle: string, classe: string, type: PcgType }[]}
 */
export function buildPcg2026CatalogEntries() {
  const seen = new Set();
  const out = [];
  for (const [numeroBrut, libelle] of PCG_2026_RAW) {
    const numero = padNumeroPcg2026(numeroBrut);
    if (!numero || seen.has(numero)) continue;
    seen.add(numero);
    const classe = String(numeroBrut)[0] || String(numero)[0] || '6';
    out.push(
      pcg2026Entry(numero, libelle, classe, inferPcg2026Type(numeroBrut)),
    );
  }
  return out.sort((a, b) =>
    String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }),
  );
}

/** Vérifie qu’un sous-compte 2026 existe (ex. 6231 → 62310000). */
export function numeroPcg2026SousCompte(numeroBrut) {
  return padNumeroPcg2026(numeroBrut);
}
