/**
 * Immobilisations — fiches, plan d'amortissement, écritures et écarts compta / module.
 */
import { newId, round2 } from './comptabiliteTypes.js';
import {
  ajouterSaisieEcritureBrouillard,
  SAISIE_ECRITURE_STATUT,
  flattenMouvements,
} from './comptabiliteEngine.js';
import { recalcEcritureDraft, supprimerSaisieEcritureManuelle } from './saisieEcritureManuelle.js';
import { ymdNormalize, todayYmdLocal } from './saisieDateFr.js';
import {
  formatNumeroComptePcg,
  normalizeNumeroCompte,
  numeroCompteCanonique,
  numerosCompteEgaux,
} from './pcgDefaults.js';
import {
  compteExisteDansReferentielImmo,
  referentielPlanImmo,
  resoudreCompteImmoPcg,
  validerPatchComptesImmoPcg,
} from './planComptableImmoListes.js';

/** Saisie immo. : pas de complément à zéro tant que l'utilisateur tape (évite 2183 → 21830000). */
function formatCompteImmoSaisi(numero) {
  return normalizeNumeroCompte(numero) || '';
}

export const IMMO_STATUT = {
  BROUILLARD: 'brouillard',
  ACTIF: 'actif',
  SORTI: 'sorti',
};

export const IMMO_AMORT_MODE = {
  LINEAIRE: 'lineaire',
  DEGRESSIF: 'degressif',
};

export const IMMO_AMORT_MODE_OPTIONS = [
  { id: IMMO_AMORT_MODE.LINEAIRE, label: 'Linéaire' },
  { id: IMMO_AMORT_MODE.DEGRESSIF, label: 'Dégressif fiscal' },
];

/** Catégories PCG — déduites du n° de compte d'immobilisation saisi (classe 2). */
export const IMMO_TYPES = [
  {
    id: 'incorporelle',
    label: 'Incorporelle (20…)',
    categorieLabel: 'Incorporelle',
    compteImmoHint: '205',
    compteAmortHint: '2805',
    compteDotationHint: '68111',
  },
  {
    id: 'corporelle',
    label: 'Corporelle (21…)',
    categorieLabel: 'Corporelle',
    compteImmoHint: '218',
    compteAmortHint: '2818',
    compteDotationHint: '68112',
  },
  {
    id: 'financiere',
    label: 'Financière (27…)',
    categorieLabel: 'Financière',
    compteImmoHint: '275',
    compteAmortHint: null,
    compteDotationHint: null,
  },
];

const COEF_DEGRESSIF = [
  { maxAns: 4, coef: 1.25 },
  { maxAns: 6, coef: 1.75 },
  { maxAns: 99, coef: 2.25 },
];

function addMonthsYm(ym, delta) {
  const [ys, ms] = String(ym || '').split('-');
  let y = parseInt(ys, 10);
  let m = parseInt(ms, 10) - 1 + delta;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

function ymFromYmd(ymd) {
  const d = ymdNormalize(ymd);
  return d ? d.slice(0, 7) : '';
}

/** Jours d'amortissement sur le premier mois (MES → fin de mois, inclus). */
function joursProrataPremierMois(ymd) {
  const d = ymdNormalize(ymd);
  if (!d) return 0;
  const parts = d.split('-').map((x) => parseInt(x, 10));
  const y = parts[0];
  const m = parts[1];
  const day = parts[2];
  const daysInMonth = new Date(y, m, 0).getDate();
  return Math.max(0, daysInMonth - day + 1);
}

/** Coefficient prorata temporis du 1er mois (1 = mois plein). */
export function coefProrataPremierMois(ymd) {
  const d = ymdNormalize(ymd);
  if (!d) return 1;
  const parts = d.split('-').map((x) => parseInt(x, 10));
  const daysInMonth = new Date(parts[0], parts[1], 0).getDate();
  const jours = joursProrataPremierMois(d);
  if (jours <= 0 || daysInMonth <= 0) return 1;
  return round2(jours / daysInMonth);
}

function tauxTvaDefautImmo(compta) {
  const codes = (compta?.codesTva || []).filter((c) => c.actif !== false);
  const immo = codes.find((c) => String(c.compteDeduction || '').startsWith('4456'));
  if (immo?.taux != null) return parseFloat(immo.taux) || 20;
  const std = codes.find((c) => round2(parseFloat(c.taux) || 0) === 20);
  if (std) return 20;
  if (codes[0]?.taux != null) return parseFloat(codes[0].taux) || 20;
  return 20;
}

function coefDegressif(dureeMois) {
  const ans = Math.ceil((dureeMois || 0) / 12) || 1;
  const row = COEF_DEGRESSIF.find((c) => ans <= c.maxAns) || COEF_DEGRESSIF[COEF_DEGRESSIF.length - 1];
  return row.coef;
}

/**
 * Classe le n° de compte immo. selon le PCG : 20… incorporelle, 21…–26… corporelle, 27… financière.
 * @returns {'incorporelle'|'corporelle'|'financiere'|null}
 */
export function categoriserImmoParCompteNumero(numero) {
  const n = formatNumeroComptePcg(numero) || '';
  if (!n || !/^2/.test(n)) return null;
  if (n.startsWith('28') || n.startsWith('29')) return null;
  if (n.startsWith('27')) return 'financiere';
  if (n.startsWith('20')) return 'incorporelle';
  if (/^2[1-6]/.test(n)) return 'corporelle';
  return null;
}

export function libelleCategorieImmo(typeId) {
  const t = IMMO_TYPES.find((x) => x.id === typeId);
  return t?.categorieLabel || t?.label || 'Immobilisation';
}

function resolveTypeIdImmo(fiche) {
  const fromCompte = categoriserImmoParCompteNumero(fiche?.compteImmo);
  if (fromCompte) return fromCompte;
  const stored = fiche?.typeId;
  return IMMO_TYPES.some((t) => t.id === stored) ? stored : 'corporelle';
}

function normalizeTypeIdImmo(typeId, compteImmo) {
  return categoriserImmoParCompteNumero(compteImmo) || (IMMO_TYPES.some((t) => t.id === typeId) ? typeId : 'corporelle');
}

export function libelleTypeImmo(typeId) {
  return IMMO_TYPES.find((t) => t.id === typeId)?.label || 'Immobilisation';
}

/**
 * Met à jour typeId et comptes liés à partir du n° de compte immo.
 * @returns {Record<string, unknown>}
 */
export function patchCategorieDepuisCompteImmo(_compta, fiche) {
  const typeId = resolveTypeIdImmo(fiche);
  const patch = { typeId };

  if (typeId === 'financiere') {
    patch.compteAmort = '';
    patch.compteDotation = '';
  }
  return patch;
}

/** Libellé liste / sélecteur pour une fiche (toutes les immos du dossier). */
export function libelleFicheImmobilisation(fiche) {
  if (!fiche || typeof fiche !== 'object') return 'Immobilisation';
  const titre = String(fiche.libelle || '').trim() || 'Immobilisation';
  const parts = [titre];
  if (fiche.numeroInterne) parts.push(`[${fiche.numeroInterne}]`);
  if (fiche.compteImmo) parts.push(fiche.compteImmo);
  return parts.join(' ');
}

export function hintsComptesPourType(typeId) {
  return IMMO_TYPES.find((t) => t.id === typeId) || IMMO_TYPES[0];
}

export function ensureImmobilisationsArray(compta) {
  if (!compta) return compta;
  if (!Array.isArray(compta.immobilisations)) compta.immobilisations = [];
  return compta;
}

export function suggererCompteImmo(compta, typeId, field = 'compteImmo') {
  const hints = hintsComptesPourType(typeId);
  const hint =
    field === 'compteAmort'
      ? hints.compteAmortHint
      : field === 'compteDotation'
        ? hints.compteDotationHint
        : hints.compteImmoHint;
  if (!hint) return '';
  const plan = referentielPlanImmo(compta);
  const hit = plan.find((c) => c.actif !== false && String(c.numero || '').startsWith(hint));
  return hit ? formatCompteImmoSaisi(hit.numero) : '';
}

/** Suggestion explicite des comptes 28 / 681 (à la demande utilisateur, pas en auto). */
export function suggererComptesLiesImmo(compta, fiche) {
  const typeId = resolveTypeIdImmo(fiche);
  if (typeId === 'financiere') return {};
  const patch = {};
  const amort = suggererCompteImmo(compta, typeId, 'compteAmort');
  const dotation = suggererCompteImmo(compta, typeId, 'compteDotation');
  if (amort) patch.compteAmort = amort;
  if (dotation) patch.compteDotation = dotation;
  return patch;
}

export function newFicheImmobilisationVide(typeId = 'corporelle') {
  const y = todayYmdLocal();
  return {
    id: newId('immo'),
    numeroInterne: '',
    typeId: normalizeTypeIdImmo(typeId),
    libelle: '',
    dateAcquisition: y,
    dateMiseEnService: y,
    valeurOrigine: '',
    valeurResiduelle: 0,
    dureeMois: 60,
    modeAmort: IMMO_AMORT_MODE.LINEAIRE,
    /** Prorata temporis sur le 1er mois + ventilation mensuelle du plan. */
    decomposer: true,
    /** Ventiler acquisition HT + TVA déductible (44562). */
    decomposerTva: false,
    compteImmo: '',
    compteAmort: '',
    compteDotation: '',
    compteFournisseur: '404000',
    tvaDeductible: false,
    montantTva: '',
    codeTvaId: null,
    fournisseur: '',
    pieceFacture: '',
    statut: IMMO_STATUT.BROUILLARD,
    saisieAcquisitionId: null,
    ecritureAcquisitionId: null,
    dotations: [],
    createdAt: new Date().toISOString(),
  };
}

export function normalizeSaisieImmobilisations(compta) {
  if (!compta) return compta;
  ensureImmobilisationsArray(compta);
  compta.immobilisations = (compta.immobilisations || []).map((f) => {
    if (!f || typeof f !== 'object') return f;
    const typeId = normalizeTypeIdImmo(f.typeId, f.compteImmo);
    const modeAmort =
      f.modeAmort === IMMO_AMORT_MODE.DEGRESSIF ? IMMO_AMORT_MODE.DEGRESSIF : IMMO_AMORT_MODE.LINEAIRE;
    const duree = Math.max(1, parseInt(String(f.dureeMois ?? 60), 10) || 60);
    const dotations = Array.isArray(f.dotations)
      ? f.dotations.map((d) => ({
          ...d,
          periodeYm: String(d.periodeYm || '').slice(0, 7),
          montant: round2(d.montant),
          statut: d.statut || 'prevu',
        }))
      : [];
    let statut = f.statut || IMMO_STATUT.BROUILLARD;
    let ecritureAcquisitionId = f.ecritureAcquisitionId || null;
    if (f.saisieAcquisitionId) {
      const saisie = (compta.saisieEcritures || []).find((s) => s.id === f.saisieAcquisitionId);
      if (saisie?.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE) {
        statut = IMMO_STATUT.ACTIF;
        ecritureAcquisitionId = saisie.ecritureId || ecritureAcquisitionId;
      }
    }
    if (ecritureAcquisitionId) statut = IMMO_STATUT.ACTIF;
    for (const d of dotations) {
      if (!d.saisieEcritureId) continue;
      const saisie = (compta.saisieEcritures || []).find((s) => s.id === d.saisieEcritureId);
      if (saisie?.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE) {
        d.statut = 'comptabilise';
        d.ecritureId = saisie.ecritureId || d.ecritureId;
      } else if (saisie?.statut === SAISIE_ECRITURE_STATUT.BROUILLON) {
        d.statut = 'brouillon';
      } else if (saisie) {
        d.statut = 'brouillard';
      }
    }
    return {
      ...f,
      typeId,
      modeAmort,
      decomposer: f.decomposer !== false,
      decomposerTva: Boolean(f.decomposerTva),
      dureeMois: duree,
      dateAcquisition: ymdNormalize(f.dateAcquisition) || '',
      dateMiseEnService: ymdNormalize(f.dateMiseEnService) || '',
      compteImmo: formatCompteImmoSaisi(f.compteImmo),
      compteAmort: formatCompteImmoSaisi(f.compteAmort),
      compteDotation: formatCompteImmoSaisi(f.compteDotation),
      compteFournisseur: formatCompteImmoSaisi(f.compteFournisseur || '404000'),
      libelle: String(f.libelle || '').trim(),
      fournisseur: String(f.fournisseur || '').trim(),
      pieceFacture: String(f.pieceFacture || '').trim(),
      statut,
      ecritureAcquisitionId,
      dotations,
    };
  });
  return compta;
}

function parseMontant(raw) {
  return round2(parseFloat(String(raw ?? '').replace(',', '.')) || 0);
}

function comptePlan(compta, num) {
  const plan = compta?.planComptable || [];
  const n = formatNumeroComptePcg(num);
  return numeroCompteCanonique(plan, n) || n;
}

function immoAmortissable(fiche) {
  if (resolveTypeIdImmo(fiche) === 'financiere') return false;
  return Boolean(fiche.compteAmort && fiche.compteDotation);
}

/**
 * Plan d'amortissement théorique (mensuel).
 * @returns {{ periodeYm: string, montant: number, cumul: number }[]}
 */
export function calculerPlanAmortissement(fiche) {
  if (!immoAmortissable(fiche)) return [];
  const base = round2(parseMontant(fiche.valeurOrigine) - parseMontant(fiche.valeurResiduelle));
  if (base <= 0 || !fiche.dureeMois) return [];
  const startYm = ymFromYmd(fiche.dateMiseEnService);
  if (!startYm) return [];

  if (fiche.modeAmort === IMMO_AMORT_MODE.DEGRESSIF) {
    return planAmortDegressif(fiche, base, startYm);
  }
  return planAmortLineaire(fiche, base, startYm);
}

function planAmortLineaire(fiche, base, startYm) {
  const n = fiche.dureeMois;
  const mensuel = round2(base / n);
  const plan = [];
  let cumul = 0;
  const prorata =
    fiche.decomposer !== false && coefProrataPremierMois(fiche.dateMiseEnService) < 0.9999;
  const coef0 = prorata ? coefProrataPremierMois(fiche.dateMiseEnService) : 1;

  for (let i = 0; i < n; i += 1) {
    let montant = mensuel;
    if (prorata && i === 0) montant = round2(mensuel * coef0);
    if (i === n - 1) montant = round2(base - cumul);
    cumul = round2(cumul + montant);
    plan.push({ periodeYm: addMonthsYm(startYm, i), montant, cumul });
  }
  return plan;
}

function planAmortDegressif(fiche, base, startYm) {
  const dureeAns = Math.max(1, Math.ceil(fiche.dureeMois / 12));
  const coef = coefDegressif(fiche.dureeMois);
  const tauxLineaire = 100 / dureeAns;
  const tauxDeg = round2(tauxLineaire * coef);
  let vnc = base;
  const plan = [];
  let cumul = 0;
  let ym = startYm;
  const maxMois = fiche.dureeMois + 12;

  const prorata =
    fiche.decomposer !== false && coefProrataPremierMois(fiche.dateMiseEnService) < 0.9999;
  const coef0 = prorata ? coefProrataPremierMois(fiche.dateMiseEnService) : 1;

  for (let mois = 0; mois < maxMois && vnc > 0.01 && cumul < base - 0.01; mois += 1) {
    const moisRestants = Math.max(1, fiche.dureeMois - mois);
    const lineaireRestant = round2(vnc / moisRestants);
    const annuelDeg = round2((vnc * tauxDeg) / 100);
    const mensuelDeg = round2(annuelDeg / 12);
    let montant = Math.max(mensuelDeg, lineaireRestant);
    if (prorata && mois === 0) montant = round2(montant * coef0);
    montant = round2(Math.min(montant, vnc, base - cumul));
    if (montant <= 0) break;
    cumul = round2(cumul + montant);
    vnc = round2(vnc - montant);
    plan.push({ periodeYm: ym, montant, cumul });
    ym = addMonthsYm(ym, 1);
  }
  if (plan.length && cumul < base) {
    const last = plan[plan.length - 1];
    const delta = round2(base - cumul);
    last.montant = round2(last.montant + delta);
    last.cumul = base;
  }
  return plan;
}

export function cumulAmortissementFiche(fiche, jusquAYm = null) {
  const plan = calculerPlanAmortissement(fiche);
  if (!jusquAYm) {
    const posted = (fiche.dotations || []).filter((d) => d.statut === 'comptabilise');
    if (posted.length) return round2(posted.reduce((s, d) => s + (d.montant || 0), 0));
    return plan.length ? plan[plan.length - 1].cumul : 0;
  }
  let cumul = 0;
  for (const p of plan) {
    if (p.periodeYm > jusquAYm) break;
    cumul = p.cumul;
  }
  return cumul;
}

export function vncFiche(fiche, jusquAYm = null) {
  const brut = parseMontant(fiche.valeurOrigine);
  return round2(brut - cumulAmortissementFiche(fiche, jusquAYm));
}

export function dotationPlanPourPeriode(fiche, periodeYm) {
  const plan = calculerPlanAmortissement(fiche);
  return plan.find((p) => p.periodeYm === periodeYm)?.montant ?? 0;
}

/** Durée affichée en années (saisie utilisateur). */
export function dureeAnneesFromFiche(fiche) {
  const mois = Math.max(1, parseInt(String(fiche?.dureeMois ?? 60), 10) || 60);
  return Math.max(1, Math.round(mois / 12) || 1);
}

export function dureeMoisFromAnnees(annees) {
  return Math.max(1, Math.round((parseFloat(String(annees).replace(',', '.')) || 1) * 12));
}

/**
 * Complète la fiche à partir de la saisie essentielle (comptes, libellé, TVA, dates).
 * @returns {{ fiche: object, synthese: object }}
 */
export function recalculerFicheImmobilisation(compta, fiche) {
  const f = { ...fiche, ...patchCategorieDepuisCompteImmo(compta, fiche) };
  const typeId = f.typeId;

  const mes =
    ymdNormalize(f.dateMiseEnService) || ymdNormalize(f.dateAcquisition) || todayYmdLocal();
  f.dateMiseEnService = mes;
  f.dateAcquisition = mes;

  const ht = parseMontant(f.valeurOrigine);
  if (f.decomposerTva && ht > 0) {
    const taux = tauxTvaDefautImmo(compta);
    f.tvaDeductible = true;
    f.montantTva = round2((ht * taux) / 100);
  } else if (!f.decomposerTva) {
    f.tvaDeductible = false;
    f.montantTva = '';
  }

  const plan = calculerPlanAmortissement(f);
  const base = round2(ht - parseMontant(f.valeurResiduelle));
  const premiere = plan[0];
  const derniere = plan.length ? plan[plan.length - 1] : null;
  const coefProrata = f.decomposer !== false ? coefProrataPremierMois(mes) : 1;

  return {
    fiche: f,
    synthese: {
      typeId,
      baseAmortissable: base,
      nbPeriodes: plan.length,
      dotationMensuelleMoyenne: plan.length ? round2(base / plan.length) : 0,
      premierePeriodeYm: premiere?.periodeYm || '',
      premiereDotation: premiere?.montant ?? 0,
      cumulFinPlan: derniere?.cumul ?? 0,
      vncFinPlan: round2(ht - (derniere?.cumul ?? 0)),
      coefProrataPremierMois: coefProrata,
      ttcAcquisition: round2(ht + (f.tvaDeductible ? parseMontant(f.montantTva) : 0)),
    },
  };
}

/**
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validerFicheImmobilisation(compta, fiche) {
  const errors = [];
  const f = { ...fiche };
  if (!String(f.libelle || '').trim()) errors.push('Libellé requis');
  const dateRef = ymdNormalize(f.dateMiseEnService) || ymdNormalize(f.dateAcquisition);
  if (!dateRef) errors.push('Date requise');
  const vo = parseMontant(f.valeurOrigine);
  if (vo <= 0) errors.push('Valeur d\'origine requise');
  const vr = parseMontant(f.valeurResiduelle);
  if (vr < 0 || vr >= vo) errors.push('Valeur résiduelle invalide');
  const ci = String(f.compteImmo || '').trim();
  if (!ci || !ci.startsWith('2')) {
    errors.push('Compte d\'immobilisation (classe 2) requis');
  } else if (!compteExisteDansReferentielImmo(compta, ci, { classeImmo: true })) {
    errors.push('Compte d\'immobilisation absent du plan PCG');
  }
  if (immoAmortissable(f)) {
    const ca = String(f.compteAmort || '').trim();
    if (!ca.startsWith('28')) {
      errors.push('Compte d\'amortissement (28…) requis');
    } else if (!compteExisteDansReferentielImmo(compta, ca, { prefixe: '28' })) {
      errors.push('Compte d\'amortissement absent du plan PCG');
    }
    const cd = String(f.compteDotation || '').trim();
    if (!cd.startsWith('681')) {
      errors.push('Compte de dotation (681…) requis');
    } else if (!compteExisteDansReferentielImmo(compta, cd, { prefixe: '681' })) {
      errors.push('Compte de dotation absent du plan PCG');
    }
    if (!f.dureeMois || f.dureeMois < 1) errors.push('Durée d\'amortissement requise');
  }
  if (f.tvaDeductible) {
    const tva = parseMontant(f.montantTva);
    if (tva <= 0) errors.push('Montant TVA requis si déductible');
  }
  const frs = String(f.fournisseur || '').trim();
  if (!frs) errors.push('Fournisseur requis pour l\'écriture d\'acquisition');
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [] };
}

export function ajouterFicheImmobilisation(compta, partial = {}) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureImmobilisationsArray(next);
  const typeId = partial.typeId || 'corporelle';
  const row = {
    ...newFicheImmobilisationVide(typeId),
    ...partial,
    id: newId('immo'),
  };
  next.immobilisations.push(row);
  normalizeSaisieImmobilisations(next);
  const idx = next.immobilisations.length - 1;
  const { fiche } = recalculerFicheImmobilisation(next, next.immobilisations[idx]);
  next.immobilisations[idx] = fiche;
  normalizeSaisieImmobilisations(next);
  return next;
}

const IMMO_PATCH_RECALC_KEYS = new Set([
  'compteImmo',
  'compteAmort',
  'compteDotation',
  'valeurOrigine',
  'valeurResiduelle',
  'dateMiseEnService',
  'dateAcquisition',
  'dureeMois',
  'dureeAnnees',
  'modeAmort',
  'decomposer',
  'decomposerTva',
  'montantTva',
  'tvaDeductible',
  'typeId',
]);

function patchNeedsRecalc(patch, recalculerOption) {
  if (recalculerOption === true) return true;
  if (recalculerOption === false) return false;
  return Object.keys(patch).some((k) => IMMO_PATCH_RECALC_KEYS.has(k));
}

/**
 * @param {{ recalculer?: boolean }} [options] — recalculer=false pour libellé, fournisseur… (saisie plus légère).
 */
export function mettreAJourFicheImmobilisation(compta, ficheId, patch, options = {}) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureImmobilisationsArray(next);
  const idx = next.immobilisations.findIndex((f) => f.id === ficheId);
  if (idx < 0) return { ok: false, error: 'Fiche introuvable' };
  if (next.immobilisations[idx].statut === IMMO_STATUT.SORTI) {
    return { ok: false, error: 'Fiche sortie — non modifiable' };
  }
  const comptesValides = validerPatchComptesImmoPcg(next, patch);
  if (!comptesValides.ok) {
    return { ok: false, error: comptesValides.errors.join(' · ') };
  }
  let merged = { ...next.immobilisations[idx], ...comptesValides.patch };
  if (comptesValides.patch.compteImmo !== undefined) {
    merged = { ...merged, ...patchCategorieDepuisCompteImmo(next, merged) };
  }
  const recalculer = patchNeedsRecalc(patch, options.recalculer);
  if (recalculer) {
    const { fiche: recalc } = recalculerFicheImmobilisation(next, merged);
    next.immobilisations[idx] = recalc;
    normalizeSaisieImmobilisations(next);
  } else {
    next.immobilisations[idx] = merged;
  }
  return { ok: true, compta: next };
}

/** Au moins une dotation mensuelle liée à une saisie OD (brouillard ou comptabilisée). */
export function ficheImmoADotationsOdGenerees(fiche) {
  return (fiche?.dotations || []).some((d) => d.saisieEcritureId || d.ecritureId);
}

/**
 * Suppression autorisée sans dotation OD : l'écriture d'acquisition en brouillard ACH est retirée automatiquement.
 */
export function peutSupprimerFicheImmobilisation(compta, fiche) {
  if (!fiche) return { ok: false, error: 'Fiche introuvable' };
  if (fiche.statut === IMMO_STATUT.SORTI) return { ok: false, error: 'Fiche sortie — non supprimable' };
  if (fiche.ecritureAcquisitionId) {
    return { ok: false, error: 'Acquisition comptabilisée — décomptabilisez avant de supprimer' };
  }
  if (ficheImmoADotationsOdGenerees(fiche)) {
    return {
      ok: false,
      error: 'Dotations OD déjà générées — supprimez ces écritures dans le brouillard OD',
    };
  }
  if (fiche.saisieAcquisitionId) {
    const saisie = (compta?.saisieEcritures || []).find((s) => s.id === fiche.saisieAcquisitionId);
    if (saisie?.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE) {
      return { ok: false, error: 'Acquisition comptabilisée — décomptabilisez avant de supprimer' };
    }
  }
  return { ok: true };
}

export function snapshotFicheImmobilisation(fiche) {
  if (!fiche) return {};
  return {
    libelle: fiche.libelle,
    numeroInterne: fiche.numeroInterne,
    typeId: fiche.typeId,
    dateAcquisition: fiche.dateAcquisition,
    dateMiseEnService: fiche.dateMiseEnService,
    valeurOrigine: fiche.valeurOrigine,
    valeurResiduelle: fiche.valeurResiduelle,
    dureeMois: fiche.dureeMois,
    modeAmort: fiche.modeAmort,
    decomposer: fiche.decomposer,
    decomposerTva: fiche.decomposerTva,
    compteImmo: fiche.compteImmo,
    compteAmort: fiche.compteAmort,
    compteDotation: fiche.compteDotation,
    compteFournisseur: fiche.compteFournisseur,
    tvaDeductible: fiche.tvaDeductible,
    montantTva: fiche.montantTva,
    fournisseur: fiche.fournisseur,
    pieceFacture: fiche.pieceFacture,
  };
}

export function supprimerFicheImmobilisation(compta, ficheId) {
  let next = JSON.parse(JSON.stringify(compta || {}));
  ensureImmobilisationsArray(next);
  const fiche = next.immobilisations.find((f) => f.id === ficheId);
  const check = peutSupprimerFicheImmobilisation(next, fiche);
  if (!check.ok) return { ok: false, error: check.error };

  if (fiche.saisieAcquisitionId) {
    const r = supprimerSaisieEcritureManuelle(next, fiche.saisieAcquisitionId);
    if (!r.ok) return { ok: false, error: r.error || 'Impossible de retirer l\'écriture d\'acquisition' };
    next = r.compta;
  }

  next.immobilisations = (next.immobilisations || []).filter((f) => f.id !== ficheId);
  normalizeSaisieImmobilisations(next);
  return { ok: true, compta: next };
}

/** Supprime la fiche (sans OD générées) et en crée une nouvelle avec les mêmes données saisies. */
export function supprimerEtRecreerFicheImmobilisation(compta, ficheId) {
  const fiche = (compta?.immobilisations || []).find((f) => f.id === ficheId);
  const snap = snapshotFicheImmobilisation(fiche);
  const r = supprimerFicheImmobilisation(compta, ficheId);
  if (!r.ok) return r;
  const next = ajouterFicheImmobilisation(r.compta, snap);
  const created = next.immobilisations?.[next.immobilisations.length - 1];
  return { ok: true, compta: next, ficheId: created?.id || null };
}

function journalParCode(compta, code) {
  return (
    (compta?.journaux || []).find((j) => j.code === code && j.actif !== false) ||
    (compta?.journaux || []).find((j) => j.code === code)
  );
}

/** Écriture d'acquisition : D immo (+ TVA 44562) / C fournisseur. */
export function buildEcritureAcquisition(compta, fiche) {
  const vo = parseMontant(fiche.valeurOrigine);
  const tva = fiche.tvaDeductible ? parseMontant(fiche.montantTva) : 0;
  const ttc = round2(vo + tva);
  const journal = journalParCode(compta, 'ACH') || journalParCode(compta, 'OD');
  const compteImmo = comptePlan(compta, fiche.compteImmo);
  const compteFrs = comptePlan(compta, fiche.compteFournisseur || '404000');
  const libelle = String(fiche.libelle || '').trim() || 'Acquisition immobilisation';
  const tiers = String(fiche.fournisseur || '').trim();
  const piece = String(fiche.pieceFacture || '').trim() || `IMMO-${String(fiche.id).slice(-8)}`;
  const date =
    ymdNormalize(fiche.dateMiseEnService) || ymdNormalize(fiche.dateAcquisition) || todayYmdLocal();

  const lignes = [{ compteNumero: compteImmo, libelle, debit: vo, credit: 0 }];
  if (tva > 0) {
    lignes.push({
      compteNumero: comptePlan(compta, '445620'),
      libelle: `TVA immobilisation — ${libelle}`,
      debit: tva,
      credit: 0,
    });
  }
  lignes.push({
    compteNumero: compteFrs,
    libelle: tiers || libelle,
    debit: 0,
    credit: ttc,
  });

  const ecriture = recalcEcritureDraft({
    id: newId('ecr'),
    journalId: journal?.id || null,
    journalCode: journal?.code || 'ACH',
    journalLibelle: journal?.libelle || 'Achats',
    date,
    piece,
    libelle,
    source: 'immobilisation-acquisition',
    sourceId: fiche.id,
    tiersLibelle: tiers,
    lignes,
    totalDebit: 0,
    totalCredit: 0,
  });
  return ecriture;
}

/** Écriture de dotation : D 681 / C 281. */
export function buildEcritureAmortissement(compta, fiche, periodeYm, montant) {
  const m = round2(montant);
  if (m <= 0) return null;
  const journal = journalParCode(compta, 'OD');
  const libelle = `Amort. ${String(fiche.libelle || '').trim()} — ${periodeYm}`;
  const piece = `AMO-${periodeYm.replace('-', '')}-${String(fiche.id).slice(-6)}`;
  const lastDay = dateFinMois(periodeYm);
  const compteDot = comptePlan(compta, fiche.compteDotation);
  const compteAmort = comptePlan(compta, fiche.compteAmort);

  const ecriture = recalcEcritureDraft({
    id: newId('ecr'),
    journalId: journal?.id || null,
    journalCode: journal?.code || 'OD',
    journalLibelle: journal?.libelle || 'Opérations diverses',
    date: lastDay,
    piece,
    libelle,
    source: 'immobilisation-amortissement',
    sourceId: fiche.id,
    sourcePeriode: periodeYm,
    lignes: [
      { compteNumero: compteDot, libelle, debit: m, credit: 0 },
      { compteNumero: compteAmort, libelle, debit: 0, credit: m },
    ],
    totalDebit: 0,
    totalCredit: 0,
  });
  return ecriture;
}

function dateFinMois(periodeYm) {
  const [ys, ms] = String(periodeYm || '').split('-');
  const y = parseInt(ys, 10);
  const m = parseInt(ms, 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return todayYmdLocal();
  const d = new Date(y, m, 0).getDate();
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function genererEcritureAcquisition(compta, ficheId) {
  let next = JSON.parse(JSON.stringify(compta || {}));
  ensureImmobilisationsArray(next);
  const idx = next.immobilisations.findIndex((f) => f.id === ficheId);
  if (idx < 0) return { ok: false, error: 'Fiche introuvable' };
  const fiche = next.immobilisations[idx];
  if (fiche.saisieAcquisitionId || fiche.ecritureAcquisitionId) {
    return { ok: false, error: 'Écriture d\'acquisition déjà générée' };
  }
  const v = validerFicheImmobilisation(next, fiche);
  if (!v.ok) return { ok: false, errors: v.errors };

  const ecriture = buildEcritureAcquisition(next, fiche);
  const r = ajouterSaisieEcritureBrouillard(next, ecriture, {
    origin: 'immobilisation-acquisition',
    libelleResume: `Acquisition — ${fiche.libelle}`,
  });
  if (!r.ok) return { ok: false, error: r.message || 'Écriture impossible' };

  next = r.compta;
  const idxAfter = next.immobilisations.findIndex((f) => f.id === ficheId);
  next.immobilisations[idxAfter] = {
    ...next.immobilisations[idxAfter],
    saisieAcquisitionId: r.saisieId,
  };
  normalizeSaisieImmobilisations(next);
  return { ok: true, compta: next, saisieId: r.saisieId };
}

function dotationDejaGeneree(fiche, periodeYm) {
  return (fiche.dotations || []).some(
    (d) => d.periodeYm === periodeYm && d.saisieEcritureId,
  );
}

export function genererDotationsMois(compta, periodeYm) {
  const ym = String(periodeYm || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) {
    return { ok: false, error: 'Période invalide (AAAA-MM)' };
  }
  let next = JSON.parse(JSON.stringify(compta || {}));
  ensureImmobilisationsArray(next);
  let created = 0;
  let skipped = 0;
  const errors = [];

  for (let i = 0; i < next.immobilisations.length; i += 1) {
    const fiche = next.immobilisations[i];
    if (fiche.statut === IMMO_STATUT.SORTI) continue;
    if (!immoAmortissable(fiche)) continue;
    if (!fiche.ecritureAcquisitionId && fiche.statut !== IMMO_STATUT.ACTIF) {
      if (!fiche.saisieAcquisitionId) continue;
    }
    if (dotationDejaGeneree(fiche, ym)) {
      skipped += 1;
      continue;
    }
    const montant = dotationPlanPourPeriode(fiche, ym);
    if (montant <= 0) continue;
    const ecriture = buildEcritureAmortissement(next, fiche, ym, montant);
    if (!ecriture) continue;
    const r = ajouterSaisieEcritureBrouillard(next, ecriture, {
      origin: 'immobilisation-amortissement',
      libelleResume: `Amort. ${ym} — ${fiche.libelle}`,
    });
    if (!r.ok) {
      errors.push(`${fiche.libelle}: ${r.message}`);
      continue;
    }
    next = r.compta;
    const ficheIdx = next.immobilisations.findIndex((f) => f.id === fiche.id);
    if (ficheIdx < 0) continue;
    const current = next.immobilisations[ficheIdx];
    const dotations = [...(current.dotations || [])];
    dotations.push({
      periodeYm: ym,
      montant,
      saisieEcritureId: r.saisieId,
      ecritureId: null,
      statut: 'brouillard',
    });
    next.immobilisations[ficheIdx] = { ...current, dotations };
    created += 1;
  }

  normalizeSaisieImmobilisations(next);
  return { ok: true, compta: next, created, skipped, errors };
}

function soldesComptabilite(compta) {
  const plan = compta?.planComptable || [];
  const mouvements = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  const map = new Map();
  for (const m of mouvements) {
    const raw = normalizeNumeroCompte(m.compteNumero) || String(m.compteNumero ?? '').trim();
    if (!raw) continue;
    const numero = numeroCompteCanonique(plan, raw) || raw;
    if (!map.has(numero)) map.set(numero, { debit: 0, credit: 0 });
    const row = map.get(numero);
    row.debit = round2(row.debit + (m.debit || 0));
    row.credit = round2(row.credit + (m.credit || 0));
  }
  const soldes = new Map();
  for (const [numero, agg] of map) {
    soldes.set(numero, round2(agg.debit - agg.credit));
  }
  return soldes;
}

function soldeCompte(soldes, compta, compte) {
  const plan = compta?.planComptable || [];
  const canon = numeroCompteCanonique(plan, formatNumeroComptePcg(compte)) || formatNumeroComptePcg(compte);
  for (const [num, solde] of soldes) {
    if (numerosCompteEgaux(num, canon)) return solde;
  }
  return 0;
}

/** Synthèse module par fiche active. */
export function syntheseModuleImmobilisations(compta) {
  ensureImmobilisationsArray(compta);
  const fiches = (compta.immobilisations || []).filter((f) => f.statut !== IMMO_STATUT.SORTI);
  return fiches.map((f) => {
    const brut = parseMontant(f.valeurOrigine);
    const cumulModule = cumulAmortissementFiche(f);
    const vnc = round2(brut - cumulModule);
    const dotationsComptabilisees = (f.dotations || [])
      .filter((d) => d.statut === 'comptabilise')
      .reduce((s, d) => round2(s + (d.montant || 0)), 0);
    return {
      ficheId: f.id,
      libelle: f.libelle,
      compteImmo: f.compteImmo,
      compteAmort: f.compteAmort,
      brut,
      cumulModule,
      cumulDotationsComptabilisees: dotationsComptabilisees,
      vnc,
      statut: f.statut,
    };
  });
}

/**
 * Écarts entre soldes comptables et module (par compte immo / amort / dotations).
 * @returns {{ lignes: object[], totaux: object }}
 */
export function calculerEcartsImmobilisations(compta) {
  const synthese = syntheseModuleImmobilisations(compta);
  const soldes = soldesComptabilite(compta);

  const byImmo = new Map();
  const byAmort = new Map();
  let totalDotationsModule = 0;

  for (const s of synthese) {
    const ci = formatNumeroComptePcg(s.compteImmo);
    const ca = formatNumeroComptePcg(s.compteAmort);
    if (ci) {
      if (!byImmo.has(ci)) byImmo.set(ci, { module: 0, libelles: [] });
      const row = byImmo.get(ci);
      row.module = round2(row.module + s.brut);
      row.libelles.push(s.libelle);
    }
    if (ca) {
      if (!byAmort.has(ca)) byAmort.set(ca, { module: 0, libelles: [] });
      const row = byAmort.get(ca);
      row.module = round2(row.module + s.cumulModule);
      row.libelles.push(s.libelle);
    }
    totalDotationsModule = round2(totalDotationsModule + s.cumulDotationsComptabilisees);
  }

  const lignes = [];

  for (const [compte, agg] of byImmo) {
    const comptaSolde = soldeCompte(soldes, compta, compte);
    lignes.push({
      type: 'immobilisation',
      compte,
      libelle: `Immobilisations — ${agg.libelles.slice(0, 2).join(', ')}${agg.libelles.length > 2 ? '…' : ''}`,
      module: agg.module,
      compta: comptaSolde,
      ecart: round2(agg.module - comptaSolde),
    });
  }

  for (const [compte, agg] of byAmort) {
    const comptaSolde = soldeCompte(soldes, compta, compte);
    const comptaAmort = round2(-comptaSolde);
    lignes.push({
      type: 'amortissement',
      compte,
      libelle: `Amortissements — ${agg.libelles.slice(0, 2).join(', ')}${agg.libelles.length > 2 ? '…' : ''}`,
      module: agg.module,
      compta: comptaAmort,
      ecart: round2(agg.module - comptaAmort),
    });
  }

  let totalDotationsCompta = 0;
  for (const [compte, solde] of soldes) {
    if (String(compte).startsWith('681')) {
      totalDotationsCompta = round2(totalDotationsCompta + solde);
    }
  }

  lignes.push({
    type: 'dotation',
    compte: '681…',
    libelle: 'Dotations aux amortissements (exercice)',
    module: totalDotationsModule,
    compta: totalDotationsCompta,
    ecart: round2(totalDotationsModule - totalDotationsCompta),
  });

  lignes.sort((a, b) => String(a.compte).localeCompare(String(b.compte), 'fr'));

  const totaux = {
    ecartImmo: round2(lignes.filter((l) => l.type === 'immobilisation').reduce((s, l) => s + Math.abs(l.ecart), 0)),
    ecartAmort: round2(lignes.filter((l) => l.type === 'amortissement').reduce((s, l) => s + Math.abs(l.ecart), 0)),
    ecartDotation: round2(
      Math.abs(lignes.find((l) => l.type === 'dotation')?.ecart || 0),
    ),
  };

  return { lignes, totaux, synthese };
}

/** Plan global : toutes fiches × périodes. */
export function planAmortissementGlobal(compta) {
  ensureImmobilisationsArray(compta);
  const rows = [];
  for (const f of compta.immobilisations || []) {
    if (f.statut === IMMO_STATUT.SORTI || !immoAmortissable(f)) continue;
    const plan = calculerPlanAmortissement(f);
    for (const p of plan) {
      const posted = (f.dotations || []).find((d) => d.periodeYm === p.periodeYm);
      rows.push({
        ficheId: f.id,
        libelle: f.libelle,
        periodeYm: p.periodeYm,
        montant: p.montant,
        cumul: p.cumul,
        statutDotation: posted?.statut || 'prevu',
        saisieEcritureId: posted?.saisieEcritureId || null,
      });
    }
  }
  rows.sort((a, b) => {
    const d = a.periodeYm.localeCompare(b.periodeYm);
    if (d !== 0) return d;
    return String(a.libelle).localeCompare(String(b.libelle), 'fr');
  });
  return rows;
}

/**
 * Plan global agrégé par année calendaire et par fiche (somme des dotations mensuelles).
 * @returns {{ ficheId: string, libelle: string, annee: string, montant: number, cumulFinAnnee: number, nbMois: number }[]}
 */
export function planAmortissementGlobalParAnnee(compta) {
  const mensuel = planAmortissementGlobal(compta);
  const map = new Map();
  for (const r of mensuel) {
    const annee = String(r.periodeYm || '').slice(0, 4);
    if (!annee) continue;
    const key = `${r.ficheId}\0${annee}`;
    let row = map.get(key);
    if (!row) {
      row = {
        ficheId: r.ficheId,
        libelle: r.libelle,
        annee,
        montant: 0,
        cumulFinAnnee: 0,
        nbMois: 0,
      };
      map.set(key, row);
    }
    row.montant = round2(row.montant + r.montant);
    row.cumulFinAnnee = r.cumul;
    row.nbMois += 1;
  }
  const rows = [...map.values()];
  rows.sort((a, b) => {
    const d = a.annee.localeCompare(b.annee);
    if (d !== 0) return d;
    return String(a.libelle).localeCompare(String(b.libelle), 'fr');
  });
  return rows;
}

/**
 * Lignes détail + sous-totaux par année pour l'affichage du plan global.
 * @param {{ annee: string, montant: number }[]} lignesParAnnee
 */
export function groupPlanAmortissementParAnnee(lignesParAnnee) {
  const out = [];
  let lastAnnee = null;
  let sumAnnee = 0;
  for (const r of lignesParAnnee || []) {
    if (lastAnnee !== null && r.annee !== lastAnnee) {
      out.push({ kind: 'subtotal', annee: lastAnnee, montant: sumAnnee });
      sumAnnee = 0;
    }
    lastAnnee = r.annee;
    sumAnnee = round2(sumAnnee + r.montant);
    out.push({ kind: 'ligne', ...r });
  }
  if (lastAnnee !== null) {
    out.push({ kind: 'subtotal', annee: lastAnnee, montant: sumAnnee });
  }
  return out;
}
