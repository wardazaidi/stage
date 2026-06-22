/**
 * Ratio de complétion d'une fiche associé (hors codeInterne), pour les règles de suppression.
 * @returns {number} entre 0 et 1
 */
export function associeDataCompletionRatio(row) {
  if (!row || typeof row !== 'object') return 0;
  const strKeys = [
    'titre',
    'nom',
    'prenom',
    'email',
    'telephone',
    'societeDenomination',
    'societeSIRET',
    'societeForme',
    'representantNom',
    'representantPrenom',
    'representantFonction',
    'dateEntree',
    'dateSortie',
    'adresse',
    'codePostal',
    'ville',
  ];
  let filled = 0;
  const total = strKeys.length + 2;
  for (const k of strKeys) {
    if (String(row[k] ?? '').trim() !== '') filled += 1;
  }
  const np = Number(row.nombreParts);
  if (Number.isFinite(np) && np !== 0) filled += 1;
  const mp = Number(row.montantParts);
  if (Number.isFinite(mp) && mp !== 0) filled += 1;
  return total > 0 ? filled / total : 0;
}

/** Strictement au-delà de 10 % : suppression interdite */
export function associeDeletionBlockedOverTenPercent(row) {
  return associeDataCompletionRatio(row) > 0.1;
}
