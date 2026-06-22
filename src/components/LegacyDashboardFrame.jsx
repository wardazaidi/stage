/**
 * Affiche le tableau de bord legacy (dashboard.html) dans une iframe.
 *
 * Stratégie de navigation :
 * - L'iframe est rechargée (clé = sc) UNIQUEMENT si la société change.
 * - Quand seul viewId change, on envoie `LEGACY_HUB_NAV_MESSAGE_TYPE` (`FINAXIS_NAV`) via postMessage
 *   → dashboard.js appelle window.showView(view) sans rechargement.
 * - Le paramètre ?view= initial positionne la vue au premier chargement.
 * - Envoi renforcé : rAF + file courte de secours pour éviter les messages perdus si le DOM legacy est occupé.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { DEFAULT_VIEW, normalizeDashboardViewId } from '../config/viewRegistry';
import { postFinaxisNavToLegacyIframe } from '../shell/legacyBridge';

/** Évite la boucle si le serveur est vraiment absent ou si l’iframe reste sur chrome-error:// */
const MAX_IFRAME_RECOVERIES = 5;

function readSocieteCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne
    ?? s.code_interne
    ?? s.societeCodeInterne
    ?? s.societe_code_interne
    ?? ''
  ).trim();
}

export default function LegacyDashboardFrame({ viewId }) {
  const { currentSociete, connectionToken } = useAuth();
  const view = normalizeDashboardViewId(viewId || DEFAULT_VIEW);
  const sc = readSocieteCode(currentSociete);

  const iframeRef = useRef(null);
  const recoveryAttemptsRef = useRef(0);
  const [recoveryGen, setRecoveryGen] = useState(0);
  // Clé = code société + token de connexion → remontage garanti à chaque nouvelle connexion,
  // même si le code société est identique (reconnexion sur la même société ou switch aller-retour).
  const iframeKey = `${sc || '__nosociete__'}_${connectionToken || '0'}`;

  useEffect(() => {
    recoveryAttemptsRef.current = 0;
    setRecoveryGen(0);
  }, [iframeKey]);

  // src fixe au moment du montage (inclut la vue initiale et le code société).
  // Les changements de vue ultérieurs passent par postMessage (LEGACY_HUB_NAV_MESSAGE_TYPE) → window.showView().
  const initialView = useRef(view);
  const src = `/dashboard.html?view=${encodeURIComponent(initialView.current)}&hub=1${sc ? `&sc=${encodeURIComponent(sc)}` : ''}`;

  // Quand viewId change SANS rechargement d'iframe → postMessage vers le legacy
  const prevViewRef = useRef(view);
  useEffect(() => {
    if (prevViewRef.current === view) return;
    prevViewRef.current = view;
    const iframe = iframeRef.current;
    if (!iframe || !iframe.contentWindow) return;
    postFinaxisNavToLegacyIframe(iframe, view);
    requestAnimationFrame(() => postFinaxisNavToLegacyIframe(iframe, view));
    window.setTimeout(() => postFinaxisNavToLegacyIframe(iframe, view), 180);
  }, [view]);

  const bumpIframeRecovery = useCallback(() => {
    if (recoveryAttemptsRef.current >= MAX_IFRAME_RECOVERIES) return;
    recoveryAttemptsRef.current += 1;
    setRecoveryGen((g) => g + 1);
  }, []);

  /** Après chargement : vérifie que le legacy a bien répondu (pas chrome-error). Sinon remonte l’iframe. */
  const onIframeLoad = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;

    let legacyReady = false;
    try {
      const doc = iframe.contentDocument;
      legacyReady = !!(doc?.querySelector?.('.dashboard-container'));
    } catch (_) {
      legacyReady = false;
    }

    if (!legacyReady) {
      window.setTimeout(bumpIframeRecovery, 120);
      return;
    }

    recoveryAttemptsRef.current = 0;
    postFinaxisNavToLegacyIframe(iframe, view);
    requestAnimationFrame(() => postFinaxisNavToLegacyIframe(iframe, view));
    window.setTimeout(() => postFinaxisNavToLegacyIframe(iframe, view), 80);
  }, [view, bumpIframeRecovery]);

  return (
    <div
      style={{
        flex: '1 1 auto',
        flexGrow: 1,
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        width: '100%',
        alignSelf: 'stretch',
      }}
    >
      <iframe
        key={`${iframeKey}_${recoveryGen}`}
        ref={iframeRef}
        src={src}
        onLoad={onIframeLoad}
        title="Tableau de bord"
        style={{
          flex: '1 1 auto',
          flexGrow: 1,
          minHeight: 0,
          width: '100%',
          border: 'none',
          display: 'block',
        }}
      />
    </div>
  );
}
