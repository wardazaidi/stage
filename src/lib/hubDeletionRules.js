/**
 * Règles métier hub : ligne trop renseignée → suppression physique interdite, prévoir une date de sortie.
 */

/** Au-delà de ce seuil (strictement supérieur), la ligne ne peut pas être retirée du tableau sans date de sortie. */
export const HUB_ROW_DELETE_MAX_COMPLETION_PERCENT = 10;

export function isHubRowDeletionForbidden(completionPercent) {
  const n = Number(completionPercent);
  return Number.isFinite(n) && n > HUB_ROW_DELETE_MAX_COMPLETION_PERCENT;
}

/** Valeur pour <input type="date" /> (YYYY-MM-DD) ou chaîne vide. */
export function dateSortieToInputValue(raw) {
  const s = String(raw ?? '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '';
}
