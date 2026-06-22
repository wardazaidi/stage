import { formatMontant, round2 } from './comptabiliteTypes.js';
import { ymdNormalize } from './saisieDateFr.js';

/** Ordre des champs saisissables (ligne achat, hors statut / actions). */
export const SAISIE_ACHAT_FIELDS = [
  'date',
  'fournisseur',
  'numeroFacture',
  'ttc',
  'codeTva',
  'compteCharge',
  'libelle',
];

/**
 * Normalise une saisie montant FR : virgule décimale, espaces milliers ;
 * le point seul est traité comme une virgule décimale (ex. 1234.56 → 1234,56).
 * @returns {string} chaîne pour Number()
 */
export function normalizeMontantFrSaisie(raw) {
  let s = String(raw ?? '').trim().replace(/\s/g, '');
  if (!s) return '';
  const neg = s.startsWith('-');
  if (neg) s = s.slice(1);
  if (!s) return '';

  const sign = (body) => (neg && body ? `-${body}` : body);

  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');

  if (lastComma >= 0 && lastDot >= 0) {
    if (lastComma > lastDot) {
      return sign(s.replace(/\./g, '').replace(',', '.'));
    }
    return sign(s.replace(/,/g, ''));
  }

  if (lastComma >= 0) {
    const intPart = s.slice(0, lastComma).replace(/,/g, '');
    const decPart = s.slice(lastComma + 1);
    return sign(`${intPart}.${decPart}`);
  }

  if (lastDot >= 0) {
    const dots = (s.match(/\./g) || []).length;
    if (dots === 1) {
      return sign(s);
    }
    const intPart = s.slice(0, lastDot).replace(/\./g, '');
    const decPart = s.slice(lastDot + 1);
    if (decPart.length <= 2) {
      return sign(`${intPart}.${decPart}`);
    }
    return sign(s.replace(/\./g, ''));
  }

  return sign(s);
}

/**
 * Parse un montant saisi (virgule décimale, espaces, point = virgule si seul séparateur).
 * @returns {number|string} nombre arrondi ou chaîne d’origine si invalide non vide
 */
export function parseMontantSaisie(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  const normalized = normalizeMontantFrSaisie(trimmed);
  const n = Number(normalized);
  if (!Number.isFinite(n)) return raw;
  return round2(n);
}

/** Affichage formaté du HT (ex. 1 234,56) hors saisie active. */
export function formatMontantHtAffichage(ht) {
  if (ht === '' || ht == null) return '';
  const parsed = parseMontantSaisie(ht);
  if (parsed === '') return '';
  if (typeof parsed === 'string') return String(ht).trim();
  return formatMontant(parsed);
}

/** Valeur brute pour édition (virgule décimale). */
export function htValeurPourEdition(ht) {
  if (ht === '' || ht == null) return '';
  if (typeof ht === 'number' && Number.isFinite(ht)) {
    const s = String(ht);
    const dot = s.indexOf('.');
    if (dot < 0) return s;
    return `${s.slice(0, dot)},${s.slice(dot + 1)}`;
  }
  const parsed = parseMontantSaisie(ht);
  if (parsed === '') return String(ht).trim();
  if (typeof parsed === 'string') return String(ht).trim();
  const s = String(parsed);
  const dot = s.indexOf('.');
  if (dot < 0) return s;
  return `${s.slice(0, dot)},${s.slice(dot + 1)}`;
}

export function nextSaisieAchatField(fieldId) {
  const idx = SAISIE_ACHAT_FIELDS.indexOf(fieldId);
  if (idx < 0 || idx >= SAISIE_ACHAT_FIELDS.length - 1) return null;
  return SAISIE_ACHAT_FIELDS[idx + 1];
}

export function prevSaisieAchatField(fieldId) {
  const idx = SAISIE_ACHAT_FIELDS.indexOf(fieldId);
  if (idx <= 0) return null;
  return SAISIE_ACHAT_FIELDS[idx - 1];
}

/** Indices des lignes `saisieAchats` en statut brouillard. */
export function listBrouillardRowIndices(compta) {
  const indices = [];
  (compta?.saisieAchats || []).forEach((l, i) => {
    if (l?.statut === 'brouillard') indices.push(i);
  });
  return indices;
}

/**
 * Indices dans le tableau source, dans l’ordre d’affichage (groupes en cours → présentes).
 * @param {object[]} allLignes
 * @param {string[]} orderedIds
 * @param {string} statut
 */
export function brouillardRowIndicesFromDisplayOrder(allLignes, orderedIds, statut = 'brouillard') {
  const byId = new Map();
  (allLignes || []).forEach((l, i) => {
    if (l?.statut === statut && l.id != null) byId.set(l.id, i);
  });
  const out = [];
  for (const id of orderedIds || []) {
    const idx = byId.get(id);
    if (idx != null) out.push(idx);
  }
  return out;
}

/**
 * Ligne précédente / suivante / première / dernière dans une séquence d’indices.
 * @param {number[]} orderIndices
 * @param {number} currentIndex
 * @param {-1|1|'first'|'last'} delta
 */
export function adjacentIndexInOrder(orderIndices, currentIndex, delta) {
  if (!orderIndices?.length) return null;
  if (delta === 'first') return orderIndices[0];
  if (delta === 'last') return orderIndices[orderIndices.length - 1];
  if (delta !== 1 && delta !== -1) return null;
  let pos = orderIndices.indexOf(currentIndex);
  if (pos < 0) return delta > 0 ? orderIndices[0] : orderIndices[orderIndices.length - 1];
  pos += delta;
  if (pos < 0 || pos >= orderIndices.length) return null;
  return orderIndices[pos];
}

/**
 * Ligne brouillard précédente (-1) ou suivante (+1) ; null si hors limites.
 * @param {object} compta
 * @param {number} currentRowIndex index dans saisieAchats
 * @param {-1|1|'first'|'last'} delta
 * @param {number[]} [orderIndices] ordre d’affichage (sinon ordre tableau)
 */
export function adjacentBrouillardRowIndex(compta, currentRowIndex, delta, orderIndices) {
  const rows =
    orderIndices?.length > 0 ? orderIndices : listBrouillardRowIndices(compta);
  return adjacentIndexInOrder(rows, currentRowIndex, delta);
}

/** Liste fournisseur ouverte : ne pas voler ↑/↓ pour la navigation lignes. */
export function isSuggestionListNavActive(activeElement) {
  return Boolean(activeElement?.closest?.('[data-suggestion-open="true"]'));
}

/** Champ suivant / précédent dans la chaîne de saisie. */
export function nextFieldInOrder(fields, fieldId, delta) {
  const idx = fields.indexOf(fieldId);
  if (idx < 0) return null;
  const next = idx + delta;
  if (next < 0 || next >= fields.length) return null;
  return fields[next];
}

/**
 * Déplacement horizontal entre champs (↑/↓ réservés aux lignes).
 * @param {string[]} [fields]
 * @returns {-1|1|null}
 */
export function saisieAchatColNavDelta(e, fieldId, fields = SAISIE_ACHAT_FIELDS) {
  if (!e || e.altKey || e.metaKey || e.ctrlKey) return null;
  if (isSuggestionListNavActive(e.target)) return null;
  const k = e.key;
  if (k !== 'ArrowLeft' && k !== 'ArrowRight') return null;
  if (fieldId === 'codeTva') return null;
  const idx = fields.indexOf(fieldId);
  if (idx < 0) return null;
  if (k === 'ArrowLeft') return idx <= 0 ? null : -1;
  return idx >= fields.length - 1 ? null : 1;
}

/** Valeur « remplie » d’un champ ligne achat (pour P / S sans focus dans le tableau). */
export function saisieAchatLigneFieldFilled(ligne, fieldId) {
  if (!ligne || !fieldId) return false;
  switch (fieldId) {
    case 'date':
      return Boolean(ymdNormalize(ligne.dateFacture));
    case 'fournisseur':
      return Boolean(String(ligne.fournisseur ?? '').trim());
    case 'numeroFacture':
      return Boolean(String(ligne.numeroFacture ?? '').trim());
    case 'ttc': {
      const ttc = ligne.ttc;
      return ttc !== '' && ttc != null && Number.isFinite(Number(ttc)) && Number(ttc) !== 0;
    }
    case 'codeTva':
      return Boolean(String(ligne.codeTvaId ?? '').trim());
    case 'compteCharge':
      return Boolean(String(ligne.compteCharge ?? '').trim());
    case 'libelle':
      return Boolean(String(ligne.libelle ?? '').trim());
    default:
      return false;
  }
}

function saisieAchatFieldFilledFromElement(el) {
  return (
    el &&
    (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') &&
    String(el.value ?? '').trim().length > 0
  );
}

/**
 * Contexte navigation brouillard : champ sous le focus, ou ligne/colonne mémorisées.
 * @returns {{ rowIndex: number, fieldId: string, fieldFilled: boolean }|null}
 */
export function resolveBrouillardNavTarget({
  tableEl,
  activeElement,
  fallbackRow,
  fallbackField,
  compta,
  rowAttr = 'data-achat-row',
  fieldAttr = 'data-achat-field',
  getLigne,
  statut = 'brouillard',
  fieldFilledFn = saisieAchatLigneFieldFilled,
}) {
  const active = activeElement;
  const ligneAt =
    getLigne || ((rowIndex) => (compta?.saisieAchats || [])[rowIndex]);
  const fieldSelector = `[${fieldAttr}]`;

  if (tableEl && (active === tableEl || tableEl.contains(active))) {
    const fieldHost =
      active?.closest?.(fieldSelector) ||
      (active?.hasAttribute?.(fieldAttr) ? active : null);
    if (fieldHost) {
      const rowIndex = Number.parseInt(fieldHost.getAttribute(rowAttr), 10);
      const fieldId = fieldHost.getAttribute(fieldAttr);
      if (!Number.isFinite(rowIndex) || !fieldId) return null;
      const ligne = ligneAt(rowIndex);
      const fieldFilled =
        saisieAchatFieldFilledFromElement(active) ||
        fieldFilledFn(ligne, fieldId);
      return { rowIndex, fieldId, fieldFilled };
    }
    if (active === tableEl && Number.isFinite(fallbackRow)) {
      const fieldId = fallbackField || 'date';
      const ligne = ligneAt(fallbackRow);
      if (!ligne || ligne.statut !== statut) return null;
      return {
        rowIndex: fallbackRow,
        fieldId,
        fieldFilled: fieldFilledFn(ligne, fieldId),
      };
    }
  }

  if (
    active &&
    !tableEl?.contains(active) &&
    (active.tagName === 'INPUT' ||
      active.tagName === 'TEXTAREA' ||
      active.tagName === 'SELECT' ||
      active.isContentEditable)
  ) {
    return null;
  }

  const rowIndex = fallbackRow;
  const fieldId = fallbackField || 'date';
  if (!Number.isFinite(rowIndex)) return null;
  const ligne = ligneAt(rowIndex);
  if (!ligne || ligne.statut !== statut) return null;
  return {
    rowIndex,
    fieldId,
    fieldFilled: fieldFilledFn(ligne, fieldId),
  };
}

/**
 * Déplacement entre lignes brouillard : -1 précédent, +1 suivant, first/last, null si aucun.
 * Touches : ↑/↓ / Home / End ; **P** / **S** si le champ est rempli (Ctrl si vide).
 * @param {{ fieldFilled?: boolean }} [opts]
 * @returns {-1|1|'first'|'last'|null}
 */
export function saisieAchatRowNavDelta(e, fieldId, opts = {}) {
  if (!e || e.altKey || e.metaKey) return null;
  if (isSuggestionListNavActive(e.target)) return null;
  const k = e.key;
  if (k === 'Home' && !e.ctrlKey && !e.shiftKey) return 'first';
  if (k === 'End' && !e.ctrlKey && !e.shiftKey) return 'last';
  if (k === 'ArrowUp') return -1;
  if (k === 'ArrowDown') return 1;

  const isP = k === 'p' || k === 'P';
  const isS = k === 's' || k === 'S';
  if (!isP && !isS) return null;

  let filled = opts.fieldFilled;
  if (filled === undefined) {
    filled = saisieAchatFieldFilledFromElement(e.target);
  }
  if (!filled && !e.ctrlKey) return null;

  return isS ? 1 : -1;
}

/** @deprecated Utiliser {@link saisieAchatRowNavDelta} */
export function isSaisieAchatRowNavKey(e, fieldId) {
  return saisieAchatRowNavDelta(e, fieldId) != null;
}

/**
 * Focus le champ saisissable d’une ligne (input ou select via data-attributes).
 * @returns {boolean}
 */
/** Touche « + » : ajouter une ligne achat. */
export function isSaisieAchatPlusKey(e) {
  if (!e) return false;
  return (
    e.key === '+' ||
    e.code === 'NumpadAdd' ||
    (e.key === '=' && e.shiftKey)
  );
}

/** Touche « − » : supprimer la ligne achat courante. */
export function isSaisieAchatMinusKey(e) {
  if (!e) return false;
  return e.key === '-' || e.key === '−' || e.code === 'NumpadSubtract';
}

/** Mot attendu pour confirmer une suppression (touche −). */
export const CONFIRM_SUPPRESSION_ACHAT_MOT = 'OUI';

/** @param {string} raw */
export function isConfirmationOuiSaisie(raw) {
  return String(raw ?? '').trim().toUpperCase() === CONFIRM_SUPPRESSION_ACHAT_MOT;
}

/**
 * Objet impact pour {@link ComptaImpactConfirmModal} — suppression ligne saisie (achat/vente).
 * @param {object} ligne
 * @param {{ kindLabel?: string, tierLabel?: string }} [opts]
 */
export function previewSuppressionLigneSaisie(ligne, opts = {}) {
  const kindLabel = opts.kindLabel || 'ligne achat';
  const tierLabel = opts.tierLabel || (ligne?.client ? 'Client' : 'Fournisseur');
  const tierValue = ligne?.client || ligne?.fournisseur || '—';
  const comptabilisee =
    ligne?.statut === 'comptabilise' || Boolean(ligne?.ecritureId);
  const warnings = [];
  if (comptabilisee) {
    warnings.push('L’écriture comptabilisée associée sera également supprimée.');
  }
  const dateRaw = String(ligne?.dateFacture || '').slice(0, 10);
  const montant =
    ligne?.ttc != null && ligne?.ttc !== '' ? String(ligne.ttc) : '—';
  return {
    kind: 'supprimer-ligne-saisie',
    icon: '🗑️',
    title: `Supprimer cette ${kindLabel} ?`,
    danger: true,
    requireOui: true,
    confirmCheckboxLabel: 'Je confirme vouloir supprimer cette ligne',
    comptabilisee,
    stats: {
      date: dateRaw || '—',
      tierLabel,
      tier: tierValue,
      facture: ligne?.numeroFacture || '—',
      montant,
      compte: ligne?.compteCharge || ligne?.compteProduit || '—',
      libelle: ligne?.libelle || '—',
    },
    warnings,
  };
}

/**
 * Confirmation suppression ligne brouillard : saisie OUI (pas de double confirm navigateur).
 * @param {{ statut?: string, ecritureId?: string|null }} [ligne]
 * @param {{ prompt?: (message: string) => string|null, kindLabel?: string }} [opts]
 */
export function confirmSuppressionLigneAchatParOui(ligne, opts = {}) {
  const promptFn = opts.prompt;
  if (!promptFn) {
    throw new Error(
      'confirmSuppressionLigneAchatParOui : injectez opts.prompt (window.prompt interdit dans l’UI).',
    );
  }

  const kindLabel = opts.kindLabel || 'ligne achat';
  const comptabilisee =
    ligne?.statut === 'comptabilise' || Boolean(ligne?.ecritureId);
  const intro = comptabilisee
    ? `Suppression de la ${kindLabel} et de l’écriture comptabilisée associée.`
    : `Suppression de la ${kindLabel}.`;

  const rep = promptFn(`${intro}\n\nTapez ${CONFIRM_SUPPRESSION_ACHAT_MOT} pour confirmer :`);
  if (rep == null) return 'cancelled';
  return isConfirmationOuiSaisie(rep) ? 'confirmed' : 'rejected';
}

/** @deprecated Alias — utilisez {@link isSaisieAchatPlusKey} */
export const isSaisieAchatComptabiliserKey = isSaisieAchatPlusKey;

/**
 * Sépare les lignes brouillard « prêtes » (validation OK) et « en cours ».
 * @param {object[]} lignes
 * @param {(ligne: object) => boolean} isPret
 */
export function partitionBrouillardParValidation(lignes, isPret) {
  const presentes = [];
  const enCours = [];
  for (const l of lignes || []) {
    if (isPret(l)) presentes.push(l);
    else enCours.push(l);
  }
  return { presentes, enCours };
}

export function focusSaisieFieldInTable(
  rootEl,
  rowIndex,
  fieldId,
  { rowAttr = 'data-achat-row', fieldAttr = 'data-achat-field' } = {},
) {
  if (!rootEl || fieldId == null || rowIndex < 0) return false;
  const el = rootEl.querySelector(
    `[${rowAttr}="${rowIndex}"][${fieldAttr}="${fieldId}"]`,
  );
  if (!el || el.disabled) return false;
  el.focus({ preventScroll: false });
  try {
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  } catch {
    /* ignore */
  }
  if (el.tagName === 'INPUT' && typeof el.select === 'function') {
    try {
      el.select();
    } catch {
      /* ignore */
    }
  }
  return true;
}

export function focusSaisieAchatField(rootEl, rowIndex, fieldId) {
  return focusSaisieFieldInTable(rootEl, rowIndex, fieldId);
}
