/**
 * Styles inline des vues React natives — alignés sur css/theme-modern.css (--nv-*).
 */

export function headerIconGradient(from, to) {
  return {
    width: 48,
    height: 48,
    borderRadius: 16,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 24,
    flexShrink: 0,
    background: `linear-gradient(145deg, ${from} 0%, ${to} 100%)`,
    color: '#fff',
    boxShadow: `0 10px 28px -10px ${from}aa, inset 0 1px 0 rgba(255,255,255,.22)`,
    border: '1px solid rgba(255,255,255,.2)',
  };
}

export function btnPrimaryGradient(from, to) {
  return {
    padding: '11px 20px',
    borderRadius: 12,
    border: 'none',
    cursor: 'pointer',
    fontWeight: 700,
    fontSize: 13,
    color: '#fff',
    background: `linear-gradient(135deg, ${from}, ${to})`,
    boxShadow: `0 10px 26px -10px ${from}99`,
  };
}

const outlineBtn = {
  padding: '11px 18px',
  borderRadius: 12,
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: 13,
  border: '1px solid var(--nv-border-strong)',
  background: 'var(--nv-card-bg, #ffffff)',
  color: 'var(--nv-ink-soft)',
  boxShadow: '0 1px 2px rgba(15,23,42,.04)',
};

const ghostBtn = {
  padding: '10px 14px',
  borderRadius: 12,
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: 13,
  border: '1px solid rgba(15, 23, 42, 0.08)',
  background: 'rgba(255, 255, 255, 0.92)',
  color: 'var(--nv-muted)',
};

export const NV = {
  page: {
    flex: '1 1 auto',
    display: 'flex',
    flexDirection: 'column',
    alignSelf: 'stretch',
    padding: 'clamp(18px, 2.5vw, 28px) clamp(16px, 3vw, 32px) clamp(22px, 3vw, 36px)',
    width: '100%',
    maxWidth: 'none',
    margin: 0,
    minHeight: '100%',
    boxSizing: 'border-box',
    /* Occupe la colonne centrale du HUB même si le contenu est court */
    flexGrow: 1,
  },

  header: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 18,
    marginBottom: 26,
    padding: '22px 24px',
    borderRadius: 'var(--nv-radius-lg)',
    border: '1px solid var(--nv-border)',
    background: 'linear-gradient(180deg, var(--nv-card-bg) 0%, rgba(255,255,255,.78) 100%)',
    boxShadow: 'var(--nv-card-shadow)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
  },

  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 16,
    flex: '1 1 280px',
    minWidth: 0,
  },

  headerTitle: {
    margin: 0,
    fontSize: 23,
    fontWeight: 800,
    letterSpacing: '-0.03em',
    color: 'var(--nv-ink)',
    lineHeight: 1.15,
  },

  headerSub: {
    margin: '8px 0 0',
    fontSize: 13,
    color: 'var(--nv-muted)',
    lineHeight: 1.5,
  },

  headerActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
  },

  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
  },

  progressWrap: {
    marginBottom: 24,
    padding: '4px 0',
  },

  progressBar: {
    height: 9,
    borderRadius: 99,
    background: 'rgba(15,23,42,.07)',
    overflow: 'hidden',
    border: '1px solid var(--nv-border)',
  },

  progressFill: (pct) => ({
    height: '100%',
    width: `${Math.min(100, Math.max(0, pct))}%`,
    borderRadius: 99,
    background: 'linear-gradient(90deg, var(--nv-accent), var(--nv-accent-2))',
    transition: 'width .4s cubic-bezier(.22,1,.36,1)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,.25)',
  }),

  card: {
    background: 'linear-gradient(180deg, var(--nv-card-bg) 0%, rgba(255,255,255,.9) 100%)',
    border: '1px solid var(--nv-border)',
    borderRadius: 'var(--nv-radius-lg)',
    padding: '22px 26px',
    marginBottom: 18,
    boxShadow: 'var(--nv-card-shadow)',
  },

  sectionTitle: {
    margin: '0 0 18px',
    fontSize: 15,
    fontWeight: 800,
    color: 'var(--nv-ink)',
    letterSpacing: '-0.02em',
  },

  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
    gap: '16px 20px',
  },

  label: {
    display: 'block',
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--nv-field-title, #1d4ed8)',
    marginBottom: 7,
    letterSpacing: '0.02em',
  },

  input: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '11px 14px',
    fontSize: 14,
    border: '1px solid var(--nv-border-strong)',
    borderRadius: 'var(--nv-radius-sm)',
    background: '#fff',
    color: 'var(--nv-ink)',
    outline: 'none',
  },

  select: {
    width: '100%',
    boxSizing: 'border-box',
    padding: '11px 14px',
    fontSize: 14,
    border: '1px solid var(--nv-border-strong)',
    borderRadius: 'var(--nv-radius-sm)',
    background: '#fff',
    color: 'var(--nv-ink)',
    cursor: 'pointer',
  },

  textarea: {
    width: '100%',
    boxSizing: 'border-box',
    minHeight: 92,
    padding: '12px 14px',
    fontSize: 14,
    border: '1px solid var(--nv-border-strong)',
    borderRadius: 'var(--nv-radius-sm)',
    resize: 'vertical',
    fontFamily: 'inherit',
    color: 'var(--nv-ink)',
  },

  hint: {
    fontSize: 12,
    color: 'var(--nv-muted)',
    margin: '8px 0 0',
    lineHeight: 1.5,
  },

  hintMuted: {
    fontSize: 12,
    color: '#94a3b8',
    margin: '8px 0 0',
    lineHeight: 1.5,
  },

  customCard: {
    background: 'linear-gradient(135deg, rgba(13,148,136,.06) 0%, rgba(14,165,233,.04) 55%, rgba(255,255,255,.92) 100%)',
    border: '1px solid var(--nv-border)',
    borderRadius: 'var(--nv-radius-lg)',
    padding: '22px 24px',
    marginBottom: 18,
    boxShadow: 'var(--nv-card-shadow)',
  },

  customCardHead: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 14,
    marginBottom: 18,
  },

  customIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 22,
    background: 'linear-gradient(145deg, #fff, #f1f5f9)',
    border: '1px solid var(--nv-border)',
    flexShrink: 0,
    boxShadow: '0 4px 14px -6px rgba(15,23,42,.12)',
  },

  btnOutline: { ...outlineBtn },

  /** Alias utilisé par plusieurs vues (ex. comptabilité). */
  btnSecondary: { ...outlineBtn },

  btnGhost: { ...ghostBtn },

  btnPrimary: btnPrimaryGradient('#0d9488', '#0891b2'),
};

export const NVAssocies = {
  banner: {
    marginBottom: 20,
    padding: '16px 20px',
    borderRadius: 'var(--nv-radius-md)',
    background: 'linear-gradient(105deg, rgba(13,148,136,.08) 0%, rgba(14,165,233,.05) 100%)',
    border: '1px solid rgba(13,148,136,.18)',
    fontSize: 13,
    color: '#0f766e',
    lineHeight: 1.55,
    boxShadow: '0 4px 18px -12px rgba(13,148,136,.25)',
  },
  tableWrap: {
    overflowX: 'auto',
    borderRadius: 'var(--nv-radius-lg)',
    border: '1px solid var(--nv-border)',
    background: 'var(--nv-card-bg)',
    marginBottom: 20,
    boxShadow: 'var(--nv-card-shadow)',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 13,
  },
  th: {
    textAlign: 'left',
    padding: '14px 16px',
    fontWeight: 800,
    color: 'var(--nv-field-title, #1d4ed8)',
    background: 'linear-gradient(180deg, #f8fafc, #f1f5f9)',
    borderBottom: '2px solid var(--nv-border-strong)',
    whiteSpace: 'nowrap',
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  td: {
    padding: '14px 16px',
    borderBottom: '1px solid rgba(15,23,42,.05)',
    color: 'var(--nv-ink)',
    verticalAlign: 'middle',
  },
  editPanel: {
    marginTop: 22,
    padding: 24,
    borderRadius: 'var(--nv-radius-lg)',
    border: '1px solid var(--nv-border)',
    background: 'linear-gradient(180deg, #fafbfc 0%, #fff 100%)',
    boxShadow: 'var(--nv-card-shadow)',
  },
  editGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: '14px 18px',
    marginTop: 14,
  },
  btnDanger: {
    padding: '9px 15px',
    borderRadius: 10,
    border: '1px solid rgba(248,113,113,.45)',
    background: 'linear-gradient(180deg, #fef2f2, #fee2e2)',
    color: '#b91c1c',
    fontWeight: 700,
    fontSize: 12,
    cursor: 'pointer',
  },
};

export const NVNotifications = {
  filtersRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    marginBottom: 22,
    padding: '14px 18px',
    borderRadius: 'var(--nv-radius-md)',
    border: '1px solid var(--nv-border)',
    background: 'linear-gradient(180deg, var(--nv-card-bg), rgba(255,255,255,.85))',
    boxShadow: '0 2px 12px -8px rgba(15,23,42,.08)',
  },
  center: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 220,
    padding: 48,
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
  },
  loadMoreWrap: {
    display: 'flex',
    justifyContent: 'center',
    padding: '24px 0 10px',
  },
  card: {
    borderRadius: 'var(--nv-radius-md)',
    border: '1px solid var(--nv-border)',
    padding: 0,
    overflow: 'hidden',
    boxShadow: 'var(--nv-card-shadow)',
    background: 'var(--nv-card-bg)',
  },
  cardRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 14,
    padding: '16px 18px',
    cursor: 'pointer',
  },
  unreadDot: {
    width: 9,
    height: 9,
    borderRadius: '50%',
    background: 'linear-gradient(145deg, var(--nv-accent), var(--nv-accent-2))',
    marginTop: 10,
    flexShrink: 0,
    boxShadow: '0 0 0 3px rgba(13,148,136,.15)',
  },
  typeIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: 19,
    flexShrink: 0,
    border: '1px solid rgba(255,255,255,.35)',
  },
  cardTop: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 14,
    color: 'var(--nv-ink)',
    lineHeight: 1.4,
    flex: '1 1 200px',
  },
  cardMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  badge: {
    fontSize: 10,
    fontWeight: 800,
    padding: '4px 10px',
    borderRadius: 99,
    letterSpacing: '0.05em',
  },
  dateLabel: {
    fontSize: 11,
    color: 'var(--nv-muted)',
    whiteSpace: 'nowrap',
  },
  cardMsg: {
    margin: '8px 0 0',
    fontSize: 13,
    color: 'var(--nv-muted)',
    lineHeight: 1.55,
  },
  expandedZone: {
    padding: '0 18px 16px 58px',
    borderTop: '1px solid var(--nv-border)',
    background: 'linear-gradient(180deg, rgba(248,250,252,.9), rgba(255,255,255,.65))',
  },
  contextRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 10,
  },
  cardActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 12,
  },
  emptyState: {
    textAlign: 'center',
    padding: '52px 28px',
    borderRadius: 'var(--nv-radius-lg)',
    border: '1px dashed rgba(13,148,136,.28)',
    background: 'linear-gradient(180deg, rgba(13,148,136,.05), rgba(255,255,255,.9))',
    boxShadow: 'var(--nv-card-shadow)',
  },
};

export const NVHistorique = {
  page: NV.page,
  header: {
    ...NV.header,
    alignItems: 'center',
  },
  headerIcon: headerIconGradient('#0d9488', '#0891b2'),
  headerTitle: NV.headerTitle,
  headerSub: NV.headerSub,
  btnDanger: {
    padding: '11px 18px',
    borderRadius: 12,
    border: '1px solid rgba(248,113,113,.5)',
    background: 'linear-gradient(180deg, #fef2f2, #fee2e2)',
    color: '#991b1b',
    fontWeight: 700,
    fontSize: 13,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    boxShadow: '0 4px 14px -8px rgba(220,38,38,.35)',
  },
  statsRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(124px, 1fr))',
    gap: 14,
    marginBottom: 22,
  },
  statCard: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '18px 14px',
    borderRadius: 'var(--nv-radius-md)',
    background: 'linear-gradient(180deg, var(--nv-card-bg), rgba(255,255,255,.88))',
    border: '1px solid var(--nv-border)',
    boxShadow: 'var(--nv-card-shadow)',
  },
  filtersRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    marginBottom: 16,
    padding: '12px 16px',
    borderRadius: 'var(--nv-radius-md)',
    border: '1px solid var(--nv-border)',
    background: 'var(--nv-card-bg)',
    boxShadow: '0 2px 12px -8px rgba(15,23,42,.06)',
  },
  btnReset: {
    padding: '9px 16px',
    borderRadius: 10,
    border: '1px solid var(--nv-border-strong)',
    background: '#f8fafc',
    color: 'var(--nv-ink-soft)',
    fontWeight: 600,
    fontSize: 13,
    cursor: 'pointer',
  },
  btnRefresh: {
    ...ghostBtn,
    border: '1px solid var(--nv-border-strong)',
    background: '#fff',
    borderRadius: 12,
    padding: '10px 14px',
  },
  counter: {
    fontSize: 13,
    marginBottom: 16,
    color: 'var(--nv-muted)',
  },
  list: {
    display: 'flex',
    flexDirection: 'column',
    gap: 0,
  },
  empty: {
    textAlign: 'center',
    padding: '48px 24px',
    borderRadius: 'var(--nv-radius-lg)',
    border: '1px dashed var(--nv-border-strong)',
    background: 'linear-gradient(180deg, #f8fafc, #fff)',
    boxShadow: 'var(--nv-card-shadow)',
  },
};
