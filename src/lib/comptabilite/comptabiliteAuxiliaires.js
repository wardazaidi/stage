/**
 * Comptes auxiliaires classe 4 — fournisseurs 401FREE, 401A… / clients 411…
 * N° compte = racine (401) + code tiers (FREE, EDF…), sans « 0 » intermédiaire.
 */
import { newId } from './comptabiliteTypes.js';
import { numerosCompteEgaux } from './pcgDefaults.js';
import { findCodeTva } from './tvaDefaults.js';

export const RACINE_AUX_FOURNISSEUR = '401';
export const RACINE_AUX_CLIENT = '411';

export function emptyAuxiliairesTiers(parametres, codesTva) {
  const defaultTva =
    (codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (codesTva || []).find((c) => c.actif !== false);
  const p = parametres || {};
  return {
    fournisseurs: {
      racine: RACINE_AUX_FOURNISSEUR,
      compteCollectif: p.compteFournisseur || '401000',
      entries: [],
    },
    clients: {
      racine: RACINE_AUX_CLIENT,
      compteCollectif: p.compteClient || '411000',
      entries: [],
    },
  };
}

export function normalizeTiersLibelle(name) {
  return String(name || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toUpperCase();
}

/** Suite alphabétique : A…Z, AA, AB… */
export function lettreAuxiliaireAtIndex(index) {
  let n = index;
  let s = '';
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

/** Code court du tiers à partir du libellé saisi (ex. FREE, EDF). */
export function codeTiersFromNom(nom) {
  const n = normalizeTiersLibelle(nom);
  let code = n.replace(/[^A-Z0-9]/g, '');
  if (!code) code = 'DIVERS';
  return code.slice(0, 12);
}

/** N° auxiliaire : 401 + code (ex. 401FREE, 401A). */
export function numeroAuxiliaireTiers(racine, codeTiers) {
  const r = String(racine || RACINE_AUX_FOURNISSEUR).trim();
  const c = String(codeTiers || '').trim();
  return `${r}${c}`;
}

/** @deprecated Utiliser numeroAuxiliaireTiers */
export function numeroAuxiliaire(racine, lettre) {
  return numeroAuxiliaireTiers(racine, lettre);
}

function normalizeNumeroAuxLegacy(numero, racine) {
  let num = String(numero || '').trim();
  const r = String(racine || RACINE_AUX_FOURNISSEUR).trim();
  if (num.startsWith(`${r}0`) && num.length > r.length + 1) {
    num = r + num.slice(r.length + 1);
  }
  if (num.startsWith('4010')) num = `401${num.slice(4)}`;
  if (num.startsWith('4110')) num = `411${num.slice(4)}`;
  return num;
}

export function kindFromAuxBlock(block) {
  return block?.racine === RACINE_AUX_CLIENT ? 'client' : 'fournisseur';
}

/** Retire le préfixe « Fournisseur / Client » d’un libellé tiers. */
export function stripLibellePrefixTiers(text) {
  return String(text ?? '')
    .trim()
    .replace(/^(Fournisseurs?|Clients?)\s+/i, '')
    .trim();
}

/** Libellé du compte auxiliaire (nom du tiers uniquement, sans préfixe). */
export function libelleAuxiliaireCompte(kind, code, nomTiers) {
  const nom = stripLibellePrefixTiers(nomTiers);
  if (nom) return nom;
  const c = String(code || 'A').trim() || 'A';
  return c;
}

/** Compte auxiliaire 401… / 411… (hors collectifs 401000 / 411000). */
export function isCompteAuxiliaire401411(numero) {
  let n = String(numero ?? '')
    .trim()
    .replace(/\s/g, '');
  if (n.startsWith('4010') && n !== '401000') n = `401${n.slice(4)}`;
  if (n.startsWith('4110') && n !== '411000') n = `411${n.slice(4)}`;
  if (n.startsWith('401') && n !== '401000' && n.length > 3) return true;
  if (n.startsWith('411') && n !== '411000' && n.length > 3) return true;
  return false;
}

/** Partie du n° de compte après 401 / 411 (ex. 401ACME → ACME). */
export function suffixeCompteAuxiliaire(numero) {
  let n = String(numero ?? '')
    .trim()
    .replace(/\s/g, '');
  if (n.startsWith('4010') && n !== '401000') n = `401${n.slice(4)}`;
  if (n.startsWith('4110') && n !== '411000') n = `411${n.slice(4)}`;
  if (n.startsWith('401') && n !== '401000') return n.slice(3).trim();
  if (n.startsWith('411') && n !== '411000') return n.slice(3).trim();
  return '';
}

/**
 * Libellé plan PCG proposé pour un auxiliaire 401/411 : suffixe du n° de compte uniquement
 * (ex. 401ACME → ACME), sans reprise des libellés de mouvements.
 */
export function proposeLibelleCompteAuxiliaire(compteNumero, libelleSource = '') {
  if (isCompteAuxiliaire401411(compteNumero)) {
    return suffixeCompteAuxiliaire(compteNumero);
  }
  return String(libelleSource || '').trim();
}

/** Raison sociale / nom réel du tiers (distinct du libellé de compte). */
export function nomTiersFromEntry(entry) {
  if (!entry) return '';
  const nt = stripLibellePrefixTiers(entry.nomTiers);
  if (nt) return nt;
  const lib = String(entry.libelle || '').trim();
  if (/^FOURNISSEURS?\s+[A-Z]$/i.test(lib) || /^CLIENTS?\s+[A-Z]$/i.test(lib)) return '';
  return stripLibellePrefixTiers(lib);
}

function defaultContrepartieFournisseur(parametres) {
  return String(parametres?.compteChargeDefault || '607000').trim();
}

function defaultContrepartieClient() {
  return '707000';
}

function defaultCodeTvaId(codesTva) {
  const t =
    (codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (codesTva || []).find((c) => c.actif !== false);
  return t?.id || null;
}

export function ensureAuxiliairesTiers(compta) {
  if (!compta.auxiliairesTiers || typeof compta.auxiliairesTiers !== 'object') {
    compta.auxiliairesTiers = emptyAuxiliairesTiers(compta.parametres, compta.codesTva);
  }
  const aux = compta.auxiliairesTiers;
  if (!aux.fournisseurs) {
    aux.fournisseurs = emptyAuxiliairesTiers(compta.parametres, compta.codesTva).fournisseurs;
  }
  if (!aux.clients) {
    aux.clients = emptyAuxiliairesTiers(compta.parametres, compta.codesTva).clients;
  }
  if (!aux.fournisseurs.racine || aux.fournisseurs.racine === '4010') {
    aux.fournisseurs.racine = RACINE_AUX_FOURNISSEUR;
  }
  if (!aux.clients.racine || aux.clients.racine === '4110') {
    aux.clients.racine = RACINE_AUX_CLIENT;
  }
  if (!Array.isArray(aux.fournisseurs.entries)) aux.fournisseurs.entries = [];
  if (!Array.isArray(aux.clients.entries)) aux.clients.entries = [];
  aux.fournisseurs.entries = aux.fournisseurs.entries.map((e) =>
    migrateAuxiliaireEntry(e, 'fournisseur')
  );
  aux.clients.entries = aux.clients.entries.map((e) => migrateAuxiliaireEntry(e, 'client'));
  return aux;
}

function migrateAuxiliaireEntry(entry, kind) {
  if (!entry) return entry;
  const racine = kind === 'client' ? RACINE_AUX_CLIENT : RACINE_AUX_FOURNISSEUR;
  const nom = nomTiersFromEntry(entry);
  const code = entry.codeTiers || codeTiersFromNom(nom) || entry.lettre || 'A';
  const numero =
    normalizeNumeroAuxLegacy(entry.numero, racine) || numeroAuxiliaireTiers(racine, code);
  return {
    ...entry,
    nomTiers: nom,
    codeTiers: code,
    lettre: entry.lettre || code,
    numero,
    libelle: libelleAuxiliaireCompte(kind, code, nom),
  };
}

/** Réindexe les lettres A, B, C… selon l’ordre alphabétique des libellés. */
export function reindexAuxiliairesAlphabetique(block) {
  const racine = block.racine || RACINE_AUX_FOURNISSEUR;
  const kind = kindFromAuxBlock(block);
  const actifs = (block.entries || []).filter((e) => e && e.actif !== false);
  const inactifs = (block.entries || []).filter((e) => e && e.actif === false);
  const sorted = [...actifs].sort((a, b) =>
    normalizeTiersLibelle(nomTiersFromEntry(a)).localeCompare(
      normalizeTiersLibelle(nomTiersFromEntry(b)),
      'fr'
    )
  );
  const reindexed = sorted.map((entry, i) => {
    const lettre = lettreAuxiliaireAtIndex(i);
    const nom = nomTiersFromEntry(entry);
    const code = entry.codeTiers || codeTiersFromNom(nom) || lettre;
    return {
      ...entry,
      lettre,
      codeTiers: code,
      numero: numeroAuxiliaireTiers(racine, code),
      nomTiers: nom,
      libelle: libelleAuxiliaireCompte(kind, code, nom),
    };
  });
  return { ...block, entries: [...reindexed, ...inactifs] };
}

export function reindexAllAuxiliaires(compta) {
  const aux = ensureAuxiliairesTiers(compta);
  aux.fournisseurs = reindexAuxiliairesAlphabetique(aux.fournisseurs);
  aux.clients = reindexAuxiliairesAlphabetique(aux.clients);
  return aux;
}

/** Jeu minimal si aucun tiers n’est encore connu dans le dossier. */
export const DEFAULT_AUX_FOURNISSEURS = [
  'ACHATS DIVERS',
  'EDF ENTREPRISES',
  'FOURNISSEUR DIVERS',
  'ORANGE BUSINESS SERVICES',
  'TOTALENERGIES MARKETING FRANCE',
];

export const DEFAULT_AUX_CLIENTS = ['CLIENT DIVERS', 'CLIENTS EXPORT'];

export function libelleTiersClient(record) {
  if (!record || typeof record !== 'object') return '';
  const denomination = String(record.denomination || '').trim();
  if (denomination) return denomination;
  const nom = String(record.nom || '').trim();
  const prenom = String(record.prenom || '').trim();
  const composed = [prenom, nom].filter(Boolean).join(' ').trim();
  return composed || nom;
}

function uniqueSortedLibelles(names) {
  const map = new Map();
  (names || []).forEach((raw) => {
    const t = String(raw || '').trim();
    if (!t || t === '—') return;
    const norm = normalizeTiersLibelle(t);
    if (!map.has(norm)) map.set(norm, t);
  });
  return [...map.values()].sort((a, b) =>
    normalizeTiersLibelle(a).localeCompare(normalizeTiersLibelle(b), 'fr')
  );
}

/** Libellés fournisseurs uniques (saisie achats + sources externes), triés A → Z. */
export function collectFournisseurLibelles(compta, extra = []) {
  const names = Array.isArray(extra) ? [...extra] : [];
  (compta?.saisieAchats || []).forEach((l) => {
    if (l?.fournisseur) names.push(l.fournisseur);
  });
  return uniqueSortedLibelles(names);
}

/** Libellés clients uniques depuis les sources, triés A → Z. */
export function collectClientLibelles(compta, extra = []) {
  return uniqueSortedLibelles(Array.isArray(extra) ? extra : []);
}

export function findAuxiliaireByLibelle(block, libelle) {
  const norm = normalizeTiersLibelle(libelle);
  if (!norm) return null;
  return (
    (block.entries || []).find(
      (e) => e.actif !== false && normalizeTiersLibelle(nomTiersFromEntry(e)) === norm
    ) || null
  );
}

export function findAuxiliaireByNumero(compta, numero) {
  const n = String(numero || '').trim();
  if (!n) return null;
  const aux = ensureAuxiliairesTiers(compta);
  for (const block of [aux.fournisseurs, aux.clients]) {
    const hit = (block.entries || []).find((e) => e.actif !== false && e.numero === n);
    if (hit) return { ...hit, kind: block === aux.fournisseurs ? 'fournisseur' : 'client' };
  }
  return null;
}

/**
 * Crée ou retrouve un auxiliaire fournisseur pour un libellé.
 * @param {object} compta
 * @param {string} libelle
 * @param {{ compteContrepartie?: string, codeTvaId?: string, reindex?: boolean }} [opts]
 */
export function findOrCreateAuxiliaireFournisseur(compta, libelle, opts = {}) {
  const aux = ensureAuxiliairesTiers(compta);
  const block = aux.fournisseurs;
  const norm = normalizeTiersLibelle(libelle);
  if (!norm) return null;

  let entry = findAuxiliaireByLibelle(block, norm);
  if (entry) {
    if (opts.compteContrepartie) entry.compteContrepartie = opts.compteContrepartie;
    return entry;
  }

  const codeTiers = codeTiersFromNom(norm);
  const numero = numeroAuxiliaireTiers(block.racine, codeTiers);
  entry = (block.entries || []).find((e) => e.actif !== false && e.numero === numero);
  if (entry) return entry;

  entry = {
    id: newId('aux'),
    codeTiers,
    lettre: codeTiers,
    numero,
    nomTiers: norm,
    libelle: libelleAuxiliaireCompte('fournisseur', codeTiers, norm),
    compteContrepartie:
      opts.compteContrepartie !== undefined && String(opts.compteContrepartie).trim() !== ''
        ? String(opts.compteContrepartie).trim()
        : '',
    codeTvaId: opts.codeTvaId || defaultCodeTvaId(compta.codesTva),
    actif: true,
  };
  block.entries.push(entry);

  if (opts.reindex !== false) {
    aux.fournisseurs = reindexAuxiliairesAlphabetique(block);
    entry =
      findAuxiliaireByLibelle(aux.fournisseurs, norm) ||
      aux.fournisseurs.entries[aux.fournisseurs.entries.length - 1];
  }

  return entry;
}

export function findOrCreateAuxiliaireClient(compta, libelle, opts = {}) {
  const aux = ensureAuxiliairesTiers(compta);
  const block = aux.clients;
  const norm = normalizeTiersLibelle(libelle);
  if (!norm) return null;

  let entry = findAuxiliaireByLibelle(block, norm);
  if (entry) {
    if (opts.compteContrepartie) entry.compteContrepartie = opts.compteContrepartie;
    return entry;
  }

  const codeTiers = codeTiersFromNom(norm);
  const numero = numeroAuxiliaireTiers(block.racine, codeTiers);
  entry = (block.entries || []).find((e) => e.actif !== false && e.numero === numero);
  if (entry) return entry;

  entry = {
    id: newId('aux'),
    codeTiers,
    lettre: codeTiers,
    numero,
    nomTiers: norm,
    libelle: libelleAuxiliaireCompte('client', codeTiers, norm),
    compteContrepartie:
      opts.compteContrepartie !== undefined && String(opts.compteContrepartie).trim() !== ''
        ? String(opts.compteContrepartie).trim()
        : '',
    codeTvaId: opts.codeTvaId || defaultCodeTvaId(compta.codesTva),
    actif: true,
  };
  block.entries.push(entry);

  if (opts.reindex !== false) {
    aux.clients = reindexAuxiliairesAlphabetique(block);
    entry =
      findAuxiliaireByLibelle(aux.clients, norm) ||
      aux.clients.entries[aux.clients.entries.length - 1];
  }

  return entry;
}

/**
 * Crée tous les auxiliaires manquants puis réindexe A, B, C… selon l’ordre alphabétique des libellés.
 * @param {object} compta
 * @param {{ fournisseurs?: string[], clients?: string[] }} [sources]
 * @param {{ useDefaultsIfEmpty?: boolean, syncMissing?: boolean }} [opts]
 * @returns {{ compta: object, changed: boolean }}
 */
export function bootstrapAuxiliairesAlphabetiques(compta, sources = {}, opts = {}) {
  ensureAuxiliairesTiers(compta);
  const before = JSON.stringify(compta.auxiliairesTiers);

  const importTierSources =
    opts.importTierSources !== undefined
      ? opts.importTierSources
      : compta.parametres?.auxiliairesImportTierSources !== false;

  let fLibs = importTierSources
    ? collectFournisseurLibelles(compta, sources.fournisseurs)
    : collectFournisseurLibelles(compta, []);
  let cLibs = importTierSources
    ? collectClientLibelles(compta, sources.clients)
    : collectClientLibelles(compta, []);

  const noEntries =
    !(compta.auxiliairesTiers.fournisseurs.entries || []).length &&
    !(compta.auxiliairesTiers.clients.entries || []).length;

  if (
    importTierSources &&
    opts.useDefaultsIfEmpty !== false &&
    noEntries &&
    fLibs.length === 0 &&
    cLibs.length === 0
  ) {
    fLibs = [...DEFAULT_AUX_FOURNISSEURS];
    cLibs = [...DEFAULT_AUX_CLIENTS];
  }

  if (importTierSources) {
    for (const lib of fLibs) {
      if (!findAuxiliaireByLibelle(compta.auxiliairesTiers.fournisseurs, lib)) {
        findOrCreateAuxiliaireFournisseur(compta, lib, { reindex: false });
      }
    }
    for (const lib of cLibs) {
      if (!findAuxiliaireByLibelle(compta.auxiliairesTiers.clients, lib)) {
        findOrCreateAuxiliaireClient(compta, lib, { reindex: false });
      }
    }
  } else {
    const saisieF = collectFournisseurLibelles(compta, []);
    for (const lib of saisieF) {
      if (!findAuxiliaireByLibelle(compta.auxiliairesTiers.fournisseurs, lib)) {
        findOrCreateAuxiliaireFournisseur(compta, lib, { reindex: false });
      }
    }
  }

  if (opts.syncMissing !== false) {
    reindexAllAuxiliaires(compta);
    syncAuxiliairesToPlanComptable(compta);
  }

  const changed = before !== JSON.stringify(compta.auxiliairesTiers);
  return { compta, changed };
}

/** Injecte / met à jour les comptes auxiliaires dans le plan comptable (classe 4). */
export function syncAuxiliairesToPlanComptable(compta) {
  const aux = ensureAuxiliairesTiers(compta);
  const plan = Array.isArray(compta.planComptable) ? [...compta.planComptable] : [];
  const withoutOldAux = plan.filter((c) => !c.auxiliaireTiers);

  const pushAux = (entry, kind) => {
    if (!entry || entry.actif === false) return;
    const type = kind === 'client' ? 'actif' : 'passif';
    withoutOldAux.push({
      id: entry.id || newId('pcg'),
      numero: entry.numero,
      libelle:
        entry.libelle ||
        libelleAuxiliaireCompte(kind, entry.codeTiers || entry.lettre, nomTiersFromEntry(entry)),
      classe: '4',
      type,
      actif: true,
      auxiliaireTiers: true,
      auxiliaireKind: kind,
      auxiliaireLettre: entry.lettre,
      compteContrepartie: entry.compteContrepartie,
      codeTvaId: entry.codeTvaId,
    });
  };

  for (const e of aux.fournisseurs.entries || []) pushAux(e, 'fournisseur');
  for (const e of aux.clients.entries || []) pushAux(e, 'client');

  withoutOldAux.sort((a, b) => String(a.numero).localeCompare(String(b.numero)));
  compta.planComptable = withoutOldAux;
  return compta;
}

export function resolveAuxiliaireForAchat(compta, ligne) {
  const auxId = ligne.auxiliaireFournisseurId;
  const aux = ensureAuxiliairesTiers(compta);
  if (auxId) {
    const hit = (aux.fournisseurs.entries || []).find((e) => e.id === auxId && e.actif !== false);
    if (hit) return hit;
  }
  const lib = ligne.fournisseur || ligne.libelle;
  if (!lib) return null;
  const opts = { codeTvaId: ligne.codeTvaId, reindex: false };
  if (String(ligne.compteCharge || '').trim()) {
    opts.compteContrepartie = String(ligne.compteCharge).trim();
  }
  return findOrCreateAuxiliaireFournisseur(compta, lib, opts);
}

export function resolveAuxiliaireForVente(compta, ligne) {
  const auxId = ligne.auxiliaireClientId;
  const aux = ensureAuxiliairesTiers(compta);
  if (auxId) {
    const hit = (aux.clients.entries || []).find((e) => e.id === auxId && e.actif !== false);
    if (hit) return hit;
  }
  const lib = ligne.client || ligne.libelle;
  if (!lib) return null;
  const opts = { codeTvaId: ligne.codeTvaId, reindex: false };
  if (String(ligne.compteProduit || '').trim()) {
    opts.compteContrepartie = String(ligne.compteProduit).trim();
  }
  return findOrCreateAuxiliaireClient(compta, lib, opts);
}

const MSG_COMPTE_MOUVEMENTE =
  'Compte mouvementé (présent dans le journal, le grand livre ou la balance) — suppression impossible.';

/** Ensemble des numéros de comptes ayant au moins un mouvement comptabilisé. */
export function buildComptesMouvementesSet(compta, extraNumeros) {
  const set = new Set();
  const add = (raw) => {
    const n = String(raw || '').trim();
    if (n) set.add(n);
  };
  (compta?.ecritures || []).forEach((ec) => {
    (ec.lignes || []).forEach((ln) => add(ln.compteNumero));
  });
  if (extraNumeros instanceof Set) {
    extraNumeros.forEach(add);
  } else if (Array.isArray(extraNumeros)) {
    extraNumeros.forEach(add);
  }
  return set;
}

/** Vérifie si un numéro de compte est présent dans des écritures comptabilisées. */
export function compteUtiliseDansEcritures(compta, numero) {
  const n = String(numero || '').trim();
  if (!n) return false;
  return buildComptesMouvementesSet(compta).has(n);
}

/** Alias métier : un compte mouvementé ne peut pas être supprimé. */
export function compteEstMouvemente(compta, numero, cacheSet) {
  const n = String(numero || '').trim();
  if (!n) return false;
  const set = cacheSet || buildComptesMouvementesSet(compta);
  for (const m of set) {
    if (numerosCompteEgaux(m, n)) return true;
  }
  return false;
}

export function messageCompteMouvemente(numero) {
  const n = String(numero || '').trim();
  return n ? `Le compte ${n} est mouvementé — suppression impossible.` : MSG_COMPTE_MOUVEMENTE;
}

/**
 * Supprime un compte du plan (et l’auxiliaire lié le cas échéant).
 * @returns {{ ok: boolean, message?: string }}
 */
export function deletePlanCompte(compta, compteId, mouvementsEtendus) {
  if (!compteId) return { ok: false, message: 'Compte introuvable' };
  const plan = compta.planComptable || [];
  const idx = plan.findIndex((c) => c.id === compteId);
  if (idx < 0) return { ok: false, message: 'Compte introuvable' };
  const acc = plan[idx];
  const numero = String(acc.numero || '').trim();
  const moved = buildComptesMouvementesSet(compta, mouvementsEtendus);

  if (numero && compteEstMouvemente(compta, numero, moved)) {
    return { ok: false, message: messageCompteMouvemente(numero) };
  }

  compta.planComptable = plan.filter((c) => c.id !== compteId);

  if (acc.auxiliaireTiers) {
    const aux = ensureAuxiliairesTiers(compta);
    const block = acc.auxiliaireKind === 'client' ? aux.clients : aux.fournisseurs;
    block.entries = (block.entries || []).filter((e) => e.numero !== numero && e.id !== acc.id);
    if (acc.auxiliaireKind === 'client') {
      aux.clients = reindexAuxiliairesAlphabetique(aux.clients);
    } else {
      aux.fournisseurs = reindexAuxiliairesAlphabetique(aux.fournisseurs);
    }
  }

  if (numero) {
    compta.saisieAchats = (compta.saisieAchats || []).map((l) => {
      if (l.compteFournisseurAux === numero || l.compteCharge === numero) {
        return {
          ...l,
          auxiliaireFournisseurId: null,
          compteFournisseurAux: '',
        };
      }
      return l;
    });
  }

  syncAuxiliairesToPlanComptable(compta);
  return { ok: true };
}

/**
 * Supprime un auxiliaire fournisseur ou client.
 * @param {'fournisseur'|'client'} kind
 */
export function deleteAuxiliaireEntry(compta, kind, entryId, mouvementsEtendus) {
  const aux = ensureAuxiliairesTiers(compta);
  const block = kind === 'client' ? aux.clients : aux.fournisseurs;
  const entry = (block.entries || []).find((e) => e.id === entryId);
  if (!entry) return { ok: false, message: 'Auxiliaire introuvable' };
  const moved = buildComptesMouvementesSet(compta, mouvementsEtendus);

  if (entry.numero && compteEstMouvemente(compta, entry.numero, moved)) {
    return { ok: false, message: messageCompteMouvemente(entry.numero) };
  }

  block.entries = (block.entries || []).filter((e) => e.id !== entryId);
  if (kind === 'client') {
    aux.clients = reindexAuxiliairesAlphabetique(aux.clients);
  } else {
    aux.fournisseurs = reindexAuxiliairesAlphabetique(aux.fournisseurs);
  }

  compta.saisieAchats = (compta.saisieAchats || []).map((l) => {
    if (l.auxiliaireFournisseurId === entryId) {
      return {
        ...l,
        auxiliaireFournisseurId: null,
        compteFournisseurAux: '',
        fournisseur: '',
      };
    }
    return l;
  });

  syncAuxiliairesToPlanComptable(compta);
  return { ok: true };
}

/**
 * Supprime tous les auxiliaires non mouvementés (absents des écritures comptabilisées).
 * Désactive l’import automatique depuis clients / NDF / GC au rechargement.
 * @returns {{ ok: boolean, removedFournisseurs: number, removedClients: number, keptFournisseurs: number, keptClients: number }}
 */
export function purgeAuxiliairesNonMouvementes(compta, mouvementsEtendus) {
  const aux = ensureAuxiliairesTiers(compta);
  const moved = buildComptesMouvementesSet(compta, mouvementsEtendus);
  const removedIds = new Set();
  const removedNumeros = new Set();

  function purgeBlock(block) {
    const kept = [];
    let removed = 0;
    for (const e of block.entries || []) {
      const numero = String(e.numero || '').trim();
      if (numero && compteEstMouvemente(compta, numero, moved)) {
        kept.push(e);
      } else {
        removed += 1;
        if (e.id) removedIds.add(e.id);
        if (numero) removedNumeros.add(numero);
      }
    }
    block.entries = kept;
    return { kept: kept.length, removed };
  }

  const f = purgeBlock(aux.fournisseurs);
  const c = purgeBlock(aux.clients);

  compta.saisieAchats = (compta.saisieAchats || []).map((l) => {
    const hitId = l.auxiliaireFournisseurId && removedIds.has(l.auxiliaireFournisseurId);
    const hitNum =
      l.compteFournisseurAux && removedNumeros.has(String(l.compteFournisseurAux).trim());
    if (!hitId && !hitNum) return l;
    return {
      ...l,
      auxiliaireFournisseurId: null,
      compteFournisseurAux: '',
    };
  });

  reindexAllAuxiliaires(compta);
  syncAuxiliairesToPlanComptable(compta);

  compta.parametres = {
    ...(compta.parametres || {}),
    auxiliairesImportTierSources: false,
  };

  return {
    ok: true,
    removedFournisseurs: f.removed,
    removedClients: c.removed,
    keptFournisseurs: f.kept,
    keptClients: c.kept,
  };
}

export function applyAuxiliaireDefaultsToLigneAchat(ligne, auxEntry, compta) {
  if (!auxEntry) return ligne;
  const codeTvaId = ligne.codeTvaId || auxEntry.codeTvaId;
  const codeTva = findCodeTva(compta.codesTva, codeTvaId);
  return {
    ...ligne,
    fournisseur: nomTiersFromEntry(auxEntry) || auxEntry.libelle,
    auxiliaireFournisseurId: auxEntry.id,
    compteFournisseurAux: auxEntry.numero,
    compteCharge: ligne.compteCharge || auxEntry.compteContrepartie || '',
    codeTvaId,
    _codeTvaLabel: codeTva ? `${codeTva.code} (${codeTva.taux} %)` : '',
  };
}

export function applyAuxiliaireDefaultsToLigneVente(ligne, auxEntry, compta) {
  if (!auxEntry) return ligne;
  const codeTvaId = ligne.codeTvaId || auxEntry.codeTvaId;
  const codeTva = findCodeTva(compta.codesTva, codeTvaId);
  return {
    ...ligne,
    client: nomTiersFromEntry(auxEntry) || auxEntry.libelle,
    auxiliaireClientId: auxEntry.id,
    compteClientAux: auxEntry.numero,
    compteProduit: ligne.compteProduit || auxEntry.compteContrepartie || '',
    codeTvaId,
    _codeTvaLabel: codeTva ? `${codeTva.code} (${codeTva.taux} %)` : '',
  };
}
