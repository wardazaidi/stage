/**
 * Saisie client (libellé tiers 411) — suggestions et rattachement ligne vente.
 */
import {
  applyAuxiliaireDefaultsToLigneVente,
  codeTiersFromNom,
  ensureAuxiliairesTiers,
  findAuxiliaireByLibelle,
  findOrCreateAuxiliaireClient,
  nomTiersFromEntry,
  normalizeTiersLibelle,
} from './comptabiliteAuxiliaires.js';
import { libelleEcritureEffectifVente } from './saisieVentes.js';
import {
  buildFournisseurSearchHaystack,
  filterFournisseurSuggestions,
  resolveFournisseurLibelle,
  validateLibelleTiersSaisie,
} from './fournisseurSaisie.js';

export { validateLibelleTiersSaisie };

export function listClientSuggestions(compta) {
  if (!compta) return [];
  const aux = ensureAuxiliairesTiers(compta);
  const seen = new Set();
  const out = [];

  for (const e of aux.clients.entries || []) {
    if (e.actif === false) continue;
    const libelle = nomTiersFromEntry(e);
    const norm = normalizeTiersLibelle(libelle);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const numero = String(e.numero || '').trim();
    const codeTiers = String(e.codeTiers || codeTiersFromNom(libelle) || '').trim();
    const row = { libelle, norm, numero, codeTiers, entryId: e.id, source: 'aux' };
    row.searchHaystack = buildFournisseurSearchHaystack(row);
    out.push(row);
  }

  for (const l of compta.saisieVentes || []) {
    const libelle = String(l.client || '').trim();
    if (!libelle) continue;
    const norm = normalizeTiersLibelle(libelle);
    if (!norm || seen.has(norm)) continue;
    seen.add(norm);
    const numero = String(l.compteClientAux || '').trim();
    const row = {
      libelle,
      norm,
      numero,
      codeTiers: numero.startsWith('411') ? numero.slice(3) : codeTiersFromNom(libelle),
      source: 'saisie',
    };
    row.searchHaystack = buildFournisseurSearchHaystack(row);
    out.push(row);
  }

  out.sort((a, b) => a.norm.localeCompare(b.norm, 'fr'));
  return out;
}

export function filterClientSuggestions(suggestions, query, limit = 20) {
  return filterFournisseurSuggestions(suggestions, query, limit);
}

export function resolveClientLibelle(compta, raw) {
  return resolveFournisseurLibelle(compta, raw);
}

export function commitClientSurLigne(compta, rowIndex, raw, extra = {}) {
  const resolved = resolveClientLibelle(compta, raw);
  if (!resolved.ok) {
    return {
      ok: false,
      error: resolved.empty ? 'Libellé client requis' : resolved.error || 'Libellé client invalide',
    };
  }

  const draft = JSON.parse(JSON.stringify(compta));
  ensureAuxiliairesTiers(draft);
  const block = draft.auxiliairesTiers.clients;
  const existing = findAuxiliaireByLibelle(block, resolved.libelle);

  const createOpts = { codeTvaId: extra.codeTvaId, reindex: false };
  const cpLigne = String(extra.compteProduit || '').trim();
  if (cpLigne && cpLigne.startsWith('7')) {
    createOpts.compteContrepartie = cpLigne;
  }

  const aux = findOrCreateAuxiliaireClient(draft, resolved.libelle, createOpts);
  if (!aux) {
    return { ok: false, error: 'Création du compte client impossible' };
  }

  const rows = [...(draft.saisieVentes || [])];
  if (rowIndex < 0 || rowIndex >= rows.length) {
    return { ok: false, error: 'Ligne vente introuvable' };
  }
  rows[rowIndex] = applyAuxiliaireDefaultsToLigneVente(rows[rowIndex] || {}, aux, draft);
  rows[rowIndex].client = resolved.libelle;
  if (!String(rows[rowIndex].libelle ?? '').trim()) {
    rows[rowIndex].libelle = libelleEcritureEffectifVente(rows[rowIndex]);
  }
  draft.saisieVentes = rows;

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
