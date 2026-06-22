/**
 * DashboardLayout — Bandeau HUB : HUB + société à gauche ; Changer / Déconnexion à droite.
 */
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { toast } from '../lib/toastService';
import { getExercicesHubSnapshot, setSocieteExerciceActifId, getHeaderQuickConfig } from '../lib/storageKeys';
import { computeHubGlobalCompletionBreakdown } from '../lib/hubGlobalCompletion';
import DashboardModuleSidebar from './DashboardModuleSidebar';
import DashboardLayoutHeader from './DashboardLayoutHeader';
import DashboardLayoutModals from './DashboardLayoutModals';
import ScrollPageButtons from './ScrollPageButtons';
import { normalizeDashboardViewId, isKnownDashboardModule } from '../config/viewRegistry';
import { getAdministrateurRecord } from '../lib/adminAccountsHub';
import { canAccessUtilisateursMaSocieteHub } from '../lib/utilisateursMaSocieteHub';
import { fetchBadgeCount } from '../lib/notificationService';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import {
  getInitials,
  formatExerciceRange,
  formatExerciceShortCodeForHub,
  statutExerciceLabel,
  getHubLegacyIframe,
  postToLegacyDashboard,
  formatRoleLabel,
  hubCompletionPctColor,
} from './dashboardLayoutUtils';

/* ═══════════════════════════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL
═══════════════════════════════════════════════════════════════════════════ */
const HUB_WELCOME_KEY = 'finaxis_hub_welcome_ack';

export default function DashboardLayout() {
  const { user, currentSociete, disconnectSociete, logout, syncSocieteFromLegacy, connectionToken } = useAuth();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const appVersion = String(globalThis?.__APP_BRAND__?.APP_VERSION || '25.13');

  /** Clic sur la raison sociale → vue Informations juridiques (URL + sync iframe via LegacyDashboardFrame). */
  const openInformationsJuridiques = useCallback(() => {
    if (!currentSociete) return;
    const view = normalizeDashboardViewId('juridique');
    navigate(`/dashboard/${view}`);
  }, [currentSociete, navigate]);
  const isSuperAdmin = user?.role === 'super-admin';
  const canOpenAdministration =
    user?.type === 'administrateur' && (user?.role === 'admin' || user?.role === 'super-admin');
  const canOpenUtilisateursMaSociete = useMemo(() => {
    if (!user?.id) return false;
    return canAccessUtilisateursMaSocieteHub(user, getAdministrateurRecord(user.id));
  }, [user]);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [changeSocieteConfirmOpen, setChangeSocieteConfirmOpen] = useState(false);
  const [exerciceModalOpen, setExerciceModalOpen] = useState(false);
  const [hubExSnap, setHubExSnap] = useState({ exercices: [], activeId: null });
  const [headerQuickRev, setHeaderQuickRev] = useState(0);
  const [hubDataRev, setHubDataRev] = useState(0);
  const [hubCompletionPct, setHubCompletionPct] = useState(null);
  const [hubCompletionRev, setHubCompletionRev] = useState(0);
  const [notifBadge, setNotifBadge] = useState(0);
  const mainScrollRef = useRef(null);
  const headerQuick = useMemo(() => getHeaderQuickConfig(), [user?.id, headerQuickRev]);

  useEffect(() => {
    const m = String(pathname || '').match(/^\/dashboard\/([^/]+)/);
    if (!m) return;
    const seg = m[1];
    if (!seg) return;
    import('../lib/finaxisRegistryNavigation.js')
      .then((mod) => mod.persistLastViewToRegistry(seg))
      .catch(() => {});
  }, [pathname]);

  useEffect(() => {
    if (!currentSociete) setHubCompletionPct(null);
  }, [currentSociete]);

  /** Recalcule le % global (identique au tableau de bord natif) après sauvegarde hub / données. */
  useEffect(() => {
    const bump = () => setHubCompletionRev((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, []);

  useEffect(() => {
    if (!user?.id || !currentSociete?.codeInterne) {
      setHubCompletionPct(null);
      return;
    }
    const hub = getExercicesHubSnapshot(user.id, currentSociete.codeInterne);
    const { globalPct } = computeHubGlobalCompletionBreakdown(user.id, currentSociete.codeInterne, hub);
    setHubCompletionPct(typeof globalPct === 'number' && Number.isFinite(globalPct) ? Math.round(globalPct) : null);
  }, [
    user?.id,
    currentSociete?.codeInterne,
    hubExSnap.activeId,
    hubExSnap.exercices?.length,
    hubCompletionRev,
    hubDataRev,
    connectionToken,
  ]);

  /* ── Badge notifications : chargement initial + polling 60s (suspendu onglet masqué) + dataSaved ── */
  useEffect(() => {
    if (!user?.id) { setNotifBadge(0); return; }
    let cancelled = false;
    let intervalId = null;
    const refresh = () => {
      fetchBadgeCount().then((count) => {
        if (!cancelled) setNotifBadge(typeof count === 'number' ? count : 0);
      }).catch(() => {});
    };
    /** Polling uniquement quand l’onglet est visible (économie réseau / batterie). */
    const refreshIfVisible = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refresh();
    };
    const clearPoll = () => {
      if (intervalId != null) {
        window.clearInterval(intervalId);
        intervalId = null;
      }
    };
    const startPoll = () => {
      clearPoll();
      intervalId = window.setInterval(refreshIfVisible, 60_000);
    };
    const onVisibility = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        clearPoll();
        return;
      }
      refresh();
      startPoll();
    };
    refresh();
    startPoll();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, refresh);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, refresh);
      clearPoll();
    };
  }, [user?.id]);

  /* ── Notification de démonstration (badge visible au premier accès) ── */
  useEffect(() => {
    if (!user?.id) return;
    const DEMO_KEY = `finaxis_demo_notif_done_${user.id}`;
    if (sessionStorage.getItem(DEMO_KEY)) return; // une seule fois par session
    sessionStorage.setItem(DEMO_KEY, '1');
    import('../lib/notificationService').then(({ createNotification, fetchBadgeCount: fbk }) => {
      createNotification({
        type: 'info',
        priority: 'normal',
        title: '👋 Bienvenue dans FINAXIS',
        message: 'Ceci est une notification de démonstration. Le badge rouge en haut indique le nombre de notifications non lues.',
        destinataire_admin_id: user.id,
      }).then(() => {
        fbk().then((count) => setNotifBadge(typeof count === 'number' ? count : 0));
      });
    });
  }, [user?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const bump = () => setHeaderQuickRev((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
      window.removeEventListener('storage', bump);
    };
  }, []);

  const refreshHubExercices = useCallback(() => {
    if (!user?.id || !currentSociete?.codeInterne) {
      setHubExSnap({ exercices: [], activeId: null });
      return;
    }
    setHubExSnap(getExercicesHubSnapshot(user.id, currentSociete.codeInterne));
  }, [user?.id, currentSociete?.codeInterne]);

  useEffect(() => {
    refreshHubExercices();
  }, [refreshHubExercices, connectionToken, hubDataRev]);

  useEffect(() => {
    const bump = () => refreshHubExercices();
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, [refreshHubExercices]);

  const activeExercice = hubExSnap.exercices.find((x) => x && x.id === hubExSnap.activeId)
    || hubExSnap.exercices[0]
    || null;

  /* Première entrée dans le HUB : toast de bienvenue non-bloquant */
  const welcomedRef = useRef(false);
  useEffect(() => {
    if (!user?.id || !currentSociete?.codeInterne) {
      welcomedRef.current = false;
      return;
    }
    const k = `${HUB_WELCOME_KEY}_${user.id}_${currentSociete.codeInterne}`;
    try {
      if (sessionStorage.getItem(k) === '1') return;
      sessionStorage.setItem(k, '1');
    } catch (_) {}
    if (!welcomedRef.current) {
      welcomedRef.current = true;
      toast.success(
        `HUB actif — ${formatDenominationSociale(currentSociete.raisonSociale || '') || 'société'} — tableau de bord prêt.`,
        5000
      );
    }
  }, [user?.id, currentSociete?.codeInterne]);

  /* ── Pont postMessage : logout déclenché depuis l'iframe legacy ── */
  useEffect(() => {
    function onIframeMessage(e) {
      if (!e.data || typeof e.data !== 'object') return;
      if (e.data.type === 'FINAXIS_SOCIETE_SWITCHED' && e.data.societe) {
        syncSocieteFromLegacy(e.data.societe);
      }
      if (e.data.type === 'FINAXIS_LOGOUT') {
        logout();
        toast.info('Session fermée depuis l\'application — à bientôt.', 3500);
        navigate('/login', { replace: true });
      }
      if (e.data.type === 'FINAXIS_CHANGE_SOCIETE') {
        disconnectSociete();
        toast.info('Changement de société — sélectionnez un espace.', 3500);
        navigate('/select-company', { replace: true });
      }
      // Navigation initiée depuis le legacy → synchronise l'URL React Router
      if (e.data.type === 'FINAXIS_VIEW_CHANGED' && typeof e.data.view === 'string') {
        const raw = e.data.view.trim();
        if (!raw) return;
        if (!isKnownDashboardModule(raw)) return;
        const view = normalizeDashboardViewId(raw);
        const nextPath = `/dashboard/${view}`;
        if (pathname === nextPath) return;
        navigate(nextPath, { replace: true });
      }
      if (e.data.type === 'FINAXIS_EXERCICE_CHANGED') {
        window.setTimeout(() => {
          if (user?.id && currentSociete?.codeInterne) {
            setHubExSnap(getExercicesHubSnapshot(user.id, currentSociete.codeInterne));
          }
        }, 0);
        toast.success('Exercice actif mis à jour.', 2200);
      }
    }
    window.addEventListener('message', onIframeMessage);
    return () => window.removeEventListener('message', onIframeMessage);
  }, [logout, disconnectSociete, navigate, syncSocieteFromLegacy, user?.id, currentSociete?.codeInterne, pathname]);

  const confirmChangeSociete = () => {
    setChangeSocieteConfirmOpen(false);
    disconnectSociete();
    toast.info('Déconnecté du HUB — choisissez une société.', 3500);
    navigate('/select-company', { replace: true });
  };

  const confirmLogout = () => {
    setLogoutConfirmOpen(false);
    logout();
    toast.info('Session fermée — à bientôt.', 3500);
    navigate('/login', { replace: true });
  };

  const applyHubExerciceId = (exerciceId) => {
    if (!user?.id || !currentSociete?.codeInterne || !exerciceId) return;
    setExerciceModalOpen(false);
    const iframe = getHubLegacyIframe();
    if (iframe?.contentWindow) {
      try {
        iframe.contentWindow.postMessage({ type: 'FINAXIS_SET_EXERCICE_ACTIF', exerciceId }, '*');
      } catch (_) {
        const r = setSocieteExerciceActifId(user.id, currentSociete.codeInterne, exerciceId);
        if (r.success) {
          refreshHubExercices();
          toast.success('Exercice actif mis à jour.', 2200);
        } else toast.error(r.error || 'Impossible de changer l’exercice');
      }
    } else {
      const r = setSocieteExerciceActifId(user.id, currentSociete.codeInterne, exerciceId);
      if (r.success) {
        refreshHubExercices();
        toast.success('Exercice actif mis à jour.', 2200);
      } else toast.error(r.error || 'Impossible de changer l’exercice');
    }
  };

  const headerMeta = { appVersion, headerQuick, notifBadge };
  const sessionData = {
    user,
    currentSociete,
    isSuperAdmin,
    canOpenAdministration,
    canOpenUtilisateursMaSociete,
    hubCompletionPct,
  };
  const exerciceData = { hubExSnap, activeExercice };
  const sharedActions = {
    openInformationsJuridiques,
    setExerciceModalOpen,
    setChangeSocieteConfirmOpen,
    setLogoutConfirmOpen,
    navigate,
  };
  const headerUtils = {
    getInitials,
    formatRoleLabel,
    formatExerciceRange,
    formatExerciceShortCodeForHub,
    postToLegacyDashboard,
    hubCompletionPctColor,
  };
  const modalState = { changeSocieteConfirmOpen, exerciceModalOpen, logoutConfirmOpen };
  const modalActions = {
    ...sharedActions,
    confirmChangeSociete,
    applyHubExerciceId,
    confirmLogout,
  };
  const modalUtils = { statutExerciceLabel, formatExerciceRange };

  return (
    <div className="dashboard-layout-modern" style={{ display: 'flex', flexDirection: 'column', height: '100dvh', minHeight: '100dvh', maxHeight: '100dvh', overflow: 'hidden', position: 'relative' }}>
      <DashboardLayoutModals
        modalState={modalState}
        session={sessionData}
        exercices={exerciceData}
        actions={modalActions}
        utils={modalUtils}
      />

      <DashboardLayoutHeader
        meta={headerMeta}
        session={sessionData}
        exercices={exerciceData}
        ui={{}}
        actions={sharedActions}
        utils={headerUtils}
      />

      {/* ══════════════════ Sidebar modules + zone vue ══════════════════ */}
      <div
        className="dashboard-main-shell"
        style={{
          flex: 1,
          overflow: 'hidden',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'row',
          alignItems: 'stretch',
        }}
      >
        <DashboardModuleSidebar />
        <div
          className="dashboard-main-stage"
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 0,
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden',
          }}
        >
          <div
            ref={mainScrollRef}
            style={{
              flex: 1,
              minHeight: 0,
              overflow: 'auto',
              WebkitOverflowScrolling: 'touch',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'stretch',
            }}
          >
            {/* Étire chaque vue / iframe sur toute la hauteur utile du panneau central */}
            <div
              className="dashboard-outlet-root"
              style={{
                /* flex-shrink: 0 — ne pas comprimer sous la hauteur du contenu (formulaires longs, vues UMS).
                   Sinon le panneau scrollable garde une hauteur « fenêtre » et le bas est rogné par overflow:hidden. */
                flex: '1 0 auto',
                width: '100%',
                /* Permet aux enfants flex (onglets, tableaux scrollables) de calculer une hauteur sans superposition */
                minHeight: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'stretch',
                boxSizing: 'border-box',
              }}
            >
              <Suspense
                fallback={
                  <div
                    style={{
                      flex: 1,
                      minHeight: 120,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'var(--text-muted, #64748b)',
                      fontSize: 14,
                    }}
                  >
                    Chargement…
                  </div>
                }
              >
                <Outlet />
              </Suspense>
            </div>
          </div>
        </div>
      </div>

      <ScrollPageButtons scrollRef={mainScrollRef} />
    </div>
  );
}

