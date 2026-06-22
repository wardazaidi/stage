/**
 * Copie / extourne d’écritures comptabilisées vers le brouillard de saisie.
 */
import { newId, round2 } from './comptabiliteTypes.js';
import { todayYmdLocal, ymdNormalize } from './saisieDateFr.js';
import {
  appliquerContrepartieBanque,
  isJournalTresorerie,
  recalcEcritureDraft,
} from './saisieEcritureManuelle.js';
import { ajouterSaisieEcritureBrouillard, ecritureEstJournalAn } from './comptabiliteEngine.js';

function journauxMap(compta) {
  return new Map((compta?.journaux || []).filter((j) => j?.id).map((j) => [j.id, j]));
}

/** Inverse débit / crédit de chaque ligne (sans lettrage). */
export function inverserLignesEcriture(lignes) {
  return (lignes || []).map((ln) => {
    const next = { ...ln };
    delete next.lettrage;
    delete next.pointageRapprochement;
    next.debit = round2(Number(ln.credit) || 0);
    next.credit = round2(Number(ln.debit) || 0);
    next.lettrage = '';
    return next;
  });
}

/**
 * Prépare une copie brouillard à partir d’une écriture source (journal ou brouillard).
 * @param {object} source
 * @param {{ date?: string, extourne?: boolean }} opts
 */
export function preparerEcritureCopie(source, { date, extourne = false } = {}) {
  const ec = JSON.parse(JSON.stringify(source || {}));
  ec.id = newId('ecr');
  const dateYmd = ymdNormalize(date) || ymdNormalize(ec.date) || todayYmdLocal();
  ec.date = dateYmd;

  const isTreso = isJournalTresorerie(ec.journalCode);
  let lignes = (ec.lignes || []).map((ln) => {
    const base = { ...ln };
    delete base.lettrage;
    delete base.pointageRapprochement;
    if (isTreso || ln.date != null) {
      base.date = dateYmd;
    }
    return base;
  });

  if (extourne) {
    lignes = inverserLignesEcriture(lignes);
    const lib = String(ec.libelle || '').trim();
    ec.libelle =
      lib && !/^extourne\b/i.test(lib) ? `Extourne — ${lib}` : lib || 'Extourne';
    const p = String(ec.piece || '').trim();
    ec.piece = p && !/-EXT$/i.test(p) ? `${p}-EXT` : p || '';
  } else {
    const p = String(ec.piece || '').trim();
    ec.piece = p && !/-COPIE$/i.test(p) ? `${p}-COPIE` : p || '';
  }

  ec.lignes = lignes;
  delete ec.ecritureId;
  return ec;
}

/** Recalcule totaux et contrepartie banque si besoin. */
export function finaliserEcritureBrouillardDraft(ecriture, compta) {
  let ec = recalcEcritureDraft(ecriture);
  if (isJournalTresorerie(ec.journalCode)) {
    ec = appliquerContrepartieBanque(ec, compta);
  }
  return recalcEcritureDraft(ec);
}

/** Inverse une écriture en cours de saisie (brouillard). */
export function inverserEcritureDraft(ecriture, compta) {
  const ec = {
    ...ecriture,
    lignes: inverserLignesEcriture(ecriture?.lignes),
  };
  return finaliserEcritureBrouillardDraft(ec, compta);
}

/**
 * @param {object} compta
 * @param {string} ecritureId
 * @param {{ date?: string, extourne?: boolean }} opts
 */
export function copierEcritureComptabiliseeVersBrouillard(compta, ecritureId, opts = {}) {
  const { date, extourne = false } = opts;
  const ecSrc = (compta?.ecritures || []).find((e) => e?.id === ecritureId);
  if (!ecSrc) return { ok: false, error: 'Écriture introuvable' };
  const jMap = journauxMap(compta);
  if (ecritureEstJournalAn(ecSrc, jMap)) {
    return {
      ok: false,
      error:
        'Les écritures du journal AN ne peuvent pas être dupliquées ni extournées depuis le grand livre.',
    };
  }
  let draft = preparerEcritureCopie(ecSrc, { date, extourne });
  draft = finaliserEcritureBrouillardDraft(draft, compta);
  if (draft.totalDebit !== draft.totalCredit || draft.totalDebit <= 0) {
    return { ok: false, error: 'Écriture déséquilibrée après préparation' };
  }
  const r = ajouterSaisieEcritureBrouillard(compta, draft, {
    origin: extourne ? 'extourne-gl' : 'copie-gl',
    libelleResume: draft.libelle || (extourne ? 'Extourne' : 'Copie écriture'),
  });
  if (!r.ok) return { ok: false, error: r.message || 'Ajout au brouillard impossible' };
  return { ok: true, compta: r.compta, saisieId: r.saisieId, ecriture: draft };
}

export function dupliquerEcritureVersBrouillard(compta, ecritureId, date) {
  return copierEcritureComptabiliseeVersBrouillard(compta, ecritureId, { date, extourne: false });
}

export function extournerEcritureVersBrouillard(compta, ecritureId, date) {
  return copierEcritureComptabiliseeVersBrouillard(compta, ecritureId, { date, extourne: true });
}

/** Onglet saisie cible (od | tresorerie) ou null. */
export function saisieKindPourJournalCode(journalCode) {
  const code = String(journalCode || '').trim().toUpperCase();
  if (code === 'OD') return 'od';
  if (isJournalTresorerie(code)) return 'tresorerie';
  return null;
}
