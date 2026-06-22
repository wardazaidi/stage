/**
 * Plan comptable général (PCG) — socle par catégorie de revenu (exercice.fiscal.categorieRevenu).
 */
import { newId } from './comptabiliteTypes.js';
import {
  PCG_CATALOG_FULL,
  PCG_CLASS_LABELS,
  PCG_PROFILE_EXTRA,
  PCG_TYPE_LABELS,
} from './pcgCatalog.js';
import { sousComptesPcgPourCatalogue } from './pcgSousComptes.js';

export { PCG_CLASS_LABELS, PCG_TYPE_LABELS };

/** Longueur minimale des n° de compte numériques (plan PCG et écritures). */
export const LONGUEUR_NUMERO_COMPTE_PCG = 8;

const PROFILE_DEFAULTS = {
  BIC: { compteChargeDefault: '607000', compteProduitDefault: '70700020', compteFournisseur: '401000', compteClient: '411000', compteBanque: '512000' },
  BNC: { compteChargeDefault: '622600', compteProduitDefault: '70600020', compteFournisseur: '401000', compteClient: '411000', compteBanque: '512000' },
  BA: { compteChargeDefault: '601100', compteProduitDefault: '70100020', compteFournisseur: '401000', compteClient: '411000', compteBanque: '512000' },
  RFONC: { compteChargeDefault: '613500', compteProduitDefault: '708200', compteFournisseur: '401000', compteClient: '411000', compteBanque: '512000' },
  Association: { compteChargeDefault: '606400', compteProduitDefault: '756000', compteFournisseur: '401000', compteClient: '411000', compteBanque: '512000' },
};

function dedupeAccounts(rows) {
  const seen = new Set();
  const out = [];
  for (const row of rows) {
    if (!row?.numero || seen.has(row.numero)) continue;
    seen.add(row.numero);
    out.push(row);
  }
  return out;
}

function toPlanEntries(rows) {
  return alignPlanComptableNumeros(
    dedupeAccounts(rows).map((row) => ({
      id: newId('pcg'),
      numero: formatNumeroComptePcg(row.numero),
      libelle: row.libelle,
      classe: row.classe,
      type: row.type,
      actif: true,
    })),
  );
}

/**
 * Catalogue PCG développé + extras selon catégorie de revenu.
 * @param {string} [categorieRevenu]
 * @param {{ mode?: 'full'|'essential' }} [opts]
 */
export function buildPlanComptableForCategorie(categorieRevenu, opts = {}) {
  const cat = String(categorieRevenu || 'BIC').trim() || 'BIC';
  const extras = PCG_PROFILE_EXTRA[cat] || [];
  const rows = [...PCG_CATALOG_FULL, ...extras];
  return ensureSousComptesPcgInPlan(toPlanEntries(rows));
}

/** Ajoute les sous-comptes PCG absents du plan (TVA par taux, etc.). */
export function ensureSousComptesPcgInPlan(plan) {
  const byNumero = new Map();
  for (const row of plan || []) {
    if (!row?.numero) continue;
    const n = formatNumeroComptePcg(row.numero);
    byNumero.set(n, { ...row, numero: n });
  }
  for (const sc of sousComptesPcgPourCatalogue()) {
    const n = formatNumeroComptePcg(sc.numero);
    const existingKey = [...byNumero.keys()].find((k) => numerosCompteEgaux(k, n));
    if (existingKey) continue;
    byNumero.set(n, {
      id: newId('pcg'),
      numero: n,
      libelle: sc.libelle,
      classe: sc.classe,
      type: sc.type,
      actif: true,
      codeTvaHint: sc.codeTva || null,
    });
  }
  return alignPlanComptableNumeros(
    Array.from(byNumero.values()).sort((a, b) =>
      String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }),
    ),
  );
}

/** Fusionne le catalogue PCG avec un plan existant (conserve les comptes personnalisés). */
export function mergePlanWithCatalog(existingPlan, categorieRevenu) {
  const catalog = buildPlanComptableForCategorie(categorieRevenu);
  const byNumero = new Map();
  for (const row of catalog) {
    byNumero.set(row.numero, { ...row });
  }
  for (const row of existingPlan || []) {
    if (!row?.numero) continue;
    const n = formatNumeroComptePcg(row.numero);
    const existingKey = [...byNumero.keys()].find((k) => numerosCompteEgaux(k, n));
    if (existingKey) {
      const base = byNumero.get(existingKey);
      byNumero.delete(existingKey);
      byNumero.set(n, {
        ...base,
        id: row.id || base.id,
        numero: n,
        libelle: String(row.libelle || '').trim() ? row.libelle : base.libelle,
        classe: row.classe || base.classe,
        type: row.type || base.type,
        actif: row.actif !== false,
        codeTvaId: row.codeTvaId || base.codeTvaId || null,
      });
    } else {
      byNumero.set(n, {
        id: row.id || newId('pcg'),
        numero: n,
        libelle: row.libelle || '',
        classe: row.classe || String(n)[0] || '6',
        type: row.type || 'charge',
        actif: row.actif !== false,
        codeTvaId: row.codeTvaId || null,
      });
    }
  }
  return ensureSousComptesPcgInPlan(
    alignPlanComptableNumeros(
      Array.from(byNumero.values()).sort((a, b) =>
        String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }),
      ),
    ),
  );
}

function typeCompteOrphelinMouvemente(numero) {
  const c = String(numero || '').replace(/\D/g, '')[0];
  if (c === '7') return 'produit';
  if (c === '6') return 'charge';
  return 'bilan';
}

function comptePresentDansPlan(plan, numero) {
  const n = formatNumeroComptePcg(numero);
  if (!n) return false;
  return (plan || []).some((c) => c.actif !== false && numerosCompteEgaux(c.numero, n));
}

function numeroDejaVu(seen, numero) {
  const n = formatNumeroComptePcg(numero);
  if (!n) return false;
  return [...seen].some((s) => numerosCompteEgaux(s, n));
}

/**
 * Réinjecte dans le plan les comptes mouvementés absents du catalogue (tous exercices confondus).
 * @param {object[]} plan
 * @param {string} categorieRevenu
 * @param {{ numeros?: Set|Array, planRows?: object[] }} mouvementes
 */
export function ensureComptesMouvementesDansPlan(plan, categorieRevenu, mouvementes) {
  const cat = String(categorieRevenu || 'BIC').trim() || 'BIC';
  const base = plan || [];
  const numeros =
    mouvementes?.numeros instanceof Set
      ? mouvementes.numeros
      : new Set(mouvementes?.numeros || []);
  if (!numeros.size) return base;

  const isMoved = (numero) => [...numeros].some((m) => numerosCompteEgaux(m, numero));
  const toAdd = [];
  const seen = new Set();

  for (const row of mouvementes?.planRows || []) {
    if (!row?.numero || row.actif === false) continue;
    const n = formatNumeroComptePcg(row.numero);
    if (!n || !isMoved(n) || comptePresentDansPlan(base, n) || numeroDejaVu(seen, n)) continue;
    seen.add(n);
    toAdd.push({
      ...row,
      numero: n,
      actif: row.actif !== false,
    });
  }

  for (const m of numeros) {
    const n = formatNumeroComptePcg(m);
    if (!n || comptePresentDansPlan(base, n) || numeroDejaVu(seen, n)) continue;
    seen.add(n);
    toAdd.push({
      id: newId('pcg'),
      numero: n,
      libelle: `Compte ${n}`,
      classe: String(n).replace(/\D/g, '')[0] || '6',
      type: typeCompteOrphelinMouvemente(n),
      actif: true,
      custom: true,
    });
  }

  if (!toAdd.length) return base;
  return mergePlanWithCatalog([...base, ...toAdd], cat);
}

/** Recharge le catalogue PCG en conservant les comptes mouvementés (exercice courant et passés). */
export function rebuildPlanPcgPreservingMouvementes(categorieRevenu, mouvementes) {
  const cat = String(categorieRevenu || 'BIC').trim() || 'BIC';
  const base = buildPlanComptableForCategorie(cat);
  return ensureComptesMouvementesDansPlan(base, cat, mouvementes);
}

export function getParametresDefaultsForCategorie(categorieRevenu) {
  const cat = String(categorieRevenu || 'BIC').trim() || 'BIC';
  const raw = { ...(PROFILE_DEFAULTS[cat] || PROFILE_DEFAULTS.BIC) };
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    out[k] = formatNumeroComptePcg(v);
  }
  return out;
}

export function findComptePlan(plan, numero) {
  const n = normalizeNumeroCompte(numero);
  if (!n) return null;
  return (plan || []).find((c) => c.actif !== false && numerosCompteEgaux(c.numero, n)) || null;
}

export function normalizeNumeroCompte(numero) {
  return String(numero ?? '')
    .trim()
    .replace(/\s/g, '');
}

/**
 * Formate un n° de compte numérique sur 8 caractères (zéros finaux).
 * Les comptes auxiliaires alphanumériques (ex. 401FREE) sont inchangés.
 */
export function formatNumeroComptePcg(numero) {
  const n = normalizeNumeroCompte(numero);
  if (!n) return '';
  if (!/^\d+$/.test(n)) return n;
  if (n.length >= LONGUEUR_NUMERO_COMPTE_PCG) return n;
  return n.padEnd(LONGUEUR_NUMERO_COMPTE_PCG, '0');
}

/** Valide / complète un n° saisi dans l’onglet Plan comptable PCG. */
export function commitNumeroComptePlanSaisi(numero) {
  return formatNumeroComptePcg(numero);
}

/** Fusionne les doublons après formatage 8 chiffres (607000 ↔ 60700000). */
export function alignPlanComptableNumeros(plan) {
  const out = [];
  for (const c of plan || []) {
    const num = formatNumeroComptePcg(c.numero);
    const idx = out.findIndex((x) => numerosCompteEgaux(x.numero, num));
    if (idx >= 0) {
      const prev = out[idx];
      out[idx] = {
        ...prev,
        numero: num,
        libelle: String(c.libelle || '').trim() ? c.libelle : prev.libelle,
        codeTvaId: prev.codeTvaId || c.codeTvaId || null,
      };
      continue;
    }
    out.push({ ...c, numero: num });
  }
  return out.sort((a, b) => String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }));
}

export function numerosCompteEgaux(a, b) {
  const na = normalizeNumeroCompte(a);
  const nb = normalizeNumeroCompte(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (!/^\d+$/.test(na) || !/^\d+$/.test(nb)) return false;
  if (Number(na) === Number(nb)) return true;
  // PCG : 10130000 ↔ 101300 (zéros finaux, base ≥ 6 chiffres)
  const [short, long] = na.length <= nb.length ? [na, nb] : [nb, na];
  if (short.length >= 6 && long.startsWith(short) && /^0+$/.test(long.slice(short.length))) {
    return true;
  }
  return false;
}

/** Vrai si le n° correspond à un élément de l’ensemble (égalité PCG 6/8 chiffres ou préfixe). */
export function compteMatchesEnsembleNumeros(numero, ensemble) {
  const n = normalizeNumeroCompte(numero).replace(/\D/g, '');
  if (!n) return false;
  return (ensemble || []).some((s) => {
    const sd = String(s).replace(/\D/g, '');
    if (!sd) return false;
    return n === sd || n.startsWith(sd) || sd.startsWith(n) || numerosCompteEgaux(n, sd);
  });
}

/** N° canonique du plan PCG (8 chiffres si compte numérique du plan). */
export function numeroCompteCanonique(plan, numero) {
  const n = normalizeNumeroCompte(numero);
  if (!n) return '';
  const entry = findComptePlanAny(plan, n);
  if (entry) return formatNumeroComptePcg(entry.numero);
  if (/^\d+$/.test(n)) return formatNumeroComptePcg(n);
  return n;
}

/**
 * Aligne plan, paramètres, codes TVA et lignes d’écriture sur 8 caractères minimum.
 * @returns {{ compta: object, changed: boolean }}
 */
export function alignComptabiliteNumerosComptes(compta) {
  if (!compta || typeof compta !== 'object') return { compta, changed: false };
  const next = JSON.parse(JSON.stringify(compta));
  let changed = false;

  if (Array.isArray(next.planComptable)) {
    const aligned = alignPlanComptableNumeros(next.planComptable);
    if (JSON.stringify(aligned) !== JSON.stringify(next.planComptable)) changed = true;
    next.planComptable = aligned;
  }

  const plan = next.planComptable || [];

  const fmtLigne = (numero) => {
    const raw = normalizeNumeroCompte(numero);
    if (!raw) return raw;
    return numeroCompteCanonique(plan, raw) || formatNumeroComptePcg(raw);
  };

  if (next.parametres && typeof next.parametres === 'object') {
    const p = { ...next.parametres };
    for (const k of [
      'compteChargeDefault',
      'compteProduitDefault',
      'compteFournisseur',
      'compteClient',
      'compteBanque',
    ]) {
      if (!p[k]) continue;
      const f = fmtLigne(p[k]);
      if (f && f !== p[k]) {
        p[k] = f;
        changed = true;
      }
    }
    next.parametres = p;
  }

  if (Array.isArray(next.codesTva)) {
    next.codesTva = next.codesTva.map((c) => {
      const col = c.compteTvaCollectee ? fmtLigne(c.compteTvaCollectee) : c.compteTvaCollectee;
      const ded = c.compteTvaDeductible ? fmtLigne(c.compteTvaDeductible) : c.compteTvaDeductible;
      if (col === c.compteTvaCollectee && ded === c.compteTvaDeductible) return c;
      changed = true;
      return { ...c, compteTvaCollectee: col, compteTvaDeductible: ded };
    });
  }

  for (const ec of next.ecritures || []) {
    for (const ln of ec.lignes || []) {
      const f = fmtLigne(ln.compteNumero);
      if (f && f !== ln.compteNumero) {
        ln.compteNumero = f;
        changed = true;
      }
    }
  }

  for (const ligne of next.saisieAchats || []) {
    if (!ligne?.compteCharge) continue;
    const f = fmtLigne(ligne.compteCharge);
    if (f && f !== ligne.compteCharge) {
      ligne.compteCharge = f;
      changed = true;
    }
  }

  return { compta: next, changed };
}

/** Classe PCG (1–7) déduite du n° de compte ou du plan. */
export function classeCompteFromNumero(numero, plan) {
  const n = normalizeNumeroCompte(numero);
  if (!n) return '';
  const entry = findComptePlanAny(plan, n);
  if (entry?.classe && /^[1-7]$/.test(String(entry.classe))) {
    return String(entry.classe);
  }
  const first = String(n)[0];
  return /^[1-7]$/.test(first) ? first : '';
}

/** Préfixe de regroupement pour le compte cible (2 premiers chiffres du n°). */
export function prefixeCompteCibleFromNumero(numero, plan) {
  const n = normalizeNumeroCompte(numero);
  if (!n || !/^\d+$/.test(n)) return '';
  const canon = numeroCompteCanonique(plan, n) || n;
  if (canon.length >= 2) return canon.slice(0, 2);
  return canon;
}

/** Vérifie que la cible partage le même préfixe (2 chiffres) que la source. */
export function comptesMemePrefixeCiblePcg(sourceNumero, targetNumero, plan) {
  const prefixeSrc = prefixeCompteCibleFromNumero(sourceNumero, plan);
  const nTgt = normalizeNumeroCompte(targetNumero);
  if (!prefixeSrc) {
    return { ok: true, prefixeSource: prefixeSrc, prefixeCible: nTgt ? nTgt.slice(0, 2) : '' };
  }
  if (!nTgt || !nTgt.startsWith(prefixeSrc)) {
    return {
      ok: false,
      prefixeSource: prefixeSrc,
      prefixeCible: nTgt ? nTgt.slice(0, prefixeSrc.length) : '',
    };
  }
  return { ok: true, prefixeSource: prefixeSrc, prefixeCible: nTgt.slice(0, prefixeSrc.length) };
}

/** Comptes du plan filtrés par préfixe (2 premiers chiffres). */
export function filterPlanComptableParPrefixe(plan, prefixe) {
  const px = String(prefixe || '').trim();
  if (!px) return plan || [];
  return (plan || []).filter((c) => {
    if (c.actif === false) return false;
    const n = normalizeNumeroCompte(c.numero);
    return n.startsWith(px);
  });
}

/** Vérifie que source et cible appartiennent à la même classe PCG. */
export function comptesMemeClassePcg(sourceNumero, targetNumero, plan) {
  const clSrc = classeCompteFromNumero(sourceNumero, plan);
  const clTgt = classeCompteFromNumero(targetNumero, plan);
  if (!clSrc) {
    return { ok: true, classeSource: clSrc, classeCible: clTgt };
  }
  if (!clTgt || clSrc !== clTgt) {
    return { ok: false, classeSource: clSrc, classeCible: clTgt || '' };
  }
  return { ok: true, classeSource: clSrc, classeCible: clTgt };
}

/** Comptes du plan filtrés par classe PCG. */
export function filterPlanComptableParClasse(plan, classe) {
  const cl = String(classe || '').trim();
  if (!cl) return plan || [];
  return (plan || []).filter((c) => {
    if (c.actif === false) return false;
    if (String(c.classe) === cl) return true;
    const n = normalizeNumeroCompte(c.numero);
    return n.startsWith(cl);
  });
}

/**
 * Comptes utilisés dans des mouvements mais absents du plan PCG de l’exercice.
 * @param {object[]} plan
 * @param {object[]} mouvements
 * @returns {{ numero: string, numerosBruts: string[], nbMouvements: number }[]}
 */
export function listComptesMouvementesHorsPlanPcg(plan, mouvements) {
  const byNumero = new Map();
  for (const m of mouvements || []) {
    const raw = normalizeNumeroCompte(m.compteNumero) || String(m.compteNumero ?? '').trim();
    if (!raw) continue;
    const numero = numeroCompteCanonique(plan, raw) || raw;
    if (findComptePlanAny(plan, numero)) continue;
    if (!byNumero.has(numero)) {
      byNumero.set(numero, { numero, numerosBruts: [], nbMouvements: 0 });
    }
    const row = byNumero.get(numero);
    row.nbMouvements += 1;
    if (raw !== numero && !row.numerosBruts.includes(raw)) row.numerosBruts.push(raw);
  }
  return [...byNumero.values()].sort((a, b) =>
    String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }),
  );
}

const PCG_CATALOG_LIBELLE_MAP = (() => {
  const map = new Map();
  const ingest = (rows) => {
    for (const row of rows || []) {
      const n = normalizeNumeroCompte(row.numero);
      map.set(n, row.libelle);
      if (/^\d+$/.test(n)) {
        const f = formatNumeroComptePcg(n);
        if (f !== n) map.set(f, row.libelle);
      }
    }
  };
  ingest(PCG_CATALOG_FULL);
  for (const extras of Object.values(PCG_PROFILE_EXTRA)) ingest(extras);
  return map;
})();

/** Recherche un compte dans le plan, y compris inactif (éditions comptables). */
export function findComptePlanAny(plan, numero) {
  const n = normalizeNumeroCompte(numero);
  if (!n) return null;
  return (plan || []).find((c) => numerosCompteEgaux(c.numero, n)) || null;
}

/**
 * Résout une saisie partielle vers un compte du plan (ex. 6063 → 606300 si seul candidat classe 6).
 * @param {object[]} plan
 * @param {string} numero
 * @param {{ classePrefix?: string }} [options]
 * @returns {object|null}
 */
export function resolveComptePlanParSaisie(plan, numero, options = {}) {
  const n = normalizeNumeroCompte(numero);
  if (!n) return null;

  const direct = findComptePlanAny(plan, n);
  if (direct) return direct;

  if (!/^\d+$/.test(n)) return null;

  const prefix = options.classePrefix ? String(options.classePrefix) : '';
  const actifs = (plan || []).filter((c) => {
    if (c.actif === false) return false;
    const cn = normalizeNumeroCompte(c.numero);
    if (prefix && !cn.startsWith(prefix)) return false;
    return /^\d+$/.test(cn);
  });

  const candidats = actifs.filter((c) => {
    const cn = normalizeNumeroCompte(c.numero);
    return cn.startsWith(n) || n.startsWith(cn);
  });

  if (candidats.length === 0) return null;
  if (candidats.length === 1) return candidats[0];

  const exact = candidats.find((c) => normalizeNumeroCompte(c.numero) === n);
  if (exact) return exact;

  const planCommenceParSaisie = candidats.filter((c) =>
    normalizeNumeroCompte(c.numero).startsWith(n),
  );
  if (planCommenceParSaisie.length === 1) return planCommenceParSaisie[0];
  if (planCommenceParSaisie.length > 1) {
    return [...planCommenceParSaisie].sort(
      (a, b) => normalizeNumeroCompte(a.numero).length - normalizeNumeroCompte(b.numero).length,
    )[0];
  }

  return null;
}

/**
 * N° PCG catalogue pour une saisie charge (préfixe : 6063 → 606300).
 * @returns {string|null}
 */
export function resolveCompteCatalogueCharge(numero) {
  const n = normalizeNumeroCompte(numero);
  if (!n || !n.startsWith('6') || !/^\d+$/.test(n)) return null;
  if (PCG_CATALOG_LIBELLE_MAP.has(n)) return formatNumeroComptePcg(n);

  const candidats = [];
  for (const key of PCG_CATALOG_LIBELLE_MAP.keys()) {
    if (!key.startsWith('6') || !/^\d+$/.test(key)) continue;
    if (key.startsWith(n) || n.startsWith(key)) candidats.push(key);
  }
  if (candidats.length === 0) return null;
  if (candidats.length === 1) return formatNumeroComptePcg(candidats[0]);

  const exact = candidats.find((k) => k === n || numerosCompteEgaux(k, n));
  if (exact) return formatNumeroComptePcg(exact);

  const catalogueCommenceParSaisie = candidats.filter((k) => k.startsWith(n));
  if (catalogueCommenceParSaisie.length === 1) return formatNumeroComptePcg(catalogueCommenceParSaisie[0]);
  if (catalogueCommenceParSaisie.length > 1) {
    const pick = [...catalogueCommenceParSaisie].sort((a, b) => a.length - b.length)[0];
    return formatNumeroComptePcg(pick);
  }

  return null;
}

/** Libellé seul du plan comptable pour un n° de compte. */
export function libellePlanCompte(plan, numero) {
  return findComptePlanAny(plan, numero)?.libelle || '';
}

/** Libellé PCG catalogue (socle) pour un n° de compte. */
export function libelleCataloguePcg(numero) {
  const n = normalizeNumeroCompte(numero);
  if (!n) return '';
  if (PCG_CATALOG_LIBELLE_MAP.has(n)) return PCG_CATALOG_LIBELLE_MAP.get(n);
  if (/^\d+$/.test(n)) {
    for (const [key, libelle] of PCG_CATALOG_LIBELLE_MAP) {
      if (/^\d+$/.test(key) && Number(key) === Number(n)) return libelle;
    }
  }
  return '';
}

/**
 * Intitulé compte depuis le plan comptable PCG de l’exercice (onglet Plan comptable PCG).
 * Pas de repli catalogue ni libellés de mouvements.
 */
export function libelleComptePcg(plan, numero) {
  return libellePlanCompte(plan, numero);
}

/**
 * @deprecated Préférer {@link libelleComptePcg}.
 */
export function resolveLibelleCompteEdition(plan, numero, fallbackLibelle = '') {
  return libelleComptePcg(plan, numero) || String(fallbackLibelle || '').trim();
}

export function libelleCompte(plan, numero) {
  const c = findComptePlan(plan, numero);
  return c ? `${c.numero} — ${c.libelle}` : String(numero || '');
}

/** Regroupe les comptes par classe pour l’affichage. */
export function groupPlanByClasse(plan) {
  const groups = [];
  const order = ['1', '2', '3', '4', '5', '6', '7'];
  for (const cl of order) {
    const comptes = (plan || []).filter((c) => String(c.classe) === cl);
    if (comptes.length === 0) continue;
    groups.push({
      classe: cl,
      label: PCG_CLASS_LABELS[cl] || `Classe ${cl}`,
      comptes,
    });
  }
  const autres = (plan || []).filter((c) => !order.includes(String(c.classe)));
  if (autres.length > 0) {
    groups.push({ classe: 'X', label: 'Autres', comptes: autres });
  }
  return groups;
}

export function filterPlanComptable(plan, { search = '', classe = '' } = {}) {
  const q = String(search || '').trim().toLowerCase();
  const cl = String(classe || '').trim();
  return (plan || []).filter((c) => {
    if (cl && String(c.classe) !== cl) return false;
    if (!q) return true;
    const blob = `${c.numero} ${c.libelle} ${c.type}`.toLowerCase();
    return blob.includes(q);
  });
}

export function countPlanByClasse(plan) {
  const counts = { '1': 0, '2': 0, '3': 0, '4': 0, '5': 0, '6': 0, '7': 0 };
  for (const c of plan || []) {
    const cl = String(c.classe);
    if (counts[cl] != null) counts[cl] += 1;
  }
  return counts;
}
