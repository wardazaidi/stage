/**
 * Données incomplètes — synthèse des % de complétion par module (alignée sur initDonneesIncompletesView).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceJuridiqueHub,
  readExerciceJuridiqueAssocies,
  readExerciceEtablissementsHub,
  readExerciceParticipationsHub,
} from '../lib/storageKeys';
import { computeHubGlobalCompletionBreakdown } from '../lib/hubGlobalCompletion';
import {
  completenessAssocie,
  completenessEtablissement,
  completenessParticipation,
  averageCompleteness,
} from '../lib/donneesIncompletesCompleteness';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function colorFor(pct) {
  if (pct >= 100) return '#10b981';
  if (pct >= 75) return '#3b82f6';
  if (pct >= 50) return '#f59e0b';
  return '#ef4444';
}

export default function DonneesIncompletesView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);
  const [tick, setTick] = useState(0);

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

  const metrics = useMemo(() => {
    if (!user?.id || !socCode) {
      return { sections: [], total: 0, complete: false, socLabel: 'Société', error: 'Session ou société manquante' };
    }

    const hub = getExercicesHubSnapshot(user.id, socCode);
    const bd = computeHubGlobalCompletionBreakdown(user.id, socCode, hub);
    const activeId = bd.activeId;

    const jurR = readExerciceJuridiqueHub(user.id, socCode, activeId || '');
    const socialActive = jurR.success && String(jurR.core?.gestionSalaries || '').trim() === 'Oui';

    let sPct = 100;
    let socialEnabled = false;
    if (socialActive) {
      socialEnabled = true;
      if (bd.socSuccess && bd.socPct != null) {
        sPct = bd.socPct;
      } else {
        sPct = 0;
      }
    }

    const assocR = activeId ? readExerciceJuridiqueAssocies(user.id, socCode, activeId) : { success: false };
    const associesList = assocR.success ? assocR.associes || [] : [];
    const aPct =
      associesList.length > 0 ? averageCompleteness(associesList, completenessAssocie) : 0;

    const etabR = activeId ? readExerciceEtablissementsHub(user.id, socCode, activeId) : { success: false };
    const etabsList = etabR.success ? etabR.etablissements || [] : [];
    const ePct =
      etabsList.length > 0 ? averageCompleteness(etabsList, completenessEtablissement) : 0;

    const partR = activeId ? readExerciceParticipationsHub(user.id, socCode, activeId) : { success: false };
    const partsList = partR.success ? partR.participations || [] : [];
    const pPct =
      partsList.length > 0 ? averageCompleteness(partsList, completenessParticipation) : 0;

    const sections = [
      {
        view: 'juridique',
        title: 'Juridique',
        icon: '⚖️',
        pct: bd.jurPct ?? 0,
        enabled: Boolean(activeId),
        hint: activeId ? 'Informations légales' : 'Aucun exercice actif',
      },
      {
        view: 'social',
        title: 'Social',
        icon: '👷',
        pct: sPct,
        enabled: socialEnabled,
        hint: socialEnabled ? 'Données sociales' : 'Vue non activée (gestion salariés)',
      },
      {
        view: 'fiscal',
        title: 'Fiscal',
        icon: '💰',
        pct: bd.fisPct ?? 0,
        enabled: Boolean(activeId),
        hint: 'Données fiscales',
      },
      {
        view: 'associes',
        title: 'Associés',
        icon: '👥',
        pct: aPct,
        enabled: true,
        hint:
          associesList.length > 0
            ? `${associesList.length} associé(s)`
            : 'Aucun associé saisi',
      },
      {
        view: 'etablissements',
        title: 'Établissements',
        icon: '🏭',
        pct: ePct,
        enabled: true,
        hint:
          etabsList.length > 0
            ? `${etabsList.length} établissement(s)`
            : 'Aucun établissement saisi',
      },
      {
        view: 'participations',
        title: 'Participations',
        icon: '📌',
        pct: pPct,
        enabled: true,
        hint:
          partsList.length > 0
            ? `${partsList.length} participation(s)`
            : 'Aucune participation saisie',
      },
    ];

    const enabled = sections.filter((s) => s.enabled);
    const total = enabled.length
      ? Math.round(enabled.reduce((acc, s) => acc + s.pct, 0) / enabled.length)
      : 0;

    const socLabel =
      String(currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? '').trim()
      || 'Société courante';

    return {
      sections,
      total,
      complete: total >= 100,
      socLabel,
      error: null,
    };
  }, [user?.id, socCode, tick, currentSociete]);

  const headerIcon = headerIconGradient('#f59e0b', '#eab308');

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            ⚠️
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <h1 style={NV.headerTitle}>Données incomplètes</h1>
            <p style={NV.headerSub}>
              Suivi de la complétude par rubrique pour l&apos;exercice actif du dossier — même logique que le tableau
              de bord legacy.
            </p>
          </div>
        </div>
      </header>

      <div className="card view-card-harmonized" style={{ padding: 20 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <h3 style={{ margin: '0 0 6px', display: 'flex', alignItems: 'center', gap: 10 }}>
              <span>⚠️</span>
              <span>Synthèse</span>
            </h3>
            <p style={{ margin: '0 0 18px', color: 'var(--text-secondary)' }}>
              Vue de complétude pour <strong>{metrics.socLabel}</strong>.
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/dashboard/maSocieteModules')}>
            ⬅ Retour aux modules
          </button>
        </div>

        {metrics.error && (
          <p style={{ color: '#b91c1c', marginBottom: 12 }}>{metrics.error}</p>
        )}

        <div
          style={{
            marginBottom: 16,
            padding: 14,
            borderRadius: 10,
            background: metrics.complete ? 'rgba(16,185,129,.12)' : 'rgba(245,158,11,.12)',
            border: `1px solid ${metrics.complete ? 'rgba(16,185,129,.35)' : 'rgba(245,158,11,.35)'}`,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <strong style={{ color: 'var(--text-primary)' }}>
              {metrics.complete ? 'Toutes les rubriques suivies sont à 100 % (ou social désactivé).' : 'Des données restent à compléter'}
            </strong>
            <span style={{ fontSize: 13, fontWeight: 700, color: colorFor(metrics.total) }}>
              Moyenne pondérée modules actifs : {metrics.total}%
            </span>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(240px,1fr))', gap: 12 }}>
          {metrics.sections.map((s) => {
            const color = s.enabled ? colorFor(s.pct) : '#64748b';
            return (
              <div
                key={s.view}
                style={{
                  background: '#fff',
                  border: '1px solid var(--border-color)',
                  borderRadius: 12,
                  padding: 16,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span style={{ fontSize: 20 }}>{s.icon}</span>
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>{s.title}</div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{s.hint}</div>
                    </div>
                  </div>
                  <span style={{ fontWeight: 700, color }}>{s.enabled ? `${s.pct}%` : '—'}</span>
                </div>
                <div style={{ height: 8, background: '#e5e7eb', borderRadius: 99, margin: '12px 0', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${s.enabled ? s.pct : 0}%`, background: color }} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                  {s.enabled ? (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => navigate(`/dashboard/${s.view}`)}
                    >
                      Ouvrir
                    </button>
                  ) : (
                    <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/dashboard/parametres')}>
                      Activer
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
