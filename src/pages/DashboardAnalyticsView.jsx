/**
 * Tableau de bord natif React — synthèse dossier (exercices + complétude juridique / social / fiscal).
 * Données : adminAccounts / hub (storageKeys), alignées sur les vues Juridique, Social, Fiscal.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  ensureDefaultExerciceForSocieteHub,
  getExercicesHubSnapshot,
} from '../lib/storageKeys';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { getSocialCompletenessDashboardDetail } from './SocialView';
import { computeHubGlobalCompletionBreakdown } from '../lib/hubGlobalCompletion';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import {
  formatExerciceRange,
  statutExerciceLabel,
  formatExerciceTitleForUi,
} from '../components/dashboardLayoutUtils';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

const EMPTY_SOCIAL_DETAIL = getSocialCompletenessDashboardDetail({}, '');

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function onlyDigits(s, max) {
  const d = String(s || '').replace(/\D/g, '');
  return max ? d.slice(0, max) : d;
}

function isExerciceCloture(ex) {
  if (!ex) return false;
  if (ex.estCloture === true) return true;
  return String(ex.statut || '').toLowerCase() === 'cloture';
}

function sortExercisesDesc(list) {
  return [...(list || [])].sort((a, b) => {
    const end = (x) => String(x?.dateFin ?? x?.date_fin ?? '');
    return end(b).localeCompare(end(a));
  });
}

function formatCapitalDisplay(core) {
  if (!core || core.capitalSocial === '' || core.capitalSocial == null) return '—';
  const n = parseFloat(String(core.capitalSocial));
  if (!Number.isFinite(n)) return String(core.capitalSocial).trim() || '—';
  return `${new Intl.NumberFormat('fr-FR').format(n)} €`;
}

function RubriqueChecklistCard({ title, pct, checks, onOpenModule }) {
  if (!checks.length) {
    return (
      <div style={{ ...S.card, padding: 18 }}>
        <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{title}</h4>
        <p style={{ margin: '0 0 14px', fontSize: 14, color: '#64748b', lineHeight: 1.5 }}>
          Aucune donnée structurée pour cette rubrique sur l’exercice actif. Ouvrez la vue correspondante pour saisir les champs.
        </p>
        {onOpenModule ? (
          <button type="button" style={{ ...S.btnOutline, width: '100%' }} onClick={onOpenModule}>
            Ouvrir la vue {title}
          </button>
        ) : null}
      </div>
    );
  }
  const filled = checks.filter((c) => c.ok).length;
  return (
    <div style={{ ...S.card, padding: 18, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 10 }}>
        <div>
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{title}</h4>
          <p style={{ margin: '6px 0 0', fontSize: 12, color: '#64748b' }}>
            {filled}/{checks.length} critères remplis
          </p>
        </div>
        <span style={{ fontSize: 20, fontWeight: 800, color: pctColor(pct), flexShrink: 0 }}>{pct}%</span>
      </div>
      <div style={{ ...S.progressBar, marginBottom: 12 }}>
        <div style={S.progressFill(pct)} />
      </div>
      <ul
        style={{
          listStyle: 'none',
          margin: 0,
          padding: 0,
          overflowY: 'auto',
          maxHeight: 320,
          flex: 1,
        }}
      >
        {checks.map((c, i) => (
          <li
            key={i}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              fontSize: 13,
              padding: '8px 0',
              borderBottom: '1px solid #f1f5f9',
              color: c.ok ? '#334155' : '#94a3b8',
            }}
          >
            <span>{c.label}</span>
            <span style={{ fontWeight: 800, color: c.ok ? '#059669' : '#cbd5e1', flexShrink: 0 }}>{c.ok ? '✓' : '○'}</span>
          </li>
        ))}
      </ul>
      {onOpenModule ? (
        <button type="button" style={{ ...S.btnOutline, marginTop: 14, width: '100%' }} onClick={onOpenModule}>
          Ouvrir la vue {title}
        </button>
      ) : null}
    </div>
  );
}

function DashboardSocialBreakdown({ detail, onOpenSocial }) {
  const [open, setOpen] = useState({});
  useEffect(() => {
    const init = {};
    (detail.groups || []).forEach((_, i) => {
      init[i] = true;
    });
    setOpen(init);
  }, [detail.groups, detail.applicable]);

  if (!detail.applicable) {
    return (
      <div style={{ ...S.card, padding: 18 }}>
        <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Social</h4>
        <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>
          Hors périmètre détaillé : gestion des salariés = <strong>{detail.gestionLabel || 'Non'}</strong>. Activez « Oui » dans la vue Social pour suivre la complétude par thème.
        </p>
        <button type="button" style={{ ...S.btnOutline, marginTop: 14 }} onClick={onOpenSocial}>
          Vers la vue Social
        </button>
      </div>
    );
  }

  return (
    <div style={{ ...S.card, padding: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
        <div>
          <h4 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Social — détail par thème</h4>
          <p style={{ margin: '6px 0 0', fontSize: 13, color: '#64748b' }}>
            {detail.filledTotal}/{detail.totalFields} champs renseignés au total · score global {detail.pct}%
          </p>
        </div>
        <button type="button" style={S.btnOutline} onClick={onOpenSocial}>
          Éditer la fiche
        </button>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 280px), 1fr))', gap: 12 }}>
        {detail.groups.map((g, gi) => (
          <div
            key={g.title}
            style={{
              borderRadius: 12,
              border: '1px solid var(--nv-border)',
              background: '#fafafa',
              overflow: 'hidden',
            }}
          >
            <button
              type="button"
              onClick={() => setOpen((p) => ({ ...p, [gi]: !p[gi] }))}
              style={{
                width: '100%',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '12px 14px',
                border: 'none',
                background: '#f1f5f9',
                cursor: 'pointer',
                fontSize: 13,
                fontWeight: 700,
                color: '#0f172a',
                textAlign: 'left',
              }}
            >
              <span>{g.title}</span>
              <span style={{ color: pctColor(g.pct), flexShrink: 0 }}>
                {g.filled}/{g.total} · {g.pct}%
              </span>
            </button>
            {open[gi] ? (
              <div style={{ padding: '10px 14px 12px' }}>
                <div style={{ ...S.progressBar, marginBottom: 10, height: 6 }}>
                  <div style={{ ...S.progressFill(g.pct), height: '100%' }} />
                </div>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflowY: 'auto' }}>
                  {g.items.map((it) => (
                    <li
                      key={it.key}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12,
                        padding: '5px 0',
                        borderBottom: '1px solid #ececec',
                        color: it.ok ? '#475569' : '#94a3b8',
                      }}
                    >
                      <span>{it.label}</span>
                      <span style={{ flexShrink: 0 }}>{it.ok ? '✓' : '○'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#6366f1', '#8b5cf6'),
  btnPrimary: btnPrimaryGradient('#6366f1', '#7c3aed'),
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
    gap: 14,
    marginBottom: 18,
  },
  kpiCard: {
    ...NV.card,
    padding: '16px 18px',
    cursor: 'pointer',
    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
    textAlign: 'left',
    border: '1px solid var(--nv-border)',
  },
  rubriqueRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
    gap: 14,
    marginBottom: 18,
  },
  detailGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
    gap: 16,
    marginBottom: 22,
  },
  miniStatGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
    gap: 12,
  },
  miniStat: {
    padding: '12px 14px',
    borderRadius: 12,
    background: 'linear-gradient(145deg, #f8fafc, #f1f5f9)',
    border: '1px solid var(--nv-border)',
  },
  tableWrap: {
    overflowX: 'auto',
    borderRadius: 14,
    border: '1px solid var(--nv-border)',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 13,
  },
  th: {
    textAlign: 'left',
    padding: '11px 14px',
    background: '#f8fafc',
    color: '#475569',
    fontWeight: 700,
    borderBottom: '1px solid #e2e8f0',
    whiteSpace: 'nowrap',
  },
  td: {
    padding: '10px 14px',
    borderBottom: '1px solid #f1f5f9',
    color: '#334155',
  },
};

function pctColor(pct) {
  if (pct >= 85) return '#059669';
  if (pct >= 55) return '#d97706';
  return '#dc2626';
}

export default function DashboardAnalyticsView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);

  const [dash, setDash] = useState(null);
  const [showCompletionDetail, setShowCompletionDetail] = useState(false);

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setDash(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const ens = ensureDefaultExerciceForSocieteHub(user.id, socCode);
      if (ens.created) toast.success('Premier exercice créé pour cette société.');
      const hub = getExercicesHubSnapshot(user.id, socCode);
      const exercises = hub.exercices || [];
      const activeId = hub.activeId;
      const ouverts = exercises.filter((e) => e && !isExerciceCloture(e)).length;
      const clotures = exercises.filter((e) => e && isExerciceCloture(e)).length;

      const rsLabel =
        String(currentSociete?.raisonSociale || currentSociete?.raison_sociale || '').trim() || '—';
      const siretSoc = onlyDigits(
        currentSociete?.siret ?? currentSociete?.SIRET ?? '',
        14
      );
      const siretDisplay = siretSoc.length === 14 ? siretSoc : currentSociete?.siret || '—';

      const sortedExercises = sortExercisesDesc(exercises);

      if (!activeId) {
        setDash({
          rsLabel,
          siretDisplay,
          exercices: exercises,
          sortedExercises,
          activeExerciceId: null,
          activeMeta: null,
          totalEx: exercises.length,
          ouverts,
          clotures,
          jurPct: 0,
          fisPct: 0,
          socPct: null,
          globalPct: 0,
          gestionSalariesLabel: '',
          jurChecks: [],
          fisChecks: [],
          jurSummary: { formeJuridique: '', capitalLabel: '—' },
          fiscalSummary: {},
          socialDetail: EMPTY_SOCIAL_DETAIL,
        });
        setLoading(false);
        return;
      }

      const bd = computeHubGlobalCompletionBreakdown(user.id, socCode, hub);

      const fiscalSummary = bd.fiscalMerged
        ? {
            regimeFiscal: String(bd.fiscalMerged.regimeFiscal || '').trim(),
            typeImpot: String(bd.fiscalMerged.typeImpot || '').trim(),
            regimeTVA: String(bd.fiscalMerged.regimeTVA || '').trim(),
            numeroTVA: String(bd.fiscalMerged.numeroTVA || '').trim(),
          }
        : {};

      const socialDetail = bd.socSuccess
        ? getSocialCompletenessDashboardDetail(bd.socialRaw || {}, bd.gestionSalariesRaw)
        : EMPTY_SOCIAL_DETAIL;

      const activeEx = exercises.find((e) => e && String(e.id) === String(activeId));
      const activeMeta = activeEx
        ? {
            id: String(activeEx.id),
            codeExercice: activeEx.codeExercice,
            dateDebut: activeEx.dateDebut,
            dateFin: activeEx.dateFin,
            statut: activeEx.statut,
          }
        : bd.exerciceSnapshot || null;

      const jurSummary = {
        formeJuridique: String(bd.jurCore?.formeJuridique || '').trim(),
        capitalLabel: formatCapitalDisplay(bd.jurCore),
      };

      setDash({
        rsLabel: bd.jurCore?.raisonSociale?.trim() || rsLabel,
        siretDisplay: bd.jurCore?.siret?.trim() || siretDisplay,
        exercices: exercises,
        sortedExercises,
        activeExerciceId: String(activeId),
        activeMeta,
        totalEx: exercises.length,
        ouverts,
        clotures,
        jurPct: bd.jurPct,
        fisPct: bd.fisPct,
        socPct: bd.socPct,
        globalPct: bd.globalPct,
        gestionSalariesLabel: bd.gestionSalariesLabel,
        jurChecks: bd.jurChecks,
        fisChecks: bd.fisChecks,
        jurSummary,
        fiscalSummary,
        socialDetail,
      });
    } catch (e) {
      console.error(e);
      toast.error('Impossible de charger le tableau de bord.');
      setDash(null);
    }
    setLoading(false);
  }, [user?.id, socCode, currentSociete]);

  useEffect(() => {
    reload();
  }, [reload, revision]);

  useEffect(() => {
    const bump = () => {
      setRevision((n) => n + 1);
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, []);

  const globalTone = useMemo(() => pctColor(dash?.globalPct ?? 0), [dash?.globalPct]);

  const go = (key) => navigate(getDashboardModuleHref(key));

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>📈</div>
            <div>
              <h2 style={S.headerTitle}>Tableau de bord</h2>
              <p style={S.headerSub}>Sélectionnez une société dans le HUB pour afficher la synthèse.</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Chargement du tableau de bord…</p>
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>📈</div>
          <div>
            <h2 style={S.headerTitle}>Tableau de bord</h2>
            <p style={S.headerSub}>
              Synthèse du dossier pour{' '}
              <strong>{dash?.rsLabel || '—'}</strong>
              {dash?.siretDisplay && dash.siretDisplay !== '—' ? (
                <>
                  {' '}
                  · SIRET {dash.siretDisplay}
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div style={S.actions}>
          <button type="button" style={S.btnOutline} onClick={() => setRevision((n) => n + 1)}>
            🔄 Actualiser
          </button>
        </div>
      </div>

      <div style={{ ...S.card, marginBottom: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
          <div>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Exercice actif
            </p>
            <p style={{ margin: '6px 0 0', fontSize: 18, fontWeight: 800, color: '#0f172a' }}>
              {dash?.activeMeta ? formatExerciceTitleForUi(dash.activeMeta) : '—'}
            </p>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: '#475569' }}>
              {dash?.activeMeta ? (
                <span style={{ fontWeight: 600 }}>{statutExerciceLabel(dash.activeMeta)}</span>
              ) : (
                'Aucun exercice sélectionné'
              )}
            </p>
          </div>
          <button type="button" style={S.btnPrimary} onClick={() => go('exercices')}>
            Gérer les exercices
          </button>
        </div>

        <div style={S.progressWrap}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
            <span style={{ fontWeight: 600, color: '#334155' }}>Complétion globale du dossier</span>
            <span style={{ fontWeight: 800, color: globalTone }}>{dash?.globalPct ?? 0}%</span>
          </div>
          <div style={S.progressBar}>
            <div style={S.progressFill(dash?.globalPct ?? 0)} />
          </div>
            {dash?.activeExerciceId ? (
              <p style={{ ...S.hint, marginTop: 8, marginBottom: 0, fontSize: 12, color: '#94a3b8' }}>
                Réf. stockage exercice :{' '}
                <span style={{ fontFamily: 'ui-monospace, monospace' }}>{dash.activeExerciceId}</span>
              </p>
            ) : null}
            <p style={{ ...S.hint, marginTop: 10 }}>
              Moyenne arithmétique des scores : <strong>juridique</strong>, <strong>fiscal</strong>
            {dash?.socPct !== null ? (
              <>
                , <strong>social</strong> (gestion salariés = Oui).
              </>
            ) : (
              <>
                {' '}
                — le <strong>social</strong> est exclu du calcul tant que la gestion des salariés n’est pas activée.
              </>
            )}
          </p>
        </div>
      </div>

      <div style={{ ...S.card, marginBottom: 18 }}>
        <h3 style={{ ...S.sectionTitle, marginTop: 0 }}>Extrait identité & fiscal</h3>
        <div style={S.miniStatGrid}>
          <div style={S.miniStat}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Forme juridique
            </div>
            <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              {dash?.jurSummary?.formeJuridique || '—'}
            </div>
          </div>
          <div style={S.miniStat}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Capital social
            </div>
            <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              {dash?.jurSummary?.capitalLabel || '—'}
            </div>
          </div>
          <div style={S.miniStat}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Gestion salariés
            </div>
            <div style={{ marginTop: 6, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              {dash?.gestionSalariesLabel || '—'}
            </div>
          </div>
        </div>
        {dash?.fiscalSummary &&
        (dash.fiscalSummary.regimeFiscal ||
          dash.fiscalSummary.typeImpot ||
          dash.fiscalSummary.regimeTVA ||
          dash.fiscalSummary.numeroTVA) ? (
          <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {[
              ['regimeFiscal', 'Régime'],
              ['typeImpot', 'Impôt'],
              ['regimeTVA', 'TVA'],
              ['numeroTVA', 'N° TVA'],
            ].map(([key, short]) => {
              const v = dash.fiscalSummary[key];
              if (!v) return null;
              return (
                <span
                  key={key}
                  style={{
                    fontSize: 12,
                    padding: '6px 11px',
                    borderRadius: 999,
                    background: '#eef2ff',
                    color: '#3730a3',
                    fontWeight: 600,
                  }}
                >
                  {short} · {v}
                </span>
              );
            })}
          </div>
        ) : (
          <p style={{ ...S.hint, marginTop: 14, marginBottom: 0 }}>
            Aucun résumé fiscal saisi sur l’exercice actif — ouvrez la vue Fiscal pour compléter les champs clés.
          </p>
        )}
      </div>

      <div style={S.kpiGrid}>
        <button type="button" style={S.kpiCard} onClick={() => go('exercices')}>
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>Exercices</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: '#0f172a' }}>{dash?.totalEx ?? 0}</div>
          <div style={{ fontSize: 12, color: '#475569' }}>
            {dash?.ouverts ?? 0} en cours · {dash?.clotures ?? 0} clôturés
          </div>
        </button>
        <button type="button" style={S.kpiCard} onClick={() => go('juridique')}>
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>Juridique</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: pctColor(dash?.jurPct ?? 0) }}>{dash?.jurPct ?? 0}%</div>
          <div style={{ fontSize: 12, color: '#475569' }}>Ouvrir la fiche</div>
        </button>
        <button type="button" style={S.kpiCard} onClick={() => go('fiscal')}>
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>Fiscal</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: pctColor(dash?.fisPct ?? 0) }}>{dash?.fisPct ?? 0}%</div>
          <div style={{ fontSize: 12, color: '#475569' }}>Ouvrir la fiche</div>
        </button>
        <button
          type="button"
          style={{
            ...S.kpiCard,
            opacity: dash?.socPct === null ? 0.72 : 1,
          }}
          onClick={() => go('social')}
        >
          <div style={{ fontSize: 12, color: '#64748b', fontWeight: 700 }}>Social</div>
          <div style={{ fontSize: 26, fontWeight: 800, color: dash?.socPct === null ? '#94a3b8' : pctColor(dash.socPct) }}>
            {dash?.socPct === null ? '—' : `${dash.socPct}%`}
          </div>
          <div style={{ fontSize: 12, color: '#475569' }}>
            {dash?.socPct === null
              ? `Gestion salariés : ${dash?.gestionSalariesLabel || 'Non'}`
              : 'Ouvrir la fiche'}
          </div>
        </button>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', marginBottom: showCompletionDetail ? 16 : 18 }}>
        <button
          type="button"
          style={{
            ...S.btnOutline,
            padding: '12px 20px',
            fontWeight: 700,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 10,
          }}
          aria-expanded={showCompletionDetail}
          aria-controls="dashboard-completion-detail"
          id="dashboard-completion-toggle"
          onClick={() => setShowCompletionDetail((v) => !v)}
        >
          <span aria-hidden style={{ fontSize: 11, opacity: 0.85 }}>
            {showCompletionDetail ? '▼' : '▶'}
          </span>
          {showCompletionDetail
            ? 'Masquer le détail de complétude (exercice actif)'
            : 'Afficher le détail de complétude (exercice actif)'}
        </button>
      </div>

      {showCompletionDetail ? (
        <div
          id="dashboard-completion-detail"
          role="region"
          aria-labelledby="dashboard-completion-toggle"
          style={{ marginBottom: 18 }}
        >
          <h3 style={{ ...S.sectionTitle, marginTop: 0 }}>Détail de complétude (exercice actif)</h3>
          <p style={{ ...S.hint, marginTop: -6, marginBottom: 14 }}>
            Critères pris en compte dans les scores juridique et fiscal. Le symbole ○ indique un champ vide ou invalide.
          </p>
          <div style={S.detailGrid}>
            <RubriqueChecklistCard
              title="Juridique"
              pct={dash?.jurPct ?? 0}
              checks={dash?.jurChecks || []}
              onOpenModule={() => go('juridique')}
            />
            <RubriqueChecklistCard
              title="Fiscal"
              pct={dash?.fisPct ?? 0}
              checks={dash?.fisChecks || []}
              onOpenModule={() => go('fiscal')}
            />
          </div>

          <DashboardSocialBreakdown detail={dash?.socialDetail ?? EMPTY_SOCIAL_DETAIL} onOpenSocial={() => go('social')} />
        </div>
      ) : null}

      <h3 style={{ ...S.sectionTitle, marginTop: 22 }}>Tous les exercices</h3>
      <p style={{ ...S.hint, marginTop: -6, marginBottom: 12 }}>
        Tri par date de fin (plus récent en premier). La ligne surlignée correspond à l’exercice actif dans le HUB.
      </p>
      <div style={{ ...S.tableWrap, marginBottom: 22 }}>
        <table style={S.table}>
          <thead>
            <tr>
              <th style={S.th}>Code</th>
              <th style={S.th}>Période</th>
              <th style={S.th}>Statut</th>
              <th style={S.th}>Actif dans le HUB</th>
            </tr>
          </thead>
          <tbody>
            {(dash?.sortedExercises || []).length === 0 ? (
              <tr>
                <td colSpan={4} style={{ ...S.td, color: '#64748b', fontStyle: 'italic' }}>
                  Aucun exercice enregistré pour cette société.
                </td>
              </tr>
            ) : (
              (dash?.sortedExercises || []).map((ex, rowIdx) => {
                const rowId = ex?.id != null ? String(ex.id) : `row-${rowIdx}`;
                const isActive =
                  dash?.activeExerciceId != null &&
                  ex?.id != null &&
                  String(ex.id) === String(dash.activeExerciceId);
                return (
                  <tr
                    key={rowId}
                    style={{
                      background: isActive ? 'rgba(99, 102, 241, 0.09)' : undefined,
                    }}
                  >
                    <td style={{ ...S.td, fontWeight: isActive ? 700 : 400 }}>
                      {String(ex?.codeExercice ?? ex?.code_exercice ?? '—')}
                    </td>
                    <td style={S.td}>{formatExerciceRange(ex)}</td>
                    <td style={S.td}>{statutExerciceLabel(ex)}</td>
                    <td style={S.td}>{isActive ? <strong>Oui</strong> : '—'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <h3 style={{ ...S.sectionTitle, marginTop: 8 }}>Accès rapides</h3>
      <div style={S.rubriqueRow}>
        <button type="button" style={S.kpiCard} onClick={() => go('diagnostic')}>
          <span style={{ fontSize: 22 }}>🔍</span>
          <div style={{ fontWeight: 700 }}>Diagnostic</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Contrôles du dossier (vue complète)</div>
        </button>
        <button type="button" style={S.kpiCard} onClick={() => go('parametres')}>
          <span style={{ fontSize: 22 }}>⚙️</span>
          <div style={{ fontWeight: 700 }}>Paramètres</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Options et préférences</div>
        </button>
        <button type="button" style={S.kpiCard} onClick={() => go('associes')}>
          <span style={{ fontSize: 22 }}>👥</span>
          <div style={{ fontWeight: 700 }}>Associés</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Cap table et représentants</div>
        </button>
        <button type="button" style={S.kpiCard} onClick={() => go('maSocieteModules')}>
          <span style={{ fontSize: 22 }}>🧩</span>
          <div style={{ fontWeight: 700 }}>Modules</div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Catalogue des vues</div>
        </button>
      </div>
    </div>
  );
}
