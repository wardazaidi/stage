import { useMemo, useState } from 'react';
import { COMPTA_BTN_HOVER, comptaButtonStyle } from './comptaButtonStyles.js';

/**
 * Bouton harmonisé — Comptabilité générale.
 * @param {'primary'|'secondary'|'danger'|'ghost'|'accent'|'success'|'warning'} variant
 * @param {'sm'|'md'} size
 * @param {React.ReactNode} [startIcon] — icône ou caractère avant le libellé
 * @param {React.ReactNode} [endIcon]
 */
export default function ComptaButton({
  variant = 'secondary',
  size = 'md',
  disabled = false,
  startIcon,
  endIcon,
  style,
  children,
  ...rest
}) {
  const [hover, setHover] = useState(false);

  const computed = useMemo(() => {
    const base = comptaButtonStyle(variant, size, disabled);
    const h = hover && !disabled ? COMPTA_BTN_HOVER[variant] || COMPTA_BTN_HOVER.secondary : null;
    return { ...base, ...h, ...style };
  }, [variant, size, disabled, hover, style]);

  return (
    <button
      type="button"
      disabled={disabled}
      style={computed}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      {...rest}
    >
      {startIcon != null && startIcon !== false ? (
        <span
          aria-hidden
          style={{
            display: 'inline-flex',
            fontSize: size === 'sm' ? 14 : 15,
            lineHeight: 1,
            opacity: disabled ? 0.7 : 1,
          }}
        >
          {startIcon}
        </span>
      ) : null}
      {children != null && children !== '' ? <span>{children}</span> : null}
      {endIcon != null && endIcon !== false ? (
        <span
          aria-hidden
          style={{
            display: 'inline-flex',
            fontSize: size === 'sm' ? 14 : 15,
            lineHeight: 1,
            opacity: disabled ? 0.7 : 1,
          }}
        >
          {endIcon}
        </span>
      ) : null}
    </button>
  );
}

export { ComptaButton };
