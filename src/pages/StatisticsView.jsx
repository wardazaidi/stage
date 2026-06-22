/**
 * Vue Statistiques — évolutions par exercice (société HUB courante) et répartitions agrégées (toutes les sociétés du compte).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { buildHubStatisticsModel } from '../lib/hubStatisticsModel';
import {
  formatDurationMsFr,
  formatElapsedClock,
  getEsbCumulMilliseconds,
  getEsbLiveSegmentMs,
} from '../lib/esbConnectionDuration.js';
import { getExercicesHubSnapshot } from '../lib/storageKeys';
import {
  formatExerciceTitleForUi,
  statutExerciceLabel,
  looksLikeTechnicalSocieteCode,
} from '../components/dashboardLayoutUtils';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function shortAxisLabel(s, max = 14) {
  const t = String(s || '').trim();
  if (t.length <= max) return t || '—';
  return `${t.slice(0, max - 1)}…`;
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#0d9488', '#6366f1'),
  btnPrimary: btnPrimaryGradient('#0d9488', '#6366f1'),
};

function DistributionList({ title, rows, accent }) {
  const total = useMemo(() => rows.reduce((a, r) => a + r.count, 0) || 1, [rows]);
  if (!rows.length) {
    return (
      <div style={{ ...S.card, padding: 16 }}>
        <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{title}</h4>
        <p style={{ ...S.hint, margin: 0 }}>Aucune donnée agrégée pour le moment.</p>
      </div>
    );
  }
  return (
    <div style={{ ...S.card, padding: 16 }}>
      <h4 style={{ margin: '0 0 12px', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>{title}</h4>
      {rows.map((r) => (
        <div key={r.label} style={{ marginBottom: 10 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 13,
              marginBottom: 4,
              gap: 8,
            }}
          >
            <span
              style={{
                fontWeight: 600,
                color: '#334155',
                flex: 1,
                minWidth: 0,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={r.label}
            >
              {r.label}
            </span>
            <span style={{ color: '#64748b', flexShrink: 0 }}>{r.count}</span>
          </div>
          <div style={{ height: 8, borderRadius: 6, background: '#f1f5f9', overflow: 'hidden' }}>
            <div
              style={{
                width: `${Math.max(3, (r.count / total) * 100)}%`,
                height: '100%',
                background: accent,
                borderRadius: 6,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function EvolutionBars({ title, rows, field, color, hint }) {
  const max = useMemo(() => Math.max(1, ...rows.map((r) => r[field] || 0)), [rows, field]);
  if (!rows.length) {
    return (
      <div style={{ ...S.card, padding: 14 }}>
        <h4 style={{ margin: '0 0 6px', fontSize: 14, fontWeight: 800, color: '#0f172a' }}>{title}</h4>
        <p style={{ ...S.hint, margin: 0 }}>Aucun exercice enregistré pour cette société.</p>
      </div>
    );
  }
  return (
    <div style={{ ...S.card, padding: 14 }}>
      {title ? (
        <>
          <h4 style={{ margin: '0 0 4px', fontSize: 14, fontWeight: 800, color: '#0f172a' }}>{title}</h4>
          {hint ? (
            <p style={{ ...S.hint, margin: '0 0 10px', fontSize: 11 }}>{hint}</p>
          ) : null}
        </>
      ) : null}
      <div
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          gap: 6,
          minHeight: 112,
          overflowX: 'auto',
          paddingBottom: 4,
        }}
      >
        {rows.map((r) => {
          const v = r[field] || 0;
          const h = Math.round((v / max) * 100);
          return (
            <div
              key={r.label}
              style={{
                flex: '1 0 36px',
                maxWidth: 48,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                minWidth: 32,
              }}
              title={`${r.label}\n${v}`}
            >
              <div
                style={{
                  width: '100%',
                  height: 88,
                  background: '#f1f5f9',
                  borderRadius: 8,
                  display: 'flex',
                  alignItems: 'flex-end',
                  justifyContent: 'center',
                  padding: '0 3px 3px',
                }}
              >
                <div
                  style={{
                    width: '78%',
                    height: `${Math.max(h, v > 0 ? 10 : 2)}%`,
                    minHeight: v > 0 ? 6 : 2,
                    background: color,
                    borderRadius: 5,
                  }}
                />
              </div>
              <span
                style={{
                  fontSize: 9,
                  fontWeight: 700,
                  color: '#64748b',
                  textAlign: 'center',
                  lineHeight: 1.15,
                  wordBreak: 'break-word',
                }}
              >
                {r.shortLabel}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function StatisticsView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);
  const [rev, setRev] = useState(0);
  const [liveTick, setLiveTick] = useState(0);

  const model = useMemo(() => {
    if (!user?.id) return null;
    return buildHubStatisticsModel(user.id, currentSociete, user?.type);
  }, [user?.id, user?.type, currentSociete, rev]);

  const activeExercice = useMemo(() => {
    if (!user?.id || !socCode) return null;
    const snap = getExercicesHubSnapshot(user.id, socCode);
    const list = Array.isArray(snap.exercices) ? snap.exercices : [];
    return list.find((e) => e && e.id === snap.activeId) || null;
  }, [user?.id, socCode, rev]);

  const evolutionRows = useMemo(() => {
    const ev = model?.evolution || [];
    return ev.map((row) => {
      const exObj = {
        id: row.exerciceId,
        codeExercice: row.codeExercice,
        dateDebut: row.dateDebut,
        dateFin: row.dateFin,
      };
      const label = formatExerciceTitleForUi(exObj);
      return {
        ...row,
        label,
        shortLabel: shortAxisLabel(label, 12),
      };
    });
  }, [model]);

  const sessionDur = model?.sessionDurations;
  const liveSession = useMemo(() => {
    void liveTick;
    void rev;
    if (!sessionDur) return null;
    const hubMs = getEsbCumulMilliseconds('__HUB__');
    const rows = sessionDur.societesRows;
    const rowLive = Array.isArray(rows)
      ? rows.map((r) => ({ ...r, cumulMs: getEsbCumulMilliseconds(r.codeInterne) }))
      : [];
    const grandTotalMs = hubMs + rowLive.reduce((s, r) => s + r.cumulMs, 0);
    const currentMs = socCode ? getEsbCumulMilliseconds(socCode) : 0;
    const counterBucket = socCode || '__HUB__';
    const segmentMs = getEsbLiveSegmentMs(counterBucket);
    const maxSocieteDurMs =
      rowLive.length > 0 ? Math.max(1, ...rowLive.map((r) => r.cumulMs || 0)) : 1;
    return {
      hubMs,
      grandTotalMs,
      currentMs,
      rowLive,
      segmentMs,
      maxSocieteDurMs,
    };
  }, [sessionDur, socCode, liveTick, rev]);

  const bump = useCallback(() => setRev((n) => n + 1), []);
  useEffect(() => {
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, [bump]);
  useEffect(() => {
    const onEsb = () => bump();
    document.addEventListener('espaceSession', onEsb);
    return () => document.removeEventListener('espaceSession', onEsb);
  }, [bump]);
  useEffect(() => {
    const id = window.setInterval(() => setLiveTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const go = (key) => navigate(getDashboardModuleHref(key));

  const scope = model?.scope;
  const rs = String(scope?.raisonSociale || '').trim();
  const siret = String(scope?.siretFormatted || '').trim();
  const stockSoc = String(scope?.codeInterne || '').trim();

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>📉</div>
          <div>
            <h2 style={S.headerTitle}>Statistiques</h2>
            <p style={S.headerSub}>
              Synthèses commerciales et fiscales, temps de connexion cumulé au HUB — périmètre société courante pour les
              courbes ; répartitions sur tout le compte.
            </p>
          </div>
        </div>
        <div style={S.actions}>
          <button type="button" style={S.btnOutline} onClick={bump}>
            🔄 Actualiser
          </button>
          <button type="button" style={S.btnPrimary} onClick={() => go('gestionCommerciale')}>
            Gestion commerciale
          </button>
        </div>
      </div>

      {sessionDur ? (
        <div style={{ ...S.card, marginBottom: 18, padding: '16px 18px' }}>
          <p
            style={{
              margin: 0,
              fontSize: 12,
              fontWeight: 700,
              color: '#64748b',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            Temps de connexion (cumul local)
          </p>
          <p style={{ ...S.hint, marginTop: 8, marginBottom: 14, fontSize: 12, lineHeight: 1.5 }}>
            Durées issues du bus de session (EspaceSessionBus), incluant la session en cours. Le total « dossiers »
            additionne chaque société ; « hors dossier » correspond au compartiment __HUB__ (avant ouverture d’un
            dossier, ou entre sessions).
          </p>
          {liveSession ? (
            <div
              style={{
                textAlign: 'center',
                padding: '16px 14px',
                marginBottom: 16,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #ecfdf5 0%, #e0e7ff 100%)',
                border: '1px solid #a5b4fc',
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 800,
                  color: '#4338ca',
                  textTransform: 'uppercase',
                  letterSpacing: '0.08em',
                }}
              >
                Compteur session en cours
              </div>
              <div
                style={{
                  fontSize: 36,
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                  letterSpacing: '0.04em',
                  color: '#0f172a',
                  marginTop: 8,
                  lineHeight: 1.15,
                }}
                aria-live="polite"
              >
                {liveSession.segmentMs > 0 ? formatElapsedClock(liveSession.segmentMs) : '—'}
              </div>
              <p style={{ ...S.hint, margin: '10px 0 0', fontSize: 12, lineHeight: 1.45 }}>
                {socCode
                  ? `Segment ouvert sur le dossier courant${rs ? ` (${rs})` : ''}.`
                  : 'Segment global HUB (__HUB__) : temps écoulé depuis la dernière ancre de session sans dossier société.'}
                {liveSession.segmentMs === 0
                  ? ' Aucun segment actif : ouvrez un dossier ou reconnectez-vous au HUB pour lancer le chrono.'
                  : ''}
              </p>
            </div>
          ) : null}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 160px), 1fr))',
              gap: 12,
              marginBottom: 16,
            }}
          >
            <div style={{ padding: 12, borderRadius: 10, background: '#f0fdfa', border: '1px solid #99f6e4' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#0f766e', textTransform: 'uppercase' }}>Total cumulé</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#134e4a', marginTop: 6 }}>
                {liveSession ? formatDurationMsFr(liveSession.grandTotalMs) : formatDurationMsFr(sessionDur.grandTotalMs)}
              </div>
            </div>
            <div style={{ padding: 12, borderRadius: 10, background: '#eef2ff', border: '1px solid #c7d2fe' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#4338ca', textTransform: 'uppercase' }}>
                Dossier courant (HUB)
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#312e81', marginTop: 6 }}>
                {socCode
                  ? liveSession
                    ? formatDurationMsFr(liveSession.currentMs)
                    : formatDurationMsFr(sessionDur.currentSocieteMs)
                  : '—'}
              </div>
            </div>
            <div style={{ padding: 12, borderRadius: 10, background: '#fff7ed', border: '1px solid #fed7aa' }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: '#c2410c', textTransform: 'uppercase' }}>
                Hors dossier (__HUB__)
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#7c2d12', marginTop: 6 }}>
                {liveSession ? formatDurationMsFr(liveSession.hubMs) : formatDurationMsFr(sessionDur.hubMs)}
              </div>
            </div>
          </div>
          {sessionDur.societesRows?.length ? (
            <div style={{ border: '1px solid var(--border-color,#e2e8f0)', borderRadius: 10, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr style={{ background: '#f8fafc', textAlign: 'left' }}>
                    <th style={{ padding: '10px 12px', color: '#64748b', fontWeight: 700 }}>Société</th>
                    <th style={{ padding: '10px 12px', color: '#64748b', fontWeight: 700, whiteSpace: 'nowrap' }}>
                      Cumul
                    </th>
                    <th style={{ padding: '10px 12px', color: '#64748b', fontWeight: 700 }}>Répartition</th>
                  </tr>
                </thead>
                <tbody>
                  {(liveSession?.rowLive || sessionDur.societesRows).map((row) => {
                    const maxBar = liveSession?.maxSocieteDurMs ?? 1;
                    const pct = Math.min(100, Math.round((row.cumulMs / maxBar) * 100));
                    const active = socCode && row.codeInterne === socCode;
                    return (
                      <tr
                        key={row.codeInterne}
                        style={{
                          borderTop: '1px solid #e2e8f0',
                          background: active ? '#f0fdf4' : undefined,
                        }}
                      >
                        <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0f172a' }}>{row.label}</td>
                        <td style={{ padding: '10px 12px', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                          {formatDurationMsFr(row.cumulMs)}
                        </td>
                        <td style={{ padding: '8px 12px', minWidth: 120 }}>
                          <div style={{ height: 8, borderRadius: 6, background: '#f1f5f9', overflow: 'hidden' }}>
                            <div
                              style={{
                                width: `${Math.max(pct, row.cumulMs > 0 ? 4 : 0)}%`,
                                height: '100%',
                                background: active ? '#16a34a' : '#0d9488',
                                borderRadius: 6,
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ ...S.hint, margin: 0, fontSize: 13 }}>
              Aucune société liée au compte pour afficher le détail par dossier. Le cumul « hors dossier » peut
              néanmoins augmenter après connexion.
            </p>
          )}
        </div>
      ) : null}

      {!currentSociete ? (
        <div style={{ ...S.card, marginBottom: 18, padding: '20px 18px' }}>
          <p style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Sélectionnez une société dans le HUB</p>
          <p style={{ ...S.hint, margin: '10px 0 0', fontSize: 13, lineHeight: 1.55 }}>
            Les graphiques d’évolution et le bloc « périmètre société » s’affichent lorsqu’un dossier est ouvert. Les
            répartitions ci-dessous portent sur l’ensemble des sociétés du compte.
          </p>
        </div>
      ) : (
        <>
          <div style={{ ...S.card, marginBottom: 18, padding: '16px 18px' }}>
            <p style={{ margin: 0, fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Périmètre société (affichage)
            </p>
            <p style={{ margin: '8px 0 0', fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
              {rs || '—'}
              {siret ? (
                <>
                  {' '}
                  · SIRET {siret}
                </>
              ) : null}
            </p>
            {stockSoc && looksLikeTechnicalSocieteCode(stockSoc) ? (
              <p style={{ ...S.hint, marginTop: 8, marginBottom: 0, fontSize: 12, color: '#94a3b8' }}>
                Référence interne (stockage), non utilisée comme nom d’affiché :{' '}
                <span style={{ fontFamily: 'ui-monospace, monospace' }}>{stockSoc}</span>
              </p>
            ) : stockSoc ? (
              <p style={{ ...S.hint, marginTop: 8, marginBottom: 0, fontSize: 12, color: '#94a3b8' }}>
                Code dossier : <span style={{ fontFamily: 'ui-monospace, monospace' }}>{stockSoc}</span>
              </p>
            ) : null}
            <p style={{ margin: '14px 0 0', fontSize: 13, color: '#475569', lineHeight: 1.55 }}>
              <strong>Exercice actif :</strong>{' '}
              {activeExercice ? (
                <>
                  {formatExerciceTitleForUi(activeExercice)}
                  {' · '}
                  <span style={{ fontWeight: 600 }}>{statutExerciceLabel(activeExercice)}</span>
                </>
              ) : (
                '—'
              )}
            </p>
          </div>

          <p style={{ ...S.hint, marginTop: 0, marginBottom: 14, fontSize: 13 }}>
            Sociétés suivies sur ce compte : <strong>{model?.societesInAccount ?? 0}</strong>. Les graphiques d’évolution
            portent sur la société ouverte dans le HUB, exercice par exercice (tri chronologique par date de fin).
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))',
              gap: 14,
              marginBottom: 18,
            }}
          >
            <EvolutionBars
              title="Évolution — dossiers réseau (établissements)"
              rows={evolutionRows}
              field="dossiersReseau"
              color="#0d9488"
              hint="Nombre d’unités (siège + établissements) issu du hub juridique / réseau."
            />
            <EvolutionBars
              title="Évolution — factures (Gestion commerciale)"
              rows={evolutionRows}
              field="factures"
              color="#6366f1"
              hint="Comptage des factures enregistrées par clé d’exercice (stockage local)."
            />
            <EvolutionBars
              title="Évolution — devis"
              rows={evolutionRows}
              field="devis"
              color="#f97316"
            />
            <EvolutionBars
              title="Évolution — articles"
              rows={evolutionRows}
              field="articles"
              color="#a855f7"
            />
          </div>
        </>
      )}

      <h3 style={{ ...S.sectionTitle, marginTop: 8 }}>Répartitions (toutes les sociétés du compte)</h3>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
          gap: 14,
          marginBottom: 22,
        }}
      >
        <DistributionList title="Forme juridique (exercice actif par société)" rows={model?.repartitionFormeJuridique || []} accent="#0d9488" />
        <DistributionList title="Type d’imposition (chaque exercice)" rows={model?.repartitionTypeImpot || []} accent="#6366f1" />
        <DistributionList title="État des factures (toutes périodes / exercices)" rows={model?.repartitionStatutFactures || []} accent="#ea580c" />
      </div>

      {currentSociete ? (
        <EvolutionBars
          title="Avoirs par exercice"
          rows={evolutionRows}
          field="avoirs"
          color="#64748b"
          hint="Nombre d’avoirs enregistrés dans Gestion commerciale, par clé d’exercice."
        />
      ) : null}
    </div>
  );
}
