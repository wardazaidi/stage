/**
 * Persistance comptabilité générale — exercice.comptabilite (hub adminAccounts).
 */
import { STORAGE_KEYS } from './storageConstants.js';
import { getStored, setStored } from './storageLayer.js';
import { locateExerciceForHub, readExerciceEtablissementsHub, getExercicesHubSnapshot } from './storageHubExercice.js';
import { ensureComptabiliteFromFiscal } from '../comptabilite/comptabiliteEngine.js';
import { libelleTiersClient } from '../comptabilite/comptabiliteAuxiliaires.js';
import {
  alignComptabiliteNumerosComptes,
  ensureComptesMouvementesDansPlan,
  formatNumeroComptePcg,
  mergePlanWithCatalog,
  normalizeNumeroCompte,
  numerosCompteEgaux,
  rebuildPlanPcgPreservingMouvementes,
} from '../comptabilite/pcgDefaults.js';
import { emptyComptabilite } from '../comptabilite/comptabiliteTypes.js';

const GC_STORAGE_KEY = 'gestionCommerciale';

function readGcClientDenominations(codeExercice) {
  if (typeof localStorage === 'undefined') return [];
  const codeExo = String(codeExercice || 'default').trim() || 'default';
  try {
    const raw = localStorage.getItem(GC_STORAGE_KEY);
    const all = raw ? JSON.parse(raw) : {};
    const block = all[codeExo] || {};
    const names = [];
    ['devis', 'factures', 'avoirs'].forEach((key) => {
      (block[key] || []).forEach((doc) => {
        const d =
          doc?.clientDenomination ||
          doc?.client?.denomination ||
          doc?.clientDenomination ||
          '';
        if (d) names.push(String(d).trim());
      });
    });
    return names;
  } catch {
    return [];
  }
}

function gatherAuxiliairesTierSources(loc, adminId, societeCodeInterne, exerciceId) {
  const fournisseurs = [];
  const clients = [];
  const soc = loc?.soc;
  const ex = loc?.ex;
  if (!soc || !ex) return { fournisseurs, clients };

  (soc.clients || []).forEach((c) => {
    const lib = libelleTiersClient(c);
    if (lib) clients.push(lib);
  });

  const et = readExerciceEtablissementsHub(adminId, societeCodeInterne, exerciceId);
  if (et.success && Array.isArray(et.etablissements)) {
    et.etablissements.forEach((e) => {
      const d = String(e.denomination || e.enseigne || e.raisonSociale || '').trim();
      if (d && d !== '—') clients.push(d);
    });
  }

  const jur = ex.juridique && typeof ex.juridique === 'object' ? ex.juridique : {};
  const ndfDoc = jur.hubNotesDeFrais?.document || jur.hubNotesDeFrais;
  const ndfLignes = Array.isArray(ndfDoc?.lignes) ? ndfDoc.lignes : [];
  ndfLignes.forEach((l) => {
    if (l?.fournisseur) fournisseurs.push(String(l.fournisseur).trim());
  });

  const codeExo = ex.codeExercice || ex.id || 'default';
  clients.push(...readGcClientDenominations(codeExo));

  return { fournisseurs, clients };
}

/**
 * Numéros de comptes mouvementés et lignes de plan associées — tous les exercices de la société.
 */
export function collectComptesMouvementesSocieteHub(adminId, societeCodeInterne) {
  if (!adminId || !societeCodeInterne) {
    return { success: false, error: 'Paramètres invalides', numeros: new Set(), planRows: [] };
  }
  try {
    const { exercices } = getExercicesHubSnapshot(adminId, societeCodeInterne);
    const numeros = new Set();
    for (const ex of exercices) {
      const compta = ex?.comptabilite;
      for (const ec of compta?.ecritures || []) {
        for (const ln of ec.lignes || []) {
          const n = formatNumeroComptePcg(normalizeNumeroCompte(ln.compteNumero));
          if (n) numeros.add(n);
        }
      }
    }

    const planRows = [];
    const seen = new Set();
    const isMoved = (numero) => [...numeros].some((m) => numerosCompteEgaux(m, numero));

    for (const ex of exercices) {
      for (const c of ex?.comptabilite?.planComptable || []) {
        if (!c?.numero || c.actif === false) continue;
        const n = formatNumeroComptePcg(c.numero);
        if (!n || !isMoved(n)) continue;
        if ([...seen].some((s) => numerosCompteEgaux(s, n))) continue;
        seen.add(n);
        planRows.push({ ...c, numero: n, actif: c.actif !== false });
      }
    }

    return { success: true, numeros, planRows };
  } catch (e) {
    return {
      success: false,
      error: e.message || 'Erreur lecture mouvements société',
      numeros: new Set(),
      planRows: [],
    };
  }
}

export function readExerciceComptabiliteHub(adminId, societeCodeInterne, exerciceId, opts = {}) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex } = loc;
    const fiscal =
      ex.fiscal && typeof ex.fiscal === 'object'
        ? JSON.parse(JSON.stringify(ex.fiscal))
        : {};
    const raw =
      ex.comptabilite && typeof ex.comptabilite === 'object'
        ? JSON.parse(JSON.stringify(ex.comptabilite))
        : emptyComptabilite();
    const tierSources = gatherAuxiliairesTierSources(loc, adminId, societeCodeInterne, exerciceId);
    const skipSideEffectPersist = opts.skipSideEffectPersist === true;
    const preservePlan = opts.preservePlan === true;
    const syncSnap = (c) =>
      JSON.stringify({
        aux: c.auxiliairesTiers ?? null,
        planAux: (c.planComptable || [])
          .filter((x) => x.auxiliaireTiers)
          .map((x) => x.numero)
          .sort(),
        parametresFiscal: {
          categorieRevenuSource: c.parametres?.categorieRevenuSource ?? '',
          regimeTvaSource: c.parametres?.regimeTvaSource ?? '',
          assietteTvaSource: c.parametres?.assietteTvaSource ?? '',
          typeImpotSource: c.parametres?.typeImpotSource ?? '',
        },
      });
    const snapBefore = syncSnap(raw);
    const comptabilite = ensureComptabiliteFromFiscal(raw, fiscal, {
      tierSources,
      preservePlan,
    });
    const snapAfter = syncSnap(comptabilite);
    if (snapBefore !== snapAfter && !preservePlan && !skipSideEffectPersist) {
      persistExerciceComptabiliteHub(adminId, societeCodeInterne, exerciceId, comptabilite);
    }
    return {
      success: true,
      comptabilite,
      fiscal,
      exerciceSnapshot: {
        id: ex.id,
        codeExercice: ex.codeExercice,
        dateDebut: ex.dateDebut,
        dateFin: ex.dateFin,
        statut: ex.statut,
      },
    };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur lecture comptabilité' };
  }
}

export function persistExerciceComptabiliteHub(adminId, societeCodeInterne, exerciceId, comptabilite) {
  if (!adminId || !societeCodeInterne || !exerciceId) {
    return { success: false, error: 'Paramètres invalides' };
  }
  try {
    const loc = locateExerciceForHub(adminId, societeCodeInterne, exerciceId);
    if (loc.error) return { success: false, error: loc.error };
    const { ex } = loc;
    ex.comptabilite = JSON.parse(JSON.stringify(comptabilite || emptyComptabilite()));
    const payload = loc.payload();
    setStored(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    return { success: true };
  } catch (e) {
    return { success: false, error: e.message || 'Erreur sauvegarde comptabilité' };
  }
}

/** Réinitialise le plan PCG développé et les codes TVA depuis le fiscal courant. */
export function resetComptabiliteFromFiscalHub(adminId, societeCodeInterne, exerciceId) {
  const read = readExerciceComptabiliteHub(adminId, societeCodeInterne, exerciceId);
  if (!read.success) return read;
  const cat = read.fiscal?.categorieRevenu || 'BIC';
  const mouvementes = collectComptesMouvementesSocieteHub(adminId, societeCodeInterne);
  const comptabilite = ensureComptabiliteFromFiscal(read.comptabilite, read.fiscal, {
    resetPlan: true,
  });
  comptabilite.planComptable = rebuildPlanPcgPreservingMouvementes(cat, mouvementes);
  return persistExerciceComptabiliteHub(adminId, societeCodeInterne, exerciceId, comptabilite);
}

/** Fusionne le catalogue PCG développé avec le plan existant (garde les comptes perso). */
export function mergeComptabilitePlanPcgHub(adminId, societeCodeInterne, exerciceId) {
  const read = readExerciceComptabiliteHub(adminId, societeCodeInterne, exerciceId);
  if (!read.success) return read;
  const cat = read.fiscal?.categorieRevenu || 'BIC';
  const mouvementes = collectComptesMouvementesSocieteHub(adminId, societeCodeInterne);
  const comptabilite = { ...read.comptabilite };
  let plan = mergePlanWithCatalog(comptabilite.planComptable, cat);
  plan = ensureComptesMouvementesDansPlan(plan, cat, mouvementes);
  comptabilite.planComptable = plan;
  const { compta: aligned } = alignComptabiliteNumerosComptes(comptabilite);
  return persistExerciceComptabiliteHub(adminId, societeCodeInterne, exerciceId, aligned);
}
