/**
 * Rapprochement bancaire mensuel — comptes banque 512 uniquement.
 * Pointage compta / relevé, état de rapprochement, verrouillage mois suivant si GED manquant.
 */
import { newId, round2, formatMontant } from './comptabiliteTypes.js';
import {
  ecritureEstJournalAn,
  ecritureEstLettree,
  flattenMouvements,
} from './comptabiliteEngine.js';
import { numerosCompteEgaux, normalizeNumeroCompte } from './pcgDefaults.js';
import { parseMontantSaisie } from './saisieAchatsChain.js';
import { formatDateFrCourt, formatMoisCivilFr, todayYmdLocal, ymdNormalize } from './saisieDateFr.js';

function journauxMapFromCompta(compta) {
  return new Map((compta?.journaux || []).map((j) => [j.id, j]));
}

export const RAPPROCHEMENT_GED = {
  rubriqueId: 'tresorerie',
  moduleId: 'gedPiecesTresorerie',
  sousRubriqueId: 'rapprochements',
};

/** Compte banque PCG : numéro commençant par 512 (après normalisation). */
export function isCompteBanque512(compteNumero) {
  const n = normalizeNumeroCompte(compteNumero) || String(compteNumero ?? '').trim();
  return n.startsWith('512');
}

export function mouvementComptaKey(m) {
  return `${m.ecritureId}:${m.ligneIndex}`;
}

export function lastDayOfMonthYmString(ym) {
  const parts = String(ym || '').split('-');
  if (parts.length !== 2) return '';
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || mo < 1 || mo > 12) return '';
  const last = new Date(y, mo, 0);
  return `${y}-${String(mo).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`;
}

export function ymCompare(a, b) {
  if (!a || !b) return 0;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function moisPrecedent(ym) {
  const parts = String(ym || '').split('-');
  if (parts.length !== 2) return '';
  let y = parseInt(parts[0], 10);
  let m = parseInt(parts[1], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return '';
  m -= 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function moisSuivant(ym) {
  const parts = String(ym || '').split('-');
  if (parts.length !== 2) return '';
  let y = parseInt(parts[0], 10);
  let m = parseInt(parts[1], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return '';
  m += 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  return `${y}-${String(m).padStart(2, '0')}`;
}

export function periodeYmBounds(periode) {
  if (!periode?.min || !periode?.max) return { minYm: '', maxYm: '' };
  const minYm = String(periode.min).trim().split('T')[0].slice(0, 7);
  const maxYm = String(periode.max).trim().split('T')[0].slice(0, 7);
  return { minYm, maxYm };
}

export function enumerateMonthsYm(periode) {
  const { minYm, maxYm } = periodeYmBounds(periode);
  if (!minYm || !maxYm || ymCompare(minYm, maxYm) > 0) return [];
  const out = [];
  let y = parseInt(minYm.slice(0, 4), 10);
  let m = parseInt(minYm.slice(5, 7), 10);
  const endY = parseInt(maxYm.slice(0, 4), 10);
  const endM = parseInt(maxYm.slice(5, 7), 10);
  while (y < endY || (y === endY && m <= endM)) {
    out.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

export function monthCivilOverlapsPeriode(ym, periode) {
  if (!periode?.min || !periode?.max) return true;
  const start = `${ym}-01`;
  const end = lastDayOfMonthYmString(ym);
  if (!end) return true;
  return start <= periode.max && end >= periode.min;
}

export function currentYmLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function clampYmToPeriode(ym, periode) {
  const { minYm, maxYm } = periodeYmBounds(periode);
  if (!minYm || !maxYm) return ym || currentYmLocal();
  const y = ym || currentYmLocal();
  if (ymCompare(y, minYm) < 0) return minYm;
  if (ymCompare(y, maxYm) > 0) return maxYm;
  return y;
}

function sessionKey(compteNumero, periodeYm) {
  return `${normalizeNumeroCompte(compteNumero) || compteNumero}::${periodeYm}`;
}

export function listeSessionsRapprochement(compta) {
  return Array.isArray(compta?.rapprochementsBancaires) ? compta.rapprochementsBancaires : [];
}

export function getSessionRapprochement(compta, compteNumero, periodeYm) {
  const key = sessionKey(compteNumero, periodeYm);
  return listeSessionsRapprochement(compta).find(
    (s) => sessionKey(s.compteNumero, s.periodeYm) === key,
  );
}

export function ensureSessionRapprochement(compta, compteNumero, periodeYm) {
  const existing = getSessionRapprochement(compta, compteNumero, periodeYm);
  if (existing) return existing;
  return {
    id: newId('rbp'),
    compteNumero: normalizeNumeroCompte(compteNumero) || compteNumero,
    periodeYm,
    dateReleve: lastDayOfMonthYmString(periodeYm) || '',
    soldeReleveFin: null,
    lignesBanque: [],
    pointages: {},
    pointagesBanque: {},
    valideAt: null,
    gedDocumentId: null,
    gedArchiveAt: null,
  };
}

export function upsertSessionRapprochement(compta, session) {
  const next = JSON.parse(JSON.stringify(compta || {}));
  const list = Array.isArray(next.rapprochementsBancaires) ? [...next.rapprochementsBancaires] : [];
  const key = sessionKey(session.compteNumero, session.periodeYm);
  const idx = list.findIndex((s) => sessionKey(s.compteNumero, s.periodeYm) === key);
  const row = { ...session };
  if (idx >= 0) list[idx] = row;
  else list.push(row);
  next.rapprochementsBancaires = list;
  return next;
}

/** Écriture modifiable depuis le rapprochement (pas AN, pas lettrée). */
export function ecritureMouvementModifiable(compta, ecritureId) {
  const ec = (compta?.ecritures || []).find((e) => e.id === ecritureId);
  if (!ec) return { modifiable: false, motif: 'Écriture introuvable' };
  const jMap = journauxMapFromCompta(compta);
  if (ecritureEstJournalAn(ec, jMap)) {
    return { modifiable: false, motif: 'Écriture à-nouveaux (AN) — modification interdite' };
  }
  if (ecritureEstLettree(ec)) {
    return {
      modifiable: false,
      motif: 'Écriture lettrée — retirez le lettrage pour modifier',
    };
  }
  return { modifiable: true, motif: '' };
}

/**
 * Met à jour une ligne d’écriture (date, libellé, débit, crédit) depuis le rapprochement.
 * @returns {{ ok: boolean, compta?: object, error?: string }}
 */
export function modifierLigneMouvementCompta(compta, mouvement, field, raw) {
  const ecritureId = mouvement?.ecritureId;
  const ligneIndex = mouvement?.ligneIndex;
  const check = ecritureMouvementModifiable(compta, ecritureId);
  if (!check.modifiable) return { ok: false, error: check.motif };

  const next = JSON.parse(JSON.stringify(compta));
  const ec = (next.ecritures || []).find((e) => e.id === ecritureId);
  if (!ec) return { ok: false, error: 'Écriture introuvable' };
  const lignes = [...(ec.lignes || [])];
  if (ligneIndex < 0 || ligneIndex >= lignes.length) {
    return { ok: false, error: 'Ligne introuvable' };
  }
  const ln = { ...lignes[ligneIndex] };

  if (field === 'date') {
    const d = ymdNormalize(raw);
    if (!d) return { ok: false, error: 'Date invalide (JJ/MM/AAAA)' };
    ln.date = d;
  } else if (field === 'libelle') {
    ln.libelle = String(raw ?? '').trim();
  } else if (field === 'debit') {
    const v = parseMontantSaisie(raw);
    ln.debit = round2(Number.isFinite(v) ? v : 0);
    if (ln.debit > 0) ln.credit = 0;
  } else if (field === 'credit') {
    const v = parseMontantSaisie(raw);
    ln.credit = round2(Number.isFinite(v) ? v : 0);
    if (ln.credit > 0) ln.debit = 0;
  } else {
    return { ok: false, error: 'Champ inconnu' };
  }

  lignes[ligneIndex] = ln;
  ec.lignes = lignes;
  ec.totalDebit = round2(lignes.reduce((s, l) => s + (Number(l.debit) || 0), 0));
  ec.totalCredit = round2(lignes.reduce((s, l) => s + (Number(l.credit) || 0), 0));

  return { ok: true, compta: next };
}

export function nouvelleLigneVentilation(refDate = '', refPiece = '') {
  return {
    id: newId('vtl'),
    compteNumero: '',
    libelle: '',
    debit: 0,
    credit: 0,
    date: String(refDate || '').slice(0, 10),
    piece: String(refPiece || '').trim(),
  };
}

/**
 * Brouillon de ventilation : lignes 512 conservées + contreparties à répartir.
 */
export function buildVentilationDraft(compta, mouvement, compteBanque512) {
  const ec = (compta?.ecritures || []).find((e) => e.id === mouvement?.ecritureId);
  if (!ec) return null;
  const refLn = (ec.lignes || [])[mouvement.ligneIndex];
  const refDate = String(refLn?.date || ec.date || '').slice(0, 10);
  const refPiece = String(refLn?.piece ?? ec.piece ?? '').trim();
  const lignes512 = [];
  const lignesVentilation = [];
  for (let i = 0; i < (ec.lignes || []).length; i += 1) {
    const ln = ec.lignes[i];
    if (
      isCompteBanque512(ln.compteNumero) &&
      numerosCompteEgaux(ln.compteNumero, compteBanque512)
    ) {
      lignes512.push({
        ligneIndex: i,
        date: String(ln.date || refDate).slice(0, 10),
        libelle: ln.libelle || '',
        debit: ln.debit || 0,
        credit: ln.credit || 0,
      });
    } else {
      lignesVentilation.push({
        id: newId('vtl'),
        compteNumero: ln.compteNumero || '',
        libelle: ln.libelle || '',
        debit: ln.debit || 0,
        credit: ln.credit || 0,
        date: String(ln.date || refDate).slice(0, 10),
        piece: String(ln.piece ?? refPiece).trim(),
      });
    }
  }
  if (lignesVentilation.length === 0) {
    lignesVentilation.push(nouvelleLigneVentilation(refDate, refPiece));
  }
  return {
    ecritureId: ec.id,
    journalCode: ec.journalCode,
    refDate,
    refPiece,
    lignes512,
    lignesVentilation,
  };
}

export function totauxVentilationDraft(lignes512, lignesVentilation) {
  const d512 = round2((lignes512 || []).reduce((s, l) => s + (l.debit || 0), 0));
  const c512 = round2((lignes512 || []).reduce((s, l) => s + (l.credit || 0), 0));
  const dV = round2((lignesVentilation || []).reduce((s, l) => s + (l.debit || 0), 0));
  const cV = round2((lignesVentilation || []).reduce((s, l) => s + (l.credit || 0), 0));
  return {
    totalDebit: round2(d512 + dV),
    totalCredit: round2(c512 + cV),
    net512: round2(d512 - c512),
    netVent: round2(cV - dV),
    equilibree: round2(d512 + dV) === round2(c512 + cV),
  };
}

/**
 * Remplace les contreparties (hors 512) par les lignes ventilées ; conserve les 512.
 */
export function appliquerVentilationEcriture(compta, ecritureId, compteBanque512, lignesVentilation) {
  const check = ecritureMouvementModifiable(compta, ecritureId);
  if (!check.modifiable) return { ok: false, error: check.motif };
  if (!lignesVentilation?.length) {
    return { ok: false, error: 'Ajoutez au moins une ligne de ventilation' };
  }

  const next = JSON.parse(JSON.stringify(compta));
  const ec = (next.ecritures || []).find((e) => e.id === ecritureId);
  if (!ec) return { ok: false, error: 'Écriture introuvable' };

  const kept512 = (ec.lignes || []).filter(
    (ln) =>
      isCompteBanque512(ln.compteNumero) &&
      numerosCompteEgaux(ln.compteNumero, compteBanque512),
  );

  const ventLines = [];
  for (const v of lignesVentilation) {
    const num = normalizeNumeroCompte(v.compteNumero) || String(v.compteNumero || '').trim();
    if (!num) return { ok: false, error: 'Compte de ventilation requis sur chaque ligne' };
    if (isCompteBanque512(num)) {
      return { ok: false, error: 'Ventiler sur des comptes hors 512 (charge, tiers, etc.)' };
    }
    const debit = round2(parseMontantSaisie(v.debit) || 0);
    const credit = round2(parseMontantSaisie(v.credit) || 0);
    if (debit <= 0 && credit <= 0) {
      return { ok: false, error: 'Indiquez un débit ou un crédit sur chaque ligne ventilée' };
    }
    ventLines.push({
      compteNumero: num,
      libelle: String(v.libelle ?? '').trim(),
      debit: debit,
      credit: credit,
      date: String(v.date ?? '').slice(0, 10),
      piece: String(v.piece ?? '').trim(),
      lettrage: v.lettrage ?? null,
    });
  }

  ec.lignes = [...kept512, ...ventLines];
  const totalDebit = round2(ec.lignes.reduce((s, l) => s + (l.debit || 0), 0));
  const totalCredit = round2(ec.lignes.reduce((s, l) => s + (l.credit || 0), 0));
  if (totalDebit !== totalCredit) {
    return {
      ok: false,
      error: `Écriture déséquilibrée après ventilation (D ${formatMontant(totalDebit)} ≠ C ${formatMontant(totalCredit)})`,
    };
  }
  ec.totalDebit = totalDebit;
  ec.totalCredit = totalCredit;

  return { ok: true, compta: next };
}

/** Mouvements comptabilisés du compte sur le mois civil (inclus dans la période). */
export function mouvementsComptaPourMois(compta, compteNumero, periodeYm) {
  const fin = lastDayOfMonthYmString(periodeYm);
  const debut = `${periodeYm}-01`;
  if (!fin) return [];
  const plan = compta?.planComptable || [];
  const all = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  return all.filter((m) => {
    const d = String(m.date || '').slice(0, 10);
    if (!d || d < debut || d > fin) return false;
    return numerosCompteEgaux(m.compteNumero, compteNumero);
  });
}

/**
 * Index grand livre : clé mouvement → date de pointage (fin de mois du rapprochement ou date relevé).
 * @returns {Map<string, { dateYmd: string, periodeYm: string }>}
 */
export function indexPointagesRapprochementGrandLivre(compta, compteNumero) {
  const map = new Map();
  for (const s of listeSessionsRapprochement(compta)) {
    if (!numerosCompteEgaux(s.compteNumero, compteNumero)) continue;
    const ym = String(s.periodeYm || '').trim();
    if (!ym) continue;
    const dateReleve = ymdNormalize(s.dateReleve);
    const dateYmd = dateReleve || lastDayOfMonthYmString(ym);
    if (!dateYmd) continue;
    for (const [key, val] of Object.entries(s.pointages || {})) {
      if (!val || !String(key).trim()) continue;
      const prev = map.get(key);
      if (!prev || ymCompare(ym, prev.periodeYm) > 0) {
        map.set(key, { dateYmd, periodeYm: ym });
      }
    }
  }
  return map;
}

/** Ligne pointée dans au moins une session de rapprochement du compte. */
export function mouvementEstPointeRapprochement(compta, compteNumero, mouvementKey) {
  const key = String(mouvementKey || '').trim();
  if (!key) return false;
  for (const s of listeSessionsRapprochement(compta)) {
    if (!numerosCompteEgaux(s.compteNumero, compteNumero)) continue;
    if (s.pointages?.[key]) return true;
  }
  return false;
}

/**
 * Mouvements du mois + lignes des mois précédents (exercice) encore non pointées.
 * `rapportMoisPrecedent: true` sur les reports.
 */
export function mouvementsComptaPourRapprochementMois(
  compta,
  compteNumero,
  periodeYm,
  periodeExercice = null,
) {
  const fin = lastDayOfMonthYmString(periodeYm);
  const debut = `${periodeYm}-01`;
  if (!fin) return [];
  const { minYm } = periodeYmBounds(periodeExercice);
  const minDate = minYm ? `${minYm}-01` : '';
  const plan = compta?.planComptable || [];
  const all = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  const rows = [];
  for (const m of all) {
    if (!numerosCompteEgaux(m.compteNumero, compteNumero)) continue;
    const d = String(m.date || '').slice(0, 10);
    if (!d) continue;
    if (minDate && d < minDate) continue;
    const key = mouvementComptaKey(m);
    if (d >= debut && d <= fin) {
      rows.push({ ...m, rapportMoisPrecedent: false });
      continue;
    }
    if (d < debut && !mouvementEstPointeRapprochement(compta, compteNumero, key)) {
      rows.push({ ...m, rapportMoisPrecedent: true });
    }
  }
  rows.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return rows;
}

/** Solde cumulé comptable en fin de mois (toutes écritures ≤ dernier jour du mois). */
export function soldeComptaFinMois(compta, compteNumero, periodeYm) {
  const fin = lastDayOfMonthYmString(periodeYm);
  if (!fin) return 0;
  const plan = compta?.planComptable || [];
  const all = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  let solde = 0;
  for (const m of all) {
    const d = String(m.date || '').slice(0, 10);
    if (!d || d > fin) continue;
    if (!numerosCompteEgaux(m.compteNumero, compteNumero)) continue;
    solde = round2(solde + (m.debit || 0) - (m.credit || 0));
  }
  return solde;
}

export function netLigne(d, c) {
  return round2((d || 0) - (c || 0));
}

export function sessionMoisClotureGed(session) {
  return Boolean(session?.gedDocumentId && session?.gedArchiveAt);
}

/** Dernier mois (chronologique) archivé en GED pour un compte 512, ou null. */
export function dernierMoisRapprochementArchiveGed(compta, compteNumero) {
  let dernierYm = null;
  for (const s of listeSessionsRapprochement(compta)) {
    if (!numerosCompteEgaux(s.compteNumero, compteNumero)) continue;
    if (!sessionMoisClotureGed(s)) continue;
    if (!dernierYm || ymCompare(s.periodeYm, dernierYm) > 0) dernierYm = s.periodeYm;
  }
  return dernierYm;
}

/**
 * Déverrouillage GED autorisé uniquement sur le dernier rapprochement archivé du compte.
 * @returns {{ ok: true, session: object } | { ok: false, message: string, dernierMoisArchive?: string }}
 */
export function peutDeverrouillerRapprochementGed(compta, compteNumero, periodeYm) {
  const session = getSessionRapprochement(compta, compteNumero, periodeYm);
  if (!session || !sessionMoisClotureGed(session)) {
    return { ok: false, message: 'Ce mois n’est pas archivé en GED.' };
  }
  const dernier = dernierMoisRapprochementArchiveGed(compta, compteNumero);
  if (!dernier) {
    return { ok: false, message: 'Aucun rapprochement archivé en GED pour ce compte.' };
  }
  if (ymCompare(periodeYm, dernier) !== 0) {
    return {
      ok: false,
      message: `Seul le dernier rapprochement archivé (${formatMoisCivilFr(dernier)}) peut être déverrouillé.`,
      dernierMoisArchive: dernier,
    };
  }
  return { ok: true, session };
}

/** Retire le lien GED de la session (pointage à nouveau modifiable). */
export function deverrouillerSessionRapprochementGed(session) {
  return {
    ...session,
    gedDocumentId: null,
    gedArchiveAt: null,
    valideAt: null,
  };
}

/**
 * Index des documents GED non supprimables (rapprochement archivé / verrouillé).
 * @returns {Map<number, { compteNumero: string, periodeYm: string, message: string }>}
 */
export function indexDocumentsGedRapprochementVerrouilles(compta) {
  const byId = new Map();
  for (const s of listeSessionsRapprochement(compta)) {
    if (!sessionMoisClotureGed(s)) continue;
    const id = Number(s.gedDocumentId);
    if (!Number.isFinite(id) || id <= 0) continue;
    byId.set(id, {
      compteNumero: s.compteNumero,
      periodeYm: s.periodeYm,
      message: `Document lié au rapprochement bancaire verrouillé (${formatMoisCivilFr(s.periodeYm)}, compte ${s.compteNumero}). Déverrouillez le rapprochement en comptabilité pour pouvoir le supprimer.`,
    });
  }
  return byId;
}

/** @returns {{ ok: true } | { ok: false, message: string }} */
export function peutSupprimerDocumentGedRapprochement(compta, documentId) {
  const info = indexDocumentsGedRapprochementVerrouilles(compta).get(Number(documentId));
  if (!info) return { ok: true };
  return { ok: false, message: info.message };
}

/** Compte 512 ayant au moins un mouvement comptabilisé sur l’exercice. */
export function compteEligibleRapprochementBancaire(compta, compteNumero) {
  if (!isCompteBanque512(compteNumero)) return false;
  return comptesBanque512Mouvementes(compta).some((n) => numerosCompteEgaux(n, compteNumero));
}

/** Rapprochement requis uniquement s’il existe des mouvements comptables sur le mois. */
export function moisRapprochementRequis(compta, compteNumero, periodeYm) {
  if (!compteEligibleRapprochementBancaire(compta, compteNumero)) return false;
  return mouvementsComptaPourMois(compta, compteNumero, periodeYm).length > 0;
}

export function rapprochementMoisCloture(compta, compteNumero, periodeYm) {
  if (!moisRapprochementRequis(compta, compteNumero, periodeYm)) return true;
  const s = getSessionRapprochement(compta, compteNumero, periodeYm);
  return sessionMoisClotureGed(s);
}

/** Blocage navigation vers un mois si un mois antérieur requis n’est pas archivé en GED. */
export function peutAccederMoisRapprochement(compta, compteNumero, periodeYm, periodeExercice) {
  const months = enumerateMonthsYm(periodeExercice);
  for (const ym of months) {
    if (ymCompare(ym, periodeYm) >= 0) break;
    if (!monthCivilOverlapsPeriode(ym, periodeExercice)) continue;
    if (moisRapprochementRequis(compta, compteNumero, ym) && !rapprochementMoisCloture(compta, compteNumero, ym)) {
      return {
        ok: false,
        bloqueParYm: ym,
        message: `Le rapprochement de ${formatMoisCivilFr(ym)} doit être imprimé et archivé en GED (rubrique Trésorerie › Rapprochements) avant d’accéder à ${formatMoisCivilFr(periodeYm)}.`,
      };
    }
  }
  return { ok: true };
}

export function comptesBanque512Mouvementes(compta) {
  const plan = compta?.planComptable || [];
  const all = flattenMouvements(compta?.ecritures, compta?.journaux, plan);
  const nums = new Set();
  for (const m of all) {
    if (isCompteBanque512(m.compteNumero)) {
      nums.add(normalizeNumeroCompte(m.compteNumero) || String(m.compteNumero).trim());
    }
  }
  return [...nums].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
}

function mouvementPointe(session, m) {
  return Boolean(session?.pointages?.[mouvementComptaKey(m)]);
}

function ligneBanquePointee(session, lb) {
  return Boolean(session?.pointagesBanque?.[lb.id]);
}

/** Totaux débit / crédit / net des mouvements affichés (écritures compta du rapprochement). */
export function totauxMouvementsComptaRapprochement(mouvementsMois) {
  let totalDebit = 0;
  let totalCredit = 0;
  for (const m of mouvementsMois || []) {
    totalDebit += Number(m.debit) || 0;
    totalCredit += Number(m.credit) || 0;
  }
  return {
    totalDebit: round2(totalDebit),
    totalCredit: round2(totalCredit),
    net: round2(totalDebit - totalCredit),
  };
}

/**
 * Écart de rapprochement si toutes les écritures compta du tableau sont pointées
 * (seules les lignes relevé non cochées influencent encore le calcul).
 */
export function calculSiComptaToutPointe(calcul) {
  if (!calcul || calcul.soldeReleve == null) {
    return { soldeCalculeReleve: null, ecart: null, equilibre: false };
  }
  const soldeCalculeReleve = round2(calcul.soldeComptaFin + calcul.netBanqueNonPointe);
  const ecart = round2(calcul.soldeReleve - soldeCalculeReleve);
  return {
    soldeCalculeReleve,
    ecart,
    equilibre: Math.abs(ecart) < 0.01,
  };
}

/** Libellé de liaison compta → ligne relevé (ou pointage simple). */
export function libelleLiaisonPointageRapprochement(session, pointageVal) {
  if (pointageVal === true) return 'Pointé (sans ligne relevé)';
  if (pointageVal == null || pointageVal === false) return '—';
  const lb = (session?.lignesBanque || []).find((l) => l.id === pointageVal);
  if (!lb) return 'Relevé';
  const ref = String(lb.reference || '').trim();
  const lib = String(lb.libelle || '').trim();
  const detail = lib || ref || 'Ligne relevé';
  return `${formatDateRbAffichage(lb.date)} — ${detail}`;
}

/** Écritures comptables pointées pour l’état / annexe (tri date, pièce). */
export function ecrituresComptaPointeesRapprochement(session, mouvementsMois) {
  const pointees = (mouvementsMois || []).filter((m) => mouvementPointe(session, m));
  pointees.sort((a, b) => {
    const da = String(a.date || '');
    const db = String(b.date || '');
    if (da !== db) return da.localeCompare(db);
    return String(a.piece || '').localeCompare(String(b.piece || ''), 'fr');
  });
  return pointees.map((m) => ({
    mouvement: m,
    liaisonReleve: libelleLiaisonPointageRapprochement(
      session,
      session?.pointages?.[mouvementComptaKey(m)],
    ),
  }));
}

export function buildCalculRapprochement(session, mouvementsMois, soldeComptaFin) {
  const nonPointesCompta = (mouvementsMois || []).filter((m) => !mouvementPointe(session, m));
  const pointeesCompta = ecrituresComptaPointeesRapprochement(session, mouvementsMois);
  const netComptaNonPointe = round2(
    nonPointesCompta.reduce((s, m) => s + netLigne(m.debit, m.credit), 0),
  );
  const lignesBanque = session?.lignesBanque || [];
  const nonPointesBanque = lignesBanque.filter((lb) => !ligneBanquePointee(session, lb));
  const pointeesBanque = lignesBanque.filter((lb) => ligneBanquePointee(session, lb));
  const netBanqueNonPointe = round2(
    nonPointesBanque.reduce((s, lb) => s + netLigne(lb.debit, lb.credit), 0),
  );
  const soldeCalculeReleve = round2(soldeComptaFin - netComptaNonPointe + netBanqueNonPointe);
  const soldeReleve = session?.soldeReleveFin != null ? round2(Number(session.soldeReleveFin)) : null;
  const ecart = soldeReleve != null ? round2(soldeReleve - soldeCalculeReleve) : null;
  let totDebitPointes = 0;
  let totCreditPointes = 0;
  for (const { mouvement: m } of pointeesCompta) {
    totDebitPointes += Number(m.debit) || 0;
    totCreditPointes += Number(m.credit) || 0;
  }
  return {
    soldeComptaFin: round2(soldeComptaFin),
    netComptaNonPointe,
    netBanqueNonPointe,
    soldeCalculeReleve,
    soldeReleve,
    ecart,
    nonPointesCompta,
    nonPointesBanque,
    pointeesCompta,
    pointeesBanque,
    totauxPointeesCompta: {
      totalDebit: round2(totDebitPointes),
      totalCredit: round2(totCreditPointes),
      net: round2(totDebitPointes - totCreditPointes),
    },
    equilibre: ecart != null && Math.abs(ecart) < 0.01,
  };
}

export function peutValiderRapprochement(session, calcul) {
  if (!sessionMoisClotureGed(session)) return { ok: false, message: 'Archivez d’abord l’état en GED (impression obligatoire).' };
  if (!calcul.equilibre) {
    return {
      ok: false,
      message: `L’écart de rapprochement doit être nul (écart actuel : ${formatMontant(calcul.ecart)} €).`,
    };
  }
  return { ok: true };
}

/** Pointage automatique par montant et date (même jour). */
export function autoPointerRapprochement(session, mouvementsMois) {
  const next = JSON.parse(JSON.stringify(session));
  next.pointages = { ...(next.pointages || {}) };
  next.pointagesBanque = { ...(next.pointagesBanque || {}) };
  const banqueDispo = (next.lignesBanque || []).filter((lb) => !next.pointagesBanque[lb.id]);
  for (const m of mouvementsMois || []) {
    const key = mouvementComptaKey(m);
    if (next.pointages[key]) continue;
    const net = netLigne(m.debit, m.credit);
    const idx = banqueDispo.findIndex(
      (lb) =>
        String(lb.date || '').slice(0, 10) === String(m.date || '').slice(0, 10) &&
        netLigne(lb.debit, lb.credit) === net,
    );
    if (idx >= 0) {
      const lb = banqueDispo[idx];
      next.pointages[key] = lb.id;
      next.pointagesBanque[lb.id] = key;
      banqueDispo.splice(idx, 1);
    }
  }
  return next;
}

/**
 * Applique les étapes cochées de la finalisation automatique (copie session).
 * @param {object} steps — { compta?, pointageAuto?, releve? }
 */
export function appliquerFinalisationAutoSession(session, mouvementsMois, steps = {}) {
  let next = JSON.parse(JSON.stringify(session));
  next.pointages = { ...(next.pointages || {}) };
  next.pointagesBanque = { ...(next.pointagesBanque || {}) };

  if (steps.compta) {
    for (const m of mouvementsMois || []) {
      const key = mouvementComptaKey(m);
      if (!next.pointages[key]) next.pointages[key] = true;
    }
  }
  if (steps.pointageAuto) {
    next = autoPointerRapprochement(next, mouvementsMois);
  }
  if (steps.releve) {
    for (const lb of next.lignesBanque || []) {
      if (!next.pointagesBanque[lb.id]) next.pointagesBanque[lb.id] = true;
    }
  }
  return next;
}

export function nouvelleLigneBanque(date = '') {
  return {
    id: newId('rbq'),
    date: String(date || '').slice(0, 10),
    libelle: '',
    debit: 0,
    credit: 0,
    reference: '',
  };
}

function formatDateRbAffichage(ymd) {
  return formatDateFrCourt(ymd) || String(ymd ?? '').trim() || '—';
}

export function escapeHtmlRb(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatSensSolde(n) {
  const v = round2(n);
  if (v > 0) return `${formatMontant(v)} D`;
  if (v < 0) return `${formatMontant(-v)} C`;
  return '0,00';
}

/**
 * HTML imprimable — état de rapprochement bancaire mensuel.
 */
function rowEcritureComptaHtml(m, extraCols = '') {
  const lib =
    (m.rapportMoisPrecedent ? `${m.libelleLigne || ''} (report)` : m.libelleLigne) || '';
  return `<tr><td>${escapeHtmlRb(formatDateRbAffichage(m.date))}</td><td>${escapeHtmlRb(m.journalCode)}</td><td>${escapeHtmlRb(m.piece)}</td><td>${escapeHtmlRb(lib)}</td><td style="text-align:right">${formatMontant(m.debit)}</td><td style="text-align:right">${formatMontant(m.credit)}</td>${extraCols}</tr>`;
}

export function buildHtmlEtatRapprochement({
  raisonSociale = '',
  codeExercice = '',
  compteNumero = '',
  compteLibelle = '',
  periodeYm = '',
  calcul = {},
  session = {},
}) {
  const rowsCompta = (calcul.nonPointesCompta || [])
    .map((m) => rowEcritureComptaHtml(m))
    .join('');
  const rowsBanque = (calcul.nonPointesBanque || [])
    .map(
      (lb) =>
        `<tr><td>${escapeHtmlRb(formatDateRbAffichage(lb.date))}</td><td>${escapeHtmlRb(lb.reference)}</td><td>${escapeHtmlRb(lb.libelle)}</td><td style="text-align:right">${formatMontant(lb.debit)}</td><td style="text-align:right">${formatMontant(lb.credit)}</td></tr>`,
    )
    .join('');
  const pointees = calcul.pointeesCompta || [];
  const totPt = calcul.totauxPointeesCompta || { totalDebit: 0, totalCredit: 0, net: 0 };
  const rowsAnnexePointees = pointees
    .map(({ mouvement: m, liaisonReleve }) =>
      rowEcritureComptaHtml(
        m,
        `<td style="font-size:12px;color:#475569">${escapeHtmlRb(liaisonReleve)}</td>`,
      ),
    )
    .join('');
  const nbPointees = pointees.length;
  const titre = `Rapprochement bancaire — ${compteNumero} — ${formatMoisCivilFr(periodeYm)}`;
  const dateReleveFr = formatDateRbAffichage(
    session.dateReleve || lastDayOfMonthYmString(periodeYm),
  );
  const genereLeFr = formatDateRbAffichage(todayYmdLocal());
  return `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><title>${escapeHtmlRb(titre)}</title>
<style>
body{font-family:Segoe UI,system-ui,sans-serif;padding:28px;color:#0f172a;font-size:13px}
h1{font-size:1.35rem;margin:0 0 8px}
.meta{color:#475569;margin:0 0 20px}
table{width:100%;border-collapse:collapse;margin:12px 0}
th,td{border:1px solid #cbd5e1;padding:8px;text-align:left}
th{background:#e2e8f0}
.tot{font-weight:700;background:#f1f5f9}
.ecart.ok{color:#166534}.ecart.ko{color:#b91c1c}
.annexe{page-break-before:always;margin-top:28px;padding-top:8px;border-top:2px solid #1a4d7c}
.annexe h2{font-size:1.1rem;color:#1a4d7c;margin:0 0 8px}
.annexe-intro{color:#475569;font-size:12px;margin:0 0 12px}
@media print{.noprint{display:none}.annexe{page-break-before:always}}
</style></head><body>
<h1>État de rapprochement bancaire</h1>
<p class="meta"><strong>${escapeHtmlRb(raisonSociale)}</strong> · Exercice ${escapeHtmlRb(codeExercice)} · Compte <strong>${escapeHtmlRb(compteNumero)}</strong> ${escapeHtmlRb(compteLibelle)}<br>
Période : <strong>${escapeHtmlRb(formatMoisCivilFr(periodeYm))}</strong> · Date relevé : ${escapeHtmlRb(dateReleveFr)} · Généré le ${escapeHtmlRb(genereLeFr)}</p>
<table>
<tr><th colspan="2">Synthèse</th></tr>
<tr><td>Solde comptable fin de mois</td><td style="text-align:right">${formatSensSolde(calcul.soldeComptaFin)}</td></tr>
<tr><td>Écritures comptables non rapprochées (net)</td><td style="text-align:right">${formatMontant(calcul.netComptaNonPointe)}</td></tr>
<tr><td>Opérations banque non en comptabilité (net)</td><td style="text-align:right">${formatMontant(calcul.netBanqueNonPointe)}</td></tr>
<tr class="tot"><td>Solde bancaire calculé</td><td style="text-align:right">${formatSensSolde(calcul.soldeCalculeReleve)}</td></tr>
<tr class="tot"><td>Solde relevé bancaire (saisi)</td><td style="text-align:right">${calcul.soldeReleve != null ? formatSensSolde(calcul.soldeReleve) : '—'}</td></tr>
<tr class="tot"><td class="ecart ${calcul.equilibre ? 'ok' : 'ko'}">Écart de rapprochement</td><td style="text-align:right" class="ecart ${calcul.equilibre ? 'ok' : 'ko'}">${calcul.ecart != null ? formatMontant(calcul.ecart) + ' €' : '—'}</td></tr>
</table>
<h2>Écritures comptables non rapprochées</h2>
<table><thead><tr><th>Date</th><th>Jnl</th><th>Pièce</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
<tbody>${rowsCompta || '<tr><td colspan="6">Aucune</td></tr>'}</tbody></table>
<h2>Opérations banque non en comptabilité</h2>
<table><thead><tr><th>Date</th><th>Réf.</th><th>Libellé</th><th>Débit</th><th>Crédit</th></tr></thead>
<tbody>${rowsBanque || '<tr><td colspan="5">Aucune</td></tr>'}</tbody></table>
<section class="annexe">
<h2>Annexe — Écritures comptables pointées</h2>
<p class="annexe-intro">${nbPointees} écriture${nbPointees > 1 ? 's' : ''} comptable${nbPointees > 1 ? 's' : ''} pointée${nbPointees > 1 ? 's' : ''} pour ${escapeHtmlRb(formatMoisCivilFr(periodeYm))} (y compris reports des mois précédents).</p>
<table><thead><tr><th>Date</th><th>Jnl</th><th>Pièce</th><th>Libellé</th><th>Débit</th><th>Crédit</th><th>Liaison relevé</th></tr></thead>
<tbody>${rowsAnnexePointees || '<tr><td colspan="7">Aucune écriture pointée</td></tr>'}</tbody>
<tfoot><tr class="tot"><td colspan="4">Total pointé</td><td style="text-align:right">${formatMontant(totPt.totalDebit)}</td><td style="text-align:right">${formatMontant(totPt.totalCredit)}</td><td style="text-align:right">Net ${formatMontant(totPt.net)}</td></tr></tfoot>
</table>
</section>
<p class="noprint"><button onclick="window.print()">Imprimer</button></p>
<script>window.onload=function(){setTimeout(function(){try{window.print();}catch(e){}},400);}</script>
</body></html>`;
}

export function gedTagsRapprochement(compteNumero, periodeYm) {
  return [
    'rapprochement-bancaire',
    `compte:${normalizeNumeroCompte(compteNumero) || compteNumero}`,
    `periode:${periodeYm}`,
  ];
}
