/**
 * Saisies périodiques (loyer, assurances, abonnements…) → lignes achats en brouillard.
 */
import { newId, round2 } from './comptabiliteTypes.js';
import {
  ensureCompteChargeInPlan,
  newLigneAchatVide,
  SAISIE_ACHAT_STATUT,
} from './comptabiliteEngine.js';
import { ymdNormalize, todayYmdLocal } from './saisieDateFr.js';

export const SAISIE_PERIODICITE = {
  MENSUEL: 'mensuel',
  TRIMESTRIEL: 'trimestriel',
  SEMESTRIEL: 'semestriel',
  ANNUEL: 'annuel',
};

export const SAISIE_PERIODICITE_OPTIONS = [
  { id: SAISIE_PERIODICITE.MENSUEL, label: 'Mensuel' },
  { id: SAISIE_PERIODICITE.TRIMESTRIEL, label: 'Trimestriel' },
  { id: SAISIE_PERIODICITE.SEMESTRIEL, label: 'Semestriel' },
  { id: SAISIE_PERIODICITE.ANNUEL, label: 'Annuel' },
];

/** Cas métier courants — compteChargeHint = préfixe PCG suggéré (classe 6). */
export const SAISIE_PERIODIQUE_TYPES = [
  { id: 'loyer', label: 'Loyer / bail professionnel', compteChargeHint: '613' },
  { id: 'assurance', label: 'Assurances', compteChargeHint: '616' },
  { id: 'abonnement', label: 'Abonnements & télécom', compteChargeHint: '626' },
  { id: 'entretien', label: 'Entretien & réparations', compteChargeHint: '615' },
  { id: 'honoraires', label: 'Honoraires', compteChargeHint: '622' },
  { id: 'leasing', label: 'Crédit-bail / leasing', compteChargeHint: '612' },
  { id: 'energie', label: 'Eau, énergie, fluides', compteChargeHint: '606' },
  { id: 'taxe', label: 'Taxes & redevances', compteChargeHint: '635' },
  { id: 'salaire_charge', label: 'Charges sociales / personnel', compteChargeHint: '64' },
  { id: 'autre', label: 'Autre charge (préciser le compte)', compteChargeHint: '6' },
];

const MOIS_STEP = {
  [SAISIE_PERIODICITE.MENSUEL]: 1,
  [SAISIE_PERIODICITE.TRIMESTRIEL]: 3,
  [SAISIE_PERIODICITE.SEMESTRIEL]: 6,
  [SAISIE_PERIODICITE.ANNUEL]: 12,
};

export function libelleTypePeriodique(typeId) {
  return SAISIE_PERIODIQUE_TYPES.find((t) => t.id === typeId)?.label || 'Charge périodique';
}

export function compteChargeHintPourType(typeId) {
  return SAISIE_PERIODIQUE_TYPES.find((t) => t.id === typeId)?.compteChargeHint || '6';
}

export function ensureSaisiePeriodiquesArray(compta) {
  if (!compta) return compta;
  if (!Array.isArray(compta.saisiePeriodiques)) compta.saisiePeriodiques = [];
  return compta;
}

export function normalizeSaisiePeriodiques(compta) {
  if (!compta) return compta;
  ensureSaisiePeriodiquesArray(compta);
  compta.saisiePeriodiques = (compta.saisiePeriodiques || []).map((p) => {
    if (!p || typeof p !== 'object') return p;
    const typeId = SAISIE_PERIODIQUE_TYPES.some((t) => t.id === p.typeId) ? p.typeId : 'autre';
    const periodicite = MOIS_STEP[p.periodicite] ? p.periodicite : SAISIE_PERIODICITE.MENSUEL;
    const jour = Math.min(28, Math.max(1, parseInt(String(p.jourDuMois ?? 1), 10) || 1));
    return {
      ...p,
      typeId,
      periodicite,
      jourDuMois: jour,
      dateDebut: ymdNormalize(p.dateDebut) || '',
      dateFin: ymdNormalize(p.dateFin) || '',
      compteCharge: String(p.compteCharge || '').trim(),
      libelle: String(p.libelle || '').trim(),
      fournisseur: String(p.fournisseur || '').trim(),
      montantTtc: p.montantTtc ?? '',
      refPiece: String(p.refPiece || '').trim(),
    };
  });
  return compta;
}

export function newSaisiePeriodiqueVide(codesTva, typeId = 'loyer') {
  const defaultTva =
    (codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (codesTva || []).find((c) => c.actif !== false);
  const y = todayYmdLocal().slice(0, 4);
  return {
    id: newId('per'),
    typeId: SAISIE_PERIODIQUE_TYPES.some((t) => t.id === typeId) ? typeId : 'loyer',
    libelle: '',
    compteCharge: '',
    fournisseur: '',
    dateDebut: `${y}-01-01`,
    dateFin: `${y}-12-31`,
    periodicite: SAISIE_PERIODICITE.MENSUEL,
    jourDuMois: 1,
    montantTtc: '',
    codeTvaId: defaultTva?.id || null,
    refPiece: '',
  };
}

function lastDayOfMonth(y, m) {
  return new Date(y, m, 0).getDate();
}

/** Applique le jour d’échéance (1–28) sur une période YYYY-MM. */
export function dateEcheancePourPeriode(periodeYm, jourDuMois) {
  const [ys, ms] = String(periodeYm || '').split('-');
  const y = parseInt(ys, 10);
  const m = parseInt(ms, 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return '';
  const j = Math.min(28, Math.max(1, parseInt(String(jourDuMois ?? 1), 10) || 1));
  const d = Math.min(j, lastDayOfMonth(y, m));
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function addMonthsToYm(ym, deltaMonths) {
  const [ys, ms] = String(ym || '').split('-');
  let y = parseInt(ys, 10);
  let m = parseInt(ms, 10) - 1 + deltaMonths;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

/**
 * Liste les échéances entre date début et fin (incluses).
 * @returns {{ periodeYm: string, dateFacture: string }[]}
 */
export function listerEcheancesPeriodique(periodique) {
  const deb = ymdNormalize(periodique?.dateDebut);
  const fin = ymdNormalize(periodique?.dateFin);
  if (!deb || !fin || deb > fin) return [];
  const step = MOIS_STEP[periodique.periodicite] || 1;
  const jour = periodique.jourDuMois ?? 1;
  const out = [];
  let ym = deb.slice(0, 7);
  const finYm = fin.slice(0, 7);
  while (ym <= finYm) {
    const dateFacture = dateEcheancePourPeriode(ym, jour);
    if (dateFacture && dateFacture >= deb && dateFacture <= fin) {
      out.push({ periodeYm: ym, dateFacture });
    }
    ym = addMonthsToYm(ym, step);
  }
  return out;
}

/**
 * @returns {{ ok: boolean, errors: string[], compteCharge?: string }}
 */
export function validerSaisiePeriodique(compta, periodique) {
  const errors = [];
  const draft = JSON.parse(JSON.stringify(compta || {}));
  ensureSaisiePeriodiquesArray(draft);
  const p = { ...periodique };
  if (!p.typeId) errors.push('Type de charge requis');
  const deb = ymdNormalize(p.dateDebut);
  const fin = ymdNormalize(p.dateFin);
  if (!deb) errors.push('Date de début requise');
  if (!fin) errors.push('Date de fin requise');
  if (deb && fin && deb > fin) errors.push('La date de fin doit être après la date de début');
  if (!MOIS_STEP[p.periodicite]) errors.push('Périodicité invalide');
  const cp = String(p.compteCharge || '').trim();
  if (!cp) errors.push('Compte de charge (plan PCG) requis');
  else if (!cp.startsWith('6')) errors.push('Le compte de charge doit être en classe 6');
  if (!p.codeTvaId) errors.push('Code TVA requis');
  const mt = round2(parseFloat(String(p.montantTtc).replace(',', '.')) || 0);
  if (mt <= 0) errors.push('Montant TTC requis');
  const fournisseur = String(p.fournisseur || '').trim();
  if (!fournisseur) errors.push('Libellé tiers / fournisseur requis');
  if (errors.length) return { ok: false, errors };
  const cpRes = ensureCompteChargeInPlan(
    draft,
    cp,
    p.libelle || libelleTypePeriodique(p.typeId),
  );
  if (!cpRes.ok) return { ok: false, errors: [cpRes.message || 'Compte de charge invalide'] };
  return { ok: true, errors: [], compteCharge: cpRes.compte.numero };
}

export function ajouterSaisiePeriodique(compta, partial = {}) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureSaisiePeriodiquesArray(next);
  const row = {
    ...newSaisiePeriodiqueVide(next.codesTva, partial.typeId),
    ...partial,
    id: newId('per'),
  };
  next.saisiePeriodiques.push(row);
  normalizeSaisiePeriodiques(next);
  return next;
}

export function mettreAJourSaisiePeriodique(compta, periodiqueId, patch) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureSaisiePeriodiquesArray(next);
  const idx = next.saisiePeriodiques.findIndex((p) => p.id === periodiqueId);
  if (idx < 0) return { ok: false, error: 'Contrat périodique introuvable' };
  next.saisiePeriodiques[idx] = { ...next.saisiePeriodiques[idx], ...patch };
  normalizeSaisiePeriodiques(next);
  return { ok: true, compta: next };
}

export function supprimerSaisiePeriodique(compta, periodiqueId, { retirerLignesAchats = true } = {}) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureSaisiePeriodiquesArray(next);
  const before = next.saisiePeriodiques.length;
  next.saisiePeriodiques = next.saisiePeriodiques.filter((p) => p.id !== periodiqueId);
  if (next.saisiePeriodiques.length === before) {
    return { ok: false, error: 'Contrat périodique introuvable' };
  }
  if (retirerLignesAchats) {
    next.saisieAchats = (next.saisieAchats || []).filter((l) => {
      if (l.periodiqueId !== periodiqueId) return true;
      return l.statut !== SAISIE_ACHAT_STATUT.BROUILLARD;
    });
  }
  return { ok: true, compta: next };
}

/**
 * Génère les lignes achats en brouillard pour chaque échéance non encore créée.
 */
export function deployerPeriodiqueVersAchats(compta, periodiqueId) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureSaisiePeriodiquesArray(next);
  const idx = next.saisiePeriodiques.findIndex((p) => p.id === periodiqueId);
  if (idx < 0) return { ok: false, error: 'Contrat périodique introuvable' };
  const periodique = next.saisiePeriodiques[idx];
  const v = validerSaisiePeriodique(next, periodique);
  if (!v.ok) return { ok: false, errors: v.errors };

  const echeances = listerEcheancesPeriodique(periodique);
  if (!echeances.length) {
    return { ok: false, error: 'Aucune échéance sur la période (vérifiez les dates)' };
  }

  let created = 0;
  let skipped = 0;
  const libelleBase = String(periodique.libelle || '').trim() || libelleTypePeriodique(periodique.typeId);
  const ref = String(periodique.refPiece || periodique.typeId || 'PER').toUpperCase();

  for (const ech of echeances) {
    const exists = (next.saisieAchats || []).some(
      (l) => l.periodiqueId === periodiqueId && l.periodeYm === ech.periodeYm,
    );
    if (exists) {
      skipped += 1;
      continue;
    }
    const ligne = newLigneAchatVide(next.parametres, next.codesTva);
    ligne.periodiqueId = periodiqueId;
    ligne.periodeYm = ech.periodeYm;
    ligne.dateFacture = ech.dateFacture;
    ligne.fournisseur = periodique.fournisseur;
    ligne.numeroFacture = `${ref}-${ech.periodeYm}`;
    ligne.ttc = periodique.montantTtc;
    ligne.codeTvaId = periodique.codeTvaId;
    ligne.compteCharge = v.compteCharge;
    ligne.libelle = libelleBase;
    ligne.statut = SAISIE_ACHAT_STATUT.BROUILLARD;
    if (!Array.isArray(next.saisieAchats)) next.saisieAchats = [];
    next.saisieAchats.push(ligne);
    created += 1;
  }

  return {
    ok: true,
    compta: next,
    created,
    skipped,
    total: echeances.length,
  };
}

/** Compte de charge suggéré depuis le plan pour un type donné. */
export function suggererCompteChargePeriodique(compta, typeId) {
  const hint = compteChargeHintPourType(typeId);
  const plan = compta?.planComptable || [];
  const hit = plan.find(
    (c) => c.actif !== false && String(c.numero).startsWith(hint),
  );
  return hit?.numero || hint;
}
