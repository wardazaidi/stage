/**
 * Moteur comptabilité : initialisation, saisie achats, éditions (journal, grand livre, balance).
 */
import { JOURNAL_CODES_DEFAULT, emptyComptabilite, newId, round2 } from './comptabiliteTypes.js';
import { todayYmdLocal } from './saisieDateFr.js';
import { validateLibelleTiersSaisie } from './fournisseurSaisie.js';
import {
  buildPlanComptableForCategorie,
  getParametresDefaultsForCategorie,
  findComptePlanAny,
  libelleCataloguePcg,
  libelleComptePcg,
  mergePlanWithCatalog,
  alignComptabiliteNumerosComptes,
  normalizeNumeroCompte,
  numerosCompteEgaux,
  numeroCompteCanonique,
  formatNumeroComptePcg,
  comptesMemeClassePcg,
  comptesMemePrefixeCiblePcg,
  classeCompteFromNumero,
  prefixeCompteCibleFromNumero,
  resolveCompteCatalogueCharge,
  resolveComptePlanParSaisie,
  PCG_CLASS_LABELS,
} from './pcgDefaults.js';
import { applyRegimeTvaToAssiette } from './fiscalTvaAssiette.js';
import { normaliserEcrituresTresorerieBrouillard } from './saisieEcritureManuelle.js';
import {
  buildCodesTvaDefault,
  findCodeTva,
  isCodeTvaIntracom,
  mergeMissingCodesTvaDefault,
} from './tvaDefaults.js';
import {
  bootstrapAuxiliairesAlphabetiques,
  ensureAuxiliairesTiers,
  nomTiersFromEntry,
  resolveAuxiliaireForAchat,
  syncAuxiliairesToPlanComptable,
} from './comptabiliteAuxiliaires.js';
import { ensureComptesProduitTvaAssociation } from './compteProduitTva.js';
import { parseMontantSaisie } from './saisieAchatsChain.js';

export function buildJournauxDefault() {
  return JOURNAL_CODES_DEFAULT.map((j) => ({
    id: newId('jnl'),
    code: j.code,
    libelle: j.libelle,
    actif: true,
  }));
}

/**
 * Initialise ou réaligne le dossier comptable selon le fiscal (catégorie de revenu).
 * @param {object} compta — état existant ou partiel
 * @param {{ categorieRevenu?: string, regimeTVA?: string, assietteTVA?: string, typeImpot?: string }} fiscal
 * @param {{ resetPlan?: boolean }} [opts]
 */
export function ensureComptabiliteFromFiscal(compta, fiscal, opts = {}) {
  const fiscalRef = fiscal && typeof fiscal === 'object' ? fiscal : {};
  const cat = String(fiscalRef.categorieRevenu || '').trim() || 'BIC';
  const base = compta && typeof compta === 'object' ? JSON.parse(JSON.stringify(compta)) : emptyComptabilite();
  const preservePlan = opts.preservePlan === true;
  const planSnapshot = preservePlan
    ? JSON.parse(JSON.stringify(base.planComptable || []))
    : null;

  if (!Array.isArray(base.journaux) || base.journaux.length === 0) {
    base.journaux = buildJournauxDefault();
  } else {
    base.journaux = ensureJournalAnPresent(base.journaux);
  }
  const journalAch =
    base.journaux.find((j) => j.code === 'ACH' && j.actif !== false) || base.journaux[0];
  base.journalAchatsId = journalAch?.id || null;
  const journalVte =
    base.journaux.find((j) => j.code === 'VTE' && j.actif !== false) || null;
  base.journalVentesId = journalVte?.id || null;

  if (!Array.isArray(base.codesTva) || base.codesTva.length === 0) {
    base.codesTva = buildCodesTvaDefault();
  } else {
    base.codesTva = mergeMissingCodesTvaDefault(base.codesTva);
  }

  const planEmpty = !Array.isArray(base.planComptable) || base.planComptable.length === 0;
  const catChanged = base.parametres?.categorieRevenuSource !== cat;
  if (!preservePlan && (planEmpty || opts.resetPlan || (catChanged && planEmpty))) {
    base.planComptable = buildPlanComptableForCategorie(cat);
  }

  const defs = getParametresDefaultsForCategorie(cat);
  base.parametres = {
    ...defs,
    ...(base.parametres || {}),
    categorieRevenuSource: cat,
    regimeTvaSource: String(fiscalRef.regimeTVA || ''),
    assietteTvaSource: applyRegimeTvaToAssiette(
      fiscalRef.regimeTVA,
      fiscalRef.assietteTVA,
    ),
    typeImpotSource: String(fiscalRef.typeImpot || ''),
  };

  if (!Array.isArray(base.saisieAchats)) base.saisieAchats = [];
  if (!Array.isArray(base.saisiePeriodiques)) base.saisiePeriodiques = [];
  if (!Array.isArray(base.immobilisations)) base.immobilisations = [];
  if (!Array.isArray(base.emprunts)) base.emprunts = [];
  if (!Array.isArray(base.saisieVentes)) base.saisieVentes = [];
  if (!Array.isArray(base.saisieEcritures)) base.saisieEcritures = [];
  if (!Array.isArray(base.ecritures)) base.ecritures = [];
  normalizeSaisieAchatsStatuts(base);
  normalizeSaisieEcrituresStatuts(base);

  bootstrapAuxiliairesAlphabetiques(base, opts.tierSources || {}, {
    useDefaultsIfEmpty: preservePlan ? false : opts.useDefaultsIfEmpty,
    syncMissing: preservePlan ? false : opts.syncMissing !== false,
    importTierSources: preservePlan ? false : opts.importTierSources,
  });

  if (!preservePlan) {
    ensureComptesProduitTvaAssociation(base);
  }

  const { compta: aligned, changed: numsChanged } = alignComptabiliteNumerosComptes(base);
  if (preservePlan && planSnapshot) {
    aligned.planComptable = planSnapshot;
  }
  if (preservePlan) return aligned;
  return numsChanged ? aligned : base;
}

export function computeTvaFromHt(ht, taux) {
  return round2((Number(ht) || 0) * (Number(taux) || 0) / 100);
}

/** HT à partir du TTC saisi et du taux de TVA. */
export function htDepuisTtc(ttc, tauxTva) {
  const amount = round2(ttc);
  if (amount <= 0) return 0;
  const rate = Number(tauxTva) || 0;
  if (rate <= 0) return amount;
  return round2(amount / (1 + rate / 100));
}

/** TTC à partir du HT (lignes historiques sans champ ttc). */
export function ttcDepuisHt(ht, tauxTva) {
  const h = round2(ht);
  if (h <= 0) return 0;
  return round2(h + computeTvaFromHt(h, tauxTva));
}

/**
 * Aligne HT (comptabilisation) et TTC (saisie) sur une ligne achat.
 * @returns {object}
 */
export function syncLigneAchatMontants(ligne, codesTva) {
  const codeTva = findCodeTva(codesTva, ligne?.codeTvaId);
  const taux = codeTva?.taux ?? 0;
  const intracom = isCodeTvaIntracom(codeTva);
  const ttcParsed = parseMontantSaisie(ligne?.ttc);
  if (typeof ttcParsed === 'number' && ttcParsed > 0) {
    const ht = intracom ? round2(ttcParsed) : htDepuisTtc(ttcParsed, taux);
    return { ...ligne, ttc: ttcParsed, ht };
  }
  const ht = round2(ligne?.ht);
  if (ht > 0) {
    return { ...ligne, ht, ttc: ttcDepuisHt(ht, taux) };
  }
  return { ...ligne, ttc: ligne?.ttc ?? '', ht: ligne?.ht ?? '' };
}

export function inferTypeFromClasse(classe) {
  const cl = String(classe || '').trim();
  if (cl === '7') return 'produit';
  if (cl === '5') return 'tresorerie';
  if (cl === '4') return 'passif';
  if (cl === '2' || cl === '3') return 'actif';
  return 'charge';
}

/**
 * Ajoute un compte au plan (saisie achats, plan PCG, etc.).
 * @returns {{ ok: boolean, compte?: object, message?: string }}
 */
export function addComptePlanComptable(compta, { numero, libelle, classe: classeOpt }) {
  const num = String(numero || '').trim();
  const lib = String(libelle || '').trim();
  if (!num) return { ok: false, message: 'Numéro de compte requis' };
  if (!lib) return { ok: false, message: 'Libellé requis' };
  const classe = String(classeOpt || num.charAt(0) || '6').trim();
  if (!/^[1-7]$/.test(classe)) {
    return { ok: false, message: 'Classe invalide (1 à 7)' };
  }
  const plan = Array.isArray(compta.planComptable) ? compta.planComptable : [];
  const hit = findComptePlanAny(plan, num);
  if (hit) return { ok: true, compte: hit, message: 'Compte déjà présent' };
  const compte = {
    id: newId('pcg'),
    numero: formatNumeroComptePcg(num),
    libelle: lib,
    classe,
    type: inferTypeFromClasse(classe),
    actif: true,
    custom: true,
  };
  compta.planComptable = [...plan, compte].sort((a, b) =>
    String(a.numero).localeCompare(String(b.numero), 'fr')
  );
  return { ok: true, compte };
}

/**
 * Retrouve ou crée un compte de charge (classe 6) dans le plan.
 * @returns {{ ok: boolean, compte?: object, created?: boolean, message?: string }}
 */
export function ensureCompteChargeInPlan(compta, numero, libelle) {
  const num = normalizeNumeroCompte(numero);
  if (!num) return { ok: false, message: 'Numéro de compte requis' };
  if (!num.startsWith('6')) {
    return { ok: false, message: 'La contrepartie doit être un compte de charge (classe 6).' };
  }

  const plan = compta.planComptable || [];
  const resolved = resolveComptePlanParSaisie(plan, num, { classePrefix: '6' });
  if (resolved) {
    return { ok: true, compte: resolved, created: false, normalized: true };
  }

  const catalogueNum = resolveCompteCatalogueCharge(num);
  const numeroPlan = catalogueNum || num;
  const inPlan = findComptePlanAny(plan, numeroPlan);
  if (inPlan) {
    return { ok: true, compte: inPlan, created: false, normalized: Boolean(catalogueNum && catalogueNum !== num) };
  }

  const lib =
    String(libelle || '').trim() ||
    libelleCataloguePcg(numeroPlan) ||
    libelleCataloguePcg(num) ||
    `Charge ${numeroPlan}`;
  const r = addComptePlanComptable(compta, { numero: numeroPlan, libelle: lib, classe: '6' });
  if (!r.ok) return r;
  const created = r.compte?.id !== inPlan?.id;
  return {
    ok: true,
    compte: r.compte,
    created: created && r.message !== 'Compte déjà présent',
    normalized: numeroPlan !== num,
  };
}

export function newLigneAchatVide(parametres, codesTva) {
  const defaultTva =
    (codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (codesTva || []).find((c) => c.actif !== false);
  return {
    id: newId('ach'),
    dateFacture: todayYmdLocal(),
    fournisseur: '',
    numeroFacture: '',
    ttc: '',
    ht: '',
    codeTvaId: defaultTva?.id || null,
    compteCharge: '',
    libelle: '',
    statut: 'brouillard',
    ecritureId: null,
    auxiliaireFournisseurId: null,
    compteFournisseurAux: '',
  };
}

/**
 * Libellé d’écriture sur la ligne achat : saisi, sinon libellé tiers (fournisseur).
 */
export function libelleEcritureEffectifAchat(ligne) {
  const saisi = String(ligne?.libelle ?? '').trim();
  if (saisi) return saisi;
  return String(ligne?.fournisseur || '').trim();
}

/**
 * Génère une écriture d’achat (charge + TVA déductible / fournisseur).
 */
export function buildEcritureFromAchat(ligne, compta) {
  const ligneMontants = syncLigneAchatMontants(ligne, compta.codesTva);
  const aux = resolveAuxiliaireForAchat(compta, ligneMontants);
  const codeTvaId = ligneMontants.codeTvaId || aux?.codeTvaId;
  const codeTva = findCodeTva(compta.codesTva, codeTvaId);
  if (!codeTva) throw new Error('Code TVA invalide');
  const ht = round2(ligneMontants.ht);
  if (ht <= 0) throw new Error('Montant TTC invalide');
  const tva = computeTvaFromHt(ht, codeTva.taux);
  const ttc = round2(ligneMontants.ttc) || round2(ht + tva);
  const p = compta.parametres || {};
  const compteCharge = String(ligne.compteCharge || aux?.compteContrepartie || '').trim();
  if (!compteCharge) {
    throw new Error('Compte de contrepartie (charge) requis — saisissez-le sur la ligne achat.');
  }
  if (!compteCharge.startsWith('6')) {
    throw new Error('La contrepartie doit être un compte de charge (classe 6).');
  }
  const compteFournisseur = String(
    aux?.numero || ligne.compteFournisseurAux || p.compteFournisseur || '401000'
  ).trim();
  const journalId = compta.journalAchatsId || compta.journaux?.[0]?.id;
  const journalRef = (compta.journaux || []).find((j) => j.id === journalId);
  const numeroFacture = String(ligne.numeroFacture || '').trim();
  const pieceSuffix = String(ligne.id || '')
    .replace(/^.*-/, '')
    .slice(-8);
  const piece = pieceSuffix ? `ACH-${pieceSuffix}` : `ACH-${Date.now()}`;
  const libelle = libelleEcritureEffectifAchat(ligne) || 'Achat';

  const intracom = isCodeTvaIntracom(codeTva);
  const planRef = compta.planComptable || [];
  const ligneCompte = (num) =>
    numeroCompteCanonique(planRef, num) || formatNumeroComptePcg(num);
  const lignes = [
    { compteNumero: ligneCompte(compteCharge), libelle, debit: ht, credit: 0 },
  ];
  if (tva > 0) {
    lignes.push({
      compteNumero: ligneCompte(codeTva.compteTvaDeductible || '445660'),
      libelle: `TVA ${codeTva.taux} % — ${codeTva.code}`,
      debit: tva,
      credit: 0,
    });
    if (intracom) {
      lignes.push({
        compteNumero: ligneCompte(codeTva.compteTvaCollectee || '445200'),
        libelle: `TVA due intracom — ${codeTva.code}`,
        debit: 0,
        credit: tva,
      });
    }
  }
  const nomFrs = nomTiersFromEntry(aux) || ligne.fournisseur || '';
  const tiersLibelle = String(nomFrs || ligne.fournisseur || '').trim();
  const creditFournisseur = intracom && tva > 0 ? ht : ttc;
  lignes.push({
    compteNumero: ligneCompte(compteFournisseur),
    libelle: tiersLibelle || libelle,
    debit: 0,
    credit: creditFournisseur,
  });

  const totalDebit = round2(lignes.reduce((s, l) => s + (l.debit || 0), 0));
  const totalCredit = round2(lignes.reduce((s, l) => s + (l.credit || 0), 0));
  if (totalDebit !== totalCredit) {
    throw new Error('Écriture déséquilibrée');
  }

  return {
    id: newId('ecr'),
    journalId,
    journalCode: journalRef?.code || 'ACH',
    journalLibelle: journalRef?.libelle || 'Achats',
    date: String(ligne.dateFacture || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    numeroFacture,
    piece,
    libelle,
    source: 'achat',
    sourceId: ligne.id,
    tiersLibelle,
    lignes,
    totalDebit,
    totalCredit,
    createdAt: new Date().toISOString(),
  };
}

/**
 * Prévisualise l’écriture d’une ligne achat brouillon (sans persister ni comptabiliser).
 * @returns {{ ok: true, ecriture: object, equilibree: boolean } | { ok: false, message: string }}
 */
export function previewEcritureFromAchat(compta, ligne) {
  try {
    const draft = JSON.parse(JSON.stringify(compta));
    ensureAuxiliairesTiers(draft);
    let row = { ...ligne };
    const aux = resolveAuxiliaireForAchat(draft, row);
    if (aux) {
      row = {
        ...row,
        fournisseur: nomTiersFromEntry(aux) || row.fournisseur,
        auxiliaireFournisseurId: aux.id,
        compteFournisseurAux: aux.numero,
        compteCharge: row.compteCharge || aux.compteContrepartie || '',
        codeTvaId: row.codeTvaId || aux.codeTvaId,
      };
    }
    const rowSync = syncLigneAchatMontants(row, draft.codesTva);
    const ecriture = buildEcritureFromAchat(rowSync, draft);
    const equilibree =
      ecriture.totalDebit === ecriture.totalCredit && ecriture.totalDebit > 0;
    if (!equilibree) {
      return { ok: false, message: 'Écriture déséquilibrée' };
    }
    return { ok: true, ecriture, equilibree: true };
  } catch (e) {
    return { ok: false, message: e.message || String(e) };
  }
}

/** Comptabilise une ligne achat : ajoute l’écriture et marque la ligne. */
export function comptabiliserLigneAchat(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta));
  ensureAuxiliairesTiers(next);
  const idx = (next.saisieAchats || []).findIndex((l) => l.id === ligneId);
  if (idx < 0) throw new Error('Ligne achat introuvable');
  const ligne = next.saisieAchats[idx];
  if (ligne.statut === 'comptabilise') throw new Error('Ligne déjà comptabilisée');
  if (ligne.statut !== 'brouillon') {
    throw new Error('Basculer la ligne en brouillon avant de comptabiliser.');
  }
  const aux = resolveAuxiliaireForAchat(next, ligne);
  if (aux) {
    next.saisieAchats[idx] = {
      ...ligne,
      fournisseur: nomTiersFromEntry(aux) || ligne.fournisseur,
      auxiliaireFournisseurId: aux.id,
      compteFournisseurAux: aux.numero,
      compteCharge: ligne.compteCharge || aux.compteContrepartie || '',
      codeTvaId: ligne.codeTvaId || aux.codeTvaId,
    };
  }
  syncAuxiliairesToPlanComptable(next);
  const rowSync = syncLigneAchatMontants(next.saisieAchats[idx], next.codesTva);
  const ecriture = buildEcritureFromAchat(rowSync, next);
  next.ecritures = [...(next.ecritures || []), ecriture];
  next.saisieAchats[idx] = {
    ...rowSync,
    statut: 'comptabilise',
    ecritureId: ecriture.id,
  };
  return { compta: next, ecriture };
}

export function comptabiliserToutesLignesAchats(compta) {
  let next = JSON.parse(JSON.stringify(compta));
  const pending = (next.saisieAchats || []).filter((l) => l.statut === 'brouillon');
  const errors = [];
  let count = 0;
  for (const ligne of pending) {
    try {
      const r = comptabiliserLigneAchat(next, ligne.id);
      next = r.compta;
      count += 1;
    } catch (e) {
      errors.push({ ligneId: ligne.id, message: e.message || String(e) });
    }
  }
  return { compta: next, count, errors };
}

/**
 * Supprime une ligne de saisie achats ; retire l’écriture liée si la ligne était comptabilisée.
 * @returns {{ ok: boolean, compta?: object, error?: string, ecritureSupprimee?: boolean }}
 */
export function supprimerLigneAchat(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta || emptyComptabilite()));
  const rows = next.saisieAchats || [];
  const idx = rows.findIndex((l) => l.id === ligneId);
  if (idx < 0) return { ok: false, error: 'Ligne achat introuvable' };
  const ligne = rows[idx];
  let ecritureSupprimee = false;
  if (ligne.ecritureId) {
    const before = (next.ecritures || []).length;
    next.ecritures = (next.ecritures || []).filter((e) => e.id !== ligne.ecritureId);
    ecritureSupprimee = next.ecritures.length < before;
  }
  next.saisieAchats = rows.filter((l) => l.id !== ligneId);
  return { ok: true, compta: next, ecritureSupprimee };
}

/** Statuts de la saisie achats : brouillard (chaîne) → brouillon → comptabilisé. */
export const SAISIE_ACHAT_STATUT = {
  BROUILLARD: 'brouillard',
  BROUILLON: 'brouillon',
  COMPTABILISE: 'comptabilise',
};

/**
 * Migration : saisies sans statut → brouillard. Le brouillon (après validation) est conservé.
 */
export function normalizeSaisieAchatsStatuts(compta) {
  if (!compta) return compta;
  compta.saisieAchats = (compta.saisieAchats || []).map((l) => {
    if (!l || typeof l !== 'object') return l;
    if (l.statut === SAISIE_ACHAT_STATUT.COMPTABILISE || l.ecritureId) {
      return { ...l, statut: SAISIE_ACHAT_STATUT.COMPTABILISE };
    }
    if (l.statut === SAISIE_ACHAT_STATUT.BROUILLARD) return l;
    if (l.statut === SAISIE_ACHAT_STATUT.BROUILLON) {
      return { ...l, ecritureId: l.ecritureId || null };
    }
    return { ...l, statut: SAISIE_ACHAT_STATUT.BROUILLARD, ecritureId: null };
  });
  return compta;
}

/**
 * @returns {{ ok: boolean, errors: string[], ligne?: object }}
 */
export function validerLigneAchatPourBrouillon(compta, ligne) {
  const errors = [];
  const draft = JSON.parse(JSON.stringify(compta));
  ensureAuxiliairesTiers(draft);
  let row = syncLigneAchatMontants({ ...ligne }, draft.codesTva);
  if (!String(row.dateFacture || '').slice(0, 10)) errors.push('Date requise');
  const tiersCheck = validateLibelleTiersSaisie(row.fournisseur, draft);
  if (!tiersCheck.valid) errors.push(tiersCheck.error || 'Libellé tiers invalide');
  if (!row.auxiliaireFournisseurId && tiersCheck.valid) {
    errors.push('Validez le libellé tiers (Entrée) pour créer le compte 401');
  }
  if (round2(row.ttc) <= 0 && round2(row.ht) <= 0) errors.push('Montant TTC requis');
  if (!row.codeTvaId) errors.push('Code TVA requis');
  const cp = String(row.compteCharge || '').trim();
  if (!cp) errors.push('Contrepartie (charge) requise');
  else if (!cp.startsWith('6')) errors.push('Contrepartie : compte classe 6 requis');
  if (errors.length) return { ok: false, errors, ligne: row };
  const cpRes = ensureCompteChargeInPlan(draft, cp, row.fournisseur ? `Charge ${row.fournisseur}` : '');
  if (!cpRes.ok) return { ok: false, errors: [cpRes.message || 'Contrepartie invalide'], ligne: row };
  row = { ...row, compteCharge: cpRes.compte.numero };
  const preview = previewEcritureFromAchat(draft, row);
  if (!preview.ok) {
    return { ok: false, errors: [preview.message || 'Écriture non équilibrée'], ligne: row };
  }
  return { ok: true, errors: [], ligne: row };
}

/**
 * Bascule une ligne du brouillard vers le brouillon (prête à comptabiliser).
 */
export function basculerLigneBrouillardEnBrouillon(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieAchats || []).findIndex((l) => l.id === ligneId);
  if (idx < 0) return { ok: false, error: 'Ligne introuvable' };
  const ligne = next.saisieAchats[idx];
  if (ligne.statut !== SAISIE_ACHAT_STATUT.BROUILLARD) {
    return { ok: false, error: 'La ligne n’est pas en brouillard' };
  }
  const v = validerLigneAchatPourBrouillon(next, ligne);
  if (!v.ok) return { ok: false, errors: v.errors };
  next.saisieAchats[idx] = {
    ...v.ligne,
    statut: SAISIE_ACHAT_STATUT.BROUILLON,
    ecritureId: null,
  };
  return { ok: true, compta: next };
}

/**
 * Bascule toutes les lignes brouillard valides vers le brouillon.
 */
export function basculerBrouillardValideVersBrouillon(compta) {
  let next = JSON.parse(JSON.stringify(compta));
  const errors = [];
  let count = 0;
  for (const ligne of [...(next.saisieAchats || [])]) {
    if (ligne.statut !== SAISIE_ACHAT_STATUT.BROUILLARD) continue;
    const r = basculerLigneBrouillardEnBrouillon(next, ligne.id);
    if (r.ok) {
      next = r.compta;
      count += 1;
    } else if (r.errors?.length) {
      errors.push({ ligneId: ligne.id, message: r.errors.join(' · ') });
    } else if (r.error) {
      errors.push({ ligneId: ligne.id, message: r.error });
    }
  }
  return { compta: next, count, errors };
}

/** Repasse une ligne brouillon dans le brouillard (saisie chaîne). */
export function repasserLigneAchatEnBrouillard(compta, ligneId) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieAchats || []).findIndex((l) => l.id === ligneId);
  if (idx < 0) return { ok: false, error: 'Ligne introuvable' };
  if (next.saisieAchats[idx].statut !== SAISIE_ACHAT_STATUT.BROUILLON) {
    return { ok: false, error: 'Seules les lignes en brouillon peuvent repasser en brouillard' };
  }
  next.saisieAchats[idx] = {
    ...next.saisieAchats[idx],
    statut: SAISIE_ACHAT_STATUT.BROUILLARD,
    ecritureId: null,
  };
  return { ok: true, compta: next };
}

/** Statuts saisie écritures OD / régularisations (même cycle que les achats). */
export const SAISIE_ECRITURE_STATUT = SAISIE_ACHAT_STATUT;

export function normalizeSaisieEcrituresStatuts(compta) {
  if (!compta) return compta;
  if (!Array.isArray(compta.saisieEcritures)) compta.saisieEcritures = [];
  compta.saisieEcritures = compta.saisieEcritures.map((s) => {
    if (!s?.ecriture || typeof s !== 'object') return s;
    if (s.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE || s.ecritureId) {
      return { ...s, statut: SAISIE_ECRITURE_STATUT.COMPTABILISE };
    }
    if (s.statut === SAISIE_ECRITURE_STATUT.BROUILLARD) return s;
    if (s.statut === SAISIE_ECRITURE_STATUT.BROUILLON) {
      return { ...s, ecritureId: s.ecritureId || null };
    }
    return { ...s, statut: SAISIE_ECRITURE_STATUT.BROUILLARD, ecritureId: null };
  });
  return normaliserEcrituresTresorerieBrouillard(compta);
}

function pushSaisieEcritureBrouillard(next, ecriture, meta = {}) {
  if (!Array.isArray(next.saisieEcritures)) next.saisieEcritures = [];
  const saisieId = newId('sec');
  next.saisieEcritures.push({
    id: saisieId,
    statut: SAISIE_ECRITURE_STATUT.BROUILLARD,
    ecriture: JSON.parse(JSON.stringify(ecriture)),
    ecritureId: null,
    origin: meta.origin || ecriture?.source || 'od',
    libelleResume: meta.libelleResume || ecriture?.libelle || 'Écriture',
    createdAt: new Date().toISOString(),
  });
  return saisieId;
}

function saisieEcritureEquilibree(ec) {
  const d = round2(ec?.totalDebit);
  const c = round2(ec?.totalCredit);
  return d === c && d > 0;
}

/** Ajoute une écriture (OD, TVA, etc.) en brouillard — pas dans le journal tant qu’elle n’est pas comptabilisée. */
export function ajouterSaisieEcritureBrouillard(compta, ecriture, meta = {}) {
  const next = JSON.parse(JSON.stringify(compta));
  if (!saisieEcritureEquilibree(ecriture)) {
    return { ok: false, message: 'Écriture déséquilibrée ou vide' };
  }
  const saisieId = pushSaisieEcritureBrouillard(next, ecriture, meta);
  return { ok: true, compta: next, saisieId };
}

export function basculerSaisieEcritureEnBrouillon(compta, saisieId) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieEcritures || []).findIndex((s) => s.id === saisieId);
  if (idx < 0) return { ok: false, error: 'Écriture introuvable' };
  const row = next.saisieEcritures[idx];
  if (row.statut !== SAISIE_ECRITURE_STATUT.BROUILLARD) {
    return { ok: false, error: 'L’écriture n’est pas en brouillard' };
  }
  if (!saisieEcritureEquilibree(row.ecriture)) {
    return { ok: false, error: 'Écriture déséquilibrée' };
  }
  next.saisieEcritures[idx] = {
    ...row,
    statut: SAISIE_ECRITURE_STATUT.BROUILLON,
    ecritureId: null,
  };
  return { ok: true, compta: next };
}

export function basculerToutesSaisiesEcrituresBrouillardValides(compta) {
  let next = JSON.parse(JSON.stringify(compta));
  let count = 0;
  const errors = [];
  for (const row of [...(next.saisieEcritures || [])]) {
    if (row.statut !== SAISIE_ECRITURE_STATUT.BROUILLARD) continue;
    const r = basculerSaisieEcritureEnBrouillon(next, row.id);
    if (r.ok) {
      next = r.compta;
      count += 1;
    } else if (r.error) {
      errors.push({ saisieId: row.id, message: r.error });
    }
  }
  return { compta: next, count, errors };
}

export function repasserSaisieEcritureEnBrouillard(compta, saisieId) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieEcritures || []).findIndex((s) => s.id === saisieId);
  if (idx < 0) return { ok: false, error: 'Écriture introuvable' };
  if (next.saisieEcritures[idx].statut !== SAISIE_ECRITURE_STATUT.BROUILLON) {
    return { ok: false, error: 'Seules les écritures en brouillon peuvent repasser en brouillard' };
  }
  next.saisieEcritures[idx] = {
    ...next.saisieEcritures[idx],
    statut: SAISIE_ECRITURE_STATUT.BROUILLARD,
    ecritureId: null,
  };
  return { ok: true, compta: next };
}

export function comptabiliserSaisieEcriture(compta, saisieId) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieEcritures || []).findIndex((s) => s.id === saisieId);
  if (idx < 0) throw new Error('Écriture introuvable');
  const row = next.saisieEcritures[idx];
  if (row.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE) {
    throw new Error('Écriture déjà comptabilisée');
  }
  if (row.statut !== SAISIE_ECRITURE_STATUT.BROUILLON) {
    throw new Error('Basculer l’écriture en brouillon avant de comptabiliser.');
  }
  const ecriture = JSON.parse(JSON.stringify(row.ecriture));
  if (!saisieEcritureEquilibree(ecriture)) {
    throw new Error('Écriture déséquilibrée');
  }
  if (!ecriture.id) ecriture.id = newId('ecr');
  next.ecritures = [...(next.ecritures || []), ecriture];
  next.saisieEcritures[idx] = {
    ...row,
    statut: SAISIE_ECRITURE_STATUT.COMPTABILISE,
    ecritureId: ecriture.id,
    ecriture,
  };
  recalcEcrituresTotaux(next);
  return { compta: next, ecriture };
}

export function comptabiliserToutesSaisiesEcrituresBrouillon(compta) {
  let next = JSON.parse(JSON.stringify(compta));
  const pending = (next.saisieEcritures || []).filter(
    (s) => s.statut === SAISIE_ECRITURE_STATUT.BROUILLON,
  );
  const errors = [];
  let count = 0;
  for (const row of pending) {
    try {
      const r = comptabiliserSaisieEcriture(next, row.id);
      next = r.compta;
      count += 1;
    } catch (e) {
      errors.push({ saisieId: row.id, message: e.message || String(e) });
    }
  }
  return { compta: next, count, errors };
}

/**
 * Supprime toutes les écritures de l’exercice et remet les lignes achats comptabilisées en brouillon.
 * @returns {{ compta: object, removedCount: number, achatsReouverts: number }}
 */
function buildJournauxMapById(journaux) {
  const m = new Map();
  for (const j of journaux || []) {
    if (j?.id) m.set(j.id, j);
  }
  return m;
}

/**
 * Écritures du journal AN (à-nouveaux) : suppression interdite (conformité).
 */
export function ecritureEstJournalAn(ec, journauxMap) {
  const { code, libelle } = resolveJournalFromEcriture(ec, journauxMap);
  return isJournalAnCode(code, libelle);
}

/** Au moins une ligne porte un code LET : suppression de l’écriture interdite. */
export function ecritureEstLettree(ec) {
  return (ec?.lignes || []).some((ln) => String(ln?.lettrage || '').trim() !== '');
}

/**
 * Retire les écritures AN, lettrées et introuvables d’une liste d’ids à supprimer.
 * @returns {{ ids: string[], nbAn: number, nbLettrees: number, nbIntrouvable: number }}
 */
export function filtrerEcrituresSupprimables(compta, ecritureIds) {
  const jMap = buildJournauxMapById(compta?.journaux);
  const ids = [];
  let nbAn = 0;
  let nbLettrees = 0;
  let nbIntrouvable = 0;
  for (const raw of ecritureIds || []) {
    const id = String(raw).trim();
    if (!id) continue;
    const ec = (compta?.ecritures || []).find((e) => e?.id === id);
    if (!ec) {
      nbIntrouvable += 1;
      continue;
    }
    if (ecritureEstJournalAn(ec, jMap)) {
      nbAn += 1;
      continue;
    }
    if (ecritureEstLettree(ec)) {
      nbLettrees += 1;
      continue;
    }
    ids.push(id);
  }
  return { ids, nbAn, nbLettrees, nbIntrouvable };
}

export function viderToutesLesEcritures(compta) {
  const next = JSON.parse(JSON.stringify(compta || emptyComptabilite()));
  const jMap = buildJournauxMapById(next.journaux);
  const ecritures = next.ecritures || [];
  const idsSupprimables = new Set(
    ecritures
      .filter((ec) => !ecritureEstJournalAn(ec, jMap) && !ecritureEstLettree(ec))
      .map((ec) => ec.id),
  );
  const nbConservees = ecritures.length - idsSupprimables.size;
  const nbAnConservees = ecritures.filter((ec) => ecritureEstJournalAn(ec, jMap)).length;
  const nbLettreesConservees = ecritures.filter(
    (ec) => !ecritureEstJournalAn(ec, jMap) && ecritureEstLettree(ec),
  ).length;
  const removedCount = idsSupprimables.size;
  next.ecritures = ecritures.filter(
    (ec) => ecritureEstJournalAn(ec, jMap) || ecritureEstLettree(ec),
  );
  let achatsReouverts = 0;
  next.saisieAchats = (next.saisieAchats || []).map((l) => {
    if (!l?.ecritureId || !idsSupprimables.has(l.ecritureId)) return l;
    if (l?.statut !== 'comptabilise' && !l?.ecritureId) return l;
    achatsReouverts += 1;
    return { ...l, statut: SAISIE_ACHAT_STATUT.BROUILLARD, ecritureId: null };
  });
  let ecrituresReouvertes = 0;
  next.saisieEcritures = (next.saisieEcritures || []).map((s) => {
    if (!s?.ecritureId || !idsSupprimables.has(s.ecritureId)) return s;
    if (s?.statut !== 'comptabilise' && !s?.ecritureId) return s;
    ecrituresReouvertes += 1;
    return { ...s, statut: SAISIE_ECRITURE_STATUT.BROUILLARD, ecritureId: null };
  });
  let ventesReouvertes = 0;
  next.saisieVentes = (next.saisieVentes || []).map((l) => {
    if (!l?.ecritureId || !idsSupprimables.has(l.ecritureId)) return l;
    if (l?.statut !== 'comptabilise' && !l?.ecritureId) return l;
    ventesReouvertes += 1;
    return { ...l, statut: SAISIE_ACHAT_STATUT.BROUILLARD, ecritureId: null };
  });
  return {
    compta: next,
    removedCount,
    achatsReouverts,
    nbAnConservees,
    nbLettreesConservees,
    nbConservees,
    ventesReouvertes,
  };
}

/**
 * Retire des écritures du journal et rouvre les saisies liées au statut indiqué.
 * @param {'brouillard'|'brouillon'} reopenStatut
 */
function retirerEcrituresEtRouvrirSaisies(compta, ecritureIds, reopenStatut) {
  const { ids: supprimables, nbAn, nbLettrees, nbIntrouvable } = filtrerEcrituresSupprimables(
    compta,
    ecritureIds,
  );
  const ids = new Set(supprimables);
  const next = JSON.parse(JSON.stringify(compta || emptyComptabilite()));
  if (!ids.size) {
    const errors = [];
    if (nbAn > 0) {
      errors.push(
        nbAn === 1
          ? '1 écriture du journal AN (à-nouveaux) ne peut pas être supprimée.'
          : `${nbAn} écritures du journal AN (à-nouveaux) ne peuvent pas être supprimées.`,
      );
    }
    if (nbLettrees > 0) {
      errors.push(
        nbLettrees === 1
          ? '1 écriture lettrée ne peut pas être supprimée (retirez le lettrage d’abord).'
          : `${nbLettrees} écritures lettrées ne peuvent pas être supprimées (retirez le lettrage d’abord).`,
      );
    }
    return {
      compta: next,
      removedCount: 0,
      achatsReouverts: 0,
      saisiesReouvertes: 0,
      nbAnBloquees: nbAn,
      nbLettreesBloquees: nbLettrees,
      nbIntrouvable,
      errors,
    };
  }

  const before = (next.ecritures || []).length;
  next.ecritures = (next.ecritures || []).filter((e) => !ids.has(e.id));
  const removedCount = before - (next.ecritures || []).length;

  let achatsReouverts = 0;
  next.saisieAchats = (next.saisieAchats || []).map((l) => {
    if (!l?.ecritureId || !ids.has(l.ecritureId)) return l;
    achatsReouverts += 1;
    return { ...l, statut: reopenStatut, ecritureId: null };
  });

  let saisiesReouvertes = 0;
  next.saisieEcritures = (next.saisieEcritures || []).map((s) => {
    if (!s?.ecritureId || !ids.has(s.ecritureId)) return s;
    saisiesReouvertes += 1;
    return { ...s, statut: reopenStatut, ecritureId: null };
  });

  let ventesReouvertes = 0;
  next.saisieVentes = (next.saisieVentes || []).map((l) => {
    if (!l?.ecritureId || !ids.has(l.ecritureId)) return l;
    ventesReouvertes += 1;
    return { ...l, statut: reopenStatut, ecritureId: null };
  });

  recalcEcrituresTotaux(next);
  const errors = [];
  if (nbAn > 0) {
    errors.push(
      nbAn === 1
        ? '1 écriture du journal AN ignorée (suppression interdite).'
        : `${nbAn} écritures du journal AN ignorées (suppression interdite).`,
    );
  }
  if (nbLettrees > 0) {
    errors.push(
      nbLettrees === 1
        ? '1 écriture lettrée ignorée (suppression interdite).'
        : `${nbLettrees} écritures lettrées ignorées (suppression interdite).`,
    );
  }
  return {
    compta: next,
    removedCount,
    achatsReouverts,
    saisiesReouvertes,
    nbAnBloquees: nbAn,
    nbLettreesBloquees: nbLettrees,
    nbIntrouvable,
    errors,
  };
}

/**
 * Supprime une ou plusieurs écritures comptabilisées ; repasse les saisies liées en brouillard.
 * @param {string[]} ecritureIds
 * @returns {{ compta: object, removedCount: number, achatsReouverts: number, saisiesReouvertes: number }}
 */
export function supprimerEcritures(compta, ecritureIds) {
  return retirerEcrituresEtRouvrirSaisies(compta, ecritureIds, SAISIE_ACHAT_STATUT.BROUILLARD);
}

/**
 * Décomptabilise une ou plusieurs écritures : retire du journal et repasse les saisies en brouillon.
 * @param {string[]} ecritureIds
 */
export function decomptabiliserEcritures(compta, ecritureIds) {
  return retirerEcrituresEtRouvrirSaisies(compta, ecritureIds, SAISIE_ACHAT_STATUT.BROUILLON);
}

/**
 * Libellé opérationnel du mouvement (ligne ou écriture), distinct de l’intitulé PCG du compte.
 * Si la ligne a été alignée sur le plan, on retombe sur le libellé d’écriture.
 */
export function libelleMouvementLigne(plan, compteNumero, libelleLigne = '', libelleEcriture = '') {
  const pcgLib = libelleComptePcg(plan, compteNumero);
  const ligne = String(libelleLigne || '').trim();
  if (ligne && (!pcgLib || ligne !== pcgLib)) return ligne;
  const ecriture = String(libelleEcriture || '').trim();
  if (ecriture && (!pcgLib || ecriture !== pcgLib)) return ecriture;
  return ligne || ecriture || '';
}

/** @deprecated Alias — préférer libelleMouvementLigne */
export function libelleLigneRegularise(plan, compteNumero, libelleActuel = '', libelleEcriture = '') {
  return libelleMouvementLigne(plan, compteNumero, libelleActuel, libelleEcriture);
}

/**
 * Aligne les libellés des lignes d’écriture sur le plan comptable (comptes mouvementés).
 * @returns {{ compta: object, changed: boolean }}
 */
export function regularizeComptaEcrituresLibelles(compta) {
  if (!compta || !Array.isArray(compta.ecritures) || compta.ecritures.length === 0) {
    return { compta, changed: false };
  }
  const next = JSON.parse(JSON.stringify(compta));
  const plan = next.planComptable || [];
  let changed = false;
  for (const ec of next.ecritures) {
    for (const ln of ec.lignes || []) {
      const planEntry = findComptePlanAny(plan, ln.compteNumero);
      if (planEntry) {
        const canon = numeroCompteCanonique(plan, ln.compteNumero);
        if (canon && ln.compteNumero !== canon) {
          ln.compteNumero = canon;
          changed = true;
        }
      } else {
        const f = formatNumeroComptePcg(ln.compteNumero);
        if (f && /^\d+$/.test(f) && f !== ln.compteNumero) {
          ln.compteNumero = f;
          changed = true;
        }
      }
      const pcgLib = libelleComptePcg(plan, ln.compteNumero);
      if (!pcgLib || ln.libelle === pcgLib) continue;
      ln.libelle = pcgLib;
      changed = true;
    }
  }
  return { compta: next, changed };
}

/** Recalcule totalDebit / totalCredit des écritures après modification des lignes. */
function recalcEcrituresTotaux(compta) {
  for (const ec of compta.ecritures || []) {
    const lignes = ec.lignes || [];
    ec.totalDebit = round2(lignes.reduce((s, l) => s + (Number(l.debit) || 0), 0));
    ec.totalCredit = round2(lignes.reduce((s, l) => s + (Number(l.credit) || 0), 0));
  }
}

function upsertPlanCompteCorrection(compta, source, target, libelle) {
  const plan = compta.planComptable || [];
  const srcEntry = findComptePlanAny(plan, source);
  const tgtEntry = findComptePlanAny(plan, target);
  const srcNorm = normalizeNumeroCompte(source);
  const tgtNorm = normalizeNumeroCompte(target);

  if (tgtEntry) {
    tgtEntry.libelle = libelle;
    tgtEntry.actif = true;
    if (srcEntry && srcEntry.id !== tgtEntry.id && srcNorm !== tgtNorm) {
      compta.planComptable = plan.filter((c) => c.id !== srcEntry.id);
    }
    return { ok: true };
  }

  if (srcEntry && srcNorm !== tgtNorm) {
    srcEntry.numero = target;
    srcEntry.libelle = libelle;
    srcEntry.actif = true;
    compta.planComptable = [...plan].sort((a, b) =>
      String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true })
    );
    return { ok: true };
  }

  const classe = /^[1-7]$/.test(String(target)[0]) ? String(target)[0] : '4';
  return addComptePlanComptable(compta, { numero: target, libelle, classe });
}

/** Mouvements à plat pour éditions. */
export function flattenMouvements(ecritures, journaux, plan = []) {
  const jMap = new Map((journaux || []).map((j) => [j.id, j]));
  const rows = [];
  for (const ec of ecritures || []) {
    const j = jMap.get(ec.journalId);
    for (let ligneIndex = 0; ligneIndex < (ec.lignes || []).length; ligneIndex += 1) {
      const ln = ec.lignes[ligneIndex];
      rows.push({
        ecritureId: ec.id,
        ligneIndex,
        journalId: ec.journalId,
        date: String(ln.date || ec.date || '').slice(0, 10),
        piece: String(ln.piece ?? ec.piece ?? '').trim(),
        journalCode: j?.code || '—',
        journalLibelle: j?.libelle || '—',
        libelleEcriture: ec.libelle,
        compteNumero: ln.compteNumero,
        libelleLigne: libelleMouvementLigne(plan, ln.compteNumero, ln.libelle, ec.libelle),
        debit: round2(ln.debit),
        credit: round2(ln.credit),
        lettrage: String(ln.lettrage || '').trim() || null,
      });
    }
  }
  rows.sort((a, b) => {
    const d = String(a.date).localeCompare(String(b.date));
    if (d !== 0) return d;
    return String(a.piece).localeCompare(String(b.piece));
  });
  return rows;
}

/**
 * Deux premiers mouvements par compte hors plan (aide à la correction).
 * @param {object} compta
 * @param {object[]} items — lignes hors plan (sourceNumero / numero / compteNumero + alias)
 * @param {number} [limit=2]
 * @returns {Map<string, { date: string, piece: string, journalCode: string, libelle: string, debit: number, credit: number }[]>}
 */
export function mapPremiersMouvementsParComptesHorsPlan(compta, items, limit = 2) {
  const plan = compta?.planComptable || [];
  const matchers = (items || [])
    .map((item) => {
      const sourceNumero = item.sourceNumero || item.numero || item.compteNumero;
      const aliasNumeros = item.aliasNumeros || item.numerosBruts || [];
      const variants = [
        ...new Set(
          [sourceNumero, ...aliasNumeros]
            .map((n) => normalizeNumeroCompte(n))
            .filter(Boolean),
        ),
      ];
      return { sourceNumero, variants, collected: [] };
    })
    .filter((m) => m.sourceNumero && m.variants.length);

  const map = new Map();
  if (!matchers.length) return map;

  const mouvements = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  for (const m of mouvements) {
    const raw = normalizeNumeroCompte(m.compteNumero);
    for (const row of matchers) {
      if (row.collected.length >= limit) continue;
      const hit = row.variants.some((v) => numerosCompteEgaux(v, raw));
      if (!hit) continue;
      row.collected.push({
        date: m.date,
        piece: m.piece,
        journalCode: m.journalCode,
        libelle: m.libelleLigne,
        debit: m.debit,
        credit: m.credit,
      });
    }
    if (matchers.every((row) => row.collected.length >= limit)) break;
  }

  for (const row of matchers) {
    map.set(row.sourceNumero, row.collected);
  }
  return map;
}

/** Code journal « à-nouveaux » (AN). */
export function isJournalAnCode(code, libelle) {
  const c = String(code || '').trim().toUpperCase();
  if (c === 'AN' || c === 'A-N') return true;
  const lib = String(libelle || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (!lib) return false;
  return (
    lib.includes('a-nouveau') ||
    lib.includes('anouveau') ||
    lib.includes('a nouveaux') ||
    lib.includes('report a nouveau')
  );
}

function ensureJournalAnPresent(journaux) {
  const list = Array.isArray(journaux) ? [...journaux] : [];
  if (list.some((j) => j?.actif !== false && isJournalAnCode(j?.code, j?.libelle))) return list;
  return [
    { id: newId('jnl'), code: 'AN', libelle: 'À-nouveaux', actif: true },
    ...list,
  ];
}

function resolveJournalFromEcriture(ec, jMap) {
  const j = jMap.get(ec.journalId);
  return {
    code: String(j?.code || ec.journalCode || '').trim(),
    libelle: String(j?.libelle || ec.journalLibelle || '').trim(),
  };
}

function ligneCompteMatchesSources(ln, sources) {
  const n = normalizeNumeroCompte(ln.compteNumero);
  if (sources.has(n)) return true;
  for (const s of sources) {
    if (numerosCompteEgaux(n, s)) return true;
  }
  return false;
}

function buildSourcesSet(sourceNumero, aliasNumeros = []) {
  return new Set([
    normalizeNumeroCompte(sourceNumero),
    ...(aliasNumeros || []).map((a) => normalizeNumeroCompte(a)).filter(Boolean),
  ]);
}

/**
 * Statistiques mouvements AN vs autres par compte hors plan.
 * @returns {Map<string, { total: number, nbAn: number, nbAutres: number }>}
 */
export function mapStatsMouvementsAnParComptesHorsPlan(compta, items) {
  const plan = compta?.planComptable || [];
  const jMap = new Map((compta?.journaux || []).map((j) => [j.id, j]));
  const matchers = (items || [])
    .map((item) => {
      const sourceNumero = item.sourceNumero || item.numero || item.compteNumero;
      return {
        sourceNumero,
        variants: [...buildSourcesSet(sourceNumero, item.aliasNumeros || item.numerosBruts || [])],
        stats: { total: 0, nbAn: 0, nbAutres: 0 },
      };
    })
    .filter((m) => m.sourceNumero && m.variants.length);

  const map = new Map();
  if (!matchers.length) return map;

  for (const ec of compta?.ecritures || []) {
    const isAn = ecritureEstJournalAn(ec, jMap);
    for (const ln of ec.lignes || []) {
      const raw = normalizeNumeroCompte(ln.compteNumero);
      for (const row of matchers) {
        const hit = row.variants.some((v) => numerosCompteEgaux(v, raw));
        if (!hit) continue;
        row.stats.total += 1;
        if (isAn) row.stats.nbAn += 1;
        else row.stats.nbAutres += 1;
      }
    }
  }

  for (const row of matchers) {
    map.set(row.sourceNumero, row.stats);
  }
  return map;
}

function buildLignesOdReclassementAn(anSnapshots, source, target, libelleSource, libelleTarget) {
  const lignes = [];
  for (const snap of anSnapshots) {
    const lib = snap.libelleLigne || snap.libelleEcriture || `Régularisation ${source} → ${target}`;
    if (snap.debit > 0) {
      lignes.push({
        compteNumero: source,
        libelle: libelleSource || lib,
        debit: 0,
        credit: snap.debit,
      });
      lignes.push({
        compteNumero: target,
        libelle: libelleTarget || lib,
        debit: snap.debit,
        credit: 0,
      });
    }
    if (snap.credit > 0) {
      lignes.push({
        compteNumero: source,
        libelle: libelleSource || lib,
        debit: snap.credit,
        credit: 0,
      });
      lignes.push({
        compteNumero: target,
        libelle: libelleTarget || lib,
        debit: 0,
        credit: snap.credit,
      });
    }
  }
  return lignes;
}

function odRegulPlanPcgCle(source, target, dateOd) {
  const src = normalizeNumeroCompte(source);
  const tgt = normalizeNumeroCompte(target);
  const ymd = String(dateOd || '').slice(0, 10);
  return `${src}→${tgt}@${ymd}`;
}

function ecritureOdRegulCouvreReclassement(ec, source, target) {
  if (ec?.source !== 'regul-plan-pcg') return false;
  const src = normalizeNumeroCompte(source);
  const tgt = normalizeNumeroCompte(target);
  const lib = String(ec.libelle || '');
  if (lib.includes(src) && lib.includes(tgt) && /Régularisation plan PCG/i.test(lib)) {
    return true;
  }
  const nums = new Set(
    (ec.lignes || []).map((l) => normalizeNumeroCompte(l.compteNumero)).filter(Boolean),
  );
  return nums.has(src) && nums.has(tgt);
}

/** Extrait source, cible et date d’une OD regul-plan-pcg (libellé ou lignes). */
function extractReclassementDepuisOdEc(ec) {
  if (ec?.source !== 'regul-plan-pcg') return null;
  const lib = String(ec.libelle || '');
  const m = lib.match(/Régularisation plan PCG\s+(\S+)\s*→\s*(\S+)/i);
  if (m) {
    return {
      source: normalizeNumeroCompte(m[1]),
      target: normalizeNumeroCompte(m[2]),
      date: String(ec.date || '').slice(0, 10),
    };
  }
  const nums = [
    ...new Set(
      (ec.lignes || []).map((l) => normalizeNumeroCompte(l.compteNumero)).filter(Boolean),
    ),
  ];
  for (let i = 0; i < nums.length; i++) {
    for (let j = 0; j < nums.length; j++) {
      if (i === j) continue;
      if (ecritureOdRegulCouvreReclassement(ec, nums[i], nums[j])) {
        return {
          source: nums[i],
          target: nums[j],
          date: String(ec.date || '').slice(0, 10),
        };
      }
    }
  }
  return null;
}

/** Nombre d’OD regul-plan-pcg en double (même reclassement source → cible à la même date). */
function collectOdRegulPlanPcgItems(compta) {
  const items = [];
  for (const s of compta?.saisieEcritures || []) {
    const ec = s?.ecriture;
    if (ec?.source !== 'regul-plan-pcg') continue;
    const info = extractReclassementDepuisOdEc(ec);
    items.push({
      kind: 'saisie',
      id: s.id,
      ec,
      info,
      createdAt: String(s.createdAt || ec.createdAt || ''),
    });
  }
  for (const ec of compta?.ecritures || []) {
    if (ec?.source !== 'regul-plan-pcg') continue;
    const info = extractReclassementDepuisOdEc(ec);
    items.push({
      kind: 'ecriture',
      id: ec.id,
      ec,
      info,
      createdAt: String(ec.createdAt || ''),
    });
  }
  return items;
}

export function compterDoublonsOdRegulPlanPcg(compta) {
  const byKey = new Map();
  for (const item of collectOdRegulPlanPcgItems(compta)) {
    const key = item.info
      ? odRegulPlanPcgCle(item.info.source, item.info.target, item.info.date)
      : `orphan:${item.kind}:${item.id}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(item);
  }
  let n = 0;
  for (const list of byKey.values()) {
    if (list.length > 1) n += list.length - 1;
  }
  return n;
}

/**
 * Supprime les OD regul-plan-pcg en double (conserve la plus ancienne par reclassement).
 * @returns {{ compta: object, removed: number }}
 */
export function purgerDoublonsOdRegulPlanPcg(compta) {
  const next = JSON.parse(JSON.stringify(compta));
  const byKey = new Map();
  for (const item of collectOdRegulPlanPcgItems(next)) {
    const key = item.info
      ? odRegulPlanPcgCle(item.info.source, item.info.target, item.info.date)
      : `orphan:${item.kind}:${item.id}`;
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(item);
  }
  const removeEcritureIds = new Set();
  const removeSaisieIds = new Set();
  for (const list of byKey.values()) {
    if (list.length <= 1) continue;
    list.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    for (let i = 1; i < list.length; i++) {
      if (list[i].kind === 'saisie') removeSaisieIds.add(list[i].id);
      else removeEcritureIds.add(list[i].id);
    }
  }
  const removed = removeEcritureIds.size + removeSaisieIds.size;
  if (!removed) return { compta, removed: 0 };
  next.ecritures = (next.ecritures || []).filter((e) => !removeEcritureIds.has(e.id));
  next.saisieEcritures = (next.saisieEcritures || []).filter((s) => !removeSaisieIds.has(s.id));
  recalcEcrituresTotaux(next);
  return { compta: next, removed };
}

function findOdRegulPlanPcgDansSaisie(compta, source, target, dateOd) {
  const ymd = String(dateOd || '').slice(0, 10);
  for (const s of compta?.saisieEcritures || []) {
    if (s.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE) continue;
    const ec = s.ecriture;
    if (!ecritureOdRegulCouvreReclassement(ec, source, target)) continue;
    if (ymd && String(ec?.date || '').slice(0, 10) !== ymd) continue;
    return ec;
  }
  return null;
}

/** OD de régularisation plan PCG déjà présente pour source → cible (même date). */
export function findEcritureOdRegulPlanPcg(compta, source, target, dateOd) {
  const ymd = String(dateOd || '').slice(0, 10);
  const enSaisie = findOdRegulPlanPcgDansSaisie(compta, source, target, dateOd);
  if (enSaisie) return enSaisie;
  return (
    (compta?.ecritures || []).find((ec) => {
      if (!ecritureOdRegulCouvreReclassement(ec, source, target)) return false;
      if (ymd && String(ec.date || '').slice(0, 10) !== ymd) return false;
      return true;
    }) || null
  );
}

function odRegulPlanPcgDejaPresente(compta, source, target, dateOd, odCreesBatch) {
  const key = odRegulPlanPcgCle(source, target, dateOd);
  if (odCreesBatch?.has(key)) return true;
  return Boolean(findEcritureOdRegulPlanPcg(compta, source, target, dateOd));
}

/**
 * Écriture OD de régularisation (reclassement plan PCG, journal AN).
 */
export function buildEcritureRegularisationPlanPcg(compta, { date, libelle, lignes, piece }) {
  const journalOd =
    (compta?.journaux || []).find((j) => j.code === 'OD' && j.actif !== false) ||
    compta?.journaux?.[0];
  const body = (lignes || []).map((l) => ({
    compteNumero: String(l.compteNumero),
    libelle: l.libelle || libelle,
    debit: round2(l.debit || 0),
    credit: round2(l.credit || 0),
  }));
  const totalDebit = round2(body.reduce((s, l) => s + l.debit, 0));
  const totalCredit = round2(body.reduce((s, l) => s + l.credit, 0));
  if (totalDebit !== totalCredit || totalDebit <= 0) {
    throw new Error('Écriture de régularisation plan PCG déséquilibrée ou vide');
  }
  const ymd = String(date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  return {
    id: newId('ecr'),
    journalId: journalOd?.id,
    journalCode: journalOd?.code || 'OD',
    journalLibelle: journalOd?.libelle || 'Opérations diverses',
    date: ymd,
    piece: piece || `OD-RECL-${Date.now().toString(36).slice(-6).toUpperCase()}`,
    numeroFacture: '',
    libelle: libelle || 'Régularisation plan PCG',
    source: 'regul-plan-pcg',
    sourceId: null,
    lignes: body,
    totalDebit,
    totalCredit,
    createdAt: new Date().toISOString(),
  };
}

/** Journal : une section par journal configuré (y compris sans écriture). */
export function buildJournalEdition(compta) {
  const jMap = new Map((compta.journaux || []).map((j) => [j.id, j]));
  const plan = compta.planComptable || [];
  const byJournal = new Map();

  for (const j of compta.journaux || []) {
    if (j?.actif === false) continue;
    byJournal.set(j.id, {
      journalId: j.id,
      journalCode: j.code || '—',
      journalLibelle: j.libelle || 'Non défini',
      ecritures: [],
    });
  }

  for (const ec of compta.ecritures || []) {
    const jid = ec.journalId || '_';
    if (!byJournal.has(jid)) {
      const j = jMap.get(ec.journalId);
      byJournal.set(jid, {
        journalId: jid,
        journalCode: j?.code || '—',
        journalLibelle: j?.libelle || 'Non défini',
        ecritures: [],
      });
    }
    byJournal.get(jid).ecritures.push(ec);
  }
  const sections = Array.from(byJournal.values());
  sections.forEach((s) => {
    s.ecritures.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  });
  sections.sort((a, b) => String(a.journalCode).localeCompare(String(b.journalCode), 'fr'));
  return sections;
}

/** Solde cumulé (D − C) après chaque mouvement, dans l’ordre chronologique du compte. */
export function mouvementsAvecSoldeCumule(mouvements) {
  let cumul = 0;
  return (mouvements || []).map((m) => {
    cumul = round2(cumul + (m.debit || 0) - (m.credit || 0));
    return { ...m, soldeCumule: cumul };
  });
}

/**
 * Compte précédent / suivant dans le grand livre (ordre balance PCG).
 * @param {number} delta — -1 (P) ou +1 (S)
 * @returns {string|null}
 */
export function adjacentGrandLivreCompteNumero(grandLivre, compteNumero, delta) {
  const nums = (grandLivre || []).map((c) => c.compteNumero).filter(Boolean);
  if (!nums.length || !delta) return null;
  let idx = -1;
  if (compteNumero) {
    idx = nums.findIndex((n) => numerosCompteEgaux(n, compteNumero));
  }
  if (idx < 0) {
    return delta > 0 ? nums[0] : nums[nums.length - 1];
  }
  const nextIdx = idx + delta;
  if (nextIdx < 0 || nextIdx >= nums.length) return null;
  return nums[nextIdx];
}

/** Touches P / S : compte précédent / suivant (grand livre). */
export function grandLivreCompteNavDelta(e) {
  if (!e || e.altKey || e.metaKey || e.ctrlKey) return null;
  const k = e.key;
  if (k === 'p' || k === 'P') return -1;
  if (k === 's' || k === 'S') return 1;
  return null;
}

/** Index du compte affiché (0-based) dans le grand livre paginé. */
export function grandLivreComptePageIndex(grandLivre, compteNumero) {
  if (!compteNumero) return -1;
  return (grandLivre || []).findIndex((c) => numerosCompteEgaux(c.compteNumero, compteNumero));
}

/**
 * Compte actif du grand livre (pagination par compte) : focus valide ou premier mouvementé.
 * @returns {string|null}
 */
export function resolveGrandLivreCompteActif(grandLivre, compteNumero) {
  const list = grandLivre || [];
  if (!list.length) return null;
  if (compteNumero) {
    const hit = list.find((c) => numerosCompteEgaux(c.compteNumero, compteNumero));
    if (hit) return hit.compteNumero;
  }
  return list[0].compteNumero;
}

/** Grand livre : mouvements par compte (libellés compte = plan PCG, même logique que la balance). */
export function buildGrandLivreEdition(compta) {
  const plan = compta?.planComptable || [];
  const mouvements = flattenMouvements(compta.ecritures, compta.journaux, plan);
  const byCompte = new Map();
  for (const m of mouvements) {
    const raw = normalizeNumeroCompte(m.compteNumero) || String(m.compteNumero ?? '').trim();
    if (!raw) continue;
    const numero = numeroCompteCanonique(plan, raw) || raw;
    if (!byCompte.has(numero)) {
      const planEntry = findComptePlanAny(plan, numero);
      const classe = String(planEntry?.classe ?? numero[0] ?? '').trim();
      byCompte.set(numero, {
        compteNumero: numero,
        compteLibelle: libelleComptePcg(plan, numero),
        classe,
        classeLabel: PCG_CLASS_LABELS[classe] || (classe ? `Classe ${classe}` : '—'),
        inPlan: Boolean(planEntry),
        numerosBruts: [],
        mouvements: [],
        totalDebit: 0,
        totalCredit: 0,
      });
    }
    const block = byCompte.get(numero);
    if (raw !== numero && !block.numerosBruts.includes(raw)) block.numerosBruts.push(raw);
    block.mouvements.push(m);
    block.totalDebit = round2(block.totalDebit + m.debit);
    block.totalCredit = round2(block.totalCredit + m.credit);
  }
  return sortBalanceLignes(
    Array.from(byCompte.values()).map((c) => {
      const { numerosBruts, ...rest } = c;
      return {
        ...rest,
        aliasNumeros: numerosBruts?.length ? numerosBruts : undefined,
        mouvements: mouvementsAvecSoldeCumule(c.mouvements),
        solde: round2(c.totalDebit - c.totalCredit),
      };
    }),
  );
}

/** Soldes par compte (D − C) pour rapprochement N / N−1. */
function soldesBalanceParCompte(compta, planRef) {
  const plan = planRef || compta?.planComptable || [];
  const mouvements = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  const byCompte = new Map();
  for (const m of mouvements) {
    const raw = normalizeNumeroCompte(m.compteNumero) || String(m.compteNumero ?? '').trim();
    if (!raw) continue;
    const numero = numeroCompteCanonique(plan, raw) || raw;
    if (!byCompte.has(numero)) byCompte.set(numero, { debit: 0, credit: 0 });
    const row = byCompte.get(numero);
    row.debit = round2(row.debit + (m.debit || 0));
    row.credit = round2(row.credit + (m.credit || 0));
  }
  const map = new Map();
  for (const [numero, agg] of byCompte) {
    map.set(numero, round2(agg.debit - agg.credit));
  }
  return map;
}

const BALANCE_CLASSE_ORDER = ['1', '2', '3', '4', '5', '6', '7'];

/** Clé de tri PCG : classes 1–7 puis hors classe. */
export function classeBalanceSortKey(classe) {
  const s = String(classe ?? '').trim();
  const n = parseInt(s, 10);
  if (n >= 1 && n <= 7) return n;
  return 99;
}

/** Lignes balance : classe 1→7, puis n° de compte. */
export function sortBalanceLignes(lignes) {
  return [...(lignes || [])].sort((a, b) => {
    const dCl = classeBalanceSortKey(a.classe) - classeBalanceSortKey(b.classe);
    if (dCl !== 0) return dCl;
    return String(a.compteNumero).localeCompare(String(b.compteNumero), 'fr', { numeric: true });
  });
}

function totaliserLignesBalance(rows) {
  let soldeN1Sum = 0;
  let variationSum = 0;
  let hasSoldeN1 = false;
  let hasVariation = false;
  const acc = rows.reduce(
    (t, r) => {
      t.debit = round2(t.debit + (r.totalDebit || 0));
      t.credit = round2(t.credit + (r.totalCredit || 0));
      t.soldeDebiteur = round2(t.soldeDebiteur + (r.soldeDebiteur || 0));
      t.soldeCrediteur = round2(t.soldeCrediteur + (r.soldeCrediteur || 0));
      if (r.soldeN1 != null) {
        hasSoldeN1 = true;
        soldeN1Sum = round2(soldeN1Sum + r.soldeN1);
      }
      if (r.variation != null) {
        hasVariation = true;
        variationSum = round2(variationSum + r.variation);
      }
      return t;
    },
    { debit: 0, credit: 0, soldeDebiteur: 0, soldeCrediteur: 0 },
  );
  return {
    ...acc,
    soldeN1: hasSoldeN1 ? soldeN1Sum : null,
    variation: hasVariation ? variationSum : null,
  };
}

/** Regroupe les lignes balance par classe PCG (1 à 7, puis autres). */
export function groupBalanceLignesByClasse(lignes) {
  const sorted = sortBalanceLignes(lignes);
  const byClasse = new Map();
  for (const row of sorted) {
    const cl = String(row.classe ?? '').trim() || '—';
    if (!byClasse.has(cl)) byClasse.set(cl, []);
    byClasse.get(cl).push(row);
  }
  const groups = [];
  for (const cl of BALANCE_CLASSE_ORDER) {
    const rows = byClasse.get(cl);
    if (!rows?.length) continue;
    groups.push({
      classe: cl,
      label: PCG_CLASS_LABELS[cl] || `Classe ${cl}`,
      lignes: rows,
      totaux: totaliserLignesBalance(rows),
    });
    byClasse.delete(cl);
  }
  const autres = Array.from(byClasse.entries()).sort(
    (a, b) => classeBalanceSortKey(a[0]) - classeBalanceSortKey(b[0]),
  );
  for (const [cl, rows] of autres) {
    groups.push({
      classe: cl,
      label: PCG_CLASS_LABELS[cl] || (cl === '—' ? 'Sans classe' : `Classe ${cl}`),
      lignes: rows,
      totaux: totaliserLignesBalance(rows),
    });
  }
  return groups;
}

/** Balance générale : comptes mouvementés, libellés = onglet Plan comptable PCG. */
export function buildBalanceEdition(compta, options = {}) {
  const comptaN1 = options.comptaN1 || null;
  const exerciceN1Snap = options.exerciceN1Snap || null;
  const plan = compta?.planComptable || [];
  const soldesN1 = comptaN1 ? soldesBalanceParCompte(comptaN1, plan) : null;
  const mouvements = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  const byCompte = new Map();

  for (const m of mouvements) {
    const raw = normalizeNumeroCompte(m.compteNumero) || String(m.compteNumero ?? '').trim();
    if (!raw) continue;
    const numero = numeroCompteCanonique(plan, raw) || raw;
    if (!byCompte.has(numero)) {
      const planEntry = findComptePlanAny(plan, numero);
      const classe = String(planEntry?.classe ?? numero[0] ?? '').trim();
      byCompte.set(numero, {
        compteNumero: numero,
        compteLibelle: libelleComptePcg(plan, numero),
        classe,
        classeLabel: PCG_CLASS_LABELS[classe] || (classe ? `Classe ${classe}` : '—'),
        inPlan: Boolean(planEntry),
        totalDebit: 0,
        totalCredit: 0,
        nbMouvements: 0,
        numerosBruts: [],
      });
    }
    const row = byCompte.get(numero);
    if (raw !== numero && !row.numerosBruts.includes(raw)) row.numerosBruts.push(raw);
    row.totalDebit = round2(row.totalDebit + (m.debit || 0));
    row.totalCredit = round2(row.totalCredit + (m.credit || 0));
    row.nbMouvements += 1;
  }

  const lignes = sortBalanceLignes(
    Array.from(byCompte.values()).map((row) => {
      const solde = round2(row.totalDebit - row.totalCredit);
      const soldeN1 = soldesN1 ? round2(soldesN1.get(row.compteNumero) ?? 0) : null;
      const variation = soldesN1 != null ? round2(solde - soldeN1) : null;
      const { numerosBruts, ...rest } = row;
      return {
        ...rest,
        aliasNumeros: numerosBruts?.length ? numerosBruts : undefined,
        solde,
        soldeN1,
        variation,
        soldeDebiteur: solde > 0 ? solde : 0,
        soldeCrediteur: solde < 0 ? round2(Math.abs(solde)) : 0,
        avecMouvement: true,
      };
    }),
  );

  const totaux = lignes.reduce(
    (acc, row) => {
      acc.debit += row.totalDebit;
      acc.credit += row.totalCredit;
      acc.soldeDebiteur += row.soldeDebiteur;
      acc.soldeCrediteur += row.soldeCrediteur;
      return acc;
    },
    { debit: 0, credit: 0, soldeDebiteur: 0, soldeCrediteur: 0 }
  );

  const debit = round2(totaux.debit);
  const credit = round2(totaux.credit);
  const ecart = round2(debit - credit);
  const ecartSoldes = round2(totaux.soldeDebiteur - totaux.soldeCrediteur);

  let totalCharges6 = 0;
  let totalProduits7 = 0;
  for (const row of lignes) {
    if (row.classe === '6') {
      totalCharges6 = round2(totalCharges6 + (row.totalDebit - row.totalCredit));
    } else if (row.classe === '7') {
      totalProduits7 = round2(totalProduits7 + (row.totalCredit - row.totalDebit));
    }
  }
  const resultat67 = round2(totalProduits7 - totalCharges6);

  let resultat67N1 = null;
  if (soldesN1) {
    let ch6n1 = 0;
    let pr7n1 = 0;
    for (const [numero, soldeN1] of soldesN1) {
      const cl = String(numero)[0];
      if (cl === '6') ch6n1 = round2(ch6n1 + soldeN1);
      else if (cl === '7') pr7n1 = round2(pr7n1 - soldeN1);
    }
    resultat67N1 = round2(pr7n1 - ch6n1);
  }

  return {
    lignes,
    exerciceN1: exerciceN1Snap,
    totaux: {
      debit,
      credit,
      soldeDebiteur: round2(totaux.soldeDebiteur),
      soldeCrediteur: round2(totaux.soldeCrediteur),
      ecart,
      ecartSoldes,
      equilibree: ecart === 0,
      nbComptes: lignes.length,
      nbSansPlan: lignes.filter((r) => !r.inPlan || !r.compteLibelle).length,
      totalCharges6,
      totalProduits7,
      resultat67,
      resultatBenefice: resultat67 >= 0,
      resultat67N1,
      hasN1: Boolean(soldesN1),
    },
  };
}

/**
 * Intègre les comptes mouvementés absents du plan (fusion catalogue + création des manquants).
 * @returns {{ compta: object, added: number, changed: boolean }}
 */
export function integrerComptesHorsPlanPcg(compta, categorieRevenu = 'BIC') {
  const next = JSON.parse(JSON.stringify(compta));
  syncAuxiliairesToPlanComptable(next);
  next.planComptable = mergePlanWithCatalog(next.planComptable || [], categorieRevenu);

  let added = 0;
  const mouvements = flattenMouvements(next.ecritures, next.journaux, next.planComptable);
  const vus = new Set();

  for (const m of mouvements) {
    const raw = normalizeNumeroCompte(m.compteNumero);
    if (!raw || vus.has(raw)) continue;
    vus.add(raw);
    const canon = numeroCompteCanonique(next.planComptable, raw) || raw;
    if (findComptePlanAny(next.planComptable, canon)) continue;
    const libelle =
      libelleCataloguePcg(canon) ||
      libelleCataloguePcg(raw) ||
      `Compte ${canon} (à compléter)`;
    const classe = /^[1-7]$/.test(String(canon)[0]) ? String(canon)[0] : '4';
    const r = addComptePlanComptable(next, { numero: canon, libelle, classe });
    if (r.ok) added += 1;
  }

  const { compta: regularized, changed: libChanged } = regularizeComptaEcrituresLibelles(next);
  const { compta: numeros, changed: numChanged } = alignComptabiliteNumerosComptes(regularized);
  return { compta: numeros, added, changed: added > 0 || libChanged || numChanged };
}

/** Inventorie les lignes à reclasse (tous journaux, y compris AN). */
function collectMouvementsReclassementCompte(compta, row) {
  const source = normalizeNumeroCompte(row.sourceNumero);
  const sources = buildSourcesSet(source, row.aliasNumeros);
  let moved = 0;
  const lignes = [];

  for (const ec of compta?.ecritures || []) {
    for (const ln of ec.lignes || []) {
      if (!ligneCompteMatchesSources(ln, sources)) continue;
      lignes.push(ln);
      moved += 1;
    }
  }
  return { source, moved, lignes };
}

/** Transfère / reclasse un compte : toutes les lignes concernées (AN inclus) sont modifiées in situ. */
function appliquerReclassementCompteAtomique(next, row, target, libelle, errors) {
  const { source, moved, lignes } = collectMouvementsReclassementCompte(next, row);

  if (moved === 0) {
    errors.push(`Aucune écriture trouvée pour le compte ${source}`);
    return { ok: false, moved: 0, nbOdRegul: 0 };
  }

  for (const ln of lignes) {
    ln.compteNumero = target;
    ln.libelle = libelle;
  }

  return { ok: true, moved, nbOdRegul: 0 };
}

/** @deprecated Plus d’OD de régularisation AN dans « Corriger à la chaîne ». */
export function reclassementCompteNecessiteOdAn() {
  return false;
}

/** @deprecated Plus d’OD de régularisation AN dans « Corriger à la chaîne ». */
export function previewOdReclassementAn() {
  return { applicable: false };
}

/**
 * Applique les corrections saisies à la chaîne (Compte + Libellé plan PCG).
 * @param {Array<{ sourceNumero: string, compteNumero: string, libelle: string, aliasNumeros?: string[] }>} corrections
 */
export function appliquerCorrectionsPlanPcg(compta, corrections, options = {}) {
  const next = JSON.parse(JSON.stringify(compta));
  const errors = [];
  let fixed = 0;
  let nbOdRegul = 0;

  for (const row of corrections || []) {
    const source = normalizeNumeroCompte(row.sourceNumero);
    const target = normalizeNumeroCompte(row.compteNumero);
    const libelle = String(row.libelle ?? '').trim();
    if (!source) continue;
    if (!target) {
      errors.push(`N° de compte manquant (mouvement ${source})`);
      continue;
    }
    if (!libelle) {
      errors.push(`Libellé manquant pour ${target}`);
      continue;
    }

    const pxCheck = comptesMemePrefixeCiblePcg(source, target, next.planComptable);
    if (!pxCheck.ok) {
      errors.push(
        `Compte ${target} (préfixe ${pxCheck.prefixeCible || '?'}) incompatible avec la source ${source} (préfixe ${pxCheck.prefixeSource})`,
      );
      continue;
    }

    const needLineUpdate = !numerosCompteEgaux(source, target);

    if (needLineUpdate) {
      const recl = appliquerReclassementCompteAtomique(next, row, target, libelle, errors);
      if (!recl.ok) continue;
      nbOdRegul += recl.nbOdRegul;
    }

    const planResult = upsertPlanCompteCorrection(next, source, target, libelle);
    if (!planResult.ok) {
      errors.push(planResult.message || `Impossible d’ajouter ${target}`);
      continue;
    }
    fixed += 1;
  }

  recalcEcrituresTotaux(next);
  syncAuxiliairesToPlanComptable(next);
  const { compta: regularized } = regularizeComptaEcrituresLibelles(next);
  return { compta: regularized, fixed, errors, nbOdRegul };
}

/**
 * Transfère les écritures d’un compte hors plan vers un compte déjà présent dans le plan PCG.
 * @param {Array<{ sourceNumero: string, compteNumero: string, aliasNumeros?: string[] }>} transferts
 */
export function transfertEcrituresVersComptePlan(compta, transferts, options = {}) {
  const next = JSON.parse(JSON.stringify(compta));
  const errors = [];
  let fixed = 0;
  let nbOdRegul = 0;

  for (const row of transferts || []) {
    const source = normalizeNumeroCompte(row.sourceNumero);
    const targetRaw = normalizeNumeroCompte(row.compteNumero);
    if (!source) continue;
    if (!targetRaw) {
      errors.push(`Compte destination manquant (source ${source})`);
      continue;
    }

    const tgtEntry = findComptePlanAny(next.planComptable, targetRaw);
    if (!tgtEntry) {
      errors.push(`Compte ${targetRaw} absent du plan PCG — choisissez un compte existant`);
      continue;
    }

    const target = normalizeNumeroCompte(tgtEntry.numero);
    if (numerosCompteEgaux(source, target)) {
      errors.push(`Compte source et destination identiques (${source})`);
      continue;
    }

    const pxCheck = comptesMemePrefixeCiblePcg(source, target, next.planComptable);
    if (!pxCheck.ok) {
      errors.push(
        `Compte ${target} (préfixe ${pxCheck.prefixeCible || '?'}) incompatible avec la source ${source} (préfixe ${pxCheck.prefixeSource})`,
      );
      continue;
    }

    const libelle = libelleComptePcg(next.planComptable, target);
    const recl = appliquerReclassementCompteAtomique(next, row, target, libelle, errors);
    if (!recl.ok) continue;
    nbOdRegul += recl.nbOdRegul;
    fixed += 1;
  }

  recalcEcrituresTotaux(next);
  syncAuxiliairesToPlanComptable(next);
  const { compta: regularized } = regularizeComptaEcrituresLibelles(next);
  return { compta: regularized, fixed, errors, nbOdRegul };
}

/**
 * Applique corrections plan PCG et/ou transferts vers comptes existants.
 * @param {{ corrections?: object[], transferts?: object[] }} payload
 */
export function appliquerCorrectionsPlanPcgMixte(compta, payload, options = {}) {
  const { compta: sansDoublons, removed: odDoublonsSupprimes } = purgerDoublonsOdRegulPlanPcg(compta);
  let next = sansDoublons;
  let fixed = 0;
  let nbOdRegul = 0;
  const errors = [];
  if (odDoublonsSupprimes > 0) {
    errors.push(
      `${odDoublonsSupprimes} OD de régularisation en double supprimée(s) avant application.`,
    );
  }
  const transferts = payload?.transferts || [];
  const corrections = payload?.corrections || [];

  if (corrections.length > 0) {
    const r = appliquerCorrectionsPlanPcg(next, corrections, options);
    next = r.compta;
    fixed += r.fixed;
    nbOdRegul += r.nbOdRegul || 0;
    errors.push(...(r.errors || []));
  }
  if (transferts.length > 0) {
    const r = transfertEcrituresVersComptePlan(next, transferts, options);
    next = r.compta;
    fixed += r.fixed;
    nbOdRegul += r.nbOdRegul || 0;
    errors.push(...(r.errors || []));
  }

  return { compta: next, fixed, errors, nbOdRegul };
}

export function exportCsv(rows, headers) {
  const esc = (v) => {
    const s = v == null ? '' : String(v);
    if (/[;"\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const lines = [headers.map(esc).join(';')];
  for (const row of rows) {
    lines.push(headers.map((h) => esc(row[h.key])).join(';'));
  }
  return '\uFEFF' + lines.join('\n');
}
