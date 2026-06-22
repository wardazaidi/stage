/**
 * Contrôle TVA à partir du grand livre (mouvements des écritures).
 * Selon l’assiette fiscal : facturation (CA HT) ou encaissements (paiements clients).
 */
import { newId, round2 } from './comptabiliteTypes.js';
import { ajouterSaisieEcritureBrouillard, flattenMouvements } from './comptabiliteEngine.js';
import {
  compteMatchesEnsembleNumeros,
  formatNumeroComptePcg,
  normalizeNumeroCompte,
} from './pcgDefaults.js';
import {
  ASSIETTE_TVA,
  applyRegimeTvaToAssiette,
  isRegimeTvaFranchise,
  libelleRegimeTvaAvecAssiette,
} from './fiscalTvaAssiette.js';
import {
  filterMouvementsParPeriode,
  findPeriodeById,
  libelleFormulaireTva,
  listPeriodesDeclaration,
  periodeParDefaut,
  typeFormulaireTva,
} from './fiscalTvaPeriodes.js';
import {
  analyserComptesTva,
  buildControlesMultiTaux,
  buildRapprochementFormulaire,
  tvaDeductibleImmo,
  ventilerParTaux,
} from './declarationTva.js';
import { listComptesProduitSansTva } from './compteProduitTva.js';
import { listComptesMouvementesHorsPlanPcg } from './pcgDefaults.js';
import { collectComptesTvaFromCodes } from './tvaDefaults.js';

export const CONTROLE_TVA_TOLERANCE_DEFAUT = 2;

/** Comptes clients pris en compte pour la TVA collectée (411 + 418 FAE). */
export const PREFIXES_CLIENTS_TVA_COLLECTEE = ['411', '418'];

const COMPTE_TVA_ATTENTE = '445800';

/** Ligne structurée pour le détail d’un calcul d’écart (affichage UI). */
function etapeCalcul(label, formule, value, opts = {}) {
  return {
    label,
    formule,
    value: value === undefined || value === null ? null : value,
    unite: opts.unite || 'EUR',
    note: opts.note || '',
    highlight: Boolean(opts.highlight),
  };
}

function htDepuisTtc(ttc, taux) {
  const amount = round2(ttc);
  const rate = Number(taux) || 0;
  if (amount <= 0 || rate <= 0) return 0;
  return round2(amount / (1 + rate / 100));
}

function niveauDepuisEcart(ecart, tolerance) {
  return Math.abs(ecart) <= tolerance
    ? 'ok'
    : Math.abs(ecart) > tolerance * 5
      ? 'error'
      : 'warn';
}

function digits(num) {
  return String(num ?? '').replace(/\D/g, '');
}

function matchesPrefix(num, prefixes) {
  const n = digits(num);
  return prefixes.some((p) => n.startsWith(p));
}

function isCompteInSet(num, set) {
  return compteMatchesEnsembleNumeros(num, set);
}

/**
 * Agrégats utiles au contrôle (mouvements des écritures).
 * @param {object[]} mouvements
 * @param {object} compta
 */
export function agregerIndicateursTva(mouvements, compta) {
  const { collectee, deductible } = collectComptesTvaFromCodes(compta?.codesTva);

  let caHt = 0;
  let achatsHt = 0;
  let tvaCollectee = 0;
  let tvaDeductible = 0;
  let paiementsClientsTtc = 0;
  let facturesClients411Ttc = 0;
  let clients418DebitTtc = 0;
  let clients418CreditTtc = 0;
  let encaissementsBanque = 0;

  for (const m of mouvements || []) {
    const num = digits(m.compteNumero);
    if (matchesPrefix(num, ['70', '71'])) {
      caHt = round2(caHt + (m.credit || 0) - (m.debit || 0));
    }
    if (matchesPrefix(num, ['60', '61', '62', '63'])) {
      achatsHt = round2(achatsHt + (m.debit || 0) - (m.credit || 0));
    }
    if (isCompteInSet(num, collectee)) {
      tvaCollectee = round2(tvaCollectee + (m.credit || 0) - (m.debit || 0));
    }
    if (isCompteInSet(num, deductible)) {
      tvaDeductible = round2(tvaDeductible + (m.debit || 0) - (m.credit || 0));
    }
    if (matchesPrefix(num, ['411'])) {
      paiementsClientsTtc = round2(paiementsClientsTtc + (m.debit || 0));
      facturesClients411Ttc = round2(facturesClients411Ttc + (m.credit || 0));
    }
    if (matchesPrefix(num, ['418'])) {
      clients418DebitTtc = round2(clients418DebitTtc + (m.debit || 0));
      clients418CreditTtc = round2(clients418CreditTtc + (m.credit || 0));
    }
    if (matchesPrefix(num, ['512', '53'])) {
      encaissementsBanque = round2(encaissementsBanque + (m.debit || 0) - (m.credit || 0));
    }
  }

  const facturesClientsTtc = round2(facturesClients411Ttc + clients418DebitTtc);
  const clients418NetTtc = round2(clients418DebitTtc - clients418CreditTtc);
  /** Encaissements 411 + créances FAE 418 (débit) pour le contrôle TVA collectée. */
  const encaissementsClientsElargisTtc = round2(paiementsClientsTtc + clients418DebitTtc);

  return {
    caHt,
    achatsHt,
    tvaCollectee,
    tvaDeductible,
    paiementsClientsTtc,
    facturesClients411Ttc,
    clients418DebitTtc,
    clients418CreditTtc,
    clients418NetTtc,
    facturesClientsTtc,
    encaissementsClientsElargisTtc,
    encaissementsBanque,
  };
}

function soldeDebiteurCrediteur(debit, credit) {
  const net = round2((debit || 0) - (credit || 0));
  if (net > 0) return { solde: net, sens: 'D' };
  if (net < 0) return { solde: Math.abs(net), sens: 'C' };
  return { solde: 0, sens: '—' };
}

/** Solde net signé (+ = débiteur, − = créditeur) pour formules d’encaissement. */
export function soldeNetSigne(montant, sens) {
  const m = round2(montant || 0);
  if (m === 0 || sens === '—') return 0;
  return sens === 'C' ? round2(-m) : m;
}

/**
 * Encaissements TTC 411 via soldes : solde fin − solde début + facturation (crédit 411).
 * Équivalent aux débits 411 (encaissements) si la comptabilité est cohérente.
 */
export function encaissement411DepuisSoldes(ligne411, factures411Periode, paiements411Periode) {
  if (!ligne411) return round2(paiements411Periode || 0);
  const netDebut = soldeNetSigne(ligne411.soldeDebut, ligne411.soldeDebutSens);
  const netFin = soldeNetSigne(ligne411.soldeFin, ligne411.soldeFinSens);
  const facturation = round2(factures411Periode ?? ligne411.creditPeriode ?? 0);
  const enc = round2(netFin - netDebut + facturation);
  if (enc >= 0) return enc;
  return round2(paiements411Periode || 0);
}

/** Base TTC encaissement (411 soldes + 418 débit période). */
export function baseEncaissementTvaDepuisSoldes(soldesPeriode, indicateursPeriode) {
  const s411 = soldesPeriode?.lignes?.find((l) => l.id === '411');
  const s418 = soldesPeriode?.lignes?.find((l) => l.id === '418');
  const enc411 = encaissement411DepuisSoldes(
    s411,
    indicateursPeriode?.facturesClients411Ttc,
    indicateursPeriode?.paiementsClientsTtc,
  );
  const net418Debut = soldeNetSigne(s418?.soldeDebut, s418?.soldeDebutSens);
  const net418Fin = soldeNetSigne(s418?.soldeFin, s418?.soldeFinSens);
  const fae418Per = round2(indicateursPeriode?.clients418DebitTtc ?? s418?.debitPeriode ?? 0);
  const credit418Per = round2(indicateursPeriode?.clients418CreditTtc ?? s418?.creditPeriode ?? 0);
  const enc418ParSoldes = round2(net418Fin - net418Debut + credit418Per + fae418Per);
  const part418 =
    enc418ParSoldes > 0
      ? enc418ParSoldes
      : round2(fae418Per);
  const total = round2(enc411 + part418);
  return {
    enc411ParSoldes: enc411,
    enc418ParSoldes: part418,
    baseTtc: total,
    solde411DebutNet: soldeNetSigne(s411?.soldeDebut, s411?.soldeDebutSens),
    solde411FinNet: soldeNetSigne(s411?.soldeFin, s411?.soldeFinSens),
    solde418DebutNet: net418Debut,
    solde418FinNet: net418Fin,
  };
}

function agregerMouvementsFiltre(mouvements, matchFn) {
  let debit = 0;
  let credit = 0;
  for (const m of mouvements || []) {
    if (!matchFn(m)) continue;
    debit = round2(debit + (m.debit || 0));
    credit = round2(credit + (m.credit || 0));
  }
  return { debit, credit };
}

/**
 * Soldes début / fin de période pour clients (411/418) et TVA (445…).
 * @param {object[]} mouvementsAll
 * @param {string} dateDebut
 * @param {string} dateFin
 * @param {object} compta
 */
export function buildSoldesPeriodeControleTva(mouvementsAll, dateDebut, dateFin, compta) {
  const d0 = String(dateDebut ?? '').slice(0, 10);
  const d1 = String(dateFin ?? '').slice(0, 10);
  if (!d0 || !d1) {
    return { lignes: [], parCompte: [] };
  }

  const { collectee, deductible } = collectComptesTvaFromCodes(compta?.codesTva);
  const matchCol = (m) => isCompteInSet(digits(m.compteNumero), collectee);
  const matchDed = (m) => isCompteInSet(digits(m.compteNumero), deductible);
  const match445 = (m) => digits(m.compteNumero).startsWith('445');

  const avantPeriode = (mouvementsAll || []).filter(
    (m) => String(m.date ?? '').slice(0, 10) < d0,
  );
  const surPeriode = (mouvementsAll || []).filter((m) => {
    const d = String(m.date ?? '').slice(0, 10);
    return d >= d0 && d <= d1;
  });

  const familles = [
    { id: '411', libelle: 'Clients (411…)', match: (m) => matchesPrefix(digits(m.compteNumero), ['411']) },
    { id: '418', libelle: 'Factures à établir (418…)', match: (m) => matchesPrefix(digits(m.compteNumero), ['418']) },
    { id: '4457', libelle: 'TVA collectée (4457… / 4452…)', match: matchCol },
    { id: '4456', libelle: 'TVA déductible (4456…)', match: matchDed },
    { id: '445', libelle: 'TVA — total comptes 445…', match: match445 },
  ];

  const lignes = familles.map((f) => {
    const deb = agregerMouvementsFiltre(avantPeriode, f.match);
    const per = agregerMouvementsFiltre(surPeriode, f.match);
    const debPlusPerDebit = round2(deb.debit + per.debit);
    const debPlusPerCredit = round2(deb.credit + per.credit);
    const sd = soldeDebiteurCrediteur(deb.debit, deb.credit);
    const sf = soldeDebiteurCrediteur(debPlusPerDebit, debPlusPerCredit);
    return {
      id: f.id,
      libelle: f.libelle,
      soldeDebut: sd.solde,
      soldeDebutSens: sd.sens,
      debitPeriode: per.debit,
      creditPeriode: per.credit,
      soldeFin: sf.solde,
      soldeFinSens: sf.sens,
      variationNette: round2(sf.solde * (sf.sens === 'C' ? -1 : sf.sens === 'D' ? 1 : 0) -
        sd.solde * (sd.sens === 'C' ? -1 : sd.sens === 'D' ? 1 : 0)),
    };
  });

  const byCompte = new Map();
  for (const m of mouvementsAll || []) {
    const num = digits(m.compteNumero);
    if (
      !matchesPrefix(num, ['411', '418']) &&
      !isCompteInSet(num, collectee) &&
      !isCompteInSet(num, deductible)
    ) {
      continue;
    }
    const key = String(m.compteNumero ?? '').trim();
    if (!byCompte.has(key)) {
      byCompte.set(key, { compteNumero: key, debitAvant: 0, creditAvant: 0, debitPer: 0, creditPer: 0 });
    }
    const row = byCompte.get(key);
    const d = String(m.date ?? '').slice(0, 10);
    if (d < d0) {
      row.debitAvant = round2(row.debitAvant + (m.debit || 0));
      row.creditAvant = round2(row.creditAvant + (m.credit || 0));
    } else if (d >= d0 && d <= d1) {
      row.debitPer = round2(row.debitPer + (m.debit || 0));
      row.creditPer = round2(row.creditPer + (m.credit || 0));
    }
  }

  const parCompte = [...byCompte.values()]
    .map((r) => {
      const sd = soldeDebiteurCrediteur(r.debitAvant, r.creditAvant);
      const sf = soldeDebiteurCrediteur(
        round2(r.debitAvant + r.debitPer),
        round2(r.creditAvant + r.creditPer),
      );
      return {
        compteNumero: r.compteNumero,
        soldeDebut: sd.solde,
        soldeDebutSens: sd.sens,
        debitPeriode: r.debitPer,
        creditPeriode: r.creditPer,
        soldeFin: sf.solde,
        soldeFinSens: sf.sens,
      };
    })
    .sort((a, b) => String(a.compteNumero).localeCompare(String(b.compteNumero), 'fr'));

  return { lignes, parCompte, dateDebut: d0, dateFin: d1 };
}

/** Enrichit l’analyse 445… avec soldes début / fin par compte. */
export function enrichirAnalyseComptesSoldes(analyseComptes, soldes) {
  if (!analyseComptes?.parCompte?.length || !soldes?.parCompte?.length) return analyseComptes;
  const map = new Map(soldes.parCompte.map((r) => [digits(r.compteNumero), r]));
  return {
    ...analyseComptes,
    parCompte: analyseComptes.parCompte.map((c) => {
      const s = map.get(digits(c.compteNumero));
      if (!s) return c;
      return {
        ...c,
        soldeDebut: s.soldeDebut,
        soldeDebutSens: s.soldeDebutSens,
        soldeFin: s.soldeFin,
        soldeFinSens: s.soldeFinSens,
        debitPeriode: s.debitPeriode,
        creditPeriode: s.creditPeriode,
      };
    }),
  };
}

/** Taux de référence (max des codes actifs > 0, sinon 20 %). */
export function tauxTvaReference(compta) {
  const actifs = (compta?.codesTva || []).filter(
    (c) => c.actif !== false && Number(c.taux) > 0,
  );
  if (!actifs.length) return 20;
  return actifs.reduce((m, c) => Math.max(m, Number(c.taux) || 0), 0) || 20;
}

/** TVA incluse dans un montant TTC. */
export function tvaDepuisTtc(ttc, taux) {
  const amount = round2(ttc);
  const rate = Number(taux) || 0;
  if (amount <= 0 || rate <= 0) return 0;
  return round2(amount - round2(amount / (1 + rate / 100)));
}

function compteTvaCollecteePrincipal(compta) {
  const row =
    (compta?.codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (compta?.codesTva || []).find((c) => c.actif !== false && Number(c.taux) > 0);
  return (
    formatNumeroComptePcg(row?.compteTvaCollectee) ||
    formatNumeroComptePcg('445710')
  );
}

function compteTvaDeductiblePrincipal(compta) {
  const row =
    (compta?.codesTva || []).find((c) => c.code === 'TVA20' && c.actif !== false) ||
    (compta?.codesTva || []).find((c) => c.actif !== false);
  return (
    formatNumeroComptePcg(row?.compteTvaDeductible) ||
    formatNumeroComptePcg('445660')
  );
}

/**
 * Écriture d’OD équilibrée (journal OD).
 * @param {object} compta
 */
export function buildEcritureRegularisationTva(compta, { date, libelle, lignes, piece }) {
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
    throw new Error('Écriture de régularisation TVA déséquilibrée ou vide');
  }
  const ymd =
    String(date || '').slice(0, 10) || new Date().toISOString().slice(0, 10);
  return {
    id: newId('ecr'),
    journalId: journalOd?.id,
    journalCode: journalOd?.code || 'OD',
    journalLibelle: journalOd?.libelle || 'Opérations diverses',
    date: ymd,
    piece: piece || `OD-TVA-${Date.now().toString(36).slice(-6).toUpperCase()}`,
    numeroFacture: '',
    libelle: libelle || 'Régularisation TVA',
    source: 'controle-tva',
    sourceId: null,
    lignes: body,
    totalDebit,
    totalCredit,
    createdAt: new Date().toISOString(),
  };
}

function pushRegularisation(list, compta, { motif, ecart, libelle, lignes, date }) {
  try {
    const ecriture = buildEcritureRegularisationTva(compta, {
      date,
      libelle,
      lignes,
    });
    list.push({
      id: newId('reg-tva'),
      motif,
      ecart: round2(ecart),
      libelle,
      ecriture,
    });
  } catch {
    /* proposition non équilibrée — ignorée */
  }
}

function lignesRegularisationCollectee(montant, compteTva, libelle) {
  const m = round2(Math.abs(montant));
  if (m <= 0) return null;
  if (montant > 0) {
    return [
      { compteNumero: COMPTE_TVA_ATTENTE, libelle, debit: m, credit: 0 },
      { compteNumero: compteTva, libelle, debit: 0, credit: m },
    ];
  }
  return [
    { compteNumero: compteTva, libelle, debit: m, credit: 0 },
    { compteNumero: COMPTE_TVA_ATTENTE, libelle, debit: 0, credit: m },
  ];
}

function lignesRegularisationDeductible(montant, compteTva, libelle) {
  const m = round2(Math.abs(montant));
  if (m <= 0) return null;
  if (montant > 0) {
    return [
      { compteNumero: compteTva, libelle, debit: m, credit: 0 },
      { compteNumero: COMPTE_TVA_ATTENTE, libelle, debit: 0, credit: m },
    ];
  }
  return [
    { compteNumero: COMPTE_TVA_ATTENTE, libelle, debit: m, credit: 0 },
    { compteNumero: compteTva, libelle, debit: 0, credit: m },
  ];
}

/**
 * Analyse complète + propositions d’écritures OD.
 * @param {object} compta
 * @param {object} fiscal
 * @param {{ tolerance?: number, dateRegularisation?: string, periodeId?: string, dateDebut?: string, dateFin?: string, exercice?: { dateDebut?: string, dateFin?: string } }} [opts]
 */
export function runControleTva(compta, fiscal, opts = {}) {
  const tolerance = opts.tolerance ?? CONTROLE_TVA_TOLERANCE_DEFAUT;
  const dateReg = opts.dateRegularisation || new Date().toISOString().slice(0, 10);
  const assiette = applyRegimeTvaToAssiette(fiscal?.regimeTVA, fiscal?.assietteTVA);
  const regimeLabel = libelleRegimeTvaAvecAssiette(fiscal?.regimeTVA, assiette);
  const formulaire = typeFormulaireTva(fiscal?.regimeTVA, fiscal?.regimeFiscal);
  const exDebut =
    opts.exercice?.dateDebut || compta?.parametres?.dateDebutExercice || fiscal?.dateDebutExercice;
  const exFin =
    opts.exercice?.dateFin || compta?.parametres?.dateFinExercice || fiscal?.dateFinExercice;
  const periodes = listPeriodesDeclaration(fiscal?.regimeTVA, exDebut, exFin);
  const periode =
    (opts.periodeId && findPeriodeById(periodes, opts.periodeId)) ||
    (opts.dateDebut && opts.dateFin
      ? { id: 'custom', label: 'Période personnalisée', dateDebut: opts.dateDebut, dateFin: opts.dateFin }
      : null) ||
    periodeParDefaut(periodes, dateReg);

  if (!compta) {
    return {
      applicable: false,
      regimeLabel,
      assiette: null,
      message: 'Aucune comptabilité chargée.',
      controles: [],
      regularisationsProposees: [],
      indicateurs: {},
    };
  }

  if (isRegimeTvaFranchise(fiscal?.regimeTVA)) {
    return {
      applicable: false,
      regimeLabel,
      assiette: null,
      message: 'Franchise en base : pas de contrôle TVA sur le grand livre.',
      controles: [],
      regularisationsProposees: [],
      indicateurs: {},
    };
  }

  if (!assiette) {
    return {
      applicable: false,
      regimeLabel,
      assiette: null,
      message: 'Assiette TVA non définie dans le fiscal (encaissements ou facturation).',
      controles: [],
      regularisationsProposees: [],
      indicateurs: {},
    };
  }

  const plan = compta.planComptable || [];
  const mouvementsAll = flattenMouvements(compta.ecritures, compta.journaux, plan);
  const comptesHorsPlan = listComptesMouvementesHorsPlanPcg(plan, mouvementsAll);
  if (comptesHorsPlan.length > 0) {
    return {
      applicable: false,
      regimeLabel,
      assiette,
      formulaire,
      periode,
      periodes,
      comptesHorsPlan,
      message: `${comptesHorsPlan.length} compte(s) utilisé(s) dans le grand livre ne figurent pas dans le plan PCG — corrigez le plan comptable avant de lancer le contrôle TVA.`,
      controles: [],
      regularisationsProposees: [],
      indicateurs: {},
    };
  }

  const mouvements = periode
    ? filterMouvementsParPeriode(mouvementsAll, periode.dateDebut, periode.dateFin)
    : mouvementsAll;
  const ind = agregerIndicateursTva(mouvements, compta);
  ind.tvaDeductibleImmo = tvaDeductibleImmo(mouvements);
  const taux = tauxTvaReference(compta);
  const compteCol = compteTvaCollecteePrincipal(compta);
  const compteDed = compteTvaDeductiblePrincipal(compta);

  const ventilation = ventilerParTaux(mouvements, compta);
  const analyseComptesRaw = analyserComptesTva(mouvements, compta);
  const soldesPeriode = periode
    ? buildSoldesPeriodeControleTva(mouvementsAll, periode.dateDebut, periode.dateFin, compta)
    : { lignes: [], parCompte: [] };
  const analyseComptes = enrichirAnalyseComptesSoldes(analyseComptesRaw, soldesPeriode);
  const declarationsStore =
    compta?.parametres?.declarationsTva || fiscal?.declarationsTva || {};
  const correctionsManuelles = periode
    ? declarationsStore[periode.id]?.corrections || declarationsStore[periode.id]?.lignes || {}
    : {};
  const rapprochement = buildRapprochementFormulaire(
    formulaire,
    ventilation,
    ind,
    analyseComptes,
    correctionsManuelles,
  );
  const controlesMultiTaux = buildControlesMultiTaux(ventilation, tolerance);

  const sansTva = listComptesProduitSansTva(compta);
  const controles = [...controlesMultiTaux];
  if (sansTva.length > 0) {
    controles.push({
      id: 'produits-sans-tva',
      type: 'association',
      niveau: 'warn',
      titre: 'Comptes de vente sans TVA collectée associée',
      detail: `${sansTva.length} compte(s) produit (classe 7) sans code TVA : ${sansTva
        .slice(0, 5)
        .map((c) => c.numero)
        .join(', ')}${sansTva.length > 5 ? '…' : ''} — renseignez l’association dans le plan comptable (classe 7).`,
      ecart: sansTva.length,
    });
  }
  const regularisationsProposees = [];

  const encSoldes = baseEncaissementTvaDepuisSoldes(soldesPeriode, ind);
  ind.enc411ParSoldes = encSoldes.enc411ParSoldes;
  ind.enc418ParSoldes = encSoldes.enc418ParSoldes;
  ind.solde411DebutNet = encSoldes.solde411DebutNet;
  ind.solde411FinNet = encSoldes.solde411FinNet;
  ind.baseEncaissementParSoldes = encSoldes.baseTtc;

  {
    const tvaAttendueCa = round2(ind.caHt * taux / 100);
    const ecartCollectee = round2(ind.tvaCollectee - tvaAttendueCa);
    const niveauCol = niveauDepuisEcart(ecartCollectee, tolerance);
    const assietteFiscale = assiette === ASSIETTE_TVA.FACTURATION;

    controles.push({
      id: 'facturation-ca-tva',
      type: 'facturation',
      assietteFiscale,
      niveau: niveauCol,
      titre: 'Chiffre d’affaires HT — contrôle facturation (comptes 70…)',
      detail: `CA HT : ${ind.caHt} € — TVA constatée (4457…) : ${ind.tvaCollectee} € — TVA attendue à ${taux} % : ${tvaAttendueCa} € — Écart : ${ecartCollectee} €`,
      ecart: ecartCollectee,
      attendu: tvaAttendueCa,
      constate: ind.tvaCollectee,
      calculDetail: [
        etapeCalcul(
          'Chiffre d’affaires HT',
          'Σ crédits comptes 70… / 71… − Σ débits',
          ind.caHt,
          { note: 'Produits enregistrés sur l’exercice' },
        ),
        etapeCalcul('Taux TVA de référence', 'Max. des codes TVA actifs (> 0)', taux, {
          unite: '%',
          note: 'Utilisé pour estimer la TVA théorique',
        }),
        etapeCalcul(
          'TVA attendue (théorique)',
          'CA HT × taux ÷ 100',
          tvaAttendueCa,
          { note: `${ind.caHt} × ${taux} % = ${tvaAttendueCa}` },
        ),
        etapeCalcul(
          'TVA collectée (constatée)',
          'Σ crédits comptes 4457… / 445200 − Σ débits',
          ind.tvaCollectee,
          { note: 'Solde créditeur net des comptes TVA collectée' },
        ),
        etapeCalcul(
          'Écart',
          'TVA constatée − TVA attendue',
          ecartCollectee,
          {
            highlight: true,
            note:
              Math.abs(ecartCollectee) <= tolerance
                ? `Dans la tolérance (± ${tolerance} €)`
                : ecartCollectee > 0
                  ? 'Excès de TVA collectée'
                  : 'Manque de TVA collectée',
          },
        ),
      ],
    });

    if (ind.caHt <= 0 && ind.tvaCollectee > tolerance) {
      controles.push({
        id: 'facturation-ca-nul',
        type: 'facturation',
        assietteFiscale,
        niveau: 'warn',
        titre: 'TVA collectée sans CA en comptes 70…',
        detail:
          'Des mouvements TVA collectée existent sans produits 70/71 sur la période — vérifiez le grand livre.',
        ecart: ind.tvaCollectee,
      });
    }

    if (assietteFiscale && Math.abs(ecartCollectee) > tolerance) {
      const lib = `Régularisation TVA facturation (${ecartCollectee > 0 ? 'excès' : 'manque'} collectée)`;
      const lignes = lignesRegularisationCollectee(-ecartCollectee, compteCol, lib);
      if (lignes) {
        pushRegularisation(regularisationsProposees, compta, {
          motif: lib,
          ecart: ecartCollectee,
          libelle: lib,
          lignes,
          date: dateReg,
        });
      }
    }
  }

  {
    const baseTtc =
      encSoldes.baseTtc > 0
        ? encSoldes.baseTtc
        : ind.encaissementsClientsElargisTtc > 0
          ? ind.encaissementsClientsElargisTtc
          : ind.paiementsClientsTtc > 0
            ? ind.paiementsClientsTtc
            : ind.clients418DebitTtc > 0
              ? ind.clients418DebitTtc
              : ind.encaissementsBanque > 0
                ? ind.encaissementsBanque
                : 0;
    const tvaAttendueEnc = tvaDepuisTtc(baseTtc, taux);
    const ecartEnc = round2(ind.tvaCollectee - tvaAttendueEnc);
    const niveauEnc = niveauDepuisEcart(ecartEnc, tolerance);
    const assietteFiscale = assiette === ASSIETTE_TVA.ENCAISSEMENT;

    const s411 = soldesPeriode.lignes?.find((l) => l.id === '411');
    const baseLabel =
      encSoldes.baseTtc > 0
        ? 'Solde fin 411 − solde début 411 + facturation (+ 418 si applicable)'
        : ind.encaissementsClientsElargisTtc > 0
          ? 'Encaissements 411 + FAE 418 (débit)'
          : ind.paiementsClientsTtc > 0
            ? 'Paiements clients (411 débit)'
            : ind.encaissementsBanque > 0
              ? 'Trésorerie nette (512/53)'
              : 'Aucune base retenue';
    const htImpliciteEnc = htDepuisTtc(baseTtc, taux);

    controles.push({
      id: 'encaissement-paiements-tva',
      type: 'encaissement',
      assietteFiscale,
      niveau: niveauEnc,
      titre: 'Chiffre d’affaires encaissé — contrôle encaissement (411 / 418)',
      detail: `Encaissements 411 (soldes) : ${encSoldes.enc411ParSoldes} € — Solde début 411 : ${encSoldes.solde411DebutNet} € — Solde fin 411 : ${encSoldes.solde411FinNet} € — FAE 418 : ${encSoldes.enc418ParSoldes} € — Base TTC : ${baseTtc} € — TVA attendue (${taux} %) : ${tvaAttendueEnc} € — TVA constatée : ${ind.tvaCollectee} € — Écart : ${ecartEnc} €`,
      ecart: ecartEnc,
      attendu: tvaAttendueEnc,
      constate: ind.tvaCollectee,
      calculDetail: [
        etapeCalcul(
          'Solde début clients (411)',
          'Solde net à l’ouverture de la période',
          encSoldes.solde411DebutNet,
          {
            note: s411
              ? `${s411.soldeDebut} ${s411.soldeDebutSens} — créances / avances clients`
              : '',
          },
        ),
        etapeCalcul(
          'Facturation clients (411 crédit)',
          'Σ crédits comptes 411… sur la période',
          ind.facturesClients411Ttc,
        ),
        etapeCalcul(
          'Solde fin clients (411)',
          'Solde net à la clôture de la période',
          encSoldes.solde411FinNet,
          {
            note: s411
              ? `${s411.soldeFin} ${s411.soldeFinSens} — créances restantes`
              : '',
          },
        ),
        etapeCalcul(
          'Encaissements 411 (via soldes)',
          'Solde fin − solde début + facturation (crédit 411)',
          encSoldes.enc411ParSoldes,
          {
            highlight: true,
            note: `${encSoldes.solde411FinNet} − ${encSoldes.solde411DebutNet} + ${ind.facturesClients411Ttc} = ${encSoldes.enc411ParSoldes}`,
          },
        ),
        etapeCalcul(
          'Encaissements 411 (débits période)',
          'Σ débits comptes 411… — contrôle croisé',
          ind.paiementsClientsTtc,
          {
            note:
              Math.abs(round2(encSoldes.enc411ParSoldes - ind.paiementsClientsTtc)) <= tolerance
                ? 'Cohérent avec les soldes'
                : `Écart soldes vs débits : ${round2(encSoldes.enc411ParSoldes - ind.paiementsClientsTtc)} €`,
          },
        ),
        etapeCalcul(
          'Soldes FAE 418',
          'Solde début → solde fin',
          encSoldes.solde418FinNet,
          {
            note: (() => {
              const s = soldesPeriode.lignes.find((l) => l.id === '418');
              if (!s) return '';
              return `Début : ${s.soldeDebut} ${s.soldeDebutSens} — Fin : ${s.soldeFin} ${s.soldeFinSens}`;
            })(),
          },
        ),
        etapeCalcul(
          'Part 418 (FAE) dans la base',
          'Solde fin 418 − solde début 418 + crédits 418 + débits FAE',
          encSoldes.enc418ParSoldes,
          { note: `Débits FAE période : ${ind.clients418DebitTtc} €` },
        ),
        etapeCalcul(
          'Base TTC encaissement (411 soldes + 418)',
          baseLabel,
          baseTtc,
          { highlight: true },
        ),
        etapeCalcul(
          'HT implicite des encaissements',
          'Base TTC ÷ (1 + taux ÷ 100)',
          htImpliciteEnc,
          { note: `${baseTtc} ÷ (1 + ${taux} %) = ${htImpliciteEnc}` },
        ),
        etapeCalcul('Taux TVA de référence', 'Max. des codes TVA actifs (> 0)', taux, {
          unite: '%',
        }),
        etapeCalcul(
          'TVA attendue sur encaissements',
          'Base TTC − HT implicite',
          tvaAttendueEnc,
          { note: `${baseTtc} − ${htImpliciteEnc} = ${tvaAttendueEnc}` },
        ),
        etapeCalcul(
          'TVA collectée (constatée)',
          'Σ crédits comptes 4457… − Σ débits',
          ind.tvaCollectee,
        ),
        etapeCalcul(
          'Écart',
          'TVA constatée − TVA attendue',
          ecartEnc,
          {
            highlight: true,
            note:
              Math.abs(ecartEnc) <= tolerance
                ? `Dans la tolérance (± ${tolerance} €)`
                : ecartEnc > 0
                  ? 'Excès de TVA collectée vs encaissements'
                  : 'Manque de TVA collectée vs encaissements',
          },
        ),
      ],
    });

    if (ind.facturesClientsTtc > 0 && ind.paiementsClientsTtc > 0) {
      const ecartBfr = round2(ind.facturesClientsTtc - ind.paiementsClientsTtc);
      controles.push({
        id: 'encaissement-facture-vs-paiement',
        type: 'encaissement',
        assietteFiscale,
        niveau: Math.abs(ecartBfr) <= tolerance ? 'ok' : 'info',
        titre: 'Facturation clients vs encaissements (411 / 418)',
        detail: `Facturation TTC (411 crédit + 418 débit) : ${ind.facturesClientsTtc} € — dont 411 : ${ind.facturesClients411Ttc} €, 418 débit : ${ind.clients418DebitTtc} € — Encaissements 411 : ${ind.paiementsClientsTtc} € — Écart : ${ecartBfr} €.`,
        ecart: ecartBfr,
        calculDetail: [
          etapeCalcul(
            'Facturation clients (411 crédit)',
            'Σ crédits comptes 411…',
            ind.facturesClients411Ttc,
          ),
          etapeCalcul(
            'Factures à établir (418 débit)',
            'Σ débits comptes 418…',
            ind.clients418DebitTtc,
            { note: 'FAE — inclus dans la facturation TTC' },
          ),
          etapeCalcul(
            'Facturation TTC totale',
            '411 crédit + 418 débit',
            ind.facturesClientsTtc,
          ),
          etapeCalcul(
            'Encaissements clients (411 débit)',
            'Σ débits comptes 411…',
            ind.paiementsClientsTtc,
          ),
          etapeCalcul(
            'Écart BFR clients',
            'Facturation TTC − encaissements TTC',
            ecartBfr,
            {
              highlight: true,
              note: 'Solde client non encore encaissé (informatif)',
            },
          ),
        ],
      });
    }

    if (assietteFiscale && Math.abs(ecartEnc) > tolerance) {
      const lib = `Régularisation TVA encaissements (${ecartEnc > 0 ? 'excès' : 'manque'} collectée)`;
      const lignes = lignesRegularisationCollectee(-ecartEnc, compteCol, lib);
      if (lignes) {
        pushRegularisation(regularisationsProposees, compta, {
          motif: lib,
          ecart: ecartEnc,
          libelle: lib,
          lignes,
          date: dateReg,
        });
      }
    }
  }

  const tvaAttendueAchats = round2(ind.achatsHt * taux / 100);
  const ecartDed = round2(ind.tvaDeductible - tvaAttendueAchats);
  const niveauDed =
    Math.abs(ecartDed) <= tolerance
      ? 'ok'
      : Math.abs(ecartDed) > tolerance * 5
        ? 'error'
        : 'warn';

  controles.push({
    id: 'deductible-achats',
    type: 'deductible',
    niveau: niveauDed,
    titre: 'TVA déductible vs achats HT (comptes 60…)',
    detail: `Achats HT : ${ind.achatsHt} € — TVA déductible (4456…) : ${ind.tvaDeductible} € — TVA attendue à ${taux} % : ${tvaAttendueAchats} € — Écart : ${ecartDed} €`,
    ecart: ecartDed,
    attendu: tvaAttendueAchats,
    constate: ind.tvaDeductible,
    calculDetail: [
      etapeCalcul(
        'Achats HT',
        'Σ débits comptes 60… à 63… − Σ crédits',
        ind.achatsHt,
        { note: 'Charges enregistrées sur l’exercice' },
      ),
      etapeCalcul('Taux TVA de référence', 'Max. des codes TVA actifs (> 0)', taux, {
        unite: '%',
      }),
      etapeCalcul(
        'TVA déductible attendue',
        'Achats HT × taux ÷ 100',
        tvaAttendueAchats,
        { note: `${ind.achatsHt} × ${taux} % = ${tvaAttendueAchats}` },
      ),
      etapeCalcul(
        'TVA déductible (constatée)',
        'Σ débits comptes 4456… − Σ crédits',
        ind.tvaDeductible,
        { note: 'Solde débiteur net des comptes TVA déductible' },
      ),
      etapeCalcul(
        'Écart',
        'TVA déductible constatée − TVA attendue',
        ecartDed,
        {
          highlight: true,
          note:
            Math.abs(ecartDed) <= tolerance
              ? `Dans la tolérance (± ${tolerance} €)`
              : ecartDed > 0
                ? 'Excès de TVA déductible'
                : 'Manque de TVA déductible',
        },
      ),
    ],
  });

  if (Math.abs(ecartDed) > tolerance && ind.achatsHt > 0) {
    const lib = `Régularisation TVA déductible (${ecartDed > 0 ? 'excès' : 'manque'} déductible)`;
    const lignes = lignesRegularisationDeductible(-ecartDed, compteDed, lib);
    if (lignes) {
      pushRegularisation(regularisationsProposees, compta, {
        motif: lib,
        ecart: ecartDed,
        libelle: lib,
        lignes,
        date: dateReg,
      });
    }
  }

  if (rapprochement.nbEcarts > 0) {
    controles.push({
      id: 'rapprochement-declaration',
      type: 'declaration',
      niveau: 'warn',
      titre: `Rapprochement ${formulaire} — écarts avec la déclaration saisie`,
      detail: `${rapprochement.nbEcarts} case(s) avec écart > ${tolerance} € par rapport aux montants déclarés.`,
      ecart: round2(
        rapprochement.ecarts.reduce((s, l) => s + Math.abs(l.ecart || 0), 0),
      ),
    });
  }

  const nbEcrituresPeriode = new Set(mouvements.map((m) => m.ecritureId)).size;
  if ((compta.ecritures || []).length === 0) {
    controles.push({
      id: 'sans-ecritures',
      type: 'info',
      niveau: 'info',
      titre: 'Aucune écriture comptabilisée',
      detail: 'Le contrôle nécessite des écritures sur le grand livre.',
      ecart: 0,
    });
  } else if (nbEcrituresPeriode === 0) {
    controles.push({
      id: 'periode-sans-ecritures',
      type: 'info',
      niveau: 'info',
      titre: 'Aucune écriture sur la période sélectionnée',
      detail: periode
        ? `${periode.label} (${periode.dateDebut} → ${periode.dateFin}) : aucun mouvement.`
        : 'Aucun mouvement sur la période.',
      ecart: 0,
    });
  }

  return {
    applicable: true,
    regimeLabel,
    assiette,
    message: null,
    tolerance,
    tauxReference: taux,
    formulaire,
    formulaireLabel: libelleFormulaireTva(formulaire),
    periode,
    periodes,
    ventilation,
    analyseComptes,
    soldesPeriode,
    rapprochement,
    indicateurs: {
      ...ind,
      nbMouvements: mouvements.length,
      nbMouvementsTotal: mouvementsAll.length,
      nbEcritures: nbEcrituresPeriode,
      nbEcrituresTotal: (compta.ecritures || []).length,
    },
    controles,
    regularisationsProposees,
  };
}

/** Enregistre les corrections manuelles sur la déclaration auto (comptes TVA). */
export function mergeDeclarationTvaPeriode(compta, periodeId, corrections) {
  if (!compta || !periodeId) return { ok: false, message: 'Période invalide' };
  const next = JSON.parse(JSON.stringify(compta));
  next.parametres = next.parametres || {};
  next.parametres.declarationsTva = next.parametres.declarationsTva || {};
  next.parametres.declarationsTva[periodeId] = {
    ...(next.parametres.declarationsTva[periodeId] || {}),
    corrections: { ...(corrections || {}) },
    updatedAt: new Date().toISOString(),
  };
  return { ok: true, compta: next };
}

/** Ajoute une proposition de régularisation au dossier. */
export { collectComptesTvaFromCodes } from './tvaDefaults.js';

export function appliquerRegularisationTva(compta, proposition) {
  if (!compta || !proposition?.ecriture) {
    return { ok: false, message: 'Proposition invalide' };
  }
  const e = proposition.ecriture;
  if (e.totalDebit !== e.totalCredit) {
    return { ok: false, message: 'Écriture déséquilibrée' };
  }
  const r = ajouterSaisieEcritureBrouillard(compta, e, {
    origin: 'controle-tva',
    libelleResume: proposition.libelle || e.libelle,
  });
  if (!r.ok) return { ok: false, message: r.message || 'Enregistrement impossible' };
  return { ok: true, compta: r.compta, ecriture: e, enBrouillard: true };
}
