import { formatNumeroComptePcg } from '../../lib/comptabilite/pcgDefaults.js';

const baseInput = {
  width: '100%',
  minWidth: 0,
  padding: '6px 8px',
  border: '1px solid var(--nv-border)',
  borderRadius: 6,
  fontSize: 13,
  boxSizing: 'border-box',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  letterSpacing: '0.02em',
};

/**
 * N° de compte PCG : chiffres uniquement à la saisie, formatage au blur.
 */
export default function ComptaCompteInput({
  value,
  onChange,
  onFocus,
  onBlur,
  disabled = false,
  list,
  placeholder,
  style,
  maxLength = 12,
  dataImmoField,
  /** false = immo : ne pas compléter à 8 chiffres au blur */
  padOnBlur = true,
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete={dataImmoField ? `immo-${dataImmoField}-off` : 'off'}
      autoCorrect="off"
      spellCheck={false}
      disabled={disabled}
      list={list}
      maxLength={maxLength}
      name={dataImmoField ? `immo-${dataImmoField}` : undefined}
      data-immo-field={dataImmoField || undefined}
      data-lpignore="true"
      data-1p-ignore="true"
      style={{ ...baseInput, ...style }}
      value={value || ''}
      placeholder={placeholder}
      onChange={(e) => onChange(String(e.target.value).replace(/\s/g, ''))}
      onFocus={onFocus}
      onBlur={(e) => {
        const raw = String(e.target.value).replace(/\s/g, '');
        if (!padOnBlur) {
          if (raw !== (value || '')) onChange(raw);
        } else {
          const formatted = formatNumeroComptePcg(e.target.value);
          if (formatted && formatted !== e.target.value) onChange(formatted);
        }
        onBlur?.(e);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
    />
  );
}
