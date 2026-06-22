/**
 * Messagerie unifiée — notifications in-app + envois e-mail à confirmer.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import HubModal, { HubModalBtn } from '../components/HubModal.jsx';
import { NotificationsPanel } from './NotificationsView.jsx';
import { useAuth } from '../contexts/useAuth';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { fetchBadgeCount } from '../lib/notificationService.js';
import {
  listMessagerieMessages,
  countPending,
  cancelMessagerieMessage,
  MESSAGERIE_STATUS,
  MESSAGERIE_KIND_LABELS,
} from '../lib/messagerie/messagerieHub.js';
import {
  confirmAndSendMessagerieMessage,
  confirmAndSendMessagerieMany,
} from '../lib/messagerie/messagerieSend.js';
import { toast } from '../lib/toastService.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';

const S = {
  ...NV,
  headerIcon: headerIconGradient('#4f46e5', '#6366f1'),
  btnPrimary: btnPrimaryGradient('#4f46e5', '#6366f1'),
};

const TABS = [
  { id: 'inbox', label: 'Notifications', icon: '🔔' },
  { id: 'envoi', label: 'Envois e-mail', icon: '✉️' },
];

function KindBadge({ kind }) {
  const label = MESSAGERIE_KIND_LABELS[kind] || kind;
  const sensitive = kind === 'credentials';
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 700,
        padding: '2px 8px',
        borderRadius: 999,
        background: sensitive ? 'rgba(220,38,38,.12)' : 'rgba(79,70,229,.12)',
        color: sensitive ? '#b91c1c' : '#4338ca',
      }}
    >
      {label}
    </span>
  );
}

function MessagerieEnvoiPanel() {
  const { currentSociete } = useAuth();
  const [messages, setMessages] = useState([]);
  const [filterStatus, setFilterStatus] = useState('pending_confirmation');
  const [filterKind, setFilterKind] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [confirmMsg, setConfirmMsg] = useState(null);
  const [confirmTo, setConfirmTo] = useState('');
  const [sending, setSending] = useState(false);

  const reload = useCallback(() => {
    setMessages(listMessagerieMessages({}));
  }, []);

  useEffect(() => {
    reload();
    const onChange = () => reload();
    window.addEventListener(FINAXIS_EVENT.MESSAGERIE_CHANGED, onChange);
    return () => window.removeEventListener(FINAXIS_EVENT.MESSAGERIE_CHANGED, onChange);
  }, [reload]);

  const filtered = useMemo(() => {
    let rows = messages;
    if (filterStatus) rows = rows.filter((m) => m.status === filterStatus);
    if (filterKind) rows = rows.filter((m) => m.kind === filterKind);
    return rows;
  }, [messages, filterStatus, filterKind]);

  const pendingCount = useMemo(() => countPending(messages), [messages]);
  const selectedPending = useMemo(
    () => filtered.filter((m) => selected.has(m.id) && m.status === MESSAGERIE_STATUS.PENDING),
    [filtered, selected],
  );
  const allPendingSelected =
    filtered.filter((m) => m.status === MESSAGERIE_STATUS.PENDING).length > 0 &&
    filtered
      .filter((m) => m.status === MESSAGERIE_STATUS.PENDING)
      .every((m) => selected.has(m.id));

  const toggleSelect = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllPending = () => {
    const pending = filtered.filter((m) => m.status === MESSAGERIE_STATUS.PENDING);
    setSelected((prev) => {
      const next = new Set(prev);
      if (allPendingSelected) pending.forEach((m) => next.delete(m.id));
      else pending.forEach((m) => next.add(m.id));
      return next;
    });
  };

  const openConfirm = (msg) => {
    setConfirmMsg(msg);
    setConfirmTo(msg.to || '');
  };

  const handleConfirmSend = async () => {
    if (!confirmMsg) return;
    setSending(true);
    try {
      const { method } = await confirmAndSendMessagerieMessage(confirmMsg.id, {
        to: confirmTo.trim(),
      });
      toast.success(
        method === 'share'
          ? 'Envoi via le partage système — choisissez votre messagerie.'
          : 'Messagerie ouverte — message prérempli.',
      );
      setConfirmMsg(null);
      setSelected(new Set());
      reload();
    } catch (e) {
      if (e?.name !== 'AbortError') toast.error(e?.message || 'Envoi impossible');
    } finally {
      setSending(false);
    }
  };

  const handleBatchSend = async () => {
    if (!selectedPending.length) {
      toast.error('Sélectionnez des messages en attente de confirmation.');
      return;
    }
    setSending(true);
    try {
      const { method, count } = await confirmAndSendMessagerieMany(
        selectedPending.map((m) => m.id),
        { to: selectedPending[0]?.to },
      );
      toast.success(
        `${count} message(s) — ${method === 'share' ? 'partage système' : 'client mail ouvert'}.`,
      );
      setSelected(new Set());
      reload();
    } catch (e) {
      if (e?.name !== 'AbortError') toast.error(e?.message || 'Envoi impossible');
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: 12,
          marginBottom: 18,
        }}
      >
        <div style={{ ...NV.card, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
            En attente
          </div>
          <div style={{ fontSize: 28, fontWeight: 800, color: pendingCount ? '#b45309' : 'inherit' }}>
            {pendingCount}
          </div>
        </div>
        <div style={{ ...NV.card, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
            Affichés
          </div>
          <div style={{ fontSize: 28, fontWeight: 800 }}>{filtered.length}</div>
        </div>
        <div style={{ ...NV.card, padding: '14px 16px' }}>
          <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
            Société
          </div>
          <div style={{ fontSize: 14, fontWeight: 700, marginTop: 6 }}>
            {currentSociete?.raisonSociale || '—'}
          </div>
        </div>
      </div>

      <div
        style={{
          ...NV.card,
          padding: '12px 16px',
          marginBottom: 16,
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'flex-end',
        }}
      >
        <label>
          <span style={NV.label}>Statut</span>
          <select style={NV.input} value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="">Tous</option>
            <option value={MESSAGERIE_STATUS.PENDING}>À confirmer</option>
            <option value={MESSAGERIE_STATUS.SENT}>Envoyés</option>
            <option value={MESSAGERIE_STATUS.CANCELLED}>Annulés</option>
          </select>
        </label>
        <label>
          <span style={NV.label}>Type</span>
          <select style={NV.input} value={filterKind} onChange={(e) => setFilterKind(e.target.value)}>
            <option value="">Tous</option>
            {Object.entries(MESSAGERIE_KIND_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="button" style={NV.btnGhost} onClick={reload}>
          Actualiser
        </button>
      </div>

      {filtered.some((m) => m.status === MESSAGERIE_STATUS.PENDING) ? (
        <div
          style={{
            ...NV.card,
            padding: '12px 16px',
            marginBottom: 16,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
            <input type="checkbox" checked={allPendingSelected} onChange={toggleSelectAllPending} />
            Tout sélectionner (en attente)
          </label>
          <button
            type="button"
            style={S.btnPrimary}
            disabled={!selectedPending.length || sending}
            onClick={handleBatchSend}
          >
            Confirmer et envoyer ({selectedPending.length || 0})
          </button>
        </div>
      ) : null}

      {filtered.length === 0 ? (
        <div style={{ ...NV.banner, textAlign: 'center', padding: 48 }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>✉️</div>
          <p style={{ margin: 0 }}>
            Aucun envoi pour ces filtres. Les modules alimentent cette file lors des actions sur
            identifiants, mots de passe ou accès.
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {filtered.map((msg) => {
            const isPending = msg.status === MESSAGERIE_STATUS.PENDING;
            const checked = selected.has(msg.id);
            return (
              <div
                key={msg.id}
                style={{
                  ...NV.card,
                  padding: '16px 18px',
                  borderLeft: `4px solid ${isPending ? '#f59e0b' : msg.status === MESSAGERIE_STATUS.SENT ? '#059669' : '#94a3b8'}`,
                  outline: checked ? '2px solid rgba(79,70,229,.35)' : undefined,
                }}
              >
                <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                  {isPending ? (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(msg.id)}
                      style={{ marginTop: 4 }}
                    />
                  ) : (
                    <span style={{ width: 18 }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
                      <KindBadge kind={msg.kind} />
                      <span style={{ fontSize: 12, color: 'var(--nv-muted)' }}>
                        {msg.moduleLabel} · {new Date(msg.created_at).toLocaleString('fr-FR')}
                      </span>
                      {msg.sensitive ? (
                        <span style={{ fontSize: 10, fontWeight: 700, color: '#b91c1c' }}>Sensible</span>
                      ) : null}
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: 6,
                          background:
                            msg.status === MESSAGERIE_STATUS.SENT
                              ? 'rgba(5,150,105,.12)'
                              : msg.status === MESSAGERIE_STATUS.PENDING
                                ? 'rgba(245,158,11,.15)'
                                : 'rgba(148,163,184,.2)',
                        }}
                      >
                        {msg.status === MESSAGERIE_STATUS.PENDING
                          ? 'À confirmer'
                          : msg.status === MESSAGERIE_STATUS.SENT
                            ? 'Envoyé'
                            : 'Annulé'}
                      </span>
                    </div>
                    <h3 style={{ margin: '0 0 6px', fontSize: 16 }}>{msg.subject}</h3>
                    <p style={{ margin: '0 0 8px', fontSize: 13, color: 'var(--nv-muted)' }}>
                      À : {msg.toLabel || msg.to || '—'}
                      {msg.to ? ` (${msg.to})` : ''}
                    </p>
                    <pre
                      style={{
                        margin: 0,
                        fontSize: 12,
                        lineHeight: 1.45,
                        whiteSpace: 'pre-wrap',
                        maxHeight: 120,
                        overflow: 'auto',
                        background: 'rgba(15,23,42,.04)',
                        padding: 10,
                        borderRadius: 8,
                      }}
                    >
                      {msg.body}
                    </pre>
                  </div>
                </div>
                {isPending ? (
                  <div style={{ display: 'flex', gap: 8, marginTop: 12, marginLeft: 30, flexWrap: 'wrap' }}>
                    <button type="button" style={S.btnPrimary} onClick={() => openConfirm(msg)}>
                      Confirmer et envoyer
                    </button>
                    <button
                      type="button"
                      style={NV.btnOutline}
                      onClick={() => {
                        cancelMessagerieMessage(msg.id);
                        reload();
                        toast.info('Message annulé.');
                      }}
                    >
                      Annuler
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      <HubModal
        open={Boolean(confirmMsg)}
        icon="✉️"
        title="Confirmer l'envoi"
        onEscape={() => !sending && setConfirmMsg(null)}
        panelMaxWidth={560}
        bodyAlign="left"
        scrollBody
        footerLayout="row"
        body={
          confirmMsg ? (
            <div style={{ display: 'grid', gap: 12 }}>
              <p style={{ margin: 0, fontSize: 13, color: 'var(--nv-muted)' }}>
                Le message sera transmis via <strong>votre client mail</strong> (Outlook, Mail…).
                Vérifiez le destinataire et le contenu avant de valider.
              </p>
              {confirmMsg.sensitive ? (
                <p style={{ margin: 0, fontSize: 12, color: '#b91c1c', fontWeight: 600 }}>
                  Message sensible (identifiants / mot de passe) — vérifiez le canal de transmission.
                </p>
              ) : null}
              <label>
                <span style={NV.label}>Destinataire e-mail</span>
                <input
                  type="email"
                  style={NV.input}
                  value={confirmTo}
                  onChange={(e) => setConfirmTo(e.target.value)}
                />
              </label>
              <div>
                <span style={NV.label}>Objet</span>
                <div style={{ fontWeight: 700 }}>{confirmMsg.subject}</div>
              </div>
              <pre
                style={{
                  margin: 0,
                  fontSize: 12,
                  whiteSpace: 'pre-wrap',
                  maxHeight: 200,
                  overflow: 'auto',
                  padding: 12,
                  background: 'rgba(15,23,42,.04)',
                  borderRadius: 8,
                }}
              >
                {confirmMsg.body}
              </pre>
            </div>
          ) : null
        }
        footer={
          <>
            <HubModalBtn variant="ghost" block={false} onClick={() => setConfirmMsg(null)} disabled={sending}>
              Retour
            </HubModalBtn>
            <HubModalBtn block={false} onClick={handleConfirmSend} disabled={sending}>
              {sending ? 'Ouverture…' : 'Ouvrir ma messagerie'}
            </HubModalBtn>
          </>
        }
      />
    </>
  );
}

export default function MessagerieView() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'envoi' ? 'envoi' : 'inbox';
  const [unreadNotif, setUnreadNotif] = useState(0);
  const [pendingEnvoi, setPendingEnvoi] = useState(() => countPending());

  useEffect(() => {
    let cancelled = false;
    fetchBadgeCount().then((n) => {
      if (!cancelled) setUnreadNotif(n);
    });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  useEffect(() => {
    const refreshPending = () => setPendingEnvoi(countPending());
    refreshPending();
    window.addEventListener(FINAXIS_EVENT.MESSAGERIE_CHANGED, refreshPending);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, refreshPending);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.MESSAGERIE_CHANGED, refreshPending);
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, refreshPending);
    };
  }, []);

  const setTab = (id) => {
    const next = new URLSearchParams(searchParams);
    if (id === 'inbox') next.delete('tab');
    else next.set('tab', id);
    setSearchParams(next, { replace: true });
  };

  return (
    <div style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={S.headerIcon} aria-hidden>
            ✉️
          </div>
          <div>
            <h1 style={NV.headerTitle}>Messagerie</h1>
            <p style={NV.headerSub}>
              Notifications in-app et envois e-mail (identifiants, mots de passe, accès, espaces).
              Chaque envoi externe passe par <strong>votre messagerie sécurisée</strong> après confirmation —
              aucun serveur d&apos;envoi WARDA.
              {user?.displayName ? ` — ${user.displayName}` : ''}
            </p>
          </div>
        </div>
      </header>

      <div
        role="tablist"
        aria-label="Sections messagerie"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          marginBottom: 20,
          borderBottom: '1px solid var(--nv-border, #e2e8f0)',
          paddingBottom: 4,
        }}
      >
        {TABS.map((t) => {
          const active = tab === t.id;
          const badge =
            t.id === 'inbox' ? unreadNotif : t.id === 'envoi' ? pendingEnvoi : 0;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 16px',
                border: 'none',
                borderBottom: active ? '3px solid #4f46e5' : '3px solid transparent',
                background: active ? 'rgba(79,70,229,.08)' : 'transparent',
                color: active ? '#4338ca' : 'var(--nv-muted)',
                fontWeight: active ? 700 : 600,
                fontSize: 14,
                borderRadius: '8px 8px 0 0',
                cursor: 'pointer',
              }}
            >
              <span aria-hidden>{t.icon}</span>
              {t.label}
              {badge > 0 ? (
                <span
                  style={{
                    minWidth: 20,
                    height: 20,
                    padding: '0 6px',
                    borderRadius: 99,
                    background: t.id === 'envoi' ? '#f59e0b' : '#ef4444',
                    color: '#fff',
                    fontSize: 11,
                    fontWeight: 800,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {badge > 99 ? '99+' : badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {tab === 'inbox' ? (
        <NotificationsPanel embedded onUnreadCountChange={setUnreadNotif} />
      ) : (
        <MessagerieEnvoiPanel />
      )}
    </div>
  );
}
