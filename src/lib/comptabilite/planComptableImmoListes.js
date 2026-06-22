/**
 * Listes de comptes du plan PCG pour le module immobilisations (suggestions datalist).
 */
import {
  formatNumeroComptePcg,
  mergePlanWithCatalog,
  normalizeNumeroCompte,
  numerosCompteEgaux,
  resolveComptePlanParSaisie,
} from './pcgDefaults.js';

const IMMO_CHAMPS_COMPTE = ['compteImmo', 'compteAmort', 'compteDotation'];

function formatCompteImmoAffiche(numero) {
  return normalizeNumeroCompte(numero) || '';
}

function sousEnsembleComptesImmo(plan, field) {
  const actifs = (plan || []).filter((c) => c && c.actif !== false);
  if (field === 'compteImmo') {
    return actifs.filter((c) => {
      const n = String(c.numero || '');
      if (n.startsWith('28') || n.startsWith('29')) return false;
      return /^2[0-7]/.test(n);
    });
  }
  if (field === 'compteAmort') {
    return actifs.filter((c) => String(c.numero || '').startsWith('28'));
  }
  if (field === 'compteDotation') {
    return actifs.filter((c) => String(c.numero || '').startsWith('681'));
  }
  return [];
}

function triComptes(a, b) {
  return String(a.numero).localeCompare(String(b.numero), 'fr');
}

function compteActif(c) {
  return c && c.actif !== false;
}

/**
 * @param {object[]} planComptable
 * @param {(c: object) => boolean} predicate
 * @returns {{ numero: string, libelle: string }[]}
 */
export function filtrerComptesPlan(planComptable, predicate) {
  return (planComptable || [])
    .filter((c) => compteActif(c) && predicate(c))
    .map((c) => ({
      numero: formatNumeroComptePcg(c.numero) || String(c.numero || ''),
      libelle: String(c.libelle || '').trim(),
    }))
    .filter((c) => c.numero)
    .sort(triComptes);
}

/** Comptes d'immobilisation : classe 2 hors 28/29 (amortissements). */
export function comptesImmoDuPlan(planComptable) {
  return filtrerComptesPlan(planComptable, (c) => {
    const n = String(c.numero || '');
    if (!/^2[0-7]/.test(n)) return false;
    if (n.startsWith('28') || n.startsWith('29')) return false;
    return true;
  });
}

/** Comptes d'amortissement (28…). */
export function comptesAmortDuPlan(planComptable) {
  return filtrerComptesPlan(planComptable, (c) => String(c.numero || '').startsWith('28'));
}

/** Comptes de dotation aux amortissements corporels (681…). */
export function comptesDotationImmoDuPlan(planComptable) {
  return filtrerComptesPlan(planComptable, (c) => String(c.numero || '').startsWith('681'));
}

/**
 * Plan PCG + numéros déjà saisis sur des fiches (sans doublon).
 * @param {{ numero: string, libelle: string }[]} planListe
 * @param {string[]} numerosSaisis
 */
/** Catégorie de revenu liée au plan PCG du dossier. */
export function categorieRevenuDepuisCompta(compta) {
  return String(compta?.parametres?.categorieRevenuSource || 'BIC').trim() || 'BIC';
}

/**
 * Plan effectif pour l'immo : plan du dossier fusionné avec le catalogue PCG (socle ANC).
 */
export function referentielPlanImmo(compta) {
  const cat = categorieRevenuDepuisCompta(compta);
  return mergePlanWithCatalog(compta?.planComptable || [], cat);
}

/** Vérifie qu'un n° saisi existe dans le référentiel PCG (compte actif). */
export function compteExisteDansReferentielImmo(compta, numero, { prefixe, classeImmo } = {}) {
  const field = classeImmo ? 'compteImmo' : prefixe === '28' ? 'compteAmort' : prefixe === '681' ? 'compteDotation' : null;
  if (!field) return resoudreCompteImmoPcg(compta, numero, 'compteImmo').ok;
  return resoudreCompteImmoPcg(compta, numero, field).ok;
}

/**
 * Résout une saisie vers un compte du plan PCG (immobilisation, amortissement ou dotation).
 * @returns {{ ok: true, numero: string, libelle: string } | { ok: false, error: string }}
 */
export function resoudreCompteImmoPcg(compta, numero, field) {
  if (!IMMO_CHAMPS_COMPTE.includes(field)) {
    return { ok: false, error: 'Champ compte invalide' };
  }
  const raw = normalizeNumeroCompte(numero);
  if (!raw) return { ok: true, numero: '', libelle: '' };

  const plan = referentielPlanImmo(compta);
  const subset = sousEnsembleComptesImmo(plan, field);
  const hit = resolveComptePlanParSaisie(subset, raw);

  if (!hit) {
    const msg =
      field === 'compteImmo'
        ? 'Compte d\'immobilisation absent du plan PCG (classe 2, hors 28/29). Choisissez une proposition.'
        : field === 'compteAmort'
          ? 'Compte d\'amortissement absent du plan PCG (28…). Choisissez une proposition.'
          : 'Compte de dotation absent du plan PCG (681…). Choisissez une proposition.';
    return { ok: false, error: msg };
  }

  return {
    ok: true,
    numero: formatCompteImmoAffiche(hit.numero),
    libelle: String(hit.libelle || '').trim(),
  };
}

/** Valide et normalise les comptes d'une patch fiche immo. */
export function validerPatchComptesImmoPcg(compta, patch) {
  const errors = [];
  const resolved = { ...patch };
  for (const field of IMMO_CHAMPS_COMPTE) {
    if (patch[field] === undefined) continue;
    const r = resoudreCompteImmoPcg(compta, patch[field], field);
    if (!r.ok) errors.push(r.error);
    else resolved[field] = r.numero;
  }
  return { ok: errors.length === 0, errors, patch: resolved };
}

/**
 * Liste PCG uniquement (aucun compte hors plan ajouté depuis les fiches).
 * @deprecated Préférer comptesImmoDuPlan(referentielPlanImmo(compta)) — conservé pour compatibilité tests.
 */
export function fusionnerComptesPlanEtSaisis(planListe, numerosSaisis = []) {
  const map = new Map();
  for (const c of planListe) {
    if (c?.numero) map.set(c.numero, c);
  }
  const planNums = new Set(map.keys());
  for (const raw of numerosSaisis) {
    const n = formatNumeroComptePcg(raw) || String(raw || '').trim();
    if (!n) continue;
    const connu = [...planNums].some((p) => numerosCompteEgaux(p, n));
    if (connu && !map.has(n)) {
      const canon = [...map.keys()].find((p) => numerosCompteEgaux(p, n));
      if (canon) map.set(canon, map.get(canon));
    }
  }
  return [...map.values()].sort(triComptes);
}
