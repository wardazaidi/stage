/**
 * HubToastContainer — rendu des toasts de l'application.
 * Placé une seule fois dans main.jsx (hors BrowserRouter).
 * Les animations CSS sont injectées inline pour éviter toute dépendance externe.
 */
import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { _registerToastEmitter } from '../lib/toastService';

const TYPE_CFG = {
  success: { icon: '✓', bg: '#052e16', border: '#16a34a', iconBg: '#16a34a' },
  error:   { icon: '✕', bg: '#450a0a', border: '#dc2626', iconBg: '#dc2626' },
  warn:    { icon: '!', bg: '#431407', border: '#d97706', iconBg: '#d97706' },
  info:    { icon: 'i', bg: '#082032', border: '#0891b2', iconBg: '#0891b2' },
};

const CSS = `
  @keyframes hubToastIn {
    from { opacity:0; transform:translateX(18px) scale(.96); }
    to   { opacity:1; transform:translateX(0)    scale(1);   }
  }
  @keyframes hubOverlayFadeIn {
    from { opacity:0; }
    to   { opacity:1; }
  }
  @keyframes hubPanelScaleIn {
    from { opacity:0; transform:scale(.9) translateY(20px); }
    to   { opacity:1; transform:scale(1)  translateY(0);    }
  }
  @keyframes hubShakeX {
    0%,100% { transform:translateX(0);   }
    20%     { transform:translateX(-7px); }
    40%     { transform:translateX(7px);  }
    60%     { transform:translateX(-4px); }
    80%     { transform:translateX(4px);  }
  }
  @keyframes hubSuccessFlash {
    0%   { opacity:0; transform:scale(.85); }
    60%  { opacity:1; transform:scale(1.05); }
    100% { opacity:1; transform:scale(1);   }
  }
`;

function Toast({ t, onDismiss }) {
  const cfg = TYPE_CFG[t.type] || TYPE_CFG.info;
  return (
    <div
      role="alert"
      aria-live="assertive"
      onClick={() => onDismiss(t.id)}
      style={{
        display: 'flex', alignItems: 'flex-start', gap: 12,
        background: cfg.bg,
        border: `1.5px solid ${cfg.border}`,
        borderRadius: 14,
        padding: '13px 16px',
        minWidth: 260, maxWidth: 380,
        boxShadow: '0 16px 48px rgba(0,0,0,.5)',
        cursor: 'pointer',
        animation: 'hubToastIn .22s cubic-bezier(.2,.8,.4,1)',
        userSelect: 'none',
      }}
    >
      <div style={{
        width: 22, height: 22, borderRadius: '50%',
        background: cfg.iconBg,
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: 11, fontWeight: 900, color: '#fff',
        flexShrink: 0, marginTop: 1,
      }}>
        {cfg.icon}
      </div>
      <span style={{ fontSize: 13, color: '#f1f5f9', lineHeight: 1.55, flex: 1 }}>
        {t.msg}
      </span>
    </div>
  );
}

export default function HubToastContainer() {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const add = useCallback((t) => {
    setToasts(prev => [...prev.slice(-5), t]);
    setTimeout(() => dismiss(t.id), t.duration);
  }, [dismiss]);

  useEffect(() => {
    _registerToastEmitter(add);
    return () => _registerToastEmitter(null);
  }, [add]);

  return createPortal(
    <>
      <style>{CSS}</style>
      <div
        aria-label="Notifications"
        style={{
          /* Sous les HubModal (100200) pour ne pas masquer les confirmations */
          position: 'fixed', bottom: 24, right: 24, zIndex: 100100,
          display: 'flex', flexDirection: 'column-reverse', gap: 10,
          pointerEvents: 'none',
        }}
      >
        {toasts.map(t => (
          <div key={t.id} style={{ pointerEvents: 'auto' }}>
            <Toast t={t} onDismiss={dismiss} />
          </div>
        ))}
      </div>
    </>,
    document.body
  );
}
