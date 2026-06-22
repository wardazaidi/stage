/**
 * Saisie manuelle d’écritures OD et trésorerie (journal BQ) en brouillard.
 */
import { newId, round2 } from './comptabiliteTypes.js';
import { todayYmdLocal, ymdNormalize } from './saisieDateFr.js';
import { formatNumeroComptePcg, numerosCompteEgaux } from './pcgDefaults.js';
import { parseMontantSaisie } from './saisieAchatsChain.js';

const SAISIE_ECR_STATUT = {
  BROUILLARD: 'brouillard',
  BROUILLON: 'brouillon',
  COMPTABILISE: 'comptabilise',
};

export const JOURNAL_SAISIE_MANUELLE = {
  OD: 'OD',
  BANQUE: 'BQ',
  /** @deprecated Plus proposé en saisie — conservé pour données existantes */
  CAISSE: 'CAI',
};

export function compteBanqueTresorerie(compta) {
  return formatNumeroComptePcg(compta?.parametres?.compteBanque || '512000');
}

export function isJournalTresorerie(journalCode) {
  const code = String(journalCode || '').trim().toUpperCase();
  return code === JOURNAL_SAISIE_MANUELLE.BANQUE || code === JOURNAL_SAISIE_MANUELLE.CAISSE;
}

export function isLigneContrepartieBanque(ligne, compteBanque) {
  const num = String(ligne?.compteNumero || '').trim();
  return Boolean(num) && numerosCompteEgaux(num, compteBanque);
}

/** Sépare lignes de mouvement et lignes banque 512 (une par date possible). */
export function splitLignesTresorerie(lignes, compteBanque) {
  const mouvements = [];
  const banqueLignes = [];
  for (const ln of lignes || []) {
    if (isLigneContrepartieBanque(ln, compteBanque)) {
      banqueLignes.push(ln);
    } else {
      mouvements.push(ln);
    }
  }
  return { mouvements, banque: banqueLignes[0] ?? null, banqueLignes };
}

/** Date YYYY-MM-DD d’une ligne mouvement (défaut = date d’écriture). */
export function dateLigneMouvement(ligne, defaultDate) {
  const d = ymdNormalize(ligne?.date) || ymdNormalize(defaultDate) || todayYmdLocal();
  return d;
}

/** Pièce d’une ligne mouvement trésorerie (saisie ligne par ligne uniquement). */
export function pieceLigneMouvement(ligne) {
  return String(ligne?.piece ?? '').trim();
}

export function ligneMouvementVide(libelle = '', date = todayYmdLocal()) {
  return {
    compteNumero: '',
    libelle,
    piece: '',
    debit: 0,
    credit: 0,
    date: dateLigneMouvement({ date }, date),
  };
}

/**
 * Recalcule l’écriture et injecte la contrepartie banque (512) pour équilibrer les mouvements.
 */
export function appliquerContrepartieBanque(ecriture, compta) {
  const compteBanque = compteBanqueTresorerie(compta);
  const defaultDate = dateLigneMouvement({}, ecriture?.date);
  const { mouvements } = splitLignesTresorerie(ecriture?.lignes, compteBanque);
  const mv =
    mouvements.length > 0
      ? mouvements.map((ln) => ({
          ...ln,
          date: dateLigneMouvement(ln, defaultDate),
          piece: pieceLigneMouvement(ln),
          compteNumero: String(ln.compteNumero || '').trim(),
          libelle: String(ln.libelle || '').trim(),
          debit: round2(parseMontantSaisie(ln.debit) || 0),
          credit: round2(parseMontantSaisie(ln.credit) || 0),
        }))
      : [ligneMouvementVide('', defaultDate)];

  const byDate = new Map();
  for (const ln of mv) {
    const d = ln.date;
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d).push(ln);
  }

  const banqueLignes = [];
  for (const [date, lines] of [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const sumDebit = round2(lines.reduce((s, l) => s + (l.debit || 0), 0));
    const sumCredit = round2(lines.reduce((s, l) => s + (l.credit || 0), 0));
    const ecart = round2(sumDebit - sumCredit);
    const pieceBanque = lines.map((l) => pieceLigneMouvement(l)).find(Boolean) || '';
    const libelleBanque =
      lines.map((l) => String(l.libelle || '').trim()).find(Boolean) || '';
    const banqueBase = {
      compteNumero: compteBanque,
      libelle: libelleBanque,
      piece: pieceBanque,
      date,
    };
    if (ecart > 0) {
      banqueLignes.push({ ...banqueBase, debit: 0, credit: ecart });
    } else if (ecart < 0) {
      banqueLignes.push({ ...banqueBase, debit: -ecart, credit: 0 });
    } else {
      banqueLignes.push({ ...banqueBase, debit: 0, credit: 0 });
    }
  }

  const datesTriees = [...byDate.keys()].sort();

  const libelleResume = mv.map((l) => String(l.libelle || '').trim()).find(Boolean) || '';

  return recalcEcritureDraft({
    ...ecriture,
    journalCode: JOURNAL_SAISIE_MANUELLE.BANQUE,
    date: datesTriees[0] || defaultDate,
    libelle: libelleResume,
    piece: '',
    lignes: [...mv, ...banqueLignes],
  });
}

export function recalcEcritureDraft(ecriture) {
  const ec = { ...ecriture, lignes: [...(ecriture.lignes || [])] };
  const isTreso = isJournalTresorerie(ec.journalCode);
  ec.lignes = ec.lignes.map((ln) => ({
    ...ln,
    debit: round2(parseMontantSaisie(ln.debit) || 0),
    credit: round2(parseMontantSaisie(ln.credit) || 0),
    compteNumero: String(ln.compteNumero || '').trim(),
    libelle: isTreso
      ? String(ln.libelle ?? '').trim()
      : String(ln.libelle || ec.libelle || '').trim(),
    ...(isTreso
      ? {
          date: String(ln.date ?? '').slice(0, 10),
          piece: String(ln.piece ?? '').trim(),
        }
      : {
          ...(ln.date != null ? { date: String(ln.date).slice(0, 10) } : {}),
          ...(ln.piece != null ? { piece: String(ln.piece).trim() } : {}),
        }),
  }));
  ec.totalDebit = round2(ec.lignes.reduce((s, l) => s + (l.debit || 0), 0));
  ec.totalCredit = round2(ec.lignes.reduce((s, l) => s + (l.credit || 0), 0));
  return ec;
}

export function ecritureDraftEquilibree(ecriture) {
  const ec = recalcEcritureDraft(ecriture);
  return ec.totalDebit === ec.totalCredit && ec.totalDebit > 0;
}

/** Écriture trésorerie prête : mouvements saisis + équilibre avec banque auto. */
export function ecritureTresoreriePrette(ecriture, compta) {
  const ec = appliquerContrepartieBanque(recalcEcritureDraft(ecriture || {}), compta);
  const compteBanque = compteBanqueTresorerie(compta);
  const { mouvements } = splitLignesTresorerie(ec.lignes, compteBanque);
  const avecMontant = mouvements.filter(
    (ln) => (ln.debit || 0) > 0 || (ln.credit || 0) > 0,
  );
  const hasMontant = avecMontant.length > 0;
  const hasCompte = avecMontant.every((ln) => String(ln.compteNumero || '').trim());
  const libellesOk = avecMontant.every((ln) => String(ln.libelle || '').trim());
  const piecesOk = avecMontant.every((ln) => String(ln.piece || '').trim());
  const datesOk = mouvements.every((ln) => Boolean(ymdNormalize(ln.date)));
  return (
    hasMontant && hasCompte && libellesOk && piecesOk && datesOk && ecritureDraftEquilibree(ec)
  );
}

export function newEcritureTresorerieVide(compta) {
  const code = JOURNAL_SAISIE_MANUELLE.BANQUE;
  const journal =
    (compta?.journaux || []).find((j) => j.code === code && j.actif !== false) ||
    (compta?.journaux || []).find((j) => j.code === code);
  const ecriture = {
    id: newId('ecr'),
    journalId: journal?.id || null,
    journalCode: journal?.code || code,
    journalLibelle: journal?.libelle || 'Banque',
    date: todayYmdLocal(),
    libelle: '',
    piece: '',
    source: 'tresorerie',
    lignes: [ligneMouvementVide()],
    totalDebit: 0,
    totalCredit: 0,
  };
  return appliquerContrepartieBanque(ecriture, compta);
}

export function newEcritureManuelleVide(compta, journalCode) {
  const code = String(journalCode || 'OD').trim().toUpperCase();
  if (isJournalTresorerie(code)) {
    return newEcritureTresorerieVide(compta);
  }
  const journal =
    (compta?.journaux || []).find((j) => j.code === code && j.actif !== false) ||
    (compta?.journaux || []).find((j) => j.code === code);
  const ecriture = recalcEcritureDraft({
    id: newId('ecr'),
    journalId: journal?.id || null,
    journalCode: journal?.code || code,
    journalLibelle: journal?.libelle || code,
    date: todayYmdLocal(),
    piece: '',
    libelle: '',
    source: 'od',
    lignes: [
      { compteNumero: '', libelle: '', debit: 0, credit: 0 },
      { compteNumero: '', libelle: '', debit: 0, credit: 0 },
    ],
    totalDebit: 0,
    totalCredit: 0,
  });
  return ecriture;
}

export function newSaisieEcritureManuelle(compta, journalCode) {
  const code = String(journalCode || 'OD').trim().toUpperCase();
  const ecriture = newEcritureManuelleVide(compta, code);
  return {
    id: newId('sec'),
    statut: SAISIE_ECR_STATUT.BROUILLARD,
    ecriture,
    ecritureId: null,
    origin: isJournalTresorerie(code) ? 'saisie-tresorerie' : 'saisie-od',
    libelleResume: isJournalTresorerie(code)
      ? ''
      : ecriture.libelle || 'Nouvelle écriture',
    createdAt: new Date().toISOString(),
  };
}

export function ajouterSaisieEcritureManuelle(compta, journalCode) {
  const next = JSON.parse(JSON.stringify(compta));
  if (!Array.isArray(next.saisieEcritures)) next.saisieEcritures = [];
  const row = newSaisieEcritureManuelle(next, journalCode);
  next.saisieEcritures.push(row);
  return { ok: true, compta: next, saisie: row };
}

function finalizeEcritureDraft(ecriture, compta) {
  let ec = recalcEcritureDraft(ecriture);
  if (isJournalTresorerie(ec.journalCode)) {
    ec = appliquerContrepartieBanque(ec, compta);
  }
  return ec;
}

export function mettreAJourSaisieEcritureManuelle(compta, saisieId, patch) {
  const next = JSON.parse(JSON.stringify(compta));
  const idx = (next.saisieEcritures || []).findIndex((s) => s.id === saisieId);
  if (idx < 0) return { ok: false, error: 'Écriture introuvable' };
  const row = next.saisieEcritures[idx];
  if (row.statut !== SAISIE_ECR_STATUT.BROUILLARD) {
    return { ok: false, error: 'Seules les écritures en brouillard sont modifiables' };
  }
  let ecriture = { ...(row.ecriture || {}), ...(patch.ecriture || patch) };
  if (patch.ecriture?.lignes) ecriture.lignes = patch.ecriture.lignes;
  ecriture = finalizeEcritureDraft(ecriture, next);
  const resume =
    isJournalTresorerie(ecriture.journalCode)
      ? String(ecriture.libelle || row.libelleResume || '').trim()
      : String(ecriture.libelle || row.libelleResume || 'Écriture').trim();
  next.saisieEcritures[idx] = {
    ...row,
    ecriture,
    libelleResume: resume,
  };
  return { ok: true, compta: next, saisie: next.saisieEcritures[idx] };
}

/** Normalise les brouillards BQ/CAI : journal BQ + contrepartie 512 recalculée. */
export function normaliserEcrituresTresorerieBrouillard(compta) {
  if (!compta?.saisieEcritures?.length) return compta;
  let changed = false;
  const compteBanque = compteBanqueTresorerie(compta);
  compta.saisieEcritures = compta.saisieEcritures.map((s) => {
    if (s.statut !== SAISIE_ECR_STATUT.BROUILLARD || !isJournalTresorerie(s.ecriture?.journalCode)) {
      return s;
    }
    const ec0 = s.ecriture || {};
    const { mouvements } = splitLignesTresorerie(ec0.lignes, compteBanque);
    const mvNettoyes = mouvements.map((ln) => ({
      ...ln,
      libelle: String(ln.libelle ?? '').trim(),
      piece: String(ln.piece ?? '').trim(),
    }));
    const ec = finalizeEcritureDraft({
      ...ec0,
      libelle: '',
      piece: '',
      lignes: mvNettoyes,
    });
    const resume = mvNettoyes.map((l) => String(l.libelle || '').trim()).find(Boolean) || '';
    if (JSON.stringify(ec) !== JSON.stringify(s.ecriture) || s.libelleResume !== resume) {
      changed = true;
    }
    return { ...s, ecriture: ec, libelleResume: resume };
  });
  return changed ? compta : compta;
}

export function supprimerSaisieEcritureManuelle(compta, saisieId) {
  const next = JSON.parse(JSON.stringify(compta));
  const row = (next.saisieEcritures || []).find((s) => s.id === saisieId);
  if (!row) return { ok: false, error: 'Écriture introuvable' };
  if (row.statut === SAISIE_ECR_STATUT.COMPTABILISE) {
    return { ok: false, error: 'Écriture comptabilisée — décomptabilisez d’abord' };
  }
  next.saisieEcritures = (next.saisieEcritures || []).filter((s) => s.id !== saisieId);
  return { ok: true, compta: next };
}

export function listSaisiesEcrituresBrouillardParJournal(compta, journalCodes) {
  const codes = new Set((journalCodes || []).map((c) => String(c).toUpperCase()));
  return (compta?.saisieEcritures || []).filter((s) => {
    if (s.statut !== SAISIE_ECR_STATUT.BROUILLARD) return false;
    const jc = String(s.ecriture?.journalCode || '').toUpperCase();
    return codes.has(jc);
  });
}
