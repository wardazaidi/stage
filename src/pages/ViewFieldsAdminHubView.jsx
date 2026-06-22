/**
 * Gestion / configuration des champs — édition JSON de finaxis_view_fields_config (super-admin, aligné ViewFieldsManager).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { dispatchFinaxisDataSaved, refreshLegacyAdministratorSnapshot } from '../lib/societeHubSync';
import { toast } from '../lib/toastService';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';

const VIEW_FIELDS_KEY = 'finaxis_view_fields_config';

export default function ViewFieldsAdminHubView({ variant = 'gestion' }) {
  const { user } = useAuth();
  const [text, setText] = useState('{}');
  const [tick, setTick] = useState(0);
  const textRef = useRef('{}');

  const isSuper = user?.role === 'super-admin';

  textRef.current = text;

  useEffect(() => {
    if (!isSuper) return;
    try {
      const raw = localStorage.getItem(VIEW_FIELDS_KEY);
      if (!raw || raw.trim() === '') {
        setText('{}');
        return;
      }
      const obj = JSON.parse(raw);
      setText(JSON.stringify(obj, null, 2));
    } catch {
      setText('{}');
    }
  }, [isSuper, tick]);

  const persistViewFields = useCallback(async () => {
    try {
      const obj = JSON.parse(textRef.current);
      if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
        toast.error('La racine doit être un objet JSON.');
        return false;
      }
      localStorage.setItem(VIEW_FIELDS_KEY, JSON.stringify(obj));
      dispatchFinaxisDataSaved();
      refreshLegacyAdministratorSnapshot();
      return true;
    } catch {
      toast.error('JSON invalide');
      return false;
    }
  }, []);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: isSuper,
    resetKey: tick,
    deps: [text, isSuper],
    onPersist: persistViewFields,
    delayMs: 1200,
  });

  const headerIcon = headerIconGradient('#8b5cf6', '#6366f1');
  const title = variant === 'configuration' ? 'Configuration des champs' : 'Gestion des champs';
  const sub =
    variant === 'configuration'
      ? 'Même stockage global que l’onglet « saisie » du legacy : personnalisation obligation / visibilité branchée sur SaveManager.'
      : 'Édition technique du référentiel global des champs (réservé super-admin).';

  if (!isSuper) {
    return (
      <div style={NV.page}>
        <header style={{ ...NV.header }}>
          <h1 style={NV.headerTitle}>{title}</h1>
          <p style={NV.headerSub}>Réservé au super-administrateur — comme la vue legacy ViewFieldsManager.</p>
        </header>
      </div>
    );
  }

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            📝
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 style={NV.headerTitle}>{title}</h1>
            <p style={NV.headerSub}>{sub}</p>
            <p style={{ marginTop: 8, fontSize: 12, color: 'var(--text-secondary)' }}>
              Clé localStorage : <code>{VIEW_FIELDS_KEY}</code> · saisie <strong>enregistrée automatiquement</strong>
            </p>
          </div>
          <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
        </div>
      </header>

      <div className="card view-card-harmonized" style={{ padding: 16 }}>
        <textarea
          className="form-input"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={{
            width: '100%',
            minHeight: 420,
            fontFamily: 'ui-monospace, monospace',
            fontSize: 12,
            lineHeight: 1.45,
          }}
        />
        <div style={{ display: 'flex', gap: 10, marginTop: 14, alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => {
              setTick((t) => t + 1);
              toast.success('Rechargé depuis le stockage');
            }}
          >
            Recharger
          </button>
        </div>
      </div>
    </div>
  );
}
