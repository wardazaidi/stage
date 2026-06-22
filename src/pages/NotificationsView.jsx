/**
 * NotificationsView — Vue React complète du centre de notifications.
 *
 * Fonctionnalités :
 *   - Chargement depuis API PostgreSQL avec fallback localStorage
 *   - Espace personnel isolé (par session utilisateur)
 *   - Liens inter-espaces (type lien_espace avec action_espace_code)
 *   - Filtres : type, priorité, statut, tri
 *   - Pagination (25 par page)
 *   - Actions : marquer lu/non-lu, dismiss, tout marquer lu, supprimer en lot
 *   - Badge HUB : événement finaxis:dataSaved après chargements / actions
 *   - Polling selon paramètres (auto-check + intervalle), ignoré si onglet masqué ; refresh au retour sur l’onglet
 */
import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { Navigate } from 'react-router-dom';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getDashboardModuleHref,
  isKnownDashboardModule,
  normalizeDashboardViewId,
} from '../config/viewRegistry';
import {
  fetchNotifications,
  fetchBadgeCount,
  patchNotification,
  markAllRead,
  deleteNotification,
  deleteMany,
  createNotification,
  loadNotifSettings,
  saveNotifSettings,
} from '../lib/notificationService';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import HubModal, { HubModalBtn } from '../components/HubModal';
import NotificationEmailTransmitModal from '../components/notifications/NotificationEmailTransmitModal.jsx';
import { transmitNotificationsByEmail, buildNotificationsEmailBody } from '../lib/notificationEmailTransmit.js';
import { toast } from '../lib/toastService';
import { NV, NVNotifications, headerIconGradient } from '../theme/nativeViewStyles';

function readUserEmail(user) {
  if (!user) return '';
  return String(
    user.email || user.raw?.dirigeant?.email || user.raw?.email || user.raw?.username || '',
  ).trim();
}

const PAGE_SIZE = 25;

/** Synchronise le badge 🔔 du header HUB et autres écouteurs (cf. DashboardLayout). */
function bumpNotificationsHub() {
  dispatchFinaxisDataSaved();
}

/* ── Types et icônes ──────────────────────────────────────────────────────────── */
const TYPE_CFG = {
  echeance:    { icon: '📅', label: 'Échéance',     color: '#0891b2' },
  anomalie:    { icon: '⚠️', label: 'Anomalie',     color: '#d97706' },
  rappel:      { icon: '🔔', label: 'Rappel',       color: '#0d9488' },
  systeme:     { icon: '⚙️', label: 'Système',      color: '#64748b' },
  info:        { icon: 'ℹ️', label: 'Information',  color: '#0d9488' },
  alerte:      { icon: '🚨', label: 'Alerte',       color: '#dc2626' },
  lien_espace: { icon: '🔗', label: 'Inter-espace', color: '#0891b2' },
};

const PRIORITY_CFG = {
  urgent: { label: 'Urgent', bg: '#fef2f2', border: '#dc2626', dot: '#dc2626' },
  high:   { label: 'Élevée', bg: '#fffbeb', border: '#d97706', dot: '#d97706' },
  normal: { label: 'Normale',bg: '#f8fafc', border: '#e2e8f0', dot: '#94a3b8' },
  low:    { label: 'Basse',  bg: '#f8fafc', border: '#e2e8f0', dot: '#cbd5e1' },
};

/* ── Utilitaire de date relative ──────────────────────────────────────────────── */
function relativeDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  const diff = Math.floor((Date.now() - d) / 1000);
  if (diff < 60)    return 'À l\'instant';
  if (diff < 3600)  return `Il y a ${Math.floor(diff / 60)} min`;
  if (diff < 86400) return `Il y a ${Math.floor(diff / 3600)}h`;
  if (diff < 604800) return `Il y a ${Math.floor(diff / 86400)} j`;
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
}

function fullDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function esc(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/* ══════════════════════════════════════════════════════════════════════════════
   COMPOSANT PRINCIPAL
══════════════════════════════════════════════════════════════════════════════ */
/**
 * Panneau notifications in-app (intégré dans Messagerie ou route legacy).
 * @param {{ embedded?: boolean, onUnreadCountChange?: (n: number) => void }} props
 */
export function NotificationsPanel({ embedded = false, onUnreadCountChange }) {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();

  /* ── État ── */
  const [notifications, setNotifications]   = useState([]);
  const [unreadCount,   setUnreadCount]     = useState(0);
  const [loading,       setLoading]         = useState(true);
  const [page,          setPage]            = useState(0);
  const [hasMore,       setHasMore]         = useState(false);
  const [settings,      setSettings]        = useState(() => loadNotifSettings());
  const [settingsOpen,  setSettingsOpen]    = useState(false);
  const [deleteMode,    setDeleteMode]      = useState(null); // 'read'|'dismissed'|'all'
  const [sending,       setSending]         = useState(false);
  const [selectedIds,   setSelectedIds]     = useState(() => new Set());
  const [emailModalOpen, setEmailModalOpen] = useState(false);

  /* ── Filtres ── */
  const [filterType,     setFilterType]     = useState('');
  const [filterPriority, setFilterPriority] = useState('');
  const [filterStatus,   setFilterStatus]   = useState('unread');
  const [sortBy,         setSortBy]         = useState('date');

  /* ── Formulaire inter-espace ── */
  const [interOpen, setInterOpen] = useState(false);
  const [interForm, setInterForm] = useState({
    title: '',
    message: '',
    destinataire_admin_id: '',
    destinataire_email: '',
    action_espace_code: '',
    aussiViaEmail: true,
  });

  const pollingRef = useRef(null);
  const visibilityTimerRef = useRef(null);

  /* ── Chargement ──
     explicitPage : pour « Voir plus » sans décalage d’un rendu (state page obsolète). */
  const load = useCallback(
    async (reset = false, explicitPage = null) => {
      const p = reset ? 0 : explicitPage != null ? explicitPage : page;
      if (reset) setPage(0);
      else if (explicitPage != null) setPage(explicitPage);
      setLoading(true);
      try {
        const filters = {
          limit: (p + 1) * PAGE_SIZE,
          sortBy,
          ...(filterType ? { type: filterType } : {}),
          ...(filterPriority ? { priority: filterPriority } : {}),
          ...(filterStatus === 'unread'
            ? { read: false }
            : filterStatus === 'read'
              ? { read: true }
              : {}),
          ...(filterStatus === 'all_including_dismissed'
            ? { includeDismissed: true }
            : { includeDismissed: false }),
        };
        const { notifications: list, unread } = await fetchNotifications(filters);
        const total = await fetchNotifications({ ...filters, limit: 9999 });
        setNotifications(list);
        setUnreadCount(unread);
        onUnreadCountChange?.(unread);
        setHasMore(total.notifications.length > list.length);
        bumpNotificationsHub();
      } catch {
        toast.error('Impossible de charger les notifications. Réessayez dans un instant.', 4500);
      } finally {
        setLoading(false);
      }
    },
    [page, filterType, filterPriority, filterStatus, sortBy, onUnreadCountChange],
  );

  /* Recharge quand les filtres changent (load dépend aussi de page : ne pas l’ajouter aux deps pour éviter une réinit à chaque « Voir plus »). */
  useEffect(() => {
    load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional : filtres seuls déclenchent reset liste
  }, [filterType, filterPriority, filterStatus, sortBy]);

  /* Polling : respecte « Vérification automatique » et l’intervalle des paramètres ; pause si onglet masqué */
  useEffect(() => {
    if (!settings.autoCheck) {
      if (pollingRef.current) clearInterval(pollingRef.current);
      return undefined;
    }
    const pollMs = Math.min(
      Math.max(Number(settings.checkIntervalMs) || 60_000, 30_000),
      600_000,
    );
    const tick = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      load(true);
    };
    pollingRef.current = window.setInterval(tick, pollMs);
    return () => {
      if (pollingRef.current) window.clearInterval(pollingRef.current);
    };
  }, [load, settings.autoCheck, settings.checkIntervalMs]);

  /* Rafraîchissement au retour sur l’onglet */
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) return;
      window.clearTimeout(visibilityTimerRef.current);
      visibilityTimerRef.current = window.setTimeout(() => load(true), 450);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearTimeout(visibilityTimerRef.current);
    };
  }, [load]);

  /* ── Actions ── */
  const handleMarkRead = useCallback(async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    setUnreadCount((c) => Math.max(0, c - 1));
    await patchNotification(id, { read: true });
    bumpNotificationsHub();
  }, []);

  const handleMarkUnread = useCallback(async (id) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: false } : n)));
    setUnreadCount((c) => c + 1);
    await patchNotification(id, { read: false });
    bumpNotificationsHub();
  }, []);

  const handleDismiss = useCallback(async (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await patchNotification(id, { dismissed: true });
    toast.info('Notification masquée.', 2500);
    bumpNotificationsHub();
  }, []);

  const handleDelete = useCallback(async (id) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
    await deleteNotification(id);
    toast.info('Notification supprimée.', 2500);
    bumpNotificationsHub();
  }, []);

  const handleMarkAllRead = useCallback(async () => {
    await markAllRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
    toast.success('Toutes les notifications ont été marquées comme lues.', 3500);
    bumpNotificationsHub();
  }, []);

  const handleDeleteMany = useCallback(async (mode) => {
    setDeleteMode(null);
    await deleteMany(mode);
    toast.success(
      mode === 'all'       ? 'Toutes les notifications supprimées.' :
      mode === 'read'      ? 'Notifications lues supprimées.' :
                             'Notifications masquées supprimées.',
      3500
    );
    await load(true);
  }, [load]);

  const handleAction = useCallback(
    (notif) => {
      if (!notif.read) handleMarkRead(notif.id);

      const rawUrl = typeof notif.action_url === 'string' ? notif.action_url.trim() : '';
      if (rawUrl) {
        if (/^https?:\/\//i.test(rawUrl)) {
          window.open(rawUrl, '_blank', 'noopener,noreferrer');
          return;
        }
        if (rawUrl.startsWith('/')) {
          navigate(rawUrl);
          return;
        }
      }

      if (notif.action_espace_code && notif.action_espace_code !== currentSociete?.codeInterne) {
        toast.info(
          `Cette notification concerne l'espace « ${notif.action_espace_code} » — basculez de société ou d'espace pour la traiter.`,
          5000,
        );
        return;
      }

      const viewRaw = typeof notif.action_view === 'string' ? notif.action_view.trim() : '';
      if (viewRaw) {
        if (isKnownDashboardModule(viewRaw)) {
          navigate(getDashboardModuleHref(normalizeDashboardViewId(viewRaw)));
          return;
        }
        try {
          document.querySelectorAll('iframe').forEach((f) => {
            try {
              f.contentWindow.postMessage({ type: 'FINAXIS_NAV', view: viewRaw }, '*');
            } catch (_) {
              /* cross-origin */
            }
          });
          toast.info('Navigation dossier demandée (vue legacy).', 2800);
        } catch (_) {
          toast.warn('Navigation impossible pour cette notification.', 3500);
        }
      }
    },
    [handleMarkRead, currentSociete, navigate],
  );

  const toggleNotifSelected = (id) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openEmailForNotifications = useCallback((list) => {
    if (!list?.length) {
      toast.error('Sélectionnez au moins une notification.');
      return;
    }
    setSelectedIds(new Set(list.map((n) => n.id)));
    setEmailModalOpen(true);
  }, []);

  /* ── Envoi inter-espace ── */
  const handleInterSend = useCallback(async () => {
    if (!interForm.title.trim() || !interForm.destinataire_admin_id.trim()) {
      toast.error('Le titre et l\'ID destinataire sont requis.'); return;
    }
    setSending(true);
    try {
      const created = await createNotification({
        type: 'lien_espace', priority: 'normal',
        title: interForm.title,
        message: interForm.message,
        destinataire_admin_id: interForm.destinataire_admin_id,
        action_espace_code: interForm.action_espace_code || null,
        action_label: 'Ouvrir l\'espace',
        societe_id: currentSociete?.id || null,
        societe_nom: currentSociete?.raisonSociale || null,
      });
      toast.success('Notification enregistrée dans l\'espace destinataire.');
      if (interForm.aussiViaEmail && (settings.openMailOnInterSend !== false)) {
        const notifPayload = {
          title: interForm.title,
          message: interForm.message,
          type: 'lien_espace',
          priority: 'normal',
          action_espace_code: interForm.action_espace_code,
          created_at: new Date().toISOString(),
          id: created?.id,
        };
        try {
          await transmitNotificationsByEmail({
            to: interForm.destinataire_email.trim() || settings.defaultMailTo || '',
            subject: interForm.title,
            body: buildNotificationsEmailBody({
              notifications: [notifPayload],
              intro: 'Notification inter-espace FINAXIS',
              senderName: user?.displayName || '',
            }),
            notifications: [notifPayload],
          });
          toast.success('Messagerie ouverte pour compléter l\'envoi e-mail.');
        } catch (e) {
          if (e?.name !== 'AbortError') {
            toast.warn(e?.message || 'Messagerie non ouverte — notification in-app créée.');
          }
        }
      }
      setInterOpen(false);
      setInterForm({
        title: '',
        message: '',
        destinataire_admin_id: '',
        destinataire_email: '',
        action_espace_code: '',
        aussiViaEmail: true,
      });
      await load(true);
    } catch {
      toast.error('Erreur lors de l\'envoi.');
    } finally { setSending(false); }
  }, [interForm, currentSociete, load, settings, user]);

  /* ── Sauvegarde paramètres ── */
  const handleSaveSettings = useCallback((s) => {
    setSettings(s);
    saveNotifSettings(s);
  }, []);

  /* ── Rendu ── */
  const visibleNotifs = notifications;
  const selectedNotifications = visibleNotifs.filter((n) => selectedIds.has(n.id));
  const allVisibleSelected =
    visibleNotifs.length > 0 && visibleNotifs.every((n) => selectedIds.has(n.id));

  const toggleSelectAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleNotifs.forEach((n) => next.delete(n.id));
      } else {
        visibleNotifs.forEach((n) => next.add(n.id));
      }
      return next;
    });
  };

  const emailDefaultSubject = useMemo(() => {
    const soc = String(currentSociete?.raisonSociale || currentSociete?.denomination || '').trim();
    const n = selectedNotifications.length;
    const base = n === 1 ? selectedNotifications[0]?.title : `${n} notifications`;
    return ['Notifications', soc, base].filter(Boolean).join(' — ');
  }, [currentSociete, selectedNotifications]);

  const toolbar = (
    <div
      style={
        embedded
          ? {
              display: 'flex',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 14,
              alignItems: 'center',
            }
          : S.headerActions
      }
    >
      {unreadCount > 0 && (
        <button style={S.btnPrimary} onClick={handleMarkAllRead}>
          ✓ Tout marquer lu
        </button>
      )}
      <button
        style={S.btnOutline}
        onClick={() => openEmailForNotifications(selectedNotifications)}
        disabled={!selectedNotifications.length}
        title="Transmettre par votre messagerie"
      >
        ✉️ E-mail ({selectedNotifications.length || 0})
      </button>
      <button style={S.btnOutline} onClick={() => setInterOpen(true)} title="Envoyer une notification à un autre espace">
        🔗 Inter-espace
      </button>
      <button style={S.btnOutline} onClick={() => setDeleteMode('choose')} title="Supprimer en lot">
        🗑️ Nettoyer
      </button>
      <button style={S.btnGhost} onClick={() => setSettingsOpen(true)} title="Paramètres">
        ⚙️
      </button>
    </div>
  );

  return (
    <div className={embedded ? undefined : 'native-view-modern'} style={embedded ? undefined : S.page}>
      {!embedded ? (
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>🔔</div>
            <div>
              <h2 style={S.headerTitle}>Notifications</h2>
              <p style={S.headerSub}>
                {unreadCount > 0
                  ? `${unreadCount} non lue${unreadCount > 1 ? 's' : ''} — espace personnel de ${user?.displayName || 'vous'}`
                  : `Aucune non lue — ${user?.displayName || 'vous'}`}
              </p>
            </div>
          </div>
          {toolbar}
        </div>
      ) : (
        toolbar
      )}

      {/* ── Filtres ── */}
      <div style={S.filtersRow}>
        <select style={S.select} value={filterType} onChange={e => setFilterType(e.target.value)}>
          <option value="">Tous les types</option>
          {Object.entries(TYPE_CFG).map(([k, v]) => (
            <option key={k} value={k}>{v.icon} {v.label}</option>
          ))}
        </select>
        <select style={S.select} value={filterPriority} onChange={e => setFilterPriority(e.target.value)}>
          <option value="">Toutes priorités</option>
          {Object.entries(PRIORITY_CFG).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <select style={S.select} value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="unread">Non lues</option>
          <option value="all">Toutes (actives)</option>
          <option value="read">Lues</option>
          <option value="all_including_dismissed">Avec masquées</option>
        </select>
        <select style={S.select} value={sortBy} onChange={e => setSortBy(e.target.value)}>
          <option value="date">Tri : Date</option>
          <option value="priority">Tri : Priorité</option>
        </select>
        <button style={S.btnGhost} onClick={() => load(true)} title="Actualiser">↻</button>
      </div>

      {visibleNotifs.length > 0 && (
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            marginBottom: 14,
            padding: '10px 14px',
            borderRadius: 12,
            border: '1px solid var(--nv-border, #e2e8f0)',
            background: 'rgba(13,148,136,.04)',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <input type="checkbox" checked={allVisibleSelected} onChange={toggleSelectAllVisible} />
            Tout sélectionner ({visibleNotifs.length})
          </label>
          <button
            type="button"
            style={S.btnPrimary}
            disabled={!selectedNotifications.length}
            onClick={() => setEmailModalOpen(true)}
          >
            Transmettre par e-mail
          </button>
          {selectedNotifications.length > 0 ? (
            <button type="button" style={S.btnGhost} onClick={() => setSelectedIds(new Set())}>
              Effacer la sélection
            </button>
          ) : null}
        </div>
      )}

      {!settings.autoCheck && (
        <p style={{ fontSize: 12, color: '#78716c', margin: '0 0 14px', lineHeight: 1.5 }}>
          Vérification automatique désactivée dans les paramètres — utilisez le bouton ↻ pour actualiser la liste et le
          badge.
        </p>
      )}

      {/* ── Liste ── */}
      {loading && notifications.length === 0 ? (
        <div style={S.center}><Spinner /></div>
      ) : visibleNotifs.length === 0 ? (
        <EmptyState filterStatus={filterStatus} />
      ) : (
        <div style={S.list}>
          {visibleNotifs.map(n => (
            <NotifCard
              key={n.id}
              notif={n}
              selected={selectedIds.has(n.id)}
              onToggleSelect={() => toggleNotifSelected(n.id)}
              onRead={handleMarkRead}
              onUnread={handleMarkUnread}
              onDismiss={handleDismiss}
              onDelete={handleDelete}
              onAction={handleAction}
              onEmail={() => openEmailForNotifications([n])}
            />
          ))}
          {hasMore && (
            <div style={S.loadMoreWrap}>
              <button
                style={S.btnOutline}
                onClick={() => load(false, page + 1)}
                disabled={loading}
              >
                {loading ? 'Chargement…' : 'Voir plus'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Modal : Suppression en lot ── */}
      <HubModal
        open={deleteMode === 'choose'}
        icon="🗑️"
        title="Nettoyer les notifications"
        body="Choisissez les notifications à supprimer définitivement."
        onEscape={() => setDeleteMode(null)}
        danger
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={() => setDeleteMode(null)}>Annuler</HubModalBtn>
            <HubModalBtn variant="danger" onClick={() => handleDeleteMany('read')}>Supprimer les lues</HubModalBtn>
            <HubModalBtn variant="danger" onClick={() => handleDeleteMany('dismissed')}>Supprimer les masquées</HubModalBtn>
            <HubModalBtn variant="danger" onClick={() => handleDeleteMany('all')}>Tout supprimer</HubModalBtn>
          </>
        }
      />

      {/* ── Modal : Envoi inter-espace ── */}
      <HubModal
        open={interOpen}
        icon="🔗"
        title="Notification inter-espace"
        body={
          <div style={{ textAlign: 'left' }}>
            <p style={{ marginBottom: 16, color: '#64748b', fontSize: 13 }}>
              Notification in-app dans l&apos;espace destinataire, puis ouverture de{' '}
              <strong>votre messagerie</strong> pour l&apos;envoi e-mail (aucun serveur d&apos;envoi WARDA).
            </p>
            <label style={S.label}>ID destinataire (administrateur_id) *</label>
            <input style={S.input} value={interForm.destinataire_admin_id}
              onChange={e => setInterForm(f => ({ ...f, destinataire_admin_id: e.target.value }))}
              placeholder="admin_xxx" />
            <label style={S.label}>Titre *</label>
            <input style={S.input} value={interForm.title}
              onChange={e => setInterForm(f => ({ ...f, title: e.target.value }))}
              placeholder="Objet de la notification" />
            <label style={S.label}>Message</label>
            <textarea style={{ ...S.input, minHeight: 70 }} value={interForm.message}
              onChange={e => setInterForm(f => ({ ...f, message: e.target.value }))}
              placeholder="Détails…" />
            <label style={S.label}>Code société cible (action_espace_code)</label>
            <input style={S.input} value={interForm.action_espace_code}
              onChange={e => setInterForm(f => ({ ...f, action_espace_code: e.target.value }))}
              placeholder="SOC001 (optionnel)" />
            <label style={S.label}>E-mail destinataire (messagerie)</label>
            <input
              style={S.input}
              type="email"
              value={interForm.destinataire_email}
              onChange={(e) => setInterForm((f) => ({ ...f, destinataire_email: e.target.value }))}
              placeholder={settings.defaultMailTo || 'comptable@exemple.fr'}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={interForm.aussiViaEmail}
                onChange={(e) => setInterForm((f) => ({ ...f, aussiViaEmail: e.target.checked }))}
              />
              Ouvrir ma messagerie après l&apos;enregistrement
            </label>
          </div>
        }
        onEscape={() => setInterOpen(false)}
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={() => setInterOpen(false)}>Annuler</HubModalBtn>
            <HubModalBtn variant="primary" onClick={handleInterSend} disabled={sending}>
              {sending ? 'Envoi…' : 'Envoyer'}
            </HubModalBtn>
          </>
        }
      />

      {/* ── Modal : Paramètres ── */}
      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveSettings}
      />

      <NotificationEmailTransmitModal
        open={emailModalOpen}
        notifications={selectedNotifications}
        defaultTo={settings.defaultMailTo || ''}
        defaultSubject={emailDefaultSubject}
        senderName={user?.displayName || readUserEmail(user)}
        onClose={() => setEmailModalOpen(false)}
      />
    </div>
  );
}

/** Route legacy `/dashboard/notifications` → Messagerie. */
export default function NotificationsView() {
  return <Navigate to="/dashboard/messagerie?tab=inbox" replace />;
}

/* ══════════════════════════════════════════════════════════════════════════════
   Carte de notification
══════════════════════════════════════════════════════════════════════════════ */
function NotifCard({
  notif,
  selected = false,
  onToggleSelect,
  onRead,
  onUnread,
  onDismiss,
  onDelete,
  onAction,
  onEmail,
}) {
  const [expanded, setExpanded] = useState(false);
  const typeCfg = TYPE_CFG[notif.type] || TYPE_CFG.info;
  const prioCfg = PRIORITY_CFG[notif.priority] || PRIORITY_CFG.normal;
  const isUnread = !notif.read;
  const isInterEspace = notif.type === 'lien_espace' || !!notif.action_espace_code;
  const hasAction = notif.action_view || notif.action_url || notif.action_espace_code;

  return (
    <div className="native-card-modern" style={{
      ...S.card,
      background: prioCfg.bg,
      borderColor: isUnread ? prioCfg.border : '#e2e8f0',
      borderLeftWidth: 4,
      borderLeftColor: typeCfg.color,
      opacity: notif.dismissed ? 0.55 : 1,
      outline: selected ? '2px solid rgba(13,148,136,.35)' : undefined,
    }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
        <div style={{ padding: '12px 0 0 12px' }} onClick={(e) => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggleSelect}
            aria-label={`Sélectionner ${notif.title}`}
          />
        </div>
        <div
          style={{ ...S.cardRow, flex: 1, minWidth: 0 }}
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label={`${notif.title || 'Notification'} — ${expanded ? 'réduire' : 'développer'}`}
        onClick={() => setExpanded((e) => !e)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setExpanded((x) => !x);
          }
        }}
      >
        {/* Point non-lu */}
        <div style={{ ...S.unreadDot, opacity: isUnread ? 1 : 0 }} />

        {/* Icône type */}
        <div style={{ ...S.typeIcon, background: typeCfg.color + '1a', color: typeCfg.color }}>
          {typeCfg.icon}
        </div>

        {/* Corps */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={S.cardTop}>
            <span style={{ ...S.cardTitle, fontWeight: isUnread ? 700 : 500 }}>
              {notif.title}
            </span>
            <div style={S.cardMeta}>
              {isInterEspace && (
                <span style={{ ...S.badge, background: '#0891b220', color: '#0891b2' }}>inter-espace</span>
              )}
              <span style={{ ...S.badge, background: prioCfg.border + '20', color: prioCfg.dot }}>
                {PRIORITY_CFG[notif.priority]?.label || 'Normale'}
              </span>
              <span style={S.dateLabel}>{relativeDate(notif.created_at || notif.timestamp)}</span>
            </div>
          </div>
          {notif.message && (
            <p style={S.cardMsg}>{notif.message}</p>
          )}
        </div>
        </div>
      </div>

      {/* Zone étendue */}
      {expanded && (
        <div style={S.expandedZone} onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
          {/* Détails métier */}
          {(notif.societe_nom || notif.exercice_code || notif.entity_type) && (
            <div style={S.contextRow}>
              {notif.societe_nom && <Chip label="Société" value={notif.societe_nom} />}
              {notif.exercice_code && <Chip label="Exercice" value={notif.exercice_code} />}
              {notif.entity_type && <Chip label="Entité" value={notif.entity_type + (notif.entity_id ? ` #${notif.entity_id.slice(0,8)}` : '')} />}
              {notif.action_espace_code && <Chip label="Espace cible" value={notif.action_espace_code} color="#0891b2" />}
            </div>
          )}
          {/* Date complète */}
          <p style={{ fontSize: 11, color: '#94a3b8', margin: '6px 0 10px' }}>
            Reçue le {fullDate(notif.created_at || notif.timestamp)}
          </p>
          {/* Boutons d'action */}
          <div style={S.cardActions}>
            {hasAction && (
              <button style={S.btnPrimary} onClick={() => onAction(notif)}>
                {notif.action_label || (notif.action_espace_code ? '🔗 Ouvrir l\'espace' : '→ Voir')}
              </button>
            )}
            {isUnread
              ? <button style={S.btnOutline} onClick={() => onRead(notif.id)}>✓ Marquer lu</button>
              : <button style={S.btnOutline} onClick={() => onUnread(notif.id)}>◯ Marquer non lu</button>
            }
            <button style={S.btnOutline} onClick={() => onDismiss(notif.id)}>Masquer</button>
            <button style={{ ...S.btnOutline, color: '#dc2626', borderColor: '#fca5a5' }}
              onClick={() => onDelete(notif.id)}>Supprimer</button>
            <button style={S.btnOutline} onClick={() => onEmail?.()} title="Messagerie locale">
              ✉️ Transmettre par e-mail
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Sous-composants ──────────────────────────────────────────────────────────── */
function Chip({ label, value, color = '#0d9488' }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11,
      background: color + '14', color, borderRadius: 6, padding: '2px 8px', fontWeight: 600 }}>
      <span style={{ opacity: 0.7 }}>{label} :</span> {value}
    </span>
  );
}

function Spinner() {
  return (
    <div style={{ width: 32, height: 32, border: '3px solid rgba(13,148,136,.2)',
      borderTopColor: '#0d9488', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
  );
}

function EmptyState({ filterStatus }) {
  return (
    <div style={S.emptyState}>
      <div style={{ fontSize: 52, marginBottom: 16 }}>🔔</div>
      <h3 style={{ fontSize: 18, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>
        {filterStatus === 'unread' ? 'Aucune notification non lue' : 'Aucune notification'}
      </h3>
      <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.6 }}>
        {filterStatus === 'unread'
          ? 'Votre espace est à jour. Les nouvelles notifications apparaîtront ici.'
          : 'Aucune notification ne correspond aux filtres sélectionnés.'}
      </p>
    </div>
  );
}

/* ── Modal paramètres ──────────────────────────────────────────────────────────── */
function SettingsModal({ open, settings, onClose, onSave }) {
  const [s, setS] = useState(settings);
  const sRef = useRef(settings);
  useEffect(() => { if (open) setS(settings); }, [open, settings]);
  sRef.current = s;

  const persistSettings = useCallback(async () => {
    onSave(sRef.current);
    return true;
  }, [onSave]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: open,
    resetKey: open ? 'open' : 'closed',
    deps: [s, open],
    onPersist: persistSettings,
    delayMs: 800,
  });

  const toggle = (key) => setS(prev => ({ ...prev, [key]: !prev[key] }));
  const toggleCat = (cat) => setS(prev => ({
    ...prev,
    categories: { ...prev.categories, [cat]: !prev.categories[cat] },
  }));

  return (
    <HubModal
      open={open}
      icon="⚙️"
      title="Paramètres des notifications"
      onEscape={onClose}
      body={
        <div style={{ textAlign: 'left' }}>
          <ToggleRow label="Notifications activées" checked={s.enabled} onChange={() => toggle('enabled')} />
          <ToggleRow label="Vérification automatique" checked={s.autoCheck} onChange={() => toggle('autoCheck')} />
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase',
              letterSpacing: '0.06em', marginBottom: 10 }}>Catégories actives</p>
            {Object.entries(TYPE_CFG).map(([k, v]) => (
              <ToggleRow key={k} label={`${v.icon} ${v.label}`}
                checked={s.categories?.[k] !== false} onChange={() => toggleCat(k)} />
            ))}
          </div>
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid #e2e8f0' }}>
            <p style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase',
              letterSpacing: '0.06em', marginBottom: 10 }}>Transmission e-mail</p>
            <label style={{ fontSize: 12, fontWeight: 600, display: 'block', marginBottom: 4 }}>
              Destinataire par défaut
            </label>
            <input
              type="email"
              value={s.defaultMailTo || ''}
              onChange={(e) => setS((prev) => ({ ...prev, defaultMailTo: e.target.value }))}
              placeholder="optionnel — prérempli dans la modale"
              style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #e2e8f0', marginBottom: 10 }}
            />
            <ToggleRow
              label="Ouvrir la messagerie après envoi inter-espace"
              checked={s.openMailOnInterSend !== false}
              onChange={() => setS((prev) => ({ ...prev, openMailOnInterSend: !prev.openMailOnInterSend }))}
            />
          </div>
        </div>
      }
      footer={
        <>
          <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
          <HubModalBtn variant="ghost" onClick={onClose}>Fermer</HubModalBtn>
        </>
      }
    />
  );
}

function ToggleRow({ label, checked, onChange }) {
  return (
    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      padding: '8px 0', cursor: 'pointer', gap: 12 }}>
      <span style={{ fontSize: 14, color: '#374151' }}>{label}</span>
      <div onClick={onChange} style={{
        width: 40, height: 22, borderRadius: 11, background: checked ? '#0d9488' : '#e2e8f0',
        position: 'relative', cursor: 'pointer', transition: 'background .2s', flexShrink: 0,
      }}>
        <div style={{
          position: 'absolute', top: 3, left: checked ? 20 : 3, width: 16, height: 16,
          borderRadius: '50%', background: '#fff', transition: 'left .2s',
          boxShadow: '0 1px 3px rgba(0,0,0,.2)',
        }} />
      </div>
    </label>
  );
}

/* ══════════════════════════════════════════════════════════════════════════════
   STYLES
══════════════════════════════════════════════════════════════════════════════ */
const S = {
  ...NV,
  ...NVNotifications,
  headerIcon: headerIconGradient('#0d9488', '#0891b2'),
};
