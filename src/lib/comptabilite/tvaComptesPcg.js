/** Compte racine TVA collectée (agrégat — ne pas confondre avec 44571000 exonéré). */
export const COMPTE_TVA_COLLECTEE_RACINE = '445710';

/** Compte racine TVA déductible (agrégat). */
export const COMPTE_TVA_DEDUCTIBLE_RACINE = '445660';

/**
 * Sous-comptes 445710 par taux (convention : 445710 + taux sans décimale, ex. 20 % → 44571020).
 * @type {{ numero: string, libelle: string, taux: number }[]}
 */
export const SOUS_COMPTES_TVA_COLLECTEE_PCG = [
  { numero: '44571020', libelle: 'TVA collectée 20 %', taux: 20 },
  { numero: '44571010', libelle: 'TVA collectée 10 %', taux: 10 },
  { numero: '44571055', libelle: 'TVA collectée 5,5 %', taux: 5.5 },
  { numero: '44571021', libelle: 'TVA collectée 2,1 %', taux: 2.1 },
  { numero: '44571000', libelle: 'TVA collectée exonérée (0 %)', taux: 0 },
];

/** N° de compte TVA collectée pour un taux (sous-compte 445710…). */
export function compteTvaCollecteeParTaux(taux) {
  const t = Number(taux);
  if (!Number.isFinite(t)) return COMPTE_TVA_COLLECTEE_RACINE;
  const row = SOUS_COMPTES_TVA_COLLECTEE_PCG.find((r) => r.taux === t);
  return row?.numero || COMPTE_TVA_COLLECTEE_RACINE;
}
