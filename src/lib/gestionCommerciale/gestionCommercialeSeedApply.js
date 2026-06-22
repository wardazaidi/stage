/**
 * Application du jeu démo gestion commerciale (format WARDA) — seed compte DEMO / enrichissement.
 */
import { dispatchFinaxisDataSaved } from '../societeHubSync.js';
import { getAdminAccounts } from '../storageKeys.js';
import { isDemoOwnerAccount } from '../demoMaSocieteRepair.js';
import { DEMO_ALPHA_SIRET } from '../demoSeedConstants.js';
import { buildEmetteurFromJuridique } from './gestionCommercialeDoc.js';
import {
  buildGcDemoBundle,
  exerciceHasGcWardaDemo,
  GC_DEMO_PIECES_COUNT,
  mergeGcDemoIntoBundle,
  mergeGcExerciseBlock,
} from './gestionCommercialeDemo.js';
import {
  GC_STORAGE_KEY,
  GC_STORAGE_NUMEROS_KEY,
  defaultGcParametres,
  loadGcParametres,
  saveGcParametres,
} from './gestionCommercialeParametres.js';

function normSiret14(v) {
  const d = String(v || '').replace(/\D/g, '');
  return d.length >= 14 ? d.slice(0, 14) : d;
}

function loadGcStorage() {
  let data = {};
  let numeros = {};
  try {
    const raw = localStorage.getItem(GC_STORAGE_KEY);
    data = raw ? JSON.parse(raw) : {};
    const rawN = localStorage.getItem(GC_STORAGE_NUMEROS_KEY);
    numeros = rawN ? JSON.parse(rawN) : {};
  } catch (_) {}
  return { data, numeros };
}

function saveGcStorage(data, numeros) {
  localStorage.setItem(GC_STORAGE_KEY, JSON.stringify(data));
  localStorage.setItem(GC_STORAGE_NUMEROS_KEY, JSON.stringify(numeros));
  dispatchFinaxisDataSaved();
}

export { mergeGcExerciseBlock };

function maxNumeroInList(list, prefix) {
  let max = 0;
  for (const x of list || []) {
    const m = String(x?.numero || '').match(new RegExp(`^${prefix}-(\\d+)$`, 'i'));
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return max;
}

function mergeNumerosForCode(prevN = {}, block = {}) {
  return {
    devis: Math.max(
      parseInt(prevN.devis, 10) || 1,
      maxNumeroInList(block.devis, 'DEV') + 1,
    ),
    facture: Math.max(
      parseInt(prevN.facture, 10) || 1,
      maxNumeroInList(block.factures, 'FAC') + 1,
    ),
    avoir: Math.max(parseInt(prevN.avoir, 10) || 1, maxNumeroInList(block.avoirs, 'AVO') + 1),
  };
}

function pickClientFromJuridique(core, emetteur) {
  const etabs = core?.etablissementsSecondaires || core?.etablissements || [];
  const ps = normSiret14(emetteur?.siret);
  const etab = (Array.isArray(etabs) ? etabs : []).find(
    (e) =>
      normSiret14(e?.siret || e?.numeroSIRET) !== ps &&
      normSiret14(e?.siret || e?.numeroSIRET).length === 14,
  );
  if (!etab) return null;
  return {
    row: etab,
    siret: normSiret14(etab.siret || etab.numeroSIRET),
    denomination: etab.denomination || 'Client démo',
  };
}

function fallbackEmetteur() {
  return buildEmetteurFromJuridique({ raisonSociale: 'SOCIÉTÉ DÉMO', siret: DEMO_ALPHA_SIRET });
}

/**
 * Liste les exercices à enrichir (un jeu WARDA par codeExercice).
 * Par défaut : toutes les sociétés du dirigeant demo@demo.com ; option `siret` pour filtrer une société.
 * @param {{ siret?: string }} [options]
 * @returns {{ codeExercice: string, exerciceId: string, emetteur: object, client: object|null, siret: string }[]}
 */
export function listGcCommercialDemoSeedTargets(options = {}) {
  const targetSiret = options.siret ? normSiret14(options.siret) : null;
  const seen = new Set();
  const targets = [];
  const { administrateurs } = getAdminAccounts();

  for (const admin of administrateurs || []) {
    if (!isDemoOwnerAccount(admin)) continue;
    const list = admin?.getSocietes?.() ?? admin?.societes ?? [];
    for (const soc of list) {
      if (!soc) continue;
      const socSiret = normSiret14(soc.siret);
      if (targetSiret && socSiret !== targetSiret) continue;
      const exercices = Array.isArray(soc.exercices) ? soc.exercices : [];
      for (const ex of exercices) {
        const codeExercice = String(ex?.codeExercice ?? ex?.id ?? '').trim();
        const exerciceId = String(ex?.id ?? '').trim();
        if (!codeExercice || seen.has(codeExercice)) continue;
        seen.add(codeExercice);
        const core = ex.juridique || soc.juridique || {};
        const fiscal = ex.fiscal || {};
        const emetteur = buildEmetteurFromJuridique(core, fiscal.numeroTVA);
        const client =
          pickClientFromJuridique(core, emetteur) ||
          pickClientFromJuridique(soc.juridique || {}, emetteur);
        targets.push({ codeExercice, exerciceId, emetteur, client, siret: socSiret });
      }
    }
  }

  return targets;
}

function ensureGcParametresForCode(codeExercice, template) {
  const cur = loadGcParametres(codeExercice);
  if (cur?.iban) return;
  saveGcParametres(codeExercice, {
    ...defaultGcParametres(),
    ...template,
    modeReglement: 'virement',
    iban: 'FR7630006000011234567890189',
    bic: 'BNPAFRPP',
    bonCommandeObligatoire: true,
  });
}

/**
 * Ajoute le jeu démo WARDA (DEMO-CONS, DEV/FAC/AVO cycle) sans effacer le stockage existant.
 * Un lot de ~30 articles / devis / factures / avoirs par codeExercice (chaque exercice du compte démo).
 * @param {{ siret?: string, codeExercices?: string[] }} [options]
 */
export function applyGcCommercialDemoSeed(options = {}) {
  let targets = listGcCommercialDemoSeedTargets(options);

  if (options.codeExercices?.length) {
    const allow = new Set(options.codeExercices.map((c) => String(c).trim()).filter(Boolean));
    targets = targets.filter((t) => allow.has(t.codeExercice));
    const known = new Set(targets.map((t) => t.codeExercice));
    const fallback = fallbackEmetteur();
    for (const code of allow) {
      if (known.has(code)) continue;
      targets.push({ codeExercice: code, exerciceId: '', emetteur: fallback, client: null, siret: '' });
    }
  }

  if (!targets.length) {
    targets = [
      { codeExercice: 'default', exerciceId: '', emetteur: fallbackEmetteur(), client: null, siret: '' },
    ];
  }

  const paramTemplate = defaultGcParametres();
  const { data, numeros } = loadGcStorage();
  let added = 0;
  const codes = [];

  for (const { codeExercice, emetteur, client } of targets) {
    codes.push(codeExercice);
    ensureGcParametresForCode(codeExercice, paramTemplate);

    const prevBlock = data[codeExercice] || {
      articles: [],
      devis: [],
      factures: [],
      avoirs: [],
    };
    if (exerciceHasGcWardaDemo(prevBlock, GC_DEMO_PIECES_COUNT)) continue;

    const demo = buildGcDemoBundle({
      codeExercice,
      emetteur,
      client,
      parametres: loadGcParametres(codeExercice),
    });
    const merged = mergeGcDemoIntoBundle(prevBlock, demo);
    data[codeExercice] = {
      articles: merged.articles,
      devis: merged.devis,
      factures: merged.factures,
      avoirs: merged.avoirs,
    };
    numeros[codeExercice] = mergeNumerosForCode(numeros[codeExercice], data[codeExercice]);
    added += 1;
  }

  if (added > 0) {
    saveGcStorage(data, numeros);
  }

  return { ok: true, exercicesEnrichis: added, codes, targets: targets.length };
}
