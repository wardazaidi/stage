import { useCallback, useEffect, useMemo, useState } from 'react';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceSocialHub,
  persistExerciceSocialHub,
} from '../lib/storageKeys';
import {
  STORAGE_VIEW_FIELDS_CONFIG,
  coerceFieldValueForPersist,
  formatChampLabel,
  getEffectiveSocialFieldMap,
  listCustomSocialDescriptors,
  valueToInputString,
} from '../lib/viewFieldsEffective';
import { toast } from '../lib/toastService';
import {
  LEGACY_SOCIAL_COMPLETION_KEYS,
  computeSocialCompletenessPercentAligned,
  socialCompletenessPercentFromRaw,
  legacyIsChampRempli,
} from '../lib/legacyAlignedCompletion';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

const SOCIAL_COMPLETUDE_KEYS = LEGACY_SOCIAL_COMPLETION_KEYS;

const LABELS = {
  numeroURSSAF: 'Numéro URSSAF',
  numeroSIRET: 'SIRET (établissement)',
  codeNAF: 'Code NAF',
  libelleNAF: 'Libellé NAF',
  conventionCollective: 'Convention collective',
  codeIDCC: 'Code IDCC',
  dateApplicationConvention: 'Date application convention',
  nombreSalaries: 'Nombre de salariés',
  nombreCDI: 'Nombre CDI',
  nombreCDD: 'Nombre CDD',
  nombreTempsPlein: 'Temps plein',
  nombreTempsPartiel: 'Temps partiel',
  nombreApprentis: 'Apprentis',
  nombreStagiaires: 'Stagiaires',
  effectifMoyen: 'Effectif moyen',
  masseSalarialeAnnuelle: 'Masse salariale annuelle',
  salaireMoyenBrut: 'Salaire moyen brut',
  chargesSociales: 'Charges sociales',
  tauxCharges: 'Taux charges (%)',
  caisseRetraite: 'Caisse retraite',
  numeroCaisseRetraite: 'N° caisse retraite',
  caissePrevoyance: 'Prévoyance',
  numeroPrevoyance: 'N° prévoyance',
  mutuelleSante: 'Mutuelle santé',
  numeroMutuelle: 'N° mutuelle',
  medecineduTravail: 'Médecine du travail',
  numeroMedecineTravail: 'N° médecine du travail',
  comiteEntreprise: 'Comité d’entreprise',
  deleguesSyndicaux: 'Délégués syndicaux',
  comiteSocieteEconomique: 'CSE',
  nombreRepresentants: 'Nombre de représentants',
  budgetFormation: 'Budget formation',
  nombreHeuresFormation: 'Heures formation',
  OPCO: 'OPCO',
  numeroOPCO: 'N° OPCO',
  documentUniqueEvaluation: 'Document unique d’évaluation (DUERP)',
  dateDerniereDUER: 'Date dernière DUERP',
  tauxAccidentTravail: 'Taux accident du travail',
  nombreAccidentsTravail: 'Nombre accidents du travail',
  numeroRisqueProfessionnel: 'N° risque professionnel',
  contratsAides: 'Contrats aidés',
  typeContratsAides: 'Type contrats aidés',
  aidesEmploi: 'Aides à l’emploi',
  creditImpotApprentissage: 'Crédit d’impôt apprentissage',
  dureeTravailHebdo: 'Durée travail hebdo',
  heuresSupplementaires: 'Heures supplémentaires',
  joursFeries: 'Jours fériés',
  joursCongesPayes: 'Jours congés payés',
  joursRTT: 'Jours RTT',
  inspectionTravail: 'Inspection du travail',
  adresseInspection: 'Adresse inspection',
  dateDernierControle: 'Date dernier contrôle',
  observationsControle: 'Observations contrôle',
  totalCotisationsPatronales: 'Total cotisations patronales',
  totalCotisationsSalariales: 'Total cotisations salariales',
  dateDeclarationDSN: 'Date déclaration DSN',
  periodiciteDeclaration: 'Périodicité déclaration',
  commentairesSocial: 'Commentaires',
  observationsSocial: 'Observations',
  particularites: 'Particularités',
};

const TEXTAREA_KEYS = new Set([
  'documentUniqueEvaluation',
  'adresseInspection',
  'observationsControle',
  'commentairesSocial',
  'observationsSocial',
  'particularites',
]);

const SOCIAL_GROUPS = [
  { title: 'Identifiants & NAF', keys: ['numeroURSSAF', 'numeroSIRET', 'codeNAF', 'libelleNAF'] },
  {
    title: 'Convention collective',
    keys: ['conventionCollective', 'codeIDCC', 'dateApplicationConvention'],
  },
  {
    title: 'Effectifs',
    keys: [
      'nombreSalaries',
      'nombreCDI',
      'nombreCDD',
      'nombreTempsPlein',
      'nombreTempsPartiel',
      'nombreApprentis',
      'nombreStagiaires',
      'effectifMoyen',
    ],
  },
  {
    title: 'Rémunération & charges',
    keys: ['masseSalarialeAnnuelle', 'salaireMoyenBrut', 'chargesSociales', 'tauxCharges'],
  },
  {
    title: 'Retraite, prévoyance, santé, médecine du travail',
    keys: [
      'caisseRetraite',
      'numeroCaisseRetraite',
      'caissePrevoyance',
      'numeroPrevoyance',
      'mutuelleSante',
      'numeroMutuelle',
      'medecineduTravail',
      'numeroMedecineTravail',
    ],
  },
  {
    title: 'Instances & formation',
    keys: [
      'comiteEntreprise',
      'deleguesSyndicaux',
      'comiteSocieteEconomique',
      'nombreRepresentants',
      'budgetFormation',
      'nombreHeuresFormation',
      'OPCO',
      'numeroOPCO',
    ],
  },
  {
    title: 'DUERP & sécurité',
    keys: [
      'documentUniqueEvaluation',
      'dateDerniereDUER',
      'tauxAccidentTravail',
      'nombreAccidentsTravail',
      'numeroRisqueProfessionnel',
    ],
  },
  {
    title: 'Aides & temps de travail',
    keys: [
      'contratsAides',
      'typeContratsAides',
      'aidesEmploi',
      'creditImpotApprentissage',
      'dureeTravailHebdo',
      'heuresSupplementaires',
      'joursFeries',
      'joursCongesPayes',
      'joursRTT',
    ],
  },
  {
    title: 'Inspection du travail',
    keys: [
      'inspectionTravail',
      'adresseInspection',
      'dateDernierControle',
      'observationsControle',
    ],
  },
  {
    title: 'Cotisations & DSN',
    keys: [
      'totalCotisationsPatronales',
      'totalCotisationsSalariales',
      'dateDeclarationDSN',
      'periodiciteDeclaration',
    ],
  },
  { title: 'Notes', keys: ['commentairesSocial', 'observationsSocial', 'particularites'] },
];

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne
      ?? s.code_interne
      ?? s.societeCodeInterne
      ?? s.societe_code_interne
      ?? ''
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

function emptySocial() {
  const o = {};
  for (const k of SOCIAL_COMPLETUDE_KEYS) o[k] = '';
  return o;
}

function mergeSocialFromStorage(raw) {
  const base = emptySocial();
  if (!raw || typeof raw !== 'object') return base;
  for (const k of SOCIAL_COMPLETUDE_KEYS) {
    const v = raw[k];
    if (v === undefined || v === null) base[k] = '';
    else base[k] = typeof v === 'number' ? String(v) : String(v);
  }
  return base;
}

function completenessPctSocial(draft) {
  return socialCompletenessPercentFromRaw(draft);
}

/** Pour le tableau de bord React : complétude sociale si gestion salariés = Oui, sinon null (hors périmètre). */
export function computeSocialCompletenessPercent(socialRaw, gestionSalaries) {
  return computeSocialCompletenessPercentAligned(socialRaw, gestionSalaries);
}

/** Synthèse par groupes (même découpage que la vue Social) pour un tableau de bord détaillé. */
export function getSocialCompletenessDashboardDetail(socialRaw, gestionSalaries) {
  const g = String(gestionSalaries || '').trim();
  if (g !== 'Oui') {
    return {
      applicable: false,
      gestionLabel: g || 'Non',
      pct: null,
      groups: [],
      filledTotal: 0,
      totalFields: SOCIAL_COMPLETUDE_KEYS.length,
    };
  }
  const draft = mergeSocialFromStorage(socialRaw);
  const pct = completenessPctSocial(draft);
  const groups = SOCIAL_GROUPS.map((sg) => {
    const items = sg.keys.map((k) => ({
      key: k,
      label: LABELS[k] || k,
      ok: legacyIsChampRempli(draft[k]),
    }));
    const filled = items.filter((i) => i.ok).length;
    const tot = items.length;
    return {
      title: sg.title,
      filled,
      total: tot,
      pct: tot ? Math.round((filled / tot) * 100) : 0,
      items,
    };
  });
  const filledTotal = SOCIAL_COMPLETUDE_KEYS.filter((k) => legacyIsChampRempli(draft[k])).length;
  return {
    applicable: true,
    gestionLabel: g,
    pct,
    groups,
    filledTotal,
    totalFields: SOCIAL_COMPLETUDE_KEYS.length,
  };
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#34d399', '#059669'),
  btnPrimary: btnPrimaryGradient('#10b981', '#047857'),
  blocked: {
    margin: '0 0 24px',
    padding: 28,
    borderRadius: 18,
    border: '1px solid rgba(252, 165, 165, 0.85)',
    background: 'linear-gradient(180deg, #fff5f5, #fef2f2)',
    maxWidth: 720,
    boxShadow: '0 12px 36px -28px rgba(220, 38, 38, 0.25)',
  },
  hintOrange: {
    margin: '0 0 24px',
    padding: 24,
    borderRadius: 18,
    background: 'linear-gradient(145deg, #fbbf24, #d97706)',
    color: '#fff',
    maxWidth: 720,
    boxShadow: '0 16px 40px -24px rgba(217, 119, 6, 0.45)',
  },
  hintMuted: NV.hintMuted,
};

export default function SocialView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;
  const [draft, setDraft] = useState(() => emptySocial());
  const [customValues, setCustomValues] = useState({});
  const [gestionSalaries, setGestionSalaries] = useState('');
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  const customDescriptors = listCustomSocialDescriptors(getEffectiveSocialFieldMap());

  const pct = useMemo(() => completenessPctSocial(draft), [draft]);

  const reload = useCallback(() => {
    if (!user?.id || !socCode || !activeId) {
      setDraft(emptySocial());
      setCustomValues({});
      setGestionSalaries('');
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    const r = readExerciceSocialHub(user.id, socCode, activeId);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setDraft(emptySocial());
      setCustomValues({});
      setLoading(false);
      return;
    }
    const raw = r.social && typeof r.social === 'object' ? r.social : {};
    setDraft(mergeSocialFromStorage(raw));
    const descs = listCustomSocialDescriptors(getEffectiveSocialFieldMap());
    const cv = {};
    for (const d of descs) {
      cv[d.modelKey] = valueToInputString(raw[d.modelKey], d.type, d.default);
    }
    setCustomValues(cv);
    setGestionSalaries(String(r.gestionSalaries || '').trim());
    setExerciceMeta(r.exerciceSnapshot || null);
    setLoading(false);
  }, [user?.id, socCode, activeId]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  const persistSocialSilent = useCallback(async () => {
    if (!user?.id || !socCode || !activeId) return false;
    if (gestionSalaries === 'Non' || !gestionSalaries) return false;
    const patch = { ...draft };
    for (const d of customDescriptors) {
      patch[d.modelKey] = coerceFieldValueForPersist(
        customValues[d.modelKey],
        d.type,
        d.default
      );
    }
    const r = persistExerciceSocialHub(user.id, socCode, activeId, patch);
    if (!r.success) {
      toast.error(r.error || 'Sauvegarde automatique impossible');
      return false;
    }
    return true;
  }, [user?.id, socCode, activeId, draft, customValues, customDescriptors, gestionSalaries]);

  const { saveStatus, suppressReloadRef, presentation } = useDebouncedAutosave({
    enabled: Boolean(activeId && gestionSalaries && gestionSalaries !== 'Non' && !loading),
    resetKey: activeId,
    deps: [draft, customValues, gestionSalaries, loading],
    onPersist: persistSocialSilent,
  });

  useEffect(() => {
    const bump = () => {
      if (suppressReloadRef.current) return;
      reload();
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, [reload, suppressReloadRef]);

  const setField = (key, value) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société pour accéder aux informations sociales.</p>
      </div>
    );
  }

  if (!activeId) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>👷</div>
            <div>
              <h2 style={S.headerTitle}>Informations sociales</h2>
              <p style={S.headerSub}>Aucun exercice actif.</p>
            </div>
          </div>
          <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/exercices')}>
            Retour aux exercices
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Chargement…</p>
      </div>
    );
  }

  if (gestionSalaries === 'Non') {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>👷</div>
            <div>
              <h2 style={S.headerTitle}>Informations sociales</h2>
              <p style={S.headerSub}>
                Cette rubrique est masquée tant que la gestion des salariés n’est pas activée pour la société courante.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
            <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/parametres')}>
              Paramètres
            </button>
            <button type="button" style={S.btnPrimary} onClick={() => navigate('/dashboard/juridique')}>
              Vue Juridique (gestion salariés)
            </button>
          </div>
        </div>
        <div style={S.blocked} role="region" aria-labelledby="social-section-blocked-title">
          <p
            id="social-section-blocked-title"
            style={{
              marginTop: 0,
              marginBottom: 14,
              fontWeight: 800,
              fontSize: 18,
              letterSpacing: '-0.02em',
              color: '#991b1b',
            }}
          >
            Section non accessible
          </p>
          <p style={{ margin: '0 0 18px', color: '#44403c', lineHeight: 1.65, fontSize: 15 }}>
            La rubrique « Informations sociales » n’est disponible que si la société emploie des salariés. Indiquez{' '}
            <strong>« Oui »</strong> pour la <strong>gestion des salariés</strong> dans les paramètres (vue{' '}
            <strong>Juridique</strong> ou <strong>Paramètres</strong>, selon votre parcours), puis revenez ici.
          </p>
          <ol
            style={{
              margin: '0 0 22px',
              paddingLeft: 22,
              color: '#57534e',
              lineHeight: 1.75,
              fontSize: 14,
            }}
          >
            <li>Ouvrez la <strong>vue Juridique</strong> ou les <strong>paramètres</strong> du dossier.</li>
            <li>
              Positionnez <strong>Gestion des salariés</strong> sur <strong>Oui</strong> si vous employez du personnel.
            </li>
            <li>Enregistrez vos modifications, puis revenez dans <strong>Social</strong>.</li>
          </ol>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <button type="button" style={S.btnPrimary} onClick={() => navigate('/dashboard/juridique')}>
              Vue Juridique (gestion salariés)
            </button>
            <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/parametres')}>
              Ouvrir les paramètres
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!gestionSalaries) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>👷</div>
            <div>
              <h2 style={S.headerTitle}>Informations sociales</h2>
              <p style={S.headerSub}>Choix requis.</p>
            </div>
          </div>
          <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/parametres')}>
            Paramètres
          </button>
        </div>
        <div style={S.hintOrange}>
          <p style={{ marginTop: 0, fontWeight: 700 }}>Information requise</p>
          <p style={{ opacity: 0.95, lineHeight: 1.6 }}>
            Indiquez si la société emploie des salariés (paramètres ou fiche juridique) avant de renseigner les
            informations RH.
          </p>
          <button
            type="button"
            style={{ ...S.btnOutline, marginTop: 12, borderColor: 'rgba(255,255,255,.6)', color: '#fff' }}
            onClick={() => navigate('/dashboard/juridique')}
          >
            Ouvrir Juridique
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>👷</div>
          <div>
            <h2 style={S.headerTitle}>Informations sociales</h2>
            <p style={S.headerSub}>
              {exerciceMeta?.codeExercice ? (
                <>
                  Exercice <strong>{exerciceMeta.codeExercice}</strong>
                  {' · '}
                  {formatDateFr(exerciceMeta.dateDebut)} → {formatDateFr(exerciceMeta.dateFin)}
                </>
              ) : (
                'Exercice actif'
              )}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/juridique')}>
            Juridique
          </button>
          <AutosaveStatusBadge
            label={presentation.label}
            color={presentation.color}
            saveStatus={saveStatus}
          />
        </div>
      </div>

      <div style={S.progressWrap}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: 13 }}>
          <span style={{ fontWeight: 600, color: '#334155' }}>Complétude (champs RH)</span>
          <span style={{ fontWeight: 700, color: pct >= 100 ? '#059669' : '#d97706' }}>{pct}%</span>
        </div>
        <div style={S.progressBar}>
          <div style={S.progressFill(pct)} />
        </div>
      </div>

      {SOCIAL_GROUPS.map((g) => (
        <section key={g.title} style={S.card}>
          <h3 style={S.sectionTitle}>{g.title}</h3>
          <div style={S.grid}>
            {g.keys.map((key) => (
              <div key={key}>
                <label htmlFor={`soc-${key}`} style={S.label}>
                  {LABELS[key] || key}
                </label>
                {TEXTAREA_KEYS.has(key) ? (
                  <textarea
                    id={`soc-${key}`}
                    style={S.textarea}
                    value={draft[key]}
                    onChange={(e) => setField(key, e.target.value)}
                  />
                ) : (
                  <input
                    id={`soc-${key}`}
                    type="text"
                    style={S.input}
                    value={draft[key]}
                    onChange={(e) => setField(key, e.target.value)}
                  />
                )}
              </div>
            ))}
          </div>
        </section>
      ))}

      {customDescriptors.length > 0 ? (
        <section style={S.customCard} aria-labelledby="social-custom-fields-title">
          <div style={S.customCardHead}>
            <div style={S.customIcon} aria-hidden>
              📋
            </div>
            <div>
              <h3 id="social-custom-fields-title" style={{ ...S.sectionTitle, margin: '0 0 4px' }}>
                Champs personnalisés
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Définis dans Gestion des champs (super-admin), comme dans la vue sociale legacy.
              </p>
            </div>
          </div>
          <div style={S.grid}>
            {customDescriptors.map((d) => (
              <div key={d.modelKey}>
                <label htmlFor={`social-custom-${d.modelKey}`} style={S.label}>
                  {formatChampLabel(d.modelKey)}
                </label>
                <input
                  id={`social-custom-${d.modelKey}`}
                  type={d.type === 'number' || d.type === 'float' ? 'number' : 'text'}
                  step={d.type === 'float' ? '0.01' : undefined}
                  style={S.input}
                  placeholder={d.placeholder || undefined}
                  value={customValues[d.modelKey] ?? ''}
                  onChange={(e) =>
                    setCustomValues((prev) => ({
                      ...prev,
                      [d.modelKey]: e.target.value,
                    }))
                  }
                />
                {d.hint ? <p style={S.hintMuted}>💡 {d.hint}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
