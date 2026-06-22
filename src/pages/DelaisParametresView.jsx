/**
 * Délais & paramètres — édition de appDelaisParametres (aligné delais-parametres.js).
 */
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { DELAIS_DEFAULTS } from '../lib/delaisParametresDefaults';
import { loadAppDelaisMerged, saveAppDelais, resetAppDelais, sectionForDelaisKey } from '../lib/appDelaisStorage';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { hubConfirm } from '../lib/hubDialog.js';

export default function DelaisParametresView() {
  const navigate = useNavigate();
  const [vals, setVals] = useState(() => loadAppDelaisMerged());
  const [search, setSearch] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setVals(loadAppDelaisMerged());
  }, [tick]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const onExt = () => refresh();
    window.addEventListener('storage', onExt);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onExt);
    window.addEventListener('finaxis:delaisChanged', onExt);
    return () => {
      window.removeEventListener('storage', onExt);
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onExt);
      window.removeEventListener('finaxis:delaisChanged', onExt);
    };
  }, [refresh]);

  const grouped = useMemo(() => {
    const map = new Map();
    Object.keys(DELAIS_DEFAULTS).forEach((k) => {
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!k.toLowerCase().includes(q) && !sectionForDelaisKey(k).toLowerCase().includes(q)) return;
      }
      const sec = sectionForDelaisKey(k);
      if (!map.has(sec)) map.set(sec, []);
      map.get(sec).push(k);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'fr'));
  }, [search]);

  const updateKey = (key, strVal) => {
    const v = strVal.trim();
    const num = v === '' ? DELAIS_DEFAULTS[key] : parseInt(v, 10);
    const next = {
      ...vals,
      [key]: Number.isNaN(num) ? DELAIS_DEFAULTS[key] : num,
    };
    setVals(next);
    saveAppDelais(next);
  };

  const onReset = async () => {
    if (
      !(await hubConfirm({
        title: 'Réinitialiser les délais',
        body: 'Réinitialiser tous les délais aux valeurs par défaut ?',
        danger: true,
      }))
    ) {
      return;
    }
    resetAppDelais();
    setVals({ ...DELAIS_DEFAULTS });
    refresh();
  };

  const headerIcon = headerIconGradient('#0ea5e9', '#6366f1');

  return (
    <div className="native-view-modern" style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            ⏱️
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <h1 style={NV.headerTitle}>Délais &amp; paramètres</h1>
            <p style={NV.headerSub}>
              Temporisations globales (toasts, auto-save, navigation, etc.). Les valeurs sont stockées sous{' '}
              <code style={{ fontSize: 12 }}>appDelaisParametres</code>.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => navigate('/dashboard/parametres')}>
              ← Paramètres
            </button>
            <button type="button" className="btn btn-outline btn-sm" style={{ color: '#b91c1c' }} onClick={onReset}>
              Réinitialiser
            </button>
          </div>
        </div>
      </header>

      <div className="card view-card-harmonized" style={{ padding: 16, marginBottom: 16 }}>
        <input
          type="search"
          className="form-input"
          placeholder="Rechercher une clé ou une section…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ maxWidth: 420 }}
        />
      </div>

      {grouped.map(([section, keys]) => (
        <div key={section} className="card view-card-harmonized" style={{ padding: 18, marginBottom: 16 }}>
          <h3 style={{ margin: '0 0 14px', fontSize: 17, color: 'var(--primary-color)' }}>{section}</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(260px,1fr))', gap: 14 }}>
            {keys.sort().map((key) => (
              <label key={key} style={{ fontSize: 12, fontWeight: 600 }}>
                <span style={{ display: 'block', marginBottom: 6, lineHeight: 1.35 }}>{key}</span>
                <input
                  type="number"
                  className="form-input"
                  min={0}
                  step={1}
                  value={vals[key] ?? DELAIS_DEFAULTS[key] ?? 0}
                  onChange={(e) => updateKey(key, e.target.value)}
                  style={{ width: '100%' }}
                />
                <span style={{ fontWeight: 400, color: 'var(--text-secondary)', fontSize: 11 }}>
                  défaut : {DELAIS_DEFAULTS[key]}
                </span>
              </label>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
