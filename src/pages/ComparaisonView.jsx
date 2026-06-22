/**
 * Comparaison d'exercices — alignée sur exerciseComparison (sans panneau gestion / RESTAURATION).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { getExercicesHubSnapshot } from '../lib/storageKeys';
import {
  compareExercices,
  sortExercicesByDateFinDesc,
  findPreviousExercice,
  diffDisplayValue,
  formatCmpCurrency,
} from '../lib/exerciseComparisonEngine';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function fmtShort(iso) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString('fr-FR');
  } catch {
    return iso;
  }
}

function VariationCell({ variation }) {
  if (!variation) return <span style={{ color: 'var(--text-secondary)' }}>—</span>;
  if (variation.isNew) return <span style={{ color: '#10b981', fontWeight: 700 }}>Nouveau</span>;
  if (variation.isDeleted) return <span style={{ color: '#ef4444', fontWeight: 700 }}>Supprimé</span>;
  const color = variation.isIncrease ? '#10b981' : variation.isDecrease ? '#ef4444' : 'var(--text-secondary)';
  return <span style={{ color, fontWeight: 700 }}>{variation.label}</span>;
}

function DiffTable({ differences }) {
  if (!differences?.length) {
    return <p style={{ color: 'var(--text-secondary)', margin: 0 }}>Aucune différence</p>;
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
        <thead>
          <tr style={{ borderBottom: '2px solid var(--border-color)', background: 'var(--bg-light,#f8fafc)' }}>
            <th style={{ padding: 10, textAlign: 'left', fontSize: 12 }}>Champ</th>
            <th style={{ padding: 10, textAlign: 'right', fontSize: 12 }}>Comparé (liste B)</th>
            <th style={{ padding: 10, textAlign: 'right', fontSize: 12 }}>Référence (liste A)</th>
            <th style={{ padding: 10, textAlign: 'center', fontSize: 12 }}>Variation</th>
          </tr>
        </thead>
        <tbody>
          {differences.map((diff) => (
            <tr key={`${diff.field}-${diff.key}`} style={{ borderBottom: '1px solid var(--border-color)' }}>
              <td style={{ padding: 10, fontWeight: 600 }}>{diff.field}</td>
              <td style={{ padding: 10, textAlign: 'right', color: 'var(--text-secondary)' }}>
                {diffDisplayValue(diff, '1')}
              </td>
              <td style={{ padding: 10, textAlign: 'right', fontWeight: 600 }}>
                {diffDisplayValue(diff, '2')}
              </td>
              <td style={{ padding: 10, textAlign: 'center' }}>
                <VariationCell variation={diff.variation} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AssocBloc({ cmp }) {
  const v = cmp.variation;
  const vColor = v?.isIncrease ? '#10b981' : v?.isDecrease ? '#ef4444' : 'var(--text-primary)';
  return (
    <div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))', gap: 12, marginBottom: 20 }}>
        <div style={{ padding: 14, background: 'var(--bg-light,#f8fafc)', borderRadius: 10 }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Comparé (B)</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{cmp.count1}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>associé(s)</div>
        </div>
        <div style={{ padding: 14, background: 'var(--bg-light,#f8fafc)', borderRadius: 10 }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Référence (A)</div>
          <div style={{ fontSize: 22, fontWeight: 800 }}>{cmp.count2}</div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>associé(s)</div>
        </div>
        <div style={{ padding: 14, background: 'var(--bg-light,#f8fafc)', borderRadius: 10 }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Évolution</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: vColor }}>{v?.label ?? '—'}</div>
        </div>
      </div>

      {cmp.added.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <h5 style={{ color: '#059669', margin: '0 0 10px' }}>➕ Ajoutés ({cmp.added.length})</h5>
          <div style={{ display: 'grid', gap: 8 }}>
            {cmp.added.map((a, i) => (
              <div
                key={`add-${i}`}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderLeft: '4px solid #10b981',
                  background: 'linear-gradient(135deg,rgba(16,185,129,.06),rgba(5,150,105,.04))',
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  {[a.titre, a.prenom, a.nom].filter(Boolean).join(' ') || a.societeDenomination || '—'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  {a.nombreParts || 0} part(s) • {formatCmpCurrency(a.montantParts || 0)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {cmp.removed.length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <h5 style={{ color: '#dc2626', margin: '0 0 10px' }}>➖ Supprimés ({cmp.removed.length})</h5>
          <div style={{ display: 'grid', gap: 8 }}>
            {cmp.removed.map((a, i) => (
              <div
                key={`rm-${i}`}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderLeft: '4px solid #ef4444',
                  background: 'linear-gradient(135deg,rgba(239,68,68,.06),rgba(220,38,38,.04))',
                }}
              >
                <div style={{ fontWeight: 600 }}>
                  {[a.titre, a.prenom, a.nom].filter(Boolean).join(' ') || a.societeDenomination || '—'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  {a.nombreParts || 0} part(s) • {formatCmpCurrency(a.montantParts || 0)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {cmp.modified.length > 0 && (
        <div>
          <h5 style={{ color: '#d97706', margin: '0 0 10px' }}>✏️ Modifiés ({cmp.modified.length})</h5>
          <div style={{ display: 'grid', gap: 8 }}>
            {cmp.modified.map((m, i) => (
              <div
                key={`mod-${i}`}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  borderLeft: '4px solid #f59e0b',
                  background: 'linear-gradient(135deg,rgba(245,158,11,.06),rgba(217,119,6,.04))',
                }}
              >
                <div style={{ fontWeight: 600, marginBottom: 6 }}>
                  {[m.associe?.titre, m.associe?.prenom, m.associe?.nom].filter(Boolean).join(' ')
                    || m.associe?.societeDenomination
                    || '—'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                  Parts : {m.oldParts || 0} → {m.newParts || 0}
                  <br />
                  Montant : {formatCmpCurrency(m.oldMontant || 0)} → {formatCmpCurrency(m.newMontant || 0)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function ComparaisonView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const [tick, setTick] = useState(0);
  const [idA, setIdA] = useState('');
  const [idB, setIdB] = useState('');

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

  const sorted = useMemo(() => {
    if (!user?.id || !socCode) return [];
    const hub = getExercicesHubSnapshot(user.id, socCode);
    return sortExercicesByDateFinDesc(hub.exercices || []);
  }, [user?.id, socCode, tick]);

  const activeId = useMemo(() => {
    if (!user?.id || !socCode) return null;
    return getExercicesHubSnapshot(user.id, socCode).activeId;
  }, [user?.id, socCode, tick]);

  useEffect(() => {
    if (sorted.length < 2) {
      setIdA('');
      setIdB('');
      return;
    }
    const prev = activeId ? findPreviousExercice(activeId, sorted) : null;
    setIdA((cur) =>
      cur && sorted.some((e) => e.id === cur)
        ? cur
        : prev?.id || sorted[1]?.id || sorted[0]?.id || ''
    );
    setIdB((cur) =>
      cur && sorted.some((e) => e.id === cur) ? cur : activeId || sorted[0]?.id || ''
    );
  }, [sorted, activeId]);

  const exA = sorted.find((e) => e.id === idA);
  const exB = sorted.find((e) => e.id === idB);

  /** Aligné sur exerciseComparison.updateComparison : compare(exerciceN1, exerciceN) → ici (B, A). */
  const comparison = useMemo(() => {
    if (!exB || !exA || idA === idB) return null;
    return compareExercices(exB, exA);
  }, [exA, exB, idA, idB]);

  const totalDifferences = comparison
    ? comparison.juridique.total
      + comparison.social.total
      + comparison.fiscal.total
      + (comparison.associes.total > 0 ? 1 : 0)
    : 0;

  const selectPreviousPair = () => {
    if (!idB && activeId) {
      const p = findPreviousExercice(activeId, sorted);
      if (p) {
        setIdA(p.id);
        setIdB(activeId);
      }
      return;
    }
    if (idB) {
      const p = findPreviousExercice(idB, sorted);
      if (p) setIdA(p.id);
    }
  };

  const swap = () => {
    const t = idA;
    setIdA(idB);
    setIdB(t);
  };

  const activeVsPrev = () => {
    if (!activeId) return;
    const p = findPreviousExercice(activeId, sorted);
    if (p) {
      setIdA(p.id);
      setIdB(activeId);
    }
  };

  const headerIcon = headerIconGradient('#6366f1', '#8b5cf6');

  let exercice1IsNewer = false;
  if (comparison) {
    exercice1IsNewer = new Date(comparison.exercice1.dateFin) > new Date(comparison.exercice2.dateFin);
  }

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            📊
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={NV.headerTitle}>Comparaison d&apos;exercices</h1>
            <p style={NV.headerSub}>
              Analyse des écarts juridique, social, fiscal et associés entre deux exercices du dossier courant.
              La logique de diff est la même que{' '}
              <code style={{ fontSize: 12 }}>exerciseComparison.compareExercices</code>.
            </p>
          </div>
        </div>
      </header>

      <div
        className="card view-card-harmonized"
        style={{
          padding: 20,
          marginBottom: 18,
          borderTop: '4px solid rgba(99,102,241,.55)',
          background: 'linear-gradient(135deg,rgba(99,102,241,.08),rgba(139,92,246,.06))',
        }}
      >
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
          Pour copier ou fusionner des données entre exercices, utilisez{' '}
          <button type="button" className="btn btn-link btn-sm" style={{ padding: 0 }} onClick={() => navigate('/dashboard/exercices?tab=donnees')}>
            Données exercices
          </button>{' '}
          (panneau métier dans le legacy).
        </p>
      </div>

      {!user?.id || !socCode ? (
        <div className="card view-card-harmonized" style={{ padding: 24 }}>
          Connectez-vous et sélectionnez une société pour comparer les exercices.
        </div>
      ) : sorted.length < 2 ? (
        <div className="card view-card-harmonized" style={{ padding: 40, textAlign: 'center' }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>📊</div>
          <h3 style={{ margin: '0 0 10px' }}>Pas assez d&apos;exercices</h3>
          <p style={{ color: 'var(--text-secondary)', marginBottom: 18 }}>
            Au moins deux exercices sont nécessaires pour une comparaison.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => navigate('/dashboard/exercices')}>
            Gérer les exercices
          </button>
        </div>
      ) : (
        <>
          <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(260px,1fr))', gap: 16 }}>
              <label style={{ fontWeight: 600, fontSize: 13 }}>
                Exercice référence (N-1 / ancien)
                <select
                  className="form-input"
                  style={{ marginTop: 8, width: '100%' }}
                  value={idA}
                  onChange={(e) => setIdA(e.target.value)}
                >
                  <option value="">—</option>
                  {sorted.map((ex) => (
                    <option key={ex.id} value={ex.id}>
                      {ex.codeExercice || ex.id} ({fmtShort(ex.dateDebut)} → {fmtShort(ex.dateFin)})
                      {ex.statut === 'cloture' ? ' [Clôturé]' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ fontWeight: 600, fontSize: 13 }}>
                Exercice comparé (N / récent)
                <select
                  className="form-input"
                  style={{ marginTop: 8, width: '100%' }}
                  value={idB}
                  onChange={(e) => setIdB(e.target.value)}
                >
                  <option value="">—</option>
                  {sorted.map((ex) => (
                    <option key={`b-${ex.id}`} value={ex.id}>
                      {ex.codeExercice || ex.id} ({fmtShort(ex.dateDebut)} → {fmtShort(ex.dateFin)})
                      {ex.statut === 'cloture' ? ' [Clôturé]' : ''}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={selectPreviousPair}>
                ⚡ N-1 automatique
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={swap}>
                🔄 Inverser
              </button>
              {activeId && sorted.length > 1 && (
                <button type="button" className="btn btn-outline btn-sm" onClick={activeVsPrev}>
                  📊 Actif vs précédent
                </button>
              )}
            </div>
          </div>

          {comparison && idA !== idB && (
            <>
              <div className="card view-card-harmonized" style={{ padding: 22, marginBottom: 18, borderTop: '4px solid #3b82f6' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 18 }}>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                      Exercice 1 {exercice1IsNewer ? '(plus récent)' : '(plus ancien)'}
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800 }}>{comparison.exercice1.code}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {fmtShort(comparison.exercice1.dateDebut)} — {fmtShort(comparison.exercice1.dateFin)}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 28 }}>
                    →
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                      Exercice 2 {!exercice1IsNewer ? '(plus récent)' : '(plus ancien)'}
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800 }}>{comparison.exercice2.code}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {fmtShort(comparison.exercice2.dateDebut)} — {fmtShort(comparison.exercice2.dateFin)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 11, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                      Écarts comptés
                    </div>
                    <div style={{ fontSize: 32, fontWeight: 800, color: '#f59e0b' }}>{totalDifferences}</div>
                  </div>
                </div>
              </div>

              {comparison.juridique.total > 0 && (
                <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, borderTop: '4px solid #6366f1' }}>
                  <h4 style={{ margin: '0 0 14px' }}>⚖️ Juridique ({comparison.juridique.total})</h4>
                  <DiffTable differences={comparison.juridique.differences} />
                </div>
              )}

              {comparison.social.total > 0 && (
                <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, borderTop: '4px solid #10b981' }}>
                  <h4 style={{ margin: '0 0 14px' }}>👷 Social ({comparison.social.total})</h4>
                  <DiffTable differences={comparison.social.differences} />
                </div>
              )}

              {comparison.fiscal.total > 0 && (
                <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, borderTop: '4px solid #f59e0b' }}>
                  <h4 style={{ margin: '0 0 14px' }}>💰 Fiscal ({comparison.fiscal.total})</h4>
                  <DiffTable differences={comparison.fiscal.differences} />
                </div>
              )}

              {comparison.associes.total > 0 && (
                <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, borderTop: '4px solid #8b5cf6' }}>
                  <h4 style={{ margin: '0 0 14px' }}>👥 Associés</h4>
                  <AssocBloc cmp={comparison.associes} />
                </div>
              )}

              {totalDifferences === 0 && (
                <div className="card view-card-harmonized" style={{ padding: 36, textAlign: 'center', borderTop: '4px solid #10b981' }}>
                  <div style={{ fontSize: 44, marginBottom: 10 }}>✅</div>
                  <h3 style={{ margin: '0 0 8px' }}>Aucune différence</h3>
                  <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                    Les deux exercices sont identiques sur les champs comparés.
                  </p>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
