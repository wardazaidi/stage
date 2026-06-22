/**
 * HistoriqueView — Journal local des changements de champs (modificationHistory).
 *
 * Route dashboard : **historique** (history-manager.js).
 * Pour l’audit connexions / comptes voir **HistoriqueModificationsAuditView** (finaxis_audit).
 *
 * Lit les données depuis localStorage (clé "modificationHistory")
 * exactement comme le fait history-manager.js côté legacy.
 * Respecte l'architecture existante : pas de nouvelle librairie,
 * réutilise les composants HubModal, HubModalBtn, toast déjà présents.
 *
 * Cahier des charges §3.3 : "historique"
 * Cahier des charges §4.3 : "Tracabilité minimale des opérations sensibles"
 */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useAuth } from '../contexts/useAuth';
import HubModal, { HubModalBtn } from '../components/HubModal';
import { toast } from '../lib/toastService';
import { NVHistorique } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

/* ── Constantes (alignées sur history-manager.js legacy) ─────────────────── */
const HISTORY_KEY = 'modificationHistory';

const CATEGORY_LABELS = {
  juridique: 'Juridique',
  social:    'Social',
  fiscal:    'Fiscal',
  associes:  'Associés',
  exercice:  'Exercice',
  document:  'Document',
  settings:  'Paramètres',
  profile:   'Profil',
  general:   'Général',
};

const CATEGORY_ICONS = {
  juridique: '⚖️',
  social:    '👷',
  fiscal:    '💰',
  associes:  '👥',
  exercice:  '📊',
  document:  '📂',
  settings:  '⚙️',
  profile:   '👤',
  general:   '📝',
};

const ACTION_LABELS = {
  create: 'Création',
  update: 'Modification',
  delete: 'Suppression',
  modify: 'Modification',
};

const ACTION_COLORS = {
  create: '#10b981',
  update: '#3b82f6',
  delete: '#ef4444',
  modify: '#f59e0b',
};

const S = NVHistorique;

/* ── Utilitaires ─────────────────────────────────────────────────────────── */
function formatDateFr(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit',
    });
  } catch { return iso; }
}

function formatValue(value) {
  if (value === null || value === undefined) return '—';
  if (typeof value === 'object') {
    try { return JSON.stringify(value).slice(0, 120) + (JSON.stringify(value).length > 120 ? '…' : ''); }
    catch { return '[Objet]'; }
  }
  return String(value).slice(0, 200);
}

function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch { return []; }
}

function clearFromLocalStorage() {
  try { localStorage.removeItem(HISTORY_KEY); } catch {}
}

/* ── Composant carte d'entrée ────────────────────────────────────────────── */
function HistoryEntry({ entry }) {
  const [expanded, setExpanded] = useState(false);
  const icon  = CATEGORY_ICONS[entry.category]  || '📝';
  const color = ACTION_COLORS[entry.action]      || '#6b7280';
  const actionLabel    = ACTION_LABELS[entry.action]    || entry.action    || 'Modification';
  const categoryLabel  = CATEGORY_LABELS[entry.category] || entry.category || 'Général';

  return (
    <div
      style={{
        border: '1px solid rgba(148,163,184,.22)',
        borderLeft: `4px solid ${color}`,
        borderRadius: 14,
        background: 'linear-gradient(105deg, #ffffff 0%, #f8fafc 100%)',
        marginBottom: 10,
        overflow: 'hidden',
        transition: 'box-shadow .18s ease',
        boxShadow: '0 2px 8px rgba(15,23,42,.04)',
      }}
    >
      {/* Ligne principale — cliquable pour développer */}
      <div
        onClick={() => setExpanded(e => !e)}
        style={{
          display: 'flex', alignItems: 'center', gap: 14,
          padding: '13px 16px', cursor: 'pointer',
        }}
      >
        {/* Icône catégorie */}
        <div style={{
          width: 40, height: 40, borderRadius: 10, flexShrink: 0,
          background: color + '18',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          fontSize: 20, border: `1.5px solid ${color}33`,
        }}>
          {icon}
        </div>

        {/* Contenu */}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 14, color: '#1e293b', marginBottom: 3 }}>
            {entry.description || `${actionLabel} — ${categoryLabel}`}
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            <span style={{
              fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 99,
              background: color + '18', color,
            }}>
              {actionLabel}
            </span>
            <span style={{ fontSize: 11, color: '#64748b' }}>{categoryLabel}</span>
            {entry.exerciceCode && (
              <span style={{ fontSize: 11, color: '#64748b' }}>📊 {entry.exerciceCode}</span>
            )}
          </div>
        </div>

        {/* Date + utilisateur */}
        <div style={{ textAlign: 'right', flexShrink: 0 }}>
          <div style={{ fontSize: 12, color: '#64748b', marginBottom: 2 }}>
            {formatDateFr(entry.timestamp)}
          </div>
          <div style={{ fontSize: 11, color: '#94a3b8' }}>
            👤 {entry.user || entry.username || 'Système'}
          </div>
        </div>

        {/* Chevron */}
        <span style={{ fontSize: 12, color: '#94a3b8', marginLeft: 4 }}>
          {expanded ? '▲' : '▼'}
        </span>
      </div>

      {/* Zone développée — ancienne / nouvelle valeur */}
      {expanded && (
        <div style={{
          padding: '0 16px 14px 70px',
          borderTop: '1px solid #f1f5f9',
        }}>
          {entry.field && (
            <p style={{ fontSize: 12, color: '#64748b', margin: '8px 0 6px' }}>
              📍 Champ : <strong>{entry.field}</strong>
              {entry.path && <span style={{ color: '#94a3b8' }}> ({entry.path})</span>}
            </p>
          )}
          {(entry.oldValue !== null && entry.oldValue !== undefined) ||
           (entry.newValue !== null && entry.newValue !== undefined) ? (
            <div style={{
              display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12,
              background: '#f8fafc', borderRadius: 8, padding: 12, fontSize: 12,
            }}>
              {entry.oldValue !== null && entry.oldValue !== undefined && (
                <div>
                  <div style={{ fontWeight: 700, color: '#ef4444', marginBottom: 4 }}>
                    Ancienne valeur
                  </div>
                  <div style={{ color: '#475569', wordBreak: 'break-word' }}>
                    {formatValue(entry.oldValue)}
                  </div>
                </div>
              )}
              {entry.newValue !== null && entry.newValue !== undefined && (
                <div>
                  <div style={{ fontWeight: 700, color: '#10b981', marginBottom: 4 }}>
                    Nouvelle valeur
                  </div>
                  <div style={{ color: '#475569', wordBreak: 'break-word' }}>
                    {formatValue(entry.newValue)}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p style={{ fontSize: 12, color: '#94a3b8', margin: '8px 0 0', fontStyle: 'italic' }}>
              Aucun détail de valeur enregistré.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ── Composant principal ─────────────────────────────────────────────────── */
export default function HistoriqueView() {
  const { user } = useAuth();
  const [history, setHistory]           = useState([]);
  const [search, setSearch]             = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterAction, setFilterAction] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  /* Chargement depuis localStorage (même source que le legacy) */
  const load = useCallback(() => {
    setHistory(loadFromLocalStorage());
  }, []);

  useEffect(() => {
    load();
    // Rafraîchit si une donnée est sauvegardée depuis le legacy
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, load);
    window.addEventListener('storage', load);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, load);
      window.removeEventListener('storage', load);
    };
  }, [load]);

  /* Filtrage */
  const filtered = useMemo(() => {
    let list = [...history];
    if (filterCategory) list = list.filter(e => e.category === filterCategory);
    if (filterAction)   list = list.filter(e => e.action   === filterAction);
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(e =>
        (e.description || '').toLowerCase().includes(q) ||
        (e.field       || '').toLowerCase().includes(q) ||
        (e.user        || '').toLowerCase().includes(q) ||
        (e.category    || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [history, filterCategory, filterAction, search]);

  /* Stats */
  const stats = useMemo(() => {
    const now   = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const week  = new Date(today); week.setDate(week.getDate() - 7);
    return {
      total:     history.length,
      today:     history.filter(e => new Date(e.timestamp) >= today).length,
      thisWeek:  history.filter(e => new Date(e.timestamp) >= week).length,
      creates:   history.filter(e => e.action === 'create').length,
      updates:   history.filter(e => e.action === 'update' || e.action === 'modify').length,
      deletes:   history.filter(e => e.action === 'delete').length,
    };
  }, [history]);

  /* Vider l'historique */
  const handleClear = () => {
    clearFromLocalStorage();
    setHistory([]);
    setConfirmClear(false);
    toast.success('Historique vidé.');
  };

  return (
    <div className="native-view-modern" style={S.page}>

      {/* ── Modal confirmation suppression ── */}
      <HubModal
        open={confirmClear}
        icon="🗑️"
        title="Vider l'historique ?"
        danger
        body="Cette action supprime définitivement toutes les entrées de l'historique. Elle est irréversible."
        onEscape={() => setConfirmClear(false)}
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={() => setConfirmClear(false)}>Annuler</HubModalBtn>
            <HubModalBtn variant="danger" onClick={handleClear}>Vider l'historique</HubModalBtn>
          </>
        }
      />

      {/* ── Header ── */}
      <div style={S.header}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <div style={S.headerIcon}>📜</div>
          <div>
            <h2 style={S.headerTitle}>Historique des modifications</h2>
            <p style={S.headerSub}>
              Traçabilité complète des actions effectuées dans l'application
            </p>
          </div>
        </div>
        <button
          style={S.btnDanger}
          onClick={() => setConfirmClear(true)}
          title="Vider tout l'historique"
        >
          🗑️ Vider
        </button>
      </div>

      {/* ── Stats ── */}
      <div style={S.statsRow}>
        {[
          { label: 'Total',        value: stats.total,    color: '#0891b2' },
          { label: "Aujourd'hui",  value: stats.today,    color: '#10b981' },
          { label: 'Cette semaine',value: stats.thisWeek, color: '#f59e0b' },
          { label: 'Créations',    value: stats.creates,  color: '#10b981' },
          { label: 'Modifications',value: stats.updates,  color: '#3b82f6' },
          { label: 'Suppressions', value: stats.deletes,  color: '#ef4444' },
        ].map(s => (
          <div key={s.label} style={{ ...S.statCard, borderTop: `3px solid ${s.color}` }}>
            <span style={{ fontSize: 26, fontWeight: 800, color: s.color }}>{s.value}</span>
            <span style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{s.label}</span>
          </div>
        ))}
      </div>

      {/* ── Filtres ── */}
      <div style={S.filtersRow}>
        <input
          type="text"
          className="form-input"
          placeholder="🔍 Rechercher (description, champ, utilisateur…)"
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{ flex: 1, minWidth: 200, fontSize: 13 }}
        />
        <select
          className="form-select"
          value={filterCategory}
          onChange={e => setFilterCategory(e.target.value)}
          style={{ fontSize: 13 }}
        >
          <option value="">Toutes les catégories</option>
          {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{CATEGORY_ICONS[k]} {v}</option>
          ))}
        </select>
        <select
          className="form-select"
          value={filterAction}
          onChange={e => setFilterAction(e.target.value)}
          style={{ fontSize: 13 }}
        >
          <option value="">Toutes les actions</option>
          {Object.entries(ACTION_LABELS).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        {(search || filterCategory || filterAction) && (
          <button
            style={S.btnReset}
            onClick={() => { setSearch(''); setFilterCategory(''); setFilterAction(''); }}
          >
            ✕ Réinitialiser
          </button>
        )}
        <button style={S.btnRefresh} onClick={load} title="Actualiser">↻</button>
      </div>

      {/* ── Compteur résultats ── */}
      <div style={S.counter}>
        <span style={{ fontWeight: 700, color: '#1e293b' }}>{filtered.length}</span>
        <span style={{ color: '#64748b' }}> entrée{filtered.length > 1 ? 's' : ''} sur {history.length}</span>
      </div>

      {/* ── Liste ── */}
      <div style={S.list}>
        {history.length === 0 ? (
          <div style={S.empty}>
            <div style={{ fontSize: 52, marginBottom: 16 }}>📜</div>
            <h3 style={{ fontSize: 18, fontWeight: 700, color: '#1e293b', marginBottom: 8 }}>
              Aucune modification enregistrée
            </h3>
            <p style={{ fontSize: 13, color: '#64748b', lineHeight: 1.6 }}>
              Les modifications effectuées dans l'application apparaîtront ici automatiquement.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div style={S.empty}>
            <div style={{ fontSize: 40, marginBottom: 12 }}>🔍</div>
            <p style={{ fontSize: 14, color: '#64748b' }}>
              Aucune entrée ne correspond aux filtres sélectionnés.
            </p>
          </div>
        ) : (
          filtered.map((entry, i) => (
            <HistoryEntry key={entry.id || i} entry={entry} />
          ))
        )}
      </div>
    </div>
  );
}
