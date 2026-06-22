/**
 * Indicateur de sauvegarde automatique (statut visuel).
 */
export default function AutosaveStatusBadge({ label, color, saveStatus = 'idle' }) {
  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        fontSize: 13,
        fontWeight: 600,
        color,
      }}
      aria-live="polite"
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          background: color,
          opacity: saveStatus === 'idle' ? 0.45 : 1,
          flexShrink: 0,
        }}
        aria-hidden
      />
      {label}
    </div>
  );
}
