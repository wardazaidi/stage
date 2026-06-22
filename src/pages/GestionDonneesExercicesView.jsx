import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  ensureDefaultExerciceForSocieteHub,
  getExercicesHubSnapshot,
  readExerciceEtablissementsHub,
  readExerciceFraisKmHub,
  readExerciceJuridiqueAssocies,
  readExerciceJuridiqueHub,
  readExerciceParticipationsHub,
  readExerciceVehiculesHub,
} from '../lib/storageKeys';
import { computeHubGlobalCompletionBreakdown } from '../lib/hubGlobalCompletion';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { NV, NVAssocies, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import {
  formatExerciceRange,
  hubActiveExerciseBadgeStyle,
  hubActiveExerciseRowTrStyle,
  statutExerciceLabel,
} from '../components/dashboardLayoutUtils';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function sortExercisesDesc(list) {
  return [...(list || [])].sort((a, b) => String(b?.dateFin || '').localeCompare(String(a?.dateFin || '')));
}

/** Affiche un pourcentage complétion ou « — » si non applicable. */
function pctLabel(p) {
  if (p === null || p === undefined || Number.isNaN(Number(p))) return '—';
  return `${Math.round(Number(p))}%`;
}

function pctStrongStyle(p) {
  const n = Number(p);
  if (Number.isNaN(n)) return { fontWeight: 700, color: '#64748b' };
  return { fontWeight: 800, color: n >= 100 ? '#059669' : n >= 70 ? '#d97706' : '#dc2626' };
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#0891b2', '#0e7490'),
  bannerMuted: {
    padding: '14px 18px',
    borderRadius: 12,
    background: '#ecfeff',
    border: '1px solid rgba(8, 145, 178, 0.22)',
    fontSize: 13,
    color: '#164e63',
    lineHeight: 1.55,
    marginBottom: 16,
  },
};

export default function GestionDonneesExercicesView({ embedded = false }) {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const [revision, setRevision] = useState(0);
  const [snap, setSnap] = useState({ exercices: [], activeId: null });

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setSnap({ exercices: [], activeId: null });
      return;
    }
    ensureDefaultExerciceForSocieteHub(user.id, socCode);
    setSnap(getExercicesHubSnapshot(user.id, socCode));
  }, [user?.id, socCode]);

  useEffect(() => {
    reload();
  }, [reload, revision]);

  useEffect(() => {
    const bump = () => setRevision((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, []);

  const rows = useMemo(() => {
    if (!user?.id || !socCode) return [];
    const hub = getExercicesHubSnapshot(user.id, socCode);
    return sortExercisesDesc(hub.exercices || [])
      .map((ex) => {
        const id = ex?.id;
        if (!id) return null;
        const sid = String(id);
        const jur = readExerciceJuridiqueHub(user.id, socCode, id);
        const ass = readExerciceJuridiqueAssocies(user.id, socCode, id);
        const et = readExerciceEtablissementsHub(user.id, socCode, id);
        const pr = readExerciceParticipationsHub(user.id, socCode, id);
        const veh = readExerciceVehiculesHub(user.id, socCode, id);
        const fk = readExerciceFraisKmHub(user.id, socCode, id);
        const bd = computeHubGlobalCompletionBreakdown(user.id, socCode, hub, { exerciceId: sid });
        const rs = jur.success ? String(jur.core?.raisonSociale || '').trim() : '';
        const nVeh =
          veh.success && Array.isArray(veh.items)
            ? veh.items.length
            : veh.success && Array.isArray(veh.vehicules)
              ? veh.vehicules.length
              : '—';
        let nIkJours = '—';
        let nIkMois = '—';
        if (fk.success) {
          nIkJours =
            fk.trajetsParDate && typeof fk.trajetsParDate === 'object'
              ? Object.keys(fk.trajetsParDate).length
              : 0;
          nIkMois = Array.isArray(fk.fraisKmMoisVerrouilles) ? fk.fraisKmMoisVerrouilles.length : 0;
        }
        return {
          ex,
          rsShort: rs.length > 42 ? `${rs.slice(0, 40)}…` : rs || '—',
          nAssoc: ass.success ? (ass.associes || []).length : '—',
          nEtab: et.success ? (et.etablissements || []).length : '—',
          nPart: pr.success ? (pr.participations || []).length : '—',
          globalPct: bd?.globalPct ?? 0,
          jurPct: bd?.jurPct ?? 0,
          fisPct: bd?.fisPct ?? 0,
          socPct: bd?.socPct ?? null,
          nVeh,
          nIkJours,
          nIkMois,
        };
      })
      .filter(Boolean);
  }, [user?.id, socCode, revision]);

  if (!currentSociete) {
    const empty = <p style={{ padding: embedded ? '12px 0' : 24, color: '#64748b' }}>Choisissez une société.</p>;
    if (embedded) return empty;
    return (
      <div className="native-view-modern" style={S.page}>
        {empty}
      </div>
    );
  }

  const body = (
    <>
      {!embedded ? (
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>📊</div>
            <div>
              <h2 style={S.headerTitle}>Données exercices</h2>
              <p style={S.headerSub}>
                Inventaire automatique par période : mêmes sources que les vues Juridique, Fiscal, Social, associés,
                établissements, participations, véhicules et frais kilométriques — complétion alignée tableau de bord.
              </p>
            </div>
          </div>
          <div style={S.actions}>
            <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
              Liste
            </button>
            <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('exercices', { tab: 'actions' }))}>
              Actions
            </button>
            <button type="button" style={S.btnOutline} onClick={() => setRevision((n) => n + 1)}>
              Actualiser
            </button>
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 12 }}>
          <button type="button" style={S.btnOutline} onClick={() => setRevision((n) => n + 1)}>
            Actualiser
          </button>
        </div>
      )}

      <div style={S.bannerMuted}>
        Les colonnes se mettent à jour à partir du stockage local (même pipeline que le HUB). Les pourcentages Jur. / Fiscal /
        Social reprennent le calcul global du dossier ; les volumes reflètent les enregistrements présents pour chaque exercice.
        Pour copier un exercice vers une nouvelle période :{' '}
        <button type="button" style={{ ...S.btnOutline, padding: '2px 10px', fontSize: 12 }} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
          Liste des exercices
        </button>{' '}
        ou <strong>Actions</strong> (enchaînement avec reprise des données).
      </div>

      <div style={NVAssocies.tableWrap}>
        <table style={NVAssocies.table}>
          <thead>
            <tr>
              <th style={NVAssocies.th}>Code</th>
              <th style={NVAssocies.th}>Période</th>
              <th style={NVAssocies.th}>Statut</th>
              <th style={NVAssocies.th}>Actif</th>
              <th style={NVAssocies.th}>Glob.</th>
              <th style={NVAssocies.th}>Jur.</th>
              <th style={NVAssocies.th}>Fisc.</th>
              <th style={NVAssocies.th}>Soc.</th>
              <th style={NVAssocies.th}>Raison sociale</th>
              <th style={NVAssocies.th}>Assoc.</th>
              <th style={NVAssocies.th}>Étab.</th>
              <th style={NVAssocies.th}>Part.</th>
              <th style={NVAssocies.th}>Véh.</th>
              <th style={NVAssocies.th}>IK j.</th>
              <th style={NVAssocies.th}>IK m.</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={15} style={{ ...NVAssocies.td, color: '#64748b' }}>
                  Aucun exercice.
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const ex = r.ex;
                const id = String(ex.id);
                const isActive = snap.activeId != null && String(snap.activeId) === id;
                return (
                  <tr key={id} style={isActive ? hubActiveExerciseRowTrStyle : undefined}>
                    <td style={{ ...NVAssocies.td, fontWeight: isActive ? 800 : 600 }}>{ex.codeExercice || '—'}</td>
                    <td style={NVAssocies.td}>{formatExerciceRange(ex)}</td>
                    <td style={NVAssocies.td}>{statutExerciceLabel(ex)}</td>
                    <td style={NVAssocies.td}>
                      {isActive ? (
                        <span style={hubActiveExerciseBadgeStyle} title="Exercice courant de la société">
                          Actif
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: 13 }}>—</span>
                      )}
                    </td>
                    <td style={NVAssocies.td}>
                      <span style={pctStrongStyle(r.globalPct)}>{pctLabel(r.globalPct)}</span>
                    </td>
                    <td style={NVAssocies.td}>
                      <span style={pctStrongStyle(r.jurPct)}>{pctLabel(r.jurPct)}</span>
                    </td>
                    <td style={NVAssocies.td}>
                      <span style={pctStrongStyle(r.fisPct)}>{pctLabel(r.fisPct)}</span>
                    </td>
                    <td style={NVAssocies.td}>
                      <span style={pctStrongStyle(r.socPct)}>{pctLabel(r.socPct)}</span>
                    </td>
                    <td style={NVAssocies.td}>{r.rsShort}</td>
                    <td style={NVAssocies.td}>{r.nAssoc}</td>
                    <td style={NVAssocies.td}>{r.nEtab}</td>
                    <td style={NVAssocies.td}>{r.nPart}</td>
                    <td style={NVAssocies.td}>{r.nVeh}</td>
                    <td style={{ ...NVAssocies.td, fontVariantNumeric: 'tabular-nums' }}>{r.nIkJours}</td>
                    <td style={{ ...NVAssocies.td, fontVariantNumeric: 'tabular-nums' }}>{r.nIkMois}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </>
  );

  if (embedded) return body;
  return (
    <div className="native-view-modern" style={S.page}>
      {body}
    </div>
  );
}
