/**
 * Sous-comptes PCG intégrés au catalogue développé (8 caractères).
 * Convention TVA : racine + taux sans décimale (ex. 44571020 = collectée 20 %).
 * Ventes : 701000 / 704000 / 706000 / 707000 + suffixe taux (ex. 70700020).
 */
import { SOUS_COMPTES_TVA_COLLECTEE_PCG } from './tvaComptesPcg.js';
import { sousComptesVentesPcgPourCatalogue } from './tvaVentesPcg.js';

/** Sous-comptes 445660 — TVA déductible par taux. */
export const SOUS_COMPTES_TVA_DEDUCTIBLE_PCG = [
  { numero: '44566020', libelle: 'TVA déductible 20 %', taux: 20 },
  { numero: '44566010', libelle: 'TVA déductible 10 %', taux: 10 },
  { numero: '44566055', libelle: 'TVA déductible 5,5 %', taux: 5.5 },
  { numero: '44566021', libelle: 'TVA déductible 2,1 %', taux: 2.1 },
];

/** N° de compte TVA déductible pour un taux (sous-compte 445660…). */
export function compteTvaDeductibleParTaux(taux) {
  const t = Number(taux);
  if (!Number.isFinite(t)) return '445660';
  const row = SOUS_COMPTES_TVA_DEDUCTIBLE_PCG.find((r) => r.taux === t);
  return row?.numero || '445660';
}

/**
 * Sous-comptes à intégrer systématiquement au plan PCG (catalogue + fusion).
 * @returns {{ numero: string, libelle: string, classe: string, type: string }[]}
 */
export function sousComptesPcgPourCatalogue() {
  const rows = [];
  for (const r of SOUS_COMPTES_TVA_COLLECTEE_PCG) {
    rows.push({
      numero: r.numero,
      libelle: r.libelle,
      classe: '4',
      type: 'passif',
    });
  }
  for (const r of SOUS_COMPTES_TVA_DEDUCTIBLE_PCG) {
    rows.push({
      numero: r.numero,
      libelle: r.libelle,
      classe: '4',
      type: 'actif',
    });
  }
  for (const r of sousComptesVentesPcgPourCatalogue()) {
    rows.push(r);
  }
  return rows;
}

/** Nombre de sous-comptes intégrés au catalogue PCG. */
export function countSousComptesPcgCatalogue() {
  return sousComptesPcgPourCatalogue().length;
}
