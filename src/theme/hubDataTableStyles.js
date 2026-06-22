/**
 * Styles partagés pour les tableaux hub (établissements, participations, filiales).
 */

export const hubTableScroll = {
  overflowX: 'auto',
  borderRadius: 10,
  border: '1px solid rgba(148, 163, 184, 0.22)',
  background: '#fff',
};

/** Établissements : léger espace sous le titre de bloc */
export const hubTableScrollEtablissement = {
  ...hubTableScroll,
  marginTop: 4,
};

const hubTableBase = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 13,
};

/** Participations / filiales */
export const hubTable = {
  ...hubTableBase,
  minWidth: 980,
};

/** Établissements (colonnes plus nombreuses, largeur minimale légèrement réduite) */
export const hubTableEtablissement = {
  ...hubTableBase,
  minWidth: 960,
};

export const hubTableTh = {
  textAlign: 'left',
  padding: '10px 10px',
  fontWeight: 700,
  color: 'var(--nv-field-title, #1d4ed8)',
  background: '#f1f5f9',
  borderBottom: '2px solid #e2e8f0',
  whiteSpace: 'nowrap',
};

export const hubTableTd = {
  padding: '8px 10px',
  verticalAlign: 'top',
  borderBottom: '1px solid #f1f5f9',
};

const hubCellInputBase = {
  width: '100%',
  padding: '7px 9px',
  fontSize: 13,
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  boxSizing: 'border-box',
  background: '#fff',
};

export const hubTableCellInput = {
  ...hubCellInputBase,
  minWidth: 56,
};

export const hubTableCellInputEtablissement = {
  ...hubCellInputBase,
  minWidth: 64,
};
