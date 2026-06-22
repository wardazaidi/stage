import { useMemo } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';

const S = {
  ...NV,
  headerIcon: headerIconGradient('#ef4444', '#ea580c'),
  btnPrimary: btnPrimaryGradient('#f97316', '#ea580c'),
  panel: {
    padding: 22,
    borderRadius: 16,
    border: '1px solid #fecaca',
    background: 'linear-gradient(135deg, #fffefe 0%, #fef2f2 100%)',
    marginBottom: 18,
  },
};

function readSessionIncomplete() {
  let taux = 0;
  let typ = '';
  let returnView = 'exercices';
  let returnTab = 'actions';
  try {
    const ts = sessionStorage.getItem('finaxis_completion_incomplete_type');
    if (ts === 'precedent' || ts === 'suivant') typ = ts;
    const tx = parseInt(sessionStorage.getItem('finaxis_completion_incomplete_taux'), 10);
    if (!Number.isNaN(tx)) taux = tx;
    const rv = sessionStorage.getItem('finaxis_completion_incomplete_return_view');
    if (rv && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(String(rv).trim())) returnView = String(rv).trim();
    const rt = sessionStorage.getItem('finaxis_completion_return_tab');
    if (rt === 'actions' || rt === 'liste' || rt === 'donnees') returnTab = rt;
  } catch (_) {}
  return { taux: Math.min(100, Math.max(0, taux)), typ, returnView, returnTab };
}

function clearSessionIncomplete() {
  try {
    sessionStorage.removeItem('finaxis_completion_incomplete_taux');
    sessionStorage.removeItem('finaxis_completion_incomplete_type');
    sessionStorage.removeItem('finaxis_completion_incomplete_return_view');
    sessionStorage.removeItem('finaxis_completion_return_tab');
  } catch (_) {}
}

function exercicesTabHref(tab) {
  if (!tab || tab === 'liste') return getDashboardModuleHref('exercices');
  return getDashboardModuleHref('exercices', { tab });
}

export default function ExerciceCompletionIncompleteView({ embedded = false }) {
  const navigate = useNavigate();
  const location = useLocation();

  const payload = useMemo(() => {
    const st = location.state && typeof location.state === 'object' ? location.state : {};
    if (st.type === 'suivant' || st.type === 'precedent') {
      const taux = typeof st.taux === 'number' ? st.taux : parseInt(String(st.taux || ''), 10);
      return {
        fromRouter: true,
        taux: Math.min(100, Math.max(0, Number.isFinite(taux) ? taux : 0)),
        typ: st.type,
        returnView: typeof st.returnView === 'string' ? st.returnView : 'exercices',
        returnTab: typeof st.returnTab === 'string' ? st.returnTab : 'actions',
      };
    }
    const sess = readSessionIncomplete();
    return {
      fromRouter: false,
      taux: sess.taux,
      typ: sess.typ,
      returnView: sess.returnView,
      returnTab: sess.returnTab || 'actions',
    };
  }, [location.state]);

  const hasContext = payload.fromRouter || !!payload.typ;

  const typeLabel = payload.typ === 'precedent' ? 'précédent' : 'suivant';
  const typeTitle = payload.typ === 'precedent' ? 'Précédent' : 'Suivant';
  const tauxArrondi = payload.taux;
  const barPct = tauxArrondi;
  const reste = 100 - tauxArrondi;

  const fermer = () => {
    clearSessionIncomplete();
    const rt = payload.returnTab || 'actions';
    const target =
      payload.returnView && payload.returnView !== 'exercices'
        ? getDashboardModuleHref(payload.returnView)
        : exercicesTabHref(rt);
    navigate(target);
  };

  const completer = () => {
    clearSessionIncomplete();
    navigate(getDashboardModuleHref('dashboardAnalytics'));
  };

  const inner = (
    <>
      {!embedded ? (
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>⚠️</div>
            <div>
              <h2 style={S.headerTitle}>Exercice incomplet</h2>
              <p style={S.headerSub}>
                Règle métier : complétion à <strong>100 %</strong> avant de créer un exercice adjacent.
              </p>
            </div>
          </div>
          <button type="button" style={S.btnOutline} onClick={fermer}>
            Fermer
          </button>
        </div>
      ) : null}

      {!hasContext ? (
        <div style={{ ...S.panel, borderColor: '#e2e8f0', background: '#fafafa' }}>
          <p style={{ margin: '0 0 14px', fontSize: 15, color: '#334155', lineHeight: 1.6 }}>
            Cette zone s’affiche lorsque vous tentez de créer un <strong>exercice suivant</strong> ou un{' '}
            <strong>exercice précédent</strong> sans que l’exercice de référence soit complété à 100&nbsp;% (calcul
            juridique / fiscal / social comme sur le tableau de bord).
          </p>
          <p style={{ margin: '0 0 18px', fontSize: 14, color: '#64748b', lineHeight: 1.55 }}>
            Ouvrez l’onglet <strong>Actions</strong> dans <strong>Exercices</strong>, puis « Préparer la création » — vous
            serez guidé ici si la complétion est insuffisante.
          </p>
          <button type="button" style={S.btnPrimary} onClick={() => navigate(getDashboardModuleHref('exercices', { tab: 'actions' }))}>
            Onglet Actions (Exercices)
          </button>
          <button type="button" style={{ ...S.btnOutline, marginLeft: 10 }} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
            Liste des exercices
          </button>
        </div>
      ) : (
        <>
          <div
            style={{
              ...S.panel,
              borderWidth: 2,
              borderColor: '#fca5a5',
              background: 'linear-gradient(135deg, #fef2f2 0%, #fee2e2 100%)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
              <span style={{ fontSize: 36 }}>🚫</span>
              <div>
                <h3 style={{ margin: '0 0 8px', fontSize: 18, color: '#991b1b' }}>Complétion requise : 100&nbsp;%</h3>
                <p style={{ margin: 0, fontSize: 14, color: '#7f1d1d', lineHeight: 1.6 }}>
                  Impossible de créer l’exercice <strong>{typeTitle}</strong> tant que l’exercice concerné n’atteint pas
                  100&nbsp;% sur la moyenne juridique / fiscal / social (social inclus seulement si gestion des salariés
                  activée).
                </p>
                <p style={{ margin: '12px 0 0', fontSize: 14, fontWeight: 700, color: '#b91c1c' }}>
                  Progression actuelle : {tauxArrondi}&nbsp;%
                </p>
              </div>
            </div>
          </div>

          <div style={{ ...S.panel, borderColor: '#e5e7eb' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
              <span style={{ fontWeight: 700, color: '#0f172a' }}>Progression</span>
              <span style={{ fontWeight: 800, color: tauxArrondi >= 100 ? '#059669' : '#dc2626' }}>{tauxArrondi}&nbsp;%</span>
            </div>
            <div style={{ height: 22, background: '#e5e7eb', borderRadius: 11, overflow: 'hidden' }}>
              <div
                style={{
                  width: `${barPct}%`,
                  height: '100%',
                  background: `linear-gradient(90deg, ${tauxArrondi >= 100 ? '#10b981' : '#ef4444'}, ${
                    tauxArrondi >= 100 ? '#059669' : '#dc2626'
                  })`,
                  borderRadius: 11,
                }}
              />
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 12, color: '#64748b', textAlign: 'center' }}>
              {reste}&nbsp;% restant{reste > 1 ? 's' : ''} — tentative : exercice <strong>{typeLabel}</strong>
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button type="button" style={S.btnOutline} onClick={fermer}>
              Retour
            </button>
            <button type="button" style={S.btnPrimary} onClick={completer}>
              Compléter les données
            </button>
          </div>
        </>
      )}
    </>
  );

  if (embedded) return inner;
  return (
    <div className="native-view-modern" style={S.page}>
      {inner}
    </div>
  );
}
