/**
 * Document « facture-like » pour les frais kilométriques (un par mois civil validé pour la saisie).
 * Réutilise le recalcul des totaux et le cycle commercial du modèle notes de frais / facture.
 */

import { recalcNdfDocumentTotals, defaultNdfCycleCommercial } from './ndfHubDocument.js';

/**
 * @param {object} opts
 * @param {string} opts.ym — YYYY-MM
 * @param {string} opts.codeExercice
 * @param {string} [opts.raisonSociale]
 * @param {string} [opts.valideeParUserId]
 * @param {string} [opts.valideeParNom]
 * @param {Array<object>} opts.lignes — lignes type facture (désignation, quantité = km, montants HT/TVA/TTC)
 */
export function buildIkMoisValidatedDocument({
  ym,
  codeExercice,
  raisonSociale = '',
  valideeParUserId = '',
  valideeParNom = '',
  lignes = [],
}) {
  const ymOk = String(ym || '').trim().slice(0, 7);
  const code = String(codeExercice || '').replace(/[^\w.-]/g, '').slice(0, 32) || 'EX';
  const jour = new Date().toISOString().split('T')[0];
  const base = {
    numero: `IK-${code}-${ymOk}`,
    statut: 'Validée',
    dateCreation: jour,
    dateValidation: jour,
    valideeParUserId: String(valideeParUserId || ''),
    valideeParNom: String(valideeParNom || ''),
    emetteurSource: 'Société',
    documentType: 'frais_kilometriques_mois',
    objetMois: ymOk,
    raisonSocialeSnapshot: String(raisonSociale || '').trim(),
    lignes: Array.isArray(lignes) ? lignes : [],
    cycleCommercial: defaultNdfCycleCommercial(),
  };
  return recalcNdfDocumentTotals(base);
}
