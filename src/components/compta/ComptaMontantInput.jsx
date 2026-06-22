import { useEffect, useState } from 'react';
import {
  formatMontantHtAffichage,
  htValeurPourEdition,
  parseMontantSaisie,
} from '../../lib/comptabilite/saisieAchatsChain.js';
import { toast } from '../../lib/toastService.js';

/**
 * Montant FR : virgule décimale, formatage au blur, saisie libre au focus.
 */
export default function ComptaMontantInput({
  value,
  onChange,
  disabled = false,
  style,
  placeholder = '0,00',
  allowEmpty = true,
  dataImmoField,
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(() => htValeurPourEdition(value));

  useEffect(() => {
    if (!focused) setDraft(htValeurPourEdition(value));
  }, [value, focused]);

  const display = focused ? draft : formatMontantHtAffichage(value) || htValeurPourEdition(value);

  const commit = (raw) => {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) {
      if (allowEmpty) onChange('');
      else toast.warn('Montant requis');
      setDraft('');
      return;
    }
    const parsed = parseMontantSaisie(trimmed);
    if (parsed === '') {
      onChange('');
      setDraft('');
      return;
    }
    if (typeof parsed === 'string') {
      toast.warn('Montant invalide');
      setDraft(htValeurPourEdition(value));
      return;
    }
    onChange(String(parsed));
    setDraft(htValeurPourEdition(String(parsed)));
  };

  const baseInput = {
    width: '100%',
    minWidth: 0,
    padding: '6px 8px',
    border: '1px solid var(--nv-border)',
    borderRadius: 6,
    fontSize: 13,
    boxSizing: 'border-box',
    textAlign: 'right',
    ...style,
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      disabled={disabled}
      data-immo-field={dataImmoField || undefined}
      style={baseInput}
      value={display}
      placeholder={placeholder}
      onFocus={() => {
        setFocused(true);
        setDraft(htValeurPourEdition(value));
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        setFocused(false);
        commit(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commit(e.currentTarget.value);
          e.currentTarget.blur();
        }
      }}
    />
  );
}
