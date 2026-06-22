import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { DEFAULT_VIEW } from '../config/viewRegistry';
import { getAdminAccounts } from '../lib/storageKeys';
import { toast } from '../lib/toastService';
import HubModal, { HubModalBtn } from '../components/HubModal';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { PlatformWorkspacesDB } from '../lib/storage/storagePlatformWorkspaces.js';
import {
  getLinkedWorkspaceIds,
  ensureSocieteStubFromLinkedWorkspace,
  isPersonalWorkspaceRow,
  workspaceDossierCode,
  resolveLinkedWorkspacesForUser,
  computeLinkedPortfolioFingerprint,
} from '../lib/workspaceAssignmentHub.js';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync.js';


/* ─── Couleurs de fond pour les avatars société ─── */
const AVATAR_COLORS = [
  'linear-gradient(135deg, #0d9488 0%, #0891b2 100%)',
  'linear-gradient(135deg, #06b6d4 0%, #0ea5e9 100%)',
  'linear-gradient(135deg, #dc2626 0%, #f97316 100%)',
  'linear-gradient(135deg, #059669 0%, #10b981 100%)',
  'linear-gradient(135deg, #0284c7 0%, #0ea5e9 100%)',
  'linear-gradient(135deg, #d97706 0%, #f59e0b 100%)',
];

/** Suggestions (datalist) — saisie libre pour les autres formes */
const FORME_JURIDIQUE_SUGGESTIONS = [
  'SAS', 'SASU', 'SARL', 'EURL', 'SA', 'SCI', 'SNC', 'SCS', 'SCA',
  'SELARL', 'SELAS', 'SASP', 'GIE', 'Association loi 1901',
];

function getAvatarColor(index) {
  return AVATAR_COLORS[index % AVATAR_COLORS.length];
}

function getInitials(raisonSociale) {
  if (!raisonSociale) return '?';
  const words = raisonSociale.trim().split(/\s+/).filter(Boolean);
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * Forme juridique affichée au choix société : d’abord sur l’objet société,
 * sinon sur la fiche juridique de l’exercice actif (ou du premier exercice).
 */
function pickFormeJuridiqueForSelect(societe) {
  const top = String(societe?.formeJuridique ?? societe?.forme_juridique ?? '').trim();
  if (top) return top;
  const exs = Array.isArray(societe?.exercices) ? societe.exercices : [];
  if (!exs.length) return '';
  const aid = societe?.exerciceActifId;
  let ex = aid ? exs.find((e) => e && e.id === aid) : null;
  if (!ex) ex = exs[0];
  const j = ex?.juridique;
  return String(j?.formeJuridique ?? j?.forme_juridique ?? '').trim();
}

function readSocCode(s) {
  return String(
    s?.codeInterne
    ?? s?.code_interne
    ?? s?.societeCodeInterne
    ?? s?.societe_code_interne
    ?? ''
  ).trim();
}

function normSiret14(val) {
  return String(val ?? '').replace(/\D/g, '').slice(0, 14);
}

function formatSiretDisplaySelect(raw) {
  const d = normSiret14(raw);
  if (d.length !== 14) return raw ? String(raw).trim() : '—';
  return `${d.slice(0, 9)} ${d.slice(9)}`;
}

function societeOriginMeta(soc) {
  if (!soc?.__fromPlatformRegistry) {
    return { label: 'Compte', badgeClass: 'sc-badge sc-badge--acc' };
  }
  if (soc.__isPersonalSpace) {
    return { label: 'Espace perso.', badgeClass: 'sc-badge sc-badge--pf' };
  }
  if (soc.__linkedPortfolio) {
    return { label: 'SIRET lié', badgeClass: 'sc-badge sc-badge--linked' };
  }
  return { label: 'Portefeuille', badgeClass: 'sc-badge sc-badge--pf' };
}

/* Styles modales / formulaire creation societe */
const S = {
  createPanel: {
    textAlign: 'left',
    borderRadius: 16,
    overflow: 'hidden',
    border: '1px solid rgba(13,148,136,0.2)',
    background: 'linear-gradient(180deg, rgba(255,255,255,0.98) 0%, rgba(240,253,250,0.35) 100%)',
    boxShadow: '0 8px 28px -12px rgba(13,148,136,0.2), 0 0 0 1px rgba(255,255,255,0.6) inset',
  },
  createForm: {
    padding: '20px 18px 22px',
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  },
  fieldLabel: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
    margin: 0,
  },
  fieldLabelRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fieldLabelText: {
    fontSize: 13,
    fontWeight: 800,
    color: 'var(--nv-field-title, #1d4ed8)',
    letterSpacing: '0.01em',
  },
  siretCounter: {
    fontSize: 12,
    fontWeight: 800,
    fontVariantNumeric: 'tabular-nums',
    color: '#0f172a',
    padding: '4px 10px',
    borderRadius: 8,
    background: '#e2e8f0',
    border: '2px solid #64748b',
  },
  siretCounterOk: {
    color: '#0f766e',
    background: 'rgba(13,148,136,0.12)',
    border: '2px solid #0f766e',
  },
  fieldHint: {
    display: 'block',
    marginTop: 6,
    fontSize: 12,
    fontWeight: 600,
    color: '#334155',
    letterSpacing: '0.01em',
  },
  fieldInput: {
    width: '100%',
    padding: '12px 14px',
    border: '2px solid #475569',
    borderRadius: 12,
    fontSize: 14,
    fontFamily: 'inherit',
    background: '#fff',
    color: '#0f172a',
    outline: 'none',
    boxSizing: 'border-box',
    transition: 'border-color .2s, box-shadow .2s',
  },
  fieldInputMono: {
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
    fontSize: 15,
    letterSpacing: '0.04em',
  },
  createErrorBox: {
    margin: 0,
    padding: '10px 12px',
    fontSize: 13,
    fontWeight: 600,
    lineHeight: 1.4,
    color: '#991b1b',
    background: 'rgba(239,68,68,0.08)',
    border: '1px solid rgba(239,68,68,0.25)',
    borderRadius: 10,
  },
  createSubmit: {
    marginTop: 2,
    width: '100%',
    padding: '14px 20px',
    border: 'none',
    borderRadius: 12,
    fontSize: 15,
    fontWeight: 700,
    fontFamily: 'inherit',
    cursor: 'pointer',
    background: 'linear-gradient(135deg, #0f766e 0%, #0d9488 50%, #0891b2 100%)',
    color: '#fff',
    boxShadow: '0 10px 24px -6px rgba(13,148,136,0.45)',
    transition: 'filter .2s, transform .15s, box-shadow .2s',
  },
  submitInner: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  submitChevron: {
    fontSize: 18,
    fontWeight: 400,
    opacity: 0.9,
  },
  submitSpinner: {
    display: 'inline-block',
    width: 18,
    height: 18,
    border: '2px solid rgba(255,255,255,.35)',
    borderTopColor: '#fff',
    borderRadius: '50%',
    animation: 'scSpin 0.65s linear infinite',
  },
};

function SelectCompany() {
  const { user, currentSociete, connectSociete, createSocieteAndEnterHub, logout } = useAuth();
  const navigate = useNavigate();
  const [selecting, setSelecting] = useState(null);
  const [search, setSearch] = useState('');
  /** all | dossiers — compte uniquement | espaces — registre / portefeuille */
  const [listFilter, setListFilter] = useState('all');
  const [pendingSociete, setPendingSociete] = useState(null);
  const [accountsTick, setAccountsTick] = useState(0);
  const [registryWorkspaces, setRegistryWorkspaces] = useState([]);
  const [newRaisonSociale, setNewRaisonSociale] = useState('');
  const [newFormeJuridique, setNewFormeJuridique] = useState('');
  const [newSiret, setNewSiret] = useState('');
  const [createError, setCreateError] = useState('');
  const [creating, setCreating] = useState(false);
  const [addSocieteOpen, setAddSocieteOpen] = useState(false);
  const societesFingerprintRef = useRef('');
  const portfolioFingerprintRef = useRef('');

  /* Liste des sociétés du compte courant (admin ou compte établissement) ; création registre = propriétaire admin. */
  const { societes, canCreateSociete } = useMemo(() => {
    if (!user) return { societes: [], canCreateSociete: false };
    try {
      const { administrateurs, comptesEtablissement } = getAdminAccounts();
      if (user.type === 'compteEtablissement') {
        const compte = (comptesEtablissement || []).find((c) => c && c.id === user.id);
        const rawList = (compte?.societes || []).filter(Boolean);
        const list = rawList.map((s, idx) => {
          const code = readSocCode(s) || String(s?.id || s?.siret || `soc_${idx + 1}`).trim();
          return {
            ...s,
            codeInterne: code,
            raisonSociale:
              formatDenominationSociale(s?.raisonSociale ?? s?.raison_sociale ?? '') || 'Société sans nom',
            formeJuridique: pickFormeJuridiqueForSelect(s),
            siret: String(s?.siret ?? s?.SIRET ?? '').trim(),
            secteurActivite: s?.secteurActivite ?? s?.secteur_activite ?? '',
          };
        });
        return { societes: list, canCreateSociete: false };
      }
      const admin = administrateurs.find((a) => a.id === user.id);
      const isAdminSession = !user.type || user.type === 'administrateur';
      const isAdminProprietaire = isAdminSession && admin && !admin.createdBy;
      const rawList = (admin?.societes || []).filter(Boolean);
      const list = rawList.map((s, idx) => {
        const code = readSocCode(s) || String(s?.id || s?.siret || `soc_${idx + 1}`).trim();
        return {
          ...s,
          codeInterne: code,
          raisonSociale:
            formatDenominationSociale(s?.raisonSociale ?? s?.raison_sociale ?? '') || 'Société sans nom',
          formeJuridique: pickFormeJuridiqueForSelect(s),
          siret: String(s?.siret ?? s?.SIRET ?? '').trim(),
          secteurActivite: s?.secteurActivite ?? s?.secteur_activite ?? '',
        };
      });
      return {
        societes: list,
        canCreateSociete: isAdminProprietaire,
      };
    } catch (_) {
      return { societes: [], canCreateSociete: false };
    }
  }, [user, accountsTick]);

  useEffect(() => {
    let cancelled = false;
    if (!user?.id) {
      setRegistryWorkspaces([]);
      return undefined;
    }
    (async () => {
      try {
        const rows = await PlatformWorkspacesDB.listAllWorkspacesMeta();
        if (!cancelled) setRegistryWorkspaces(Array.isArray(rows) ? rows : []);
      } catch {
        if (!cancelled) setRegistryWorkspaces([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id, accountsTick]);

  /**
   * Sociétés du compte + espaces registre liés au portefeuille (`linkedWorkspaceIds`),
   * absents des dossiers déjà sur le compte (SIRET à 14 ch. ou espace personnel sans SIRET).
   */
  const societesPourTable = useMemo(() => {
    const base = societes;
    const siretKeys = new Set();
    const workspaceKeys = new Set();
    for (const s of base) {
      const n = normSiret14(s.siret);
      if (n.length === 14) siretKeys.add(n);
      const codeN = normSiret14(readSocCode(s));
      if (codeN.length === 14) siretKeys.add(codeN);
      const wid = String(s.__workspaceId || '').trim();
      if (wid) workspaceKeys.add(wid);
      const code = readSocCode(s);
      if (code && !/^\d{14}$/.test(code)) workspaceKeys.add(code);
    }
    const linkedSet = new Set(getLinkedWorkspaceIds(user?.id));
    const extras = [];
    const seenRegistry = new Set();
    for (const w of registryWorkspaces) {
      if (!w || typeof w !== 'object') continue;
      const wid = String(w.id || '').trim();
      if (!wid || !linkedSet.has(wid)) continue;
      const personal = isPersonalWorkspaceRow(w);
      const sn = String(w.siretNorm || '').replace(/\D/g, '').slice(0, 14);
      const code = workspaceDossierCode(w);
      if (!code) continue;
      const dedupeKey = personal ? `ws:${wid}` : `siret:${sn}`;
      if (seenRegistry.has(dedupeKey)) continue;
      if (personal) {
        if (workspaceKeys.has(wid) || workspaceKeys.has(code)) continue;
      } else if (sn.length === 14 && siretKeys.has(sn)) {
        continue;
      }
      seenRegistry.add(dedupeKey);
      extras.push({
        codeInterne: code,
        raisonSociale:
          formatDenominationSociale(w.raisonSociale ?? w.raison_sociale ?? '') ||
          (personal ? 'Espace personnel' : 'Société (registre)'),
        formeJuridique: personal ? 'Espace personnel' : '—',
        siret: personal ? '' : sn,
        secteurActivite: '',
        __fromPlatformRegistry: true,
        __workspaceId: w.id,
        __isPersonalSpace: personal,
      });
    }
    return [...base, ...extras];
  }, [societes, registryWorkspaces, user?.id]);

  /** Tous les espaces / SIRET liés au compte connecté (portefeuille Espaces société). */
  const linkedPortfolio = useMemo(
    () => resolveLinkedWorkspacesForUser(user?.id, registryWorkspaces),
    [user?.id, registryWorkspaces]
  );

  const computePortfolioFingerprint = useCallback(
    () => computeLinkedPortfolioFingerprint(user?.id),
    [user?.id]
  );

  /** Ligne « Choisir une société » à partir d’un élément du portefeuille lié. */
  const societeRowFromLinkedItem = useCallback(
    (item) => {
      const existing = societes.find((s) => {
        if (item.siretNorm.length === 14) {
          return normSiret14(s.siret) === item.siretNorm || normSiret14(readSocCode(s)) === item.siretNorm;
        }
        return String(s.__workspaceId || '') === item.id || readSocCode(s) === item.codeInterne;
      });
      if (existing) {
        return {
          ...existing,
          __fromPlatformRegistry: true,
          __workspaceId: item.id,
          __isPersonalSpace: item.personal,
          __linkedPortfolio: true,
          __alreadyInDossier: true,
        };
      }
      return {
        codeInterne: item.codeInterne,
        raisonSociale: item.raisonSociale,
        formeJuridique: item.personal ? 'Espace personnel' : '—',
        siret: item.personal ? '' : item.siretNorm,
        secteurActivite: '',
        __fromPlatformRegistry: true,
        __workspaceId: item.id,
        __isPersonalSpace: item.personal,
        __linkedPortfolio: true,
        __alreadyInDossier: false,
      };
    },
    [societes]
  );

  const computeSocietesFingerprint = useCallback(() => {
    if (!user?.id) return '';
    try {
      const { administrateurs, comptesEtablissement } = getAdminAccounts();
      let raw = [];
      if (user.type === 'compteEtablissement') {
        const compte = (comptesEtablissement || []).find((c) => c && c.id === user.id);
        raw = (compte?.societes || []).filter(Boolean);
      } else {
        const admin = administrateurs.find((a) => a.id === user.id);
        raw = (admin?.societes || []).filter(Boolean);
      }
      return JSON.stringify(
        raw.map((s) => ({
          c: readSocCode(s) || String(s?.id || '').trim(),
          r: String(s?.raisonSociale ?? s?.raison_sociale ?? ''),
          si: String(s?.siret ?? s?.SIRET ?? '').replace(/\s/g, ''),
          fj: pickFormeJuridiqueForSelect(s),
          se: String(s?.secteurActivite ?? s?.secteur_activite ?? ''),
        }))
      );
    } catch {
      return '';
    }
  }, [user?.id, user?.type]);

  /* Liste sociétés : synchro automatique (événements, autre onglet, retour onglet/focus, sondage léger) */
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const bump = () => {
      societesFingerprintRef.current = computeSocietesFingerprint();
      portfolioFingerprintRef.current = computePortfolioFingerprint();
      setAccountsTick((t) => t + 1);
    };
    const poll = () => {
      if (document.visibilityState !== 'visible' || !user?.id) return;
      const nextSoc = computeSocietesFingerprint();
      const nextPf = computePortfolioFingerprint();
      if (
        nextSoc !== societesFingerprintRef.current ||
        nextPf !== portfolioFingerprintRef.current
      ) {
        societesFingerprintRef.current = nextSoc;
        portfolioFingerprintRef.current = nextPf;
        setAccountsTick((t) => t + 1);
      }
    };
    societesFingerprintRef.current = computeSocietesFingerprint();
    portfolioFingerprintRef.current = computePortfolioFingerprint();
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    window.addEventListener('storage', bump);
    window.addEventListener('focus', poll);
    const onVis = () => {
      if (document.visibilityState === 'visible') poll();
    };
    document.addEventListener('visibilitychange', onVis);
    const intervalId = window.setInterval(poll, 3500);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
      window.removeEventListener('storage', bump);
      window.removeEventListener('focus', poll);
      document.removeEventListener('visibilitychange', onVis);
      window.clearInterval(intervalId);
    };
  }, [user?.id, computeSocietesFingerprint, computePortfolioFingerprint]);

  const countDossiers = useMemo(
    () => societesPourTable.filter((s) => !s.__fromPlatformRegistry).length,
    [societesPourTable]
  );
  const countEspaces = useMemo(
    () => societesPourTable.filter((s) => !!s.__fromPlatformRegistry).length,
    [societesPourTable]
  );

  const tabFiltered = useMemo(() => {
    if (listFilter === 'dossiers') {
      return societesPourTable.filter((s) => !s.__fromPlatformRegistry);
    }
    if (listFilter === 'espaces') {
      return societesPourTable.filter((s) => !!s.__fromPlatformRegistry);
    }
    return societesPourTable;
  }, [societesPourTable, listFilter]);

  useEffect(() => {
    if (listFilter === 'espaces' && countEspaces === 0) setListFilter('all');
  }, [listFilter, countEspaces]);

  const filtered = useMemo(() => {
    if (!search.trim()) return tabFiltered;
    const q = search.trim().toLowerCase();
    return tabFiltered.filter(
      (s) =>
        (s.raisonSociale || '').toLowerCase().includes(q) ||
        (s.formeJuridique || '').toLowerCase().includes(q) ||
        (s.siret || '').toLowerCase().includes(q) ||
        (s.secteurActivite || '').toLowerCase().includes(q) ||
        (s.codeInterne || '').toLowerCase().includes(q)
    );
  }, [tabFiltered, search]);

  useEffect(() => {
    if (listFilter === 'dossiers' && countDossiers === 0 && societesPourTable.length > 0) {
      setListFilter('all');
    }
  }, [listFilter, countDossiers, societesPourTable.length]);

  const handleSelect = (societe) => {
    const code = readSocCode(societe);
    if (selecting || !code) return;
    setPendingSociete(societe);
  };

  const confirmConnect = () => {
    const pending = pendingSociete;
    if (!pending) return;
    setPendingSociete(null);

    if (pending.__fromPlatformRegistry) {
      const code = readSocCode(pending);
      setSelecting(code);
      const personal = !!pending.__isPersonalSpace;
      const siret14 = normSiret14(pending.siret || code);
      if (canCreateSociete && !personal && siret14.length === 14) {
        const r = createSocieteAndEnterHub({
          raisonSociale: pending.raisonSociale,
          formeJuridique: 'SAS',
          siret: siret14,
        });
        if (!r.success) {
          toast.error(r.error || 'Création impossible');
          setSelecting(null);
          return;
        }
        setAccountsTick((t) => t + 1);
        toast.success(
          'Société créée depuis le registre des espaces — ouverture du HUB.',
          4200
        );
        navigate(`/dashboard/${DEFAULT_VIEW}`, { replace: true });
        return;
      }
      const wid = String(pending.__workspaceId || '').trim();
      const wrow =
        registryWorkspaces.find((x) => x && String(x.id) === wid) ||
        (wid
          ? {
              id: wid,
              siretNorm: personal ? '' : siret14,
              siret: personal ? '' : pending.siret || code,
              raisonSociale: pending.raisonSociale,
            }
          : null);
      const ens = ensureSocieteStubFromLinkedWorkspace(user, wrow);
      if (!ens.success) {
        toast.error(ens.error || 'Connexion impossible');
        setSelecting(null);
        return;
      }
      setAccountsTick((t) => t + 1);
      dispatchFinaxisDataSaved();
      connectSociete(ens.societe);
      toast.success('Dossier du portefeuille ouvert sur votre compte.', 4200);
      return;
    }

    const code = readSocCode(pending);
    setSelecting(code);
    connectSociete(pending);
  };

  useEffect(() => {
    if (!selecting) return;
    const activeCode = readSocCode(currentSociete);
    if (activeCode && activeCode === selecting) {
      navigate('/dashboard', { replace: true });
    }
  }, [currentSociete, navigate, selecting]);

  const cancelConnect = () => setPendingSociete(null);

  const closeAddSocieteModal = useCallback(() => {
    setAddSocieteOpen(false);
    setCreateError('');
    setNewRaisonSociale('');
    setNewFormeJuridique('');
    setNewSiret('');
  }, []);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const handleCreateSociete = (e) => {
    e.preventDefault();
    if (!user?.id || creating) return;
    setCreateError('');
    setCreating(true);
    try {
      const result = createSocieteAndEnterHub({
        raisonSociale: newRaisonSociale,
        formeJuridique: newFormeJuridique,
        siret: newSiret,
      });
      if (!result.success) {
        setCreateError(result.error || 'Création impossible');
        setCreating(false);
        return;
      }
      closeAddSocieteModal();
      setAccountsTick((t) => t + 1);
      const code = readSocCode(result.societe);
      if (code) setSelecting(code);
      toast.success(
        `Société « ${result.societe?.raisonSociale || 'nouvelle'} » créée — ouverture du HUB.`,
        4200
      );
      navigate(`/dashboard/${DEFAULT_VIEW}`, { replace: true });
    } catch (err) {
      setCreateError(err?.message || 'Erreur lors de la création');
    }
    setCreating(false);
  };

  const showSecteurColumn = useMemo(
    () => tabFiltered.some((s) => String(s.secteurActivite || '').trim()),
    [tabFiltered]
  );

  const whoLabel = String(
    user?.displayName
    || [user?.prenom, user?.nom].filter(Boolean).join(' ').trim()
    || user?.username
    || user?.email
    || user?.identifiant
    || 'Utilisateur'
  ).trim();
  const accountKindLabel =
    user?.type === 'compteEtablissement' ? 'Compte établissement' : 'Administrateur';

  const siretDigits = newSiret.replace(/\s/g, '').length;

  return (
    <>
      <style>{`
        @keyframes scFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
        @keyframes scSpin { to { transform: rotate(360deg); } }
        .select-co-input:focus {
          border-color: var(--primary-color, #0d9488) !important;
          box-shadow: 0 0 0 3px rgba(13, 148, 136, 0.22);
        }
        .select-co-create {
          border-color: #475569 !important;
          border-width: 2px !important;
        }
        .select-co-create::placeholder { color: #334155; opacity: 1; }
        .select-co-submit:not(:disabled):hover {
          filter: brightness(1.06);
          transform: translateY(-1px);
          box-shadow: 0 12px 28px -8px rgba(13, 148, 136, 0.45);
        }
        .select-co-submit:not(:disabled):active { transform: translateY(0); }
        .select-co-submit:disabled { opacity: 0.52; cursor: not-allowed; transform: none; filter: none; }
        .sc-page {
          box-sizing: border-box;
          min-height: 100dvh;
          background: linear-gradient(168deg, #0f172a 0%, #1e293b 22%, #e2e8f0 22%, #f1f5f9 55%, #f8fafc 100%);
          font-family: inherit;
          position: relative;
        }
        .sc-shell { max-width: 1280px; margin: 0 auto; padding: 28px 18px 40px; position: relative; z-index: 1; }
        .sc-topbar {
          display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between;
          gap: 20px 24px; margin-bottom: 22px; color: #e2e8f0;
        }
        .sc-kicker { margin: 0 0 6px; font-size: 11px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; opacity: 0.75; }
        .sc-h1 { margin: 0 0 10px; font-size: clamp(1.55rem, 3.5vw, 2rem); font-weight: 800; letter-spacing: -0.03em; line-height: 1.15; color: #fff; }
        .sc-lead { margin: 0; max-width: 36rem; font-size: 14px; line-height: 1.55; color: #cbd5e1; }
        .sc-topbar-aside { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
        .sc-user {
          display: flex; align-items: center; gap: 10px; padding: 8px 14px 8px 10px;
          border-radius: 14px; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.12);
        }
        .sc-user-av { width: 40px; height: 40px; border-radius: 12px; background: linear-gradient(135deg,#0d9488,#0891b2); display:flex;align-items:center;justify-content:center;font-size:18px; }
        .sc-user-name { font-size: 14px; font-weight: 700; color: #fff; }
        .sc-user-role { font-size: 11px; color: #94a3b8; margin-top: 2px; }
        .sc-btn-logout {
          padding: 10px 16px; border-radius: 11px; border: 1px solid rgba(248,250,252,0.25);
          background: transparent; color: #e2e8f0; font-size: 13px; font-weight: 600; cursor: pointer; font-family: inherit;
        }
        .sc-btn-logout:hover { background: rgba(255,255,255,0.08); border-color: rgba(255,255,255,0.35); color: #fff; }
        .sc-panel {
          background: rgba(255,255,255,0.97);
          border-radius: 22px;
          border: 1px solid rgba(148,163,184,0.35);
          box-shadow: 0 24px 50px -28px rgba(15,23,42,0.35), 0 0 0 1px rgba(255,255,255,0.6) inset;
          overflow: hidden;
        }
        .sc-toolbar { padding: 18px 20px 14px; border-bottom: 1px solid rgba(226,232,240,0.95); display: flex; flex-direction: column; gap: 14px; }
        @media (min-width: 720px) { .sc-toolbar { flex-direction: row; flex-wrap: wrap; align-items: center; } }
        .sc-search { flex: 1; min-width: 200px; position: relative; display: flex; align-items: center; gap: 8px; }
        .sc-search-icon { position: absolute; left: 14px; top: 50%; transform: translateY(-50%); font-size: 15px; opacity: 0.55; pointer-events: none; }
        .sc-search-input {
          width: 100%; padding: 12px 100px 12px 42px; border-radius: 14px; border: 1.5px solid #cbd5e1;
          font-size: 14px; font-family: inherit; background: #f8fafc; color: #0f172a; outline: none; box-sizing: border-box;
        }
        .sc-search-input:focus { border-color: #0d9488; background: #fff; box-shadow: 0 0 0 3px rgba(13,148,136,0.18); }
        .sc-search-clear {
          position: absolute; right: 10px; top: 50%; transform: translateY(-50%);
          border: none; background: #e2e8f0; color: #475569; font-size: 12px; font-weight: 700; padding: 6px 10px; border-radius: 8px; cursor: pointer; font-family: inherit;
        }
        .sc-search-clear:hover { background: #cbd5e1; color: #0f172a; }
        .sc-tabs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .sc-tab {
          border: 1px solid #cbd5e1; background: #fff; color: #475569; font-size: 13px; font-weight: 700;
          padding: 9px 14px; border-radius: 999px; cursor: pointer; font-family: inherit; transition: background .15s, border-color .15s, color .15s;
        }
        .sc-tab:hover { border-color: #94a3b8; color: #0f172a; }
        .sc-tab[aria-selected="true"] {
          background: linear-gradient(135deg,#0f766e,#0d9488); color: #fff; border-color: transparent;
          box-shadow: 0 6px 16px -6px rgba(13,148,136,0.55);
        }
        .sc-banner {
          display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
          padding: 12px 20px; background: linear-gradient(90deg, rgba(13,148,136,0.08), rgba(8,145,178,0.05));
          border-bottom: 1px solid rgba(13,148,136,0.15); font-size: 13px; color: #0f766e; font-weight: 600;
        }
        .sc-btn-primary {
          border: none; border-radius: 11px; padding: 9px 16px; font-size: 13px; font-weight: 700; cursor: pointer; font-family: inherit;
          background: linear-gradient(135deg,#0f766e,#0d9488); color: #fff; box-shadow: 0 6px 14px -4px rgba(13,148,136,0.45);
        }
        .sc-btn-primary:hover { filter: brightness(1.05); }
        .sc-alert {
          display: flex; gap: 12px; align-items: flex-start; padding: 14px 20px; font-size: 13px; font-weight: 600;
          color: #0f172a; background: #f8fafc; border-bottom: 1px solid #e2e8f0;
        }
        .sc-body { padding: 16px 20px 20px; min-height: 200px; }
        .sc-table-wrap {
          overflow-x: auto; border-radius: 12px; border: 1px solid #e2e8f0; background: #fff;
        }
        .sc-table {
          width: 100%; border-collapse: collapse; font-size: 13px; min-width: 880px;
        }
        .sc-table thead th {
          text-align: left; padding: 11px 12px; font-size: 11px; font-weight: 800; letter-spacing: 0.04em;
          text-transform: uppercase; color: #475569; background: #f1f5f9; border-bottom: 2px solid #e2e8f0;
          white-space: nowrap; position: sticky; top: 0; z-index: 1;
        }
        .sc-table th.sc-th-num, .sc-table td.sc-td-num { width: 44px; text-align: center; font-variant-numeric: tabular-nums; color: #64748b; font-weight: 700; }
        .sc-table th.sc-th-av, .sc-table td.sc-td-av { width: 52px; text-align: center; padding-left: 8px; padding-right: 8px; }
        .sc-table th.sc-th-action, .sc-table td.sc-td-action { width: 108px; text-align: right; white-space: nowrap; }
        .sc-table tbody td { padding: 12px; vertical-align: middle; border-bottom: 1px solid #f1f5f9; }
        .sc-table-row {
          cursor: pointer; transition: background .12s;
        }
        .sc-table-row:hover:not(.sc-table-row--disabled) { background: rgba(240,253,250,0.65); }
        .sc-table-row:focus-visible { outline: 2px solid #0d9488; outline-offset: -2px; }
        .sc-table-row--active { background: rgba(13,148,136,0.1) !important; box-shadow: inset 3px 0 0 #0d9488; }
        .sc-table-row--disabled { opacity: 0.45; cursor: not-allowed; }
        .sc-td-rs { font-weight: 800; color: #0f172a; line-height: 1.35; max-width: 320px; }
        .sc-td-rs-sub { display: block; margin-top: 4px; font-size: 11px; font-weight: 600; color: #94a3b8; font-family: ui-monospace, monospace; }
        .sc-td-muted { color: #64748b; }
        .sc-td-siret { font-family: ui-monospace, monospace; font-weight: 600; color: #334155; letter-spacing: 0.02em; white-space: nowrap; }
        .sc-row-av {
          width: 36px; height: 36px; border-radius: 10px; display: inline-flex; align-items: center; justify-content: center;
          color: #fff; font-weight: 800; font-size: 12px; letter-spacing: 0.02em;
        }
        .sc-row-av .sc-mini-spin { width: 16px; height: 16px; border: 2px solid rgba(255,255,255,.35); border-top-color: #fff; border-radius: 50%; animation: scSpin 0.7s linear infinite; }
        .sc-badge { font-size: 10px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; padding: 4px 9px; border-radius: 999px; white-space: nowrap; }
        .sc-badge--pf { background: rgba(13,148,136,0.14); color: #0f766e; border: 1px solid rgba(13,148,136,0.28); }
        .sc-badge--acc { background: rgba(14,165,233,0.12); color: #0369a1; border: 1px solid rgba(14,165,233,0.22); }
        .sc-badge--linked { background: rgba(16,185,129,0.12); color: #047857; border: 1px solid rgba(16,185,129,0.28); }
        .sc-btn-open {
          border: 1px solid #cbd5e1; background: #fff; color: #0f766e; font-size: 12px; font-weight: 700;
          padding: 7px 12px; border-radius: 9px; cursor: pointer; font-family: inherit;
          transition: background .15s, border-color .15s, color .15s;
        }
        .sc-btn-open:hover:not(:disabled) { border-color: #0d9488; background: rgba(13,148,136,0.08); }
        .sc-btn-open:disabled { opacity: 0.5; cursor: not-allowed; }
        .sc-table-row--active .sc-btn-open { background: linear-gradient(135deg,#0f766e,#0d9488); color: #fff; border-color: transparent; }
        .sc-empty { text-align: center; padding: 36px 16px 28px; color: #64748b; }
        .sc-empty-icon { font-size: 48px; line-height: 1; margin-bottom: 14px; animation: scFloat 3.5s ease-in-out infinite; }
        .sc-empty h2 { margin: 0 0 10px; font-size: 18px; font-weight: 800; color: #0f172a; }
        .sc-empty p { margin: 0 auto; max-width: 380px; line-height: 1.55; font-size: 14px; }
        .sc-foot { padding: 12px 20px 18px; text-align: center; font-size: 12px; color: #64748b; border-top: 1px solid #e2e8f0; }
      `}</style>
      <HubModal
        open={!!pendingSociete}
        icon="🏢"
        title={
          pendingSociete?.__fromPlatformRegistry
            ? canCreateSociete
              ? 'Créer depuis le registre'
              : 'Dossier du portefeuille'
            : 'Accès au HUB'
        }
        body={
          pendingSociete ? (
            pendingSociete.__fromPlatformRegistry ? (
              pendingSociete.__isPersonalSpace ? (
                <>
                  Vous ouvrez votre{' '}
                  <strong>espace personnel</strong> du portefeuille :{' '}
                  <strong>{pendingSociete.raisonSociale || 'Espace personnel'}</strong>
                  . Il sera rattaché à votre compte si besoin, puis connexion au HUB. Confirmez-vous ?
                </>
              ) : canCreateSociete && normSiret14(pendingSociete.siret).length === 14 ? (
              <>
                Une société sera créée sur votre compte à partir du{' '}
                <strong>registre des espaces</strong> :{' '}
                <strong>
                  {pendingSociete.raisonSociale || 'Société sans nom'}
                  {pendingSociete.siret ? ` · SIRET ${pendingSociete.siret}` : ''}
                </strong>
                . La forme juridique par défaut est <strong>SAS</strong> (modifiable ensuite dans l&apos;espace juridique). Confirmez-vous ?
              </>
              ) : (
                <>
                  Vous ouvrez un dossier issu de votre{' '}
                  <strong>portefeuille Espaces société</strong>
                  {pendingSociete.siret ? ' (SIRET lié à votre compte)' : ''} :{' '}
                  <strong>
                    {pendingSociete.raisonSociale || 'Société sans nom'}
                    {pendingSociete.siret ? ` · SIRET ${pendingSociete.siret}` : ''}
                  </strong>
                  . Il sera rattaché à votre liste de sociétés si besoin, puis connexion au HUB. Confirmez-vous ?
                </>
              )
            ) : (
              <>
                Vous allez ouvrir l&apos;espace de{' '}
                <strong>
                  {pendingSociete.raisonSociale || 'Société sans nom'}
                  {(pendingSociete.formeJuridique || pendingSociete.siret)
                    ? (
                      <>
                        {pendingSociete.formeJuridique ? ` · ${pendingSociete.formeJuridique}` : ''}
                        {pendingSociete.siret ? ` · SIRET ${pendingSociete.siret}` : ''}
                      </>
                    )
                    : null}
                </strong>
                . Confirmez-vous la connexion ?
              </>
            )
          ) : null
        }
        onEscape={cancelConnect}
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={cancelConnect}>Annuler</HubModalBtn>
            <HubModalBtn variant="primary" onClick={confirmConnect}>
              {pendingSociete?.__fromPlatformRegistry
                ? canCreateSociete
                  ? 'Créer et accéder'
                  : 'Accéder au HUB'
                : 'Accéder au HUB'}
            </HubModalBtn>
          </>
        }
      />
      {canCreateSociete ? (
        <HubModal
          open={addSocieteOpen}
          icon="✦"
          title="Ajouter une société"
          panelMaxWidth={520}
          bodyAlign="left"
          body={(
            <>
              <p style={{
                margin: '0 0 20px',
                fontSize: 13,
                color: '#64748b',
                lineHeight: 1.55,
                textAlign: 'center',
              }}
              >
                Nouvel espace lié à votre compte : raison sociale, forme juridique et SIRET (14 chiffres).
              </p>
              <div style={{ ...S.createPanel, marginTop: 0 }}>
                <form style={{ ...S.createForm, paddingBottom: 18 }} onSubmit={handleCreateSociete}>
                  <datalist id="select-co-formes-juridiques">
                    {FORME_JURIDIQUE_SUGGESTIONS.map((lib) => (
                      <option key={lib} value={lib} />
                    ))}
                  </datalist>
                  <label style={S.fieldLabel}>
                    <span style={S.fieldLabelText}>Raison sociale</span>
                    <input
                      type="text"
                      name="raisonSociale"
                      className="select-co-input select-co-create"
                      autoComplete="organization"
                      autoFocus={addSocieteOpen}
                      value={newRaisonSociale}
                      onChange={(ev) => setNewRaisonSociale(ev.target.value)}
                      placeholder="Ex. : MAISON DUPONT SAS"
                      style={S.fieldInput}
                      disabled={creating}
                    />
                  </label>
                  <label style={S.fieldLabel}>
                    <span style={S.fieldLabelText}>Forme juridique</span>
                    <input
                      type="text"
                      name="formeJuridique"
                      className="select-co-input select-co-create"
                      autoComplete="organization"
                      list="select-co-formes-juridiques"
                      value={newFormeJuridique}
                      onChange={(ev) => setNewFormeJuridique(ev.target.value)}
                      placeholder="Ex. : SAS, SARL, EURL…"
                      style={S.fieldInput}
                      disabled={creating}
                    />
                    <span style={S.fieldHint}>Libellé court ou complet ; suggestions au survol du champ</span>
                  </label>
                  <label style={S.fieldLabel}>
                    <span style={S.fieldLabelRow}>
                      <span style={S.fieldLabelText}>SIRET</span>
                      <span
                        style={{
                          ...S.siretCounter,
                          ...(siretDigits === 14 ? S.siretCounterOk : {}),
                        }}
                      >
                        {siretDigits}/14
                      </span>
                    </span>
                    <input
                      type="text"
                      name="siret"
                      className="select-co-input select-co-create"
                      inputMode="numeric"
                      autoComplete="off"
                      value={newSiret}
                      onChange={(ev) => setNewSiret(ev.target.value.replace(/\D/g, '').slice(0, 14))}
                      placeholder="14 chiffres sans espace"
                      style={{ ...S.fieldInput, ...S.fieldInputMono }}
                      disabled={creating}
                    />
                    <span style={S.fieldHint}>14 chiffres sans espace</span>
                  </label>
                  {createError ? (
                    <div style={S.createErrorBox} role="alert">
                      {createError}
                    </div>
                  ) : null}
                  <button
                    type="submit"
                    className="select-co-submit"
                    style={S.createSubmit}
                    disabled={
                      creating
                      || !newRaisonSociale.trim()
                      || !newFormeJuridique.trim()
                      || newSiret.replace(/\s/g, '').length !== 14
                    }
                  >
                    {creating ? (
                      <span style={S.submitInner}>
                        <span style={S.submitSpinner} />
                        Création en cours…
                      </span>
                    ) : (
                      <span style={S.submitInner}>
                        Créer la société
                        <span style={S.submitChevron}>→</span>
                      </span>
                    )}
                  </button>
                </form>
              </div>
            </>
          )}
          onEscape={closeAddSocieteModal}
          footer={(
            <HubModalBtn variant="ghost" onClick={closeAddSocieteModal}>
              Fermer
            </HubModalBtn>
          )}
        />
      ) : null}

    <div className="native-view-modern sc-page">
      <div className="sc-shell">
        <header className="sc-topbar">
          <div>
            <p className="sc-kicker">Espace de travail</p>
            <h1 className="sc-h1">Choisir une société</h1>
            <p className="sc-lead">
              Ouvrez un dossier déjà sur votre compte, ou un SIRET du registre / de votre portefeuille Espaces société.
              La sélection est obligatoire pour accéder au tableau de bord.
            </p>
          </div>
          <div className="sc-topbar-aside">
            <div className="sc-user">
              <div className="sc-user-av" aria-hidden>👤</div>
              <div>
                <div className="sc-user-name">{whoLabel}</div>
                <div className="sc-user-role">
                  {accountKindLabel}
                  {user?.role ? ` · ${user.role}` : ''}
                </div>
              </div>
            </div>
            <button type="button" className="sc-btn-logout" onClick={handleLogout}>
              Déconnexion
            </button>
          </div>
        </header>

        <section className="sc-panel" aria-label="Choix de la société">
          <div className="sc-toolbar">
            <div className="sc-search">
              <span className="sc-search-icon" aria-hidden>🔍</span>
              <input
                type="search"
                className="sc-search-input select-co-input"
                placeholder="Raison sociale, SIRET, forme juridique, secteur…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label="Filtrer la liste"
              />
              {search.trim() ? (
                <button type="button" className="sc-search-clear" onClick={() => setSearch('')}>
                  Effacer
                </button>
              ) : null}
            </div>
            <div className="sc-tabs" role="tablist" aria-label="Filtrer par origine">
              <button
                type="button"
                role="tab"
                aria-selected={listFilter === 'all'}
                className="sc-tab"
                onClick={() => setListFilter('all')}
              >
                Tout ({countDossiers + countEspaces})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={listFilter === 'dossiers'}
                className="sc-tab"
                onClick={() => setListFilter('dossiers')}
              >
                Mes dossiers ({countDossiers})
              </button>
              {countEspaces > 0 ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={listFilter === 'espaces'}
                  className="sc-tab"
                  onClick={() => setListFilter('espaces')}
                >
                  Registre · portefeuille ({countEspaces})
                </button>
              ) : null}
            </div>
          </div>

          {canCreateSociete ? (
            <div className="sc-banner">
              <span>Vous pouvez créer une nouvelle société ou activer un SIRET présent dans le registre des espaces.</span>
              <button type="button" className="sc-btn-primary" onClick={() => setAddSocieteOpen(true)}>
                Nouvelle société
              </button>
            </div>
          ) : null}

          <div className="sc-alert" role="status">
            <span aria-hidden>🔐</span>
            <span>
              {societesPourTable.length > 0
                ? 'Choisissez une ligne ci-dessous puis confirmez dans la fenêtre pour ouvrir le HUB.'
                : 'Aucun dossier disponible : vous ne pouvez pas accéder au tableau de bord tant qu’aucun espace n’est associé à votre compte.'}
            </span>
          </div>

          {linkedPortfolio.length > 0 ? (
            <div className="sc-banner" style={{ borderBottom: 'none', marginBottom: 0 }}>
              <span>
                <strong>{linkedPortfolio.length}</strong> espace(s) dans votre portefeuille Espaces société — listés
                ci-dessous (origine « SIRET lié » ou « Portefeuille »).
              </span>
            </div>
          ) : null}

          <div className="sc-body">
            {societesPourTable.length === 0 ? (
              <div className="sc-empty">
                <div className="sc-empty-icon" aria-hidden>🏗️</div>
                <h2>Aucun espace disponible</h2>
                {canCreateSociete ? (
                  <>
                    <p>Créez votre première société (raison sociale, forme juridique, SIRET à 14 chiffres) pour démarrer.</p>
                    <button type="button" className="sc-btn-primary" style={{ marginTop: 18 }} onClick={() => setAddSocieteOpen(true)}>
                      Créer une société
                    </button>
                  </>
                ) : (
                  <p>
                    Votre compte ne comporte pas encore de société. Utilisez un autre compte ou demandez à un administrateur
                    de vous attribuer des dossiers ou des espaces dans le module Espaces société.
                  </p>
                )}
              </div>
            ) : filtered.length === 0 ? (
              <div className="sc-empty">
                <div className="sc-empty-icon" aria-hidden>🔍</div>
                <h2>Aucun résultat</h2>
                <p>
                  Aucune ligne ne correspond au filtre ou à la recherche. Modifiez les onglets, effacez la recherche ou élargissez les critères.
                </p>
                {canCreateSociete ? (
                  <button type="button" className="sc-btn-primary" style={{ marginTop: 18 }} onClick={() => setAddSocieteOpen(true)}>
                    Ajouter une société
                  </button>
                ) : null}
              </div>
            ) : (
              <div
                className="sc-table-wrap"
                role="region"
                aria-label="Tableau des sociétés et espaces disponibles"
              >
                <table className="sc-table">
                  <thead>
                    <tr>
                      <th className="sc-th-num" scope="col">N°</th>
                      <th className="sc-th-av" scope="col" aria-label="Initiales" />
                      <th scope="col">Raison sociale</th>
                      <th scope="col">Forme juridique</th>
                      <th scope="col">SIRET</th>
                      {showSecteurColumn ? <th scope="col">Secteur</th> : null}
                      <th scope="col">Origine</th>
                      <th className="sc-th-action" scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((soc, idx) => {
                      const isActive = selecting === soc.codeInterne;
                      const rowDisabled = !!selecting && !isActive;
                      const origin = societeOriginMeta(soc);
                      const rowKey = soc.__fromPlatformRegistry
                        ? `reg_${soc.__workspaceId || soc.codeInterne}`
                        : soc.codeInterne;
                      const rowClass = [
                        'sc-table-row',
                        isActive ? 'sc-table-row--active' : '',
                        rowDisabled ? 'sc-table-row--disabled' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <tr
                          key={rowKey}
                          className={rowClass}
                          tabIndex={rowDisabled ? -1 : 0}
                          role="button"
                          aria-disabled={rowDisabled}
                          aria-label={`Ouvrir ${soc.raisonSociale || 'Société'}`}
                          onClick={() => {
                            if (rowDisabled) return;
                            handleSelect(soc);
                          }}
                          onKeyDown={(e) => {
                            if (rowDisabled) return;
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelect(soc);
                            }
                          }}
                        >
                          <td className="sc-td-num">{idx + 1}</td>
                          <td className="sc-td-av">
                            <span className="sc-row-av" style={{ background: getAvatarColor(idx) }} aria-hidden>
                              {isActive ? <span className="sc-mini-spin" /> : getInitials(soc.raisonSociale)}
                            </span>
                          </td>
                          <td>
                            <span className="sc-td-rs">{soc.raisonSociale || 'Société sans nom'}</span>
                            {readSocCode(soc) && readSocCode(soc) !== normSiret14(soc.siret) ? (
                              <span className="sc-td-rs-sub">{readSocCode(soc)}</span>
                            ) : null}
                          </td>
                          <td className="sc-td-muted">
                            {soc.formeJuridique && soc.formeJuridique !== '—' ? soc.formeJuridique : '—'}
                          </td>
                          <td className="sc-td-siret">
                            {soc.siret ? formatSiretDisplaySelect(soc.siret) : '—'}
                          </td>
                          {showSecteurColumn ? (
                            <td className="sc-td-muted">{soc.secteurActivite || '—'}</td>
                          ) : null}
                          <td>
                            <span className={origin.badgeClass}>{origin.label}</span>
                          </td>
                          <td className="sc-td-action">
                            <button
                              type="button"
                              className="sc-btn-open"
                              disabled={rowDisabled}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (rowDisabled) return;
                                handleSelect(soc);
                              }}
                            >
                              {isActive ? 'Ouverture…' : 'Ouvrir'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {societesPourTable.length > 0 ? (
            <div className="sc-foot">
              {filtered.length} affichée{filtered.length > 1 ? 's' : ''}
              {' · '}
              vue « {listFilter === 'all' ? 'tout' : listFilter === 'dossiers' ? 'mes dossiers' : 'registre · portefeuille'} »
              {search.trim() ? ` · recherche « ${search.trim()} »` : ''}
            </div>
          ) : null}
        </section>
      </div>
    </div>
    </>
  );
}

export default SelectCompany;
