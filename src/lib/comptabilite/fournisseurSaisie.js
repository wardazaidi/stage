/**
 * Saisie fournisseur (libellé tiers) — suggestions, résolution, rattachement ligne achat.
 */
import {
  applyAuxiliaireDefaultsToLigneAchat,
  codeTiersFromNom,
  ensureAuxiliairesTiers,
  findAuxiliaireByLibelle,
  findAuxiliaireByNumero,
  findOrCreateAuxiliaireFournisseur,
  nomTiersFromEntry,
  normalizeTiersLibelle,
} from './comptabiliteAuxiliaires.js';
import { libelleEcritureEffectifAchat } from './comptabiliteEngine.js';

/** @typedef {{ libelle: string, norm: string, numero: string, codeTiers?: string, searchHaystack?: string, entryId?: string, source: 'aux'|'saisie', score?: number }} FournisseurSuggestion */

/** Normalise pour la recherche : majuscules, sans accents ni ponctuation parasite. */
export function foldTiersSearchText(raw) {
  return String(raw ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .replace(/[^A-Z0-9 ]/g, '')
    .trim();
}

/** Tokens de recherche (mots / fragment numéro 401…). */
export function tiersSearchTokens(query) {
  const folded = foldTiersSearchText(query);
  if (!folded) return [];
  const compact = folded.replace(/ /g, '');
  const tokens = folded.split(' ').filter((t) => t.length > 0);
  if (compact.length >= 3 && /^401[A-Z0-9]+$/i.test(compact)) {
    tokens.push(compact);
    if (compact.length > 3) tokens.push(compact.slice(3));
  } else if (compact.length >= 2 && !tokens.includes(compact)) {
    tokens.push(compact);
  }
  return [...new Set(tokens)];
}

function subsequenceMatch(text, pattern) {
  if (!pattern || !text) return false;
  let pi = 0;
  for (let i = 0; i < text.length && pi < pattern.length; i++) {
    if (text[i] === pattern[pi]) pi += 1;
  }
  return pi === pattern.length;
}

function normWords(norm) {
  return norm.split(/[^A-Z0-9]+/).filter((w) => w.length > 0);
}

/** Index de recherche pour une suggestion. */
export function buildFournisseurSearchHaystack(suggestion) {
  const norm = foldTiersSearchText(suggestion.norm || suggestion.libelle);
  const code = foldTiersSearchText(suggestion.codeTiers || '');
  const num = String(suggestion.numero || '')
    .toUpperCase()
    .replace(/\s/g, '');
  const suffix = num.startsWith('401') ? num.slice(3) : num;
  return [norm, code, suffix, num].filter(Boolean).join(' ');
}

/**
 * Score de pertinence (0 = pas de match).
 * @param {FournisseurSuggestion} s
 * @param {string} query
 */
export function scoreFournisseurSuggestion(s, query) {
  const tokens = tiersSearchTokens(query);
  if (tokens.length === 0) return 1;

  const norm = foldTiersSearchText(s.norm || s.libelle);
  const hay = s.searchHaystack || buildFournisseurSearchHaystack(s);
  const qFull = tokens.join(' ');
  const qCompact = qFull.replace(/ /g, '');

  if (norm === qFull || norm === qCompact) return 100;

  const num = String(s.numero || '')
    .toUpperCase()
    .replace(/\s/g, '');
  if (num && (num === qCompact || num === qFull.replace(/ /g, ''))) return 98;

  const suffix = num.startsWith('401') ? num.slice(3) : '';
  if (suffix && suffix === qCompact) return 96;

  for (const t of tokens) {
    if (hay.includes(t)) continue;
    if (t.length >= 3 && subsequenceMatch(norm, t)) continue;
    if (t.length >= 2 && suffix && subsequenceMatch(suffix, t)) continue;
    return 0;
  }

  let score = 42;

  if (norm.startsWith(tokens[0])) score = Math.max(score, 90 - Math.min(15, norm.length - tokens[0].length));
  if (norm.includes(qFull) || norm.includes(qCompact)) score = Math.max(score, 62);

  for (const t of tokens) {
    if (norm.startsWith(t)) score += 8;
    if (suffix && suffix.startsWith(t)) score = Math.max(score, 86);
    if (num.includes(t)) score = Math.max(score, 78);
    for (const w of normWords(norm)) {
      if (w.startsWith(t)) score += 6;
      if (w.includes(t)) score += 3;
    }
    const code = foldTiersSearchText(s.codeTiers || '');
    if (code && (code === t || code.startsWith(t))) score = Math.max(score, 84);
  }

  if (tokens.length > 1 && tokens.every((t) => hay.includes(t))) score += 12;

  return Math.min(99, score);
}

export const LIBELLE_TIERS_MIN = 2;
export const LIBELLE_TIERS_MAX = 80;

const LIBELLES_TIERS_GENERIQUES = new Set([
  'FOURNISSEUR',
  'CLIENT',
  'TIERS',
  'DIVERS',
  'AUTRE',
  'AUCUN',
  'NC',
  'ND',
  'X',
  'NA',
]);

/**
 * Valide un libellé tiers saisi (format + unicité si contexte compta).
 * @returns {{ valid: true, libelle: string, norm: string } | { valid: false, error: string }}
 */
export function validateLibelleTiersSaisie(raw, compta = null) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) {
    return { valid: false, error: 'Libellé tiers requis' };
  }
  if (trimmed.length > LIBELLE_TIERS_MAX) {
    return {
      valid: false,
      error: `Libellé trop long (${LIBELLE_TIERS_MAX} caractères maximum)`,
    };
  }

  const norm = normalizeTiersLibelle(trimmed);
  if (norm.length < LIBELLE_TIERS_MIN) {
    return {
      valid: false,
      error: `Libellé trop court (${LIBELLE_TIERS_MIN} caractères minimum)`,
    };
  }

  const letters = norm.replace(/[^A-Z]/g, '');
  if (!letters.length) {
    return { valid: false, error: 'Le libellé doit contenir au moins une lettre' };
  }
  if (letters.length < LIBELLE_TIERS_MIN) {
    return {
      valid: false,
      error: `Précisez le nom du tiers (${LIBELLE_TIERS_MIN} lettres minimum)`,
    };
  }

  if (LIBELLES_TIERS_GENERIQUES.has(norm)) {
    return {
      valid: false,
      error: 'Libellé trop générique — indiquez le nom du tiers (ex. EDF, FREE)',
    };
  }

  const numKey = trimmed.replace(/\s/g, '').toUpperCase();
  if (/^401\d{0,3}$/.test(numKey)) {
    return {
      valid: false,
      error: 'Complétez le nom du tiers (pas seulement le préfixe 401)',
    };
  }

  if (compta) {
    const suggestions = listFournisseurSuggestions(compta);
    const exact = suggestions.find((s) => s.norm === norm);
    const numero401 = /^401[A-Z0-9]{2,}$/i.test(numKey);

    if (!exact && !numero401) {
      const ranked = rankFournisseurSuggestions(suggestions, trimmed, 12);
      const strong = ranked.filter((s) => (s.score ?? 0) >= 55);
      if (strong.length > 1) {
        const top = strong[0].score ?? 0;
        const second = strong[1]?.score ?? 0;
        if (top < 92 || top - second < 12) {
          return {
            valid: false,
            error: `Plusieurs tiers correspondent à « ${trimmed} » — choisissez dans la liste`,
          };
        }
      }
    }
  }

  return { valid: true, libelle: trimmed, norm };
}

/**
 * Liste triée des libellés tiers connus (auxiliaires actifs + saisie achats).
 * @returns {FournisseurSuggestion[]}
 */
export function listFournisseurSuggestions(compta) {
  if (!compta) return [];
  const aux = ensureAuxiliairesTiers(compta);
  const seen = new Set();
  const out = [];

  for (const e of aux.fournisseurs.entries || []) {
    if (e.actif === false) continue;
    const libelle = nomTiersFromEntry(e);
    const norm = normalizeTiersLibelle(libelle);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const numero = String(e.numero || '').trim();
    const codeTiers = String(e.codeTiers || codeTiersFromNom(libelle) || '').trim();
    const row = {
      libelle,
      norm,
      numero,
      codeTiers,
      entryId: e.id,
      source: 'aux',
    };
    row.searchHaystack = buildFournisseurSearchHaystack(row);
    out.push(row);
  }

  for (const l of compta.saisieAchats || []) {
    const libelle = String(l.fournisseur || '').trim();
    if (!libelle) continue;
    const norm = normalizeTiersLibelle(libelle);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const numero = String(l.compteFournisseurAux || '').trim();
    const row = {
      libelle,
      norm,
      numero,
      codeTiers: numero.startsWith('401') ? numero.slice(3) : codeTiersFromNom(libelle),
      source: 'saisie',
    };
    row.searchHaystack = buildFournisseurSearchHaystack(row);
    out.push(row);
  }

  out.sort((a, b) => a.norm.localeCompare(b.norm, 'fr'));
  return out;
}

/**
 * Filtre et classe les suggestions pour l’autocomplétion.
 * @param {FournisseurSuggestion[]} suggestions
 * @param {string} query
 * @param {number} [limit]
 */
export function filterFournisseurSuggestions(suggestions, query, limit = 20) {
  const trimmed = String(query ?? '').trim();
  if (!trimmed) return suggestions.slice(0, limit);

  const scored = [];
  for (const s of suggestions) {
    const score = scoreFournisseurSuggestion(s, trimmed);
    if (score > 0) scored.push({ ...s, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      a.norm.localeCompare(b.norm, 'fr'),
  );
  return scored.slice(0, limit);
}

/**
 * Meilleures correspondances pour résolution / validation d’ambiguïté.
 */
export function rankFournisseurSuggestions(suggestions, query, limit = 8) {
  return filterFournisseurSuggestions(suggestions, query, limit);
}

/**
 * Résout une saisie vers un libellé canonique (existant ou nouveau).
 * @returns {{ ok: true, libelle: string, kind: string, create?: boolean } | { ok: false, empty?: boolean, error?: string }}
 */
export function resolveFournisseurLibelle(compta, raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { ok: false, empty: true };

  const check = validateLibelleTiersSaisie(trimmed, compta);
  if (!check.valid) {
    return { ok: false, error: check.error };
  }

  const norm = check.norm;
  const suggestions = listFournisseurSuggestions(compta);

  const exact = suggestions.find((s) => s.norm === norm);
  if (exact) {
    return { ok: true, libelle: exact.libelle, kind: 'exact', suggestion: exact };
  }

  const numKey = trimmed.replace(/\s/g, '').toUpperCase();
  if (/^401[A-Z0-9]+$/i.test(numKey)) {
    const hit = findAuxiliaireByNumero(compta, numKey);
    if (hit && hit.kind === 'fournisseur') {
      const libelle = nomTiersFromEntry(hit) || trimmed;
      return {
        ok: true,
        libelle,
        kind: 'numero',
        suggestion: {
          libelle,
          norm: normalizeTiersLibelle(libelle),
          numero: hit.numero,
          entryId: hit.id,
          source: 'aux',
        },
      };
    }
  }

  const ranked = rankFournisseurSuggestions(suggestions, trimmed, 10);
  if (ranked.length >= 1) {
    const top = ranked[0];
    const second = ranked[1];
    const topScore = top.score ?? 0;
    const gap = topScore - (second?.score ?? 0);
    if (topScore >= 92 && gap >= 12) {
      return {
        ok: true,
        libelle: top.libelle,
        kind: topScore >= 98 ? 'exact' : 'search-match',
        suggestion: top,
      };
    }
    if (ranked.length === 1 && topScore >= 68) {
      return {
        ok: true,
        libelle: top.libelle,
        kind: 'unique-search',
        suggestion: top,
      };
    }
    if (ranked.length > 1 && topScore >= 55 && gap < 12) {
      return {
        ok: false,
        error: `Plusieurs tiers correspondent à « ${trimmed} » — choisissez dans la liste`,
      };
    }
  }

  return { ok: true, libelle: check.libelle, kind: 'new', create: true };
}

/**
 * Rattache un libellé tiers à la ligne : résolution, création auxiliaire si besoin, défauts TVA/charge.
 */
export function commitFournisseurSurLigne(compta, rowIndex, raw, extra = {}) {
  const resolved = resolveFournisseurLibelle(compta, raw);
  if (!resolved.ok) {
    return {
      ok: false,
      error: resolved.empty ? 'Libellé tiers requis' : resolved.error || 'Libellé tiers invalide',
    };
  }

  const draft = JSON.parse(JSON.stringify(compta));
  ensureAuxiliairesTiers(draft);
  const block = draft.auxiliairesTiers.fournisseurs;
  const existing = findAuxiliaireByLibelle(block, resolved.libelle);

  const createOpts = { codeTvaId: extra.codeTvaId, reindex: false };
  const cpLigne = String(extra.compteCharge || '').trim();
  if (cpLigne && cpLigne.startsWith('6')) {
    createOpts.compteContrepartie = cpLigne;
  }

  const aux = findOrCreateAuxiliaireFournisseur(draft, resolved.libelle, createOpts);
  if (!aux) {
    return { ok: false, error: 'Création du compte tiers impossible' };
  }

  const rows = [...(draft.saisieAchats || [])];
  if (rowIndex < 0 || rowIndex >= rows.length) {
    return { ok: false, error: 'Ligne achat introuvable' };
  }
  rows[rowIndex] = applyAuxiliaireDefaultsToLigneAchat(rows[rowIndex] || {}, aux, draft);
  rows[rowIndex].fournisseur = resolved.libelle;
  if (!String(rows[rowIndex].libelle ?? '').trim()) {
    rows[rowIndex].libelle = libelleEcritureEffectifAchat(rows[rowIndex]);
  }
  draft.saisieAchats = rows;

  return {
    ok: true,
    compta: draft,
    result: {
      ...resolved,
      numero: aux.numero,
      created: !existing,
      auxiliaireId: aux.id,
    },
  };
}
