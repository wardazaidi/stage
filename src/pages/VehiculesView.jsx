import { useCallback, useEffect, useMemo, useState } from 'react';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceVehiculesHub,
  persistExerciceJuridiqueVehicules,
} from '../lib/storageKeys';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function formatDateFr(d) {
  if (!d) return '—';
  try {
    const x = new Date(String(d).split('T')[0] || d);
    if (Number.isNaN(x.getTime())) return String(d);
    return x.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (_) {
    return String(d);
  }
}

function dirigeantLabel(user) {
  if (!user) return 'Dirigeant / utilisateur';
  const n = [user.prenom, user.nom].filter(Boolean).join(' ').trim();
  return n || user.displayName || 'Dirigeant / utilisateur';
}

function blankVehicule(isDirigeant, associeCode) {
  return {
    codeInterne: '',
    immatriculation: '',
    marque: '',
    modele: '',
    typeVehicule: '',
    energieVehicule: '',
    dateAchatVehicule: '',
    kilometrageVehicule: 0,
    proprietaireVehicule: '',
    usageProPourcent: 0,
    puissanceFiscaleCV: 0,
    dateDebutRemboursementFraisKm: '',
    proprietaireAssocieCodeInterne: isDirigeant ? null : associeCode || null,
  };
}

const TYPES = ['', 'Voiture', 'Moto', 'Autre'];
const ENERGIES = ['', 'Essence', 'Diesel', 'Hybride', 'Électrique'];
const PROP_TYPES = ['', 'Personnel', 'Société', 'Location'];

const S = {
  ...NV,
  headerIcon: headerIconGradient('#06b6d4', '#0891b2'),
  btnPrimary: btnPrimaryGradient('#06b6d4', '#0891b2'),
  cardList: { display: 'flex', flexDirection: 'column', gap: 16 },
  vehCard: {
    ...NV.card,
    padding: '18px 20px',
    border: '1px solid rgba(6, 182, 212, 0.22)',
    background: 'linear-gradient(180deg, #ffffff 0%, #ecfeff 100%)',
  },
  grid2: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 200px), 1fr))',
    gap: 12,
  },
  grid3: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 160px), 1fr))',
    gap: 12,
  },
  banner: {
    marginBottom: 18,
    padding: '14px 18px',
    borderRadius: 14,
    background: 'linear-gradient(105deg, rgba(6,182,212,.12), rgba(255,255,255,.95))',
    border: '1px solid rgba(6, 182, 212, 0.28)',
    fontSize: 14,
    color: '#475569',
    lineHeight: 1.55,
  },
};

export default function VehiculesView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const [hubExSnapRev, setHubExSnapRev] = useState(0);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode, hubExSnapRev]);

  const activeId = hubSnap.activeId;

  const [vehicules, setVehicules] = useState([]);
  const [associesRef, setAssociesRef] = useState([]);
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setVehicules([]);
      setAssociesRef([]);
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    const snap = getExercicesHubSnapshot(user.id, socCode);
    const exId = snap.activeId;
    if (!exId) {
      setVehicules([]);
      setAssociesRef([]);
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const r = readExerciceVehiculesHub(user.id, socCode, exId);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setVehicules([]);
      setLoading(false);
      return;
    }
    const meta = r.exerciceSnapshot || null;
    setExerciceMeta(meta);
    setVehicules(Array.isArray(r.vehicules) ? r.vehicules : []);
    setAssociesRef(Array.isArray(r.associes) ? r.associes : []);
    setLoading(false);
  }, [user?.id, socCode]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  const persistVehiculesSilent = useCallback(async () => {
    if (!user?.id || !socCode) return false;
    const snap = getExercicesHubSnapshot(user.id, socCode);
    const exIdPersist = snap.activeId;
    if (!exIdPersist) return false;
    const r = persistExerciceJuridiqueVehicules(user.id, socCode, exIdPersist, vehicules);
    if (!r.success) {
      toast.error(r.error || 'Sauvegarde automatique impossible');
      return false;
    }
    return true;
  }, [user?.id, socCode, vehicules]);

  const { saveStatus, suppressReloadRef, presentation } = useDebouncedAutosave({
    enabled: Boolean(activeId && !loading),
    resetKey: activeId,
    deps: [vehicules, loading],
    onPersist: persistVehiculesSilent,
    delayMs: 850,
  });

  useEffect(() => {
    const bump = () => {
      if (suppressReloadRef.current) return;
      setHubExSnapRev((n) => n + 1);
      reload();
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    window.addEventListener('storage', bump);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
      window.removeEventListener('storage', bump);
    };
  }, [reload, suppressReloadRef]);

  const associeOptions = useMemo(
    () =>
      (associesRef || [])
        .filter((a) => a && a.codeInterne)
        .map((a) => ({
          code: String(a.codeInterne),
          label: `${[a.prenom, a.nom].filter(Boolean).join(' ').trim() || 'Associé'} (${a.typeAssocie === 'morale' ? (a.societeDenomination || 'Personne morale') : 'Physique'})`,
        })),
    [associesRef]
  );

  const updateAt = (idx, patch) => {
    setVehicules((prev) => {
      const next = prev.slice();
      const cur = next[idx];
      if (!cur) return prev;
      next[idx] = { ...cur, ...patch };
      return next;
    });
  };

  const removeAt = async (idx) => {
    if (
      !(await hubConfirm({
        title: 'Retirer le véhicule',
        body: 'Retirer ce véhicule du parc ?',
        danger: true,
      }))
    ) {
      return;
    }
    setVehicules((prev) => prev.filter((_, i) => i !== idx));
  };

  const addForDirigeant = () => {
    setVehicules((prev) => [...prev, blankVehicule(true)]);
  };

  const addForAssocie = () => {
    const first = associeOptions[0];
    if (!first) {
      toast.info('Ajoutez d’abord un associé dans la vue Associés.');
      navigate(getDashboardModuleHref('associes'));
      return;
    }
    setVehicules((prev) => [...prev, blankVehicule(false, first.code)]);
  };

  const ownerSelectValue = (v) =>
    v.proprietaireAssocieCodeInterne == null || v.proprietaireAssocieCodeInterne === ''
      ? '__DIR__'
      : String(v.proprietaireAssocieCodeInterne);

  const onOwnerChange = (idx, value) => {
    if (value === '__DIR__') {
      updateAt(idx, { proprietaireAssocieCodeInterne: null });
      return;
    }
    updateAt(idx, { proprietaireAssocieCodeInterne: value });
  };

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société pour gérer les véhicules.</p>
      </div>
    );
  }

  if (!activeId) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>🚗</div>
            <div>
              <h2 style={S.headerTitle}>Véhicules</h2>
              <p style={S.headerSub}>Aucun exercice actif — créez ou sélectionnez un exercice.</p>
            </div>
          </div>
          <div style={S.actions}>
            <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
              Exercices
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Chargement des véhicules…</p>
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>🚗</div>
          <div>
            <h2 style={S.headerTitle}>Véhicules</h2>
            <p style={S.headerSub}>
              {exerciceMeta?.codeExercice ? (
                <>
                  Exercice <strong>{exerciceMeta.codeExercice}</strong> · {formatDateFr(exerciceMeta.dateDebut)} →{' '}
                  {formatDateFr(exerciceMeta.dateFin)}
                  {' · '}
                  <span style={{ fontWeight: 700, color: '#0891b2' }}>{vehicules.length}</span> véhicule
                  {vehicules.length === 1 ? '' : 's'}
                </>
              ) : (
                'Parc et usage professionnel'
              )}
            </p>
          </div>
        </div>
        <div style={S.actions}>
          <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('associes'))}>
            Associés
          </button>
          <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('fraisKilometriques'))}>
            Frais km
          </button>
          <AutosaveStatusBadge
            label={presentation.label}
            color={presentation.color}
            saveStatus={saveStatus}
          />
        </div>
      </div>

      <div style={S.banner}>
        Les véhicules sont stockés dans le bloc juridique de l’exercice. Pour un associé, vous pouvez rattacher le véhicule
        ci-dessous ou activer « Utilise un véhicule ? » depuis la fiche{' '}
        <strong>Associés</strong> — les deux restent synchronisés à l’enregistrement.
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
        <button type="button" style={S.btnPrimary} onClick={addForDirigeant}>
          + Véhicule dirigeant
        </button>
        <button type="button" style={S.btnOutline} onClick={addForAssocie}>
          + Véhicule associé
        </button>
      </div>

      {vehicules.length === 0 ? (
        <div style={{ ...S.card, textAlign: 'center', padding: '36px 24px', color: '#64748b' }}>
          <div style={{ fontSize: 42, marginBottom: 12 }}>🚗</div>
          <p style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: '#0f172a' }}>Aucun véhicule déclaré</p>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, maxWidth: 520, marginLeft: 'auto', marginRight: 'auto' }}>
            Ajoutez un véhicule pour le dirigeant ou pour un associé, ou renseignez les champs véhicule depuis la vue{' '}
            <button type="button" style={{ ...S.btnOutline, padding: '4px 10px', fontSize: 13 }} onClick={() => navigate(getDashboardModuleHref('associes'))}>
              Associés
            </button>
            .
          </p>
        </div>
      ) : (
        <div style={S.cardList}>
          {vehicules.map((v, idx) => {
            const isDir =
              v.proprietaireAssocieCodeInterne == null || String(v.proprietaireAssocieCodeInterne).trim() === '';
            const ownerTitle = isDir ? dirigeantLabel(user) : 'Associé';
            const assocOpts = [...associeOptions];
            const curCode = v.proprietaireAssocieCodeInterne != null ? String(v.proprietaireAssocieCodeInterne) : '';
            if (curCode && !assocOpts.some((o) => o.code === curCode)) {
              assocOpts.push({ code: curCode, label: `Associé (réf. ${curCode.slice(0, 10)}…)` });
            }
            return (
              <div key={v.codeInterne || `idx-${idx}`} style={S.vehCard}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: 12,
                    marginBottom: 14,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>
                      Propriétaire
                    </div>
                    <div style={{ marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                      <select
                        style={{ ...S.select, minWidth: 220 }}
                        value={ownerSelectValue(v)}
                        onChange={(e) => onOwnerChange(idx, e.target.value)}
                      >
                        <option value="__DIR__">{dirigeantLabel(user)}</option>
                        {assocOpts.map((o) => (
                          <option key={o.code} value={o.code}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                      <span style={{ fontSize: 13, color: '#64748b' }}>{ownerTitle}</span>
                    </div>
                  </div>
                  <button type="button" style={{ ...S.btnOutline, color: '#b91c1c', borderColor: '#fecaca' }} onClick={() => removeAt(idx)}>
                    Supprimer
                  </button>
                </div>

                <div style={S.grid2}>
                  <div>
                    <label style={S.label}>Type</label>
                    <select
                      style={S.select}
                      value={v.typeVehicule || ''}
                      onChange={(e) => updateAt(idx, { typeVehicule: e.target.value })}
                    >
                      <option value="">Sélectionnez…</option>
                      {TYPES.filter(Boolean).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={S.label}>Mode de propriété</label>
                    <select
                      style={S.select}
                      value={v.proprietaireVehicule || ''}
                      onChange={(e) => updateAt(idx, { proprietaireVehicule: e.target.value })}
                    >
                      <option value="">Sélectionnez…</option>
                      {PROP_TYPES.filter(Boolean).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={S.label}>Usage professionnel (%)</label>
                    <input
                      type="number"
                      style={S.input}
                      min={0}
                      max={100}
                      value={v.usageProPourcent === 0 ? '' : v.usageProPourcent}
                      onChange={(e) =>
                        updateAt(idx, {
                          usageProPourcent: Math.min(100, Math.max(0, parseInt(e.target.value, 10) || 0)),
                        })
                      }
                    />
                  </div>
                </div>

                <div style={{ ...S.grid3, marginTop: 12 }}>
                  <div>
                    <label style={S.label}>Marque</label>
                    <input style={S.input} value={v.marque || ''} onChange={(e) => updateAt(idx, { marque: e.target.value })} />
                  </div>
                  <div>
                    <label style={S.label}>Modèle</label>
                    <input style={S.input} value={v.modele || ''} onChange={(e) => updateAt(idx, { modele: e.target.value })} />
                  </div>
                  <div>
                    <label style={S.label}>Immatriculation</label>
                    <input
                      style={S.input}
                      placeholder="AA-123-BB"
                      value={v.immatriculation || ''}
                      onChange={(e) => updateAt(idx, { immatriculation: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={S.label}>Puissance fiscale (CV)</label>
                    <input
                      type="number"
                      style={S.input}
                      min={0}
                      value={v.puissanceFiscaleCV === 0 ? '' : v.puissanceFiscaleCV}
                      onChange={(e) =>
                        updateAt(idx, { puissanceFiscaleCV: Math.max(0, parseInt(e.target.value, 10) || 0) })
                      }
                    />
                  </div>
                  <div>
                    <label style={S.label}>Énergie</label>
                    <select
                      style={S.select}
                      value={v.energieVehicule || ''}
                      onChange={(e) => updateAt(idx, { energieVehicule: e.target.value })}
                    >
                      <option value="">Sélectionnez…</option>
                      {ENERGIES.filter(Boolean).map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={S.label}>Date d’achat</label>
                    <input
                      type="date"
                      style={S.input}
                      value={v.dateAchatVehicule || ''}
                      onChange={(e) => updateAt(idx, { dateAchatVehicule: e.target.value })}
                    />
                  </div>
                  <div>
                    <label style={S.label}>Kilométrage</label>
                    <input
                      type="number"
                      style={S.input}
                      min={0}
                      value={v.kilometrageVehicule === 0 ? '' : v.kilometrageVehicule}
                      onChange={(e) =>
                        updateAt(idx, { kilometrageVehicule: Math.max(0, parseInt(e.target.value, 10) || 0) })
                      }
                    />
                  </div>
                </div>

                <div style={{ marginTop: 12 }}>
                  <label style={S.label}>Date début remboursement frais kilométriques</label>
                  <input
                    type="date"
                    style={{ ...S.input, maxWidth: 280 }}
                    value={v.dateDebutRemboursementFraisKm || ''}
                    onChange={(e) => updateAt(idx, { dateDebutRemboursementFraisKm: e.target.value })}
                  />
                  <p style={{ fontSize: 12, color: '#64748b', margin: '8px 0 0', maxWidth: 520, lineHeight: 1.45 }}>
                    Date <strong>libre</strong>, propre à ce véhicule et à cet exercice : elle ne suit pas la date de début
                    du dossier et n’est pas modifiée lorsque vous changez seulement l’exercice actif dans le bandeau.
                    Les trajets <strong>professionnels</strong> en frais kilométriques ne donnent pas lieu à indemnité
                    avant cette date pour le propriétaire du véhicule.
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
