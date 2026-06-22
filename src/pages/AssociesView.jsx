import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { associeDataCompletionRatio } from '../lib/associeCompletion';
import {
  getExercicesHubSnapshot,
  readExerciceJuridiqueHub,
  readExerciceJuridiqueAssocies,
  persistExerciceJuridiqueAssocies,
} from '../lib/storageKeys';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import { toast } from '../lib/toastService';
import { NV, NVAssocies, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';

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

const CAPITAL_EPSILON_EUR = 0.02;

function parseCapitalEuro(raw) {
  if (raw === '' || raw == null) return null;
  const n =
    typeof raw === 'number'
      ? raw
      : parseFloat(String(raw).replace(/\s/g, '').replace(',', '.'), 10);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function formatEuroFr(amount) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

/** Part du capital affichée : priorité au capital juridique, sinon répartition relative aux montants saisis. */
function shareCapitalPercent(montant, capitalEuro, sumMontants) {
  const m = Number(montant) || 0;
  if (capitalEuro != null && capitalEuro > 0) return (m / capitalEuro) * 100;
  if (sumMontants > 0) return (m / sumMontants) * 100;
  return null;
}

function computeNominalSpreadWarning(rows) {
  const ratios = [];
  for (const a of rows) {
    const mp = Number(a.montantParts) || 0;
    const np = Number(a.nombreParts) || 0;
    if (mp > 0 && np > 0) ratios.push(mp / np);
  }
  if (ratios.length < 2) return null;
  const min = Math.min(...ratios);
  const max = Math.max(...ratios);
  if (max <= 0) return null;
  if ((max - min) / max > 0.02) {
    return 'Les valeurs nominales implicites (montant ÷ nombre de parts) diffèrent de plus de 2 % entre des associés renseignés — vérifiez la cohérence.';
  }
  return null;
}

function formatCompletionPercentFromRatio(r) {
  const pct = Math.min(100, Math.max(0, Math.round(r * 100)));
  return `${pct}\u00A0%`;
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

function newAssocieCodeInterne() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 50; i += 1) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

function blankAssocie() {
  return {
    codeInterne: newAssocieCodeInterne(),
    titre: '',
    nom: '',
    prenom: '',
    email: '',
    telephone: '',
    typeAssocie: 'physique',
    nombreParts: 0,
    montantParts: 0,
    societeDenomination: '',
    societeSIRET: '',
    societeForme: '',
    representantNom: '',
    representantPrenom: '',
    representantFonction: '',
    dateEntree: '',
    dateSortie: '',
    adresse: '',
    codePostal: '',
    ville: '',
  };
}

function SectionTitle({ children }) {
  return (
    <div
      style={{
        gridColumn: '1 / -1',
        marginTop: 14,
        marginBottom: 4,
        fontSize: 11,
        fontWeight: 800,
        letterSpacing: '0.08em',
        textTransform: 'uppercase',
        color: '#64748b',
      }}
    >
      {children}
    </div>
  );
}

const S = {
  ...NV,
  ...NVAssocies,
  headerIcon: headerIconGradient('#14b8a6', '#0d9488'),
  btnPrimary: btnPrimaryGradient('#14b8a6', '#0891b2'),
  header: {
    ...NV.header,
    background: 'linear-gradient(140deg, rgba(255,255,255,.98) 0%, rgba(240,253,250,.95) 52%, rgba(236,254,255,.94) 100%)',
    border: '1px solid rgba(13,148,136,.2)',
    boxShadow: '0 16px 40px -28px rgba(13,148,136,.45)',
  },
  headerTitle: {
    ...NV.headerTitle,
    color: '#000000',
  },
  headerSub: {
    ...NV.headerSub,
    color: '#475569',
  },
  banner: {
    ...NVAssocies.banner,
    background: 'linear-gradient(105deg, rgba(13,148,136,.13) 0%, rgba(8,145,178,.08) 52%, rgba(255,255,255,.95) 100%)',
    border: '1px solid rgba(13,148,136,.28)',
    boxShadow: '0 14px 30px -24px rgba(13,148,136,.5)',
  },
  tableWrap: {
    ...NVAssocies.tableWrap,
    border: '1px solid rgba(13,148,136,.2)',
    boxShadow: '0 18px 40px -30px rgba(13,148,136,.45)',
  },
  th: {
    ...NVAssocies.th,
    background: 'linear-gradient(180deg, #f0fdfa, #ecfeff)',
    color: '#0f766e',
  },
  td: {
    ...NVAssocies.td,
    fontSize: 13,
  },
  editPanel: {
    ...NVAssocies.editPanel,
    border: '1px solid rgba(13,148,136,.22)',
    background: 'linear-gradient(180deg, #ffffff 0%, #f0fdfa 100%)',
    boxShadow: '0 18px 45px -30px rgba(13,148,136,.42)',
  },
  label: { ...NV.label, fontSize: 11, marginBottom: 6 },
  input: { ...NV.input, padding: '10px 12px', fontSize: 13 },
  select: { ...NV.select, padding: '10px 12px', fontSize: 13 },
  metricRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 14,
  },
  metricCard: {
    flex: '1 1 140px',
    minWidth: 120,
    padding: '14px 18px',
    borderRadius: 14,
    background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
    border: '1px solid rgba(13,148,136,.22)',
    boxShadow: '0 8px 24px -18px rgba(13,148,136,.35)',
  },
  metricVal: {
    display: 'block',
    fontSize: 22,
    fontWeight: 800,
    color: '#0f766e',
    letterSpacing: '-0.02em',
    lineHeight: 1.15,
  },
  metricLbl: {
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: '#64748b',
    marginTop: 6,
  },
  hintFoot: {
    marginTop: 12,
    fontSize: 12,
    color: '#57534e',
    lineHeight: 1.55,
    paddingTop: 12,
    borderTop: '1px solid rgba(13,148,136,.15)',
  },
  warnBanner: {
    marginBottom: 16,
    padding: '14px 18px',
    borderRadius: 14,
    border: '1px solid rgba(245,158,11,.45)',
    background: 'linear-gradient(105deg, rgba(254,243,199,.95), rgba(255,251,235,.98))',
    color: '#92400e',
    fontSize: 13,
    lineHeight: 1.55,
  },
  capitalOkBanner: {
    marginBottom: 16,
    padding: '14px 18px',
    borderRadius: 14,
    border: '1px solid rgba(16,185,129,.45)',
    background: 'linear-gradient(105deg, rgba(209,250,229,.95), rgba(236,253,245,.98))',
    color: '#065f46',
    fontSize: 13,
    lineHeight: 1.55,
  },
  capitalErrBanner: {
    marginBottom: 16,
    padding: '14px 18px',
    borderRadius: 14,
    border: '1px solid rgba(239,68,68,.45)',
    background: 'linear-gradient(105deg, rgba(254,226,226,.95), rgba(254,242,242,.98))',
    color: '#991b1b',
    fontSize: 13,
    lineHeight: 1.55,
  },
  capitalInfoBanner: {
    marginBottom: 16,
    padding: '14px 18px',
    borderRadius: 14,
    border: '1px solid rgba(59,130,246,.35)',
    background: 'linear-gradient(105deg, rgba(219,234,254,.9), rgba(239,246,255,.98))',
    color: '#1e40af',
    fontSize: 13,
    lineHeight: 1.55,
  },
  emptyHero: {
    textAlign: 'center',
    padding: '40px 28px',
    borderRadius: 18,
    border: '1px dashed rgba(13,148,136,.35)',
    background: 'linear-gradient(180deg, rgba(240,253,250,.65), #fff)',
    marginBottom: 22,
    maxWidth: 560,
    marginLeft: 'auto',
    marginRight: 'auto',
  },
  emptyIcon: { fontSize: 48, marginBottom: 12, lineHeight: 1 },
  emptyTitle: { margin: '0 0 10px', fontSize: 20, fontWeight: 800, color: '#0f172a' },
  emptySub: { margin: '0 0 22px', fontSize: 14, color: '#475569', lineHeight: 1.6 },
  emptyActions: { display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  rowHover: {
    transition: 'background .15s ease',
  },
};

export default function AssociesView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;

  const [associes, setAssocies] = useState([]);
  const [capitalSocialEuro, setCapitalSocialEuro] = useState(null);
  const [nombreCfg, setNombreCfg] = useState(0);
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [editIndex, setEditIndex] = useState(null);
  const [draft, setDraft] = useState(null);
  const editPanelRef = useRef(null);
  const snapshotRef = useRef([]);
  const associesRef = useRef([]);
  const draftRef = useRef(null);
  const editIndexRef = useRef(null);
  const editingRef = useRef(false);

  associesRef.current = associes;
  draftRef.current = draft;
  editIndexRef.current = editIndex;
  useEffect(() => {
    editingRef.current = editIndex != null;
  }, [editIndex]);

  const countMismatch = useMemo(() => {
    const n = Number(nombreCfg) || 0;
    if (n <= 0) return false;
    return associes.length !== n;
  }, [nombreCfg, associes.length]);

  const reload = useCallback(() => {
    if (!user?.id || !socCode || !activeId) {
      setAssocies([]);
      setCapitalSocialEuro(null);
      setNombreCfg(0);
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    const r = readExerciceJuridiqueAssocies(user.id, socCode, activeId);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setAssocies([]);
      setCapitalSocialEuro(null);
      setLoading(false);
      return;
    }
    let list = Array.isArray(r.associes) ? r.associes.slice() : [];
    const nbDemand = Math.max(0, Number(r.nombreAssocies) || 0);

    if (nbDemand > list.length) {
      const added = nbDemand - list.length;
      while (list.length < nbDemand) {
        list.push(blankAssocie());
      }
      const pr = persistExerciceJuridiqueAssocies(user.id, socCode, activeId, list, {
        nombreAssocies: nbDemand,
      });
      if (!pr.success) {
        toast.error(pr.error || 'Impossible d’ajouter les fiches automatiquement');
        list = Array.isArray(r.associes) ? r.associes.slice() : [];
      } else {
        dispatchFinaxisDataSaved();
        toast.info(
          `${added} fiche(s) vide(s) ajoutée(s) automatiquement pour atteindre le nombre prévu (${nbDemand}).`
        );
      }
    }

    setAssocies(list);
    setNombreCfg(r.nombreAssocies ?? 0);
    setExerciceMeta(r.exerciceSnapshot || null);

    const hub = readExerciceJuridiqueHub(user.id, socCode, activeId);
    if (hub.success && hub.core) {
      setCapitalSocialEuro(parseCapitalEuro(hub.core.capitalSocial));
    } else {
      setCapitalSocialEuro(null);
    }

    setLoading(false);
  }, [user?.id, socCode, activeId]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  useEffect(() => {
    const bump = () => {
      if (editingRef.current) return;
      reload();
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, [reload]);

  const totalParts = useMemo(
    () => associes.reduce((acc, a) => acc + (Number(a.nombreParts) || 0), 0),
    [associes]
  );

  const totalMontantsParts = useMemo(
    () => associes.reduce((acc, a) => acc + (Number(a.montantParts) || 0), 0),
    [associes]
  );

  const capitalRepartitionControl = useMemo(() => {
    const sum = totalMontantsParts;
    const cap = capitalSocialEuro;

    if (cap != null && cap > 0) {
      const delta = sum - cap;
      const aligned = Math.abs(delta) <= CAPITAL_EPSILON_EUR;
      return {
        mode: 'capitalSet',
        sum,
        cap,
        aligned,
        delta,
        nominalWarn: computeNominalSpreadWarning(associes),
      };
    }

    return {
      mode: 'noCapital',
      sum,
      cap: null,
      aligned: null,
      delta: null,
      nominalWarn: computeNominalSpreadWarning(associes),
    };
  }, [associes, capitalSocialEuro, totalMontantsParts]);

  const associesSnapshot = useMemo(() => {
    if (editIndex != null && draft != null) {
      return associes.map((row, i) => (i === editIndex ? draft : row));
    }
    return associes;
  }, [associes, editIndex, draft]);

  snapshotRef.current = associesSnapshot;

  const persistAssociesList = useCallback(
    async (list, opts = {}) => {
      const { silent = true } = opts;
      if (!user?.id || !socCode || !activeId) return false;
      const r = persistExerciceJuridiqueAssocies(user.id, socCode, activeId, list, {});
      if (!r.success) {
        toast.error(r.error || (silent ? 'Sauvegarde automatique impossible' : 'Sauvegarde impossible'));
        return false;
      }
      dispatchFinaxisDataSaved();
      return true;
    },
    [user?.id, socCode, activeId]
  );

  const persistAssociesSilent = useCallback(async () => {
    const list = snapshotRef.current;
    const ok = await persistAssociesList(list, { silent: true });
    if (ok) setAssocies(list);
    return ok;
  }, [persistAssociesList]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: Boolean(user?.id && socCode && activeId && !loading),
    resetKey: activeId,
    deps: [associesSnapshot, loading],
    onPersist: persistAssociesSilent,
    delayMs: 850,
  });

  const openEdit = (idx) => {
    const row = associes[idx];
    if (!row) return;
    setEditIndex(idx);
    setDraft(JSON.parse(JSON.stringify(row)));
  };

  const closeEdit = useCallback(() => {
    const idx = editIndexRef.current;
    const d = draftRef.current;
    if (idx != null && d != null) {
      const base = associesRef.current;
      const merged = base.map((row, i) => (i === idx ? d : row));
      void persistAssociesList(merged, { silent: true }).then((ok) => {
        if (ok) setAssocies(merged);
      });
    }
    setEditIndex(null);
    setDraft(null);
  }, [persistAssociesList]);

  useEffect(() => {
    if (editIndex == null) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') closeEdit();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editIndex, closeEdit]);

  useEffect(() => {
    if (editIndex == null || !editPanelRef.current) return;
    editPanelRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [editIndex]);

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société pour gérer les associés.</p>
      </div>
    );
  }

  if (!activeId) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>👥</div>
            <div>
              <h2 style={S.headerTitle}>Associés</h2>
              <p style={S.headerSub}>
                Liste des associés rattachée à l&apos;exercice actif. Sélectionnez un exercice pour afficher et modifier
                les fiches.
              </p>
            </div>
          </div>
          <div style={S.actions}>
            <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/juridique')}>
              Fiche juridique
            </button>
            <button type="button" style={S.btnPrimary} onClick={() => navigate('/dashboard/exercices')}>
              Exercices
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>👥</div>
          <div>
            <h2 style={S.headerTitle}>Associés</h2>
            <p style={S.headerSub}>
              {exerciceMeta?.codeExercice ? (
                <>
                  Exercice{' '}
                  <strong>{exerciceMeta.codeExercice}</strong>
                  {' · '}
                  {formatDateFr(exerciceMeta.dateDebut)} → {formatDateFr(exerciceMeta.dateFin)}
                </>
              ) : (
                'Capital détenu, parts et représentants — données synchronisées avec la fiche juridique.'
              )}
            </p>
          </div>
        </div>
        <div style={S.actions}>
          <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/juridique')}>
            Juridique
          </button>
          <button type="button" style={S.btnOutline} onClick={() => navigate('/dashboard/parametres')}>
            Nombre d&apos;associés
          </button>
          <button type="button" style={S.btnOutline} onClick={() => reload()} disabled={loading}>
            Rafraîchir
          </button>
          <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
        </div>
      </div>

      <div style={S.banner}>
        <div style={S.metricRow}>
          <div style={S.metricCard}>
            <span style={S.metricVal}>{nombreCfg}</span>
            <span style={S.metricLbl}>Associés attendus (paramètre)</span>
          </div>
          <div style={S.metricCard}>
            <span style={S.metricVal}>{associes.length}</span>
            <span style={S.metricLbl}>Fiches dans la liste</span>
          </div>
          <div style={S.metricCard}>
            <span style={S.metricVal}>{totalParts}</span>
            <span style={S.metricLbl}>Total parts (somme)</span>
          </div>
          <div style={S.metricCard}>
            <span style={{ ...S.metricVal, fontSize: 18 }}>{formatEuroFr(totalMontantsParts)}</span>
            <span style={S.metricLbl}>Somme montants parts</span>
          </div>
          <div style={S.metricCard}>
            <span
              style={{
                ...S.metricVal,
                fontSize: capitalSocialEuro != null && capitalSocialEuro > 0 ? 18 : 22,
              }}
            >
              {capitalSocialEuro != null && capitalSocialEuro > 0 ? formatEuroFr(capitalSocialEuro) : '—'}
            </span>
            <span style={S.metricLbl}>Capital social (Juridique)</span>
          </div>
        </div>
        <p style={S.hintFoot}>
          Les données sont enregistrées dans la même structure que le dossier historique (
          <code style={{ fontSize: 12 }}>juridique.associes</code>). Le nombre de lignes et les suppressions se règlent
          dans <strong>Paramètres</strong> (réduction possible uniquement pour les fiches dont la complétion reste à au
          plus 10 %). La somme des <strong>montants des parts</strong> doit égaler le <strong>capital social</strong>
          enregistré dans <strong>Juridique</strong> (tolérance 2 centimes). La saisie est{' '}
          <strong>enregistrée automatiquement</strong>.
        </p>
      </div>

      {capitalRepartitionControl.mode === 'capitalSet' && capitalRepartitionControl.aligned ? (
        <div style={S.capitalOkBanner} role="status">
          <strong>Répartition du capital :</strong> la somme des montants des parts (
          {formatEuroFr(capitalRepartitionControl.sum)}) correspond au capital social ({formatEuroFr(capitalRepartitionControl.cap)}).
        </div>
      ) : null}

      {capitalRepartitionControl.mode === 'capitalSet' && !capitalRepartitionControl.aligned ? (
        <div style={S.capitalErrBanner} role="alert">
          <strong>Répartition du capital : écart.</strong> Somme des montants :{' '}
          {formatEuroFr(capitalRepartitionControl.sum)} — capital social :{' '}
          {formatEuroFr(capitalRepartitionControl.cap)} — écart :{' '}
          {formatEuroFr(Math.abs(capitalRepartitionControl.delta || 0))}. Corrigez les montants par associé ou le capital
          dans Juridique pour une répartition conforme (la sauvegarde des fiches reste possible pendant que vous ajustez).
        </div>
      ) : null}

      {capitalRepartitionControl.mode === 'noCapital' && totalMontantsParts > 0 ? (
        <div style={S.capitalInfoBanner} role="status">
          <strong>Répartition :</strong> des montants de parts sont saisis ({formatEuroFr(totalMontantsParts)}), mais le
          capital social n&apos;est pas renseigné ou est nul dans <strong>Juridique</strong>. Les pourcentages du tableau
          sont calculés en relatif sur cette somme ; renseignez le capital pour un contrôle strict à 100 % du capital.
        </div>
      ) : null}

      {capitalRepartitionControl.nominalWarn ? (
        <div style={S.warnBanner} role="status">
          <strong>Cohérence nominal / parts :</strong> {capitalRepartitionControl.nominalWarn}
        </div>
      ) : null}

      {countMismatch && (
        <div style={S.warnBanner} role="status">
          <strong>Écart avec le paramètre :</strong> le nombre attendu est <strong>{nombreCfg}</strong> associé
          {nombreCfg > 1 ? 's' : ''}, mais la liste en contient <strong>{associes.length}</strong>. Corrigez le nombre
          prévu dans <strong>Paramètres</strong> puis <strong>Rafraîchir</strong> (hausse : lignes vides créées ; baisse :
          retrait depuis la fin, bloqué si une fiche à retirer dépasse 10 % de complétion).
        </div>
      )}

      {!loading && associes.length === 0 ? (
        <div style={S.emptyHero}>
          <div style={S.emptyIcon} aria-hidden>
            👥
          </div>
          <h3 style={S.emptyTitle}>Aucune fiche pour cet exercice</h3>
          <p style={S.emptySub}>
            Le nombre d&apos;associés et les lignes vides sont pilotés depuis{' '}
            <strong>Paramètres</strong> (exercice actif). Définissez le nombre prévu, puis{' '}
            <strong>Rafraîchir</strong> : les fiches sont créées automatiquement jusqu&apos;à ce nombre. La saisie est
            enregistrée au fil de l&apos;eau dans le dossier.
          </p>
          <div style={S.emptyActions}>
            <button type="button" style={S.btnPrimary} onClick={() => navigate('/dashboard/parametres')}>
              Paramètres — nombre d&apos;associés
            </button>
            <button type="button" style={S.btnOutline} onClick={() => reload()} disabled={loading}>
              Rafraîchir
            </button>
          </div>
        </div>
      ) : (
        <div style={S.tableWrap}>
          <table style={S.table}>
            <thead>
              <tr>
                <th style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2 }}>Type</th>
                <th style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2 }}>Identité / Raison sociale</th>
                <th style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2 }}>Contact</th>
                <th style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2 }}>Parts</th>
                <th
                  style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2, textAlign: 'right', whiteSpace: 'nowrap' }}
                >
                  Montant (€)
                </th>
                <th
                  title={
                    capitalSocialEuro != null && capitalSocialEuro > 0
                      ? 'Part du capital social (montant ÷ capital juridique).'
                      : 'Part relative à la somme des montants saisis (capital juridique non utilisé).'
                  }
                  style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2, textAlign: 'right', whiteSpace: 'nowrap' }}
                >
                  % Capital
                </th>
                <th
                  title="Complétion de la fiche (même calcul que pour la suppression depuis les Paramètres, seuil 10 %)."
                  style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2, textAlign: 'right', whiteSpace: 'nowrap' }}
                >
                  % Complétion
                </th>
                <th style={{ ...S.th, position: 'sticky', top: 0, zIndex: 2 }} />
              </tr>
            </thead>
            <tbody>
            {associes.length === 0 && loading && (
              <tr>
                <td colSpan={8} style={{ ...S.td, textAlign: 'center', color: '#64748b', padding: 36 }}>
                  Chargement des associés…
                </td>
              </tr>
            )}
            {associes.map((a, idx) => {
              const pctRatio = associeDataCompletionRatio(a);
              const phys = (a.typeAssocie || 'physique') === 'physique';
              const label = phys
                ? `${a.titre ? `${a.titre} ` : ''}${a.prenom || ''} ${a.nom || ''}`.trim() || '—'
                : (a.societeDenomination || 'Personne morale');
              const contact = phys
                ? [a.email, a.telephone].filter(Boolean).join(' · ') || '—'
                : [a.societeSIRET, a.representantPrenom && a.representantNom ? `${a.representantPrenom} ${a.representantNom}` : '']
                  .filter(Boolean)
                  .join(' · ') || '—';
              const isEven = idx % 2 === 0;
              const montant = Number(a.montantParts) || 0;
              const sharePct = shareCapitalPercent(montant, capitalSocialEuro, totalMontantsParts);
              return (
                <tr
                  key={a.codeInterne ? `${a.codeInterne}-${idx}` : `idx-${idx}`}
                  style={{
                    background: isEven ? 'rgba(248,250,252,.72)' : '#fff',
                    ...S.rowHover,
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(240,253,250,.55)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = isEven ? 'rgba(248,250,252,.72)' : '#fff';
                  }}
                >
                  <td style={S.td}>
                    <span
                      style={{
                        display: 'inline-flex',
                        padding: '4px 10px',
                        borderRadius: 999,
                        fontSize: 11,
                        fontWeight: 800,
                        letterSpacing: '.02em',
                        background: phys ? 'rgba(59,130,246,.12)' : 'rgba(20,184,166,.14)',
                        color: phys ? '#1d4ed8' : '#0f766e',
                        border: phys ? '1px solid rgba(59,130,246,.25)' : '1px solid rgba(20,184,166,.3)',
                      }}
                    >
                      {phys ? 'Physique' : 'Morale'}
                    </span>
                  </td>
                  <td style={S.td}>{label}</td>
                  <td style={S.td}>{contact}</td>
                  <td style={S.td}>{a.nombreParts != null ? a.nombreParts : 0}</td>
                  <td
                    style={{
                      ...S.td,
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatEuroFr(montant)}
                  </td>
                  <td
                    style={{
                      ...S.td,
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 700,
                      color:
                        capitalSocialEuro != null &&
                        capitalSocialEuro > 0 &&
                        capitalRepartitionControl.mode === 'capitalSet' &&
                        !capitalRepartitionControl.aligned
                          ? '#b45309'
                          : '#0f766e',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {sharePct != null ? `${sharePct.toFixed(1).replace('.', ',')}\u00A0%` : '—'}
                  </td>
                  <td
                    style={{
                      ...S.td,
                      textAlign: 'right',
                      fontVariantNumeric: 'tabular-nums',
                      fontWeight: 700,
                      color: pctRatio > 0.1 ? '#b45309' : '#0f766e',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatCompletionPercentFromRatio(pctRatio)}
                  </td>
                  <td style={{ ...S.td, whiteSpace: 'nowrap' }}>
                    <button type="button" style={S.btnOutline} onClick={() => openEdit(idx)} aria-label={`Éditer associé ${idx + 1}`}>
                      Éditer
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      )}

      {editIndex != null && draft && (
        <div ref={editPanelRef} style={S.editPanel}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
            <div>
              <strong style={{ fontSize: 16, color: '#0f172a', display: 'block', marginBottom: 4 }}>
                Fiche associé {editIndex + 1}
              </strong>
              <span style={{ fontSize: 12, color: '#64748b' }}>
                Les modifications sont <strong>sauvegardées automatiquement</strong> quelques instants après chaque saisie.
                La suppression d&apos;une fiche se fait uniquement
                via <strong>Paramètres</strong> (nombre prévu). Touche{' '}
                <kbd style={{ padding: '2px 6px', borderRadius: 4, background: '#f1f5f9', fontSize: 11 }}>Échap</kbd> pour
                fermer.
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
              <button type="button" style={S.btnOutline} onClick={closeEdit}>
                Fermer
              </button>
            </div>
          </div>

          <div style={{ marginBottom: 16 }}>
            <label style={S.label} htmlFor="assoc-type">Type d&apos;associé</label>
            <select
              id="assoc-type"
              style={S.select}
              value={draft.typeAssocie || 'physique'}
              onChange={(e) => setDraft({ ...draft, typeAssocie: e.target.value })}
            >
              <option value="physique">Personne physique</option>
              <option value="morale">Personne morale</option>
            </select>
          </div>

          {(draft.typeAssocie || 'physique') === 'physique' ? (
            <div style={S.editGrid}>
              <SectionTitle>Identité</SectionTitle>
              <div>
                <label style={S.label}>Titre</label>
                <input style={S.input} value={draft.titre || ''} onChange={(e) => setDraft({ ...draft, titre: e.target.value })} placeholder="M., Mme…" />
              </div>
              <div>
                <label style={S.label}>Prénom</label>
                <input style={S.input} value={draft.prenom || ''} onChange={(e) => setDraft({ ...draft, prenom: e.target.value })} />
              </div>
              <div>
                <label style={S.label}>Nom</label>
                <input style={S.input} value={draft.nom || ''} onChange={(e) => setDraft({ ...draft, nom: e.target.value })} />
              </div>
              <SectionTitle>Coordonnées</SectionTitle>
              <div>
                <label style={S.label}>Email</label>
                <input style={S.input} type="email" value={draft.email || ''} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
              </div>
              <div>
                <label style={S.label}>Téléphone</label>
                <input style={S.input} value={draft.telephone || ''} onChange={(e) => setDraft({ ...draft, telephone: e.target.value })} />
              </div>
              <SectionTitle>Capital</SectionTitle>
              <div>
                <label style={S.label}>Nombre de parts</label>
                <input
                  style={S.input}
                  type="number"
                  min={0}
                  value={draft.nombreParts ?? 0}
                  onChange={(e) => setDraft({ ...draft, nombreParts: parseInt(e.target.value, 10) || 0 })}
                />
              </div>
              <div>
                <label style={S.label}>Montant des parts (€)</label>
                <input
                  style={S.input}
                  type="number"
                  min={0}
                  step="0.01"
                  value={draft.montantParts ?? 0}
                  onChange={(e) => setDraft({ ...draft, montantParts: parseFloat(e.target.value) || 0 })}
                />
              </div>
              <SectionTitle>Dates</SectionTitle>
              <div>
                <label style={S.label}>Date d&apos;entrée</label>
                <input style={S.input} value={draft.dateEntree || ''} onChange={(e) => setDraft({ ...draft, dateEntree: e.target.value })} placeholder="JJ/MM/AAAA" />
              </div>
              <div>
                <label style={S.label}>Date de sortie</label>
                <input style={S.input} value={draft.dateSortie || ''} onChange={(e) => setDraft({ ...draft, dateSortie: e.target.value })} placeholder="JJ/MM/AAAA" />
              </div>
              <SectionTitle>Adresse</SectionTitle>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={S.label}>Voie et complément</label>
                <input style={S.input} value={draft.adresse || ''} onChange={(e) => setDraft({ ...draft, adresse: e.target.value })} />
              </div>
              <div>
                <label style={S.label}>Code postal</label>
                <input style={S.input} value={draft.codePostal || ''} onChange={(e) => setDraft({ ...draft, codePostal: e.target.value })} />
              </div>
              <div>
                <label style={S.label}>Ville</label>
                <input style={S.input} value={draft.ville || ''} onChange={(e) => setDraft({ ...draft, ville: e.target.value })} />
              </div>
            </div>
          ) : (
            <div style={S.editGrid}>
              <SectionTitle>Société</SectionTitle>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={S.label}>Dénomination sociale</label>
                <input
                  style={S.input}
                  value={draft.societeDenomination || ''}
                  onChange={(e) => setDraft({ ...draft, societeDenomination: e.target.value })}
                />
              </div>
              <div>
                <label style={S.label}>SIRET</label>
                <input style={S.input} value={draft.societeSIRET || ''} onChange={(e) => setDraft({ ...draft, societeSIRET: e.target.value })} placeholder="14 chiffres" />
              </div>
              <div>
                <label style={S.label}>Forme juridique</label>
                <input style={S.input} value={draft.societeForme || ''} onChange={(e) => setDraft({ ...draft, societeForme: e.target.value })} />
              </div>
              <SectionTitle>Représentant</SectionTitle>
              <div>
                <label style={S.label}>Prénom</label>
                <input style={S.input} value={draft.representantPrenom || ''} onChange={(e) => setDraft({ ...draft, representantPrenom: e.target.value })} />
              </div>
              <div>
                <label style={S.label}>Nom</label>
                <input style={S.input} value={draft.representantNom || ''} onChange={(e) => setDraft({ ...draft, representantNom: e.target.value })} />
              </div>
              <div style={{ gridColumn: '1 / -1' }}>
                <label style={S.label}>Fonction</label>
                <input style={S.input} value={draft.representantFonction || ''} onChange={(e) => setDraft({ ...draft, representantFonction: e.target.value })} />
              </div>
              <SectionTitle>Capital</SectionTitle>
              <div>
                <label style={S.label}>Nombre de parts</label>
                <input
                  style={S.input}
                  type="number"
                  min={0}
                  value={draft.nombreParts ?? 0}
                  onChange={(e) => setDraft({ ...draft, nombreParts: parseInt(e.target.value, 10) || 0 })}
                />
              </div>
              <div>
                <label style={S.label}>Montant des parts (€)</label>
                <input
                  style={S.input}
                  type="number"
                  min={0}
                  step="0.01"
                  value={draft.montantParts ?? 0}
                  onChange={(e) => setDraft({ ...draft, montantParts: parseFloat(e.target.value) || 0 })}
                />
              </div>
              <SectionTitle>Dates</SectionTitle>
              <div>
                <label style={S.label}>Date d&apos;entrée</label>
                <input style={S.input} value={draft.dateEntree || ''} onChange={(e) => setDraft({ ...draft, dateEntree: e.target.value })} placeholder="JJ/MM/AAAA" />
              </div>
              <div>
                <label style={S.label}>Date de sortie</label>
                <input style={S.input} value={draft.dateSortie || ''} onChange={(e) => setDraft({ ...draft, dateSortie: e.target.value })} placeholder="JJ/MM/AAAA" />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
