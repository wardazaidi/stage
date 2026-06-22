/**
 * HubModal — Fenêtre de dialogue modale pour le HUB.
 * Portail React vers document.body. Supporte Échap pour fermer.
 * Animations injectées via HubToastContainer (CSS global hubOverlayFadeIn / hubPanelScaleIn).
 *
 * Props :
 *   open           {boolean}   — affichage du modal
 *   icon           {string}    — emoji/icône affiché en haut (optionnel)
 *   title          {string}    — titre H2
 *   body           {ReactNode} — contenu principal
 *   footer         {ReactNode} — zone boutons
 *   onEscape       {function}  — appelé à la fermeture par Échap (optionnel)
 *   danger         {boolean}   — style rouge pour les actions destructives
 *   panelMaxWidth  {number}    — largeur max du panneau (px), défaut 440
 *   bodyAlign      {'center'|'left'} — alignement du corps, défaut center
 *   scrollBody     {boolean}   — si true, le corps défile (contenus longs), pied toujours visible
 *   bodyScrollMaxHeight {string} — plafond CSS du corps quand scrollBody (ex. min(52vh, 440px))
 *   footerLayout   {'column'|'row'} — disposition des boutons (ligne : Annuler | Action)
 */
import { useEffect, useRef, useId } from 'react';
import { createPortal } from 'react-dom';

/** Au-dessus du header HUB, des toasts et des overlays écran choix société (évite chevauchements bizarres). */
const HUB_MODAL_Z = 100200;

export default function HubModal({
  open,
  icon,
  title,
  body,
  footer,
  onEscape,
  danger = false,
  panelMaxWidth = 440,
  bodyAlign = 'center',
  scrollBody = false,
  bodyScrollMaxHeight = 'min(52vh, 440px)',
  footerLayout = 'column',
}) {
  const panelRef = useRef(null);
  const titleId = useId();

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Focus le premier bouton d'action dans la modale
    const raf = requestAnimationFrame(() => {
      if (panelRef.current) {
        const btn = panelRef.current.querySelector('button');
        if (btn) btn.focus();
      }
    });
    const onKey = (e) => { if (e.key === 'Escape' && onEscape) onEscape(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onEscape]);

  if (!open) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: HUB_MODAL_Z,
        background: 'rgba(6, 11, 20, 0.76)',
        backdropFilter: 'blur(10px)',
        WebkitBackdropFilter: 'blur(10px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'max(16px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left))',
        boxSizing: 'border-box',
        minHeight: '100dvh',
        overflow: 'auto',
        animation: 'hubOverlayFadeIn .18s ease',
      }}
    >
      <div
        ref={panelRef}
        className="hub-modal-panel"
        style={{
          background: 'linear-gradient(175deg, #ffffff 0%, #f7fafc 55%, #f1f5f9 100%)',
          borderRadius: 24,
          padding: '38px 32px 30px',
          maxWidth: panelMaxWidth,
          width: '100%',
          margin: 'auto',
          flexShrink: 0,
          border: '1px solid rgba(15,23,42,.08)',
          boxShadow: '0 28px 90px -24px rgba(15,23,42,.45), 0 0 0 1px rgba(255,255,255,.65) inset',
          animation: 'hubPanelScaleIn .24s cubic-bezier(.2,.8,.4,1)',
          outline: 'none',
        }}
      >
        {/* Icône */}
        {icon && (
          <div style={{
            fontSize: 48, textAlign: 'center', marginBottom: 20, lineHeight: 1,
          }}>
            {icon}
          </div>
        )}

        {/* Titre */}
        {title && (
          <h2
            id={titleId}
            style={{
              margin: '0 0 14px',
              fontSize: 22, fontWeight: 800,
              color: danger ? '#7f1d1d' : '#0a1020',
              textAlign: 'center', letterSpacing: '-.025em',
            }}
          >
            {title}
          </h2>
        )}

        {/* Corps */}
        {body && (
          <div
            style={{
              fontSize: 14,
              color: '#475569',
              lineHeight: 1.7,
              textAlign: bodyAlign,
              marginBottom: scrollBody ? 18 : 28,
              ...(scrollBody
                ? {
                    maxHeight: bodyScrollMaxHeight,
                    overflowY: 'auto',
                    WebkitOverflowScrolling: 'touch',
                    paddingRight: 4,
                    marginRight: -4,
                  }
                : {}),
            }}
          >
            {body}
          </div>
        )}

        {/* Boutons */}
        {footer && (
          <div
            style={{
              display: 'flex',
              flexDirection: footerLayout === 'row' ? 'row' : 'column',
              flexWrap: footerLayout === 'row' ? 'wrap' : 'nowrap',
              gap: footerLayout === 'row' ? 12 : 10,
              justifyContent: footerLayout === 'row' ? 'flex-end' : undefined,
              alignItems: footerLayout === 'row' ? 'stretch' : undefined,
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/* ── Boutons standards réutilisables ───────────────────────────────────────── */
export function HubModalBtn({ children, onClick, variant = 'primary', disabled = false, style: extraStyle, block = true }) {
  const base = {
    display: 'block',
    width: block ? '100%' : 'auto',
    flex: block ? undefined : '1 1 140px',
    minWidth: block ? undefined : 0,
    padding: '14px 20px',
    border: 'none', borderRadius: 14,
    fontSize: 14, fontWeight: 700,
    cursor: disabled ? 'not-allowed' : 'pointer',
    fontFamily: 'inherit',
    opacity: disabled ? 0.6 : 1,
    transition: 'filter .15s',
  };
  const variants = {
    primary: {
      background: 'linear-gradient(135deg, #14b8a6, #0d9488)',
      color: '#fff',
      boxShadow: '0 10px 28px rgba(13,148,136,.38)',
    },
    danger: {
      background: 'linear-gradient(135deg, #ef4444, #b91c1c)',
      color: '#fff',
      boxShadow: '0 10px 28px rgba(220,38,38,.35)',
    },
    ghost: {
      background: 'rgba(248,250,252,.95)',
      color: '#475569',
      border: '1.5px solid rgba(148,163,184,.35)',
    },
  };
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      style={{ ...base, ...variants[variant], ...extraStyle }}
    >
      {children}
    </button>
  );
}
