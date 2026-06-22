/**
 * Emprunts — fiches, tableau d'amortissement, écritures et écarts compta / module.
 */
import { newId, round2 } from './comptabiliteTypes.js';
import {
  ajouterSaisieEcritureBrouillard,
  SAISIE_ECRITURE_STATUT,
  flattenMouvements,
} from './comptabiliteEngine.js';
import { recalcEcritureDraft } from './saisieEcritureManuelle.js';
import { ymdNormalize, todayYmdLocal } from './saisieDateFr.js';
import {
  formatNumeroComptePcg,
  normalizeNumeroCompte,
  numeroCompteCanonique,
  numerosCompteEgaux,
} from './pcgDefaults.js';

export const EMPRUNT_STATUT = {
  BROUILLARD: 'brouillard',
  ACTIF: 'actif',
  SOLDE: 'solde',
};

export const EMPRUNT_TYPE = {
  CREDIT_BANCAIRE: 'credit_bancaire',
  OBLIGATAIRE: 'obligataire',
  PARTICIPATIF: 'participatif',
  AUTRE: 'autre',
};

export const EMPRUNT_TYPE_OPTIONS = [
  { id: EMPRUNT_TYPE.CREDIT_BANCAIRE, label: 'Crédit bancaire (164…)', compteHint: '164' },
  { id: EMPRUNT_TYPE.OBLIGATAIRE, label: 'Emprunt obligataire (161…)', compteHint: '161' },
  { id: EMPRUNT_TYPE.PARTICIPATIF, label: 'Emprunt participatif (1682…)', compteHint: '1682' },
  { id: EMPRUNT_TYPE.AUTRE, label: 'Autre emprunt (1681…)', compteHint: '1681' },
];

/** Modes de remboursement — tous les cas courants. */
export const EMPRUNT_MODE = {
  MENSUALITES_CONSTANTES: 'mensualites_constantes',
  CAPITAL_CONSTANT: 'capital_constant',
  IN_FINE: 'in_fine',
  DIFFERE_TOTAL: 'differe_total',
  DIFFERE_PARTIEL: 'differe_partiel',
};

export const EMPRUNT_MODE_OPTIONS = [
  { id: EMPRUNT_MODE.MENSUALITES_CONSTANTES, label: 'Mensualités constantes (annuités)' },
  { id: EMPRUNT_MODE.CAPITAL_CONSTANT, label: 'Amortissement constant du capital' },
  { id: EMPRUNT_MODE.IN_FINE, label: 'In fine (intérêts puis capital)' },
  { id: EMPRUNT_MODE.DIFFERE_TOTAL, label: 'Différé total (intérêts capitalisés)' },
  { id: EMPRUNT_MODE.DIFFERE_PARTIEL, label: 'Différé partiel (intérêts seuls)' },
];

export const EMPRUNT_PERIODICITE = {
  MENSUEL: 'mensuel',
  TRIMESTRIEL: 'trimestriel',
  SEMESTRIEL: 'semestriel',
  ANNUEL: 'annuel',
};

export const EMPRUNT_PERIODICITE_OPTIONS = [
  { id: EMPRUNT_PERIODICITE.MENSUEL, label: 'Mensuel' },
  { id: EMPRUNT_PERIODICITE.TRIMESTRIEL, label: 'Trimestriel' },
  { id: EMPRUNT_PERIODICITE.SEMESTRIEL, label: 'Semestriel' },
  { id: EMPRUNT_PERIODICITE.ANNUEL, label: 'Annuel' },
];

const MOIS_STEP = {
  [EMPRUNT_PERIODICITE.MENSUEL]: 1,
  [EMPRUNT_PERIODICITE.TRIMESTRIEL]: 3,
  [EMPRUNT_PERIODICITE.SEMESTRIEL]: 6,
  [EMPRUNT_PERIODICITE.ANNUEL]: 12,
};

function parseMontant(raw) {
  return round2(parseFloat(String(raw ?? '').replace(',', '.')) || 0);
}

function addMonthsYm(ym, delta) {
  const [ys, ms] = String(ym || '').split('-');
  let y = parseInt(ys, 10);
  let m = parseInt(ms, 10) - 1 + delta;
  y += Math.floor(m / 12);
  m = ((m % 12) + 12) % 12;
  return `${y}-${String(m + 1).padStart(2, '0')}`;
}

function lastDayOfMonth(y, m) {
  return new Date(y, m, 0).getDate();
}

function dateEcheance(periodeYm, jour) {
  const [ys, ms] = String(periodeYm || '').split('-');
  const y = parseInt(ys, 10);
  const m = parseInt(ms, 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return '';
  const j = Math.min(28, Math.max(1, parseInt(String(jour ?? 1), 10) || 1));
  const d = Math.min(j, lastDayOfMonth(y, m));
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function ymFromYmd(ymd) {
  const d = ymdNormalize(ymd);
  return d ? d.slice(0, 7) : '';
}

function stepMois(fiche) {
  return MOIS_STEP[fiche.periodicite] || 1;
}

function nbPeriodes(fiche) {
  const step = stepMois(fiche);
  const duree = Math.max(1, parseInt(String(fiche.dureeMois ?? 12), 10) || 12);
  return Math.max(1, Math.ceil(duree / step));
}

function tauxParPeriode(fiche) {
  const taux = parseFloat(String(fiche.tauxAnnuel ?? 0).replace(',', '.')) || 0;
  const step = stepMois(fiche);
  return (taux / 100) * (step / 12);
}

function mensualiteConstante(capital, tauxPeriode, nbPeriodesRestantes) {
  const P = round2(capital);
  const r = tauxPeriode;
  const n = nbPeriodesRestantes;
  if (P <= 0 || n <= 0) return 0;
  if (r <= 0) return round2(P / n);
  const fact = (1 + r) ** n;
  return round2((P * r * fact) / (fact - 1));
}

export function libelleTypeEmprunt(typeId) {
  return EMPRUNT_TYPE_OPTIONS.find((t) => t.id === typeId)?.label || 'Emprunt';
}

export function libelleModeEmprunt(modeId) {
  return EMPRUNT_MODE_OPTIONS.find((m) => m.id === modeId)?.label || 'Remboursement';
}

export function ensureEmpruntsArray(compta) {
  if (!compta) return compta;
  if (!Array.isArray(compta.emprunts)) compta.emprunts = [];
  return compta;
}

export function suggererCompteEmprunt(compta, typeId) {
  const hint = EMPRUNT_TYPE_OPTIONS.find((t) => t.id === typeId)?.compteHint || '164';
  const plan = compta?.planComptable || [];
  const hit = plan.find((c) => c.actif !== false && String(c.numero).startsWith(hint));
  return hit?.numero || hint;
}

export function newFicheEmpruntVide(typeId = EMPRUNT_TYPE.CREDIT_BANCAIRE) {
  const y = todayYmdLocal();
  return {
    id: newId('emp'),
    numeroInterne: '',
    typeId: EMPRUNT_TYPE_OPTIONS.some((t) => t.id === typeId) ? typeId : EMPRUNT_TYPE.CREDIT_BANCAIRE,
    libelle: '',
    organisme: '',
    montantEmprunte: '',
    tauxAnnuel: '',
    dureeMois: 60,
    differeMois: 0,
    modeRemboursement: EMPRUNT_MODE.MENSUALITES_CONSTANTES,
    periodicite: EMPRUNT_PERIODICITE.MENSUEL,
    jourEcheance: 5,
    dateDeblocage: y,
    datePremiereEcheance: y.slice(0, 8) + '05',
    compteEmprunt: '',
    compteInterets: '661160',
    compteBanque: '',
    compteFrais: '627200',
    montantFrais: 0,
    compteAssurance: '616000',
    montantAssurancePeriode: 0,
    assuranceSeparee: false,
    pieceReference: '',
    deblocageDejaComptabilise: false,
    statut: EMPRUNT_STATUT.BROUILLARD,
    saisieDeblocageId: null,
    ecritureDeblocageId: null,
    echeances: [],
    createdAt: new Date().toISOString(),
  };
}

function mergeEcheanceStatut(existing, calc) {
  if (!existing) return { ...calc, statut: 'prevu', saisieEcritureId: null, ecritureId: null };
  return {
    ...calc,
    statut: existing.statut || 'prevu',
    saisieEcritureId: existing.saisieEcritureId || null,
    ecritureId: existing.ecritureId || null,
  };
}

/**
 * Calcule le tableau d'amortissement complet selon le mode.
 * @returns {object[]}
 */
export function calculerTableauEmprunt(fiche) {
  const P0 = parseMontant(fiche.montantEmprunte);
  if (P0 <= 0) return [];

  const mode = fiche.modeRemboursement || EMPRUNT_MODE.MENSUALITES_CONSTANTES;
  const r = tauxParPeriode(fiche);
  const n = nbPeriodes(fiche);
  const differe = Math.max(0, parseInt(String(fiche.differeMois ?? 0), 10) || 0);
  const differePeriodes = Math.min(n, Math.ceil(differe / stepMois(fiche)));
  const assurance = fiche.assuranceSeparee ? parseMontant(fiche.montantAssurancePeriode) : 0;

  const startYm =
    ymFromYmd(fiche.datePremiereEcheance) || ymFromYmd(fiche.dateDeblocage) || todayYmdLocal().slice(0, 7);
  const jour = fiche.jourEcheance ?? 5;

  const rows = [];
  let capital = P0;
  let numero = 0;

  const pushRow = (partial) => {
    numero += 1;
    const periodeYm = partial.periodeYm;
    rows.push({
      numero,
      periodeYm,
      dateEcheance: dateEcheance(periodeYm, jour),
      capitalDebut: round2(partial.capitalDebut),
      interets: round2(partial.interets),
      capitalRembourse: round2(partial.capitalRembourse),
      assurance: round2(partial.assurance ?? assurance),
      mensualite: round2(partial.mensualite),
      capitalFin: round2(partial.capitalFin),
      typeLigne: partial.typeLigne || 'echeance',
    });
  };

  if (mode === EMPRUNT_MODE.IN_FINE) {
    for (let i = 0; i < n; i += 1) {
      const ym = addMonthsYm(startYm, i * stepMois(fiche));
      const interets = round2(capital * r);
      const isLast = i === n - 1;
      const capitalRep = isLast ? capital : 0;
      const mens = round2(interets + capitalRep + (isLast ? 0 : 0) + (fiche.assuranceSeparee ? 0 : assurance));
      const mensTot = round2(interets + capitalRep + assurance);
      pushRow({
        periodeYm: ym,
        capitalDebut: capital,
        interets,
        capitalRembourse: capitalRep,
        assurance,
        mensualite: mensTot,
        capitalFin: round2(capital - capitalRep),
        typeLigne: isLast ? 'in_fine_capital' : 'in_fine_interets',
      });
      capital = round2(capital - capitalRep);
    }
    return rows;
  }

  if (mode === EMPRUNT_MODE.DIFFERE_TOTAL) {
    for (let i = 0; i < differePeriodes; i += 1) {
      const ym = addMonthsYm(startYm, i * stepMois(fiche));
      const interets = round2(capital * r);
      pushRow({
        periodeYm: ym,
        capitalDebut: capital,
        interets,
        capitalRembourse: 0,
        assurance: 0,
        mensualite: 0,
        capitalFin: round2(capital + interets),
        typeLigne: 'differe_capitalisation',
      });
      capital = round2(capital + interets);
    }
    const restantes = n - differePeriodes;
    const mens = mensualiteConstante(capital, r, restantes);
    for (let i = 0; i < restantes; i += 1) {
      const ym = addMonthsYm(startYm, (differePeriodes + i) * stepMois(fiche));
      const interets = round2(capital * r);
      let capitalRep = round2(mens - interets);
      if (i === restantes - 1) capitalRep = capital;
      const mensTot = round2(capitalRep + interets + assurance);
      pushRow({
        periodeYm: ym,
        capitalDebut: capital,
        interets,
        capitalRembourse: capitalRep,
        assurance,
        mensualite: mensTot,
        capitalFin: round2(capital - capitalRep),
        typeLigne: 'amortissement',
      });
      capital = round2(capital - capitalRep);
    }
    return rows;
  }

  if (mode === EMPRUNT_MODE.DIFFERE_PARTIEL) {
    for (let i = 0; i < differePeriodes; i += 1) {
      const ym = addMonthsYm(startYm, i * stepMois(fiche));
      const interets = round2(capital * r);
      pushRow({
        periodeYm: ym,
        capitalDebut: capital,
        interets,
        capitalRembourse: 0,
        assurance,
        mensualite: round2(interets + assurance),
        capitalFin: capital,
        typeLigne: 'differe_interets',
      });
    }
    const restantes = n - differePeriodes;
    const mens = mensualiteConstante(capital, r, restantes);

    for (let i = 0; i < restantes; i += 1) {
      const ym = addMonthsYm(startYm, (differePeriodes + i) * stepMois(fiche));
      const interets = round2(capital * r);
      let capitalRep = round2((mens || 0) - interets);
      if (i === restantes - 1) capitalRep = capital;
      const mensTot = round2(capitalRep + interets + assurance);
      pushRow({
        periodeYm: ym,
        capitalDebut: capital,
        interets,
        capitalRembourse: capitalRep,
        assurance,
        mensualite: mensTot,
        capitalFin: round2(capital - capitalRep),
        typeLigne: 'amortissement',
      });
      capital = round2(capital - capitalRep);
    }
    return rows;
  }

  const capitalParPeriode =
    mode === EMPRUNT_MODE.CAPITAL_CONSTANT ? round2(P0 / n) : null;
  const mens =
    mode === EMPRUNT_MODE.MENSUALITES_CONSTANTES ? mensualiteConstante(P0, r, n) : null;

  for (let i = 0; i < n; i += 1) {
    const ym = addMonthsYm(startYm, i * stepMois(fiche));
    const interets = round2(capital * r);
    let capitalRep =
      mode === EMPRUNT_MODE.CAPITAL_CONSTANT
        ? capitalParPeriode
        : round2((mens || 0) - interets);
    if (i === n - 1) capitalRep = capital;
    const mensTot = round2(capitalRep + interets + assurance);
    pushRow({
      periodeYm: ym,
      capitalDebut: capital,
      interets,
      capitalRembourse: capitalRep,
      assurance,
      mensualite: mensTot,
      capitalFin: round2(capital - capitalRep),
      typeLigne: 'amortissement',
    });
    capital = round2(capital - capitalRep);
  }
  return rows;
}

export function capitalRestantDu(fiche) {
  const posted = (fiche.echeances || []).filter((e) => e.statut === 'comptabilise');
  if (posted.length) {
    const last = [...posted].sort((a, b) => a.numero - b.numero).pop();
    return round2(last.capitalFin ?? 0);
  }
  return parseMontant(fiche.montantEmprunte);
}

export function totalInteretsTableau(fiche) {
  return round2(calculerTableauEmprunt(fiche).reduce((s, e) => s + (e.interets || 0), 0));
}

export function normalizeSaisieEmprunts(compta) {
  if (!compta) return compta;
  ensureEmpruntsArray(compta);
  const compteBanqueDefault = formatNumeroComptePcg(compta?.parametres?.compteBanque || '512000');

  compta.emprunts = (compta.emprunts || []).map((f) => {
    if (!f || typeof f !== 'object') return f;
    const typeId = EMPRUNT_TYPE_OPTIONS.some((t) => t.id === f.typeId)
      ? f.typeId
      : EMPRUNT_TYPE.CREDIT_BANCAIRE;
    const modeRemboursement = EMPRUNT_MODE_OPTIONS.some((m) => m.id === f.modeRemboursement)
      ? f.modeRemboursement
      : EMPRUNT_MODE.MENSUALITES_CONSTANTES;
    const periodicite = MOIS_STEP[f.periodicite] ? f.periodicite : EMPRUNT_PERIODICITE.MENSUEL;

    let statut = f.statut || EMPRUNT_STATUT.BROUILLARD;
    let ecritureDeblocageId = f.ecritureDeblocageId || null;
    if (f.saisieDeblocageId) {
      const saisie = (compta.saisieEcritures || []).find((s) => s.id === f.saisieDeblocageId);
      if (saisie?.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE) {
        ecritureDeblocageId = saisie.ecritureId || ecritureDeblocageId;
        statut = EMPRUNT_STATUT.ACTIF;
      }
    }
    if (f.deblocageDejaComptabilise || ecritureDeblocageId) statut = EMPRUNT_STATUT.ACTIF;

    const echeances = Array.isArray(f.echeances)
      ? f.echeances.map((e) => {
          let statutEch = e.statut || 'prevu';
          let ecritureId = e.ecritureId || null;
          if (e.saisieEcritureId) {
            const saisie = (compta.saisieEcritures || []).find((s) => s.id === e.saisieEcritureId);
            if (saisie?.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE) {
              statutEch = 'comptabilise';
              ecritureId = saisie.ecritureId || ecritureId;
            } else if (saisie?.statut === SAISIE_ECRITURE_STATUT.BROUILLON) {
              statutEch = 'brouillon';
            } else if (saisie) {
              statutEch = 'brouillard';
            }
          }
          return {
            ...e,
            statut: statutEch,
            ecritureId,
            montant: round2(e.mensualite ?? e.montant),
          };
        })
      : [];

    const crd = capitalRestantDu({ ...f, echeances });
    if (statut === EMPRUNT_STATUT.ACTIF && crd <= 0.01 && echeances.some((e) => e.statut === 'comptabilise')) {
      statut = EMPRUNT_STATUT.SOLDE;
    }

    return {
      ...f,
      typeId,
      modeRemboursement,
      periodicite,
      dureeMois: Math.max(1, parseInt(String(f.dureeMois ?? 60), 10) || 60),
      differeMois: Math.max(0, parseInt(String(f.differeMois ?? 0), 10) || 0),
      jourEcheance: Math.min(28, Math.max(1, parseInt(String(f.jourEcheance ?? 5), 10) || 5)),
      dateDeblocage: ymdNormalize(f.dateDeblocage) || '',
      datePremiereEcheance: ymdNormalize(f.datePremiereEcheance) || '',
      compteEmprunt: formatNumeroComptePcg(f.compteEmprunt || suggererCompteEmprunt(compta, typeId)),
      compteInterets: formatNumeroComptePcg(f.compteInterets || '661160'),
      compteBanque: formatNumeroComptePcg(f.compteBanque || compteBanqueDefault),
      compteFrais: formatNumeroComptePcg(f.compteFrais || '627200'),
      compteAssurance: formatNumeroComptePcg(f.compteAssurance || '616000'),
      libelle: String(f.libelle || '').trim(),
      organisme: String(f.organisme || '').trim(),
      statut,
      ecritureDeblocageId,
      echeances,
    };
  });
  return compta;
}

export function validerFicheEmprunt(compta, fiche) {
  const errors = [];
  if (!String(fiche.libelle || '').trim()) errors.push('Libellé requis');
  if (!String(fiche.organisme || '').trim()) errors.push('Organisme prêteur requis');
  const montant = parseMontant(fiche.montantEmprunte);
  if (montant <= 0) errors.push('Montant emprunté requis');
  const taux = parseFloat(String(fiche.tauxAnnuel ?? '').replace(',', '.'));
  if (!Number.isFinite(taux) || taux < 0) errors.push('Taux annuel invalide');
  if (!fiche.dureeMois || fiche.dureeMois < 1) errors.push('Durée requise');
  const deb = ymdNormalize(fiche.dateDeblocage);
  const prem = ymdNormalize(fiche.datePremiereEcheance);
  if (!deb) errors.push('Date de déblocage requise');
  if (!prem) errors.push('Date première échéance requise');
  const ci = String(fiche.compteEmprunt || '').trim();
  if (!ci || !ci.startsWith('1')) errors.push('Compte emprunt (classe 1) requis');
  if (!String(fiche.compteInterets || '').startsWith('661')) {
    errors.push('Compte intérêts (661…) requis');
  }
  if (!String(fiche.compteBanque || '').startsWith('5')) {
    errors.push('Compte banque (512…) requis');
  }
  const differe = parseInt(String(fiche.differeMois ?? 0), 10) || 0;
  if (
    (fiche.modeRemboursement === EMPRUNT_MODE.DIFFERE_TOTAL ||
      fiche.modeRemboursement === EMPRUNT_MODE.DIFFERE_PARTIEL) &&
    differe <= 0
  ) {
    errors.push('Durée de différé requise pour ce mode');
  }
  if (errors.length) return { ok: false, errors };
  return { ok: true, errors: [] };
}

export function ajouterFicheEmprunt(compta, partial = {}) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureEmpruntsArray(next);
  const typeId = partial.typeId || EMPRUNT_TYPE.CREDIT_BANCAIRE;
  const row = {
    ...newFicheEmpruntVide(typeId),
    compteEmprunt: suggererCompteEmprunt(next, typeId),
    compteBanque: formatNumeroComptePcg(next.parametres?.compteBanque || '512000'),
    ...partial,
    id: newId('emp'),
  };
  next.emprunts.push(row);
  normalizeSaisieEmprunts(next);
  return next;
}

export function mettreAJourFicheEmprunt(compta, ficheId, patch) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureEmpruntsArray(next);
  const idx = next.emprunts.findIndex((f) => f.id === ficheId);
  if (idx < 0) return { ok: false, error: 'Fiche emprunt introuvable' };
  if (next.emprunts[idx].statut === EMPRUNT_STATUT.SOLDE) {
    return { ok: false, error: 'Emprunt soldé — non modifiable' };
  }
  next.emprunts[idx] = { ...next.emprunts[idx], ...patch };
  normalizeSaisieEmprunts(next);
  return { ok: true, compta: next };
}

export function supprimerFicheEmprunt(compta, ficheId) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureEmpruntsArray(next);
  const fiche = next.emprunts.find((f) => f.id === ficheId);
  if (!fiche) return { ok: false, error: 'Fiche emprunt introuvable' };
  if (fiche.ecritureDeblocageId || fiche.saisieDeblocageId) {
    return { ok: false, error: 'Déblocage comptabilisé — suppression impossible' };
  }
  if ((fiche.echeances || []).some((e) => e.saisieEcritureId)) {
    return { ok: false, error: 'Échéances générées — supprimez les écritures d\'abord' };
  }
  next.emprunts = next.emprunts.filter((f) => f.id !== ficheId);
  return { ok: true, compta: next };
}

/** Régénère le tableau en conservant les statuts des échéances déjà comptabilisées. */
export function regenererTableauEmprunt(compta, ficheId) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  ensureEmpruntsArray(next);
  const idx = next.emprunts.findIndex((f) => f.id === ficheId);
  if (idx < 0) return { ok: false, error: 'Fiche introuvable' };
  const fiche = next.emprunts[idx];
  const v = validerFicheEmprunt(next, fiche);
  if (!v.ok) return { ok: false, errors: v.errors };

  const calc = calculerTableauEmprunt(fiche);
  const existingByNum = new Map((fiche.echeances || []).map((e) => [e.numero, e]));
  const existingByYm = new Map((fiche.echeances || []).map((e) => [e.periodeYm, e]));

  const echeances = calc.map((row) => {
    const ex = existingByNum.get(row.numero) || existingByYm.get(row.periodeYm);
    return mergeEcheanceStatut(ex, row);
  });

  next.emprunts[idx] = { ...fiche, echeances };
  normalizeSaisieEmprunts(next);
  return { ok: true, compta: next, count: echeances.length };
}

function comptePlan(compta, num) {
  const plan = compta?.planComptable || [];
  const n = formatNumeroComptePcg(num);
  return numeroCompteCanonique(plan, n) || n;
}

function journalParCode(compta, code) {
  return (
    (compta?.journaux || []).find((j) => j.code === code && j.actif !== false) ||
    (compta?.journaux || []).find((j) => j.code === code)
  );
}

/** Déblocage : D 512 / C 164 (+ frais éventuels). */
export function buildEcritureDeblocage(compta, fiche) {
  const montant = parseMontant(fiche.montantEmprunte);
  const frais = parseMontant(fiche.montantFrais);
  const journal = journalParCode(compta, 'BQ') || journalParCode(compta, 'OD');
  const libelle = String(fiche.libelle || '').trim() || 'Déblocage emprunt';
  const tiers = String(fiche.organisme || '').trim();
  const piece = String(fiche.pieceReference || '').trim() || `EMP-${String(fiche.id).slice(-8)}`;
  const date = ymdNormalize(fiche.dateDeblocage) || todayYmdLocal();
  const compteEmp = comptePlan(compta, fiche.compteEmprunt);
  const compteBq = comptePlan(compta, fiche.compteBanque);

  const lignes = [
    { compteNumero: compteBq, libelle: `${libelle} — déblocage`, debit: montant, credit: 0 },
    { compteNumero: compteEmp, libelle: tiers || libelle, debit: 0, credit: montant },
  ];

  if (frais > 0) {
    lignes[0].debit = round2(montant - frais);
    lignes.push({
      compteNumero: comptePlan(compta, fiche.compteFrais || '627200'),
      libelle: `Frais dossier — ${libelle}`,
      debit: frais,
      credit: 0,
    });
  }

  return recalcEcritureDraft({
    id: newId('ecr'),
    journalId: journal?.id || null,
    journalCode: journal?.code || 'BQ',
    journalLibelle: journal?.libelle || 'Banque',
    date,
    piece,
    libelle,
    source: 'emprunt-deblocage',
    sourceId: fiche.id,
    tiersLibelle: tiers,
    lignes,
    totalDebit: 0,
    totalCredit: 0,
  });
}

/** Échéance : D 164 (capital) + D 661 (intérêts) + D 616 (assurance) / C 512. */
export function buildEcritureEcheance(compta, fiche, echeance) {
  const capital = round2(echeance.capitalRembourse);
  const interets = round2(echeance.interets);
  const assurance = round2(echeance.assurance);
  const total = round2(capital + interets + assurance);
  if (total <= 0 && interets <= 0) return null;

  const journal = journalParCode(compta, 'BQ') || journalParCode(compta, 'OD');
  const libelle = `${fiche.libelle || 'Emprunt'} — éch. ${echeance.numero}`;
  const piece = `ECH-${echeance.periodeYm.replace('-', '')}-${String(fiche.id).slice(-6)}`;
  const date = ymdNormalize(echeance.dateEcheance) || dateEcheance(echeance.periodeYm, fiche.jourEcheance);
  const compteEmp = comptePlan(compta, fiche.compteEmprunt);
  const compteInt = comptePlan(compta, fiche.compteInterets);
  const compteBq = comptePlan(compta, fiche.compteBanque);

  const lignes = [];
  if (capital > 0) {
    lignes.push({ compteNumero: compteEmp, libelle, debit: capital, credit: 0 });
  }
  if (interets > 0) {
    lignes.push({ compteNumero: compteInt, libelle: `Intérêts — ${libelle}`, debit: interets, credit: 0 });
  }
  if (assurance > 0 && fiche.assuranceSeparee) {
    lignes.push({
      compteNumero: comptePlan(compta, fiche.compteAssurance || '616000'),
      libelle: `Assurance — ${libelle}`,
      debit: assurance,
      credit: 0,
    });
  }
  const creditBanque = total > 0 ? total : round2(interets + assurance);
  lignes.push({
    compteNumero: compteBq,
    libelle: String(fiche.organisme || '').trim() || libelle,
    debit: 0,
    credit: creditBanque,
  });

  return recalcEcritureDraft({
    id: newId('ecr'),
    journalId: journal?.id || null,
    journalCode: journal?.code || 'BQ',
    journalLibelle: journal?.libelle || 'Banque',
    date,
    piece,
    libelle,
    source: 'emprunt-echeance',
    sourceId: fiche.id,
    sourceEcheance: echeance.numero,
    lignes,
    totalDebit: 0,
    totalCredit: 0,
  });
}

export function genererEcritureDeblocage(compta, ficheId) {
  let next = JSON.parse(JSON.stringify(compta || {}));
  ensureEmpruntsArray(next);
  const idx = next.emprunts.findIndex((f) => f.id === ficheId);
  if (idx < 0) return { ok: false, error: 'Fiche introuvable' };
  const fiche = next.emprunts[idx];
  if (fiche.saisieDeblocageId || fiche.ecritureDeblocageId || fiche.deblocageDejaComptabilise) {
    return { ok: false, error: 'Déblocage déjà généré ou déjà comptabilisé' };
  }
  const v = validerFicheEmprunt(next, fiche);
  if (!v.ok) return { ok: false, errors: v.errors };

  const ecriture = buildEcritureDeblocage(next, fiche);
  const r = ajouterSaisieEcritureBrouillard(next, ecriture, {
    origin: 'emprunt-deblocage',
    libelleResume: `Déblocage — ${fiche.libelle}`,
  });
  if (!r.ok) return { ok: false, error: r.message || 'Écriture impossible' };

  next = r.compta;
  const idxAfter = next.emprunts.findIndex((f) => f.id === ficheId);
  next.emprunts[idxAfter] = {
    ...next.emprunts[idxAfter],
    saisieDeblocageId: r.saisieId,
  };
  normalizeSaisieEmprunts(next);
  return { ok: true, compta: next, saisieId: r.saisieId };
}

function echeanceDejaGeneree(fiche, numero) {
  return (fiche.echeances || []).some((e) => e.numero === numero && e.saisieEcritureId);
}

export function genererEcritureEcheance(compta, ficheId, numeroEcheance) {
  let next = JSON.parse(JSON.stringify(compta || {}));
  ensureEmpruntsArray(next);
  const idx = next.emprunts.findIndex((f) => f.id === ficheId);
  if (idx < 0) return { ok: false, error: 'Fiche introuvable' };
  const fiche = next.emprunts[idx];
  const ech = (fiche.echeances || []).find((e) => e.numero === numeroEcheance);
  if (!ech) return { ok: false, error: 'Échéance introuvable — générez le tableau' };
  if (echeanceDejaGeneree(fiche, numeroEcheance)) {
    return { ok: false, error: 'Écriture déjà générée pour cette échéance' };
  }

  const ecriture = buildEcritureEcheance(next, fiche, ech);
  if (!ecriture) return { ok: false, error: 'Échéance sans montant comptable' };

  const r = ajouterSaisieEcritureBrouillard(next, ecriture, {
    origin: 'emprunt-echeance',
    libelleResume: `Éch. ${ech.numero} — ${fiche.libelle}`,
  });
  if (!r.ok) return { ok: false, error: r.message || 'Écriture impossible' };

  next = r.compta;
  const idxAfter = next.emprunts.findIndex((f) => f.id === ficheId);
  const current = next.emprunts[idxAfter];
  const echeances = (current.echeances || []).map((e) =>
    e.numero === numeroEcheance
      ? { ...e, saisieEcritureId: r.saisieId, statut: 'brouillard' }
      : e,
  );
  next.emprunts[idxAfter] = { ...current, echeances };
  normalizeSaisieEmprunts(next);
  return { ok: true, compta: next, saisieId: r.saisieId };
}

export function genererEcheancesPeriode(compta, periodeYm) {
  const ym = String(periodeYm || '').slice(0, 7);
  if (!/^\d{4}-\d{2}$/.test(ym)) {
    return { ok: false, error: 'Période invalide (AAAA-MM)' };
  }
  let next = JSON.parse(JSON.stringify(compta || {}));
  ensureEmpruntsArray(next);
  let created = 0;
  let skipped = 0;
  const errors = [];

  for (const fiche of [...next.emprunts]) {
    if (fiche.statut === EMPRUNT_STATUT.SOLDE) continue;
    const ech = (fiche.echeances || []).find((e) => e.periodeYm === ym);
    if (!ech) continue;
    if (echeanceDejaGeneree(fiche, ech.numero)) {
      skipped += 1;
      continue;
    }
    const r = genererEcritureEcheance(next, fiche.id, ech.numero);
    if (!r.ok) {
      errors.push(`${fiche.libelle}: ${r.error}`);
      continue;
    }
    next = r.compta;
    created += 1;
  }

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

export function syntheseModuleEmprunts(compta) {
  ensureEmpruntsArray(compta);
  return (compta.emprunts || [])
    .filter((f) => f.statut !== EMPRUNT_STATUT.SOLDE)
    .map((f) => {
      const montant = parseMontant(f.montantEmprunte);
      const crd = capitalRestantDu(f);
      const capitalRembourse = round2(montant - crd);
      const interetsComptabilises = (f.echeances || [])
        .filter((e) => e.statut === 'comptabilise')
        .reduce((s, e) => round2(s + (e.interets || 0)), 0);
      return {
        ficheId: f.id,
        libelle: f.libelle,
        compteEmprunt: f.compteEmprunt,
        montantInitial: montant,
        capitalRestant: crd,
        capitalRembourse,
        interetsComptabilises,
        statut: f.statut,
      };
    });
}

export function calculerEcartsEmprunts(compta) {
  const synthese = syntheseModuleEmprunts(compta);
  const soldes = soldesComptabilite(compta);
  const byCompte = new Map();

  for (const s of synthese) {
    const c = formatNumeroComptePcg(s.compteEmprunt);
    if (!byCompte.has(c)) byCompte.set(c, { module: 0, libelles: [] });
    const row = byCompte.get(c);
    row.module = round2(row.module + s.capitalRestant);
    row.libelles.push(s.libelle);
  }

  const lignes = [];
  for (const [compte, agg] of byCompte) {
    const solde = soldeCompte(soldes, compta, compte);
    const comptaDette = round2(-solde);
    lignes.push({
      compte,
      libelle: agg.libelles.slice(0, 2).join(', ') + (agg.libelles.length > 2 ? '…' : ''),
      module: agg.module,
      compta: comptaDette,
      ecart: round2(agg.module - comptaDette),
    });
  }

  let totalInteretsModule = 0;
  let totalInteretsCompta = 0;
  for (const s of synthese) {
    totalInteretsModule = round2(totalInteretsModule + s.interetsComptabilises);
  }
  for (const [compte, solde] of soldes) {
    if (String(compte).startsWith('661')) {
      totalInteretsCompta = round2(totalInteretsCompta + solde);
    }
  }

  lignes.push({
    compte: '661…',
    libelle: 'Intérêts comptabilisés (module vs compta)',
    module: totalInteretsModule,
    compta: totalInteretsCompta,
    ecart: round2(totalInteretsModule - totalInteretsCompta),
  });

  return { lignes, synthese };
}

export function tableauEmpruntGlobal(compta) {
  ensureEmpruntsArray(compta);
  const rows = [];
  for (const f of compta.emprunts || []) {
    const echeances = f.echeances?.length ? f.echeances : calculerTableauEmprunt(f);
    for (const e of echeances) {
      rows.push({
        ficheId: f.id,
        libelle: f.libelle,
        mode: libelleModeEmprunt(f.modeRemboursement),
        ...e,
      });
    }
  }
  rows.sort((a, b) => {
    const d = String(a.periodeYm).localeCompare(String(b.periodeYm));
    if (d !== 0) return d;
    return String(a.libelle).localeCompare(String(b.libelle), 'fr');
  });
  return rows;
}
