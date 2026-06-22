import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  filterFournisseurSuggestions,
  validateLibelleTiersSaisie,
} from '../lib/comptabilite/fournisseurSaisie.js';
import { highlightLibelleTiersParts } from '../lib/comptabilite/fournisseurSaisieHighlight.js';

/**
 * Libellé tiers achat : liste filtrée, validation, création au commit.
 */
export default function AchatFournisseurInput({
  value,
  onChange,
  onCommit,
  suggestions = [],
  compta = null,
  disabled,
  inputStyle,
  onKeyDown,
  onFocus,
  listId,
  ...rest
}) {
  const uid = useId();
  const datalistId = listId || `achat-fournisseurs-list-${uid.replace(/:/g, '')}`;
  const wrapRef = useRef(null);
  const skipBlurCommitRef = useRef(false);
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [error, setError] = useState('');

  const queryTrim = String(value ?? '').trim();

  const filtered = useMemo(
    () => filterFournisseurSuggestions(suggestions, queryTrim, queryTrim ? 20 : 18),
    [suggestions, queryTrim],
  );

  const showList = open && !disabled && filtered.length > 0;

  const inputStyleMerged = useMemo(
    () => ({
      ...inputStyle,
      ...(error
        ? { borderColor: '#dc2626', boxShadow: '0 0 0 2px rgba(220, 38, 38, 0.18)' }
        : {}),
    }),
    [inputStyle, error],
  );

  useEffect(() => {
    setHighlight(0);
  }, [value, filtered.length]);

  useEffect(() => {
    const onDoc = (e) => {
      if (!wrapRef.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const tryCommit = useCallback(
    (raw, { fromList = false } = {}) => {
      if (fromList) {
        setError('');
        onCommit?.(raw);
        return true;
      }
      const check = validateLibelleTiersSaisie(raw, compta);
      if (!check.valid) {
        setError(check.error || 'Libellé tiers invalide');
        return false;
      }
      setError('');
      onCommit?.(check.libelle);
      return true;
    },
    [compta, onCommit],
  );

  const pickSuggestion = useCallback(
    (s) => {
      if (!s) return;
      skipBlurCommitRef.current = true;
      onChange?.(s.libelle);
      tryCommit(s.libelle, { fromList: true });
      setOpen(false);
    },
    [onChange, tryCommit],
  );

  const handleKeyDown = (e) => {
    if (open && queryTrim && filtered.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlight((h) => Math.min(h + 1, filtered.length - 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlight((h) => Math.max(h - 1, 0));
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
        return;
      }
      if (e.key === 'Enter' && !e.shiftKey && filtered[highlight]) {
        e.preventDefault();
        pickSuggestion(filtered[highlight]);
        return;
      }
      if (e.key === 'Tab' && !e.shiftKey && filtered[highlight]) {
        pickSuggestion(filtered[highlight]);
        return;
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const v = String(value ?? '').trim();
      if (v && !tryCommit(v)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      skipBlurCommitRef.current = true;
    }
    onKeyDown?.(e);
  };

  return (
    <div ref={wrapRef} {...(showList ? { 'data-suggestion-open': 'true' } : {})}>
      <div style={{ position: 'relative' }}>
      <input
        type="text"
        disabled={disabled}
        style={inputStyleMerged}
        list={datalistId}
        autoComplete="off"
        placeholder="Nom, code ou 401… (ex. EDF, FREE)"
        title="Recherche : nom du tiers, code (EDF) ou n° compte 401EDF — plusieurs mots possibles"
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={error ? `${datalistId}-error` : undefined}
        value={value}
        onFocus={(e) => {
          setOpen(true);
          onFocus?.(e);
        }}
        onChange={(e) => {
          onChange?.(e.target.value);
          if (error) setError('');
          setOpen(true);
        }}
        onBlur={() => {
          window.setTimeout(() => {
            setOpen(false);
            if (skipBlurCommitRef.current) {
              skipBlurCommitRef.current = false;
              return;
            }
            const v = String(value ?? '').trim();
            if (v) tryCommit(v);
          }, 120);
        }}
        onKeyDown={handleKeyDown}
        {...rest}
      />
      <datalist id={datalistId}>
        {filtered.map((s) => (
          <option
            key={`${s.norm}-${s.numero}`}
            value={s.libelle}
            label={
              s.numero
                ? `${s.numero}${s.codeTiers && s.codeTiers !== s.norm ? ` · ${s.codeTiers}` : ''} · ${s.libelle}`
                : s.libelle
            }
          />
        ))}
      </datalist>
      {showList ? (
        <ul
          role="listbox"
          aria-label="Tiers correspondants"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: '100%',
            zIndex: 40,
            margin: '4px 0 0',
            padding: 4,
            listStyle: 'none',
            background: '#fff',
            border: '1px solid var(--nv-border, #e2e8f0)',
            borderRadius: 8,
            boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)',
            maxHeight: 260,
            overflowY: 'auto',
          }}
        >
          {queryTrim ? (
            <li
              style={{
                padding: '4px 10px 6px',
                fontSize: 11,
                color: 'var(--nv-muted, #64748b)',
                borderBottom: '1px solid #f1f5f9',
              }}
            >
              {filtered.length} résultat{filtered.length > 1 ? 's' : ''}
            </li>
          ) : (
            <li
              style={{
                padding: '4px 10px 6px',
                fontSize: 11,
                color: 'var(--nv-muted, #64748b)',
                borderBottom: '1px solid #f1f5f9',
              }}
            >
              Tiers connus — tapez pour filtrer
            </li>
          )}
          {filtered.map((s, idx) => {
            const parts = highlightLibelleTiersParts(s.libelle, queryTrim);
            return (
            <li key={`${s.norm}-${s.numero}`} role="option" aria-selected={idx === highlight}>
              <button
                type="button"
                tabIndex={-1}
                onMouseDown={(ev) => {
                  ev.preventDefault();
                  pickSuggestion(s);
                }}
                style={{
                  display: 'block',
                  width: '100%',
                  textAlign: 'left',
                  padding: '8px 10px',
                  border: 'none',
                  borderRadius: 6,
                  cursor: 'pointer',
                  fontSize: 13,
                  background: idx === highlight ? '#f0fdfa' : 'transparent',
                  color: '#0f172a',
                }}
              >
                <span style={{ fontWeight: 700 }}>
                  {parts.map((p, pi) => (
                    <span
                      key={pi}
                      style={
                        p.match
                          ? { background: '#ccfbf1', color: '#0f766e', borderRadius: 2 }
                          : undefined
                      }
                    >
                      {p.text}
                    </span>
                  ))}
                </span>
                {s.numero ? (
                  <span
                    style={{
                      marginLeft: 8,
                      fontFamily: 'monospace',
                      fontSize: 12,
                      color: 'var(--nv-muted, #64748b)',
                    }}
                  >
                    {s.numero}
                  </span>
                ) : (
                  <span style={{ marginLeft: 8, fontSize: 11, color: '#94a3b8' }}>nouveau</span>
                )}
              </button>
            </li>
            );
          })}
        </ul>
      ) : null}
      </div>
      {error ? (
        <p
          id={`${datalistId}-error`}
          role="alert"
          style={{
            margin: '4px 0 0',
            fontSize: 11,
            fontWeight: 600,
            color: '#dc2626',
            lineHeight: 1.35,
          }}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
