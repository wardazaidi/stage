/**
 * Lettrage automatique — comptes des classes 1 à 4 (capitaux, immobilisations, stocks, tiers…).
 * Codes LET générés par compte : 3 lettres (AAA, AAB, AAC…) — séquence propre à chaque compte.
 */
import { round2, formatMontant, newId } from './comptabiliteTypes.js';
import { SAISIE_ECRITURE_STATUT } from './comptabiliteEngine.js';
import { buildComptesMouvementesSet } from './comptabiliteAuxiliaires.js';
import { buildGrandLivreEdition } from './comptabiliteEngine.js';
import {
  libelleComptePcg,
  normalizeNumeroCompte,
  numeroCompteCanonique,
  numerosCompteEgaux,
} from './pcgDefaults.js';

/** Tolérance d’écart (€) : lettrage + écriture d’écart proposée si |débit − crédit| ≤ seuil. */
export const LETTRAGE_TOLERANCE_ECART = 0.09;

/** Max lignes (factures ou règlements) dans un groupe multi-lignes. */
export const REGLEMENT_MULTI_MAX_LIGNES = 12;

/** Max candidats examinés par compte pour le lettrage multi-lignes. */
export const REGLEMENT_MULTI_MAX_POOL = 60;

const COMPTE_ECART_CHARGE = '65800000';
const COMPTE_ECART_PRODUIT = '75800000';

export function ligneLettrageKey(ecritureId, ligneIndex) {
  return `${ecritureId}:${ligneIndex}`;
}

/** Décompose une clé `ecritureId:index`. */
export function parseLigneLettrageKey(key) {
  const s = String(key || '');
  const sep = s.lastIndexOf(':');
  if (sep <= 0) return null;
  const ligneIndex = parseInt(s.slice(sep + 1), 10);
  if (Number.isNaN(ligneIndex) || ligneIndex < 0) return null;
  return { ecritureId: s.slice(0, sep), ligneIndex };
}

function patchLettrageSurLigne(ln, lettrage) {
  if (lettrage == null || lettrage === '') {
    if (ln.lettrage == null || ln.lettrage === '') return ln;
    const next = { ...ln };
    delete next.lettrage;
    return next;
  }
  const v = String(lettrage);
  if (ln.lettrage === v) return ln;
  return { ...ln, lettrage: v };
}

/** Écart débit − crédit d’un groupe de lignes (compte tiers). */
export function ecartGroupeLettrage(lines) {
  const d = round2((lines || []).reduce((s, l) => s + (l.debit || 0), 0));
  const c = round2((lines || []).reduce((s, l) => s + (l.credit || 0), 0));
  return round2(d - c);
}

/** Montants appariés à ± tolérance (centimes). */
export function montantsLettrageCompatibles(montantA, montantB, tolerance = LETTRAGE_TOLERANCE_ECART) {
  return round2(Math.abs(round2(montantA) - round2(montantB))) <= tolerance;
}

function groupeLettrable(lines, tolerance = LETTRAGE_TOLERANCE_ECART) {
  const deb = (lines || []).filter((l) => l.debit > 0);
  const cred = (lines || []).filter((l) => l.credit > 0);
  if (!deb.length || !cred.length) return false;
  const ecart = ecartGroupeLettrage(lines);
  return Math.abs(ecart) <= tolerance && round2(deb.reduce((s, l) => s + l.debit, 0)) > 0;
}

function dateGroupeLettrage(lines) {
  const dates = (lines || [])
    .map((l) => String(l.date || '').slice(0, 10))
    .filter(Boolean)
    .sort();
  return dates[dates.length - 1] || new Date().toISOString().slice(0, 10);
}

/** Solde cumulé grand livre : montant + sens D/C. */
export function formatSoldeCumuleLettrage(solde) {
  const s = round2(solde);
  if (s === 0) return '';
  const amt = formatMontant(Math.abs(s));
  return s > 0 ? `${amt} D` : `${amt} C`;
}

/** Classes PCG éligibles au lettrage (exercice courant, compte mouvementé). */
export const CLASSES_LETTRABLES = Object.freeze(['1', '2', '3', '4']);

/** Libellé UI des classes lettrables. */
export const LIBELLE_CLASSES_LETTRABLES = 'classes 1 à 4';

/** Grand livre limité aux comptes lettrables (classes 1–4, exercice courant). */
export function buildGrandLivreLettrablesClasse4(compta) {
  const lettrables = buildComptesLettrablesExercice(compta);
  return (buildGrandLivreEdition(compta) || []).filter((c) =>
    compteEstLettrableExercice(compta, c.compteNumero, lettrables),
  );
}

/**
 * Comptes classes 1–4 ayant au moins un mouvement dans les écritures de l’exercice courant
 * (pas les comptes mouvementés sur d’autres exercices de la société).
 * @returns {Set<string>}
 */
export function buildComptesLettrablesExercice(compta) {
  const plan = compta?.planComptable || [];
  const mouvementes = buildComptesMouvementesSet(compta);
  const out = new Set();
  for (const brut of mouvementes) {
    const numero = numeroCompteCanonique(plan, brut) || brut;
    if (compteEstClasseLettrable(numero, plan)) out.add(numero);
  }
  return out;
}

/** @deprecated Alias — préférer buildComptesLettrablesExercice */
export const buildComptesLettrablesClasse4Exercice = buildComptesLettrablesExercice;

/** Classe PCG d’un compte (plan ou premier chiffre du numéro). */
export function classeComptePcg(compteNumero, plan = []) {
  const raw = normalizeNumeroCompte(compteNumero) || String(compteNumero || '').trim();
  if (!raw) return null;
  const canon = numeroCompteCanonique(plan, raw) || raw;
  const entry = (plan || []).find((c) => numerosCompteEgaux(c?.numero, canon));
  if (entry?.classe != null && String(entry.classe).trim() !== '') {
    return String(entry.classe).trim();
  }
  return canon[0] || null;
}

/** Compte éligible au lettrage (classes 1–4 par défaut). */
export function compteEstClasseLettrable(
  compteNumero,
  plan = [],
  classes = CLASSES_LETTRABLES,
) {
  const cls = classeComptePcg(compteNumero, plan);
  if (!cls) return false;
  return classes.includes(cls);
}

/** Lettrage autorisé : classes 1–4 + mouvementé dans l’exercice (écritures comptabilisées). */
export function compteEstLettrableExercice(compta, compteNumero, cacheLettrables) {
  const plan = compta?.planComptable || [];
  const canon = numeroCompteCanonique(plan, compteNumero) || String(compteNumero || '').trim();
  if (!canon || !compteEstClasseLettrable(canon, plan)) return false;
  const lettrables = cacheLettrables || buildComptesLettrablesExercice(compta);
  if (lettrables.has(canon)) return true;
  for (const n of lettrables) {
    if (numerosCompteEgaux(n, canon)) return true;
  }
  return false;
}

/** Compte de classe 4 (PCG : racine 4 ou classe plan). */
export function compteEstClasse4(compteNumero, plan = []) {
  return compteEstClasseLettrable(compteNumero, plan, ['4']);
}

/** Séquence → code LET sur 3 lettres majuscules (AAA, AAB…). */
export function formatCodeLettrageLetters3(seq) {
  let n = Math.max(1, Math.floor(Number(seq) || 1)) - 1;
  let out = '';
  for (let i = 0; i < 3; i += 1) {
    out = String.fromCharCode(65 + (n % 26)) + out;
    n = Math.floor(n / 26);
  }
  return out;
}

/** Repère la séquence depuis un code LET (3 lettres ou ancien format 401-001). */
export function parseSeqFromLettrageCode(code) {
  const s = String(code || '').trim().toUpperCase();
  if (!s) return 0;
  const legacy = s.match(/-(\d+)$/);
  if (legacy) return parseInt(legacy[1], 10) || 0;
  if (/^[A-Z]{3}$/.test(s)) {
    let n = 0;
    for (let i = 0; i < 3; i += 1) {
      n = n * 26 + (s.charCodeAt(i) - 65);
    }
    return n + 1;
  }
  return 0;
}

/** Code LET automatique (3 lettres), séquence propre à chaque compte. */
export function formatCodeLettrage(_compteNumero, seq) {
  return formatCodeLettrageLetters3(seq);
}

function scoreAppariement(a, b, tolerance = LETTRAGE_TOLERANCE_ECART) {
  const da = round2(a.debit);
  const cb = round2(b.credit);
  const diff = round2(Math.abs(da - cb));
  if (diff > tolerance) return -1;
  let score = diff === 0 ? 100 : 95;
  if (a.piece && a.piece === b.piece) score += 45;
  if (a.numeroFacture && a.numeroFacture === b.numeroFacture) score += 40;
  if (a.tiersLibelle && a.tiersLibelle === b.tiersLibelle) score += 25;
  if (a.date === b.date) score += 15;
  if (a.libelle && b.libelle && a.libelle === b.libelle) score += 10;
  return score;
}

/**
 * Lignes classes 1–4 à lettrer (vue + moteur).
 * @param {{ compteNumero?: string|null, skipSort?: boolean }} [opts]
 * @returns {object[]}
 */
export function buildLignesLettrageClasse4(compta, opts = {}) {
  const { compteNumero: filtreCompte = null, skipSort = false } = opts;
  const plan = compta?.planComptable || [];
  const lettrables = buildComptesLettrablesExercice(compta);
  const jMap = new Map((compta?.journaux || []).map((j) => [j.id, j]));
  const rows = [];
  for (const ec of compta?.ecritures || []) {
    const j = jMap.get(ec.journalId);
    const meta = {
      date: ec.date,
      piece:
        String(ec.piece || '').trim() && ec.piece !== 'SANS-PIECE'
          ? String(ec.piece).trim()
          : '',
      numeroFacture: String(ec.numeroFacture || '').trim(),
      tiersLibelle: String(ec.tiersLibelle || ec.libelle || '').trim(),
      journalCode: ec.journalCode || j?.code || '—',
    };
    (ec.lignes || []).forEach((ln, ligneIndex) => {
      const compteNumero = numeroCompteCanonique(plan, ln.compteNumero) || ln.compteNumero;
      if (filtreCompte && !numerosCompteEgaux(compteNumero, filtreCompte)) return;
      if (!lettrables.has(compteNumero) && !compteEstLettrableExercice(compta, compteNumero, lettrables)) {
        return;
      }
      const debit = round2(ln.debit || 0);
      const credit = round2(ln.credit || 0);
      rows.push({
        key: ligneLettrageKey(ec.id, ligneIndex),
        ecritureId: ec.id,
        ligneIndex,
        compteNumero,
        compteLibelle: libelleComptePcg(plan, compteNumero),
        date: meta.date,
        piece: meta.piece,
        numeroFacture: meta.numeroFacture,
        tiersLibelle: meta.tiersLibelle,
        journalCode: meta.journalCode,
        libelle: String(ln.libelle || ec.libelle || '').trim(),
        debit,
        credit,
        montant: round2(debit - credit),
        lettrage: String(ln.lettrage || '').trim() || null,
      });
    });
  }
  if (!skipSort && rows.length > 1) {
    rows.sort((a, b) => {
      const dc = String(a.compteNumero).localeCompare(String(b.compteNumero), 'fr', { numeric: true });
      if (dc !== 0) return dc;
      const dd = String(a.date).localeCompare(String(b.date));
      if (dd !== 0) return dd;
      return String(a.piece).localeCompare(String(b.piece));
    });
  }
  return rows;
}

function groupByCompte(lignes) {
  const map = new Map();
  for (const ln of lignes) {
    const k = ln.compteNumero;
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(ln);
  }
  return map;
}

function assignGroupe(lines, code, assignments, assignedKeys, ecartsParCode) {
  for (const ln of lines) {
    assignments.set(ln.key, code);
    assignedKeys.add(ln.key);
  }
  const ecart = ecartGroupeLettrage(lines);
  if (ecart !== 0 && ecartsParCode) {
    ecartsParCode.set(code, {
      compteNumero: lines[0].compteNumero,
      ecart,
      date: dateGroupeLettrage(lines),
      piece: lines[0].piece || '',
      numeroFacture: lines[0].numeroFacture || '',
    });
  }
}

function lettrerParChamp(lines, champ, nextCode, assignments, assignedKeys, stats, statKey, ecartsParCode) {
  const pool = lines.filter((l) => !assignedKeys.has(l.key) && !l.lettrage);
  const groups = new Map();
  for (const ln of pool) {
    const val = String(ln[champ] || '').trim();
    if (!val) continue;
    if (!groups.has(val)) groups.set(val, []);
    groups.get(val).push(ln);
  }
  for (const grp of groups.values()) {
    if (grp.length < 2) continue;
    if (!groupeLettrable(grp)) continue;
    const code = nextCode(grp[0].compteNumero);
    assignGroupe(grp, code, assignments, assignedKeys, ecartsParCode);
    stats[statKey] += 1;
    stats.lignesLettrees += grp.length;
    if (ecartGroupeLettrage(grp) !== 0) stats.groupesAvecEcart += 1;
  }
}

function poolNonLettre(lines, assignedKeys) {
  const pool = [];
  for (const l of lines) {
    if (!assignedKeys.has(l.key) && !l.lettrage) pool.push(l);
  }
  return pool;
}

function montantLigneLettrage(ln, sens) {
  if (sens === 'credit') return round2(ln.credit || 0);
  if (sens === 'debit') return round2(ln.debit || 0);
  return round2(ln.debit || ln.credit || 0);
}

function scoreGroupeReglement(anchor, membres) {
  let score = membres.length * 12;
  for (const m of membres) {
    if (anchor.piece && m.piece && anchor.piece === m.piece) score += 28;
    if (anchor.tiersLibelle && m.tiersLibelle && anchor.tiersLibelle === m.tiersLibelle) score += 22;
    if (String(m.date || '') <= String(anchor.date || '')) score += 6;
  }
  return score;
}

/**
 * Sous-ensemble de lignes (≥ minTaille) dont la somme ≈ montantCible (± tolérance).
 * @param {'credit'|'debit'} sens Montant pris sur crédit ou débit des candidats.
 */
export function trouverCombinaisonMontantLettrage(
  candidats,
  montantCible,
  usedKeys,
  anchor,
  opts = {},
) {
  const minTaille = opts.minTaille ?? 2;
  const maxTaille = opts.maxTaille ?? REGLEMENT_MULTI_MAX_LIGNES;
  const tolerance = opts.tolerance ?? LETTRAGE_TOLERANCE_ECART;
  const sens = opts.sens === 'debit' ? 'debit' : 'credit';

  const pool = (candidats || [])
    .filter((l) => !usedKeys.has(l.key))
    .map((ln) => ({ ln, amt: montantLigneLettrage(ln, sens) }))
    .filter((x) => x.amt > 0)
    .sort((a, b) => b.amt - a.amt);

  if (pool.length < minTaille) return null;

  const target = round2(montantCible);
  let best = null;
  let bestScore = -1;
  let iterations = 0;
  const MAX_ITER = 10000;

  const remainingMax = (from) => {
    let s = 0;
    for (let i = from; i < pool.length; i += 1) s += pool[i].amt;
    return round2(s);
  };

  function dfs(idx, combo, sum) {
    if (iterations++ > MAX_ITER) return;

    const ecart = round2(sum - target);
    if (combo.length >= minTaille && Math.abs(ecart) <= tolerance) {
      const membres = combo.map((x) => x.ln);
      const sc = scoreGroupeReglement(anchor, membres) + (ecart === 0 ? 45 : 30);
      if (sc > bestScore) {
        bestScore = sc;
        best = { membres, ecart };
      }
    }

    if (idx >= pool.length || combo.length >= maxTaille) return;
    if (round2(sum) > round2(target + tolerance)) return;
    if (round2(sum + remainingMax(idx)) < round2(target - tolerance)) return;

    dfs(idx + 1, combo, sum);
    dfs(idx + 1, [...combo, pool[idx]], round2(sum + pool[idx].amt));
  }

  dfs(0, [], 0);
  return best;
}

/**
 * 1 règlement → N factures, ou N règlements → 1 facture (N ≥ 2, ± tolérance).
 */
function lettrerReglementMultiLignes(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode) {
  const pool = poolNonLettre(lines, assignedKeys);
  if (pool.length < 3) return;

  let debits = pool.filter((l) => l.debit > 0);
  let credits = pool.filter((l) => l.credit > 0);
  if (credits.length > REGLEMENT_MULTI_MAX_POOL) credits = credits.slice(0, REGLEMENT_MULTI_MAX_POOL);
  if (debits.length > REGLEMENT_MULTI_MAX_POOL) debits = debits.slice(0, REGLEMENT_MULTI_MAX_POOL);

  debits.sort((a, b) => b.debit - a.debit);

  for (const d of debits) {
    if (assignedKeys.has(d.key)) continue;
    const hit = trouverCombinaisonMontantLettrage(credits, d.debit, assignedKeys, d, {
      minTaille: 2,
      sens: 'credit',
    });
    if (!hit) continue;
    const grp = [d, ...hit.membres];
    const code = nextCode(d.compteNumero);
    assignGroupe(grp, code, assignments, assignedKeys, ecartsParCode);
    stats.groupesReglementMulti += 1;
    stats.lignesLettrees += grp.length;
    if (ecartGroupeLettrage(grp) !== 0) stats.groupesAvecEcart += 1;
  }

  const pool2 = poolNonLettre(lines, assignedKeys);
  credits = pool2.filter((l) => l.credit > 0);
  debits = pool2.filter((l) => l.debit > 0);
  credits.sort((a, b) => b.credit - a.credit);

  for (const c of credits) {
    if (assignedKeys.has(c.key)) continue;
    const hit = trouverCombinaisonMontantLettrage(debits, c.credit, assignedKeys, c, {
      minTaille: 2,
      sens: 'debit',
    });
    if (!hit) continue;
    const grp = [c, ...hit.membres];
    const code = nextCode(c.compteNumero);
    assignGroupe(grp, code, assignments, assignedKeys, ecartsParCode);
    stats.groupesReglementMulti += 1;
    stats.lignesLettrees += grp.length;
    if (ecartGroupeLettrage(grp) !== 0) stats.groupesAvecEcart += 1;
  }
}

/** Appariement 1:1 par montant (± tolérance). */
function lettrerPairesMontant(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode) {
  const pool = poolNonLettre(lines, assignedKeys);
  const debits = [];
  const credits = [];
  for (const l of pool) {
    if (l.debit > 0) debits.push(l);
    else if (l.credit > 0) credits.push(l);
  }
  if (!debits.length || !credits.length) return;

  const usedC = new Set();
  for (const d of debits) {
    let best = null;
    let bestScore = -1;
    for (const c of credits) {
      if (usedC.has(c.key)) continue;
      const score = scoreAppariement(d, c);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    if (best && bestScore >= 95) {
      usedC.add(best.key);
      const code = nextCode(d.compteNumero);
      const grp = [d, best];
      assignGroupe(grp, code, assignments, assignedKeys, ecartsParCode);
      stats.pairesMontant += 1;
      stats.lignesLettrees += 2;
      if (ecartGroupeLettrage(grp) !== 0) stats.groupesAvecEcart += 1;
    }
  }
}

/** 1 débit = 2 crédits ou 2 débits = 1 crédit (± tolérance). */
function lettrerTriosMontant(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode) {
  const pool = poolNonLettre(lines, assignedKeys);
  if (pool.length < 3) return;

  const debits = pool.filter((l) => l.debit > 0);
  const credits = pool.filter((l) => l.credit > 0);
  if (debits.length < 1 || credits.length < 2) return;
  if (credits.length > 60 || debits.length > 100) return;

  const usedKeys = new Set();
  for (const d of debits) {
    if (usedKeys.has(d.key)) continue;
    for (let i = 0; i < credits.length; i += 1) {
      for (let j = i + 1; j < credits.length; j += 1) {
        const c1 = credits[i];
        const c2 = credits[j];
        if (usedKeys.has(c1.key) || usedKeys.has(c2.key)) continue;
        const sumC = round2(c1.credit + c2.credit);
        if (!montantsLettrageCompatibles(d.debit, sumC)) continue;
        const code = nextCode(d.compteNumero);
        const grp = [d, c1, c2];
        assignGroupe(grp, code, assignments, assignedKeys, ecartsParCode);
        usedKeys.add(d.key);
        usedKeys.add(c1.key);
        usedKeys.add(c2.key);
        stats.groupesMontant += 1;
        stats.lignesLettrees += 3;
        if (ecartGroupeLettrage(grp) !== 0) stats.groupesAvecEcart += 1;
        break;
      }
      if (usedKeys.has(d.key)) break;
    }
  }
}

/** Multi-lignes complet (lent) — désactivé en mode rapide. */
function lettrerChainesMontant(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode, opts = {}) {
  const pool = poolNonLettre(lines, assignedKeys);
  if (pool.length < 3 || pool.length > (opts.maxPool || 28)) return;
  const debits = pool.filter((l) => l.debit > 0);
  const credits = pool.filter((l) => l.credit > 0);
  const maxSide = 3;
  for (let nd = 2; nd <= Math.min(maxSide, debits.length); nd += 1) {
    for (let nc = 1; nc <= Math.min(maxSide, credits.length); nc += 1) {
      if (nd + nc > 4) continue;
      const combD = combinaisons(debits, nd, assignedKeys);
      for (const setD of combD) {
        const sumD = round2(setD.reduce((s, l) => s + l.debit, 0));
        const combC = combinaisons(credits, nc, assignedKeys);
        for (const setC of combC) {
          const sumC = round2(setC.reduce((s, l) => s + l.credit, 0));
          if (!montantsLettrageCompatibles(sumD, sumC) || sumD <= 0) continue;
          const code = nextCode(setD[0].compteNumero);
          const grp = [...setD, ...setC];
          assignGroupe(grp, code, assignments, assignedKeys, ecartsParCode);
          stats.groupesMontant += 1;
          stats.lignesLettrees += setD.length + setC.length;
          if (ecartGroupeLettrage(grp) !== 0) stats.groupesAvecEcart += 1;
        }
      }
    }
  }
}

function combinaisons(arr, k, assignedKeys) {
  if (k <= 0 || k > arr.length) return [];
  const out = [];
  const pick = (start, combo) => {
    if (combo.length === k) {
      if (!combo.some((l) => assignedKeys.has(l.key))) out.push([...combo]);
      return;
    }
    if (out.length > 200) return;
    for (let i = start; i <= arr.length - (k - combo.length); i += 1) {
      pick(i + 1, [...combo, arr[i]]);
    }
  };
  pick(0, []);
  return out;
}

/**
 * Lignes OD pour solder un écart de lettrage (658 charges / 758 produits).
 * @param {number} ecart Débit − crédit sur le compte tiers (positif → charge).
 */
export function lignesEcritureEcartLettrage(compteNumero, ecart, libelle, codeLet) {
  const m = round2(Math.abs(ecart));
  if (m <= 0 || m > LETTRAGE_TOLERANCE_ECART) return null;
  const lib = libelle || `Écart lettrage ${codeLet || ''}`.trim();
  if (ecart > 0) {
    return [
      { compteNumero: COMPTE_ECART_CHARGE, libelle: lib, debit: m, credit: 0 },
      { compteNumero, libelle: lib, debit: 0, credit: m, lettrage: codeLet || undefined },
    ];
  }
  return [
    { compteNumero, libelle: lib, debit: m, credit: 0, lettrage: codeLet || undefined },
    { compteNumero: COMPTE_ECART_PRODUIT, libelle: lib, debit: 0, credit: m },
  ];
}

/** Écriture OD d’écart de lettrage (journal OD). */
export function buildEcritureEcartLettrage(compta, { compteNumero, ecart, date, codeLet, piece, numeroFacture }) {
  const plan = compta?.planComptable || [];
  const compte = numeroCompteCanonique(plan, compteNumero) || compteNumero;
  const m = round2(Math.abs(ecart));
  if (m <= 0 || m > LETTRAGE_TOLERANCE_ECART) return null;

  const journalOd =
    (compta?.journaux || []).find((j) => j.code === 'OD' && j.actif !== false) ||
    compta?.journaux?.[0];
  const libelle = `Écart lettrage ${codeLet} · ${compte} · ${formatMontant(m)}`;
  const body = lignesEcritureEcartLettrage(compte, ecart, libelle, codeLet);
  if (!body) return null;

  const totalDebit = round2(body.reduce((s, l) => s + (l.debit || 0), 0));
  const totalCredit = round2(body.reduce((s, l) => s + (l.credit || 0), 0));
  if (totalDebit !== totalCredit) return null;

  const ymd = String(date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  const pieceRef =
    String(piece || '').trim() ||
    `OD-LET-${String(codeLet || 'ECR').slice(0, 3)}-${Date.now().toString(36).slice(-5).toUpperCase()}`;

  return {
    id: newId('ecr'),
    journalId: journalOd?.id,
    journalCode: journalOd?.code || 'OD',
    journalLibelle: journalOd?.libelle || 'Opérations diverses',
    date: ymd,
    piece: pieceRef,
    numeroFacture: String(numeroFacture || '').trim(),
    libelle,
    source: 'lettrage-ecart',
    sourceId: codeLet,
    tiersLibelle: '',
    lignes: body,
    totalDebit,
    totalCredit,
    createdAt: new Date().toISOString(),
  };
}

/** Propositions d’écritures d’écart pour les groupes lettrés avec solde résiduel ≤ tolérance. */
export function buildEcrituresEcartLettrage(compta, ecartsParCode) {
  const out = [];
  for (const [codeLet, info] of ecartsParCode || []) {
    const ecriture = buildEcritureEcartLettrage(compta, { ...info, codeLet });
    if (!ecriture) continue;
    out.push({
      codeLet,
      compteNumero: info.compteNumero,
      ecart: round2(info.ecart),
      ecriture,
    });
  }
  return out;
}

/**
 * Lettrage automatique — classes 1 à 4.
 * @param {object} compta
 * @param {{ compteNumero?: string, conserverLettrageExistant?: boolean, modeRapide?: boolean }} [opts]
 */
export function runLettrageAutomatique(compta, opts = {}) {
  const {
    compteNumero: filtreCompte = null,
    conserverLettrageExistant = true,
    modeRapide = true,
  } = opts;
  const lettrables = buildComptesLettrablesExercice(compta);
  if (filtreCompte && !compteEstLettrableExercice(compta, filtreCompte, lettrables)) {
    return {
      assignments: new Map(),
      stats: {
        comptes: 0,
        lignesLettrees: 0,
        pairesMontant: 0,
        groupesPiece: 0,
        groupesFacture: 0,
        groupesMontant: 0,
        groupesReglementMulti: 0,
        lignesNonLettrees: 0,
        erreur: `Ce compte n’est pas mouvementé dans l’exercice courant (${LIBELLE_CLASSES_LETTRABLES}).`,
      },
      lignes: [],
      ecrituresProposees: [],
    };
  }
  const lignes = buildLignesLettrageClasse4(compta, {
    compteNumero: filtreCompte,
    skipSort: Boolean(filtreCompte),
  });

  const assignments = new Map();
  const assignedKeys = new Set();
  const seqParCompte = new Map();
  const ecartsParCode = new Map();

  if (conserverLettrageExistant) {
    for (const ln of lignes) {
      if (ln.lettrage) {
        assignments.set(ln.key, ln.lettrage);
        assignedKeys.add(ln.key);
        const n = parseSeqFromLettrageCode(ln.lettrage);
        if (n > 0) {
          const prev = seqParCompte.get(ln.compteNumero) || 0;
          if (n > prev) seqParCompte.set(ln.compteNumero, n);
        }
      }
    }
  }

  const stats = {
    comptes: 0,
    lignesLettrees: 0,
    pairesMontant: 0,
    groupesPiece: 0,
    groupesFacture: 0,
    groupesMontant: 0,
    groupesReglementMulti: 0,
    groupesAvecEcart: 0,
    ecrituresEcart: 0,
    lignesNonLettrees: 0,
  };

  const nextCode = (compte) => {
    const n = (seqParCompte.get(compte) || 0) + 1;
    seqParCompte.set(compte, n);
    return formatCodeLettrage(compte, n);
  };

  for (const [, lines] of groupByCompte(lignes)) {
    stats.comptes += 1;
    lettrerParChamp(lines, 'numeroFacture', nextCode, assignments, assignedKeys, stats, 'groupesFacture', ecartsParCode);
    lettrerParChamp(lines, 'piece', nextCode, assignments, assignedKeys, stats, 'groupesPiece', ecartsParCode);
    lettrerPairesMontant(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode);
    lettrerTriosMontant(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode);
    lettrerReglementMultiLignes(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode);
    if (!modeRapide) {
      lettrerChainesMontant(lines, nextCode, assignments, assignedKeys, stats, ecartsParCode);
    }
  }

  const ecrituresProposees = buildEcrituresEcartLettrage(compta, ecartsParCode);
  stats.ecrituresEcart = ecrituresProposees.length;

  for (const ln of lignes) {
    if (!assignments.has(ln.key)) stats.lignesNonLettrees += 1;
  }

  return { assignments, stats, lignes, ecrituresProposees, ecartsParCode };
}

/** Code LET saisi à la main (3 lettres majuscules). */
export function normalizeCodeLettrageManuel(input) {
  const s = String(input || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, '')
    .slice(0, 3);
  return /^[A-Z]{3}$/.test(s) ? s : null;
}

/** Codes LET déjà présents sur un compte (exercice courant). */
export function collectCodesLettrageCompte(compta, compteNumero) {
  const rows = buildLignesLettrageClasse4(compta, { compteNumero, skipSort: true });
  const codes = new Set();
  for (const r of rows) {
    if (r.lettrage) codes.add(String(r.lettrage).trim().toUpperCase());
  }
  return [...codes].sort((a, b) => String(a).localeCompare(String(b), 'fr'));
}

/** Prochain code LET 3 lettres pour un compte (suite de la séquence existante). */
export function prochainCodeLettrageCompte(compta, compteNumero) {
  const rows = buildLignesLettrageClasse4(compta, { compteNumero, skipSort: true });
  let maxSeq = 0;
  for (const r of rows) {
    const n = parseSeqFromLettrageCode(r.lettrage);
    if (n > maxSeq) maxSeq = n;
  }
  return formatCodeLettrage(compteNumero, maxSeq + 1);
}

/**
 * Prépare un lettrage manuel sur des lignes d’un même compte.
 * @param {object} compta
 * @param {{ compteNumero: string, ligneKeys: string[], codeLet?: string|null, effacer?: boolean }} opts
 */
export function prepareLettrageManuel(compta, opts = {}) {
  const compteNumero = String(opts.compteNumero || '').trim();
  const ligneKeys = Array.isArray(opts.ligneKeys) ? opts.ligneKeys : [];
  const effacer = opts.effacer === true;

  if (!compteNumero) {
    return { ok: false, erreur: 'Sélectionnez un compte.' };
  }
  const lettrables = buildComptesLettrablesExercice(compta);
  if (!compteEstLettrableExercice(compta, compteNumero, lettrables)) {
    return {
      ok: false,
      erreur: `Ce compte n’est pas lettrable dans l’exercice courant (${LIBELLE_CLASSES_LETTRABLES} mouvementées).`,
    };
  }
  if (!ligneKeys.length) {
    return { ok: false, erreur: 'Sélectionnez au moins une ligne à lettrer.' };
  }

  const codeLet = effacer ? null : normalizeCodeLettrageManuel(opts.codeLet);
  if (!effacer && !codeLet) {
    return {
      ok: false,
      erreur: 'Saisissez un code LET de 3 lettres (ex. AAA) ou choisissez « Retirer LET ».',
    };
  }

  const rows = buildLignesLettrageClasse4(compta, { compteNumero, skipSort: true });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const assignments = new Map();
  const lignesPreview = [];
  let debitSel = 0;
  let creditSel = 0;

  for (const key of ligneKeys) {
    const ln = byKey.get(key);
    if (!ln) {
      return { ok: false, erreur: 'Une ligne sélectionnée n’appartient pas au compte affiché.' };
    }
    if (!numerosCompteEgaux(ln.compteNumero, compteNumero)) {
      return {
        ok: false,
        erreur: 'Le lettrage manuel ne peut concerner qu’un seul compte à la fois.',
      };
    }
    const avant = ln.lettrage || null;
    const apres = effacer ? null : codeLet;
    if (avant === apres) continue;
    assignments.set(key, apres ?? '');
    debitSel += ln.debit || 0;
    creditSel += ln.credit || 0;
    lignesPreview.push({
      key,
      compteNumero: ln.compteNumero,
      date: ln.date,
      piece: ln.piece,
      lettrageAvant: avant,
      lettragePropose: apres,
    });
  }

  if (!assignments.size) {
    return {
      ok: false,
      erreur: effacer
        ? 'Les lignes sélectionnées n’ont pas de LET à retirer.'
        : 'Les lignes sélectionnées ont déjà ce code LET.',
    };
  }

  const desequilibre =
    !effacer && round2(debitSel) !== round2(creditSel) && round2(debitSel) > 0 && round2(creditSel) > 0;

  return {
    ok: true,
    compteNumero,
    codeLet: codeLet || null,
    effacer,
    assignments,
    lignesPreview,
    stats: {
      nbModifications: assignments.size,
      codeLet: codeLet || '—',
      desequilibre,
      debitSelection: round2(debitSel),
      creditSelection: round2(creditSel),
    },
  };
}

/** Objet impact pour lettrage manuel (modale de confirmation). */
export function previewLettrageManuelImpact(prepared, exerciceCode = '') {
  if (!prepared?.ok) {
    return {
      kind: 'lettrage-manuel',
      title: 'Lettrage manuel',
      icon: '✏️',
      exercice: exerciceCode,
      blocked: true,
      stats: {},
      samples: { lignes: { items: [], total: 0 } },
      warnings: [prepared?.erreur || 'Lettrage manuel impossible.'],
      requireOui: false,
    };
  }

  const { compteNumero, codeLet, effacer, lignesPreview, stats } = prepared;
  const ligneSamples = lignesPreview.map(
    (r) =>
      `${String(r.date || '').slice(0, 10)} · ${r.piece || '—'} · ${r.lettrageAvant || '—'} → ${r.lettragePropose || '—'}`,
  );

  const warnings = [
    'Lettrage manuel sur le compte affiché uniquement — les lignes doivent appartenir au même compte.',
    ...(effacer
      ? ['Les codes LET seront retirés sur les lignes sélectionnées.']
      : [`Code LET appliqué : ${codeLet}`]),
    ...(stats.desequilibre
      ? [
          `Attention : la sélection n’est pas équilibrée (débit ${stats.debitSelection} ≠ crédit ${stats.creditSelection}). Vous pouvez confirmer malgré tout.`,
        ]
      : []),
  ];

  return {
    kind: 'lettrage-manuel',
    title: effacer
      ? `Retirer LET — compte ${compteNumero}`
      : `Lettrage manuel — compte ${compteNumero}`,
    icon: '✏️',
    exercice: exerciceCode,
    stats: {
      scopeCompte: compteNumero,
      modifications: stats.nbModifications,
      codeLet: stats.codeLet,
    },
    samples: {
      lignes: sampleListLettrage(ligneSamples, 40),
    },
    warnings,
    safe: false,
    requireOui: false,
    blocked: stats.nbModifications === 0,
    prepared,
  };
}

export function appliquerLettrageLignesRapide(compta, assignments, ecrituresProposees = []) {
  if (!compta) return compta;
  const assignMap =
    assignments instanceof Map ? assignments : new Map(Object.entries(assignments || {}));
  const extraEcritures = (ecrituresProposees || []).map((p) => p?.ecriture).filter(Boolean);
  if (!assignMap.size && !extraEcritures.length) return compta;

  const lettrables = buildComptesLettrablesExercice(compta);
  const plan = compta.planComptable || [];
  const patchesByEc = new Map();

  for (const [key, rawLet] of assignMap) {
    const parsed = parseLigneLettrageKey(key);
    if (!parsed) continue;
    if (!patchesByEc.has(parsed.ecritureId)) patchesByEc.set(parsed.ecritureId, new Map());
    patchesByEc.get(parsed.ecritureId).set(parsed.ligneIndex, rawLet);
  }

  let touched = false;
  const ecritures = (compta.ecritures || []).map((ec) => {
    const linePatches = patchesByEc.get(ec.id);
    if (!linePatches?.size) return ec;
    let ecChanged = false;
    const lignes = (ec.lignes || []).map((ln, idx) => {
      if (!linePatches.has(idx)) return ln;
      const compte = numeroCompteCanonique(plan, ln.compteNumero) || ln.compteNumero;
      if (!compteEstLettrableExercice(compta, compte, lettrables)) return ln;
      const patched = patchLettrageSurLigne(ln, linePatches.get(idx));
      if (patched !== ln) ecChanged = true;
      return patched;
    });
    if (!ecChanged) return ec;
    touched = true;
    return { ...ec, lignes };
  });

  if (!touched && !extraEcritures.length) return compta;

  let saisieEcritures = compta.saisieEcritures || [];
  if (extraEcritures.length) {
    saisieEcritures = [...saisieEcritures];
    for (const prop of ecrituresProposees || []) {
      const ec = prop?.ecriture;
      if (!ec) continue;
      saisieEcritures.push({
        id: newId('sec'),
        statut: SAISIE_ECRITURE_STATUT.BROUILLARD,
        ecriture: JSON.parse(JSON.stringify(ec)),
        ecritureId: null,
        origin: prop.origin || ec.source || 'lettrage-ecart',
        libelleResume: prop.libelle || ec.libelle || 'Écart lettrage',
        createdAt: new Date().toISOString(),
      });
    }
  }

  return {
    ...compta,
    ecritures,
    saisieEcritures,
  };
}

export function appliquerLettrageSurCompta(compta, assignments, ecrituresProposees = []) {
  return appliquerLettrageLignesRapide(compta, assignments, ecrituresProposees);
}

export function effacerLettrageClasse4(compta, opts = {}) {
  const { compteNumero: filtreCompte = null } = opts;
  const next = JSON.parse(JSON.stringify(compta || {}));
  const lettrables = buildComptesLettrablesClasse4Exercice(next);
  let cleared = 0;
  for (const ec of next.ecritures || []) {
    (ec.lignes || []).forEach((ln) => {
      const compte = numeroCompteCanonique(next.planComptable, ln.compteNumero) || ln.compteNumero;
      if (!compteEstLettrableExercice(next, compte, lettrables)) return;
      if (filtreCompte && !numerosCompteEgaux(compte, filtreCompte)) return;
      if (ln.lettrage) {
        delete ln.lettrage;
        cleared += 1;
      }
    });
  }
  return { compta: next, cleared };
}

/** Synthèse par compte pour l’onglet lettrage. */
export function buildSyntheseLettrageClasse4(compta) {
  const lignes = buildLignesLettrageClasse4(compta);
  const byCompte = groupByCompte(lignes);
  const comptes = [];
  for (const [compteNumero, rows] of byCompte) {
    const lettrees = rows.filter((r) => r.lettrage).length;
    const debit = round2(rows.reduce((s, r) => s + r.debit, 0));
    const credit = round2(rows.reduce((s, r) => s + r.credit, 0));
    const nonLettre = rows.filter((r) => !r.lettrage);
    const soldeNonLettre = round2(
      nonLettre.reduce((s, r) => s + r.debit, 0) - nonLettre.reduce((s, r) => s + r.credit, 0),
    );
    comptes.push({
      compteNumero,
      compteLibelle: rows[0]?.compteLibelle || '',
      nbLignes: rows.length,
      nbLettrees: lettrees,
      nbNonLettrees: rows.length - lettrees,
      debit,
      credit,
      solde: round2(debit - credit),
      soldeNonLettre,
    });
  }
  comptes.sort((a, b) =>
    String(a.compteNumero).localeCompare(String(b.compteNumero), 'fr', { numeric: true }),
  );
  const totaux = comptes.reduce(
    (t, c) => ({
      lignes: t.lignes + c.nbLignes,
      lettrees: t.lettrees + c.nbLettrees,
      nonLettrees: t.nonLettrees + c.nbNonLettrees,
    }),
    { lignes: 0, lettrees: 0, nonLettrees: 0 },
  );
  return { comptes, totaux, lignes };
}

function sampleListLettrage(items, max = 30) {
  const list = items || [];
  return {
    items: list.slice(0, max),
    total: list.length,
    truncated: list.length > max,
  };
}

/**
 * Simule le lettrage sans modifier la comptabilité (pré-lettrage).
 */
export function buildPreLettrageAutomatique(compta, opts = {}) {
  const compteNumero = opts.compteNumero ?? null;
  const { assignments, stats, lignes, ecrituresProposees } = runLettrageAutomatique(compta, {
    compteNumero,
    conserverLettrageExistant: opts.conserverLettrageExistant !== false,
    modeRapide: opts.modeRapide !== false,
  });
  if (stats.erreur) {
    return { ok: false, erreur: stats.erreur };
  }

  const lignesPreview = [];
  const codesByLet = new Map();
  let nbModifications = 0;

  for (const ln of lignes) {
    const propose = assignments.get(ln.key);
    if (!propose) continue;
    const avant = ln.lettrage || null;
    if (propose === avant) continue;
    nbModifications += 1;
    lignesPreview.push({
      key: ln.key,
      compteNumero: ln.compteNumero,
      date: ln.date,
      piece: ln.piece,
      lettrageAvant: avant,
      lettragePropose: propose,
    });
    let entry = codesByLet.get(propose);
    if (!entry) {
      entry = { code: propose, compteNumero: ln.compteNumero, nbLignes: 0 };
      codesByLet.set(propose, entry);
    }
    entry.nbLignes += 1;
  }

  const codes = [...codesByLet.values()].sort((a, b) =>
    String(a.code).localeCompare(String(b.code), 'fr', { numeric: true }),
  );

  const ecrituresPreview = (ecrituresProposees || []).map((p) => ({
    codeLet: p.codeLet,
    compteNumero: p.compteNumero,
    ecart: p.ecart,
    date: p.ecriture?.date,
    piece: p.ecriture?.piece,
    libelle: p.ecriture?.libelle,
    montant: round2(Math.abs(p.ecart)),
  }));

  return {
    ok: true,
    compteNumero,
    assignments,
    ecrituresProposees: ecrituresProposees || [],
    stats: {
      ...stats,
      nbModifications,
      nbCodesLet: codes.length,
      nbEcrituresEcart: ecrituresPreview.length,
    },
    lignesPreview,
    codes,
    ecrituresPreview,
  };
}

/** Objet impact pour {@link ComptaImpactConfirmModal}. */
export function previewLettrageAutomatiqueImpact(pre, exerciceCode = '') {
  if (!pre?.ok) {
    return {
      kind: 'lettrage-auto',
      title: 'Lettrage automatique',
      icon: '🔗',
      exercice: exerciceCode,
      blocked: true,
      stats: {},
      samples: { codes: { items: [], total: 0 }, lignes: { items: [], total: 0 } },
      warnings: [pre?.erreur || 'Pré-lettrage impossible.'],
      requireOui: false,
    };
  }

  const { stats, lignesPreview, codes, compteNumero, ecrituresPreview } = pre;
  const codeSamples = codes.map(
    (c) => `${c.code} · ${c.compteNumero} · ${c.nbLignes} ligne(s)`,
  );
  const ligneSamples = lignesPreview.map(
    (r) =>
      `${r.compteNumero} · ${String(r.date || '').slice(0, 10)} · ${r.piece || '—'} · ${r.lettrageAvant || '—'} → ${r.lettragePropose}`,
  );
  const ecritureSamples = (ecrituresPreview || []).map(
    (e) =>
      `${e.codeLet} · ${e.compteNumero} · écart ${formatMontant(e.ecart)} · OD ${String(e.date || '').slice(0, 10)} · ${e.libelle || '—'}`,
  );

  return {
    kind: 'lettrage-auto',
    title: compteNumero
      ? `Valider le lettrage — compte ${compteNumero}`
      : `Valider le lettrage automatique (${LIBELLE_CLASSES_LETTRABLES})`,
    icon: '🔗',
    exercice: exerciceCode,
    stats: {
      comptes: stats.comptes,
      modifications: stats.nbModifications,
      codesLet: stats.nbCodesLet,
      ecrituresEcart: stats.nbEcrituresEcart ?? ecritureSamples.length,
      nonLettrees: stats.lignesNonLettrees,
      pairesMontant: stats.pairesMontant,
      groupesPiece: stats.groupesPiece,
      groupesFacture: stats.groupesFacture,
      groupesMontant: stats.groupesMontant,
      groupesReglementMulti: stats.groupesReglementMulti,
      groupesAvecEcart: stats.groupesAvecEcart,
      scopeCompte: compteNumero,
    },
    samples: {
      codes: sampleListLettrage(codeSamples),
      lignes: sampleListLettrage(ligneSamples, 40),
      ecritures: sampleListLettrage(ecritureSamples, 20),
    },
    warnings: [
      ...(ecritureSamples.length
        ? [
            `${ecritureSamples.length} écriture(s) d’écart (658/758) seront créées en OD pour solder des écarts ≤ ${formatMontant(LETTRAGE_TOLERANCE_ECART)}.`,
          ]
        : []),
      ...(stats.lignesNonLettrees > 0
        ? [`${stats.lignesNonLettrees} ligne(s) resteront sans LET après validation.`]
        : ['Toutes les lignes lettrables recevront un code LET.']),
    ],
    safe: false,
    requireOui: false,
    blocked: stats.nbModifications === 0 && ecritureSamples.length === 0,
    prepared: pre,
  };
}
