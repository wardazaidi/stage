/** Ordre de saisie clavier (Tab / Entrée) — fiche immobilisation. */
export const IMMO_SAISIE_FIELDS = [
  'libelle',
  'date',
  'valeurOrigine',
  'fournisseur',
  'compteImmo',
  'compteAmort',
  'compteDotation',
  'dureeAnnees',
  'pieceFacture',
];

export function focusImmoField(root, fieldId) {
  if (!root || !fieldId) return false;
  const el = root.querySelector(`[data-immo-field="${fieldId}"]`);
  if (!el || el.disabled) return false;
  el.focus();
  if (typeof el.select === 'function' && el.tagName === 'INPUT' && el.type !== 'date') {
    try {
      el.select();
    } catch {
      /* ignore */
    }
  }
  return true;
}

export function focusNextImmoField(root, fieldId) {
  const i = IMMO_SAISIE_FIELDS.indexOf(fieldId);
  if (i < 0) return false;
  for (let j = i + 1; j < IMMO_SAISIE_FIELDS.length; j += 1) {
    if (focusImmoField(root, IMMO_SAISIE_FIELDS[j])) return true;
  }
  return false;
}

export function focusPrevImmoField(root, fieldId) {
  const i = IMMO_SAISIE_FIELDS.indexOf(fieldId);
  if (i < 0) return false;
  for (let j = i - 1; j >= 0; j -= 1) {
    if (focusImmoField(root, IMMO_SAISIE_FIELDS[j])) return true;
  }
  return false;
}

/**
 * Entrée ou Tab : champ suivant (Shift+Tab : précédent).
 * @returns {boolean} événement géré
 */
export function handleImmoFieldKeyDown(e, root, fieldId) {
  if (!fieldId || !root) return false;
  const tag = e.target?.tagName;
  if (tag === 'TEXTAREA') return false;

  if (e.key === 'Tab') {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.target?.blur === 'function') e.target.blur();
    if (e.shiftKey) return focusPrevImmoField(root, fieldId);
    return focusNextImmoField(root, fieldId);
  }

  if (e.key === 'Enter') {
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.target?.blur === 'function') e.target.blur();
    return focusNextImmoField(root, fieldId);
  }

  return false;
}
