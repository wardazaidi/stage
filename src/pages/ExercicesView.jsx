import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  deleteExerciceHub,
  ensureDefaultExerciceForSocieteHub,
  getExercicesHubSnapshot,
  hubFindChronologicallyFirstExercice,
  setSocieteExerciceActifId,
  updateExerciceMetaHub,
} from '../lib/storageKeys';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, NVAssocies, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import {
  formatExerciceRange,
  hubActiveExerciseBadgeStyle,
  hubActiveExerciseRowTrStyle,
  statutExerciceLabel,
} from '../components/dashboardLayoutUtils';
import ExerciceActionsView from './ExerciceActionsView';
import ExerciceCompletionIncompleteView from './ExerciceCompletionIncompleteView';
import GestionDonneesExercicesView from './GestionDonneesExercicesView';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function sortExercisesDesc(list) {
  return [...(list || [])].sort((a, b) => {
    const end = (x) => String(x?.dateFin ?? '');
    return end(b).localeCompare(end(a));
  });
}

/** Dernier jour du mois : mois de début + 11 mois (exercice 12 mois « fin de mois »). */
function calculerDateFin12MoisFinDeMois(dateDebutStr) {
  const s = String(dateDebutStr || '')
    .trim()
    .split('T')[0];
  const p = s.split('-');
  if (p.length < 3) return '';
  const y = parseInt(p[0], 10);
  const mo = parseInt(p[1], 10);
  if (!y || !mo || mo < 1 || mo > 12) return '';
  const fin = new Date(y, mo - 1 + 12, 0);
  const yy = fin.getFullYear();
  const mm = String(fin.getMonth() + 1).padStart(2, '0');
  const dd = String(fin.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

/** Code type EX + année + mois de la date de clôture (date de fin), comme le legacy. */
function codeExerciceDepuisDateFin(dateFinStr) {
  const s = String(dateFinStr || '')
    .trim()
    .split('T')[0];
  const m = s.match(/^(\d{4})-(\d{2})/);
  if (m) return `EX${m[1]}${m[2]}`;
  return '';
}

/** Affichage lisible d’une date ISO (YYYY-MM-DD) dans les panneaux d’édition. */
function formatIsoDateFrLong(iso) {
  if (!iso) return '—';
  const d = new Date(String(iso).split('T')[0]);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#0d9488', '#047857'),
  btnPrimary: btnPrimaryGradient('#0d9488', '#047857'),
  panel: {
    padding: 18,
    borderRadius: 14,
    border: '1px solid rgba(13, 148, 136, 0.22)',
    background: 'linear-gradient(180deg, #f0fdfa 0%, #ffffff 100%)',
    marginBottom: 18,
  },
};

/** Champs date dans un panneau type « fenêtre » : chiffres plus lisibles. */
const dateInputWindowStyle = {
  fontSize: 17,
  fontWeight: 700,
  fontVariantNumeric: 'tabular-nums',
  letterSpacing: '0.04em',
  minHeight: 50,
  color: '#0f172a',
};

function ExercicesListeTab() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [snap, setSnap] = useState({ exercices: [], activeId: null });

  const [editId, setEditId] = useState(null);
  const [editDebut, setEditDebut] = useState('');
  const [editFin, setEditFin] = useState('');
  const [editCode, setEditCode] = useState('');
  const [editStatut, setEditStatut] = useState('en_cours');

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setSnap({ exercices: [], activeId: null });
      setLoading(false);
      return;
    }
    setLoading(true);
    ensureDefaultExerciceForSocieteHub(user.id, socCode);
    setSnap(getExercicesHubSnapshot(user.id, socCode));
    setLoading(false);
  }, [user?.id, socCode]);

  useEffect(() => {
    reload();
  }, [reload, revision]);

  useEffect(() => {
    const bump = () => setRevision((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, []);

  const sorted = useMemo(() => sortExercisesDesc(snap.exercices), [snap.exercices]);

  const openEdit = (ex) => {
    if (!ex?.id) return;
    const debut = String(ex.dateDebut || '').split('T')[0];
    setEditId(String(ex.id));
    setEditDebut(debut);
    const finVal = calculerDateFin12MoisFinDeMois(debut) || String(ex.dateFin || '').split('T')[0];
    setEditFin(finVal);
    setEditCode(codeExerciceDepuisDateFin(finVal) || String(ex.codeExercice || ''));
    const st = String(ex.statut || '').toLowerCase();
    setEditStatut(st === 'cloture' ? 'cloture' : 'en_cours');
  };

  const cancelEdit = () => {
    setEditId(null);
  };

  const persistEditSilent = useCallback(async () => {
    if (!user?.id || !socCode || !editId) return false;
    const r = await Promise.resolve(
      updateExerciceMetaHub(user.id, socCode, editId, {
        dateDebut: editDebut,
        dateFin: editFin,
        codeExercice: editCode.trim() ? editCode.trim() : undefined,
        statut: editStatut,
      })
    );
    if (!r.success) {
      toast.error(r.error || 'Sauvegarde automatique impossible');
      return false;
    }
    setRevision((n) => n + 1);
    return true;
  }, [user?.id, socCode, editId, editDebut, editFin, editCode, editStatut]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: Boolean(user?.id && socCode && editId),
    resetKey: editId,
    deps: [editDebut, editFin, editCode, editStatut, editId],
    onPersist: persistEditSilent,
    delayMs: 900,
  });

  const activate = async (exerciceId) => {
    if (!user?.id || !socCode || !exerciceId) return;
    const r = setSocieteExerciceActifId(user.id, socCode, exerciceId);
    if (!r.success) toast.error(r.error || 'Impossible d’activer cet exercice');
    else {
      toast.success('Exercice actif mis à jour.');
      setRevision((n) => n + 1);
    }
  };

  const remove = async (exerciceId) => {
    if (!user?.id || !socCode || !exerciceId) return;
    if (
      !(await hubConfirm({
        title: 'Supprimer l’exercice',
        body: 'Supprimer définitivement cet exercice et toutes ses données associées ?',
        danger: true,
        confirmLabel: 'Supprimer définitivement',
      }))
    ) {
      return;
    }
    setBusy(true);
    try {
      const r = await Promise.resolve(deleteExerciceHub(user.id, socCode, exerciceId));
      if (!r.success) toast.error(r.error || 'Suppression impossible');
      else {
        toast.success('Exercice supprimé.');
        if (editId === String(exerciceId)) cancelEdit();
        setRevision((n) => n + 1);
      }
    } finally {
      setBusy(false);
    }
  };

  if (!currentSociete) {
    return <p style={{ padding: 12, color: '#64748b' }}>Choisissez une société dans le HUB.</p>;
  }

  if (loading) {
    return <p style={{ padding: 12, color: '#64748b' }}>Chargement des exercices…</p>;
  }

  const hasSeveral = snap.exercices.length > 1;

  const premierChrono = hubFindChronologicallyFirstExercice(snap.exercices);
  const editEstPremierChrono =
    !!editId && premierChrono && String(premierChrono.id) === String(editId);

  return (
    <div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'flex-end', marginBottom: 14 }}>
        <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('dashboardAnalytics'))}>
          Tableau de bord
        </button>
        <button type="button" style={S.btnOutline} disabled={busy} onClick={() => setRevision((n) => n + 1)}>
          Actualiser
        </button>
      </div>

      <div style={NVAssocies.tableWrap}>
        <table style={NVAssocies.table}>
          <thead>
            <tr>
              <th style={NVAssocies.th}>Code</th>
              <th style={NVAssocies.th}>Période</th>
              <th style={NVAssocies.th}>Statut</th>
              <th style={NVAssocies.th}>Actif</th>
              <th style={NVAssocies.th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ ...NVAssocies.td, color: '#64748b' }}>
                  Aucun exercice.
                </td>
              </tr>
            ) : (
              sorted.map((ex) => {
                const id = ex?.id != null ? String(ex.id) : '';
                const isActive = snap.activeId != null && id && String(snap.activeId) === id;
                return (
                  <tr
                    key={id || `ex-row-${ex.codeExercice}`}
                    style={isActive ? hubActiveExerciseRowTrStyle : undefined}
                  >
                    <td style={{ ...NVAssocies.td, fontWeight: isActive ? 800 : 600 }}>
                      {ex.codeExercice || '—'}
                    </td>
                    <td style={NVAssocies.td}>{formatExerciceRange(ex)}</td>
                    <td style={NVAssocies.td}>{statutExerciceLabel(ex)}</td>
                    <td style={NVAssocies.td}>
                      {isActive ? (
                        <span style={hubActiveExerciseBadgeStyle} title="Exercice utilisé par défaut pour la société">
                          Actif
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: 13 }}>Non</span>
                      )}
                    </td>
                    <td style={NVAssocies.td}>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {!isActive ? (
                          <button type="button" style={{ ...S.btnOutline, padding: '6px 12px', fontSize: 12 }} onClick={() => activate(id)}>
                            Activer
                          </button>
                        ) : null}
                        <button type="button" style={{ ...S.btnOutline, padding: '6px 12px', fontSize: 12 }} onClick={() => openEdit(ex)}>
                          Modifier
                        </button>
                        <button
                          type="button"
                          style={{
                            ...S.btnOutline,
                            padding: '6px 12px',
                            fontSize: 12,
                            color: hasSeveral ? '#b91c1c' : '#94a3b8',
                            borderColor: hasSeveral ? 'rgba(185,28,28,.35)' : undefined,
                          }}
                          disabled={!hasSeveral || busy}
                          title={!hasSeveral ? 'Le dernier exercice ne peut pas être supprimé' : ''}
                          onClick={() => remove(id)}
                        >
                          Supprimer
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {editId ? (
        <div style={{ ...S.panel, marginTop: 18, borderColor: 'rgba(14, 165, 233, 0.3)' }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800 }}>Modifier l’exercice</h3>
          <p style={{ margin: '0 0 12px', fontSize: 12, color: '#64748b', lineHeight: 1.55 }}>
            La date de fin et le code exercice (EX + année + mois de clôture) sont dérivés de la date de début : douze mois
            civils, dernier jour du mois — comme « Modifier l’exercice » (Actions).
            {editEstPremierChrono
              ? ' Premier exercice : vérifiez qu’il n’y a pas chevauchement avec un autre exercice.'
              : ''}
          </p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 12 }}>
            <div>
              <label style={S.label}>Date début</label>
              <input
                type="date"
                style={{ ...S.input, ...dateInputWindowStyle }}
                value={editDebut}
                onChange={(e) => {
                  const v = e.target.value;
                  setEditDebut(v);
                  const fin = calculerDateFin12MoisFinDeMois(v);
                  if (fin) {
                    setEditFin(fin);
                    setEditCode(codeExerciceDepuisDateFin(fin));
                  }
                }}
              />
            </div>
            <div>
              <label style={S.label}>Date fin (auto)</label>
              <input
                type="date"
                style={{ ...S.input, ...dateInputWindowStyle, background: '#f1f5f9', cursor: 'not-allowed' }}
                value={editFin}
                readOnly
                title="Calculée : 12 mois, dernier jour du mois"
              />
            </div>
            <div>
              <label style={S.label}>Code exercice (auto)</label>
              <input
                style={{ ...S.input, background: '#f1f5f9', cursor: 'not-allowed' }}
                value={editCode}
                readOnly
                title="EX + année + mois de la date de clôture (date de fin)"
              />
            </div>
            <div>
              <label style={S.label}>Statut</label>
              <select style={S.input} value={editStatut} onChange={(e) => setEditStatut(e.target.value)}>
                <option value="en_cours">En cours</option>
                <option value="cloture">Clôturé</option>
              </select>
            </div>
          </div>
          {editDebut ? (
            <div
              style={{
                marginTop: 16,
                padding: '16px 18px',
                borderRadius: 14,
                background: 'linear-gradient(135deg, #ecfdf5 0%, #f0fdfa 45%, #ecfeff 100%)',
                border: '2px solid rgba(13, 148, 136, 0.35)',
                boxShadow: '0 4px 18px rgba(13, 148, 136, 0.12)',
                textAlign: 'center',
              }}
              aria-live="polite"
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#0f766e',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                  marginBottom: 8,
                }}
              >
                Période de l’exercice
              </div>
              <div
                style={{
                  fontSize: 'clamp(17px, 2.4vw, 22px)',
                  fontWeight: 800,
                  color: '#0f172a',
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1.4,
                }}
              >
                {formatIsoDateFrLong(editDebut)}
                <span style={{ color: '#64748b', fontWeight: 700, margin: '0 0.35em' }}>→</span>
                {formatIsoDateFrLong(editFin)}
              </div>
            </div>
          ) : null}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 14, alignItems: 'center' }}>
            <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
            <button type="button" style={S.btnOutline} disabled={busy} onClick={cancelEdit}>
              Fermer
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const EXERCICES_TAB_ORDER = ['liste', 'actions', 'donnees', 'completude'];

export default function ExercicesView() {
  const { currentSociete } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const tabRaw = searchParams.get('tab');
  const tab = EXERCICES_TAB_ORDER.includes(tabRaw) ? tabRaw : 'liste';

  const setTab = (next) => {
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === 'liste') p.delete('tab');
        else p.set('tab', next);
        return p;
      },
      { replace: true },
    );
  };

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société dans le HUB.</p>
      </div>
    );
  }

  const rs = String(currentSociete?.raisonSociale || currentSociete?.raison_sociale || '—').trim();

  const tabs = [
    { id: 'liste', label: 'Liste' },
    { id: 'actions', label: 'Actions' },
    { id: 'donnees', label: 'Données' },
    { id: 'completude', label: 'Complétion' },
  ];

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>📊</div>
          <div>
            <h2 style={S.headerTitle}>Exercices</h2>
            <p style={S.headerSub}>
              Vue unique pour la société <strong>{rs}</strong> : liste des périodes, actions (clôture, enchaînements,
              duplication incluse dans le suivant / précédent), inventaire des données et complétion si une création guidée est bloquée.
            </p>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }} role="tablist" aria-label="Sections Exercices">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            style={{
              padding: '11px 18px',
              borderRadius: 12,
              border:
                tab === t.id ? '2px solid rgba(13, 148, 136, 0.55)' : '1px solid rgba(15, 23, 42, 0.12)',
              background: tab === t.id ? 'rgba(13, 148, 136, 0.09)' : '#fff',
              color: tab === t.id ? '#065f46' : '#64748b',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'liste' ? <ExercicesListeTab /> : null}
        {tab === 'actions' ? <ExerciceActionsView embedded /> : null}
        {tab === 'donnees' ? <GestionDonneesExercicesView embedded /> : null}
        {tab === 'completude' ? <ExerciceCompletionIncompleteView embedded /> : null}
      </div>
    </div>
  );
}
