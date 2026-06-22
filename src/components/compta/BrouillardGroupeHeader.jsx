const VARIANTS = {
  presentes: {
    background: '#ecfdf5',
    color: '#065f46',
    border: '1px solid #86efac',
    badge: 'Prête pour brouillon',
    badgeBg: '#dcfce7',
    badgeColor: '#15803d',
  },
  encours: {
    background: '#fffbeb',
    color: '#92400e',
    border: '1px solid #fde68a',
    badge: 'Saisie en cours',
    badgeBg: '#fef3c7',
    badgeColor: '#b45309',
  },
};

function GroupeHeaderContent({ titre, count, variant = 'encours' }) {
  const v = VARIANTS[variant] || VARIANTS.encours;
  return (
    <>
      <span>
        {titre}
        {count != null ? (
          <>
            {' '}
            <span style={{ fontWeight: 600, opacity: 0.85 }}>({count})</span>
          </>
        ) : null}
      </span>
      <span
        style={{
          fontSize: 10,
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          padding: '3px 8px',
          borderRadius: 6,
          background: v.badgeBg,
          color: v.badgeColor,
        }}
      >
        {v.badge}
      </span>
    </>
  );
}

export default function BrouillardGroupeHeader({ titre, count, variant = 'encours', colSpan = 9, as = 'row' }) {
  const v = VARIANTS[variant] || VARIANTS.encours;
  const style = {
    padding: '10px 12px',
    background: v.background,
    color: v.color,
    borderTop: v.border,
    borderBottom: v.border,
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.02em',
  };

  if (as === 'div') {
    return (
      <div style={{ ...style, borderRadius: 8, marginBottom: 10 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <GroupeHeaderContent titre={titre} count={count} variant={variant} />
        </span>
      </div>
    );
  }

  return (
    <tr>
      <td colSpan={colSpan} style={style}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <GroupeHeaderContent titre={titre} count={count} variant={variant} />
        </span>
      </td>
    </tr>
  );
}
