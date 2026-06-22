/**
 * Historique des modifications — journal d’audit (clé finaxis_audit), aligné sur historique-modifications-manager.js.
 * Distinct de la vue « Historique » qui lit modificationHistory (history-manager).
 */
import { useMemo, useState, useEffect, useCallback } from 'react';
import { useAuth } from '../contexts/useAuth';
import { getAdminAccounts } from '../lib/storageKeys';
import { loadAuditEventsRaw } from '../lib/finaxisAuditStorage';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

const ACTION_LABELS = {
  creation: 'Création',
  modification: 'Modification',
  suppression: 'Suppression',
  cloture: 'Clôture',
  modification_role: 'Changement de rôle',
  ajout_societe: 'Ajout société',
  retrait_societe: 'Retrait société',
  login: 'Connexion',
  logout: 'Déconnexion',
  switch_societe: 'Changement société',
  switch_exercice: 'Changement exercice',
  view_open: 'Ouverture de vue',
};

const ENTITY_LABELS = {
  ADMINISTRATEUR: 'Compte',
  SOCIETE: 'Société',
  EXERCICE: 'Exercice',
  ASSOCIE: 'Associé',
  SESSION: 'Session',
  CONNEXION: 'Contexte',
  ACCES: 'Accès',
};

function fmt(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function detailLine(e) {
  const nv = e.nouvelle_valeur;
  if (nv && typeof nv === 'object') {
    if (nv.username) return nv.username;
    if (nv.viewName) return nv.viewName;
    if (nv.codeExercice) return nv.codeExercice;
    if (nv.societeCodeInterne) return nv.societeCodeInterne;
    if (nv.codeInterne) return nv.codeInterne;
    try {
      return JSON.stringify(nv).slice(0, 160);
    } catch {
      return '—';
    }
  }
  return nv != null ? String(nv).slice(0, 200) : '—';
}

export default function HistoriqueModificationsAuditView() {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState('');
  const [par, setPar] = useState('');
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 50;

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const onSaved = () => refresh();
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
    window.addEventListener('storage', onSaved);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
      window.removeEventListener('storage', onSaved);
    };
  }, [refresh]);

  const adminLabels = useMemo(() => {
    const map = new Map();
    try {
      const { administrateurs } = getAdminAccounts();
      (administrateurs || []).forEach((a) => {
        if (!a?.id) return;
        const nom =
          (typeof a.dirigeant?.getNomComplet === 'function' ? a.dirigeant.getNomComplet() : null)
          || [a.dirigeant?.prenom, a.dirigeant?.nom].filter(Boolean).join(' ')
          || a.username
          || a.id;
        map.set(a.id, nom);
      });
    } catch (_) {}
    return map;
  }, [tick]);

  const events = useMemo(() => {
    const list = loadAuditEventsRaw().slice().sort((a, b) => new Date(b.date) - new Date(a.date));
    return list;
  }, [tick]);

  const filtered = useMemo(() => {
    let h = events;
    if (par) h = h.filter((e) => e.adminId === par);
    if (entity) h = h.filter((e) => e.entity === entity);
    if (action) h = h.filter((e) => e.action === action);
    if (search.trim()) {
      const s = search.trim().toLowerCase();
      h = h.filter((e) => {
        const blob = [
          e.action,
          e.entity,
          e.adminId,
          detailLine(e),
          e.societeCodeInterne,
          e.exerciceId,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return blob.includes(s);
      });
    }
    return h;
  }, [events, par, entity, action, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageSafe = Math.min(page, totalPages);
  const slice = filtered.slice((pageSafe - 1) * pageSize, pageSafe * pageSize);

  const headerIcon = headerIconGradient('#6366f1', '#4338ca');

  const adminIds = useMemo(() => {
    const set = new Set();
    events.forEach((e) => {
      if (e.adminId) set.add(e.adminId);
    });
    return [...set];
  }, [events]);

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            📜
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={NV.headerTitle}>Historique des modifications</h1>
            <p style={NV.headerSub}>
              Audit métier (connexions, changements de société, rôles, etc.) — données{' '}
              <code style={{ fontSize: 12 }}>finaxis_audit</code>. Pour le journal champ à champ local, ouvrez{' '}
              <strong>Historique</strong>.
            </p>
          </div>
        </div>
      </header>

      <div className="card view-card-harmonized" style={{ padding: 16, marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <input
            type="search"
            className="form-input"
            placeholder="Rechercher…"
            style={{ flex: '1 1 200px', minWidth: 180 }}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
          <select
            className="form-input"
            style={{ minWidth: 170 }}
            value={par}
            onChange={(e) => {
              setPar(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Tous les utilisateurs</option>
            {adminIds.map((id) => (
              <option key={id} value={id}>
                {adminLabels.get(id) || id}
              </option>
            ))}
          </select>
          <select
            className="form-input"
            style={{ minWidth: 140 }}
            value={entity}
            onChange={(e) => {
              setEntity(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes les entités</option>
            {Object.keys(ENTITY_LABELS).map((k) => (
              <option key={k} value={k}>
                {ENTITY_LABELS[k]}
              </option>
            ))}
          </select>
          <select
            className="form-input"
            style={{ minWidth: 160 }}
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Toutes les actions</option>
            {Object.keys(ACTION_LABELS).map((k) => (
              <option key={k} value={k}>
                {ACTION_LABELS[k]}
              </option>
            ))}
          </select>
        </div>
        <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-secondary)' }}>
          {filtered.length} événement(s) — page {pageSafe}/{totalPages}
        </p>
      </div>

      <div style={{ border: '1px solid var(--border-color)', borderRadius: 12, overflow: 'auto' }}>
        {!slice.length ? (
          <div style={{ padding: 36, textAlign: 'center', color: 'var(--text-secondary)' }}>
            Aucun événement d&apos;audit enregistré.
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ background: 'var(--bg-light,#f8fafc)', borderBottom: '2px solid var(--border-color)' }}>
                <th style={{ padding: 10, textAlign: 'left' }}>Date</th>
                <th style={{ padding: 10, textAlign: 'left' }}>Utilisateur</th>
                <th style={{ padding: 10, textAlign: 'left' }}>Entité</th>
                <th style={{ padding: 10, textAlign: 'left' }}>Action</th>
                <th style={{ padding: 10, textAlign: 'left' }}>Détail</th>
              </tr>
            </thead>
            <tbody>
              {slice.map((e) => (
                <tr key={e.id || `${e.date}-${e.adminId}-${e.action}`} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: 10, whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>{fmt(e.date)}</td>
                  <td style={{ padding: 10 }}>{adminLabels.get(e.adminId) || e.adminId || '—'}</td>
                  <td style={{ padding: 10 }}>{ENTITY_LABELS[e.entity] || e.entity || '—'}</td>
                  <td style={{ padding: 10 }}>{ACTION_LABELS[e.action] || e.action || '—'}</td>
                  <td style={{ padding: 10, maxWidth: 420 }}>
                    <div style={{ wordBreak: 'break-word' }}>{detailLine(e)}</div>
                    {(e.societeCodeInterne || e.exerciceId) && (
                      <div style={{ fontSize: 11, color: 'var(--text-secondary)', marginTop: 4 }}>
                        {e.societeCodeInterne ? `Soc. ${e.societeCodeInterne}` : ''}
                        {e.exerciceId ? ` · Ex. ${e.exerciceId}` : ''}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div style={{ display: 'flex', gap: 8, justifyContent: 'center', marginTop: 16 }}>
          <button type="button" className="btn btn-outline btn-sm" disabled={pageSafe <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
            Précédent
          </button>
          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={pageSafe >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Suivant
          </button>
        </div>
      )}

      {!user?.id && (
        <p style={{ marginTop: 16, fontSize: 13, color: 'var(--text-secondary)' }}>Connectez-vous pour contextualiser les filtres.</p>
      )}
    </div>
  );
}
