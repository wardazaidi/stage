import { useCallback, useEffect, useRef, useState } from 'react';
import {
  clampYmdToPeriode,
  formatDateFrCourt,
  maskDateFrInput,
  parseDateSaisieFr,
  ymdNormalize,
} from '../lib/comptabilite/saisieDateFr.js';

/**
 * Champ date facture achat : saisie JJ/MM/AAAA, valeur ISO YYYY-MM-DD.
 */
export default function AchatDateFrInput({
  value,
  onCommit,
  disabled,
  defaultYear,
  periode,
  onKeyDown,
  onFocus,
  inputStyle,
  ...rest
}) {
  const iso = ymdNormalize(value);
  const [draft, setDraft] = useState(() => formatDateFrCourt(iso));
  const [focused, setFocused] = useState(false);
  const prevIsoRef = useRef(iso);

  useEffect(() => {
    if (focused) return;
    if (iso !== prevIsoRef.current) {
      prevIsoRef.current = iso;
      setDraft(formatDateFrCourt(iso));
    }
  }, [iso, focused]);

  const commitDraft = useCallback(
    (raw) => {
      const trimmed = String(raw ?? '').trim();
      if (!trimmed) return { ok: Boolean(iso), ymd: iso };
      const parsed = parseDateSaisieFr(trimmed, { defaultYear });
      if (!parsed.ok) return parsed;
      let ymd = parsed.ymd;
      if (periode) ymd = clampYmdToPeriode(ymd, periode);
      onCommit?.(ymd);
      setDraft(formatDateFrCourt(ymd));
      prevIsoRef.current = ymd;
      return { ok: true, ymd };
    },
    [defaultYear, iso, onCommit, periode],
  );

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      disabled={disabled}
      style={inputStyle}
      placeholder="JJ/MM/AAAA"
      title="Date facture — JJ/MM/AAAA, 8 chiffres sans séparateurs, « j » = aujourd'hui"
      value={focused ? draft : formatDateFrCourt(iso) || ''}
      onFocus={(e) => {
        onFocus?.(e);
        setFocused(true);
        setDraft(formatDateFrCourt(iso) || '');
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setDraft(maskDateFrInput(e.target.value))}
      onBlur={() => {
        setFocused(false);
        commitDraft(draft);
      }}
      onKeyDown={onKeyDown}
      {...rest}
    />
  );
}
