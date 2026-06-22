import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { getHubLegacyIframe } from './dashboardLayoutUtils';

function legacyCanScroll() {
  const iframe = getHubLegacyIframe();
  if (!iframe?.contentWindow) return false;
  try {
    const win = iframe.contentWindow;
    const doc = win.document;
    const root = doc?.scrollingElement || doc?.documentElement || doc?.body;
    if (!root) return false;
    const h = win.innerHeight || iframe.clientHeight || root.clientHeight;
    return root.scrollHeight > h + 12;
  } catch {
    return false;
  }
}

function scrollLegacyFrame(direction) {
  const iframe = getHubLegacyIframe();
  if (!iframe?.contentWindow) return false;
  try {
    const win = iframe.contentWindow;
    const doc = win.document;
    const root = doc?.scrollingElement || doc?.documentElement || doc?.body;
    if (!root) return false;
    const top = direction === 'top' ? 0 : Math.max(0, root.scrollHeight - (win.innerHeight || root.clientHeight));
    win.scrollTo({ top, behavior: 'smooth' });
    return true;
  } catch {
    return false;
  }
}

const BTN = {
  width: 44,
  height: 44,
  borderRadius: 10,
  border: '1px solid var(--nv-border, #e2e8f0)',
  background: '#fff',
  color: 'var(--nv-text, #0f172a)',
  fontSize: 18,
  fontWeight: 700,
  lineHeight: 1,
  cursor: 'pointer',
  boxShadow: '0 4px 14px rgba(15, 23, 42, 0.12)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: 'opacity 0.15s ease, transform 0.15s ease, background 0.15s ease',
};

/**
 * Boutons fixés « haut » / « bas » pour le panneau scrollable du dashboard (toutes les vues React + iframe legacy).
 * @param {{ scrollRef: import('react').RefObject<HTMLElement|null> }} props
 */
export default function ScrollPageButtons({ scrollRef }) {
  const { pathname } = useLocation();
  const [scrollable, setScrollable] = useState(false);
  const [atTop, setAtTop] = useState(true);
  const [atBottom, setAtBottom] = useState(false);

  const refresh = useCallback(() => {
    const el = scrollRef?.current;
    let mainCanScroll = false;
    let mainAtTop = true;
    let mainAtBottom = false;
    if (el) {
      const { scrollTop, scrollHeight, clientHeight } = el;
      mainCanScroll = scrollHeight > clientHeight + 12;
      mainAtTop = scrollTop <= 12;
      mainAtBottom = scrollTop + clientHeight >= scrollHeight - 12;
    }
    const legacyScroll = legacyCanScroll();
    setScrollable(mainCanScroll || legacyScroll);
    setAtTop(mainAtTop && !legacyScroll);
    setAtBottom(mainAtBottom && !legacyScroll);
  }, [scrollRef]);

  useEffect(() => {
    const el = scrollRef?.current;
    if (!el) return undefined;
    refresh();
    el.addEventListener('scroll', refresh, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refresh) : null;
    ro?.observe(el);
    const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(refresh) : null;
    mo?.observe(el, { childList: true, subtree: true });
    window.addEventListener('resize', refresh);
    return () => {
      el.removeEventListener('scroll', refresh);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('resize', refresh);
    };
  }, [scrollRef, refresh]);

  useEffect(() => {
    refresh();
    const iframe = getHubLegacyIframe();
    if (!iframe) return undefined;
    const onLoad = () => window.setTimeout(refresh, 120);
    iframe.addEventListener('load', onLoad);
    return () => iframe.removeEventListener('load', onLoad);
  }, [pathname, refresh]);

  const go = (direction) => {
    const el = scrollRef?.current;
    if (el) {
      const top = direction === 'top' ? 0 : el.scrollHeight;
      el.scrollTo({ top, behavior: 'smooth' });
    }
    scrollLegacyFrame(direction);
  };

  if (!scrollable) return null;

  return (
    <div
      role="group"
      aria-label="Navigation haut et bas de page"
      style={{
        position: 'fixed',
        right: 20,
        bottom: 20,
        zIndex: 1200,
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      <button
        type="button"
        title="Haut de page"
        aria-label="Aller en haut de la page"
        disabled={atTop}
        onClick={() => go('top')}
        style={{
          ...BTN,
          pointerEvents: 'auto',
          opacity: atTop ? 0.45 : 1,
          cursor: atTop ? 'not-allowed' : 'pointer',
        }}
      >
        ↑
      </button>
      <button
        type="button"
        title="Bas de page"
        aria-label="Aller en bas de la page"
        disabled={atBottom}
        onClick={() => go('bottom')}
        style={{
          ...BTN,
          pointerEvents: 'auto',
          opacity: atBottom ? 0.45 : 1,
          cursor: atBottom ? 'not-allowed' : 'pointer',
        }}
      >
        ↓
      </button>
    </div>
  );
}
