import { useCallback, useEffect, useMemo, useState } from 'react';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  ensureDefaultExerciceForSocieteHub,
  getExercicesHubSnapshot,
  readExerciceJuridiqueHub,
  persistExerciceJuridiqueHub,
} from '../lib/storageKeys';
import {
  STORAGE_VIEW_FIELDS_CONFIG,
  coerceFieldValueForPersist,
  formatChampLabel,
  getEffectiveJuridiqueFieldMap,
  listCustomJuridiqueDescriptors,
  valueToInputString,
} from '../lib/viewFieldsEffective';
import { toast } from '../lib/toastService';
import { createNotification } from '../lib/notificationService';
import {
  buildBoundsFromExercices,
  isDateClotureJjMmAllowed,
  isIsoDateAllowedForExercices,
} from '../lib/juridiqueExerciseDateBounds';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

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

function onlyDigits(s, max) {
  const d = String(s || '').replace(/\D/g, '');
  return max ? d.slice(0, max) : d;
}

/** Message d'erreur ou chaîne vide si JJ/MM est une date calendaire valide. */
function dateClotureJJMMError(s) {
  const t = String(s || '').trim();
  if (!t) return '';
  const m = t.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return 'Format attendu : JJ/MM (ex. 31/12).';
  const jj = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  if (mm < 1 || mm > 12) return 'Mois invalide.';
  const test = new Date(2000, mm - 1, jj);
  if (test.getMonth() !== mm - 1 || test.getDate() !== jj) return 'Jour ou mois invalide.';
  return '';
}

const MSG_DATE_HORS_EXERCICES =
  'Cette date doit se situer dans la période d’au moins un exercice enregistré pour cette société (hors date de création, qui reste libre).';

const MSG_CLOTURE_HORS_EXERCICES =
  'La date de clôture (JJ/MM) doit correspondre au jour et au mois du début ou de la fin d’au moins un exercice existant (ex. 31/12 si un exercice se termine le 31/12).';

function collectExerciseDateViolations(core, customValues, customDescriptors, exercices) {
  const { intervals, clotureMmDd } = buildBoundsFromExercices(exercices);
  const errors = { dateCloture: '', custom: {} };
  const hasBounds = intervals.length > 0 || clotureMmDd.size > 0;
  if (!hasBounds) return errors;

  const clotStr = String(core?.dateCloture || '').trim();
  if (clotStr) {
    const fmt = dateClotureJJMMError(core.dateCloture);
    if (!fmt && clotureMmDd.size > 0 && !isDateClotureJjMmAllowed(core.dateCloture, clotureMmDd)) {
      errors.dateCloture = MSG_CLOTURE_HORS_EXERCICES;
    }
  }

  if (intervals.length > 0) {
    for (const d of customDescriptors) {
      if (d.type !== 'date') continue;
      const raw = String(customValues[d.modelKey] ?? '').trim();
      if (!raw) continue;
      if (!isIsoDateAllowedForExercices(raw, intervals)) {
        errors.custom[d.modelKey] = MSG_DATE_HORS_EXERCICES;
      }
    }
  }
  return errors;
}

function hasExerciseDateBlockingIssues(errors) {
  if (!errors) return false;
  if (errors.dateCloture) return true;
  return Object.values(errors.custom || {}).some(Boolean);
}
function isChampRempliJuridique(v) {
  if (v === undefined || v === null) return false;
  if (typeof v === 'number') return true;
  if (typeof v === 'boolean') return true;
  if (typeof v === 'string') return String(v).trim() !== '';
  return false;
}

function completenessPct(c) {
  if (!c) return 0;
  const champs = [
    c.raisonSociale,
    c.formeJuridique,
    c.capitalSocial,
    c.siret,
    c.adresse,
    c.codePostal,
    c.ville,
    c.dateCreation,
    c.numeroRCS,
    c.objetSocial,
    c.dureeSociete,
    c.dateCloture,
  ];
  const remplis = champs.filter(isChampRempliJuridique).length;
  return champs.length ? Math.round((remplis / champs.length) * 100) : 0;
}

const FORMES = [
  ['', 'Sélectionnez une forme juridique…'],
  ['SARL', 'SARL — Société à responsabilité limitée'],
  ['SAS', 'SAS — Société par actions simplifiée'],
  ['SA', 'SA — Société anonyme'],
  ['SASU', 'SASU — SAS unipersonnelle'],
  ['EURL', 'EURL — Entreprise unipersonnelle à RL'],
  ['SNC', 'SNC — Société en nom collectif'],
  ['SCI', 'SCI — Société civile immobilière'],
  ['SCS', 'SCS — Société en commandite simple'],
  ['SCA', 'SCA — Société en commandite par actions'],
  ['SELARL', 'SELARL'],
  ['SELAS', 'SELAS'],
  ['SASP', 'SASP'],
  ['GIE', 'GIE — Groupement d’intérêt économique'],
  ['Association loi 1901', 'Association (loi 1901)'],
  ['Micro-entreprise', 'Micro-entreprise'],
  ['EI', 'EI — Entreprise individuelle'],
];

const FORMES_VALUES = new Set(FORMES.map(([code]) => code).filter(Boolean));

const S = {
  ...NV,
  headerIcon: headerIconGradient('#3b82f6', '#2563eb'),
  btnPrimary: btnPrimaryGradient('#3b82f6', '#2563eb'),
};

const emptyCore = () => ({
  raisonSociale: '',
  formeJuridique: '',
  capitalSocial: '',
  siret: '',
  adresse: '',
  codePostal: '',
  ville: '',
  dateCreation: '',
  numeroRCS: '',
  objetSocial: '',
  dureeSociete: 99,
  dateCloture: '',
  dateFinSociete: '',
  gestionSalaries: '',
});

export default function JuridiqueView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const [hubRevision, setHubRevision] = useState(0);
  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode, hubRevision]);

  const activeId = hubSnap.activeId;
  const [core, setCore] = useState(() => emptyCore());
  const [customValues, setCustomValues] = useState({});
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dateFieldErrors, setDateFieldErrors] = useState({ dateCreation: '', dateCloture: '' });

  const customDescriptors = listCustomJuridiqueDescriptors(getEffectiveJuridiqueFieldMap());

  const exerciseDateViolations = useMemo(() => {
    const descs = listCustomJuridiqueDescriptors(getEffectiveJuridiqueFieldMap());
    return collectExerciseDateViolations(core, customValues, descs, hubSnap.exercices);
  }, [core, customValues, hubSnap.exercices]);

  const pct = useMemo(() => completenessPct(core), [core]);

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setCore(emptyCore());
      setCustomValues({});
      setExerciceMeta(null);
      setDateFieldErrors({ dateCreation: '', dateCloture: '' });
      setLoading(false);
      return;
    }
    const ens = ensureDefaultExerciceForSocieteHub(user.id, socCode);
    if (ens.created) setHubRevision((x) => x + 1);
    const snap = getExercicesHubSnapshot(user.id, socCode);
    const aid = snap.activeId;
    if (!aid) {
      setCore(emptyCore());
      setCustomValues({});
      setExerciceMeta(null);
      setDateFieldErrors({ dateCreation: '', dateCloture: '' });
      setLoading(false);
      return;
    }
    const r = readExerciceJuridiqueHub(user.id, socCode, aid);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setCore(emptyCore());
      setCustomValues({});
      setDateFieldErrors({ dateCreation: '', dateCloture: '' });
      setLoading(false);
      return;
    }
    const mergedCore = {
      ...emptyCore(),
      ...r.core,
      capitalSocial:
        r.core.capitalSocial !== '' && r.core.capitalSocial !== null && r.core.capitalSocial !== undefined
          ? r.core.capitalSocial
          : '',
    };
    const jurRaw = r.jurRaw && typeof r.jurRaw === 'object' ? r.jurRaw : {};
    const descs = listCustomJuridiqueDescriptors(getEffectiveJuridiqueFieldMap());
    const cv = {};
    for (const d of descs) {
      cv[d.modelKey] = valueToInputString(jurRaw[d.modelKey], d.type, d.default);
    }
    const exViol = collectExerciseDateViolations(mergedCore, cv, descs, snap.exercices);
    if (hasExerciseDateBlockingIssues(exViol)) {
      const lines = [];
      if (exViol.dateCloture) lines.push(`Date de clôture : ${exViol.dateCloture}`);
      for (const [k, msg] of Object.entries(exViol.custom)) {
        if (msg) lines.push(`${formatChampLabel(k)} : ${msg}`);
      }
      void createNotification({
        type: 'anomalie',
        category: 'systeme',
        priority: 'high',
        title: 'Juridique — date incompatible avec les exercices',
        message:
          'Des valeurs enregistrées ne correspondent pas aux périodes des exercices de cette société (la date de création reste libre).\n\n'
          + lines.join('\n'),
        dedup_key: `juri_exercice_dates_${socCode}_${aid}`,
        metadata: { kind: 'juridique_dates_exercices', societeCode: socCode, exerciceId: aid },
      });
      toast.error(
        'Des dates sont incohérentes avec les exercices enregistrés. Corrigez la date de clôture (JJ/MM) ou les champs date personnalisés avant d’enregistrer — la saisie de nouvelles dates hors périmètre est bloquée.'
      );
    }

    setCore(mergedCore);
    setDateFieldErrors({ dateCreation: '', dateCloture: '' });
    setCustomValues(cv);
    setExerciceMeta(r.exerciceSnapshot || null);
    setLoading(false);
  }, [user?.id, socCode]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  const persistJuridiqueSilent = useCallback(async () => {
    if (!user?.id || !socCode || !activeId) return false;
    if (hasExerciseDateBlockingIssues(exerciseDateViolations)) return false;
    const payload = {
      ...core,
      siret: onlyDigits(core.siret, 14),
      capitalSocial: core.capitalSocial,
      dureeSociete: core.dureeSociete,
    };
    const descs = listCustomJuridiqueDescriptors(getEffectiveJuridiqueFieldMap());
    for (const d of descs) {
      payload[d.modelKey] = coerceFieldValueForPersist(
        customValues[d.modelKey],
        d.type,
        d.default
      );
    }
    const r = persistExerciceJuridiqueHub(user.id, socCode, activeId, payload);
    if (!r.success) {
      toast.error(r.error || 'Sauvegarde automatique impossible');
      return false;
    }
    return true;
  }, [user?.id, socCode, activeId, core, customValues, exerciseDateViolations]);

  const { saveStatus, suppressReloadRef, presentation } = useDebouncedAutosave({
    enabled: Boolean(activeId && !loading && !hasExerciseDateBlockingIssues(exerciseDateViolations)),
    resetKey: activeId,
    deps: [core, customValues, loading, exerciseDateViolations],
    onPersist: persistJuridiqueSilent,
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

  const onSiretChange = (raw) => {
    const siret = onlyDigits(raw, 14);
    const rcs = siret.length >= 9 ? siret.slice(0, 9) : '';
    setCore((prev) => ({ ...prev, siret, numeroRCS: rcs }));
  };

  const dateFinComputed = useMemo(() => {
    const dc = core.dateCreation;
    const du = parseInt(core.dureeSociete, 10);
    if (!dc || !du || Number.isNaN(du)) return '';
    try {
      const d = new Date(String(dc).split('T')[0]);
      if (Number.isNaN(d.getTime())) return '';
      const fin = new Date(d);
      fin.setFullYear(fin.getFullYear() + du);
      return fin.toISOString().split('T')[0];
    } catch (_) {
      return '';
    }
  }, [core.dateCreation, core.dureeSociete]);

  const validate = () => {
    setDateFieldErrors({ dateCreation: '', dateCloture: '' });
    if (!String(core.raisonSociale || '').trim()) {
      toast.error('La raison sociale est obligatoire.');
      return false;
    }
    if (!String(core.formeJuridique || '').trim()) {
      toast.error('La forme juridique est obligatoire.');
      return false;
    }
    if (core.capitalSocial === '' || core.capitalSocial == null) {
      toast.error('Le capital social est obligatoire.');
      return false;
    }
    const s14 = onlyDigits(core.siret, 14);
    if (s14.length !== 14) {
      toast.error('Le SIRET doit comporter 14 chiffres.');
      return false;
    }
    if (s14 === '00000000000000') {
      toast.error('SIRET invalide.');
      return false;
    }
    if (!String(core.adresse || '').trim()) {
      toast.error('L’adresse est obligatoire.');
      return false;
    }
    if (!/^\d{5}$/.test(String(core.codePostal || '').trim())) {
      toast.error('Code postal invalide (5 chiffres).');
      return false;
    }
    if (!String(core.ville || '').trim()) {
      toast.error('La ville est obligatoire.');
      return false;
    }
    if (!String(core.dateCreation || '').trim()) {
      toast.error('La date de création est obligatoire.');
      return false;
    }
    const dcRaw = String(core.dateCreation || '').trim().split('T')[0];
    const dCreate = new Date(dcRaw);
    if (Number.isNaN(dCreate.getTime())) {
      const msg = 'Date de création invalide.';
      setDateFieldErrors({ dateCreation: msg, dateCloture: '' });
      toast.error(msg);
      return false;
    }
    const clotureErr = dateClotureJJMMError(core.dateCloture);
    if (clotureErr) {
      setDateFieldErrors({ dateCreation: '', dateCloture: clotureErr });
      toast.error(clotureErr);
      return false;
    }
    return true;
  };

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société pour accéder aux informations juridiques.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="native-view-modern" style={{ ...S.page, padding: 48, textAlign: 'center', color: '#64748b' }}>
        Chargement des informations juridiques…
      </div>
    );
  }

  if (!activeId) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>⚖️</div>
            <div>
              <h2 style={S.headerTitle}>Informations juridiques</h2>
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

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>⚖️</div>
          <div>
            <h2 style={S.headerTitle}>Informations juridiques</h2>
            <p style={S.headerSub}>
              {exerciceMeta?.codeExercice ? (
                <>
                  <strong>{exerciceMeta.codeExercice}</strong>
                  {' · '}
                  {formatDateFr(exerciceMeta.dateDebut)} → {formatDateFr(exerciceMeta.dateFin)}
                </>
              ) : (
                'Identité et siège social de la société'
              )}
            </p>
          </div>
        </div>
        <div style={S.actions}>
          <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/associes')}>
            Vers les associés
          </button>
          <button type="button" style={S.btnOutline} onClick={() => reload()} disabled={loading}>
            Rafraîchir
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
          <span style={{ fontWeight: 700, color: '#334155' }}>Complétude estimée</span>
          <span style={{ fontWeight: 800, color: pct >= 100 ? '#059669' : '#d97706' }}>{pct}%</span>
        </div>
        <div style={S.progressBar}>
          <div style={S.progressFill(pct)} />
        </div>
        <p style={{ ...S.hint, marginTop: 8, marginBottom: 0 }}>
          Complétez les blocs ci-dessous ; les champs ajoutés par le super-admin (« Gestion des champs ») apparaissent
          sous « Champs personnalisés ».
        </p>
      </div>

      <div style={S.card}>
        <h3 style={S.sectionTitle}>Identité</h3>
        <div style={S.grid}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={S.label}>Raison sociale *</label>
            <input
              style={S.input}
              value={core.raisonSociale}
              onChange={(e) => setCore((p) => ({ ...p, raisonSociale: e.target.value }))}
              placeholder="DÉNOMINATION SOCIALE"
            />
          </div>
          <div>
            <label style={S.label}>Forme juridique *</label>
            <select
              style={S.select}
              value={core.formeJuridique}
              onChange={(e) => setCore((p) => ({ ...p, formeJuridique: e.target.value }))}
            >
              {FORMES.map(([v, lab]) => (
                <option key={v || 'empty'} value={v}>{lab}</option>
              ))}
              {core.formeJuridique && !FORMES_VALUES.has(core.formeJuridique) ? (
                <option value={core.formeJuridique}>{core.formeJuridique} (autre)</option>
              ) : null}
            </select>
          </div>
          <div>
            <label style={S.label}>Capital social (€) *</label>
            <input
              style={S.input}
              type="number"
              step="0.01"
              min={0}
              value={core.capitalSocial}
              onChange={(e) => setCore((p) => ({ ...p, capitalSocial: e.target.value }))}
            />
          </div>
          <div>
            <label style={S.label}>SIRET * (14 chiffres)</label>
            <input
              style={{ ...S.input, fontFamily: 'ui-monospace,monospace' }}
              inputMode="numeric"
              value={core.siret}
              onChange={(e) => onSiretChange(e.target.value)}
              placeholder="12345678901234"
            />
            <p style={S.hint}>RCS (auto) : {core.numeroRCS || '—'}</p>
          </div>
          <div>
            <label style={S.label}>Gestion des salariés</label>
            <select
              style={S.select}
              value={core.gestionSalaries}
              onChange={(e) => setCore((p) => ({ ...p, gestionSalaries: e.target.value }))}
            >
              <option value="">—</option>
              <option value="Oui">Oui</option>
              <option value="Non">Non</option>
            </select>
          </div>
        </div>
      </div>

      <div style={S.card}>
        <h3 style={S.sectionTitle}>Siège social</h3>
        <div style={S.grid}>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={S.label}>Adresse *</label>
            <input
              style={S.input}
              value={core.adresse}
              onChange={(e) => setCore((p) => ({ ...p, adresse: e.target.value }))}
            />
          </div>
          <div>
            <label style={S.label}>Code postal *</label>
            <input
              style={S.input}
              inputMode="numeric"
              maxLength={5}
              value={core.codePostal}
              onChange={(e) => setCore((p) => ({ ...p, codePostal: onlyDigits(e.target.value, 5) }))}
            />
          </div>
          <div>
            <label style={S.label}>Ville *</label>
            <input
              style={S.input}
              value={core.ville}
              onChange={(e) => setCore((p) => ({ ...p, ville: e.target.value }))}
            />
          </div>
        </div>
      </div>

      <div style={S.card}>
        <h3 style={S.sectionTitle}>Cycle de vie</h3>
        <div style={S.grid}>
          <div>
            <label style={S.label}>Date de création *</label>
            <input
              style={{
                ...S.input,
                ...(dateFieldErrors.dateCreation
                  ? { borderColor: '#dc2626', boxShadow: '0 0 0 2px rgba(220, 38, 38, 0.22)' }
                  : {}),
              }}
              type="date"
              value={core.dateCreation}
              onChange={(e) => {
                setDateFieldErrors((prev) => ({ ...prev, dateCreation: '' }));
                setCore((p) => ({ ...p, dateCreation: e.target.value }));
              }}
            />
            {dateFieldErrors.dateCreation ? (
              <p style={{ margin: '6px 0 0', fontSize: 12, fontWeight: 600, color: '#dc2626' }} role="alert">
                {dateFieldErrors.dateCreation}
              </p>
            ) : null}
          </div>
          <div>
            <label style={S.label}>Durée de la société (années)</label>
            <input
              style={S.input}
              type="number"
              min={1}
              max={99}
              value={core.dureeSociete}
              onChange={(e) => setCore((p) => ({ ...p, dureeSociete: e.target.value }))}
            />
          </div>
          <div>
            <label style={S.label}>Date de clôture (JJ/MM)</label>
            <input
              style={{
                ...S.input,
                ...((dateFieldErrors.dateCloture || exerciseDateViolations.dateCloture)
                  ? { borderColor: '#dc2626', boxShadow: '0 0 0 2px rgba(220, 38, 38, 0.22)' }
                  : {}),
              }}
              placeholder="31/12"
              maxLength={5}
              value={core.dateCloture}
              onChange={(e) => {
                const v = e.target.value;
                setDateFieldErrors((prev) => ({ ...prev, dateCloture: '' }));
                const fmt = dateClotureJJMMError(v);
                if (v.trim() && !fmt) {
                  const { clotureMmDd } = buildBoundsFromExercices(hubSnap.exercices);
                  if (clotureMmDd.size > 0 && !isDateClotureJjMmAllowed(v, clotureMmDd)) {
                    toast.error(MSG_CLOTURE_HORS_EXERCICES);
                    return;
                  }
                }
                setCore((p) => ({ ...p, dateCloture: v }));
              }}
            />
            {(dateFieldErrors.dateCloture || exerciseDateViolations.dateCloture) ? (
              <p style={{ margin: '6px 0 0', fontSize: 12, fontWeight: 600, color: '#dc2626' }} role="alert">
                {dateFieldErrors.dateCloture || exerciseDateViolations.dateCloture}
              </p>
            ) : null}
          </div>
          <div>
            <label style={S.label}>Date de fin de société (calculée)</label>
            <input
              style={{ ...S.input, background: '#f1f5f9', color: '#64748b' }}
              readOnly
              value={dateFinComputed || String(core.dateFinSociete || '').trim()}
            />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={S.label}>Objet social</label>
            <textarea
              style={S.textarea}
              value={core.objetSocial}
              onChange={(e) => setCore((p) => ({ ...p, objetSocial: e.target.value }))}
              placeholder="Activité principale…"
            />
          </div>
        </div>
      </div>

      {customDescriptors.length > 0 ? (
        <section style={S.customCard} aria-labelledby="juridique-custom-fields-title">
          <div style={S.customCardHead}>
            <div style={S.customIcon} aria-hidden>
              📋
            </div>
            <div>
              <h3 id="juridique-custom-fields-title" style={{ ...S.sectionTitle, margin: '0 0 4px' }}>
                Champs personnalisés
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Définis dans Gestion des champs (super-admin), comme dans la vue juridique legacy.
              </p>
            </div>
          </div>
          <div style={S.grid}>
            {customDescriptors.map((d) => (
              <div key={d.modelKey}>
                <label htmlFor={`juridique-custom-${d.modelKey}`} style={S.label}>
                  {formatChampLabel(d.modelKey)}
                </label>
                <input
                  id={`juridique-custom-${d.modelKey}`}
                  type={
                    d.type === 'date'
                      ? 'date'
                      : d.type === 'number' || d.type === 'float'
                        ? 'number'
                        : 'text'
                  }
                  step={d.type === 'float' ? '0.01' : undefined}
                  style={{
                    ...S.input,
                    ...(d.type === 'date' && exerciseDateViolations.custom[d.modelKey]
                      ? { borderColor: '#dc2626', boxShadow: '0 0 0 2px rgba(220, 38, 38, 0.22)' }
                      : {}),
                  }}
                  placeholder={d.placeholder || undefined}
                  value={customValues[d.modelKey] ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (d.type === 'date') {
                      const { intervals } = buildBoundsFromExercices(hubSnap.exercices);
                      if (val && intervals.length > 0 && !isIsoDateAllowedForExercices(val, intervals)) {
                        toast.error(`${formatChampLabel(d.modelKey)} : ${MSG_DATE_HORS_EXERCICES}`);
                        return;
                      }
                    }
                    setCustomValues((prev) => ({
                      ...prev,
                      [d.modelKey]: val,
                    }));
                  }}
                />
                {d.type === 'date' && exerciseDateViolations.custom[d.modelKey] ? (
                  <p style={{ margin: '6px 0 0', fontSize: 12, fontWeight: 600, color: '#dc2626' }} role="alert">
                    {exerciseDateViolations.custom[d.modelKey]}
                  </p>
                ) : null}
                {d.hint ? <p style={{ ...S.hint, marginTop: 4 }}>💡 {d.hint}</p> : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
