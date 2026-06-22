/**
 * Styles boutons — Comptabilité générale (thème teal aligné NV).
 */
const TEAL_FROM = '#0d9488';
const TEAL_TO = '#0891b2';

const BASE = {
  fontFamily: 'inherit',
  lineHeight: 1.3,
  whiteSpace: 'nowrap',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
  transition:
    'background 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease, color 0.15s ease, opacity 0.15s ease, transform 0.12s ease',
  outline: 'none',
};

function withDisabled(style, disabled) {
  if (!disabled) return style;
  return {
    ...style,
    opacity: 0.55,
    cursor: 'not-allowed',
    boxShadow: 'none',
    filter: 'none',
  };
}

export const COMPTA_BTN_HOVER = {
  primary: {
    boxShadow: `0 12px 28px -10px ${TEAL_FROM}bb`,
    filter: 'brightness(1.06)',
  },
  secondary: {
    background: 'linear-gradient(180deg, #ffffff, #f8fafc)',
    border: '1px solid var(--nv-border-strong, #cbd5e1)',
    color: 'var(--nv-ink)',
  },
  danger: {
    background: 'linear-gradient(180deg, #fee2e2, #fecaca)',
    border: '1px solid #f87171',
  },
  ghost: {
    background: '#fff',
    border: '1px solid var(--nv-border-strong, #cbd5e1)',
    color: 'var(--nv-ink-soft)',
  },
  accent: {
    boxShadow: `0 10px 24px -10px ${TEAL_FROM}aa`,
    filter: 'brightness(1.05)',
  },
  success: {
    background: 'linear-gradient(180deg, #ecfdf5, #d1fae5)',
    border: '1px solid #34d399',
    color: '#047857',
    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.15)',
  },
  warning: {
    background: 'linear-gradient(180deg, #fffbeb, #fef3c7)',
    border: '1px solid #fbbf24',
    color: '#b45309',
    boxShadow: '0 2px 8px rgba(245, 158, 11, 0.12)',
  },
};

/** @param {'primary'|'secondary'|'danger'|'ghost'|'accent'|'success'|'warning'} variant */
/** @param {'sm'|'md'} size */
export function comptaButtonStyle(variant = 'secondary', size = 'md', disabled = false) {
  const sm = size === 'sm';
  const pad = sm ? '7px 12px' : '10px 18px';
  const radius = sm ? 10 : 12;
  const fontSize = sm ? 12 : 13;
  const fontWeight = variant === 'primary' || variant === 'accent' ? 700 : 600;

  const map = {
    primary: {
      ...BASE,
      padding: pad,
      borderRadius: radius,
      border: 'none',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize,
      color: '#fff',
      background: `linear-gradient(135deg, ${TEAL_FROM}, ${TEAL_TO})`,
      boxShadow: `0 8px 22px -10px ${TEAL_FROM}99`,
    },
    accent: {
      ...BASE,
      padding: pad,
      borderRadius: radius,
      border: 'none',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize,
      color: '#fff',
      background: `linear-gradient(135deg, ${TEAL_FROM}, ${TEAL_TO})`,
      boxShadow: `0 6px 18px -8px ${TEAL_FROM}88`,
    },
    secondary: {
      ...BASE,
      padding: pad,
      borderRadius: radius,
      border: '1px solid var(--nv-border-strong, #cbd5e1)',
      background: 'linear-gradient(180deg, #ffffff, #fafbfc)',
      color: 'var(--nv-ink-soft, #334155)',
      cursor: 'pointer',
      fontWeight,
      fontSize,
      boxShadow: '0 1px 3px rgba(15,23,42,.06)',
    },
    ghost: {
      ...BASE,
      padding: sm ? '6px 10px' : '9px 14px',
      borderRadius: radius,
      border: '1px solid var(--nv-border, #e2e8f0)',
      background: 'rgba(255,255,255,.92)',
      color: 'var(--nv-muted, #64748b)',
      cursor: 'pointer',
      fontWeight: 600,
      fontSize,
    },
    danger: {
      ...BASE,
      padding: pad,
      borderRadius: radius,
      border: '1px solid rgba(248,113,113,.5)',
      background: 'linear-gradient(180deg, #fef2f2, #fee2e2)',
      color: '#b91c1c',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize,
      boxShadow: '0 1px 3px rgba(185,28,28,.08)',
    },
    success: {
      ...BASE,
      padding: pad,
      borderRadius: radius,
      border: '1px solid #6ee7b7',
      background: 'linear-gradient(180deg, #ecfdf5, #d1fae5)',
      color: '#047857',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize,
      boxShadow: '0 1px 4px rgba(16, 185, 129, 0.12)',
    },
    warning: {
      ...BASE,
      padding: pad,
      borderRadius: radius,
      border: '1px solid #fcd34d',
      background: 'linear-gradient(180deg, #fffbeb, #fef3c7)',
      color: '#b45309',
      cursor: 'pointer',
      fontWeight: 700,
      fontSize,
      boxShadow: '0 1px 4px rgba(245, 158, 11, 0.1)',
    },
  };

  return withDisabled(map[variant] || map.secondary, disabled);
}

/** Onglets principaux (Contexte, Plan, …). */
export function comptaMainTabStyle(active) {
  return {
    ...BASE,
    padding: '9px 16px',
    borderRadius: 999,
    border: active ? 'none' : '1px solid var(--nv-border, #e2e8f0)',
    background: active
      ? `linear-gradient(135deg, ${TEAL_FROM}, ${TEAL_TO})`
      : 'linear-gradient(180deg, #fff, #f8fafc)',
    color: active ? '#fff' : 'var(--nv-ink-soft, #475569)',
    fontSize: 13,
    fontWeight: active ? 700 : 600,
    cursor: 'pointer',
    boxShadow: active ? `0 4px 14px -6px ${TEAL_FROM}99` : '0 1px 2px rgba(15,23,42,.04)',
  };
}

/** Segments Balance / Grand livre / Journal. */
export function comptaEditionTabStyle(active) {
  return {
    ...BASE,
    padding: '9px 20px',
    borderRadius: 8,
    border: 'none',
    background: active
      ? `linear-gradient(135deg, ${TEAL_FROM}, ${TEAL_TO})`
      : 'transparent',
    color: active ? '#fff' : 'var(--nv-muted, #64748b)',
    fontWeight: 700,
    fontSize: 13,
    cursor: 'pointer',
    boxShadow: active ? `0 2px 8px rgba(13, 148, 136, 0.28)` : 'none',
  };
}

/** Filtre journal ACH, BQ, … */
export function comptaFilterChipStyle(active) {
  return {
    ...BASE,
    padding: '8px 14px',
    borderRadius: 10,
    border: active ? `2px solid ${TEAL_FROM}` : '1px solid var(--nv-border, #e2e8f0)',
    background: active
      ? 'linear-gradient(180deg, #ecfdf5, #e0f2fe)'
      : 'linear-gradient(180deg, #fff, #f8fafc)',
    color: active ? '#0f766e' : 'var(--nv-text, #0f172a)',
    fontWeight: active ? 700 : 600,
    fontSize: 13,
    fontFamily: 'Consolas, ui-monospace, monospace',
    cursor: 'pointer',
    boxShadow: active ? '0 2px 6px rgba(13, 148, 136, 0.12)' : 'none',
  };
}

/** Filtre classe plan PCG. */
export function comptaClasseChipStyle(active) {
  return {
    ...comptaFilterChipStyle(active),
    fontFamily: 'inherit',
    fontSize: 12,
    padding: '7px 12px',
    borderRadius: 8,
  };
}

export const COMPTA_TOOLBAR = {
  display: 'flex',
  flexWrap: 'wrap',
  gap: 8,
  alignItems: 'center',
};

/** Barre d’outils sur fond carte (rapprochement, etc.). */
export const COMPTA_TOOLBAR_CARD = {
  ...COMPTA_TOOLBAR,
  padding: '10px 12px',
  borderRadius: 10,
  background: 'linear-gradient(180deg, #ffffff, #f8fafc)',
  border: '1px solid var(--nv-border, #e2e8f0)',
  boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
};

export const COMPTA_TOOLBAR_DIVIDER = {
  width: 1,
  alignSelf: 'stretch',
  minHeight: 28,
  background: 'var(--nv-border, #e2e8f0)',
  margin: '0 2px',
};

/** Groupe navigation mois (← select →). */
export const COMPTA_MOIS_NAV_GROUP = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 2,
  padding: 3,
  borderRadius: 10,
  background: 'linear-gradient(180deg, #ffffff, #f1f5f9)',
  border: '1px solid var(--nv-border-strong, #cbd5e1)',
  boxShadow: 'inset 0 1px 2px rgba(15, 23, 42, 0.04)',
};

/** Bouton compact dans un groupe mois (sans bordure externe). */
export const COMPTA_MOIS_NAV_BTN = {
  border: 'none',
  boxShadow: 'none',
  background: 'transparent',
  minWidth: 36,
  padding: '6px 8px',
};

/** Pastille de statut (GED, verrouillage…). */
export function comptaStatutPillStyle(tone = 'neutral') {
  const tones = {
    neutral: { bg: '#f1f5f9', border: '#cbd5e1', color: '#475569' },
    ok: { bg: 'linear-gradient(180deg, #ecfdf5, #d1fae5)', border: '#6ee7b7', color: '#047857' },
    warn: { bg: 'linear-gradient(180deg, #fffbeb, #fef3c7)', border: '#fcd34d', color: '#b45309' },
  };
  const t = tones[tone] || tones.neutral;
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    padding: '6px 12px',
    borderRadius: 999,
    fontSize: 12,
    fontWeight: 700,
    lineHeight: 1.2,
    border: `1px solid ${t.border}`,
    background: t.bg,
    color: t.color,
    whiteSpace: 'nowrap',
  };
}

export const COMPTA_EDITION_TABLIST = {
  display: 'inline-flex',
  padding: 4,
  borderRadius: 12,
  background: 'linear-gradient(180deg, #f1f5f9, #e8eef4)',
  gap: 4,
  border: '1px solid var(--nv-border, #e2e8f0)',
  boxShadow: 'inset 0 1px 2px rgba(15,23,42,.04)',
};

export const comptaButtonStyles = {
  primary: comptaButtonStyle('primary', 'md', false),
  secondary: comptaButtonStyle('secondary', 'md', false),
  danger: comptaButtonStyle('danger', 'md', false),
  ghost: comptaButtonStyle('ghost', 'md', false),
  primarySm: comptaButtonStyle('primary', 'sm', false),
  secondarySm: comptaButtonStyle('secondary', 'sm', false),
  dangerSm: comptaButtonStyle('danger', 'sm', false),
};
