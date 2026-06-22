/**
 * Titres personnalisés — fusion dans administrateur.customTitles (legacy SaveManager / menu).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { getAdminCustomTitles, setAdminCustomTitles } from '../lib/storageKeys';
import { toast } from '../lib/toastService';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';

const MODULE_ROWS = [
  { key: 'juridique', label: 'Informations juridiques' },
  { key: 'associes', label: 'Associés' },
  { key: 'social', label: 'Informations sociales' },
  { key: 'fiscal', label: 'Informations fiscales' },
  { key: 'comptabiliteGenerale', label: 'Comptabilité générale' },
  { key: 'vehicules', label: 'Véhicules' },
  { key: 'fraisKilometriques', label: 'Frais kilométriques' },
  { key: 'notesDeFrais', label: 'Notes de frais' },
  { key: 'gestionCommerciale', label: 'Gestion commerciale' },
  { key: 'maSocieteModules', label: 'Modules Ma Société' },
  { key: 'exercices', label: 'Exercices' },
  { key: 'messagerie', label: 'Messagerie' },
  { key: 'parametres', label: 'Paramètres' },
  { key: 'profile', label: 'Mon profil' },
  { key: 'administration', label: 'Administration' },
  { key: 'about', label: 'À propos' },
  { key: 'customTitles', label: 'Titres personnalisés (méta)' },
  { key: 'fieldsConfiguration', label: 'Configuration des champs' },
  { key: 'gestionChamps', label: 'Gestion des champs' },
];

export default function CustomTitlesHubView() {
  const { user } = useAuth();
  const [draft, setDraft] = useState({});
  const [tick, setTick] = useState(0);
  const draftRef = useRef({});

  const initial = useMemo(() => {
    if (!user?.id || user.type === 'compteEtablissement') return {};
    return getAdminCustomTitles(user.id);
  }, [user?.id, user?.type, tick]);

  useEffect(() => {
    setDraft(initial);
  }, [initial]);

  draftRef.current = draft;

  const persistTitles = useCallback(async () => {
    if (!user?.id || user.type === 'compteEtablissement') return false;
    const next = {};
    for (const row of MODULE_ROWS) {
      const trimmed = String(draftRef.current[row.key] ?? '').trim();
      if (trimmed) next[row.key] = trimmed;
    }
    const res = setAdminCustomTitles(user.id, next);
    if (!res.success) {
      toast.error(res.error || 'Erreur');
      return false;
    }
    setDraft(next);
    return true;
  }, [user?.id, user?.type]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: Boolean(user?.id && user.type !== 'compteEtablissement'),
    resetKey: tick,
    deps: [draft, user?.id, user?.type],
    onPersist: persistTitles,
    delayMs: 900,
  });

  const headerIcon = headerIconGradient('#f59e0b', '#d97706');

  if (!user?.id || user.type === 'compteEtablissement') {
    return (
      <div style={NV.page}>
        <header style={{ ...NV.header }}>
          <h1 style={NV.headerTitle}>Titres personnalisés</h1>
          <p style={NV.headerSub}>Accessible avec un compte administrateur.</p>
        </header>
      </div>
    );
  }

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            ✏️
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 style={NV.headerTitle}>Titres personnalisés</h1>
            <p style={NV.headerSub}>
              Surcharge des libellés de modules pour votre compte. Laissez vide pour utiliser le libellé par défaut du
              catalogue. Saisie <strong>enregistrée automatiquement</strong>.
            </p>
          </div>
          <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
        </div>
      </header>

      <div className="card view-card-harmonized" style={{ padding: 18 }}>
        <div style={{ display: 'grid', gap: 12 }}>
          {MODULE_ROWS.map((row) => (
            <div
              key={row.key}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(140px,220px) 1fr',
                gap: 12,
                alignItems: 'center',
              }}
            >
              <span style={{ fontWeight: 600, fontSize: 13 }}>{row.label}</span>
              <input
                className="form-input"
                placeholder={`Défaut (${row.key})`}
                value={draft[row.key] ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, [row.key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
