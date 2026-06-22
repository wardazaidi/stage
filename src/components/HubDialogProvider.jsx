/**
 * Fournisseur global de dialogues modernes (remplace window.prompt/confirm/alert).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import HubModal, { HubModalBtn } from './HubModal.jsx';
import { registerHubDialog, unregisterHubDialog } from '../lib/hubDialog.js';

const INPUT_STYLE = {
  width: '100%',
  marginTop: 10,
  padding: '12px 14px',
  borderRadius: 10,
  border: '1px solid rgba(148,163,184,.45)',
  fontSize: 14,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
};

export default function HubDialogProvider({ children }) {
  const [dialog, setDialog] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const resolverRef = useRef(null);

  const closeDialog = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setDialog(null);
    setInputValue('');
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((opts) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setDialog({ kind: 'confirm', ...opts });
    });
  }, []);

  const prompt = useCallback((opts) => {
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setInputValue(String(opts.defaultValue ?? ''));
      setDialog({ kind: 'prompt', required: true, ...opts });
    });
  }, []);

  const alert = useCallback((opts) => {
    return new Promise((resolve) => {
      resolverRef.current = () => resolve(undefined);
      setDialog({ kind: 'alert', ...opts });
    });
  }, []);

  useEffect(() => {
    registerHubDialog({ confirm, prompt, alert });
    return () => unregisterHubDialog();
  }, [confirm, prompt, alert]);

  const open = Boolean(dialog);
  const kind = dialog?.kind;
  const danger = Boolean(dialog?.danger);
  const isPrompt = kind === 'prompt';
  const trimmed = inputValue.trim();
  const promptOk =
    !isPrompt ||
    (dialog?.required === false ? true : trimmed.length > 0);

  const handleConfirm = () => {
    if (kind === 'confirm') closeDialog(true);
    else if (kind === 'prompt') {
      if (!promptOk) return;
      closeDialog(trimmed);
    } else closeDialog(undefined);
  };

  const handleCancel = () => {
    if (kind === 'confirm') closeDialog(false);
    else if (kind === 'prompt') closeDialog(null);
    else closeDialog(undefined);
  };

  const confirmLabel =
    dialog?.confirmLabel ||
    (kind === 'prompt' ? 'Valider' : kind === 'alert' ? dialog?.okLabel || 'OK' : 'Confirmer');

  return (
    <>
      {children}
      <HubModal
        open={open}
        icon={dialog?.icon ?? (danger ? '⚠️' : kind === 'alert' ? 'ℹ️' : '❓')}
        title={dialog?.title || (kind === 'confirm' ? 'Confirmer ?' : kind === 'prompt' ? 'Saisie' : 'Information')}
        danger={danger && kind === 'confirm'}
        bodyAlign="left"
        panelMaxWidth={dialog?.panelMaxWidth ?? 460}
        footerLayout="row"
        onEscape={handleCancel}
        body={
          <>
            {dialog?.body ? (
              typeof dialog.body === 'string' ? (
                <p
                  style={{
                    margin: 0,
                    fontSize: 14,
                    color: '#475569',
                    lineHeight: 1.65,
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {dialog.body}
                </p>
              ) : (
                dialog.body
              )
            ) : null}
            {isPrompt ? (
              <input
                type={dialog?.inputType || 'text'}
                autoFocus
                autoComplete="off"
                spellCheck={false}
                value={inputValue}
                placeholder={dialog?.placeholder || ''}
                style={INPUT_STYLE}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && promptOk) {
                    e.preventDefault();
                    handleConfirm();
                  }
                }}
              />
            ) : null}
          </>
        }
        footer={
          kind === 'alert' ? (
            <HubModalBtn variant="primary" onClick={handleConfirm} block={false}>
              {confirmLabel}
            </HubModalBtn>
          ) : (
            <>
              <HubModalBtn variant="ghost" onClick={handleCancel} block={false}>
                {dialog?.cancelLabel || 'Annuler'}
              </HubModalBtn>
              <HubModalBtn
                variant={danger ? 'danger' : 'primary'}
                disabled={isPrompt && !promptOk}
                onClick={handleConfirm}
                block={false}
              >
                {confirmLabel}
              </HubModalBtn>
            </>
          )
        }
      />
    </>
  );
}
