import { useEffect, useId, useState } from 'react';
import {
  clampYmdToPeriode,
  formatDateFrCourt,
  parseDateSaisieFr,
  todayYmdLocal,
  ymdNormalize,
} from '../../lib/comptabilite/saisieDateFr.js';
import { toast } from '../../lib/toastService.js';

/**
 * Date : saisie JJ/MM/AAAA (Entrée, raccourcis j/auj) + sélecteur calendrier natif.
 */
export default function ComptaDateInput({
  value,
  onChange,
  disabled = false,
  min,
  max,
  periode,
  style,
  placeholder = 'JJ/MM/AAAA',
  showHint = true,
  showTodayButton = true,
  showCalendar = true,
  dataImmoField,
}) {
  const id = useId();
  const ymd = ymdNormalize(value) || '';
  const defaultYear =
    periode?.defaultYear ?? (ymd ? parseInt(ymd.slice(0, 4), 10) : new Date().getFullYear());
  const minYmd = min || periode?.min || undefined;
  const maxYmd = max || periode?.max || undefined;

  const [focused, setFocused] = useState(false);
  const [text, setText] = useState(() => formatDateFrCourt(ymd));

  useEffect(() => {
    if (!focused) setText(formatDateFrCourt(ymd));
  }, [ymd, focused]);

  const applyYmd = (nextRaw, { silent } = {}) => {
    let next = ymdNormalize(nextRaw) || '';
    if (!next) {
      onChange('');
      setText('');
      return true;
    }
    const before = next;
    if (periode) next = clampYmdToPeriode(next, periode);
    else {
      if (minYmd && next < minYmd) next = minYmd;
      if (maxYmd && next > maxYmd) next = maxYmd;
    }
    onChange(next);
    setText(formatDateFrCourt(next));
    if (!silent && before !== next && (periode || minYmd || maxYmd)) {
      toast.info(`Date ajustée aux limites de l'exercice (${minYmd || periode?.min || '…'} – ${maxYmd || periode?.max || '…'}).`);
    }
    return true;
  };

  const commitText = (raw) => {
    const parsed = parseDateSaisieFr(raw, { defaultYear });
    if (parsed.empty) {
      onChange('');
      setText('');
      return;
    }
    if (!parsed.ok) {
      toast.warn(parsed.error || 'Date invalide');
      setText(formatDateFrCourt(ymd));
      return;
    }
    applyYmd(parsed.ymd);
  };

  const baseInput = {
    width: '100%',
    minWidth: 0,
    padding: '6px 8px',
    border: '1px solid var(--nv-border)',
    borderRadius: 6,
    fontSize: 13,
    boxSizing: 'border-box',
    ...style,
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'stretch' }}>
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          data-immo-field={dataImmoField || undefined}
          style={{ ...baseInput, flex: 1 }}
          value={focused ? text : formatDateFrCourt(ymd)}
          placeholder={placeholder}
          aria-label={placeholder}
          onFocus={() => {
            setFocused(true);
            setText(formatDateFrCourt(ymd) || '');
          }}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => {
            setFocused(false);
            commitText(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              commitText(e.currentTarget.value);
              e.currentTarget.blur();
            }
          }}
        />
        {showCalendar ? (
          <input
            type="date"
            disabled={disabled}
            value={ymd}
            min={minYmd}
            max={maxYmd}
            title="Calendrier"
            aria-label="Calendrier"
            style={{ ...baseInput, width: 'auto', flex: '0 0 auto', minWidth: 118, padding: '5px 6px' }}
            onChange={(e) => applyYmd(e.target.value || '', { silent: true })}
          />
        ) : null}
        {!disabled && showTodayButton ? (
          <button
            type="button"
            title="Aujourd'hui"
            style={{
              ...baseInput,
              width: 'auto',
              flex: '0 0 auto',
              cursor: 'pointer',
              background: '#fff',
              fontWeight: 600,
              fontSize: 11,
              padding: '6px 8px',
            }}
            onClick={() => applyYmd(todayYmdLocal(), { silent: true })}
          >
            Auj.
          </button>
        ) : null}
      </div>
      {showHint && !disabled ? (
        <p style={{ margin: '4px 0 0', fontSize: 10, color: 'var(--nv-muted)', lineHeight: 1.35 }}>
          JJ/MM/AAAA · 8 chiffres · <kbd style={{ fontSize: 10 }}>j</kbd> = aujourd&apos;hui
        </p>
      ) : null}
    </div>
  );
}
