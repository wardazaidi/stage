/**
 * Association comptes de vente (classe 7) ↔ code / compte TVA collectée.
 */
import { findComptePlanAny, normalizeNumeroCompte } from './pcgDefaults.js';
import { findCodeTva } from './tvaDefaults.js';
import { compteTvaCollecteeParTaux } from './tvaComptesPcg.js';
import { inferCodeTvaFromCompteVente } from './tvaVentesPcg.js';

/** Id du code TVA par défaut (TVA20, sinon premier actif). */
export function defaultCodeTvaId(codesTva) {
  const t =
    (codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (codesTva || []).find((c) => c.actif !== false);
  return t?.id || null;
}

function isCompteProduit(num) {
  const n = normalizeNumeroCompte(num);
  return n.startsWith('7');
}

/**
 * @param {object} compta
 * @param {string} numeroCompte
 */
export function resolveTvaPourCompteProduit(compta, numeroCompte) {
  const plan = compta?.planComptable || [];
  const compte = findComptePlanAny(plan, numeroCompte);
  if (!compte || !isCompteProduit(compte.numero)) return null;

  const codeTva = findCodeTva(compta?.codesTva, compte.codeTvaId);
  if (!codeTva) return null;

  return {
    compteProduit: normalizeNumeroCompte(compte.numero),
    codeTvaId: codeTva.id,
    code: codeTva.code,
    taux: Number(codeTva.taux) || 0,
    compteTvaCollectee:
      normalizeNumeroCompte(codeTva.compteTvaCollectee) ||
      compteTvaCollecteeParTaux(codeTva.taux),
  };
}

/** Comptes produits actifs sans code TVA associé. */
export function listComptesProduitSansTva(compta) {
  return (compta?.planComptable || []).filter(
    (c) =>
      c.actif !== false &&
      isCompteProduit(c.numero) &&
      !c.auxiliaireTiers &&
      !findCodeTva(compta?.codesTva, c.codeTvaId),
  );
}

/**
 * Attribue le code TVA aux comptes de vente sans association
 * (sous-comptes 701/704/706/707 par taux, puis TVA20 par défaut).
 * @returns {{ compta: object, changed: boolean, assignes: number }}
 */
export function ensureComptesProduitTvaAssociation(compta) {
  if (!compta) return { compta, changed: false, assignes: 0 };
  const defId = defaultCodeTvaId(compta.codesTva);
  if (!defId) return { compta, changed: false, assignes: 0 };

  let assignes = 0;
  const plan = compta.planComptable || [];
  for (const c of plan) {
    if (c.actif === false || !isCompteProduit(c.numero) || c.auxiliaireTiers) continue;
    if (findCodeTva(compta.codesTva, c.codeTvaId)) continue;

    const codeFromNumero = inferCodeTvaFromCompteVente(c.numero);
    const codeFromHint = c.codeTvaHint ? String(c.codeTvaHint).trim() : null;
    const code = codeFromNumero || codeFromHint;
    const tva = code ? findCodeTva(compta.codesTva, code) : null;
    if (tva) {
      c.codeTvaId = tva.id;
      assignes += 1;
      continue;
    }

    c.codeTvaId = defId;
    assignes += 1;
  }
  return { compta, changed: assignes > 0, assignes };
}

/** Met à jour le code TVA d’un compte produit du plan. */
export function setCodeTvaCompteProduit(compta, compteId, codeTvaId) {
  const plan = [...(compta.planComptable || [])];
  const i = plan.findIndex((c) => c.id === compteId);
  if (i < 0) return { ok: false, message: 'Compte introuvable' };
  if (!isCompteProduit(plan[i].numero)) {
    return { ok: false, message: 'Seuls les comptes de vente (classe 7) acceptent une TVA collectée.' };
  }
  if (codeTvaId && !findCodeTva(compta.codesTva, codeTvaId)) {
    return { ok: false, message: 'Code TVA invalide' };
  }
  plan[i] = { ...plan[i], codeTvaId: codeTvaId || null };
  return { ok: true, compta: { ...compta, planComptable: plan }, compte: plan[i] };
}

/** Libellé court pour affichage plan / contrôle. */
export function libelleAssociationTvaProduit(compta, comptePlan) {
  const codeTva = findCodeTva(compta?.codesTva, comptePlan?.codeTvaId);
  if (!codeTva) return '— à spécifier';
  return `${codeTva.code} → ${codeTva.compteTvaCollectee || '445710'}`;
}

/**
 * Pour une écriture, mappe chaque compte produit présent vers sa meta TVA.
 * @param {object} compta
 * @param {object[]} mouvementsEcriture
 */
export function mapProduitsTvaEcriture(compta, mouvementsEcriture) {
  const map = new Map();
  for (const m of mouvementsEcriture || []) {
    const num = normalizeNumeroCompte(m.compteNumero);
    if (!num.startsWith('7')) continue;
    const meta = resolveTvaPourCompteProduit(compta, num);
    if (meta) map.set(num, meta);
  }
  return map;
}
