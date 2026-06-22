/**
 * Affichage et normalisation des raisons sociales / dénominations d’établissements (majuscules).
 * À utiliser à la lecture, à la persistance métier, ou sur l’objet société courant — pas pour
 * altérer arbitrairement d’autres libellés (personnes, intitulés de tâches, etc.).
 */
export function formatDenominationSociale(value) {
  return String(value ?? '').trim().toUpperCase();
}
