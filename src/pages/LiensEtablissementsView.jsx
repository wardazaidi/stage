import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import LierEtablissementSocietePanel from '../components/LierEtablissementSocietePanel';
import { useAuth } from '../contexts/useAuth';
import {
  findKnownSiretEntryForLiens,
  getExercicesHubSnapshot,
  lierAuSiretPresentDansDossier,
  readExerciceEtablissementsHub,
  readExerciceParticipationsHub,
  persistExerciceJuridiqueParticipations,
  removeEtablissementLiensVersSiret,
  removeParticipationLiensVersSiret,
} from '../lib/storageKeys';
import { getDashboardModuleHref } from '../config/viewRegistry';
import {
  completenessEtablissement,
  completenessParticipation,
  computeEtablissementLiensIndicators,
  isParticipationFilialeRole,
  normSiret14,
} from '../lib/reseauTierUtils';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import {
  isHubRowDeletionForbidden,
  HUB_ROW_DELETE_MAX_COMPLETION_PERCENT,
} from '../lib/hubDeletionRules';
import {
  readPendingLienEntries,
  addPendingLienEntries,
  removePendingLienEntries,
  removePendingAfterSuccessfulLink,
  pendingLienStorageKey,
  isPendingLienSiretStorageKey,
} from '../lib/pendingLienSiretStorage';
import { NV, NVAssocies, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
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

function etabLinked(e) {
  const liens = Array.isArray(e?.etablissementLiens) ? e.etablissementLiens : [];
  return liens.length > 0 || e?.etablissementLie === true || e?.etablissementLie === 'true';
}

function participationLie(part) {
  const liens = Array.isArray(part?.participationLiens) ? part.participationLiens : [];
  return liens.length > 0 || part?.participationLie === true || part?.participationLie === 'true';
}

function siretDigits(raw) {
  return String(raw || '').replace(/\D/g, '');
}

/** SIREN (9 premiers chiffres du SIRET) = identifiant de la personne morale. */
function siren9FromSiretField(raw) {
  const d = siretDigits(raw);
  return d.length >= 9 ? d.slice(0, 9) : '';
}

/**
 * Règle de cohérence fiscale / juridique : participation et filiale portent sur d'autres sociétés (autres SIREN).
 * Siège et établissements secondaires du même SIREN que la société dossier → pas de Part./Fil.
 * Liens SIRET : tout établissement secondaire (même SIREN, hors ligne siège) est automatiquement lié au SIRET siège dans les données (voir badge Siège auto).
 */
function participationFilialeInterditesMemeSirenQueDossier(etab, siretPrincipalRaw) {
  const dossierSiren = siren9FromSiretField(siretPrincipalRaw || '');
  if (!dossierSiren) return false;
  const ligneSiren = siren9FromSiretField(etab?.siret || etab?.numeroSIRET || '');
  return !!(ligneSiren && ligneSiren === dossierSiren);
}

/** Même critères que Siège & établissements / hub : siège par code, libellé ou SIRET = siège juridique. */
function estSiegeLigneAnnuaire(etab, siretPrincipalRaw) {
  if (!etab || typeof etab !== 'object') return false;
  const code = String(etab.codeInterne || '');
  if (code.startsWith('ETAB_SIEGE_')) return true;
  const denom = String(etab.denomination || '').toLowerCase();
  if (denom.includes('siège social') || denom.includes('siege social')) return true;
  const ps = normSiret14(siretPrincipalRaw || '');
  const es = normSiret14(etab.siret || etab.numeroSIRET || '');
  return ps.length >= 14 && es.length >= 14 && ps === es;
}

/** Ligne siège : pas de liaison SIRET manuelle depuis cet écran (assistant « Lier »). */
function estLigneSiegeLiens(indicators, etab, siretPrincipalRaw) {
  if (!etab || !indicators) return false;
  return indicators.estFicheSocietePrincipale(etab) || estSiegeLigneAnnuaire(etab, siretPrincipalRaw);
}

/** Pas d’assistant « Lier » : siège dossier ou même SIREN que la société dossier (périmètre interne). */
function estLigneNonEligibleLienManuel(indicators, etab, siretPrincipalRaw) {
  if (!etab) return true;
  return (
    estLigneSiegeLiens(indicators, etab, siretPrincipalRaw) ||
    participationFilialeInterditesMemeSirenQueDossier(etab, siretPrincipalRaw)
  );
}

/** Établissement secondaire du même SIREN que le dossier (hors ligne siège) : rattachement automatique au SIRET siège en données. */
function estSecondaireInterneLieSiegeAuto(etab, siretPrincipalRaw, estLigneSiege) {
  if (estLigneSiege) return false;
  if (!participationFilialeInterditesMemeSirenQueDossier(etab, siretPrincipalRaw)) return false;
  if (etab?.ignoreAutoLienSiege === true) return false;
  return true;
}

/** Chaîne de recherche à partir des liens SIRET affichés sur la fiche. */
function haystackLiensEtab(e) {
  const liens = Array.isArray(e?.etablissementLiens) ? e.etablissementLiens : [];
  return liens
    .map((l) => [l?.siret, l?.denomination, siretDigits(l?.siret)].filter(Boolean).join(' '))
    .join(' ');
}

function haystackLiensParticipation(p) {
  const liens = Array.isArray(p?.participationLiens) ? p.participationLiens : [];
  return liens
    .map((l) => [l?.siret, l?.denomination, siretDigits(l?.siret)].filter(Boolean).join(' '))
    .join(' ');
}

/** Au moins un lien SIRET normalisé égal au SIRET siège cible (14 ch.). */
function liensArrayContainsSiretNorm(liensArr, siegeNorm14) {
  if (!siegeNorm14 || siegeNorm14.length !== 14) return false;
  const arr = Array.isArray(liensArr) ? liensArr : [];
  return arr.some((l) => normSiret14(l?.siret || '') === siegeNorm14);
}

/** Rendu colonne Liens SIRET : compteur + détail des SIRET (toujours aligné sur `etablissementLiens`). */
function LiensSiretColumnBody({
  liensArr,
  linked,
  secondaireLieSiegeAuto,
  siretPrincipal,
  format,
  memeSirenDossier,
}) {
  const n = liensArr.length;
  const preview = liensArr.slice(0, 4);
  const rest = n - preview.length;
  const titreCol =
    secondaireLieSiegeAuto && siretPrincipal
      ? `Secondaire interne : lien automatique vers le siège ${format(siretPrincipal)} inclus dans la liste ci-dessous (${n} lien(s)).`
      : linked && n > 0
        ? `${n} lien(s) SIRET sur cette fiche.`
        : linked && n === 0
          ? 'Statut « lié » sans détail en liste — enregistrez depuis Siège & établissements ou rouvrez la vue.'
          : memeSirenDossier
            ? 'Même SIREN que la société dossier : pas de liaison manuelle « Lier » ; rattachement automatique ou réglage depuis Siège & établissements (case Lié).'
            : 'Aucun lien — utilisez « Lier » si la fiche est à 100 % (autres sociétés du dossier, hors même SIREN).';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 6 }} title={titreCol}>
      <span style={{ fontVariantNumeric: 'tabular-nums', fontWeight: 800, color: linked || n > 0 ? '#0f172a' : '#94a3b8' }}>{n}</span>
      {preview.map((l, li) => (
        <span
          key={`${li}-${siretDigits(l?.siret)}`}
          style={{
            fontSize: 10,
            color: '#475569',
            fontVariantNumeric: 'tabular-nums',
            display: 'block',
            maxWidth: 152,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
          title={`${String(l?.denomination || '').trim() || '—'} — ${format(l?.siret)}`}
        >
          {format(l?.siret)}
        </span>
      ))}
      {rest > 0 ? (
        <span style={{ fontSize: 10, fontWeight: 700, color: '#64748b' }}>+{rest}</span>
      ) : null}
      {secondaireLieSiegeAuto ? (
        <span
          style={{
            display: 'inline-block',
            padding: '2px 8px',
            borderRadius: 6,
            fontSize: 10,
            fontWeight: 700,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
            background: '#e0f2fe',
            color: '#0369a1',
            border: '1px solid rgba(14, 165, 233, 0.35)',
          }}
          title="Tout établissement secondaire du même SIREN que le dossier est lié automatiquement au SIRET du siège."
        >
          Siège auto
        </span>
      ) : null}
    </div>
  );
}

/** Affiche le SIRET avec les 9 premiers chiffres (SIREN) séparés du reste (NIC). */
function formatSiretDisplay(raw) {
  const d = siretDigits(raw);
  if (!d) return '—';
  if (d.length <= 9) return d;
  return `${d.slice(0, 9)} ${d.slice(9)}`;
}

function genererCodeInterneParticipation() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 50; i += 1) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

/** Rattache une participation à une ligne société du référentiel (SIRET 14 d’abord, sinon dénomination). */
function findParticipationIndexForEtab(participations, etab) {
  if (!Array.isArray(participations) || !etab) return -1;
  const se = normSiret14(etab.siret || '');
  if (se.length >= 14) {
    const bySiret = participations.findIndex((p) => normSiret14(p?.siret || '') === se);
    if (bySiret >= 0) return bySiret;
  }
  const denom = String(etab.denomination || '').trim().toLowerCase();
  if (!denom) return -1;
  return participations.findIndex((p) => {
    const sd = String(p?.societe || '').trim().toLowerCase();
    if (sd !== denom) return false;
    const sp = normSiret14(p?.siret || '');
    return sp.length === 0 || sp === se;
  });
}

function findParticipationIndexByCodeInterne(participations, codeInterne) {
  const c = String(codeInterne || '').trim();
  if (!c) return -1;
  return participations.findIndex((p) => String(p?.codeInterne || '').trim() === c);
}

function participationFromEtablissement(etab, { filiale }) {
  const siret = String(etab?.siret || '').replace(/\s/g, '');
  const siren = siret.length >= 9 ? siret.slice(0, 9) : '';
  return {
    codeInterne: genererCodeInterneParticipation(),
    societe: String(etab?.denomination || '').trim(),
    forme: '',
    siren,
    siret,
    pourcentageCapital: '',
    pourcentageVote: '',
    role: filiale ? 'Filiale' : 'Participation',
    participationLiens: [],
    participationLie: false,
    dateSortie: '',
  };
}

const FILTER_OPTIONS = [
  { id: 'all', label: 'Tous' },
  { id: 'unlinked', label: 'Sans lien SIRET' },
  { id: 'linked', label: 'Avec lien(s)' },
  { id: 'croise', label: 'Lien croisé' },
  { id: 'partage', label: 'SIRET partagé' },
  { id: 'siege', label: 'Fiche = siège société' },
  { id: 'participation', label: 'Classé participation' },
  { id: 'filiale', label: 'Classé filiale' },
];

const S = {
  ...NV,
  headerIcon: headerIconGradient('#0ea5e9', '#0284c7'),
  btnPrimary: btnPrimaryGradient('#0ea5e9', '#0284c7'),
  bannerMuted: {
    padding: '14px 18px',
    borderRadius: 12,
    background: '#f0f9ff',
    border: '1px solid rgba(14, 165, 233, 0.25)',
    fontSize: 13,
    color: '#0c4a6e',
    lineHeight: 1.55,
  },
  badge: {
    display: 'inline-block',
    marginRight: 6,
    marginBottom: 4,
    padding: '2px 8px',
    borderRadius: 6,
    fontSize: 10,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  /** Ligne société = siège du dossier (référentiel Établissements, style teal) */
  trSiegeLien: {
    boxShadow: 'inset 5px 0 0 #0d9488',
  },
  tdSiegeLien: {
    background: 'linear-gradient(90deg, rgba(236, 253, 245, 0.95) 0%, rgba(255, 255, 255, 0.35) 48%, transparent 100%)',
    borderBottom: '1px solid rgba(13, 148, 136, 0.18)',
  },
  siegeLigneHint: {
    display: 'block',
    marginTop: 6,
    fontSize: 9,
    fontWeight: 800,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#0f766e',
  },
  siegeBadgeStrong: {
    display: 'inline-block',
    padding: '4px 10px',
    borderRadius: 999,
    fontSize: 10,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: '#0f766e',
    background: 'rgba(20, 184, 166, 0.28)',
    border: '1px solid rgba(13, 148, 136, 0.4)',
  },
  /** Bandeau actions automatiques (plus visible que les boutons du header). */
  automationStripLiens: {
    marginBottom: 18,
    padding: '16px 18px',
    borderRadius: 14,
    border: '2px solid rgba(13, 148, 136, 0.5)',
    background: 'linear-gradient(135deg, rgba(236, 253, 245, 0.98) 0%, rgba(240, 253, 250, 0.85) 45%, #ffffff 100%)',
    boxShadow: '0 6px 24px rgba(13, 148, 136, 0.12)',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
  },
  automationStripLier: {
    marginBottom: 18,
    padding: '16px 18px',
    borderRadius: 14,
    border: '2px solid rgba(220, 38, 38, 0.42)',
    background: 'linear-gradient(135deg, rgba(254, 242, 242, 0.98) 0%, rgba(255, 247, 237, 0.45) 50%, #ffffff 100%)',
    boxShadow: '0 6px 24px rgba(185, 28, 28, 0.12)',
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 14,
  },
  automationStripTitle: {
    flex: '1 1 140px',
    margin: 0,
    fontSize: 13,
    fontWeight: 900,
    letterSpacing: '0.06em',
    textTransform: 'uppercase',
    color: '#0f172a',
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  automationStripBtnWrap: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    flex: '3 1 280px',
    justifyContent: 'flex-end',
  },
  btnAutoLarge: {
    padding: '12px 22px',
    fontSize: 14,
    fontWeight: 800,
    borderRadius: 11,
    cursor: 'pointer',
    lineHeight: 1.35,
    boxSizing: 'border-box',
    minHeight: 46,
  },
};

export default function LiensEtablissementsView({ variant = 'full' } = {}) {
  const lierFocus = variant === 'lierFocus';
  const routeSelfViewId = lierFocus ? 'lierSiret' : 'liensEtablissements';
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const socCode = readSocCode(currentSociete);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;

  const [rows, setRows] = useState([]);
  const [siretPrincipal, setSiretPrincipal] = useState('');
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [filterKind, setFilterKind] = useState('all');
  const [selected, setSelected] = useState(() => new Set());
  /** Assistant « lier » fusionné dans cette vue (plus de route séparée côté menu). */
  const [lierSession, setLierSession] = useState(null);
  const lierPanelAnchorRef = useRef(null);

  useLayoutEffect(() => {
    if (!lierSession) return;
    const el = lierPanelAnchorRef.current;
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [lierSession]);
  const [participationRows, setParticipationRows] = useState([]);
  const [partBusy, setPartBusy] = useState(false);
  /** Incrémenté après lecture/écriture file locale « liaison en attente ». */
  const [pendingBump, setPendingBump] = useState(0);
  const [autoLinkSiegeBusy, setAutoLinkSiegeBusy] = useState(false);
  const [autoDelierSiegeBusy, setAutoDelierSiegeBusy] = useState(false);

  const reload = useCallback(() => {
    if (!user?.id || !socCode || !activeId) {
      setRows([]);
      setParticipationRows([]);
      setSiretPrincipal('');
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    const r = readExerciceEtablissementsHub(user.id, socCode, activeId);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setRows([]);
      setParticipationRows([]);
      setLoading(false);
      return;
    }
    setRows(Array.isArray(r.etablissements) ? r.etablissements : []);
    setSiretPrincipal(r.siretSocietePrincipal || '');
    setExerciceMeta(r.exerciceSnapshot || null);

    const rp = readExerciceParticipationsHub(user.id, socCode, activeId);
    if (!rp.success) {
      setParticipationRows([]);
    } else {
      setParticipationRows(Array.isArray(rp.participations) ? rp.participations : []);
    }
    setLoading(false);
  }, [user?.id, socCode, activeId]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  useEffect(() => {
    if (!lierFocus) return;
    const st = location.state && typeof location.state === 'object' ? location.state : {};
    const raw = Array.isArray(st.indices) ? st.indices : [];
    const indices = raw.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0);
    if (indices.length === 0) return;
    const rv = typeof st.returnView === 'string' ? st.returnView : routeSelfViewId;
    const kind = st.kind === 'participation' ? 'participation' : 'etab';
    setLierSession({ kind, indices, returnView: rv });
    navigate(location.pathname, { replace: true, state: {} });
  }, [lierFocus, location.pathname, location.state, navigate, routeSelfViewId]);

  useEffect(() => {
    const bumpHubRefresh = () => {
      reload();
      requestAnimationFrame(() => reload());
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bumpHubRefresh);
    window.addEventListener(FINAXIS_EVENT.API_CACHE_READY, bumpHubRefresh);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bumpHubRefresh);
      window.removeEventListener(FINAXIS_EVENT.API_CACHE_READY, bumpHubRefresh);
    };
  }, [reload]);

  /** File « liaison en attente » : même onglet + autres onglets (localStorage). */
  useEffect(() => {
    const bumpPending = () => setPendingBump((b) => b + 1);
    const onStorage = (e) => {
      if (isPendingLienSiretStorageKey(e.key)) bumpPending();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('finaxis:pendingLienSiretChanged', bumpPending);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('finaxis:pendingLienSiretChanged', bumpPending);
    };
  }, []);

  const indicators = useMemo(
    () => computeEtablissementLiensIndicators(rows, normSiret14(siretPrincipal)),
    [rows, siretPrincipal]
  );

  const participationIdxByEtabIdx = useMemo(() => {
    const m = {};
    rows.forEach((e, idx) => {
      m[idx] = findParticipationIndexForEtab(participationRows, e);
    });
    return m;
  }, [rows, participationRows]);

  /** Retire siège et lignes même SIREN (non éligibles à « Lier ») d’une sélection résiduelle. */
  useEffect(() => {
    if (rows.length === 0) return;
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set();
      let dropped = false;
      prev.forEach((idx) => {
        const e = rows[idx];
        if (!e || estLigneNonEligibleLienManuel(indicators, e, siretPrincipal)) dropped = true;
        else next.add(idx);
      });
      if (!dropped) return prev;
      return next;
    });
  }, [rows, siretPrincipal, indicators]);

  /** Exclut siège et lignes même SIREN d’une session assistant ouverte via navigation (state). */
  useEffect(() => {
    const sessKind = lierSession?.kind || 'etab';
    if (sessKind === 'participation') return;
    if (!lierSession?.indices?.length || loading || rows.length === 0) return;
    const raw = lierSession.indices;
    const filteredIdx = raw.filter((idx) => {
      const e = rows[idx];
      return e && !estLigneNonEligibleLienManuel(indicators, e, siretPrincipal);
    });
    if (filteredIdx.length === raw.length) return;
    if (filteredIdx.length === 0) {
      const hadSiege = raw.some((idx) => {
        const e = rows[idx];
        return e && estLigneSiegeLiens(indicators, e, siretPrincipal);
      });
      const hadMemeSiren = raw.some((idx) => {
        const e = rows[idx];
        return (
          e &&
          !estLigneSiegeLiens(indicators, e, siretPrincipal) &&
          participationFilialeInterditesMemeSirenQueDossier(e, siretPrincipal)
        );
      });
      toast.info(
        hadSiege
          ? 'Le siège social ne peut pas être lié à un autre SIRET depuis cet écran.'
          : hadMemeSiren
            ? 'Les lignes au même SIREN que la société dossier ne sont pas éligibles à la liaison manuelle « Lier » (périmètre interne).'
            : 'Aucune ligne éligible pour la liaison dans cette sélection.'
      );
      setLierSession(null);
      return;
    }
    toast.info(
      'Certaines lignes ont été exclues : siège social ou même SIREN que le dossier — la liaison manuelle ne s’applique pas à ce périmètre.'
    );
    setLierSession((s) => (s ? { ...s, indices: filteredIdx } : null));
  }, [lierSession, rows, loading, indicators, siretPrincipal]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .map((e, idx) => ({ e, idx }))
      .filter(({ e, idx }) => {
        const linked = etabLinked(e);
        const pct = completenessEtablissement(e);
        const croise = !!indicators.croiseByIdx[idx];
        const partage = !!indicators.partageByIdx[idx];
        const siege = estLigneSiegeLiens(indicators, e, siretPrincipal);
        const pi = participationIdxByEtabIdx[idx];
        const part = pi >= 0 ? participationRows[pi] : null;
        const estPart = pi >= 0;
        const estFil = part ? isParticipationFilialeRole(part) : false;

        if (filterKind === 'linked' && !linked) return false;
        if (filterKind === 'unlinked' && linked) return false;
        if (filterKind === 'croise' && !croise) return false;
        if (filterKind === 'partage' && !partage) return false;
        if (filterKind === 'siege' && !siege) return false;
        if (filterKind === 'participation' && !estPart) return false;
        if (filterKind === 'filiale' && !estFil) return false;

        if (!needle) return true;
        const hay = [
          e.denomination,
          siretDigits(e.siret || e.numeroSIRET || e.siren || ''),
          e.siret,
          e.ville,
          e.activite,
          String(idx + 1),
          `${pct}`,
          haystackLiensEtab(e),
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return hay.includes(needle);
      });
  }, [rows, q, filterKind, indicators, participationIdxByEtabIdx, participationRows, siretPrincipal]);

  /** Participations sans ligne assortie aux fiches Établissements (SIRET / dénomination). */
  const orphanParticipationEntries = useMemo(() => {
    const claimed = new Set();
    Object.keys(participationIdxByEtabIdx).forEach((k) => {
      const pi = participationIdxByEtabIdx[k];
      if (pi >= 0) claimed.add(pi);
    });
    return participationRows
      .map((p, pi) => ({ p, pi }))
      .filter(({ pi }) => !claimed.has(pi));
  }, [participationRows, participationIdxByEtabIdx]);

  const orphanFiltered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return orphanParticipationEntries.filter(({ p, pi }) => {
      const plink = participationLie(p);
      const estFil = isParticipationFilialeRole(p);

      if (filterKind === 'linked' && !plink) return false;
      if (filterKind === 'unlinked' && plink) return false;
      if (filterKind === 'croise' || filterKind === 'partage' || filterKind === 'siege') return false;
      if (filterKind === 'filiale' && !estFil) return false;

      if (!needle) return true;
      const pct = completenessParticipation(p);
      const hay = [p.societe, p.siren, siretDigits(p.siret || p.siren || ''), p.siret, p.role, String(pi + 1), `${pct}`, haystackLiensParticipation(p)]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(needle);
    });
  }, [orphanParticipationEntries, q, filterKind]);

  const mergedFilteredRows = useMemo(
    () => [
      ...filtered.map((r) => ({ kind: 'etab', e: r.e, idx: r.idx })),
      ...orphanFiltered.map(({ p, pi }) => ({ kind: 'orphan', p, pi })),
    ],
    [filtered, orphanFiltered]
  );

  const pendingEntries = useMemo(
    () => readPendingLienEntries(user?.id, socCode, activeId),
    [user?.id, socCode, activeId, pendingBump]
  );

  const pendingKeySet = useMemo(
    () => new Set(pendingEntries.map((e) => pendingLienStorageKey(e.kind, e.codeInterne))),
    [pendingEntries]
  );

  /** Tableau affiché et périmètre des actions en lot : vue Liens = hors file ; vue « Lier » = uniquement la file. */
  const mergedRowsScope = useMemo(() => {
    if (!lierFocus) {
      return mergedFilteredRows.filter((row) => {
        if (row.kind === 'etab') {
          const c = String(row.e?.codeInterne || '').trim();
          if (!c) return true;
          return !pendingKeySet.has(pendingLienStorageKey('etab', c));
        }
        const c = String(row.p?.codeInterne || '').trim();
        if (!c) return true;
        return !pendingKeySet.has(pendingLienStorageKey('participation', c));
      });
    }
    return mergedFilteredRows.filter((row) => {
      if (row.kind === 'etab') {
        const c = String(row.e?.codeInterne || '').trim();
        return c && pendingKeySet.has(pendingLienStorageKey('etab', c));
      }
      const c = String(row.p?.codeInterne || '').trim();
      return c && pendingKeySet.has(pendingLienStorageKey('participation', c));
    });
  }, [lierFocus, mergedFilteredRows, pendingKeySet]);

  /** Vue « Lier » : périmètre et cible pour liaison en masse au SIRET siège du dossier. */
  const autoLinkSiegeStats = useMemo(() => {
    const empty = {
      siegeNorm: '',
      entry: null,
      etabIndices: [],
      participationIndices: [],
      total: 0,
    };
    if (!lierFocus || !user?.id || !socCode || !activeId) return empty;
    const siegeNorm = normSiret14(siretPrincipal || '');
    if (!siegeNorm || siegeNorm.length !== 14) return empty;
    const entry = findKnownSiretEntryForLiens(user.id, socCode, activeId, siegeNorm);
    const etabIndices = [];
    const participationIndices = [];
    mergedRowsScope.forEach((row) => {
      if (row.kind === 'etab') {
        const { e, idx } = row;
        if (!e) return;
        if (completenessEtablissement(e) !== 100) return;
        if (estLigneNonEligibleLienManuel(indicators, e, siretPrincipal)) return;
        const own = normSiret14(e.siret || e.numeroSIRET || '');
        if (own === siegeNorm) return;
        const cid = String(e.codeInterne || '').trim();
        if (!cid) return;
        etabIndices.push(idx);
      } else {
        const { p, pi } = row;
        if (!p || partBusy) return;
        if (completenessParticipation(p) !== 100) return;
        if (participationLie(p)) return;
        const own = normSiret14(p.siret || '');
        if (own === siegeNorm) return;
        const cid = String(p.codeInterne || '').trim();
        if (!cid) return;
        participationIndices.push(pi);
      }
    });
    etabIndices.sort((a, b) => a - b);
    participationIndices.sort((a, b) => a - b);
    return {
      siegeNorm,
      entry,
      etabIndices,
      participationIndices,
      total: etabIndices.length + participationIndices.length,
    };
  }, [
    lierFocus,
    user?.id,
    socCode,
    activeId,
    siretPrincipal,
    mergedRowsScope,
    indicators,
    partBusy,
  ]);

  /** Lignes visibles qui ont au moins un lien vers le SIRET siège du dossier (délier en masse). */
  const autoDelierSiegeStats = useMemo(() => {
    const empty = { siegeNorm: '', etabIndices: [], participationIndices: [], total: 0 };
    if (!user?.id || !socCode || !activeId) return empty;
    const siegeNorm = normSiret14(siretPrincipal || '');
    if (!siegeNorm || siegeNorm.length !== 14) return empty;
    const etabIndices = [];
    const participationIndices = [];
    mergedRowsScope.forEach((row) => {
      if (row.kind === 'etab') {
        const { e, idx } = row;
        if (!e) return;
        const liensArr = e.etablissementLiens;
        if (liensArrayContainsSiretNorm(liensArr, siegeNorm)) etabIndices.push(idx);
      } else {
        const { p, pi } = row;
        if (!p || partBusy) return;
        const liensArr = p.participationLiens;
        if (liensArrayContainsSiretNorm(liensArr, siegeNorm)) participationIndices.push(pi);
      }
    });
    etabIndices.sort((a, b) => a - b);
    participationIndices.sort((a, b) => a - b);
    return {
      siegeNorm,
      etabIndices,
      participationIndices,
      total: etabIndices.length + participationIndices.length,
    };
  }, [user?.id, socCode, activeId, siretPrincipal, mergedRowsScope, partBusy]);

  /** Les lignes passées en file disparaissent d’ici : retirer leur indice de la sélection. */
  useEffect(() => {
    if (lierFocus) return;
    setSelected((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set();
      prev.forEach((idx) => {
        const e = rows[idx];
        const c = e ? String(e.codeInterne || '').trim() : '';
        if (c && pendingKeySet.has(pendingLienStorageKey('etab', c))) {
          changed = true;
          return;
        }
        next.add(idx);
      });
      return changed ? next : prev;
    });
  }, [lierFocus, pendingKeySet, rows]);

  const persistParticipationsList = useCallback(
    (nextList) => {
      if (!user?.id || !socCode || !activeId) return;
      setPartBusy(true);
      try {
        const r = persistExerciceJuridiqueParticipations(user.id, socCode, activeId, nextList);
        if (!r.success) {
          toast.error(r.error || 'Enregistrement participations impossible.');
          return;
        }
        toast.success('Classement mis à jour — les vues Participations et Filiales utilisent ces données.');
        reload();
      } finally {
        setPartBusy(false);
      }
    },
    [user?.id, socCode, activeId, reload]
  );

  const toggleParticipationForEtab = useCallback(
    (etabIdx, checked) => {
      const etab = rows[etabIdx];
      if (!etab || partBusy) return;
      const fiscalLock = participationFilialeInterditesMemeSirenQueDossier(etab, siretPrincipal);
      if (fiscalLock && checked) {
        toast.info(
          'Règle fiscale : Participations et Filiales concernent d’autres sociétés (autre SIREN). Les lignes du même SIREN que la société dossier ne sont pas concernées.'
        );
        return;
      }
      const pi = findParticipationIndexForEtab(participationRows, etab);
      const next = participationRows.map((p) => ({ ...p }));

      if (checked) {
        if (pi >= 0) return;
        if (!String(etab.denomination || '').trim()) {
          toast.info('Indiquez une dénomination pour cette société (vue Établissements) avant de créer une participation.');
          return;
        }
        next.push(participationFromEtablissement(etab, { filiale: false }));
      } else if (pi >= 0) {
        const pct = completenessParticipation(next[pi]);
        if (isHubRowDeletionForbidden(pct)) {
          toast.error(
            `Complétude ${pct}% (> ${HUB_ROW_DELETE_MAX_COMPLETION_PERCENT} %) : impossible de retirer la participation ici. Définissez une date de sortie dans Participations ou Filiales.`
          );
          return;
        }
        next.splice(pi, 1);
      } else {
        return;
      }
      persistParticipationsList(next);
    },
    [rows, participationRows, partBusy, persistParticipationsList, siretPrincipal]
  );

  const toggleFilialeForEtab = useCallback(
    (etabIdx, checked) => {
      const etab = rows[etabIdx];
      if (!etab || partBusy) return;
      const fiscalLockFil = participationFilialeInterditesMemeSirenQueDossier(etab, siretPrincipal);
      if (fiscalLockFil && checked) {
        toast.info(
          'Règle fiscale : Participations et Filiales concernent d’autres sociétés (autre SIREN). Les lignes du même SIREN que la société dossier ne sont pas concernées.'
        );
        return;
      }
      const next = participationRows.map((p) => ({ ...p }));
      let pi = findParticipationIndexForEtab(next, etab);

      if (checked) {
        if (pi < 0) {
          if (!String(etab.denomination || '').trim()) {
            toast.info('Indiquez une dénomination pour cette société (vue Établissements) avant de classer en filiale.');
            return;
          }
          next.push(participationFromEtablissement(etab, { filiale: true }));
        } else {
          next[pi] = { ...next[pi], role: 'Filiale' };
        }
      } else if (pi >= 0) {
        next[pi] = { ...next[pi], role: 'Participation' };
      } else {
        return;
      }
      persistParticipationsList(next);
    },
    [rows, participationRows, partBusy, persistParticipationsList, siretPrincipal]
  );

  const toggleParticipationForParticipationIndex = useCallback(
    (participationIdx, checked) => {
      if (partBusy) return;
      if (checked) return;
      const next = participationRows.map((p) => ({ ...p }));
      if (participationIdx < 0 || participationIdx >= next.length) return;
      const pct = completenessParticipation(next[participationIdx]);
      if (isHubRowDeletionForbidden(pct)) {
        toast.error(
          `Complétude ${pct}% (> ${HUB_ROW_DELETE_MAX_COMPLETION_PERCENT} %) : suppression impossible depuis Liens des sociétés. Définissez une date de sortie dans Participations ou Filiales.`
        );
        return;
      }
      next.splice(participationIdx, 1);
      persistParticipationsList(next);
    },
    [partBusy, participationRows, persistParticipationsList]
  );

  const toggleFilialeForParticipationIndex = useCallback(
    (participationIdx, checked) => {
      if (partBusy) return;
      const next = participationRows.map((p) => ({ ...p }));
      if (participationIdx < 0 || participationIdx >= next.length) return;
      if (checked) {
        next[participationIdx] = { ...next[participationIdx], role: 'Filiale' };
      } else {
        next[participationIdx] = { ...next[participationIdx], role: 'Participation' };
      }
      persistParticipationsList(next);
    },
    [partBusy, participationRows, persistParticipationsList]
  );

  /** Part. / Fil. en lot sur les lignes visibles (filtre + recherche ; vue Lier = lignes en attente uniquement). */
  const bulkPartCheckAllFiltered = useCallback(() => {
    if (partBusy || mergedRowsScope.length === 0) return;
    const next = participationRows.map((p) => ({
      ...p,
      participationLiens: Array.isArray(p.participationLiens) ? [...p.participationLiens] : [],
    }));
    let skippedNoDenom = 0;
    let skippedFiscal = 0;
    mergedRowsScope.forEach((row) => {
      if (row.kind !== 'etab') return;
      if (participationFilialeInterditesMemeSirenQueDossier(row.e, siretPrincipal)) {
        skippedFiscal += 1;
        return;
      }
      if (findParticipationIndexForEtab(next, row.e) >= 0) return;
      if (!String(row.e.denomination || '').trim()) {
        skippedNoDenom += 1;
        return;
      }
      next.push(participationFromEtablissement(row.e, { filiale: false }));
    });
    if (skippedNoDenom > 0) {
      toast.info(`${skippedNoDenom} société(s) sans dénomination — complétez les fiches Établissements ou la ligne avant le classement.`);
    }
    if (skippedFiscal > 0) {
      toast.info(
        `${skippedFiscal} ligne(s) ignorée(s) — même SIREN que la société dossier : pas de participation / filiale (règle fiscale).`
      );
    }
    persistParticipationsList(next);
  }, [partBusy, mergedRowsScope, participationRows, persistParticipationsList, siretPrincipal]);

  const bulkPartUncheckAllFiltered = useCallback(() => {
    if (partBusy || mergedRowsScope.length === 0) return;
    const removePi = new Set();
    mergedRowsScope.forEach((row) => {
      if (row.kind === 'etab') {
        const pi = findParticipationIndexForEtab(participationRows, row.e);
        if (pi >= 0) removePi.add(pi);
      } else {
        removePi.add(row.pi);
      }
    });
    let blocked = 0;
    const removable = [];
    removePi.forEach((i) => {
      const p = participationRows[i];
      if (!p) return;
      if (isHubRowDeletionForbidden(completenessParticipation(p))) blocked += 1;
      else removable.push(i);
    });
    if (blocked > 0) {
      toast.error(
        `${blocked} ligne(s) au-delà de ${HUB_ROW_DELETE_MAX_COMPLETION_PERCENT} % de complétude : non retirée(s). Définissez une date de sortie dans Participations ou Filiales.`
      );
    }
    if (removable.length === 0) return;
    const drop = new Set(removable);
    const next = participationRows.filter((_, i) => !drop.has(i));
    persistParticipationsList(next);
  }, [partBusy, mergedRowsScope, participationRows, persistParticipationsList]);

  const bulkFilCheckAllFiltered = useCallback(() => {
    if (partBusy || mergedRowsScope.length === 0) return;
    const next = participationRows.map((p) => ({ ...p }));
    let skippedNoDenom = 0;
    let skippedFiscalFil = 0;
    mergedRowsScope.forEach((row) => {
      if (row.kind === 'etab') {
        if (participationFilialeInterditesMemeSirenQueDossier(row.e, siretPrincipal)) {
          skippedFiscalFil += 1;
          return;
        }
        let pi = findParticipationIndexForEtab(next, row.e);
        if (pi < 0) {
          if (!String(row.e.denomination || '').trim()) {
            skippedNoDenom += 1;
            return;
          }
          next.push(participationFromEtablissement(row.e, { filiale: true }));
        } else {
          next[pi] = { ...next[pi], role: 'Filiale' };
        }
      } else {
        const pi = findParticipationIndexByCodeInterne(next, row.p.codeInterne);
        if (pi >= 0) next[pi] = { ...next[pi], role: 'Filiale' };
      }
    });
    if (skippedNoDenom > 0) {
      toast.info(`${skippedNoDenom} société(s) sans dénomination ignorée(s) pour le classement filiale.`);
    }
    if (skippedFiscalFil > 0) {
      toast.info(
        `${skippedFiscalFil} ligne(s) ignorée(s) — même SIREN que la société dossier : pas de filiale / participation (règle fiscale).`
      );
    }
    persistParticipationsList(next);
  }, [partBusy, mergedRowsScope, participationRows, persistParticipationsList, siretPrincipal]);

  const bulkFilUncheckAllFiltered = useCallback(() => {
    if (partBusy || mergedRowsScope.length === 0) return;
    const next = participationRows.map((p) => ({ ...p }));
    mergedRowsScope.forEach((row) => {
      if (row.kind === 'etab') {
        const pi = findParticipationIndexForEtab(next, row.e);
        if (pi >= 0 && isParticipationFilialeRole(next[pi])) {
          next[pi] = { ...next[pi], role: 'Participation' };
        }
      } else {
        const pi = findParticipationIndexByCodeInterne(next, row.p.codeInterne);
        if (pi >= 0 && isParticipationFilialeRole(next[pi])) {
          next[pi] = { ...next[pi], role: 'Participation' };
        }
      }
    });
    persistParticipationsList(next);
  }, [partBusy, mergedRowsScope, participationRows, persistParticipationsList]);

  const toggleOne = (idx) => {
    const e = rows[idx];
    if (lierFocus) {
      if (e && estLigneSiegeLiens(indicators, e, siretPrincipal)) {
        toast.info('Le siège social ne peut pas être inclus dans une liaison manuelle depuis cet écran.');
        return;
      }
      if (e && participationFilialeInterditesMemeSirenQueDossier(e, siretPrincipal)) {
        toast.info(
          'Les lignes au même SIREN que la société dossier ne peuvent pas être incluses dans une liaison manuelle « Lier » (périmètre interne).'
        );
        return;
      }
    }
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const selectAllFiltered = () => {
    const next = new Set();
    if (lierFocus) {
      mergedRowsScope.forEach((row) => {
        if (row.kind !== 'etab') return;
        const { e, idx } = row;
        if (!estLigneNonEligibleLienManuel(indicators, e, siretPrincipal)) next.add(idx);
      });
    } else {
      mergedRowsScope.forEach((row) => {
        if (row.kind !== 'etab') return;
        next.add(row.idx);
      });
    }
    setSelected(next);
  };

  const clearSelection = () => setSelected(new Set());

  /** Vue Liens : ajoute à la file locale sans ouvrir l’assistant (finalisation dans « Lier les sociétés »). */
  const enqueueLierBulk = () => {
    if (!user?.id || !socCode || !activeId) return;
    const raw = Array.from(selected);
    const complete = raw.filter((idx) => completenessEtablissement(rows[idx]) === 100).sort((a, b) => a - b);
    const indices = complete.filter((idx) => {
      const e = rows[idx];
      return e && !estLigneNonEligibleLienManuel(indicators, e, siretPrincipal);
    });
    const skippedIncomplete = raw.length - complete.length;
    const skippedNonEligible = complete.length - indices.length;

    if (indices.length === 0) {
      if (complete.length === 0) {
        toast.info(
          skippedIncomplete > 0
            ? `${skippedIncomplete} ligne(s) ignorée(s) — complétude inférieure à 100 %. Sélectionnez des sociétés à 100 % et hors périmètre interne (siège ou même SIREN dossier).`
            : 'Sélectionnez au moins une société à 100 % de complétude, hors siège social et hors même SIREN que la société dossier.'
        );
      } else {
        toast.info(
          'Aucune ligne éligible : le siège et les fiches au même SIREN que la société dossier ne peuvent pas être mises en attente pour une liaison manuelle.'
        );
      }
      return;
    }
    if (skippedIncomplete > 0) {
      toast.info(`${skippedIncomplete} ligne(s) ignorée(s) — complétude inférieure à 100 %.`);
    }
    if (skippedNonEligible > 0) {
      toast.info(
        `${skippedNonEligible} ligne(s) ignorée(s) — siège ou même SIREN dossier : non éligible(s).`
      );
    }
    const needPending = indices.filter((idx) => {
      const row = rows[idx];
      return row && !etabLinked(row);
    });
    const alreadyLinkedIdx = indices.filter((idx) => {
      const row = rows[idx];
      return row && etabLinked(row);
    });
    if (alreadyLinkedIdx.length > 0) {
      setSelected((prev) => {
        const next = new Set(prev);
        alreadyLinkedIdx.forEach((i) => next.add(i));
        return next;
      });
      toast.info(
        `${alreadyLinkedIdx.length} ligne(s) déjà liée(s) : case de sélection cochée, pas de mise en attente.`
      );
    }
    const entries = needPending
      .map((idx) => ({
        kind: 'etab',
        codeInterne: String(rows[idx]?.codeInterne || '').trim(),
      }))
      .filter((x) => x.codeInterne);
    if (entries.length === 0) {
      if (needPending.length > 0) {
        toast.error('Identifiants de lignes manquants — enregistrez les établissements puis réessayez.');
      }
      return;
    }
    addPendingLienEntries(user.id, socCode, activeId, entries);
    toast.success(
      `${entries.length} ligne(s) en file — elles quittent ce tableau ; ouvrez « Lier les sociétés (SIRET) » pour choisir le SIRET à lier.`
    );
    setPendingBump((b) => b + 1);
  };

  /**
   * Sans sélection : parcourt le tableau visible (filtre + recherche), applique les mêmes règles que la mise en file manuelle,
   * puis ouvre « Lier les sociétés » lorsqu’au moins une entrée a été ajoutée à la file.
   */
  const autoEnqueueAllEligibleVisible = () => {
    if (!user?.id || !socCode || !activeId || lierFocus) return;

    let skippedIncomplete = 0;
    let skippedNonEligible = 0;
    let skippedLinkedParticipation = 0;
    const linkedEtabIdx = [];
    const entries = [];

    mergedRowsScope.forEach((row) => {
      if (row.kind === 'etab') {
        const { e, idx } = row;
        const pct = completenessEtablissement(e);
        if (pct !== 100) {
          skippedIncomplete += 1;
          return;
        }
        if (estLigneNonEligibleLienManuel(indicators, e, siretPrincipal)) {
          skippedNonEligible += 1;
          return;
        }
        const cid = String(e.codeInterne || '').trim();
        if (!cid) return;
        const key = pendingLienStorageKey('etab', cid);
        if (pendingKeySet.has(key)) return;
        if (etabLinked(e)) {
          linkedEtabIdx.push(idx);
          return;
        }
        entries.push({ kind: 'etab', codeInterne: cid });
      } else {
        const { p } = row;
        const pctPart = completenessParticipation(p);
        if (pctPart !== 100) {
          skippedIncomplete += 1;
          return;
        }
        const cid = String(p.codeInterne || '').trim();
        if (!cid) return;
        const key = pendingLienStorageKey('participation', cid);
        if (pendingKeySet.has(key)) return;
        if (participationLie(p)) {
          skippedLinkedParticipation += 1;
          return;
        }
        entries.push({ kind: 'participation', codeInterne: cid });
      }
    });

    if (linkedEtabIdx.length > 0) {
      setSelected((prev) => {
        const next = new Set(prev);
        linkedEtabIdx.forEach((i) => next.add(i));
        return next;
      });
      toast.info(
        `${linkedEtabIdx.length} ligne(s) déjà liée(s) : cochées dans la sélection, pas ajoutées à la file.`
      );
    }

    if (skippedLinkedParticipation > 0) {
      toast.info(
        `${skippedLinkedParticipation} participation(s) déjà liée(s) ignorée(s) — utilisez « Lier les sociétés » pour un SIRET supplémentaire.`
      );
    }

    if (entries.length === 0) {
      toast.info(
        skippedIncomplete > 0 || skippedNonEligible > 0 || skippedLinkedParticipation > 0 || linkedEtabIdx.length > 0
          ? 'Aucune nouvelle société à mettre en file avec le périmètre actuel (filtre / recherche). Vérifiez complétude 100 %, éligibilité hors siège et même SIREN dossier, ou absence de lien SIRET.'
          : mergedRowsScope.length === 0
            ? 'Aucune ligne dans le tableau — élargissez le filtre ou la recherche.'
            : 'Toutes les lignes visibles sont déjà traitées (file, liées ou non éligibles).'
      );
      return;
    }

    addPendingLienEntries(user.id, socCode, activeId, entries);
    setPendingBump((b) => b + 1);
    toast.success(
      `${entries.length} société(s) mise(s) en file automatiquement — ouverture de « Lier les sociétés »…`
    );
    if (skippedIncomplete > 0) {
      toast.info(`${skippedIncomplete} ligne(s) ignorée(s) — complétude inférieure à 100 %.`);
    }
    if (skippedNonEligible > 0) {
      toast.info(`${skippedNonEligible} ligne(s) ignorée(s) — siège ou même SIREN que le dossier.`);
    }
    navigate(getDashboardModuleHref('lierSiret'));
  };

  /** Vue « Lier » : retire de la file toutes les lignes affichées (filtre + recherche). */
  const autoDequeueVisiblePending = () => {
    if (!user?.id || !socCode || !activeId || !lierFocus) return;
    const toRemove = [];
    mergedRowsScope.forEach((row) => {
      if (row.kind === 'etab') {
        const cid = String(row.e?.codeInterne || '').trim();
        if (cid) toRemove.push({ kind: 'etab', codeInterne: cid });
      } else {
        const cid = String(row.p?.codeInterne || '').trim();
        if (cid) toRemove.push({ kind: 'participation', codeInterne: cid });
      }
    });
    if (toRemove.length === 0) {
      toast.info(
        pendingEntries.length > 0
          ? 'Aucune ligne listée — élargissez le filtre ou la recherche, ou retirez les entrées une par une (« Retirer de la file » sur chaque ligne).'
          : 'La file est déjà vide.'
      );
      return;
    }
    removePendingLienEntries(user.id, socCode, activeId, toRemove);
    setPendingBump((b) => b + 1);
    const remaining = readPendingLienEntries(user.id, socCode, activeId).length;
    if (remaining === 0) setLierSession(null);
    toast.success(
      `${toRemove.length} société(s) retirée(s) de la file — elles réapparaissent dans « Liens des sociétés ».`
    );
    if (remaining > 0) {
      toast.info(`${remaining} société(s) encore en file (non affichées avec ce filtre ou cette recherche).`);
    }
  };

  const autoLierToutAuSiege = useCallback(async () => {
    if (!lierFocus || !user?.id || !socCode || !activeId) return;
    if (autoLinkSiegeBusy || partBusy || lierSession) return;
    const { entry, etabIndices, participationIndices, total } = autoLinkSiegeStats;
    if (!entry || total === 0) {
      toast.info(
        entry
          ? 'Aucune ligne éligible dans le périmètre actuel (filtre / recherche).'
          : 'Le SIRET siège doit être renseigné (14 chiffres) et reconnu parmi les fiches du dossier pour lier en masse.'
      );
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Lier au SIRET siège',
        body: `Lier ${total} fiche(s) au SIRET siège ${formatSiretDisplay(siretPrincipal)} ? Les entrées correspondantes seront retirées de la file.`,
        confirmLabel: 'Lier',
      }))
    ) {
      return;
    }
    setAutoLinkSiegeBusy(true);
    try {
      let anyMut = false;

      const toastSummary = (label, r) => {
        const s = r.summary || {};
        const parts = [];
        if (s.linksAdded > 0) parts.push(`${s.linksAdded} lien(s) ajouté(s)`);
        if (s.duplicateRows > 0) parts.push(`${s.duplicateRows} déjà présent(s)`);
        if (s.selfSkipped > 0) parts.push(`${s.selfSkipped} SIRET identique ignoré(s)`);
        if (s.siegeSkipped > 0) parts.push(`${s.siegeSkipped} siège ignoré(s)`);
        if (s.invalidIndex > 0) parts.push(`${s.invalidIndex} indice(s) invalide(s)`);
        toast.success(parts.length ? `${label} : ${parts.join(' · ')}.` : `${label} terminé.`);
      };

      if (etabIndices.length > 0) {
        const r = lierAuSiretPresentDansDossier(user.id, socCode, activeId, {
          lienKind: 'etab',
          indices: etabIndices,
          siret: entry.siret,
          denominationHint: entry.denomination,
        });
        if (!r.success) {
          toast.error(r.error || 'Échec de la liaison des établissements.');
          return;
        }
        removePendingAfterSuccessfulLink(user.id, socCode, activeId, rows, participationRows, 'etab', etabIndices);
        toastSummary('Établissements', r);
        anyMut = true;
      }

      if (participationIndices.length > 0) {
        const r = lierAuSiretPresentDansDossier(user.id, socCode, activeId, {
          lienKind: 'participation',
          indices: participationIndices,
          siret: entry.siret,
          denominationHint: entry.denomination,
        });
        if (!r.success) {
          toast.error(r.error || 'Échec de la liaison des participations.');
          return;
        }
        removePendingAfterSuccessfulLink(
          user.id,
          socCode,
          activeId,
          rows,
          participationRows,
          'participation',
          participationIndices
        );
        toastSummary('Participations', r);
        anyMut = true;
      }

      setLierSession(null);
      if (anyMut) {
        setPendingBump((b) => b + 1);
        reload();
        requestAnimationFrame(() => reload());
      }
    } finally {
      setAutoLinkSiegeBusy(false);
    }
  }, [
    lierFocus,
    user?.id,
    socCode,
    activeId,
    autoLinkSiegeBusy,
    partBusy,
    lierSession,
    autoLinkSiegeStats,
    siretPrincipal,
    rows,
    participationRows,
    reload,
  ]);

  const autoDelierToutSiege = useCallback(async () => {
    if (!user?.id || !socCode || !activeId) return;
    if (autoDelierSiegeBusy || autoLinkSiegeBusy || partBusy || lierSession) return;
    const { etabIndices, participationIndices, total, siegeNorm } = autoDelierSiegeStats;
    if (!siegeNorm || siegeNorm.length !== 14 || total === 0) {
      toast.info(
        normSiret14(siretPrincipal || '').length !== 14
          ? 'SIRET siège du dossier absent ou incomplet (14 chiffres requis) — renseignez-le dans Juridique.'
          : 'Aucune ligne visible n’a de lien vers ce SIRET siège dans ce périmètre (filtre / recherche).'
      );
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Retirer le lien siège',
        body: `Retirer le lien vers le SIRET siège ${formatSiretDisplay(siretPrincipal)} sur ${total} fiche(s) listée(s) ci-dessous ? Les autres liens SIRET éventuels sont conservés. Pour les établissements secondaires du même SIREN que le dossier, une liaison automatique vers le siège peut être réappliquée après enregistrement.`,
        danger: true,
        confirmLabel: 'Retirer le lien',
      }))
    ) {
      return;
    }
    setAutoDelierSiegeBusy(true);
    try {
      let anyMut = false;

      const toastDelierSummary = (label, r) => {
        const s = r.summary || {};
        const parts = [];
        if (s.removedLinks > 0) parts.push(`${s.removedLinks} lien(s) retiré(s)`);
        if (s.rowsAffected > 0) parts.push(`${s.rowsAffected} fiche(s) touchée(s)`);
        if (s.invalidIndex > 0) parts.push(`${s.invalidIndex} indice(s) invalide(s)`);
        toast.success(parts.length ? `${label} : ${parts.join(' · ')}.` : `${label} terminé.`);
      };

      if (etabIndices.length > 0) {
        const r = removeEtablissementLiensVersSiret(user.id, socCode, activeId, etabIndices, siegeNorm);
        if (!r.success) {
          toast.error(r.error || 'Échec du déliage des établissements.');
          return;
        }
        toastDelierSummary('Établissements', r);
        anyMut = true;
      }

      if (participationIndices.length > 0) {
        const r = removeParticipationLiensVersSiret(user.id, socCode, activeId, participationIndices, siegeNorm);
        if (!r.success) {
          toast.error(r.error || 'Échec du déliage des participations.');
          return;
        }
        toastDelierSummary('Participations', r);
        anyMut = true;
      }

      if (anyMut) {
        reload();
        requestAnimationFrame(() => reload());
      }
    } finally {
      setAutoDelierSiegeBusy(false);
    }
  }, [
    user?.id,
    socCode,
    activeId,
    autoDelierSiegeBusy,
    autoLinkSiegeBusy,
    partBusy,
    lierSession,
    autoDelierSiegeStats,
    siretPrincipal,
    reload,
  ]);

  const enqueueLierOne = (idx) => {
    if (!user?.id || !socCode || !activeId) return;
    const e = rows[idx];
    if (!e) return;
    if (estLigneSiegeLiens(indicators, e, siretPrincipal)) {
      toast.info('Le siège social ne peut pas être mis en attente pour une liaison manuelle.');
      return;
    }
    if (participationFilialeInterditesMemeSirenQueDossier(e, siretPrincipal)) {
      toast.info(
        'Même SIREN que la société dossier : pas de mise en attente pour liaison manuelle (périmètre interne).'
      );
      return;
    }
    const pct = completenessEtablissement(e);
    if (pct !== 100) {
      toast.info(`Complétion ${pct}% — requis 100 % pour la file de liaison.`);
      return;
    }
    const cid = String(e.codeInterne || '').trim();
    if (!cid) {
      toast.error('Identifiant interne de ligne manquant — enregistrez les établissements puis réessayez.');
      return;
    }
    const key = pendingLienStorageKey('etab', cid);
    if (pendingKeySet.has(key)) {
      removePendingLienEntries(user.id, socCode, activeId, [{ kind: 'etab', codeInterne: cid }]);
      toast.info('Retirée de la file d’attente de liaison.');
    } else if (etabLinked(e)) {
      setSelected((prev) => {
        const next = new Set(prev);
        next.add(idx);
        return next;
      });
      toast.info('Déjà liée — la ligne est cochée dans la sélection (pas de mise en attente).');
    } else {
      addPendingLienEntries(user.id, socCode, activeId, [{ kind: 'etab', codeInterne: cid }]);
      toast.success(
        'Ligne mise en file — elle quitte ce tableau et sera traitée dans « Lier les sociétés (SIRET) ».'
      );
    }
    setPendingBump((b) => b + 1);
  };

  /** Vue « Lier » uniquement : retour au tableau Liens sans liaison. */
  const dequeuePendingEtabByIdx = (idx) => {
    if (!user?.id || !socCode || !activeId) return;
    const e = rows[idx];
    const cid = String(e?.codeInterne || '').trim();
    if (!cid) {
      toast.error('Identifiant interne manquant.');
      return;
    }
    removePendingLienEntries(user.id, socCode, activeId, [{ kind: 'etab', codeInterne: cid }]);
    toast.info('Retirée de la file — la société réapparaît dans « Liens des sociétés ».');
    setPendingBump((b) => b + 1);
  };

  const dequeuePendingParticipationByPi = (pi) => {
    if (!user?.id || !socCode || !activeId) return;
    const p = participationRows[pi];
    const cid = String(p?.codeInterne || '').trim();
    if (!cid) {
      toast.error('Identifiant participation manquant.');
      return;
    }
    removePendingLienEntries(user.id, socCode, activeId, [{ kind: 'participation', codeInterne: cid }]);
    toast.info('Participation retirée de la file — elle réapparaît dans « Liens des sociétés ».');
    setPendingBump((b) => b + 1);
  };

  const enqueueLierParticipation = (participationIdx) => {
    if (!user?.id || !socCode || !activeId) return;
    const p = participationRows[participationIdx];
    if (!p || partBusy) return;
    const pctPart = completenessParticipation(p);
    if (pctPart !== 100) {
      toast.info(
        `Complétude participation ${pctPart} % — requis 100 % pour la file de liaison (Participations / Filiales).`
      );
      return;
    }
    const cid = String(p.codeInterne || '').trim();
    if (!cid) {
      toast.error('Identifiant participation manquant.');
      return;
    }
    const key = pendingLienStorageKey('participation', cid);
    if (pendingKeySet.has(key)) {
      removePendingLienEntries(user.id, socCode, activeId, [{ kind: 'participation', codeInterne: cid }]);
      toast.info('Retirée de la file d’attente de liaison.');
    } else if (participationLie(p)) {
      toast.info(
        'Participation déjà liée — pas de mise en attente. Ouvrez « Lier les sociétés (SIRET) » pour ajouter un autre SIRET.'
      );
    } else {
      addPendingLienEntries(user.id, socCode, activeId, [{ kind: 'participation', codeInterne: cid }]);
      toast.success(
        'Participation mise en file — elle quitte ce tableau et sera traitée dans « Lier les sociétés (SIRET) ».'
      );
    }
    setPendingBump((b) => b + 1);
  };

  const openLierBulk = () => {
    const raw = Array.from(selected);
    const complete = raw.filter((idx) => completenessEtablissement(rows[idx]) === 100).sort((a, b) => a - b);
    const indices = complete.filter((idx) => {
      const e = rows[idx];
      return e && !estLigneNonEligibleLienManuel(indicators, e, siretPrincipal);
    });
    const skippedIncomplete = raw.length - complete.length;
    const skippedNonEligible = complete.length - indices.length;

    if (indices.length === 0) {
      if (complete.length === 0) {
        toast.info(
          skippedIncomplete > 0
            ? `${skippedIncomplete} ligne(s) ignorée(s) — complétude inférieure à 100 %. Sélectionnez des sociétés à 100 % et hors périmètre interne (siège ou même SIREN dossier) pour la liaison manuelle.`
            : 'Sélectionnez au moins une société à 100 % de complétude, hors siège social et hors même SIREN que la société dossier.'
        );
      } else {
        toast.info(
          'Aucune ligne éligible : le siège et les fiches au même SIREN que la société dossier ne peuvent pas être liées manuellement depuis cet écran — sélectionnez d’autres sociétés du réseau.'
        );
      }
      return;
    }
    if (skippedIncomplete > 0) {
      toast.info(`${skippedIncomplete} ligne(s) ignorée(s) — complétude inférieure à 100 %.`);
    }
    if (skippedNonEligible > 0) {
      toast.info(
        `${skippedNonEligible} ligne(s) ignorée(s) — siège ou même SIREN dossier : non éligible(s) à la liaison manuelle « Lier ».`
      );
    }
    setLierSession({ kind: 'etab', indices, returnView: routeSelfViewId });
  };

  const openLierOne = (idx) => {
    const e = rows[idx];
    if (!e) return;
    if (estLigneSiegeLiens(indicators, e, siretPrincipal)) {
      toast.info('Le siège social ne peut pas être lié à un autre SIRET depuis cet écran.');
      return;
    }
    if (participationFilialeInterditesMemeSirenQueDossier(e, siretPrincipal)) {
      toast.info(
        'Même SIREN que la société dossier : la liaison manuelle « Lier » n’est pas disponible (périmètre interne ; rattachement automatique au siège selon les données).'
      );
      return;
    }
    setLierSession({ kind: 'etab', indices: [idx], returnView: routeSelfViewId });
  };

  const openLierParticipation = (participationIdx) => {
    const p = participationRows[participationIdx];
    if (!p || partBusy) return;
    const pctPart = completenessParticipation(p);
    if (pctPart !== 100) {
      toast.info(
        `Complétude participation ${pctPart} % — l’assistant « Lier » requiert 100 % (complétez la ligne dans Participations ou Filiales).`
      );
      return;
    }
    setLierSession({ kind: 'participation', indices: [participationIdx], returnView: routeSelfViewId });
  };

  const finishLierAssist = useCallback(() => {
    const sess = lierSession;
    const rv = sess?.returnView;
    const kind = sess?.kind === 'participation' ? 'participation' : 'etab';
    const indices = Array.isArray(sess?.indices) ? [...sess.indices] : [];
    setLierSession(null);
    if (user?.id && socCode && activeId && indices.length > 0) {
      removePendingAfterSuccessfulLink(user.id, socCode, activeId, rows, participationRows, kind, indices);
      setPendingBump((b) => b + 1);
    }
    if (rv && rv !== routeSelfViewId) {
      navigate(getDashboardModuleHref(rv));
      return;
    }
    reload();
    requestAnimationFrame(() => reload());
  }, [lierSession, navigate, reload, routeSelfViewId, user?.id, socCode, activeId, rows, participationRows]);

  const cancelLierAssist = useCallback(() => {
    const sess = lierSession;
    setLierSession(null);
    if (sess?.returnView && sess.returnView !== routeSelfViewId) {
      navigate(getDashboardModuleHref(sess.returnView));
    }
  }, [lierSession, navigate, routeSelfViewId]);

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société.</p>
      </div>
    );
  }

  if (!activeId) {
    return (
      <div className="native-view-modern" style={S.page}>
        <div style={S.header}>
          <div style={S.headerLeft}>
            <div style={S.headerIcon}>🔗</div>
            <div>
              <h2 style={S.headerTitle}>{lierFocus ? 'Lier les sociétés (SIRET)' : 'Liens des sociétés'}</h2>
              <p style={S.headerSub}>Sélectionnez un exercice actif.</p>
            </div>
          </div>
          <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
            Exercices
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
          <div style={S.headerIcon}>🔗</div>
          <div>
            <h2 style={S.headerTitle}>{lierFocus ? 'Lier les sociétés (SIRET)' : 'Liens des sociétés'}</h2>
            <p style={S.headerSub}>
              {exerciceMeta?.codeExercice ? (
                <>
                  Exercice <strong>{exerciceMeta.codeExercice}</strong> · {formatDateFr(exerciceMeta.dateDebut)} →{' '}
                  {formatDateFr(exerciceMeta.dateFin)}
                  <span style={{ display: 'block', marginTop: 6, fontWeight: 500, color: '#475569' }}>
                    {lierFocus ? (
                      <>
                        Assistant <strong>liaison SIRET</strong> : même tableau que la vue réseau — choisissez une ou des
                        lignes éligibles (autre SIREN que la société dossier, complétude <strong>100 %</strong>), puis{' '}
                        <strong>Lier</strong> ou <strong>Lier la sélection</strong>. Le SIRET lié doit déjà exister dans le
                        dossier.{' '}
                        <Link to={getDashboardModuleHref('liensEtablissements')} style={{ fontWeight: 700, color: '#0369a1' }}>
                          Vue « Liens des sociétés » (détail réseau)
                        </Link>
                      </>
                    ) : (
                      <>
                        Réseau des <strong>sociétés à part entière</strong> du dossier : même ligne = même personne morale ou
                        société identifiée (SIRET).{' '}
                        <Link to={getDashboardModuleHref('lierSiret')} style={{ fontWeight: 700, color: '#0369a1' }}>
                          Vue assistant « Lier »
                        </Link>
                      </>
                    )}
                  </span>
                </>
              ) : lierFocus ? (
                <>
                  Assistant liaison entre fiches du dossier.{' '}
                  <Link to={getDashboardModuleHref('liensEtablissements')} style={{ fontWeight: 700, color: '#0369a1' }}>
                    Vue tableau réseau
                  </Link>
                </>
              ) : (
                'Réseau des sociétés à part entière : participations et filiales pilotées depuis cet écran.'
              )}
            </p>
          </div>
        </div>
        <div style={S.actions}>
          <button
            type="button"
            style={S.btnOutline}
            title="Siège & établissements — saisie des fiches unités locales"
            onClick={() => navigate(getDashboardModuleHref('etablissements'))}
          >
            Établissements
          </button>
          <button
            type="button"
            style={S.btnOutline}
            title="Participations (cadre dossier historique)"
            onClick={() => navigate(getDashboardModuleHref('participations'))}
          >
            Participations
          </button>
          <button
            type="button"
            style={S.btnOutline}
            title="Filiales (cadre dossier historique)"
            onClick={() => navigate(getDashboardModuleHref('filiales'))}
          >
            Filiales
          </button>
          <button
            type="button"
            style={S.btnPrimary}
            onClick={lierFocus ? openLierBulk : enqueueLierBulk}
            title={
              lierFocus
                ? 'Ouvrir l’assistant pour lier les lignes sélectionnées à un SIRET du dossier'
                : 'Ajouter les lignes sélectionnées à la file — finaliser dans « Lier les sociétés »'
            }
          >
            {lierFocus ? `Lier la sélection (${selected.size})` : `Mettre la sélection en attente (${selected.size})`}
          </button>
        </div>
      </div>

      <section
        aria-label={lierFocus ? 'Automatisation — gestion de la file SIRET' : 'Automatisation — mise en file et assistant'}
        style={lierFocus ? S.automationStripLier : S.automationStripLiens}
      >
        <p style={S.automationStripTitle}>
          <span aria-hidden style={{ fontSize: 20 }}>
            ⚡
          </span>
          {lierFocus ? 'Automatisation — file' : 'Automatisation — mise en file'}
        </p>
        <div style={S.automationStripBtnWrap}>
          {!lierFocus ? (
            <>
              <button
                type="button"
                style={{
                  ...btnPrimaryGradient('#14b8a6', '#0f766e'),
                  ...S.btnAutoLarge,
                  border: 'none',
                  color: '#fff',
                  boxShadow: '0 4px 18px rgba(13, 148, 136, 0.42)',
                  opacity:
                    loading || mergedRowsScope.length === 0 || autoDelierSiegeBusy ? 0.55 : 1,
                }}
                disabled={loading || mergedRowsScope.length === 0 || autoDelierSiegeBusy}
                title="Sans cocher de cases : met en file toutes les lignes visibles éligibles (100 %, hors siège et même SIREN dossier, sans lien SIRET), puis ouvre « Lier les sociétés ». Respecte filtre et recherche."
                onClick={autoEnqueueAllEligibleVisible}
              >
                → Mettre en file tout le visible + ouvrir « Lier »
              </button>
              <button
                type="button"
                style={{
                  ...S.btnAutoLarge,
                  background: '#fffbeb',
                  border: '3px solid #d97706',
                  color: '#92400e',
                  boxShadow: '0 4px 16px rgba(217, 119, 6, 0.18)',
                  opacity:
                    loading ||
                    partBusy ||
                    autoDelierSiegeBusy ||
                    autoLinkSiegeBusy ||
                    mergedRowsScope.length === 0 ||
                    lierSession ||
                    normSiret14(siretPrincipal || '').length !== 14 ||
                    autoDelierSiegeStats.total === 0
                      ? 0.55
                      : 1,
                }}
                disabled={
                  loading ||
                  partBusy ||
                  autoDelierSiegeBusy ||
                  autoLinkSiegeBusy ||
                  mergedRowsScope.length === 0 ||
                  !!lierSession ||
                  normSiret14(siretPrincipal || '').length !== 14 ||
                  autoDelierSiegeStats.total === 0
                }
                title={
                  lierSession
                    ? 'Fermez l’assistant de liaison ouvert pour utiliser cette action.'
                    : normSiret14(siretPrincipal || '').length !== 14
                      ? 'Renseignez un SIRET siège valide à 14 chiffres (Juridique).'
                      : autoDelierSiegeStats.total === 0
                        ? 'Aucune ligne visible n’a de lien listé vers le SIRET siège — élargissez le filtre ou vérifiez les fiches.'
                        : `Retire le lien vers le SIRET siège ${formatSiretDisplay(siretPrincipal)} sur ${autoDelierSiegeStats.total} fiche(s) visible(s) — autres liens conservés ; réapplication auto possible pour les secondaires internes.`
                }
                onClick={autoDelierToutSiege}
              >
                {autoDelierSiegeBusy ? 'Déliage…' : `Tout délier le SIRET siège (${autoDelierSiegeStats.total})`}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                style={{
                  ...btnPrimaryGradient('#14b8a6', '#0f766e'),
                  ...S.btnAutoLarge,
                  border: 'none',
                  color: '#fff',
                  boxShadow: '0 4px 18px rgba(13, 148, 136, 0.42)',
                  opacity:
                    loading ||
                    partBusy ||
                    autoLinkSiegeBusy ||
                    autoDelierSiegeBusy ||
                    mergedRowsScope.length === 0 ||
                    lierSession ||
                    !autoLinkSiegeStats.entry ||
                    autoLinkSiegeStats.total === 0
                      ? 0.55
                      : 1,
                }}
                disabled={
                  loading ||
                  partBusy ||
                  autoLinkSiegeBusy ||
                  autoDelierSiegeBusy ||
                  mergedRowsScope.length === 0 ||
                  !!lierSession ||
                  !autoLinkSiegeStats.entry ||
                  autoLinkSiegeStats.total === 0
                }
                title={
                  lierSession
                    ? 'Fermez l’assistant de liaison ouvert pour lancer une liaison en masse.'
                    : !autoLinkSiegeStats.entry && normSiret14(siretPrincipal || '').length === 14
                      ? 'Ce SIRET siège n’est pas encore répertorié comme « connu » dans le dossier (autres onglets).'
                      : !autoLinkSiegeStats.entry || normSiret14(siretPrincipal || '').length !== 14
                        ? 'Renseignez un SIRET siège valide (14 chiffres) présent dans les fiches du dossier.'
                        : autoLinkSiegeStats.total === 0
                          ? 'Aucune ligne en file dans ce périmètre n’est éligible (100 %, hors siège / même SIREN dossier / SIRET identique au siège ; participations déjà liées exclues).'
                          : `Lie en une fois toutes les lignes affichées en file (${autoLinkSiegeStats.total}) au SIRET siège ${formatSiretDisplay(siretPrincipal)} — même règles que le bouton « Lier » ligne à ligne.`
                }
                onClick={autoLierToutAuSiege}
              >
                {autoLinkSiegeBusy ? 'Liaison…' : `Tout lier au SIRET siège (${autoLinkSiegeStats.total})`}
              </button>
              <button
                type="button"
                style={{
                  ...S.btnAutoLarge,
                  background: '#fffbeb',
                  border: '3px solid #d97706',
                  color: '#92400e',
                  boxShadow: '0 4px 16px rgba(217, 119, 6, 0.18)',
                  opacity:
                    loading ||
                    partBusy ||
                    autoDelierSiegeBusy ||
                    autoLinkSiegeBusy ||
                    mergedRowsScope.length === 0 ||
                    lierSession ||
                    normSiret14(siretPrincipal || '').length !== 14 ||
                    autoDelierSiegeStats.total === 0
                      ? 0.55
                      : 1,
                }}
                disabled={
                  loading ||
                  partBusy ||
                  autoDelierSiegeBusy ||
                  autoLinkSiegeBusy ||
                  mergedRowsScope.length === 0 ||
                  !!lierSession ||
                  normSiret14(siretPrincipal || '').length !== 14 ||
                  autoDelierSiegeStats.total === 0
                }
                title={
                  lierSession
                    ? 'Fermez l’assistant de liaison ouvert pour utiliser cette action.'
                    : normSiret14(siretPrincipal || '').length !== 14
                      ? 'Renseignez un SIRET siège valide à 14 chiffres (Juridique).'
                      : autoDelierSiegeStats.total === 0
                        ? 'Aucune ligne en file dans ce périmètre n’a encore un lien listé vers le SIRET siège.'
                        : `Retire le lien vers le SIRET siège ${formatSiretDisplay(siretPrincipal)} sur ${autoDelierSiegeStats.total} fiche(s) affichées en file — autres liens conservés ; réapplication auto possible pour les secondaires internes.`
                }
                onClick={autoDelierToutSiege}
              >
                {autoDelierSiegeBusy ? 'Déliage…' : `Tout délier le SIRET siège (${autoDelierSiegeStats.total})`}
              </button>
              <button
                type="button"
                style={{
                  ...S.btnAutoLarge,
                  background: '#ffffff',
                  border: '3px solid #dc2626',
                  color: '#991b1b',
                  boxShadow: '0 4px 16px rgba(220, 38, 38, 0.18)',
                }}
                disabled={
                  loading || mergedRowsScope.length === 0 || autoDelierSiegeBusy || autoLinkSiegeBusy
                }
                title="Retire de la file toutes les sociétés listées ci-dessous (filtre et recherche actuels). Les autres entrées éventuelles de la file restent si elles sont masquées."
                onClick={autoDequeueVisiblePending}
              >
                Retirer tout le visible de la file
              </button>
            </>
          )}
        </div>
      </section>

      {lierFocus && lierSession && activeId && user?.id && socCode ? (
        <div
          ref={lierPanelAnchorRef}
          id="lier-siret-assistant-anchor"
          style={{ scrollMarginTop: 72, outline: 'none' }}
          tabIndex={-1}
          aria-live="polite"
        >
          <LierEtablissementSocietePanel
            userId={user.id}
            socCode={socCode}
            activeId={activeId}
            siretSiegeDossier={siretPrincipal}
            lienKind={lierSession.kind === 'participation' ? 'participation' : 'etab'}
            indices={lierSession.indices}
            previewTargets={
              lierSession.kind === 'participation'
                ? lierSession.indices.map((i) => participationRows[i])
                : lierSession.indices.map((i) => rows[i])
            }
            onCancel={cancelLierAssist}
            onSuccess={finishLierAssist}
          />
        </div>
      ) : null}

      {lierFocus ? (
        <div
          style={{
            marginBottom: 14,
            padding: '12px 16px',
            borderRadius: 12,
            border: '1px solid rgba(14, 165, 233, 0.35)',
            background: 'linear-gradient(180deg, rgba(240, 249, 255, 0.95) 0%, rgba(255, 255, 255, 0.9) 100%)',
            fontSize: 13,
            color: '#475569',
            lineHeight: 1.55,
          }}
        >
          <div style={{ fontVariantNumeric: 'tabular-nums' }}>
            SIRET siège <strong>société dossier</strong> :{' '}
            <strong style={{ color: '#0f172a' }}>
              {siretPrincipal ? formatSiretDisplay(siretPrincipal) : 'non renseigné dans Juridique'}
            </strong>
          </div>
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748b' }}>
            <strong>Tableau limité à la file</strong> : <strong>{pendingEntries.length}</strong> société(s) en attente (ajoutées
            depuis « Liens des sociétés »). Filtre et recherche s’appliquent à cette liste. Boutons{' '}
            Bandeau <strong>Automatisation — file</strong> : <strong>Retirer tout le visible de la file</strong> pour sortir les
            sociétés listées sans liaison (respecte filtre et recherche).
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748b' }}>
            <strong>Lier</strong> : uniquement lignes <strong>d’un autre SIREN</strong> que ce dossier · pas le siège ·
            complétude <strong>100 %</strong> · SIRET cible déjà présent dans le dossier. Secondaires même SIREN : lien auto
            siège (sans assistant).
          </p>
        </div>
      ) : (
        <div
          style={{
            marginBottom: 14,
            padding: '12px 16px',
            borderRadius: 12,
            border: '1px solid rgba(71, 85, 105, 0.22)',
            background: 'linear-gradient(180deg, rgba(248, 250, 252, 0.98) 0%, rgba(241, 245, 249, 0.72) 100%)',
            fontSize: 13,
            color: '#475569',
            lineHeight: 1.55,
          }}
        >
          <div style={{ fontVariantNumeric: 'tabular-nums' }}>
            SIRET de la <strong>société dossier</strong> (siège) servant aux indicateurs réseau :{' '}
            <strong style={{ color: '#0f172a' }}>
              {siretPrincipal ? formatSiretDisplay(siretPrincipal) : 'non renseigné dans Juridique'}
            </strong>
          </div>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: '#64748b' }}>
            <strong>Liaisons SIRET — périmètre interne :</strong> le rattachement <strong>automatique</strong> s’appuie sur le{' '}
            <strong>SIRET</strong> porté par la fiche (identité <strong>SIREN</strong>, soit les 9 premiers chiffres, comparée au siège juridique du dossier). Tout <strong>établissement secondaire</strong> avec ce même SIREN est{' '}
            <strong>lié au SIRET du siège sans action dans l’assistant</strong> (données reflétées dans « Liens SIRET »). Le bouton <strong>Lier</strong> reste réservé aux sociétés <strong>d’un autre SIREN</strong> que le dossier ; il est <strong>désactivé</strong> pour le siège et pour toute ligne au même SIREN. Si vous avez désactivé le rattachement auto dans <strong>Siège & établissements</strong> (case Lié), la mention « Siège auto » n’apparaît pas.
          </p>
          <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748b' }}>
            Les vues <strong>Participations</strong> et <strong>Filiales</strong> reprennent les mêmes <strong>sociétés à part entière</strong> que vous classez dans ce tableau ; les lignes violettes devraient être rapprochées des <strong>fiches Établissements</strong> lorsque possible.
          </p>
          <p style={{ margin: '10px 0 0', fontSize: 12, color: '#0f766e', fontWeight: 700, lineHeight: 1.5 }}>
            Liaison manuelle : bandeau <strong>Automatisation — mise en file</strong> —{' '}
            <strong>→ Mettre en file tout le visible + ouvrir « Lier »</strong> (toutes les lignes visibles éligibles),
            ou <strong>En attente</strong> / <strong>Mettre la sélection en attente</strong>. Les lignes quittent ce tableau ;
            finalisez dans{' '}
            <Link to={getDashboardModuleHref('lierSiret')} style={{ fontWeight: 800, color: '#0d9488' }}>
              Lier les sociétés (SIRET)
            </Link>{' '}
            (SIRET déjà présent dans le dossier).
            {pendingEntries.length > 0 ? (
              <span style={{ display: 'block', marginTop: 6, fontWeight: 600, color: '#115e59' }}>
                File actuelle : <strong>{pendingEntries.length}</strong> société(s) en attente.
              </span>
            ) : null}
          </p>
        </div>
      )}

      {!lierFocus ? (
        <div style={{ ...S.bannerMuted, marginBottom: 16 }}>
          <strong>Cadre fonctionnel</strong> : un <strong>seul tableau</strong> liste les <strong>sociétés à part entière</strong> du périmètre (SIRET / dénomination), avec filtres et recherche communs.
          Les lignes standard viennent de la vue <strong>Établissements</strong> (siège &amp; unités locales) ; les lignes sur <strong>fond violet</strong> sont des participations ou filiales encore <strong>sans assortiment</strong> avec ces fiches — à rapprocher via{' '}
          les mêmes fiches ou dénominations (même SIRET ou même dénomination selon les règles). Les cases <strong>Part.</strong> / <strong>Fil.</strong> sont <strong>désactivées</strong> lorsque la ligne a le <strong>même SIREN</strong> que la société dossier (siège juridique) : participation et filiale concernent d’<strong>autres</strong> personnes morales (cohérence fiscale). Pour les <strong>liens SIRET</strong>, chaque <strong>établissement secondaire interne</strong> (même SIREN que le dossier, hors ligne siège) est <strong>lié par défaut au siège</strong> ; le badge <strong>Siège auto</strong> sous le nombre de liens le rappelle. Les badges <strong>croisé</strong> et <strong>partagé</strong> décrivent d’autres croisements entre sociétés du réseau. La file de liaison concerne uniquement les sociétés <strong>d’un autre SIREN</strong> que le dossier ; le siège et les lignes au même SIREN ne sont pas éligibles à une mise en attente pour liaison manuelle. Une fiche à{' '}
          <strong>100 %</strong> de complétude reste requise pour les lignes éligibles.
        </div>
      ) : null}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 16, alignItems: 'flex-end' }}>
        <div style={{ flex: '1 1 200px' }}>
          <label style={S.label}>Recherche</label>
          <input style={S.input} value={q} onChange={(ev) => setQ(ev.target.value)} placeholder="Dénomination société, SIRET, ville…" />
        </div>
        <div style={{ minWidth: 200 }}>
          <label style={S.label}>Filtre</label>
          <select style={S.input} value={filterKind} onChange={(ev) => setFilterKind(ev.target.value)}>
            {FILTER_OPTIONS.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <button type="button" style={S.btnOutline} onClick={selectAllFiltered}>
          Tout sélectionner (filtre)
        </button>
        <button type="button" style={S.btnOutline} onClick={clearSelection}>
          Effacer sélection
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 14,
          alignItems: 'center',
          padding: '12px 14px',
          borderRadius: 12,
          border: '1px solid rgba(14, 165, 233, 0.22)',
          background: 'rgba(240, 249, 255, 0.65)',
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 800, color: '#0c4a6e', marginRight: 4 }}>Lot Part. / Fil.</span>
        <span style={{ fontSize: 11, color: '#64748b' }}>
          (
          {lierFocus
            ? 'lignes en attente de liaison après filtre — Part./Fil. pour classer dans Participations et Filiales'
            : 'lignes visibles après filtre dans le tableau unique ; Part./Fil. pour classer chaque société dans Participations et Filiales'}
          )
        </span>
        <span style={{ flexBasis: '100%', height: 0 }} aria-hidden />
        <button
          type="button"
          style={{ ...S.btnOutline, padding: '7px 12px', fontSize: 12 }}
          disabled={partBusy || mergedRowsScope.length === 0}
          title="Cocher Part. pour toutes les lignes visibles"
          onClick={bulkPartCheckAllFiltered}
        >
          Tout cocher Part.
        </button>
        <button
          type="button"
          style={{ ...S.btnOutline, padding: '7px 12px', fontSize: 12 }}
          disabled={partBusy || mergedRowsScope.length === 0}
          title="Décocher Part. (retire la participation liée à chaque ligne visible)"
          onClick={bulkPartUncheckAllFiltered}
        >
          Tout décocher Part.
        </button>
        <button
          type="button"
          style={{ ...S.btnOutline, padding: '7px 12px', fontSize: 12 }}
          disabled={partBusy || mergedRowsScope.length === 0}
          title="Cocher Fil. pour toutes les lignes visibles (crée une participation si besoin)"
          onClick={bulkFilCheckAllFiltered}
        >
          Tout cocher Fil.
        </button>
        <button
          type="button"
          style={{ ...S.btnOutline, padding: '7px 12px', fontSize: 12 }}
          disabled={partBusy || mergedRowsScope.length === 0}
          title="Décocher Fil. (rôle participation hors filiale, sans supprimer la ligne)"
          onClick={bulkFilUncheckAllFiltered}
        >
          Tout décocher Fil.
        </button>
      </div>

      <div style={{ ...NVAssocies.tableWrap, overflowX: 'visible', overflowY: 'visible' }}>
        <table style={NVAssocies.table}>
          <thead>
            <tr>
              <th style={{ width: 44 }} />
              <th>#</th>
              <th>Dénomination (société)</th>
              <th>SIRET</th>
              <th>Ville</th>
              <th>%</th>
              <th>Indicateurs</th>
              <th style={{ textAlign: 'center' }}>Part.</th>
              <th style={{ textAlign: 'center' }}>Fil.</th>
              <th
                style={{ minWidth: 168 }}
                title="Nombre et liste des SIRET liés (données hub). Secondaires internes : rattachement automatique au siège (badge Siège auto)."
              >
                Liens SIRET
              </th>
              <th />
            </tr>
          </thead>
          <tbody>
            {mergedRowsScope.length === 0 ? (
              <tr>
                <td colSpan={11} style={{ ...NVAssocies.td, color: '#64748b', textAlign: 'center', lineHeight: 1.55 }}>
                  {lierFocus ? (
                    pendingEntries.length === 0 ? (
                      <>
                        Aucune société en attente de liaison. Utilisez « En attente » ou « Mettre la sélection en attente » dans{' '}
                        <Link to={getDashboardModuleHref('liensEtablissements')} style={{ fontWeight: 700, color: '#0369a1' }}>
                          Liens des sociétés
                        </Link>
                        .
                      </>
                    ) : (
                      'Aucune ligne en attente ne correspond au filtre ou à la recherche.'
                    )
                  ) : mergedFilteredRows.length > 0 ? (
                    <>
                      Les lignes <strong>en attente de liaison</strong> sont affichées uniquement dans{' '}
                      <Link to={getDashboardModuleHref('lierSiret')} style={{ fontWeight: 700, color: '#0369a1' }}>
                        Lier les sociétés (SIRET)
                      </Link>
                      . Avec le filtre ou la recherche actuels, il ne reste plus de société à traiter ici — modifiez-les pour en voir d’autres.
                    </>
                  ) : (
                    'Aucune ligne ne correspond au filtre.'
                  )}
                </td>
              </tr>
            ) : (
              mergedRowsScope.map((row) => {
                if (row.kind === 'etab') {
                  const { e, idx } = row;
                  const pct = completenessEtablissement(e);
                  const linked = etabLinked(e);
                  const liensArr = Array.isArray(e.etablissementLiens) ? e.etablissementLiens : [];
                  const croise = !!indicators.croiseByIdx[idx];
                  const partage = !!indicators.partageByIdx[idx];
                  const siege = estLigneSiegeLiens(indicators, e, siretPrincipal);
                  const peutOuvrirAssistant = pct === 100;
                  const partFilFiscalLock = participationFilialeInterditesMemeSirenQueDossier(e, siretPrincipal);
                  const nonEligibleLierManuel = estLigneNonEligibleLienManuel(indicators, e, siretPrincipal);
                  const peutLierSiret = peutOuvrirAssistant && !nonEligibleLierManuel;
                  const denomOk = String(e.denomination || '').trim() !== '';
                  const pi = participationIdxByEtabIdx[idx];
                  const part = pi >= 0 ? participationRows[pi] : null;
                  const hasPart = pi >= 0;
                  const hasFil = part ? isParticipationFilialeRole(part) : false;
                  const secondaireLieSiegeAuto = estSecondaireInterneLieSiegeAuto(e, siretPrincipal, siege);
                  const titrePartFilFiscal =
                    'Règle fiscale : même personne morale que la société dossier (même SIREN). Participations et filiales portent sur d’autres sociétés — siège et établissements secondaires internes non concernés.';
                  /** Verrou fiscal : pas d’ajout Part./Fil. ; le décochage reste possible pour corriger une saisie antérieure. */
                  const partDisabled = partBusy || (!hasPart && (!denomOk || partFilFiscalLock));
                  /** Même idée que Part. : dénomination / verrou fiscal bloquent seulement l’ajout du rôle filiale, pas le décochage. */
                  const filDisabled =
                    partBusy || !hasPart || (!hasFil && (!denomOk || partFilFiscalLock));
                  const tdEtab = siege ? { ...NVAssocies.td, ...S.tdSiegeLien } : NVAssocies.td;
                  return (
                    <tr key={`etab-${e.codeInterne || idx}`} style={siege ? S.trSiegeLien : undefined}>
                      <td style={tdEtab}>
                        <input type="checkbox" checked={selected.has(idx)} onChange={() => toggleOne(idx)} aria-label={`Sélection société ${idx + 1}`} />
                      </td>
                      <td style={tdEtab}>
                        <strong>{idx + 1}</strong>
                        {siege ? <span style={S.siegeLigneHint}>Siège social</span> : null}
                      </td>
                      <td style={tdEtab}>{(e.denomination || '—').trim()}</td>
                      <td style={{ ...tdEtab, fontVariantNumeric: 'tabular-nums' }}>
                        {formatSiretDisplay(e.siret || e.numeroSIRET || e.siren)}
                      </td>
                      <td style={tdEtab}>{(e.ville || '—').trim()}</td>
                      <td style={tdEtab}>
                        <span style={{ fontWeight: 700, color: pct >= 80 ? '#059669' : '#d97706' }}>{pct}%</span>
                      </td>
                      <td style={tdEtab}>
                        {siege ? (
                          <span style={S.siegeBadgeStrong}>Siège</span>
                        ) : null}
                        {croise ? (
                          <span style={{ ...S.badge, background: '#ffedd5', color: '#c2410c' }}>Croisé</span>
                        ) : null}
                        {partage ? (
                          <span style={{ ...S.badge, background: '#fce7f3', color: '#be185d' }}>Partagé</span>
                        ) : null}
                        {partFilFiscalLock ? (
                          <span style={{ ...S.badge, background: '#e2e8f0', color: '#475569', marginLeft: siege || croise || partage ? 4 : 0 }}>
                            Périmètre interne
                          </span>
                        ) : null}
                        {!siege && !croise && !partage && !partFilFiscalLock ? (
                          <span style={{ color: '#94a3b8', fontSize: 12 }}>—</span>
                        ) : null}
                      </td>
                      <td style={{ ...tdEtab, textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={hasPart}
                          disabled={partDisabled}
                          title={
                            partFilFiscalLock && !hasPart
                              ? titrePartFilFiscal
                              : !denomOk && !hasPart
                                ? 'Renseignez la dénomination de la société pour créer une participation'
                                : partFilFiscalLock && hasPart
                                  ? `${titrePartFilFiscal} Vous pouvez décocher pour retirer une participation existante.`
                                  : 'Participation = cette société aussi listée hors filiales dans la vue Participations'
                          }
                          aria-label={`Participation pour société ${idx + 1}`}
                          onChange={(ev) => toggleParticipationForEtab(idx, ev.target.checked)}
                        />
                      </td>
                      <td style={{ ...tdEtab, textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={hasFil}
                          disabled={filDisabled}
                          title={
                            partFilFiscalLock && !hasFil
                              ? titrePartFilFiscal
                              : !denomOk && !hasPart
                                ? 'Renseignez la dénomination ou cochez d’abord Participation pour cette société'
                                : partFilFiscalLock && hasFil
                                  ? `${titrePartFilFiscal} Vous pouvez décocher pour retirer le rôle filiale.`
                                  : 'Filiale = cette société aussi listée dans la vue Filiales (rôle contenant « filiale »)'
                          }
                          aria-label={`Filiale pour société ${idx + 1}`}
                          onChange={(ev) => toggleFilialeForEtab(idx, ev.target.checked)}
                        />
                      </td>
                      <td style={tdEtab}>
                        {!lierFocus && siege ? (
                          <span
                            style={{ display: 'inline-block', minHeight: 28 }}
                            title="Siège social : cette colonne est laissée vide ici — la liaison manuelle « Lier » ne s’applique pas au siège depuis cet écran."
                            aria-label="Siège social : colonne Liens SIRET vide dans cette vue."
                          />
                        ) : (
                          <LiensSiretColumnBody
                            liensArr={liensArr}
                            linked={linked}
                            secondaireLieSiegeAuto={secondaireLieSiegeAuto}
                            siretPrincipal={siretPrincipal}
                            format={formatSiretDisplay}
                            memeSirenDossier={partFilFiscalLock}
                          />
                        )}
                      </td>
                      <td style={tdEtab}>
                        {!lierFocus && siege ? (
                          <span
                            style={{ display: 'inline-block', minHeight: 28 }}
                            title="Siège social : pas de mise en attente pour une liaison manuelle depuis cet écran."
                            aria-label="Siège social : pas de mise en attente pour une liaison manuelle."
                          />
                        ) : lierFocus ? (
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: 8,
                              alignItems: 'center',
                              justifyContent: 'flex-start',
                            }}
                          >
                            <button
                              type="button"
                              style={{ ...S.btnOutline, padding: '6px 12px', fontSize: 12 }}
                              disabled={!peutLierSiret}
                              title={
                                siege
                                  ? 'Le siège social ne peut pas être lié manuellement à un autre SIRET depuis cet écran.'
                                  : partFilFiscalLock
                                    ? 'Même SIREN que la société dossier : liaison manuelle désactivée (périmètre interne).'
                                    : !peutOuvrirAssistant
                                      ? `Complétion ${pct}% — requis 100%`
                                      : secondaireLieSiegeAuto
                                        ? 'Rattachement siège déjà automatique ; vous pouvez lier d’autres SIRET du dossier.'
                                        : linked
                                          ? 'Ajouter un autre SIRET'
                                          : 'Ouvrir l’assistant pour lier un SIRET du dossier'
                              }
                              onClick={() => openLierOne(idx)}
                            >
                              Lier
                            </button>
                            <button
                              type="button"
                              style={{ ...NV.btnOutline, padding: '6px 10px', fontSize: 11 }}
                              title="Retirer cette société de la file sans lier — elle réapparaît dans « Liens des sociétés »."
                              onClick={() => dequeuePendingEtabByIdx(idx)}
                            >
                              Retirer de la file
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            style={{
                              ...S.btnOutline,
                              padding: '6px 12px',
                              fontSize: 12,
                            }}
                            disabled={!peutLierSiret}
                            title={
                              siege
                                ? 'Le siège social ne peut pas être mis en attente pour une liaison manuelle.'
                                : partFilFiscalLock
                                  ? 'Même SIREN dossier : pas de mise en attente pour liaison manuelle.'
                                  : !peutOuvrirAssistant
                                    ? `Complétion ${pct}% — requis 100 % pour la file`
                                    : linked
                                      ? 'Lié : la fiche a déjà au moins un lien SIRET. Cliquer coche la ligne dans la sélection au lieu d’une mise en attente.'
                                      : secondaireLieSiegeAuto
                                        ? 'Mettre en attente pour lier un autre SIRET en plus du rattachement siège auto.'
                                        : 'Mettre en attente — la ligne passera dans « Lier les sociétés »'
                            }
                            onClick={() => enqueueLierOne(idx)}
                          >
                            {linked ? 'Lié' : 'En attente'}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                }

                const { p, pi } = row;
                const pctPart = completenessParticipation(p);
                const peutLierParticipation = pctPart === 100;
                const plink = participationLie(p);
                const partLiensArr = Array.isArray(p.participationLiens) ? p.participationLiens : [];
                const hasFilOrphan = isParticipationFilialeRole(p);
                const rowKey = `orphan-${p.codeInterne || pi}-${pi}`;
                const tdOrphan = { ...NVAssocies.td, background: 'rgba(245, 243, 255, 0.35)' };
                return (
                  <tr key={rowKey}>
                    <td style={tdOrphan}>
                      <span style={{ color: '#64748b' }} aria-hidden>
                        —
                      </span>
                    </td>
                    <td style={tdOrphan}>
                      <span style={{ color: '#64748b' }}>—</span>
                    </td>
                    <td style={tdOrphan}>{(p.societe || '—').trim()}</td>
                    <td style={{ ...tdOrphan, fontVariantNumeric: 'tabular-nums' }}>{formatSiretDisplay(p.siret || p.siren)}</td>
                    <td style={tdOrphan}>—</td>
                    <td style={tdOrphan}>
                      <span style={{ fontWeight: 700, color: pctPart >= 80 ? '#059669' : '#d97706' }}>{pctPart}%</span>
                      <span style={{ display: 'block', fontSize: 10, color: '#94a3b8', marginTop: 2 }}>complét. participation</span>
                    </td>
                    <td style={tdOrphan}>
                      <span style={{ ...S.badge, background: '#ede9fe', color: '#6d28d9' }}>Participation</span>
                      {hasFilOrphan ? (
                        <span style={{ ...S.badge, marginLeft: 4, background: '#e0e7ff', color: '#4338ca' }}>Filiale</span>
                      ) : null}
                    </td>
                    <td style={{ ...tdOrphan, textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked
                        disabled={partBusy}
                        title="Décocher pour retirer cette ligne des participations (suppression de la fiche participation)"
                        aria-label={`Retirer la participation orpheline ${pi + 1}`}
                        onChange={(ev) => toggleParticipationForParticipationIndex(pi, ev.target.checked)}
                      />
                    </td>
                    <td style={{ ...tdOrphan, textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={hasFilOrphan}
                        disabled={partBusy}
                        title="Classe en filiale (rôle contenant « filiale »)"
                        aria-label={`Filiale participation ${pi + 1}`}
                        onChange={(ev) => toggleFilialeForParticipationIndex(pi, ev.target.checked)}
                      />
                    </td>
                    <td style={tdOrphan}>
                      <LiensSiretColumnBody
                        liensArr={partLiensArr}
                        linked={plink}
                        secondaireLieSiegeAuto={false}
                        siretPrincipal=""
                        format={formatSiretDisplay}
                      />
                    </td>
                    <td style={tdOrphan}>
                      {lierFocus ? (
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: 8,
                            alignItems: 'center',
                            justifyContent: 'flex-start',
                          }}
                        >
                          <button
                            type="button"
                            style={{ ...S.btnOutline, padding: '6px 12px', fontSize: 12 }}
                            disabled={partBusy || !peutLierParticipation}
                            title={
                              !peutLierParticipation
                                ? `Complétion ${pctPart}% — requis 100 % pour l’assistant « Lier »`
                                : plink
                                  ? 'Ajouter un autre SIRET lié à cette participation'
                                  : 'Ouvrir l’assistant pour lier un SIRET du dossier'
                            }
                            onClick={() => openLierParticipation(pi)}
                          >
                            Lier
                          </button>
                          <button
                            type="button"
                            style={{ ...NV.btnOutline, padding: '6px 10px', fontSize: 11 }}
                            disabled={partBusy}
                            title="Retirer cette participation de la file sans lier — elle réapparaît dans « Liens des sociétés »."
                            onClick={() => dequeuePendingParticipationByPi(pi)}
                          >
                            Retirer de la file
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          style={{
                            ...S.btnOutline,
                            padding: '6px 12px',
                            fontSize: 12,
                          }}
                          disabled={partBusy || !peutLierParticipation || plink}
                          title={
                            plink
                              ? 'Déjà liée — utilisez « Lier les sociétés (SIRET) » pour ajouter un autre SIRET.'
                              : !peutLierParticipation
                                ? `Complétion ${pctPart}% — requis 100 % pour la file`
                                : 'Mettre en attente — la ligne passera dans « Lier les sociétés »'
                          }
                          onClick={() => enqueueLierParticipation(pi)}
                        >
                          {plink ? 'Liée' : 'En attente'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
