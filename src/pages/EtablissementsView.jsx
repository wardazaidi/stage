/**
 * Vue native Siège & établissements — lecture / écriture hub (alignée sur persistExerciceJuridiqueEtablissements).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import ParticipationsView from './ParticipationsView';
import FilialesView from './FilialesView';
import {
  getExercicesHubSnapshot,
  readExerciceEtablissementsHub,
  persistExerciceJuridiqueEtablissements,
} from '../lib/storageKeys';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { canAccessHubLiensSiretViews } from '../lib/adminAccountsHub';
import { completenessEtablissement, normSiret14 } from '../lib/reseauTierUtils';
import { dateSortieToInputValue, HUB_ROW_DELETE_MAX_COMPLETION_PERCENT } from '../lib/hubDeletionRules';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import {
  hubTableScrollEtablissement,
  hubTableEtablissement,
  hubTableTh,
  hubTableTd,
  hubTableCellInput,
  hubTableCellInputEtablissement,
} from '../theme/hubDataTableStyles';

// @refresh reset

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

function siretDigitsStored(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 14);
}

/** Aligné sur storageKeys.hubIsSiegeEtablissement / LiensEtablissementsView. */
function estSiegeEtablissement(etab, siretPrincipal14) {
  if (!etab || typeof etab !== 'object') return false;
  const code = String(etab.codeInterne || '');
  if (code.startsWith('ETAB_SIEGE_')) return true;
  const denom = String(etab.denomination || '').toLowerCase();
  if (denom.includes('siège social') || denom.includes('siege social')) return true;
  const ps = normSiret14(siretPrincipal14 || '');
  const es = normSiret14(etab.siret || etab.numeroSIRET || '');
  return ps.length >= 14 && es.length >= 14 && ps === es;
}

function formatSiretReadable(d14) {
  const d = String(d14 || '').replace(/\D/g, '');
  if (!d) return '—';
  if (d.length <= 9) return d;
  return `${d.slice(0, 9)} ${d.slice(9)}`;
}

function genererCodeInterneEtab() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 50; i += 1) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

function emptyEtablissement() {
  return {
    codeInterne: genererCodeInterneEtab(),
    denomination: '',
    siret: '',
    adresse: '',
    codePostal: '',
    ville: '',
    telephone: '',
    email: '',
    activite: '',
    nombreSalaries: 0,
    etablissementLiens: [],
    etablissementLie: false,
    dateSortie: '',
  };
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#0284c7', '#0369a1'),
  btnPrimary: btnPrimaryGradient('#0284c7', '#0369a1'),
  cellInput: hubTableCellInput,
  cellInputEtab: hubTableCellInputEtablissement,
  siretInput: {
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: '0.04em',
    minWidth: 132,
    fontFamily: 'ui-monospace, "Cascadia Code", "Segoe UI Mono", Menlo, Consolas, monospace',
    fontSize: 13,
  },
  siretHint: {
    fontSize: 10,
    fontWeight: 600,
    lineHeight: 1.35,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    maxWidth: 208,
  },
  badgeSameSiren: {
    fontSize: 9,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: '#0369a1',
    background: '#e0f2fe',
    padding: '2px 8px',
    borderRadius: 6,
    border: '1px solid rgba(14, 165, 233, 0.38)',
    width: 'fit-content',
  },
  badgeAlignRef: {
    fontSize: 9,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: '#047857',
    background: 'rgba(16, 185, 129, 0.14)',
    padding: '2px 8px',
    borderRadius: 6,
    border: '1px solid rgba(5, 150, 105, 0.35)',
    width: 'fit-content',
  },
  badgeWarnRef: {
    fontSize: 9,
    fontWeight: 700,
    color: '#b45309',
    background: '#fffbeb',
    padding: '2px 8px',
    borderRadius: 6,
    border: '1px solid rgba(245, 158, 11, 0.45)',
    width: 'fit-content',
  },
  btnDanger: {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid rgba(220, 38, 38, 0.35)',
    background: '#fff',
    color: '#b91c1c',
    fontWeight: 700,
    fontSize: 12,
    cursor: 'pointer',
  },
  warnBanner: {
    marginBottom: 14,
    padding: '12px 16px',
    borderRadius: 12,
    border: '1px solid rgba(245, 158, 11, 0.4)',
    background: 'linear-gradient(180deg, rgba(254, 243, 199, 0.65) 0%, rgba(255, 251, 235, 0.9) 100%)',
    fontSize: 13,
    color: '#92400e',
    lineHeight: 1.5,
    flexShrink: 0,
  },
  infoBanner: {
    marginBottom: 14,
    padding: '12px 16px',
    borderRadius: 12,
    border: '1px solid rgba(13, 148, 136, 0.22)',
    background: 'linear-gradient(180deg, rgba(240, 253, 250, 0.95) 0%, #fff 100%)',
    fontSize: 13,
    color: '#0f766e',
    lineHeight: 1.5,
    flexShrink: 0,
    fontVariantNumeric: 'tabular-nums',
  },
};

const ETAB_TABS = [
  { id: 'etablissements', label: 'Siège & établissements' },
  { id: 'participations', label: 'Participations' },
  { id: 'filiales', label: 'Filiales' },
];
const ETAB_TAB_IDS = new Set(ETAB_TABS.map((t) => t.id));

function EtablissementSiretCell({ siret, rowKey, siretPrincipal14, isSiegeRow, tdStyle, onChange }) {
  const d = siretDigitsStored(siret);
  const hintId = `etab-siret-hint-${rowKey}`;
  const inputId = `etab-siret-${rowKey}`;
  const principalNorm = normSiret14(siretPrincipal14 || '');
  const rowFull = d.length >= 14 ? d.slice(0, 14) : '';

  let hintText = '';
  let hintColor = '#94a3b8';
  if (d.length === 0) {
    hintText = 'SIREN (9) + NIC (5) → 14 chiffres';
  } else if (d.length < 14) {
    hintText = `${14 - d.length} chiffre(s) manquant(s) · SIREN ${d.slice(0, 9) || '—'}`;
    hintColor = '#b45309';
  } else if (d === '00000000000000') {
    hintText = 'SIRET invalide';
    hintColor = '#dc2626';
  } else {
    hintText = formatSiretReadable(d);
    hintColor = '#059669';
  }

  const sameSirenSecondary =
    !isSiegeRow &&
    principalNorm.length === 14 &&
    rowFull.length === 14 &&
    principalNorm.slice(0, 9) === rowFull.slice(0, 9);

  const siegeMatchesPrincipal =
    isSiegeRow && principalNorm.length === 14 && rowFull.length === 14 && principalNorm === rowFull;

  const siegeDiffersPrincipal =
    isSiegeRow && principalNorm.length === 14 && rowFull.length === 14 && principalNorm !== rowFull;

  return (
    <td style={{ ...tdStyle, verticalAlign: 'top' }}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 156, maxWidth: 240 }}>
        <input
          id={inputId}
          aria-describedby={hintId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          spellCheck={false}
          placeholder="14 chiffres"
          title="SIRET INSEE : SIREN (9) + NIC (5)."
          style={{ ...S.cellInputEtab, ...S.siretInput }}
          value={d}
          maxLength={14}
          onChange={(ev) => onChange(siretDigitsStored(ev.target.value))}
        />
        <span id={hintId} style={{ ...S.siretHint, color: hintColor }}>
          {hintText}
        </span>
        {sameSirenSecondary ? (
          <span style={S.badgeSameSiren} title="Même SIREN que le référent dossier — lien siège automatique possible.">
            Même SIREN dossier
          </span>
        ) : null}
        {siegeMatchesPrincipal ? (
          <span style={S.badgeAlignRef} title="SIRET aligné sur le référent juridique / société dossier.">
            Aligné référent
          </span>
        ) : null}
        {siegeDiffersPrincipal ? (
          <span style={S.badgeWarnRef} title="Écart avec le SIRET juridique — vérifiez Informations juridiques.">
            Diffère du référent
          </span>
        ) : null}
      </div>
    </td>
  );
}

export default function EtablissementsView() {
  const { user, currentSociete } = useAuth();
  const canLiensHub = canAccessHubLiensSiretViews(user);
  const [searchParams, setSearchParams] = useSearchParams();
  const socCode = readSocCode(currentSociete);

  const tabRaw = searchParams.get('tab');
  const activeTab = ETAB_TAB_IDS.has(tabRaw) ? tabRaw : 'etablissements';

  const selectTab = (id) => {
    if (id === 'etablissements') setSearchParams({}, { replace: true });
    else setSearchParams({ tab: id }, { replace: true });
  };

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;

  const activeExercice = useMemo(() => {
    const list = Array.isArray(hubSnap.exercices) ? hubSnap.exercices : [];
    return list.find((e) => e && e.id === activeId) || null;
  }, [hubSnap.exercices, activeId]);

  const [rows, setRows] = useState([]);
  const [siretPrincipal, setSiretPrincipal] = useState('');
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);

  const rowsRef = useRef([]);
  const suppressHubReloadRef = useRef(false);
  rowsRef.current = rows;

  const reload = useCallback(() => {
    if (!user?.id || !socCode || !activeId) {
      setRows([]);
      setSiretPrincipal('');
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    const r = readExerciceEtablissementsHub(user.id, socCode, activeId);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setRows([]);
      setLoading(false);
      return;
    }
    setRows(Array.isArray(r.etablissements) ? r.etablissements.map((x) => ({ ...x })) : []);
    setSiretPrincipal(r.siretSocietePrincipal || '');
    setExerciceMeta(r.exerciceSnapshot || null);
    setLoading(false);
  }, [user?.id, socCode, activeId]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  useEffect(() => {
    const bump = () => {
      if (suppressHubReloadRef.current) return;
      reload();
      requestAnimationFrame(() => reload());
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    window.addEventListener(FINAXIS_EVENT.API_CACHE_READY, bump);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
      window.removeEventListener(FINAXIS_EVENT.API_CACHE_READY, bump);
    };
  }, [reload]);

  const persistEtablissementsSilent = useCallback(async () => {
    if (!user?.id || !socCode || !activeId) return false;
    const res = persistExerciceJuridiqueEtablissements(user.id, socCode, activeId, rowsRef.current);
    if (!res.success) {
      toast.error(res.error || 'Sauvegarde automatique impossible');
      return false;
    }
    return true;
  }, [user?.id, socCode, activeId]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: Boolean(user?.id && socCode && activeId && !loading),
    resetKey: activeId,
    deps: [rows, loading],
    onPersist: persistEtablissementsSilent,
    delayMs: 850,
    suppressReloadRef: suppressHubReloadRef,
  });

  const indices = useMemo(() => {
    const siege = [];
    const sec = [];
    rows.forEach((e, i) => {
      if (estSiegeEtablissement(e, siretPrincipal)) siege.push(i);
      else sec.push(i);
    });
    return { siegeIndices: siege, secondaryIndices: sec };
  }, [rows, siretPrincipal]);

  const updateRow = (idx, patch) => {
    setRows((prev) => prev.map((r, j) => (j === idx ? { ...r, ...patch } : r)));
  };

  const rs = String(currentSociete?.raisonSociale || currentSociete?.raison_sociale || '—').trim();

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société dans le HUB.</p>
      </div>
    );
  }

  const renderRow = (idx, { isSiegeRow, showDelete }) => {
    const e = rows[idx];
    const pct = completenessEtablissement(e);
    const liensN = Array.isArray(e.etablissementLiens) ? e.etablissementLiens.length : 0;
    const linked =
      liensN > 0 || e.etablissementLie === true || e.etablissementLie === 'true';

    return (
      <tr key={e.codeInterne || `row-${idx}`}>
        <td style={hubTableTd}>
          <span
            style={{
              display: 'inline-block',
              padding: '2px 8px',
              borderRadius: 8,
              fontSize: 11,
              fontWeight: 800,
              background: pct >= 100 ? 'rgba(16,185,129,0.15)' : 'rgba(148,163,184,0.2)',
              color: pct >= 100 ? '#047857' : '#64748b',
            }}
          >
            {pct}%
          </span>
        </td>
        <td style={hubTableTd}>{isSiegeRow ? 'Siège' : 'Secondaire'}</td>
        <td style={hubTableTd}>
          <input
            style={{ ...S.cellInputEtab, minWidth: 140 }}
            value={e.denomination || ''}
            onChange={(ev) => updateRow(idx, { denomination: ev.target.value })}
          />
        </td>
        <EtablissementSiretCell
          siret={e.siret}
          rowKey={String(e.codeInterne || idx)}
          siretPrincipal14={siretPrincipal}
          isSiegeRow={isSiegeRow}
          tdStyle={hubTableTd}
          onChange={(digits) => updateRow(idx, { siret: digits })}
        />
        <td style={hubTableTd}>
          <input
            style={S.cellInputEtab}
            value={e.adresse || ''}
            onChange={(ev) => updateRow(idx, { adresse: ev.target.value })}
          />
        </td>
        <td style={hubTableTd}>
          <input
            style={{ ...S.cellInputEtab, maxWidth: 88 }}
            value={e.codePostal || ''}
            onChange={(ev) => updateRow(idx, { codePostal: ev.target.value })}
          />
        </td>
        <td style={hubTableTd}>
          <input
            style={S.cellInputEtab}
            value={e.ville || ''}
            onChange={(ev) => updateRow(idx, { ville: ev.target.value })}
          />
        </td>
        <td
          style={{ ...hubTableTd, textAlign: 'center' }}
          title={
            isSiegeRow
              ? 'Siège social : la case Lié n’est pas modifiable ici — voir Liens des sociétés.'
              : `${liensN} lien(s) SIRET — détail dans Liens des sociétés`
          }
        >
          <input
            type="checkbox"
            checked={linked}
            disabled={isSiegeRow}
            style={isSiegeRow ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
            onChange={(ev) => {
              if (isSiegeRow) return;
              const c = ev.target.checked;
              updateRow(
                idx,
                c
                  ? { etablissementLie: true }
                  : { etablissementLie: false, etablissementLiens: [] }
              );
            }}
          />
        </td>
        <td style={hubTableTd}>
          <input
            type="date"
            style={{ ...S.cellInputEtab, maxWidth: 138, fontVariantNumeric: 'tabular-nums' }}
            value={dateSortieToInputValue(e.dateSortie)}
            title="Date de sortie du périmètre (obligatoire pour retirer une ligne très renseignée)"
            onChange={(ev) => updateRow(idx, { dateSortie: ev.target.value || '' })}
          />
        </td>
      </tr>
    );
  };

  return (
    <div
      className="native-view-modern"
      style={{
        ...S.page,
        flex: '1 1 auto',
        minHeight: 0,
        /* Pas de clip ici : le panneau d’onglets gère le défilement pour tout voir */
        overflow: 'visible',
        display: 'flex',
        flexDirection: 'column',
        paddingBottom: 'clamp(12px, 2vw, 22px)',
      }}
    >
      <div style={{ ...S.header, flexShrink: 0 }}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>🏢</div>
          <div>
            <h2 style={S.headerTitle}>Établissements</h2>
            <p style={S.headerSub}>
              Siège, unités locales, participations et filiales pour <strong>{rs}</strong>.
              {canLiensHub ? (
                <>
                  {' '}
                  Réseau SIRET :{' '}
                  <Link to={getDashboardModuleHref('liensEtablissements')} style={{ fontWeight: 700, color: '#0369a1' }}>
                    Liens des sociétés
                  </Link>
                  .
                </>
              ) : null}{' '}
              <strong>Participations</strong> : tableau natif (cet onglet ou{' '}
              <Link to={getDashboardModuleHref('participations')} style={{ fontWeight: 700, color: '#0369a1' }}>
                /dashboard/participations
              </Link>
              ). <strong>Filiales</strong> : tableau natif (cet onglet ou{' '}
              <Link to={getDashboardModuleHref('filiales')} style={{ fontWeight: 700, color: '#0369a1' }}>
                /dashboard/filiales
              </Link>
              ). <Link to={getDashboardModuleHref('etatAvancementFiches')} style={{ fontWeight: 700, color: '#0d9488' }}>
                État d&apos;avancement
              </Link>{' '}
              (fiches sociale, comptable, juridique par entité).
            </p>
          </div>
        </div>
        <div style={{ ...S.actions, flexWrap: 'wrap' }}>
          {activeTab === 'etablissements' ? (
            <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
          ) : null}
          <Link to={getDashboardModuleHref('exercices')} style={S.btnOutline}>
            Exercices
          </Link>
        </div>
      </div>

      {!activeId ? (
        <div style={S.warnBanner}>
          <strong>Aucun exercice actif.</strong> Sélectionnez ou créez un exercice pour rattacher les données du réseau au
          dossier.
          <div style={{ marginTop: 10 }}>
            <Link to={getDashboardModuleHref('exercices')} style={{ ...S.btnOutline, fontWeight: 700, color: '#b45309' }}>
              Ouvrir Exercices
            </Link>
          </div>
        </div>
      ) : (
        <div style={S.infoBanner}>
          Données affichées pour l&apos;exercice actif{' '}
          <strong>{activeExercice?.codeExercice || exerciceMeta?.codeExercice || activeId}</strong>
          {(activeExercice?.dateDebut || activeExercice?.dateFin || exerciceMeta?.dateDebut || exerciceMeta?.dateFin) ? (
            <>
              {' '}
              · {formatDateFr(activeExercice?.dateDebut || exerciceMeta?.dateDebut)} →{' '}
              {formatDateFr(activeExercice?.dateFin || exerciceMeta?.dateFin)}
            </>
          ) : null}
        </div>
      )}

      <div
        style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14, flexShrink: 0 }}
        role="tablist"
        aria-label="Sections établissements et réseau"
      >
        {ETAB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeTab === t.id}
            id={`etab-tab-${t.id}`}
            aria-controls={`etab-panel-${t.id}`}
            style={{
              padding: '11px 18px',
              borderRadius: 12,
              border:
                activeTab === t.id ? '2px solid rgba(13, 148, 136, 0.55)' : '1px solid rgba(15, 23, 42, 0.12)',
              background: activeTab === t.id ? 'rgba(13, 148, 136, 0.09)' : '#fff',
              color: activeTab === t.id ? '#065f46' : '#64748b',
              fontWeight: 700,
              fontSize: 13,
              cursor: 'pointer',
            }}
            onClick={() => selectTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div
        role="tabpanel"
        id={`etab-panel-${activeTab}`}
        aria-labelledby={`etab-tab-${activeTab}`}
        style={{
          flex: '1 1 auto',
          minHeight: 0,
          display: 'flex',
          flexDirection: 'column',
          /* Zone scrollable unique pour l’onglet : évite contenu tronqué entre wrappers flex */
          overflowY: 'auto',
          overflowX: 'hidden',
          WebkitOverflowScrolling: 'touch',
          paddingBottom: 24,
        }}
      >
        {activeTab === 'etablissements' ? (
          <div style={{ flex: '0 0 auto', width: '100%' }}>
            {!activeId ? (
              <p style={{ padding: 16, color: '#64748b', margin: 0 }}>
                Choisissez un exercice actif pour modifier le tableau siège et établissements secondaires.
              </p>
            ) : loading ? (
              <p style={{ padding: 24, color: '#64748b' }}>Chargement…</p>
            ) : (
              <>
                <h3 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                  Siège &amp; établissements
                </h3>
                <p style={{ fontSize: 13, color: '#475569', lineHeight: 1.55, marginBottom: 14 }}>
                  Référent SIRET siège :{' '}
                  <strong>{siretPrincipal ? formatSiretReadable(siretPrincipal) : '—'}</strong> (cf.{' '}
                  <Link to={getDashboardModuleHref('juridique')} style={{ fontWeight: 700, color: '#0369a1' }}>
                    Juridique
                  </Link>
                  ). Les lignes <strong>Siège</strong> sont détectées (code <code>ETAB_SIEGE_*</code>, libellé « siège
                  social », ou SIRET = référent). Les établissements secondaires du même <strong>SIREN</strong> peuvent être
                  reliés au siège automatiquement. La case <strong>Lié</strong> du siège est en lecture seule ; pour les
                  secondaires, décochez <strong>Lié</strong> pour retirer les liens SIRET
                  {canLiensHub ? (
                    <>
                      {' '}
                      (détail dans{' '}
                      <Link to={getDashboardModuleHref('liensEtablissements')} style={{ fontWeight: 700, color: '#0369a1' }}>
                        Liens des sociétés
                      </Link>
                      )
                    </>
                  ) : (
                    ' (vue Liens des sociétés : administrateurs de la société uniquement)'
                  )}
                  .
                  Le nombre de lignes et les suppressions se pilotent dans <strong>Paramètres</strong> (nombre prévu).
                  La saisie est <strong>enregistrée automatiquement</strong>. Au-delà de{' '}
                  <strong>{HUB_ROW_DELETE_MAX_COMPLETION_PERCENT}&nbsp;%</strong> de complétude, utilisez la colonne{' '}
                  <strong>Sortie</strong> plutôt qu&apos;une suppression de ligne.
                </p>

                <section style={{ marginBottom: 22, flexShrink: 0 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>Siège social</h4>
                  <div style={hubTableScrollEtablissement}>
                    <table style={hubTableEtablissement}>
                      <thead>
                        <tr>
                          <th style={hubTableTh}>%</th>
                          <th style={hubTableTh}>Type</th>
                          <th style={hubTableTh}>Dénomination</th>
                          <th style={hubTableTh} title="SIRET 14 chiffres">
                            SIRET <span style={{ fontWeight: 600, color: '#64748b', fontSize: 11 }}>(14)</span>
                          </th>
                          <th style={hubTableTh}>Adresse</th>
                          <th style={hubTableTh}>CP</th>
                          <th style={hubTableTh}>Ville</th>
                          <th style={hubTableTh}>Lié</th>
                          <th style={hubTableTh} title={`Si complétude > ${HUB_ROW_DELETE_MAX_COMPLETION_PERCENT} % : pas de suppression sans date`}>
                            Sortie
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {indices.siegeIndices.length === 0 ? (
                          <tr>
                            <td colSpan={9} style={{ ...hubTableTd, color: '#64748b', fontStyle: 'italic' }}>
                              Aucune ligne siège détectée — utilisez le même SIRET que dans Juridique ou un libellé « siège
                              social », ou ajoutez un établissement secondaire puis classez-le.
                            </td>
                          </tr>
                        ) : (
                          indices.siegeIndices.map((idx) => renderRow(idx, { isSiegeRow: true }))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section style={{ flexShrink: 0, marginTop: 8 }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: 15, fontWeight: 800, color: '#0f172a' }}>
                    Établissements secondaires
                  </h4>
                  <div style={hubTableScrollEtablissement}>
                    <table style={hubTableEtablissement}>
                      <thead>
                        <tr>
                          <th style={hubTableTh}>%</th>
                          <th style={hubTableTh}>Type</th>
                          <th style={hubTableTh}>Dénomination</th>
                          <th style={hubTableTh}>
                            SIRET <span style={{ fontWeight: 600, color: '#64748b', fontSize: 11 }}>(14)</span>
                          </th>
                          <th style={hubTableTh}>Adresse</th>
                          <th style={hubTableTh}>CP</th>
                          <th style={hubTableTh}>Ville</th>
                          <th style={hubTableTh}>Lié</th>
                          <th style={hubTableTh} title={`Si complétude > ${HUB_ROW_DELETE_MAX_COMPLETION_PERCENT} % : pas de suppression sans date`}>
                            Sortie
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {indices.secondaryIndices.length === 0 ? (
                          <tr>
                            <td colSpan={9} style={{ ...hubTableTd, color: '#64748b' }}>
                              Aucun établissement secondaire.
                            </td>
                          </tr>
                        ) : (
                          indices.secondaryIndices.map((idx) => renderRow(idx, { isSiegeRow: false }))
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              </>
            )}
          </div>
        ) : activeTab === 'participations' ? (
          <ParticipationsView embedded />
        ) : (
          <FilialesView embedded />
        )}
      </div>
    </div>
  );
}
