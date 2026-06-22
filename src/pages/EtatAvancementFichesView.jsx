/**
 * État d'avancement — fiches sociale, comptable et juridique par entité (siège, participations, filiales).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { getExercicesHubSnapshot, readExerciceParticipationsHub } from '../lib/storageKeys';
import { isParticipationFilialeRole } from '../lib/reseauTierUtils';
import {
  ETAT_AVANCEMENT_SOCIAL_ITEMS,
  ETAT_AVANCEMENT_COMPTABLE_ITEMS,
  ETAT_AVANCEMENT_FISCAL_ITEMS,
  ETAT_AVANCEMENT_JURIDIQUE_ITEMS,
  ETAT_AVANCEMENT_SECTION_KEYS,
  buildEtatAvancementScopeKey,
  readEtatAvancementScope,
  persistEtatAvancementScope,
} from '../lib/etatAvancementFichesStorage';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import { loadAppDelaisMerged } from '../lib/appDelaisStorage';
import { formatExerciceTitleForUi } from '../components/dashboardLayoutUtils';
import EtatAvancementMonthTable from '../components/EtatAvancementMonthTable';
import {
  applyMonthCheckAll,
  countYearTableProgress,
  getItemDoneForMonth,
  getMonthKeysForYear,
  getPlanningYearFromExercice,
  inferEcheanceFromLabel,
  isItemDueInMonth,
  setItemDoneForMonth,
} from '../lib/etatAvancementEcheances';

const SECTION_META = {
  social: {
    title: 'Fiche sociale',
    short: 'Social',
    icon: '👷',
    accent: '#0d9488',
    accent2: '#14b8a6',
    intro: 'Paie, DSN, charges sociales, attestations et contrôles organismes.',
  },
  comptable: {
    title: 'Fiche comptable',
    short: 'Comptable',
    icon: '📒',
    accent: '#2563eb',
    accent2: '#3b82f6',
    intro: 'Tenue, révision, clôture, inventaire et remise des comptes au client.',
  },
  fiscal: {
    title: 'Fiche fiscale',
    short: 'Fiscal',
    icon: '📋',
    accent: '#d97706',
    accent2: '#f59e0b',
    intro: 'TVA, liasse, IS, CVAE, IFU et contrôles — périmètre déclaratif cabinet EC.',
  },
  juridique: {
    title: 'Fiche juridique',
    short: 'Juridique',
    icon: '⚖️',
    accent: '#7c3aed',
    accent2: '#8b5cf6',
    intro: 'AGO/AGE, greffe, constitution, secrétariat et suivi dossiers juridiques.',
  },
};

const ENTITY_BADGE = {
  Siège: { bg: 'rgba(13,148,136,.12)', color: '#0f766e', border: 'rgba(13,148,136,.35)' },
  Participation: { bg: 'rgba(37,99,235,.1)', color: '#1d4ed8', border: 'rgba(37,99,235,.3)' },
  Filiale: { bg: 'rgba(124,58,237,.1)', color: '#6d28d9', border: 'rgba(124,58,237,.3)' },
};

const S = {
  ...NV,
  page: {
    ...NV.page,
    background: 'linear-gradient(168deg, #eef6f7 0%, #f4f8fc 42%, #ffffff 100%)',
  },
  header: {
    ...NV.header,
    background:
      'linear-gradient(140deg, rgba(255,255,255,.98) 0%, rgba(240,253,250,.95) 52%, rgba(236,254,255,.94) 100%)',
    border: '1px solid rgba(13,148,136,.2)',
    boxShadow: '0 16px 40px -28px rgba(13,148,136,.4)',
  },
  headerIcon: headerIconGradient('#0d9488', '#6366f1'),
  btnPrimary: btnPrimaryGradient('#0d9488', '#0891b2'),
  metricRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(148px, 1fr))',
    gap: 12,
    marginBottom: 4,
  },
  metricCard: {
    padding: '14px 16px',
    borderRadius: 14,
    border: '1px solid rgba(15, 23, 42, 0.08)',
    background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)',
    boxShadow: '0 4px 14px -8px rgba(15, 23, 42, 0.12)',
  },
  metricVal: {
    display: 'block',
    fontSize: 22,
    fontWeight: 800,
    letterSpacing: '-0.03em',
    color: '#0f172a',
    lineHeight: 1.1,
  },
  metricLbl: {
    display: 'block',
    marginTop: 4,
    fontSize: 11,
    fontWeight: 600,
    color: '#64748b',
    lineHeight: 1.35,
  },
  contextCard: {
    ...NV.card,
    padding: '18px 20px',
    marginBottom: 18,
  },
  entityPills: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
  },
  entityPill: (active) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 14px',
    borderRadius: 12,
    border: active ? '2px solid #0d9488' : '1px solid rgba(15, 23, 42, 0.12)',
    background: active ? 'linear-gradient(180deg, #f0fdfa, #ffffff)' : '#ffffff',
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: active ? 700 : 500,
    color: '#0f172a',
    boxShadow: active ? '0 8px 20px -12px rgba(13, 148, 136, 0.45)' : '0 2px 6px -4px rgba(15, 23, 42, 0.08)',
    textAlign: 'left',
    maxWidth: '100%',
  }),
  tabs: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  tab: (active, accent) => ({
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 16px',
    borderRadius: 12,
    border: active ? `2px solid ${accent}` : '1px solid rgba(15, 23, 42, 0.1)',
    background: active ? '#ffffff' : 'rgba(255,255,255,.7)',
    cursor: 'pointer',
    fontSize: 13,
    fontWeight: active ? 800 : 600,
    color: active ? '#0f172a' : '#475569',
    boxShadow: active ? `0 10px 24px -14px ${accent}88` : 'none',
  }),
  sectionCard: (accent) => ({
    ...NV.card,
    padding: 0,
    overflow: 'hidden',
    marginBottom: 18,
    border: `1px solid ${accent}33`,
    boxShadow: `0 12px 32px -20px ${accent}55`,
  }),
  sectionHead: (accent, accent2) => ({
    padding: '18px 20px 16px',
    background: `linear-gradient(105deg, ${accent}14 0%, ${accent2}0a 55%, #ffffff 100%)`,
    borderBottom: `1px solid ${accent}22`,
  }),
  sectionBody: {
    padding: '16px 20px 20px',
  },
  toolbar: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
    marginBottom: 14,
  },
  searchInput: {
    flex: '1 1 220px',
    minWidth: 0,
    maxWidth: 360,
    padding: '10px 14px 10px 36px',
    fontSize: 13,
    border: '1px solid var(--nv-border-strong)',
    borderRadius: 10,
    background:
      '#fff url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'16\' height=\'16\' fill=\'%2394a3b8\' viewBox=\'0 0 16 16\'%3E%3Cpath d=\'M11.742 10.344a6.5 6.5 0 1 0-1.397 1.398h-.001l3.85 3.85a1 1 0 0 0 1.415-1.414l-3.85-3.85zm-5.242 1.1a5 5 0 1 1 0-10 5 5 0 0 1 0 10z\'/%3E%3C/svg%3E") no-repeat 12px center',
  },
  checkRow: (checked, accent) => ({
    display: 'flex',
    alignItems: 'flex-start',
    gap: 10,
    padding: '10px 12px',
    borderRadius: 10,
    border: checked ? `1px solid ${accent}44` : '1px solid rgba(15, 23, 42, 0.06)',
    background: checked ? `${accent}0c` : '#fafbfc',
    transition: 'background .15s, border-color .15s',
  }),
  stickyBar: {
    position: 'sticky',
    bottom: 0,
    zIndex: 20,
    marginTop: 8,
    padding: '14px 18px',
    borderRadius: 14,
    border: '1px solid rgba(13, 148, 136, 0.25)',
    background: 'linear-gradient(180deg, rgba(255,255,255,.97) 0%, rgba(240,253,250,.98) 100%)',
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
    boxShadow: '0 -8px 28px -12px rgba(15, 23, 42, 0.2)',
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
  },
};

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? '').trim();
}

function formatExerciceActifLabel(ex) {
  if (!ex) return '';
  const base = formatExerciceTitleForUi(ex);
  const st = String(ex.statut || '').trim();
  if (st) return `${base} · ${st.replace(/_/g, ' ')}`;
  return base;
}

function formatSiretHuman(s) {
  const d = String(s || '').replace(/\D/g, '').slice(0, 14);
  if (!d) return '';
  if (d.length !== 14) return d;
  return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6, 9)} ${d.slice(9, 14)}`;
}

function mergeSectionItems(baseItems, customArr) {
  const customs = (customArr || []).map((c) => ({
    id: c.id,
    label: c.label,
    removable: true,
    echeance: c.echeance || inferEcheanceFromLabel(c.label),
  }));
  return [...baseItems, ...customs];
}


function normalizeSearch(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function ProgressBar({ pct, accent, accent2 }) {
  return (
    <div
      style={{ ...NV.progressBar, height: 8, marginTop: 8 }}
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div
        style={{
          ...NV.progressFill(pct),
          background: `linear-gradient(90deg, ${accent}, ${accent2})`,
        }}
      />
    </div>
  );
}

function EntityBadge({ badge }) {
  const b = ENTITY_BADGE[badge] || ENTITY_BADGE.Siège;
  return (
    <span
      style={{
        fontSize: 10,
        fontWeight: 800,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        padding: '3px 8px',
        borderRadius: 6,
        background: b.bg,
        color: b.color,
        border: `1px solid ${b.border}`,
        flexShrink: 0,
      }}
    >
      {badge}
    </span>
  );
}

function SectionPanel({
  meta,
  items,
  sectionState,
  planningYear,
  monthKeys,
  draft,
  onDraft,
  onAdd,
  onToggleCell,
  onToggleColumn,
  onRemoveCustom,
  onCheckAll,
  onUncheckAll,
  disabled,
  filter,
  onFilter,
}) {
  const prog = countYearTableProgress(items, sectionState, planningYear);

  return (
    <div style={S.sectionCard(meta.accent)}>
      <div style={S.sectionHead(meta.accent, meta.accent2)}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-start', justifyContent: 'space-between' }}>
          <div style={{ flex: '1 1 240px', minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
              <span style={{ fontSize: 22 }} aria-hidden>{meta.icon}</span>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#0f172a' }}>{meta.title}</h2>
            </div>
            <p style={{ margin: 0, fontSize: 13, color: '#475569', lineHeight: 1.55 }}>{meta.intro}</p>
            <p style={{ margin: '8px 0 0', fontSize: 12, color: '#64748b' }}>
              Libellé en ligne, 12 colonnes mensuelles — cochez le mois traité.
            </p>
          </div>
          <div style={{ textAlign: 'right', minWidth: 120 }}>
            <span style={{ fontSize: 28, fontWeight: 800, color: meta.accent, letterSpacing: '-0.03em' }}>{prog.pct}%</span>
            <span style={{ display: 'block', fontSize: 12, color: '#64748b', marginTop: 2 }}>
              {prog.checked} / {prog.total} cases ({planningYear})
            </span>
          </div>
        </div>
        <ProgressBar pct={prog.pct} accent={meta.accent} accent2={meta.accent2} />
      </div>
      <div style={S.sectionBody}>
        <div style={S.toolbar}>
          <input
            type="search"
            placeholder="Filtrer les libellés…"
            value={filter}
            disabled={disabled}
            onChange={(e) => onFilter(e.target.value)}
            style={S.searchInput}
            aria-label={`Rechercher dans ${meta.title}`}
          />
          <button type="button" className="btn btn-outline btn-sm" disabled={disabled} onClick={onCheckAll}>
            Tout cocher (année)
          </button>
          <button type="button" className="btn btn-outline btn-sm" disabled={disabled} onClick={onUncheckAll}>
            Tout décocher
          </button>
        </div>
        <EtatAvancementMonthTable
          items={items}
          sectionState={sectionState}
          monthKeys={monthKeys}
          disabled={disabled}
          accent={meta.accent}
          filter={filter}
          onToggleCell={onToggleCell}
          onToggleColumn={onToggleColumn}
          onRemoveCustom={onRemoveCustom}
        />
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
            alignItems: 'center',
            marginTop: 16,
            paddingTop: 14,
            borderTop: '1px solid rgba(148, 163, 184, 0.25)',
          }}
        >
          <input
            type="text"
            className="form-input"
            placeholder="Libellé personnalisé à ajouter…"
            value={draft}
            disabled={disabled}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                onAdd();
              }
            }}
            style={{ flex: '1 1 220px', minWidth: 0, maxWidth: 420, fontSize: 13 }}
          />
          <button type="button" className="btn btn-outline btn-sm" disabled={disabled} onClick={onAdd}>
            Ajouter une ligne
          </button>
        </div>
      </div>
    </div>
  );
}


export default function EtatAvancementFichesView() {
  const { user, currentSociete } = useAuth();
  const socCode = useMemo(() => readSocCode(currentSociete), [currentSociete]);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;

  const activeExercice = useMemo(() => {
    const list = Array.isArray(hubSnap.exercices) ? hubSnap.exercices : [];
    return list.find((e) => e && e.id === activeId) || null;
  }, [hubSnap.exercices, activeId]);

  const exerciceActifLibelle = useMemo(() => formatExerciceActifLabel(activeExercice), [activeExercice]);

  const societeLibelle = useMemo(() => {
    const rs = String(currentSociete?.raisonSociale || '').trim();
    const siretRaw = currentSociete?.siret ?? currentSociete?.SIRET ?? '';
    const st = formatSiretHuman(siretRaw);
    if (rs && st) return `${rs} · SIRET ${st}`;
    if (rs) return rs;
    if (st) return `SIRET ${st}`;
    return '—';
  }, [currentSociete]);

  const [reloadTick, setReloadTick] = useState(0);
  const [selectedKey, setSelectedKey] = useState('');
  const [activeTab, setActiveTab] = useState('social');
  const [filters, setFilters] = useState({
    social: '',
    comptable: '',
    fiscal: '',
    juridique: '',
  });
  const [social, setSocial] = useState({});
  const [comptable, setComptable] = useState({});
  const [fiscal, setFiscal] = useState({});
  const [juridique, setJuridique] = useState({});
  const [customLines, setCustomLines] = useState({
    social: [],
    comptable: [],
    fiscal: [],
    juridique: [],
  });
  const [drafts, setDrafts] = useState({
    social: '',
    comptable: '',
    fiscal: '',
    juridique: '',
  });
  const [saveStatus, setSaveStatus] = useState('idle');
  const skipAutosaveRef = useRef(true);
  const suppressReloadRef = useRef(false);
  const saveStatusHideRef = useRef(null);
  const dataRef = useRef({ social: {}, comptable: {}, fiscal: {}, juridique: {}, customLines: {}, scopeKey: '' });

  const mergedSocial = useMemo(
    () => mergeSectionItems(ETAT_AVANCEMENT_SOCIAL_ITEMS, customLines.social),
    [customLines.social]
  );
  const mergedComptable = useMemo(
    () => mergeSectionItems(ETAT_AVANCEMENT_COMPTABLE_ITEMS, customLines.comptable),
    [customLines.comptable]
  );
  const mergedFiscal = useMemo(
    () => mergeSectionItems(ETAT_AVANCEMENT_FISCAL_ITEMS, customLines.fiscal),
    [customLines.fiscal]
  );
  const mergedJuridique = useMemo(
    () => mergeSectionItems(ETAT_AVANCEMENT_JURIDIQUE_ITEMS, customLines.juridique),
    [customLines.juridique]
  );

  const refresh = useCallback(() => setReloadTick((t) => t + 1), []);

  useEffect(() => {
    const onExt = () => {
      if (suppressReloadRef.current) {
        suppressReloadRef.current = false;
        return;
      }
      refresh();
    };
    window.addEventListener('storage', onExt);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onExt);
    return () => {
      window.removeEventListener('storage', onExt);
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onExt);
    };
  }, [refresh]);

  const entities = useMemo(() => {
    const list = [];
    const rs = String(currentSociete?.raisonSociale || '').trim() || socCode || 'Société';
    if (socCode) {
      list.push({
        entityKey: `siege:${socCode}`,
        label: `${rs} (siège)`,
        badge: 'Siège',
      });
    }
    if (!user?.id || !socCode || !activeId) return list;
    const r = readExerciceParticipationsHub(user.id, socCode, activeId);
    if (!r.success || !Array.isArray(r.participations)) return list;
    for (const p of r.participations) {
      const ck = String(p?.codeInterne || '').trim();
      if (!ck) continue;
      const roleF = isParticipationFilialeRole(p);
      const nom = String(p?.societe || '').trim() || String(p?.siret || '').trim() || ck;
      list.push({
        entityKey: `part:${ck}`,
        label: nom,
        badge: roleF ? 'Filiale' : 'Participation',
      });
    }
    return list;
  }, [user?.id, socCode, activeId, currentSociete?.raisonSociale, reloadTick]);

  useEffect(() => {
    if (!entities.length) {
      setSelectedKey('');
      return;
    }
    if (!selectedKey || !entities.some((e) => e.entityKey === selectedKey)) {
      setSelectedKey(entities[0].entityKey);
    }
  }, [entities, selectedKey]);

  const scopeKey = useMemo(() => {
    if (!user?.id || !socCode || !activeId || !selectedKey) return '';
    return buildEtatAvancementScopeKey({
      userId: user.id,
      societeCode: socCode,
      exerciceId: activeId,
      entityKey: selectedKey,
    });
  }, [user?.id, socCode, activeId, selectedKey]);

  dataRef.current = { social, comptable, fiscal, juridique, customLines, scopeKey };

  useEffect(() => {
    skipAutosaveRef.current = true;
    if (!scopeKey) {
      setSocial({});
      setComptable({});
      setFiscal({});
      setJuridique({});
      setCustomLines({ social: [], comptable: [], fiscal: [], juridique: [] });
      setSaveStatus('idle');
      return;
    }
    const row = readEtatAvancementScope(scopeKey);
    setSocial(row.social);
    setComptable(row.comptable);
    setFiscal(row.fiscal);
    setJuridique(row.juridique);
    setCustomLines(row.customLines);
    setSaveStatus('idle');
  }, [scopeKey, reloadTick]);

  useEffect(() => {
    if (!scopeKey) return undefined;
    if (skipAutosaveRef.current) {
      skipAutosaveRef.current = false;
      return undefined;
    }

    const delay = Math.max(400, Number(loadAppDelaisMerged().autoSaveDelayMs) || 1500);
    const timer = setTimeout(() => {
      const { social: s, comptable: c, fiscal: f, juridique: j, customLines: cl, scopeKey: sk } =
        dataRef.current;
      if (!sk) return;

      setSaveStatus('saving');
      try {
        persistEtatAvancementScope(sk, {
          social: s,
          comptable: c,
          fiscal: f,
          juridique: j,
          customLines: cl,
        });
        suppressReloadRef.current = true;
        dispatchFinaxisDataSaved();
        setSaveStatus('saved');
        if (saveStatusHideRef.current) clearTimeout(saveStatusHideRef.current);
        saveStatusHideRef.current = setTimeout(() => setSaveStatus('idle'), 2500);
      } catch (e) {
        console.warn(e);
        setSaveStatus('error');
        toast.error('Sauvegarde automatique impossible.');
      }
    }, delay);

    return () => clearTimeout(timer);
  }, [social, comptable, fiscal, juridique, customLines, scopeKey]);

  const planningYear = useMemo(() => getPlanningYearFromExercice(activeExercice), [activeExercice]);
  const monthKeys = useMemo(() => getMonthKeysForYear(planningYear), [planningYear]);

  const progSocial = useMemo(
    () => countYearTableProgress(mergedSocial, social, planningYear),
    [mergedSocial, social, planningYear]
  );
  const progComptable = useMemo(
    () => countYearTableProgress(mergedComptable, comptable, planningYear),
    [mergedComptable, comptable, planningYear]
  );
  const progFiscal = useMemo(
    () => countYearTableProgress(mergedFiscal, fiscal, planningYear),
    [mergedFiscal, fiscal, planningYear]
  );
  const progJuridique = useMemo(
    () => countYearTableProgress(mergedJuridique, juridique, planningYear),
    [mergedJuridique, juridique, planningYear]
  );

  const globalProg = useMemo(() => {
    const all = [...mergedSocial, ...mergedComptable, ...mergedFiscal, ...mergedJuridique];
    return countYearTableProgress(all, { ...social, ...comptable, ...fiscal, ...juridique }, planningYear);
  }, [
    mergedSocial,
    mergedComptable,
    mergedFiscal,
    mergedJuridique,
    social,
    comptable,
    fiscal,
    juridique,
    planningYear,
  ]);

  const toggleMonth = (section, itemId, monthKey) => {
    const flip = (setter) =>
      setter((m) =>
        setItemDoneForMonth(m, itemId, monthKey, !getItemDoneForMonth(m, itemId, monthKey))
      );
    if (section === 'social') flip(setSocial);
    if (section === 'comptable') flip(setComptable);
    if (section === 'fiscal') flip(setFiscal);
    if (section === 'juridique') flip(setJuridique);
  };

  const toggleMonthColumn = (section, items, monthKey, checked) => {
    const apply = (setter) =>
      setter((m) => {
        let next = { ...m };
        for (const it of items) {
          if (!isItemDueInMonth(it, monthKey)) continue;
          next = setItemDoneForMonth(next, it.id, monthKey, checked);
        }
        return next;
      });
    if (section === 'social') apply(setSocial);
    if (section === 'comptable') apply(setComptable);
    if (section === 'fiscal') apply(setFiscal);
    if (section === 'juridique') apply(setJuridique);
  };

  const setSectionAll = useCallback(
    (section, items, checked) => {
      const apply = (setter) => setter((m) => applyMonthCheckAll(m, items, monthKeys, checked, { onlyDue: true }));
      if (section === 'social') apply(setSocial);
      if (section === 'comptable') apply(setComptable);
      if (section === 'fiscal') apply(setFiscal);
      if (section === 'juridique') apply(setJuridique);
    },
    [monthKeys]
  );

  const setAllFiches = useCallback(
    (checked) => {
      setSocial((m) => applyMonthCheckAll(m, mergedSocial, monthKeys, checked, { onlyDue: true }));
      setComptable((m) => applyMonthCheckAll(m, mergedComptable, monthKeys, checked, { onlyDue: true }));
      setFiscal((m) => applyMonthCheckAll(m, mergedFiscal, monthKeys, checked, { onlyDue: true }));
      setJuridique((m) => applyMonthCheckAll(m, mergedJuridique, monthKeys, checked, { onlyDue: true }));
    },
    [mergedSocial, mergedComptable, mergedFiscal, mergedJuridique, monthKeys]
  );

  const addCustomLine = (section) => {
    const label = String(drafts[section] || '').trim();
    if (!label) {
      toast.warn('Saisissez un libellé.');
      return;
    }
    const id = `${section}_c_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    setCustomLines((cl) => ({
      ...cl,
      [section]: [...(cl[section] || []), { id, label }],
    }));
    setDrafts((d) => ({ ...d, [section]: '' }));
  };

  const removeCustomLine = (section, id) => {
    setCustomLines((cl) => ({
      ...cl,
      [section]: (cl[section] || []).filter((x) => x.id !== id),
    }));
    const drop = (m) => {
      const n = { ...m };
      delete n[id];
      return n;
    };
    if (section === 'social') setSocial(drop);
    if (section === 'comptable') setComptable(drop);
    if (section === 'fiscal') setFiscal(drop);
    if (section === 'juridique') setJuridique(drop);
  };

  const disabledForm = !scopeKey;

  const saveStatusLabel =
    saveStatus === 'saving'
      ? 'Enregistrement…'
      : saveStatus === 'saved'
        ? 'Enregistré'
        : saveStatus === 'error'
          ? 'Erreur de sauvegarde'
          : 'Sauvegarde automatique';
  const saveStatusColor =
    saveStatus === 'saving'
      ? '#d97706'
      : saveStatus === 'saved'
        ? '#0d9488'
        : saveStatus === 'error'
          ? '#dc2626'
          : '#64748b';
  const selectedEntity = entities.find((e) => e.entityKey === selectedKey);

  const sectionBindings = {
    social: { prog: progSocial },
    comptable: { prog: progComptable },
    fiscal: { prog: progFiscal },
    juridique: { prog: progJuridique },
  };

  return (
    <div className="native-view-modern" style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', width: '100%' }}>
          <div style={S.headerIcon} aria-hidden>
            ✅
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={NV.headerTitle}>État d&apos;avancement</h1>
            <p style={NV.headerSub}>
              Suivi des tâches à traiter par entité (<strong>siège</strong>, <strong>participation</strong>,{' '}
              <strong>filiale</strong>) et par exercice actif — fiches sociale, comptable,{' '}
              <strong>fiscale</strong> et juridique — saisie par <strong>tableau mensuel</strong> (12 colonnes) avec{' '}
              <strong>sauvegarde automatique</strong>.
            </p>
          </div>
          <div style={NV.headerActions}>
            <Link to="/dashboard/etablissements" className="btn btn-outline btn-sm">
              Établissements
            </Link>
            <Link to="/dashboard/participations" className="btn btn-outline btn-sm">
              Participations
            </Link>
            <Link to="/dashboard/filiales" className="btn btn-outline btn-sm">
              Filiales
            </Link>
          </div>
        </div>
      </header>

      {!user?.id || !socCode ? (
        <div className="card view-card-harmonized" style={{ ...NV.card, padding: 20 }}>
          Sélectionnez une société pour accéder à l&apos;état d&apos;avancement.
        </div>
      ) : null}

      {user?.id && socCode && !activeId ? (
        <div
          className="card view-card-harmonized"
          style={{
            ...NV.card,
            padding: 16,
            marginBottom: 16,
            borderLeft: '4px solid #f59e0b',
          }}
          role="alert"
        >
          Aucun <strong>exercice actif</strong>. Définissez-en un dans{' '}
          <Link to="/dashboard/exercices">Exercices</Link> pour lier participations et fiches.
        </div>
      ) : null}

      {user?.id && socCode && activeId ? (
        <>
          <div style={S.contextCard}>
            <div style={S.metricRow}>
              <div style={S.metricCard}>
                <span style={{ ...S.metricVal, color: '#0d9488' }}>{globalProg.pct}%</span>
                <span style={S.metricLbl}>Année {planningYear} — progression globale</span>
                <ProgressBar pct={globalProg.pct} accent="#0d9488" accent2="#14b8a6" />
              </div>
              <div style={S.metricCard}>
                <span style={S.metricVal}>{globalProg.checked}</span>
                <span style={S.metricLbl}>sur {globalProg.total} cases cochées (échéances)</span>
              </div>
              <div style={S.metricCard}>
                <span style={{ ...S.metricVal, fontSize: 18 }}>{progSocial.pct}%</span>
                <span style={S.metricLbl}>Social ({progSocial.checked}/{progSocial.total})</span>
              </div>
              <div style={S.metricCard}>
                <span style={{ ...S.metricVal, fontSize: 18 }}>{progComptable.pct}%</span>
                <span style={S.metricLbl}>Comptable ({progComptable.checked}/{progComptable.total})</span>
              </div>
              <div style={S.metricCard}>
                <span style={{ ...S.metricVal, fontSize: 18, color: '#d97706' }}>{progFiscal.pct}%</span>
                <span style={S.metricLbl}>Fiscal ({progFiscal.checked}/{progFiscal.total})</span>
              </div>
              <div style={S.metricCard}>
                <span style={{ ...S.metricVal, fontSize: 18 }}>{progJuridique.pct}%</span>
                <span style={S.metricLbl}>Juridique ({progJuridique.checked}/{progJuridique.total})</span>
              </div>
              <div style={S.metricCard}>
                <span style={S.metricVal}>{entities.length}</span>
                <span style={S.metricLbl}>Entité{entities.length > 1 ? 's' : ''} dans le périmètre</span>
              </div>
            </div>

            <p style={{ margin: '14px 0 0', fontSize: 13, color: '#334155', lineHeight: 1.55 }}>
              <strong>Exercice actif :</strong> {exerciceActifLibelle || '—'}
              {activeId ? (
                <abbr
                  title={`Réf. stockage : ${activeId}`}
                  style={{ color: '#94a3b8', fontSize: 11, cursor: 'help', textDecoration: 'none', marginLeft: 6 }}
                >
                  (réf.)
                </abbr>
              ) : null}
              <span style={{ margin: '0 10px', color: '#cbd5e1' }}>|</span>
              <strong>Société :</strong> {societeLibelle}
            </p>

            <p style={{ margin: '12px 0 0', fontSize: 12, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Entité à suivre
            </p>
            <div style={S.entityPills} role="tablist" aria-label="Choisir l'entité">
              {entities.map((e) => {
                const active = e.entityKey === selectedKey;
                return (
                  <button
                    key={e.entityKey}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    style={S.entityPill(active)}
                    onClick={() => setSelectedKey(e.entityKey)}
                  >
                    <EntityBadge badge={e.badge} />
                    <span style={{ lineHeight: 1.35 }}>{e.label}</span>
                  </button>
                );
              })}
            </div>

            {entities.length > 4 ? (
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 12, fontSize: 12, fontWeight: 600, color: '#64748b' }}>
                Liste déroulante (accès rapide)
                <select
                  className="form-select"
                  value={selectedKey}
                  onChange={(ev) => setSelectedKey(ev.target.value)}
                  style={{ maxWidth: 520, fontSize: 13 }}
                >
                  {entities.map((e) => (
                    <option key={e.entityKey} value={e.entityKey}>
                      [{e.badge}] {e.label}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>

          <div
            style={{
              ...NV.card,
              padding: '12px 16px',
              marginBottom: 14,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <span style={{ fontSize: 13, fontWeight: 700, color: '#334155' }}>Actions globales</span>
            <button type="button" className="btn btn-outline btn-sm" disabled={disabledForm} onClick={() => setAllFiches(true)}>
              Tout cocher (année · 4 fiches)
            </button>
            <button type="button" className="btn btn-outline btn-sm" disabled={disabledForm} onClick={() => setAllFiches(false)}>
              Tout décocher
            </button>
            {selectedEntity ? (
              <span style={{ fontSize: 12, color: '#64748b', marginLeft: 'auto' }}>
                Périmètre : <strong>{selectedEntity.label}</strong>
              </span>
            ) : null}
          </div>

          <div style={S.tabs} role="tablist" aria-label="Fiches">
            {ETAT_AVANCEMENT_SECTION_KEYS.map((sid) => {
              const meta = SECTION_META[sid];
              const p = sectionBindings[sid].prog;
              const active = activeTab === sid;
              return (
                <button
                  key={sid}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  style={S.tab(active, meta.accent)}
                  onClick={() => setActiveTab(sid)}
                >
                  <span aria-hidden>{meta.icon}</span>
                  {meta.short}
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 800,
                      padding: '2px 8px',
                      borderRadius: 99,
                      background: active ? `${meta.accent}18` : 'rgba(15,23,42,.06)',
                      color: active ? meta.accent : '#64748b',
                    }}
                  >
                    {p.pct}%
                  </span>
                </button>
              );
            })}
          </div>

          {activeTab === 'social' ? (
            <SectionPanel
              meta={SECTION_META.social}
              items={mergedSocial}
              sectionState={social}
              planningYear={planningYear}
              monthKeys={monthKeys}
              draft={drafts.social}
              onDraft={(v) => setDrafts((d) => ({ ...d, social: v }))}
              onAdd={() => addCustomLine('social')}
              onToggleCell={(id, mk) => toggleMonth('social', id, mk)}
              onRemoveCustom={(id) => removeCustomLine('social', id)}
              onCheckAll={() => setSectionAll('social', mergedSocial, true)}
              onUncheckAll={() => setSectionAll('social', mergedSocial, false)}
              onToggleColumn={(mk, checked) => toggleMonthColumn('social', mergedSocial, mk, checked)}
              disabled={disabledForm}
              filter={filters.social}
              onFilter={(v) => setFilters((f) => ({ ...f, social: v }))}
            />
          ) : null}

          {activeTab === 'comptable' ? (
            <SectionPanel
              meta={SECTION_META.comptable}
              items={mergedComptable}
              sectionState={comptable}
              planningYear={planningYear}
              monthKeys={monthKeys}
              draft={drafts.comptable}
              onDraft={(v) => setDrafts((d) => ({ ...d, comptable: v }))}
              onAdd={() => addCustomLine('comptable')}
              onToggleCell={(id, mk) => toggleMonth('comptable', id, mk)}
              onRemoveCustom={(id) => removeCustomLine('comptable', id)}
              onCheckAll={() => setSectionAll('comptable', mergedComptable, true)}
              onUncheckAll={() => setSectionAll('comptable', mergedComptable, false)}
              onToggleColumn={(mk, checked) => toggleMonthColumn('comptable', mergedComptable, mk, checked)}
              disabled={disabledForm}
              filter={filters.comptable}
              onFilter={(v) => setFilters((f) => ({ ...f, comptable: v }))}
            />
          ) : null}

          {activeTab === 'fiscal' ? (
            <SectionPanel
              meta={SECTION_META.fiscal}
              items={mergedFiscal}
              sectionState={fiscal}
              planningYear={planningYear}
              monthKeys={monthKeys}
              draft={drafts.fiscal}
              onDraft={(v) => setDrafts((d) => ({ ...d, fiscal: v }))}
              onAdd={() => addCustomLine('fiscal')}
              onToggleCell={(id, mk) => toggleMonth('fiscal', id, mk)}
              onRemoveCustom={(id) => removeCustomLine('fiscal', id)}
              onCheckAll={() => setSectionAll('fiscal', mergedFiscal, true)}
              onUncheckAll={() => setSectionAll('fiscal', mergedFiscal, false)}
              onToggleColumn={(mk, checked) => toggleMonthColumn('fiscal', mergedFiscal, mk, checked)}
              disabled={disabledForm}
              filter={filters.fiscal}
              onFilter={(v) => setFilters((f) => ({ ...f, fiscal: v }))}
            />
          ) : null}

          {activeTab === 'juridique' ? (
            <SectionPanel
              meta={SECTION_META.juridique}
              items={mergedJuridique}
              sectionState={juridique}
              planningYear={planningYear}
              monthKeys={monthKeys}
              draft={drafts.juridique}
              onDraft={(v) => setDrafts((d) => ({ ...d, juridique: v }))}
              onAdd={() => addCustomLine('juridique')}
              onToggleCell={(id, mk) => toggleMonth('juridique', id, mk)}
              onRemoveCustom={(id) => removeCustomLine('juridique', id)}
              onCheckAll={() => setSectionAll('juridique', mergedJuridique, true)}
              onUncheckAll={() => setSectionAll('juridique', mergedJuridique, false)}
              onToggleColumn={(mk, checked) => toggleMonthColumn('juridique', mergedJuridique, mk, checked)}
              disabled={disabledForm}
              filter={filters.juridique}
              onFilter={(v) => setFilters((f) => ({ ...f, juridique: v }))}
            />
          ) : null}

          <div style={S.stickyBar}>
            <div>
              <strong style={{ fontSize: 14, color: '#0f172a' }}>{globalProg.pct}%</strong>
              <span style={{ fontSize: 12, color: '#64748b', marginLeft: 8 }}>
                {globalProg.checked} / {globalProg.total} cases cochées sur l'année — par entité et
                exercice
              </span>
            </div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13,
                fontWeight: 600,
                color: saveStatusColor,
              }}
              aria-live="polite"
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: saveStatusColor,
                  opacity: saveStatus === 'idle' ? 0.45 : 1,
                  flexShrink: 0,
                }}
                aria-hidden
              />
              {saveStatusLabel}
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
