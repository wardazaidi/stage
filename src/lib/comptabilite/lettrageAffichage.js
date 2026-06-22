/**
 * Couleurs par code LET — repérage visuel des lignes d’un même lettrage.
 */

const PALETTE_LETTRAGE = [
  { bg: '#ecfdf5', border: '#34d399', text: '#047857' },
  { bg: '#eff6ff', border: '#60a5fa', text: '#1d4ed8' },
  { bg: '#fef3c7', border: '#fbbf24', text: '#b45309' },
  { bg: '#fce7f3', border: '#f472b6', text: '#9d174d' },
  { bg: '#f3e8ff', border: '#a78bfa', text: '#6d28d9' },
  { bg: '#e0f2fe', border: '#38bdf8', text: '#0369a1' },
  { bg: '#fef2f2', border: '#f87171', text: '#b91c1c' },
  { bg: '#f0fdf4', border: '#4ade80', text: '#15803d' },
  { bg: '#fff7ed', border: '#fb923c', text: '#c2410c' },
  { bg: '#f5f3ff', border: '#8b5cf6', text: '#5b21b6' },
];

/** @returns {string|null} */
export function normaliserCodeLettrageAffichage(code) {
  const s = String(code || '').trim().toUpperCase();
  return s || null;
}

/** Palette stable pour un code LET (3 lettres, ancien 401-001, etc.). */
export function paletteLettrage(code) {
  const s = normaliserCodeLettrageAffichage(code);
  if (!s) return null;
  let h = 0;
  for (let i = 0; i < s.length; i += 1) {
    h = (h * 31 + s.charCodeAt(i)) >>> 0;
  }
  return PALETTE_LETTRAGE[h % PALETTE_LETTRAGE.length];
}

/**
 * Fond de ligne : bandeau latéral + teinte selon le code LET.
 * @param {string|null|undefined} code
 * @param {string} [fondAlterne] — zébrure si pas de lettrage
 */
export function fondLigneGroupeLettrage(code, fondAlterne = '#fff') {
  const p = paletteLettrage(code);
  if (!p) return { background: fondAlterne };
  return {
    background: p.bg,
    boxShadow: `inset 4px 0 0 ${p.border}`,
  };
}

/** Style cellule colonne LET. */
export function styleCelluleCodeLettrage(code) {
  const p = paletteLettrage(code);
  if (!p) {
    return {
      fontWeight: 400,
      fontFamily: 'ui-monospace, monospace',
      color: '#94a3b8',
    };
  }
  return {
    fontWeight: 700,
    fontFamily: 'ui-monospace, monospace',
    color: p.text,
    fontSize: 11,
  };
}
