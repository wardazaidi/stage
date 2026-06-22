/**
 * Diagnostic d'intégrité — vue React native.
 * Réutilise diagnostic-exercices.js + dataManager (chaîne signupFlow) comme le tableau legacy.
 */
import { useCallback, useMemo, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { loadSignupEngine } from '../lib/signupFlow';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

const CATEGORY_META = {
  structure: { icon: '🏗️', nom: 'Structure' },
  exercices: { icon: '📊', nom: 'EXERCICES' },
  juridique: { icon: '⚖️', nom: 'Juridique' },
  utilisateurs: { icon: '👥', nom: 'Utilisateurs' },
  social: { icon: '👷', nom: 'Social' },
  fiscal: { icon: '💰', nom: 'Fiscal' },
  tables: { icon: '🗄️', nom: 'Tables / Modèle relationnel' },
  test_auto: { icon: '🧪', nom: 'Test automatique des données' },
  modules: { icon: '🔧', nom: 'Modules' },
  autre: { icon: '📋', nom: 'Autres' },
};

function groupVerifications(verifications) {
  const map = {};
  Object.keys(CATEGORY_META).forEach((k) => {
    map[k] = [];
  });
  (verifications || []).forEach((v) => {
    const k = v.categorie && CATEGORY_META[v.categorie] ? v.categorie : 'autre';
    map[k].push(v);
  });
  return Object.entries(map)
    .filter(([, list]) => list.length > 0)
    .map(([key, list]) => ({
      key,
      ...CATEGORY_META[key],
      verifications: [...list].sort((a, b) => {
        if (a.statut === 'anomalie' && b.statut === 'ok') return -1;
        if (a.statut === 'ok' && b.statut === 'anomalie') return 1;
        if (a.statut === 'anomalie' && b.statut === 'anomalie') {
          if (a.type === 'critique' && b.type === 'avertissement') return -1;
          if (a.type === 'avertissement' && b.type === 'critique') return 1;
        }
        return 0;
      }),
    }));
}

function computeScore(stats) {
  const ok = stats?.verificationsOK || 0;
  const total = (ok + (stats?.anomaliesCritiques || 0) + (stats?.anomaliesAvertissement || 0)) || 1;
  const score = Math.round((100 * ok) / total);
  return { score, total };
}

function statusOf(v) {
  if (v.statut === 'ok') return 'ok';
  return v.type === 'critique' ? 'critique' : 'avertissement';
}

export default function DiagnosticView() {
  const { user, currentSociete } = useAuth();
  const socCode = readSocCode(currentSociete);

  const [engineLoading, setEngineLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [result, setResult] = useState(null);
  const [lastRunAt, setLastRunAt] = useState(null);
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState({});
  const [exportOpen, setExportOpen] = useState(false);

  const syncLegacySession = useCallback(async () => {
    const dm = typeof window !== 'undefined' ? window.dataManager : null;
    if (!dm || typeof dm.loadFromLocalStorage !== 'function') {
      throw new Error('DataManager indisponible');
    }
    dm.loadFromLocalStorage();
    if (user?.id && typeof dm.switchToUser === 'function') {
      const r = dm.switchToUser(user.id, { societeCodeInterne: socCode || undefined });
      if (!r?.success) {
        throw new Error(r?.error || 'Impossible d’aligner la session sur votre compte');
      }
    }
    if (typeof window !== 'undefined' && dm.getCurrentAdministrateur) {
      const adm = dm.getCurrentAdministrateur();
      if (adm) window.currentAdmin = adm;
    }
  }, [user?.id, socCode]);

  const runDiagnostic = useCallback(async () => {
    setRunning(true);
    setProgressLabel('Chargement du moteur…');
    setExportOpen(false);
    try {
      setEngineLoading(true);
      await loadSignupEngine();
      if (window.dataManagerReady) await window.dataManagerReady;
      setEngineLoading(false);

      await syncLegacySession();

      const dx = window.diagnosticExercices;
      if (!dx || typeof dx.lancerDiagnostic !== 'function') {
        throw new Error('Module diagnostic-exercices non chargé');
      }

      const res = dx.lancerDiagnostic((label) => setProgressLabel(label));
      if (res?.error) {
        toast.error(res.error);
        setResult(null);
        return;
      }
      setResult(res);
      setLastRunAt(new Date());
      toast.success('Diagnostic terminé');
    } catch (e) {
      console.error(e);
      toast.error(e?.message || 'Échec du diagnostic');
      setResult(null);
    } finally {
      setRunning(false);
      setProgressLabel('');
      setEngineLoading(false);
    }
  }, [syncLegacySession]);

  const { score, scoreMessage, ringClass } = useMemo(() => {
    if (!result?.stats) {
      return { score: null, scoreMessage: '', ringClass: '' };
    }
    const { score: sc } = computeScore(result.stats);
    const st = result.stats;
    let msg = '';
    if (sc === 100) msg = 'Toutes les vérifications sont OK.';
    else if ((st.anomaliesCritiques || 0) > 0) msg = `${st.anomaliesCritiques || 0} anomalie(s) critique(s) à traiter.`;
    else msg = `${st.anomaliesAvertissement || 0} avertissement(s).`;
    let rc = '';
    if (sc >= 90) rc = 'score-ok';
    else if (sc >= 60) rc = 'score-warning';
    else rc = 'score-danger';
    return { score: sc, scoreMessage: msg, ringClass: rc };
  }, [result]);

  const grouped = useMemo(() => groupVerifications(result?.verifications), [result]);

  const passesFilter = (v) => {
    const st = statusOf(v);
    const matchF =
      filter === 'all'
      || (filter === 'ok' && st === 'ok')
      || (filter === 'critique' && st === 'critique')
      || (filter === 'avertissement' && st === 'avertissement');
    const q = search.trim().toLowerCase();
    const hay = `${v.message || ''} ${v.code || ''} ${v.categorie || ''}`.toLowerCase();
    const matchQ = !q || hay.includes(q);
    return matchF && matchQ;
  };

  const reparableCount = useMemo(
    () => (result?.anomalies || []).filter((a) => a.reparable).length,
    [result]
  );

  const handleRepairOne = async (id) => {
    const dx = window.diagnosticExercices;
    const anomalie = result?.anomalies?.find((a) => a.id === id);
    if (!dx || !anomalie || !anomalie.reparable) return;
    try {
      const r = dx.reparerAnomalie(anomalie);
      if (r?.success) {
        toast.success('Anomalie réparée');
        dispatchFinaxisDataSaved();
        await syncLegacySession();
        const next = dx.lancerDiagnostic();
        setResult(next?.error ? result : next);
        setLastRunAt(new Date());
      } else {
        toast.error(r?.error || 'Réparation impossible');
      }
    } catch (e) {
      toast.error(e?.message || 'Erreur');
    }
  };

  const handleRepairAll = async () => {
    const dx = window.diagnosticExercices;
    if (!dx || typeof dx.reparerTout !== 'function') return;
    try {
      await syncLegacySession();
      const next = dx.reparerTout();
      dispatchFinaxisDataSaved();
      if (next?.error) toast.error(next.error);
      else toast.success('Réparations terminées');
      setResult(next?.error ? result : next);
      setLastRunAt(new Date());
    } catch (e) {
      toast.error(e?.message || 'Erreur');
    }
  };

  const exportJson = () => {
    if (!result) {
      toast.info('Lancez d’abord un diagnostic.');
      return;
    }
    const blob = new Blob(
      [JSON.stringify({ date: new Date().toISOString(), ...result }, null, 2)],
      { type: 'application/json' }
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `diagnostic-integrite-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setExportOpen(false);
    toast.success('Export JSON');
  };

  const exportCsv = () => {
    const dx = window.diagnosticExercices;
    if (!result || typeof dx?.getExportCSV !== 'function') {
      toast.info('Lancez d’abord un diagnostic.');
      return;
    }
    const csv = dx.getExportCSV();
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `diagnostic-integrite-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
    setExportOpen(false);
    toast.success('Export CSV');
  };

  const copySummary = async () => {
    const dx = window.diagnosticExercices;
    if (!result || typeof dx?.getSummaryText !== 'function') return;
    const text = dx.getSummaryText();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Résumé copié');
    } catch {
      toast.error('Copie impossible');
    }
  };

  const stats = result?.stats;
  const circumference = 2 * Math.PI * 54;
  const dashOffset = score != null ? circumference * (1 - score / 100) : circumference;

  const btnPrimary = btnPrimaryGradient('#f59e0b', '#d97706');

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 20 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIconGradient('#f59e0b', '#d97706')} aria-hidden>
            🔍
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={NV.headerTitle}>Diagnostic d&apos;intégrité</h1>
            <p style={NV.headerSub}>
              Contrôles de cohérence sur votre espace (structure, exercices, modules, stockage). Le moteur
              JavaScript historique est chargé à la demande puis synchronisé avec votre session HUB.
            </p>
          </div>
        </div>
      </header>

      <div className="diagnostic-content-actions view-toolbar-system" style={{ marginBottom: 16, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <button type="button" className="btn btn-primary diagnostic-hero-btn" disabled={running || engineLoading} style={btnPrimary} onClick={runDiagnostic}>
            <span className="diagnostic-hero-btn-text">{running || engineLoading ? 'Analyse…' : 'Lancer le diagnostic'}</span>
          </button>
          {reparableCount > 0 && (
            <button type="button" className="btn btn-success diagnostic-reparer-btn" onClick={handleRepairAll}>
              🔧 Tout réparer ({reparableCount})
            </button>
          )}
          {result && (
            <>
              <div className="diagnostic-export-wrap" style={{ position: 'relative', display: 'inline-flex' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setExportOpen((o) => !o)}>
                  Exporter ▾
                </button>
                {exportOpen && (
                  <div className="diagnostic-export-menu" role="menu" style={{ position: 'absolute', top: '100%', left: 0, zIndex: 20, marginTop: 4 }}>
                    <button type="button" className="diagnostic-export-item" onClick={exportJson}>
                      📄 JSON
                    </button>
                    <button type="button" className="diagnostic-export-item" onClick={exportCsv}>
                      📊 CSV (Excel)
                    </button>
                  </div>
                )}
              </div>
              <button type="button" className="btn btn-secondary" onClick={copySummary}>
                Copier le résumé
              </button>
            </>
          )}
        </div>
      </div>

      {(running || progressLabel) && (
        <div className="diagnostic-progress-wrap" style={{ marginBottom: 16 }}>
          <div className="diagnostic-progress-bar">
            <div className="diagnostic-progress-fill" style={{ width: running ? '88%' : '100%', transition: 'width .3s' }} />
          </div>
          <p className="diagnostic-progress-label">{progressLabel || 'Analyse en cours…'}</p>
        </div>
      )}

      {result && stats && (
        <div className="diagnostic-dashboard" style={{ display: 'grid', gap: 20, marginBottom: 20 }}>
          <div className="diagnostic-score-block">
            <div className="diagnostic-score-ring-wrap">
              <svg className="diagnostic-score-ring" viewBox="0 0 120 120" aria-hidden="true">
                <circle className="diagnostic-score-ring-bg" cx="60" cy="60" r="54" fill="none" strokeWidth="10" />
                <circle
                  className={`diagnostic-score-ring-fill ${ringClass}`}
                  cx="60"
                  cy="60"
                  r="54"
                  fill="none"
                  strokeWidth="10"
                  strokeDasharray="339.292"
                  style={{ strokeDashoffset: dashOffset }}
                />
              </svg>
              <div className="diagnostic-score-value-wrap">
                <span className="diagnostic-score-value">{score ?? '—'}</span>
                <span className="diagnostic-score-suffix">%</span>
                <span className="diagnostic-score-label">Intégrité</span>
              </div>
            </div>
            <p className="diagnostic-score-message">{scoreMessage}</p>
            {lastRunAt && (
              <p className="diagnostic-last-run">
                Dernier diagnostic : {lastRunAt.toLocaleString('fr-FR')}
              </p>
            )}
          </div>

          <div className="card diagnostic-stats-card diagnostic-stats-inline">
            <div className="diagnostic-stats-grid">
              <div className="diagnostic-stat-item diagnostic-stat-comptes"><span className="diagnostic-stat-icon">👤</span><span className="diagnostic-stat-label">Espace personnel</span><span className="diagnostic-stat-value">{stats.totalComptes ?? 1}</span></div>
              <div className="diagnostic-stat-item diagnostic-stat-exercices"><span className="diagnostic-stat-icon">📅</span><span className="diagnostic-stat-label">EXERCICES</span><span className="diagnostic-stat-value">{stats.totalExercices ?? 0}</span></div>
              <div className="diagnostic-stat-item diagnostic-stat-utilisateurs"><span className="diagnostic-stat-icon">👥</span><span className="diagnostic-stat-label">Utilisateurs</span><span className="diagnostic-stat-value">{(stats.totalUtilisateurs || 0) + ((stats.totalUtilisateursEnAttente || 0) > 0 ? ` + ${stats.totalUtilisateursEnAttente} en attente` : '')}</span></div>
              <div className="diagnostic-stat-item diagnostic-stat-ok"><span className="diagnostic-stat-icon">✅</span><span className="diagnostic-stat-label">OK</span><span className="diagnostic-stat-value">{stats.verificationsOK ?? 0}</span></div>
              <div className="diagnostic-stat-item diagnostic-stat-critiques"><span className="diagnostic-stat-icon">🔴</span><span className="diagnostic-stat-label">Critiques</span><span className="diagnostic-stat-value">{stats.anomaliesCritiques ?? 0}</span></div>
              <div className="diagnostic-stat-item diagnostic-stat-avertissements"><span className="diagnostic-stat-icon">🟡</span><span className="diagnostic-stat-label">Avertissements</span><span className="diagnostic-stat-value">{stats.anomaliesAvertissement ?? 0}</span></div>
            </div>
          </div>
        </div>
      )}

      {result?.verifications?.length > 0 && (
        <>
          <div className="diagnostic-toolbar" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12, alignItems: 'center' }}>
            <div className="diagnostic-toolbar-filters" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {[
                ['all', 'Tout'],
                ['ok', '✅ OK'],
                ['critique', '🔴 Critique'],
                ['avertissement', '🟡 Avertissement'],
              ].map(([v, label]) => (
                <label key={v} className={`diagnostic-filter-chip${filter === v ? ' active' : ''}`}>
                  <input type="radio" name="diagnosticFilterReact" value={v} checked={filter === v} onChange={() => setFilter(v)} />
                  <span>{label}</span>
                </label>
              ))}
            </div>
            <div className="diagnostic-toolbar-search">
              <input type="search" className="diagnostic-search-input" placeholder="Rechercher…" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>

          <div className="card diagnostic-anomalies-card">
            <div className="diagnostic-anomalies-header">
              <span className="diagnostic-anomalies-header-icon">📋</span>
              <p className="diagnostic-anomalies-intro-inline"><span className="diagnostic-legend">✅ Correct · 🔴 Critique · 🟡 Avertissement</span></p>
            </div>
            <div className="card-body">
              <div className="diagnostic-liste-anomalies">
                {grouped.map((cat) => {
                  const visible = cat.verifications.filter(passesFilter);
                  if (visible.length === 0) return null;
                  const isCollapsed = collapsed[cat.key];
                  return (
                    <div key={cat.key} className="diagnostic-categorie-section" data-categorie={cat.key}>
                      <div
                        className={`diagnostic-categorie-header${isCollapsed ? ' collapsed' : ''}`}
                        role="button"
                        tabIndex={0}
                        onClick={() => setCollapsed((c) => ({ ...c, [cat.key]: !c[cat.key] }))}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setCollapsed((c) => ({ ...c, [cat.key]: !c[cat.key] }));
                          }
                        }}
                      >
                        <span style={{ fontSize: 24 }}>{cat.icon}</span>
                        <span style={{ fontWeight: 700 }}>{cat.nom}</span>
                        <span className="diagnostic-categorie-chevron">▼</span>
                      </div>
                      <div className="diagnostic-categorie-body">
                        {visible.map((verif) => {
                          const st = statusOf(verif);
                          const icon = st === 'ok' ? '✅' : st === 'critique' ? '🔴' : '🟡';
                          return (
                            <div
                              key={`${verif.code}-${verif.message?.slice(0, 40)}`}
                              className="diagnostic-card-anomalie"
                              data-status={st}
                            >
                              <span style={{ fontSize: 18 }}>{icon}</span>
                              <div className="diagnostic-card-anomalie-body">
                                <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 4 }}>{verif.code}</div>
                                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{verif.message}</div>
                                {verif.admin && (
                                  <span style={{ fontSize: 11, marginTop: 6, display: 'inline-block' }}>👤 {verif.admin}</span>
                                )}
                              </div>
                              {verif.statut === 'anomalie' && verif.reparable && verif.id && (
                                <div className="diagnostic-card-anomalie-actions">
                                  <button type="button" className="btn btn-success diagnostic-btn-reparer-one" onClick={() => handleRepairOne(verif.id)}>
                                    🔧 Réparer
                                  </button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {result && !result.error && (!result.verifications || result.verifications.length === 0) && (result.anomalies || []).length > 0 && (
        <div className="card diagnostic-anomalies-card" style={{ marginBottom: 16 }}>
          <div className="diagnostic-anomalies-header">
            <span className="diagnostic-anomalies-header-icon">⚠️</span>
            <strong>Anomalies (liste résumée)</strong>
          </div>
          <div className="card-body">
            {(result.anomalies || []).map((a) => (
              <div key={a.id || a.code} className="diagnostic-card-anomalie" data-status={a.type === 'critique' ? 'critique' : 'avertissement'} style={{ marginBottom: 8 }}>
                <span>{a.type === 'critique' ? '🔴' : '🟡'}</span>
                <div className="diagnostic-card-anomalie-body">
                  <div style={{ fontWeight: 600 }}>{a.code}</div>
                  <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{a.message}</div>
                </div>
                {a.reparable && a.id && (
                  <button type="button" className="btn btn-success btn-sm" onClick={() => handleRepairOne(a.id)}>
                    🔧 Réparer
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {result && !result.error && (!result.verifications || result.verifications.length === 0) && (result.anomalies || []).length === 0 && (
        <div className="card diagnostic-succes-card">
          <div className="diagnostic-succes-content">
            <div className="diagnostic-succes-icon">✅</div>
            <div className="diagnostic-succes-text">
              <strong>Aucune anomalie détectée</strong>
              <p>Les vérifications principales ne signalent pas de problème.</p>
            </div>
          </div>
        </div>
      )}

      <div className="card diagnostic-aide-card" style={{ marginTop: 24 }}>
        <div className="diagnostic-aide-header diagnostic-aide-toggle" role="button" tabIndex={0} aria-expanded="true">
          <span className="diagnostic-aide-header-icon">💡</span>
          <h3>Comment lire ce diagnostic ?</h3>
          <span className="diagnostic-aide-chevron" aria-hidden="true">▼</span>
        </div>
        <div className="card-body diagnostic-aide-body">
          <div className="diagnostic-aide-section">
            <h4 className="diagnostic-aide-title">Périmètre contrôlé</h4>
            <ul className="diagnostic-aide-list">
              <li>Données de la société et des exercices liés à votre session.</li>
              <li>Cohérence structurelle (adminAccounts, exercices actifs).</li>
              <li>Contrôles automatiques et état des modules critiques lorsque disponibles.</li>
            </ul>
          </div>
          <div className="diagnostic-aide-section">
            <h4 className="diagnostic-aide-title">Niveaux</h4>
            <div className="diagnostic-types-grid">
              <div className="diagnostic-type-item diagnostic-type-critique"><span className="diagnostic-type-icon">🔴</span><div><strong>Critique</strong><p>Blocage ou risque fort à corriger en priorité.</p></div></div>
              <div className="diagnostic-type-item diagnostic-type-avertissement"><span className="diagnostic-type-icon">🟡</span><div><strong>Avertissement</strong><p>Écart modéré, recommandé à corriger rapidement.</p></div></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
