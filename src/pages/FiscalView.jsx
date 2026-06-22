import { useCallback, useEffect, useMemo, useState } from 'react';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceFiscalHub,
  persistExerciceFiscalHub,
} from '../lib/storageKeys';
import {
  STORAGE_VIEW_FIELDS_CONFIG,
  coerceFieldValueForPersist,
  formatChampLabel,
  getEffectiveFiscalFieldMap,
  listCustomFiscalDescriptors,
  valueToInputString,
} from '../lib/viewFieldsEffective';
import { toast } from '../lib/toastService';
import {
  ASSIETTE_TVA_OPTIONS,
  applyRegimeTvaToAssiette,
  assietteTvaRequiredForRegime,
  isRegimeTvaFranchise,
} from '../lib/comptabilite/fiscalTvaAssiette.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

function calculerNumeroTVAFromSiret(siret) {
  if (!siret || typeof siret !== 'string') return '';
  const digits = siret.replace(/\D/g, '');
  if (digits.length < 9) return '';
  const siren = digits.substring(0, 9);
  const sirenNum = parseInt(siren, 10);
  if (Number.isNaN(sirenNum)) return '';
  const cle = (12 + 3 * sirenNum) % 97;
  const cleStr = (cle < 10 ? '0' : '') + String(cle);
  return `FR${cleStr}${siren}`;
}

function isChampRempli(c) {
  if (c === undefined || c === null) return false;
  if (typeof c === 'number') return true;
  if (typeof c === 'boolean') return true;
  if (typeof c === 'string') return String(c).trim() !== '';
  return false;
}

function completenessPctFiscal(f) {
  if (!f) return 0;
  const champs = [
    f.regimeFiscal,
    f.typeImpot,
    f.categorieRevenu,
    f.regimeTVA,
    ...(assietteTvaRequiredForRegime(f.regimeTVA) ? [f.assietteTVA] : []),
    f.numeroTVA,
    f.jourDepotTVA,
    f.centreImpots,
    f.commentaireFiscal,
    f.observationsFiscal,
  ];
  const remplis = champs.filter((c) => isChampRempli(c)).length;
  return champs.length ? Math.round((remplis / champs.length) * 100) : 0;
}

function jourDepotTVAOptions() {
  const opts = [];
  for (let j = 1; j <= 31; j += 1) {
    opts.push({ value: String(j), label: `${j} du mois` });
  }
  opts.push({ value: 'Fin de mois', label: 'Fin de mois' });
  opts.push({ value: 'Variable', label: 'Variable selon échéance' });
  return opts;
}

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

const emptyFiscal = () => ({
  numeroTVA: '',
  regimeFiscal: '',
  typeImpot: '',
  categorieRevenu: '',
  regimeTVA: '',
  assietteTVA: '',
  jourDepotTVA: '',
  centreImpots: '',
  commentaireFiscal: '',
  observationsFiscal: '',
});

const REGIMES_FISCAUX = [
  ['', 'Sélectionnez…'],
  ['Auto-entrepreneur', 'Auto-entrepreneur'],
  ['Déclaration Contrôlée', 'Déclaration Contrôlée'],
  ['Micro BA', 'Micro BA (Bénéfices Agricoles)'],
  ['Réel Normal', 'Réel Normal'],
  ['Réel Simplifié', 'Réel Simplifié'],
];

const TYPES_IMPOT = [
  ['', 'Sélectionnez…'],
  ['IS', 'IS — Impôt sur les sociétés'],
  ['IR', 'IR — Impôt sur le revenu'],
];

const CATEGORIES_REVENU = [
  ['', 'Sélectionnez…'],
  ['Association', 'Association'],
  ['BA', 'BA — Bénéfices agricoles'],
  ['BIC', 'BIC — Bénéfices industriels et commerciaux'],
  ['BNC', 'BNC — Bénéfices non commerciaux'],
  ['RFONC', 'RFONC — Revenus fonciers'],
];

const REGIMES_TVA = [
  ['', 'Sélectionnez…'],
  ['Réel Mensuel', 'Réel mensuel'],
  ['Réel Trimestriel', 'Réel trimestriel'],
  ['Réel par Exercice', 'Réel par exercice (annuel)'],
  ['Franchise', 'Franchise en base (exonéré)'],
];

const S = {
  ...NV,
  headerIcon: headerIconGradient('#f59e0b', '#d97706'),
  btnPrimary: btnPrimaryGradient('#eab308', '#ca8a04'),
};

const JOUR_OPTIONS = jourDepotTVAOptions();

export default function FiscalView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;
  const [draft, setDraft] = useState(() => emptyFiscal());
  const [customValues, setCustomValues] = useState({});
  const [siretHint, setSiretHint] = useState('');
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  const customDescriptors = listCustomFiscalDescriptors(getEffectiveFiscalFieldMap());

  const pct = useMemo(() => completenessPctFiscal(draft), [draft]);

  const reload = useCallback(() => {
    if (!user?.id || !socCode || !activeId) {
      setDraft(emptyFiscal());
      setCustomValues({});
      setSiretHint('');
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    const r = readExerciceFiscalHub(user.id, socCode, activeId);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setDraft(emptyFiscal());
      setCustomValues({});
      setLoading(false);
      return;
    }
    const raw = r.fiscal && typeof r.fiscal === 'object' ? r.fiscal : {};
    const base = emptyFiscal();
    for (const k of Object.keys(base)) {
      const v = raw[k];
      base[k] = v === undefined || v === null ? '' : String(v);
    }
    base.assietteTVA = applyRegimeTvaToAssiette(base.regimeTVA, base.assietteTVA);
    setDraft(base);
    const descs = listCustomFiscalDescriptors(getEffectiveFiscalFieldMap());
    const customVals = {};
    for (const d of descs) {
      customVals[d.modelKey] = valueToInputString(raw[d.modelKey], d.type, d.default);
    }
    setCustomValues(customVals);
    setSiretHint(r.siretPrincipal || '');
    setExerciceMeta(r.exerciceSnapshot || null);
    setLoading(false);
  }, [user?.id, socCode, activeId]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  const persistFiscalSilent = useCallback(async () => {
    if (!user?.id || !socCode || !activeId) return false;
    const patch = { ...draft };
    for (const d of customDescriptors) {
      patch[d.modelKey] = coerceFieldValueForPersist(
        customValues[d.modelKey],
        d.type,
        d.default
      );
    }
    const r = persistExerciceFiscalHub(user.id, socCode, activeId, patch);
    if (!r.success) {
      toast.error(r.error || 'Sauvegarde automatique impossible');
      return false;
    }
    return true;
  }, [user?.id, socCode, activeId, draft, customValues, customDescriptors]);

  const { saveStatus, suppressReloadRef, presentation } = useDebouncedAutosave({
    enabled: Boolean(activeId && !loading),
    resetKey: activeId,
    deps: [draft, customValues, loading],
    onPersist: persistFiscalSilent,
  });

  useEffect(() => {
    const bump = () => {
      if (suppressReloadRef.current) return;
      reload();
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, [reload, suppressReloadRef]);

  useEffect(() => {
    const bump = () => reload();
    window.addEventListener('finaxis:viewFieldsConfigChanged', bump);
    const onStorage = (e) => {
      if (e.key === STORAGE_VIEW_FIELDS_CONFIG) reload();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('finaxis:viewFieldsConfigChanged', bump);
      window.removeEventListener('storage', onStorage);
    };
  }, [reload]);

  const tvaPropose = useMemo(() => calculerNumeroTVAFromSiret(siretHint), [siretHint]);

  const applyTvaFromSiret = () => {
    const v = calculerNumeroTVAFromSiret(siretHint);
    if (!v) {
      toast.error('SIRET insuffisant pour calculer la TVA (9 chiffres minimum).');
      return;
    }
    setDraft((prev) => ({ ...prev, numeroTVA: v }));
    toast.success('Numéro TVA proposé à partir du SIRET.');
  };

  const validate = () => {
    if (!String(draft.regimeFiscal || '').trim()) {
      toast.error('Le régime fiscal est obligatoire.');
      return false;
    }
    if (!String(draft.typeImpot || '').trim()) {
      toast.error('Le type d’impôt est obligatoire.');
      return false;
    }
    if (!String(draft.categorieRevenu || '').trim()) {
      toast.error('La catégorie de revenu est obligatoire.');
      return false;
    }
    if (!String(draft.regimeTVA || '').trim()) {
      toast.error('Le régime TVA est obligatoire.');
      return false;
    }
    if (
      assietteTvaRequiredForRegime(draft.regimeTVA) &&
      !String(draft.assietteTVA || '').trim()
    ) {
      toast.error(
        'Pour ce régime TVA, choisissez l’assiette : encaissements ou facturation.',
      );
      return false;
    }
    if (!String(draft.numeroTVA || '').trim()) {
      toast.error('Le numéro de TVA intracommunautaire est obligatoire.');
      return false;
    }
    if (!String(draft.jourDepotTVA || '').trim()) {
      toast.error('Le jour de dépôt TVA est obligatoire.');
      return false;
    }
    return true;
  };

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société pour accéder aux informations fiscales.</p>
      </div>
    );
  }

  if (!activeId) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>💰</div>
            <div>
              <h2 style={S.headerTitle}>Informations fiscales</h2>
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

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>💰</div>
          <div>
            <h2 style={S.headerTitle}>Informations fiscales</h2>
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
        <div style={S.actions}>
          <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/juridique')}>
            Juridique (SIRET)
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
          <span style={{ fontWeight: 600, color: '#334155' }}>Complétude</span>
          <span style={{ fontWeight: 700, color: pct >= 100 ? '#059669' : '#d97706' }}>{pct}%</span>
        </div>
        <div style={S.progressBar}>
          <div style={S.progressFill(pct)} />
        </div>
      </div>

      <section style={S.card}>
        <h3 style={S.sectionTitle}>Régime fiscal et impôts</h3>
        <div style={S.grid}>
          <div>
            <label htmlFor="f-regimeFiscal" style={S.label}>
              Régime fiscal <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              id="f-regimeFiscal"
              style={S.select}
              value={draft.regimeFiscal}
              onChange={(e) => setDraft((p) => ({ ...p, regimeFiscal: e.target.value }))}
            >
              {REGIMES_FISCAUX.map(([v, lab]) => (
                <option key={v || '_'} value={v}>
                  {lab}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-typeImpot" style={S.label}>
              Type d’impôt <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              id="f-typeImpot"
              style={S.select}
              value={draft.typeImpot}
              onChange={(e) => setDraft((p) => ({ ...p, typeImpot: e.target.value }))}
            >
              {TYPES_IMPOT.map(([v, lab]) => (
                <option key={v || '_'} value={v}>
                  {lab}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-categorieRevenu" style={S.label}>
              Catégorie de revenu <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              id="f-categorieRevenu"
              style={S.select}
              value={draft.categorieRevenu}
              onChange={(e) => setDraft((p) => ({ ...p, categorieRevenu: e.target.value }))}
            >
              {CATEGORIES_REVENU.map(([v, lab]) => (
                <option key={v || '_'} value={v}>
                  {lab}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-centreImpots" style={S.label}>
              Centre des impôts
            </label>
            <input
              id="f-centreImpots"
              type="text"
              style={S.input}
              value={draft.centreImpots}
              onChange={(e) => setDraft((p) => ({ ...p, centreImpots: e.target.value }))}
            />
          </div>
        </div>
      </section>

      <section style={S.card}>
        <h3 style={S.sectionTitle}>TVA et déclarations</h3>
        <div style={{ ...S.grid, marginBottom: 16 }}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="f-numeroTVA" style={S.label}>
              Numéro TVA intracommunautaire <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <input
              id="f-numeroTVA"
              type="text"
              style={{ ...S.input, fontFamily: 'monospace' }}
              placeholder="FR12345678901"
              value={draft.numeroTVA}
              onChange={(e) => setDraft((p) => ({ ...p, numeroTVA: e.target.value }))}
            />
            {tvaPropose ? (
              <p style={S.hint}>
                Proposition depuis le SIRET juridique : <strong>{tvaPropose}</strong>
              </p>
            ) : null}
            <button type="button" style={{ ...S.btnOutline, marginTop: 8 }} onClick={applyTvaFromSiret}>
              Recalculer la TVA depuis le SIRET
            </button>
          </div>
          <div>
            <label htmlFor="f-regimeTVA" style={S.label}>
              Régime TVA <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              id="f-regimeTVA"
              style={S.select}
              value={draft.regimeTVA}
              onChange={(e) => {
                const regimeTVA = e.target.value;
                setDraft((p) => ({
                  ...p,
                  regimeTVA,
                  assietteTVA: applyRegimeTvaToAssiette(regimeTVA, p.assietteTVA),
                }));
              }}
            >
              {REGIMES_TVA.map(([v, lab]) => (
                <option key={v || '_'} value={v}>
                  {lab}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="f-assietteTVA" style={S.label}>
              Assiette TVA liée au régime{' '}
              {assietteTvaRequiredForRegime(draft.regimeTVA) ? (
                <span style={{ color: '#dc2626' }}>*</span>
              ) : null}
            </label>
            <select
              id="f-assietteTVA"
              style={S.select}
              value={draft.assietteTVA}
              disabled={!assietteTvaRequiredForRegime(draft.regimeTVA)}
              onChange={(e) => setDraft((p) => ({ ...p, assietteTVA: e.target.value }))}
            >
              {ASSIETTE_TVA_OPTIONS.map(([v, lab]) => (
                <option key={v || '_assiette'} value={v}>
                  {lab}
                </option>
              ))}
            </select>
            <p style={S.hint}>
              {isRegimeTvaFranchise(draft.regimeTVA)
                ? 'Franchise en base : pas d’assiette TVA (exonération). Non repris en comptabilité.'
                : draft.regimeTVA
                  ? 'Régime réel : par défaut TVA au débit (facturation). Option encaissements si applicable. Repris en comptabilité.'
                  : 'Choisissez d’abord un régime TVA.'}
            </p>
          </div>
          <div>
            <label htmlFor="f-jourDepotTVA" style={S.label}>
              Jour de dépôt TVA <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              id="f-jourDepotTVA"
              style={S.select}
              value={draft.jourDepotTVA}
              onChange={(e) => setDraft((p) => ({ ...p, jourDepotTVA: e.target.value }))}
            >
              <option value="">Sélectionnez…</option>
              {JOUR_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p style={S.hint}>Date limite indicative de déclaration et paiement.</p>
          </div>
        </div>
      </section>

      <section style={S.card}>
        <h3 style={S.sectionTitle}>Commentaires</h3>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div>
            <label htmlFor="f-commentaireFiscal" style={S.label}>
              Commentaire
            </label>
            <textarea
              id="f-commentaireFiscal"
              style={S.textarea}
              value={draft.commentaireFiscal}
              onChange={(e) => setDraft((p) => ({ ...p, commentaireFiscal: e.target.value }))}
              placeholder="Notes fiscales, particularités…"
            />
          </div>
          <div>
            <label htmlFor="f-observationsFiscal" style={S.label}>
              Observations
            </label>
            <textarea
              id="f-observationsFiscal"
              style={S.textarea}
              value={draft.observationsFiscal}
              onChange={(e) => setDraft((p) => ({ ...p, observationsFiscal: e.target.value }))}
              placeholder="Observations complémentaires…"
            />
          </div>
        </div>
      </section>

      {customDescriptors.length > 0 ? (
        <section style={S.customCard} aria-labelledby="fiscal-custom-fields-title">
          <div style={S.customCardHead}>
            <div style={S.customIcon} aria-hidden>
              📋
            </div>
            <div>
              <h3 id="fiscal-custom-fields-title" style={{ ...S.sectionTitle, margin: '0 0 4px' }}>
                Champs personnalisés
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Champs ajoutés dans Gestion des champs (super-admin), alignés sur la vue fiscal legacy.
              </p>
            </div>
          </div>
          <div style={S.grid}>
            {customDescriptors.map((d) => (
              <div key={d.modelKey}>
                <label htmlFor={`fiscal-custom-${d.modelKey}`} style={S.label}>
                  {formatChampLabel(d.modelKey)}
                </label>
                <input
                  id={`fiscal-custom-${d.modelKey}`}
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
                {d.hint ? <p style={S.hint}>💡 {d.hint}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
