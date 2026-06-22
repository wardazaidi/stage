/**
 * Vue React — Workflow & validations (Pilotage).
 * Stockage partagé avec le legacy : localStorage `workflows`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import HubModal, { HubModalBtn } from '../components/HubModal';
import { toast } from '../lib/toastService';
import {
  WORKFLOW_STORAGE_KEY,
  loadWorkflows,
  sortWorkflowHistory,
  workflowApprove,
  workflowCanApprove,
  workflowReject,
  workflowRoleDisplayName,
  getWorkflowTypeLabel,
} from '../lib/workflowLocal';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

const S = {
  ...NV,
  headerIcon: headerIconGradient('#6366f1', '#8b5cf6'),
  btnApprove: btnPrimaryGradient('#059669', '#047857'),
  btnReject: {
    padding: '11px 18px',
    borderRadius: 12,
    border: 'none',
    cursor: 'pointer',
    fontWeight: 700,
    fontSize: 13,
    color: '#fff',
    background: 'linear-gradient(135deg, #dc2626, #b91c1c)',
    boxShadow: '0 10px 26px -10px #dc262699',
  },
  hero: {
    background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.12) 0%, rgba(139, 92, 246, 0.12) 100%)',
    padding: 24,
    borderRadius: 16,
    marginBottom: 28,
    border: '2px solid rgba(99, 102, 241, 0.22)',
  },
  statGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: 20,
    marginBottom: 28,
  },
  statCard: (borderColor) => ({
    borderRadius: 14,
    border: '1px solid var(--nv-border)',
    borderTop: `4px solid ${borderColor}`,
    background: 'var(--nv-card-bg, #fff)',
    padding: 20,
    boxShadow: '0 8px 24px -12px rgba(15,23,42,.12)',
  }),
  tableWrap: {
    overflowX: 'auto',
    borderRadius: 12,
    border: '1px solid var(--nv-border)',
    marginTop: 8,
  },
  th: {
    textAlign: 'left',
    padding: '12px',
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
    background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(139, 92, 246, 0.06) 100%)',
    borderBottom: '2px solid var(--nv-border)',
  },
  td: {
    padding: '12px',
    fontSize: 13,
    borderBottom: '1px solid rgba(15,23,42,.06)',
    verticalAlign: 'top',
  },
};

function statusBadge(status) {
  if (status === 'pending') {
    return { label: 'En attente', bg: '#fef3c7', color: '#d97706' };
  }
  if (status === 'approved') {
    return { label: 'Approuvé', bg: '#d1fae5', color: '#059669' };
  }
  if (status === 'rejected') {
    return { label: 'Rejeté', bg: '#fee2e2', color: '#dc2626' };
  }
  return { label: String(status), bg: '#f1f5f9', color: '#475569' };
}

function formatChanges(changes) {
  if (!changes || typeof changes !== 'object') return null;
  return Object.entries(changes).map(([key, value]) => ({
    key,
    value: typeof value === 'object' ? JSON.stringify(value) : String(value),
  }));
}

export default function WorkflowView() {
  const { user } = useAuth();
  const [workflows, setWorkflows] = useState(() => loadWorkflows());
  const [modal, setModal] = useState(null); // 'approve' | 'reject' | null
  const [rejectReason, setRejectReason] = useState('');
  const [activeId, setActiveId] = useState(null);

  const refresh = useCallback(() => {
    setWorkflows(loadWorkflows());
  }, []);

  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === WORKFLOW_STORAGE_KEY || e.key === null) refresh();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, refresh);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, refresh);
    };
  }, [refresh]);

  const canApprove = workflowCanApprove(user);
  const roleName = workflowRoleDisplayName(user);

  const pending = useMemo(() => workflows.filter((w) => w.status === 'pending'), [workflows]);
  const approvedCount = useMemo(() => workflows.filter((w) => w.status === 'approved').length, [workflows]);
  const rejectedCount = useMemo(() => workflows.filter((w) => w.status === 'rejected').length, [workflows]);
  const history = useMemo(() => sortWorkflowHistory(workflows), [workflows]);

  const openApprove = (id) => {
    setActiveId(id);
    setModal('approve');
  };

  const openReject = (id) => {
    setActiveId(id);
    setRejectReason('');
    setModal('reject');
  };

  const closeModal = () => {
    setModal(null);
    setActiveId(null);
    setRejectReason('');
  };

  const doApprove = () => {
    if (!activeId) return;
    const res = workflowApprove(workflows, activeId, user);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setWorkflows(res.next);
    toast.success('Demande approuvée');
    closeModal();
  };

  const doReject = () => {
    if (!activeId) return;
    const res = workflowReject(workflows, activeId, user, rejectReason);
    if (!res.ok) {
      toast.error(res.error);
      return;
    }
    setWorkflows(res.next);
    toast.success('Demande rejetée');
    closeModal();
  };

  const activeRequest = activeId ? workflows.find((w) => w.id === activeId) : null;

  return (
    <div className="native-view-modern" style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={S.headerIcon} aria-hidden>
            📋
          </div>
          <div>
            <h1 style={NV.headerTitle}>Workflow & validation</h1>
            <p style={NV.headerSub}>
              Demandes d’approbation et historique — même espace que le module Pilotage (stockage partagé avec le
              tableau legacy).
            </p>
          </div>
        </div>
      </header>

      <div style={S.hero}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h2 style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 700, color: 'var(--nv-ink)' }}>
              Circuit de validation
            </h2>
            <p style={{ margin: 0, fontSize: 14, color: 'var(--nv-muted)' }}>
              Les opérations sensibles (ex. clôture d’exercice) peuvent exiger une double validation : le demandeur ne
              peut pas approuver sa propre demande.
            </p>
          </div>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '12px 16px',
              borderRadius: 12,
              background: 'rgba(255,255,255,.85)',
              border: '1px solid var(--nv-border)',
            }}
          >
            <span style={{ fontWeight: 600, color: 'var(--nv-ink-soft)' }}>Votre rôle</span>
            <span
              style={{
                padding: '6px 14px',
                borderRadius: 8,
                fontSize: 12,
                fontWeight: 700,
                background: 'linear-gradient(135deg, #6366f1, #8b5cf6)',
                color: '#fff',
              }}
            >
              {roleName}
            </span>
          </div>
        </div>
      </div>

      <div style={S.statGrid}>
        <div style={S.statCard('#f59e0b')}>
          <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
            En attente
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, color: '#f59e0b' }}>{pending.length}</div>
        </div>
        <div style={S.statCard('#10b981')}>
          <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
            Approuvées
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, color: '#10b981' }}>{approvedCount}</div>
        </div>
        <div style={S.statCard('#ef4444')}>
          <div style={{ fontSize: 11, color: 'var(--nv-muted)', textTransform: 'uppercase', marginBottom: 6 }}>
            Rejetées
          </div>
          <div style={{ fontSize: 32, fontWeight: 800, color: '#ef4444' }}>{rejectedCount}</div>
        </div>
      </div>

      {pending.length > 0 && (
        <section
          style={{
            marginBottom: 28,
            borderRadius: 16,
            border: '1px solid var(--nv-border)',
            borderTop: '4px solid #f59e0b',
            overflow: 'hidden',
            background: 'var(--nv-card-bg, #fff)',
            boxShadow: '0 12px 36px -16px rgba(15,23,42,.15)',
          }}
        >
          <div
            style={{
              padding: '16px 20px',
              background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.06) 0%, rgba(217, 119, 6, 0.06) 100%)',
              borderBottom: '1px solid var(--nv-border)',
            }}
          >
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>⏳ Demandes en attente ({pending.length})</h3>
          </div>
          <div>
            {pending.map((request) => (
              <div
                key={request.id}
                style={{
                  padding: 20,
                  borderBottom: '1px solid var(--nv-border)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
                  <div style={{ flex: '1 1 280px', minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 8 }}>
                      <span
                        style={{
                          padding: '6px 12px',
                          background: '#fef3c7',
                          color: '#d97706',
                          borderRadius: 8,
                          fontSize: 12,
                          fontWeight: 700,
                        }}
                      >
                        {getWorkflowTypeLabel(request.type)}
                      </span>
                      <span style={{ fontWeight: 700, color: 'var(--nv-ink)' }}>{request.description || request.type}</span>
                    </div>
                    <div style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10 }}>
                      Créée par <strong>{request.createdBy}</strong> le{' '}
                      {new Date(request.createdAt).toLocaleString('fr-FR')}
                    </div>
                    {formatChanges(request.changes) && (
                      <div
                        style={{
                          background: 'rgba(15,23,42,.04)',
                          padding: 12,
                          borderRadius: 10,
                          fontSize: 12,
                        }}
                      >
                        <div style={{ fontWeight: 700, marginBottom: 6 }}>Changements</div>
                        {formatChanges(request.changes).map(({ key, value }) => (
                          <div key={key} style={{ marginTop: 4 }}>
                            <span style={{ color: '#dc2626' }}>{key}</span>
                            <span style={{ color: 'var(--nv-muted)' }}> : {value}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {canApprove && (
                    <div style={{ display: 'flex', gap: 10, flexShrink: 0 }}>
                      <button type="button" style={S.btnApprove} onClick={() => openApprove(request.id)}>
                        Approuver
                      </button>
                      <button type="button" style={S.btnReject} onClick={() => openReject(request.id)}>
                        Rejeter
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section
        style={{
          borderRadius: 16,
          border: '1px solid var(--nv-border)',
          borderTop: '4px solid #6366f1',
          overflow: 'hidden',
          background: 'var(--nv-card-bg, #fff)',
          boxShadow: '0 12px 36px -16px rgba(15,23,42,.12)',
        }}
      >
        <div
          style={{
            padding: '16px 20px',
            background: 'linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(139, 92, 246, 0.06) 100%)',
            borderBottom: '1px solid var(--nv-border)',
          }}
        >
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>📜 Historique des validations</h3>
        </div>
        <div style={{ padding: 20 }}>
          {history.length === 0 ? (
            <p style={{ textAlign: 'center', color: 'var(--nv-muted)', padding: '32px 12px', margin: 0 }}>
              Aucun historique pour le moment.
            </p>
          ) : (
            <div style={S.tableWrap}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
                <thead>
                  <tr>
                    <th style={S.th}>Date</th>
                    <th style={S.th}>Type</th>
                    <th style={S.th}>Description</th>
                    <th style={S.th}>Créé par</th>
                    <th style={S.th}>Statut</th>
                    <th style={S.th}>Traité par</th>
                  </tr>
                </thead>
                <tbody>
                  {history.map((item) => {
                    const sb = statusBadge(item.status);
                    return (
                      <tr key={item.id}>
                        <td style={S.td}>{new Date(item.createdAt).toLocaleDateString('fr-FR')}</td>
                        <td style={S.td}>
                          <span
                            style={{
                              padding: '4px 10px',
                              borderRadius: 6,
                              fontSize: 12,
                              background: 'rgba(15,23,42,.06)',
                            }}
                          >
                            {getWorkflowTypeLabel(item.type)}
                          </span>
                        </td>
                        <td style={S.td}>{item.description || item.type}</td>
                        <td style={{ ...S.td, color: 'var(--nv-muted)' }}>{item.createdBy}</td>
                        <td style={S.td}>
                          <span
                            style={{
                              padding: '4px 10px',
                              borderRadius: 6,
                              fontSize: 11,
                              fontWeight: 700,
                              background: sb.bg,
                              color: sb.color,
                            }}
                          >
                            {sb.label}
                          </span>
                        </td>
                        <td style={{ ...S.td, color: 'var(--nv-muted)' }}>
                          {item.approvedBy || item.rejectedBy || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      <HubModal
        open={modal === 'approve'}
        icon="✅"
        title="Approuver la demande ?"
        bodyAlign="left"
        body={
          activeRequest ? (
            <p style={{ margin: 0, fontSize: 14, color: 'var(--nv-muted)', lineHeight: 1.55 }}>
              La demande « {activeRequest.description || activeRequest.type} » sera marquée comme approuvée
              {activeRequest.type === 'sensitive_op' ? ' et les effets métier seront appliqués si le moteur de données est disponible.' : '.'}
            </p>
          ) : null
        }
        onEscape={closeModal}
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={closeModal}>
              Annuler
            </HubModalBtn>
            <HubModalBtn variant="primary" onClick={doApprove}>
              Approuver
            </HubModalBtn>
          </>
        }
      />

      <HubModal
        open={modal === 'reject'}
        icon="❌"
        title="Rejeter la demande"
        danger
        bodyAlign="left"
        panelMaxWidth={480}
        body={
          <div style={{ width: '100%' }}>
            <label htmlFor="workflow-reject-reason" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
              Motif (optionnel)
            </label>
            <textarea
              id="workflow-reject-reason"
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              rows={3}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                padding: 12,
                borderRadius: 12,
                border: '1px solid var(--nv-border-strong)',
                fontSize: 13,
                fontFamily: 'inherit',
                resize: 'vertical',
              }}
              placeholder="Ex. pièces insuffisantes, hors périmètre…"
            />
          </div>
        }
        onEscape={closeModal}
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={closeModal}>
              Annuler
            </HubModalBtn>
            <HubModalBtn variant="danger" onClick={doReject}>
              Rejeter
            </HubModalBtn>
          </>
        }
      />
    </div>
  );
}
