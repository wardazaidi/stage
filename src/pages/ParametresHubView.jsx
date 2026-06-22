/**
 * Paramètres dossier — aligné sur la vue legacy : RH, structure, modules annexes,
 * gestion commerciale (numéros par exercice), accès rapide aux écrans natifs.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { associeDeletionBlockedOverTenPercent } from '../lib/associeCompletion';
import { isHubRowDeletionForbidden } from '../lib/hubDeletionRules';
import { completenessEtablissement, completenessParticipation } from '../lib/reseauTierUtils';
import {
  getExercicesHubSnapshot,
  readExerciceJuridiqueHub,
  readExerciceEtablissementsHub,
  readExerciceParticipationsHub,
  persistExerciceJuridiqueHub,
  persistExerciceJuridiqueAssocies,
  persistExerciceJuridiqueEtablissements,
  persistExerciceJuridiqueParticipations,
} from '../lib/storageKeys';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import { canAccessHubLiensSiretViews } from '../lib/adminAccountsHub';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

const STORAGE_GC_NUMEROS = 'gestionCommerciale_numeros';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function codeExerciceFromSnap(ex) {
  if (!ex) return 'default';
  return String(ex.codeExercice ?? ex.id ?? 'default');
}

function loadGcNumeros(codeExo) {
  try {
    const raw = localStorage.getItem(STORAGE_GC_NUMEROS);
    const all = raw ? JSON.parse(raw) : {};
    const exoNum = all[codeExo] || {};
    return {
      devis: parseInt(exoNum.devis, 10) || 1,
      facture: parseInt(exoNum.facture, 10) || 1,
      avoir: parseInt(exoNum.avoir, 10) || 1,
    };
  } catch (_) {
    return { devis: 1, facture: 1, avoir: 1 };
  }
}

function saveGcNumeros(codeExo, numeros) {
  try {
    const raw = localStorage.getItem(STORAGE_GC_NUMEROS);
    const all = raw ? JSON.parse(raw) : {};
    all[codeExo] = { ...all[codeExo], ...numeros };
    localStorage.setItem(STORAGE_GC_NUMEROS, JSON.stringify(all));
    dispatchFinaxisDataSaved();
    toast.success('Numérotation commerciale enregistrée');
  } catch (e) {
    toast.error(e?.message || 'Impossible d’enregistrer les numéros');
  }
}

function loadGcNumerosTuple(codeExo) {
  const n = loadGcNumeros(codeExo);
  return [String(n.devis), String(n.facture), String(n.avoir)];
}

export default function ParametresHubView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);
  const [tick, setTick] = useState(0);

  const hub = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode, tick]);

  const jurSnapshot = useMemo(() => {
    if (!user?.id || !socCode || !hub.activeId) return null;
    const r = readExerciceJuridiqueHub(user.id, socCode, hub.activeId);
    return r.success && r.jurRaw ? r.jurRaw : null;
  }, [user?.id, socCode, hub.activeId, tick]);

  const exerciceActif = useMemo(
    () => hub.exercices.find((e) => e && String(e.id) === String(hub.activeId)),
    [hub.exercices, hub.activeId]
  );

  const codeExoCommercial = useMemo(() => codeExerciceFromSnap(exerciceActif), [exerciceActif]);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const onSaved = () => refresh();
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
    window.addEventListener('storage', onSaved);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
      window.removeEventListener('storage', onSaved);
    };
  }, [refresh]);

  const sectionsIndicator = useMemo(() => {
    const jr = jurSnapshot || {};
    const associesSav = Array.isArray(jr.associes) ? jr.associes.length : 0;
    const etabSav = Array.isArray(jr.etablissementsSecondaires) ? jr.etablissementsSecondaires.length : 0;
    const partSav = Array.isArray(jr.participations) ? jr.participations.length : 0;
    const nbAssoc = Math.max(parseInt(jr.nombreAssocies, 10) || 0, associesSav);
    const nbEtab = Math.max(parseInt(jr.nombreEtablissements, 10) || 0, etabSav);
    const nbPart = Math.max(parseInt(jr.nombreParticipations, 10) || 0, partSav);

    const hasAssoc =
      nbAssoc > 0 ||
      (jr.enableAssocies !== undefined ? !!jr.enableAssocies : associesSav > 0);
    const hasEtab =
      nbEtab > 0 ||
      (jr.enableEtablissements !== undefined ? !!jr.enableEtablissements : etabSav > 0);
    const hasPart =
      nbPart > 0 ||
      (jr.enableParticipations !== undefined ? !!jr.enableParticipations : partSav > 0);

    const filled = (hasAssoc ? 1 : 0) + (hasEtab ? 1 : 0) + (hasPart ? 1 : 0);
    return { filled, total: 3, hasAssoc, hasEtab, hasPart };
  }, [jurSnapshot]);

  const gestionSalariesRaw = String(jurSnapshot?.gestionSalaries ?? '').trim();

  const associesMetrics = useMemo(() => {
    const jr = jurSnapshot;
    if (!jr) return { listLen: 0, nCfg: 0, reste: 0, ecartListe: false };
    const listLen = Array.isArray(jr.associes) ? jr.associes.length : 0;
    const nCfg =
      jr.nombreAssocies != null ? Math.max(0, parseInt(jr.nombreAssocies, 10) || 0) : listLen;
    const reste = Math.max(0, nCfg - listLen);
    const ecartListe = nCfg > 0 && listLen > nCfg;
    return { listLen, nCfg, reste, ecartListe };
  }, [jurSnapshot]);

  const persistToggles = (patch) => {
    if (!user?.id || !socCode || !hub.activeId || !jurSnapshot) {
      toast.error('Sélectionnez une société avec exercice actif.');
      return;
    }
    const j = jurSnapshot;
    const res = persistExerciceJuridiqueHub(user.id, socCode, hub.activeId, {
      gestionSalaries:
        patch.gestionSalaries !== undefined ? patch.gestionSalaries : String(j.gestionSalaries ?? ''),
      enableAssocies: patch.enableAssocies !== undefined ? patch.enableAssocies : !!j.enableAssocies,
      enableEtablissements:
        patch.enableEtablissements !== undefined ? patch.enableEtablissements : !!j.enableEtablissements,
      enableParticipations:
        patch.enableParticipations !== undefined ? patch.enableParticipations : !!j.enableParticipations,
      enableCustomTitles:
        patch.enableCustomTitles !== undefined ? patch.enableCustomTitles : !!j.enableCustomTitles,
      enableFieldsConfiguration:
        patch.enableFieldsConfiguration !== undefined
          ? patch.enableFieldsConfiguration
          : !!j.enableFieldsConfiguration,
      enableAbout: patch.enableAbout !== undefined ? patch.enableAbout : !!j.enableAbout,
    });
    if (!res.success) {
      toast.error(res.error || 'Erreur enregistrement');
      return;
    }
    dispatchFinaxisDataSaved();
    toast.success('Paramètres enregistrés');
    refresh();
  };

  const headerIcon = headerIconGradient('#64748b', '#334155');
  const scoreTone =
    sectionsIndicator.filled >= 2 ? '#059669' : sectionsIndicator.filled === 1 ? '#d97706' : '#64748b';

  const linkGroups = useMemo(() => {
    const allowLiens = canAccessHubLiensSiretViews(user);
    const reseauItems = [
      { path: '/dashboard/etablissements', label: 'Siège & établissements', icon: '🏢' },
      { path: '/dashboard/participations', label: 'Participations', icon: '🤝' },
      { path: '/dashboard/filiales', label: 'Filiales', icon: '🏛️' },
    ];
    if (allowLiens) {
      reseauItems.push(
        { path: '/dashboard/liensEtablissements', label: 'Liens des sociétés', icon: '🔗' },
        { path: '/dashboard/lierSiret', label: 'Lier les sociétés (SIRET)', icon: '📎' },
      );
    }
    return [
    {
      title: 'Configuration avancée',
      hint: 'Temporisations, libellés et référentiel des champs.',
      items: [
        { path: '/dashboard/delaisParametres', label: 'Délais & paramètres', icon: '⏱️' },
        { path: '/dashboard/customTitles', label: 'Titres personnalisés', icon: '✏️' },
        { path: '/dashboard/fieldsConfiguration', label: 'Configuration des champs', icon: '📋' },
        { path: '/dashboard/gestionChamps', label: 'Gestion des champs', icon: '📝' },
      ],
    },
    {
      title: 'Données juridiques, fiscal & associés',
      hint: 'Fiches détaillées du dossier sur l’exercice actif.',
      items: [
        { path: '/dashboard/juridique', label: 'Informations juridiques', icon: '⚖️' },
        { path: '/dashboard/fiscal', label: 'Informations fiscales', icon: '💰' },
        { path: '/dashboard/associes', label: 'Associés', icon: '👥' },
        { path: '/dashboard/vehicules', label: 'Véhicules', icon: '🚗' },
      ],
    },
    {
      title: 'Réseau, établissements & SIRET',
      hint: 'Siège, filiales, liaisons inter-fiches et automatisation.',
      items: reseauItems,
    },
    {
      title: 'Commerce & pilotage',
      hint: 'Numérotation ci-dessous ; vue complète pour devis, factures et avoirs.',
      items: [
        { path: '/dashboard/gestionCommerciale', label: 'Gestion commerciale', icon: '📑' },
        { path: '/dashboard/exercices', label: 'Exercices', icon: '📊' },
        { path: '/dashboard/dashboardAnalytics', label: 'Tableau de bord', icon: '📈' },
        { path: '/dashboard/workflow', label: 'Workflow & analyse', icon: '🔁' },
      ],
    },
    {
      title: 'Diagnostic & données',
      hint: 'Contrôle du dossier, exports et présentation produit.',
      items: [
        { path: '/dashboard/diagnostic', label: 'Diagnostic', icon: '🔎' },
        { path: '/dashboard/donneesIncompletes', label: 'Données incomplètes', icon: '📌' },
        { path: '/dashboard/sauvegarde', label: 'Sauvegarde', icon: '💾' },
        { path: '/dashboard/about', label: 'À propos', icon: 'ℹ️' },
      ],
    },
    ];
  }, [user]);

  const [gcDevis, setGcDevis] = useState('1');
  const [gcFacture, setGcFacture] = useState('1');
  const [gcAvoir, setGcAvoir] = useState('1');

  const [nbAssocPrevuStr, setNbAssocPrevuStr] = useState('');

  useEffect(() => {
    if (!jurSnapshot) {
      setNbAssocPrevuStr('');
      return;
    }
    const jr = jurSnapshot;
    const listLen = Array.isArray(jr.associes) ? jr.associes.length : 0;
    const cfg =
      jr.nombreAssocies != null ? Math.max(0, parseInt(jr.nombreAssocies, 10) || 0) : listLen;
    setNbAssocPrevuStr(String(cfg));
  }, [jurSnapshot, hub.activeId]);

  const persistNombreAssocPrevu = useCallback(() => {
    if (!user?.id || !socCode || !hub.activeId || !jurSnapshot) return;
    let list = Array.isArray(jurSnapshot.associes)
      ? JSON.parse(JSON.stringify(jurSnapshot.associes))
      : [];
    const parsed = parseInt(nbAssocPrevuStr, 10);
    const n = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    const storedCfg =
      jurSnapshot.nombreAssocies != null
        ? Math.max(0, parseInt(jurSnapshot.nombreAssocies, 10) || 0)
        : list.length;

    const needsTrim = n < list.length;
    if (n === storedCfg && !needsTrim) return;

    if (needsTrim) {
      const dropped = list.slice(n);
      const blocked = dropped.filter((row) => associeDeletionBlockedOverTenPercent(row));
      if (blocked.length > 0) {
        toast.error(
          `Réduction impossible : ${blocked.length} fiche(s) en trop sont remplies à plus de 10 %. Effacez leur contenu dans la vue Associés (ou sous ce seuil), puis réessayez — les dernières lignes sont retirées en premier.`
        );
        return;
      }
      list = list.slice(0, n);
    }

    const res = persistExerciceJuridiqueAssocies(user.id, socCode, hub.activeId, list, {
      nombreAssocies: n,
    });
    if (!res.success) {
      toast.error(res.error || 'Erreur enregistrement');
      return;
    }
    dispatchFinaxisDataSaved();
    toast.success('Nombre de fiches associés enregistré');
    refresh();
  }, [user?.id, socCode, hub.activeId, jurSnapshot, nbAssocPrevuStr, refresh]);

  const etablissementsHubMetrics = useMemo(() => {
    if (!user?.id || !socCode || !hub.activeId) {
      return { listLen: 0, nCfg: 0, reste: 0, ecartListe: false };
    }
    const er = readExerciceEtablissementsHub(user.id, socCode, hub.activeId);
    if (!er.success) return { listLen: 0, nCfg: 0, reste: 0, ecartListe: false };
    const listLen = Array.isArray(er.etablissements) ? er.etablissements.length : 0;
    const nCfg =
      er.nombreEtablissements != null ? Math.max(0, Number(er.nombreEtablissements) || 0) : listLen;
    const reste = Math.max(0, nCfg - listLen);
    const ecartListe = nCfg > 0 && listLen > nCfg;
    return { listLen, nCfg, reste, ecartListe };
  }, [user?.id, socCode, hub.activeId, tick]);

  const participationsHubMetrics = useMemo(() => {
    if (!user?.id || !socCode || !hub.activeId) {
      return { listLen: 0, nCfg: 0, reste: 0, ecartListe: false };
    }
    const pr = readExerciceParticipationsHub(user.id, socCode, hub.activeId);
    if (!pr.success) return { listLen: 0, nCfg: 0, reste: 0, ecartListe: false };
    const listLen = Array.isArray(pr.participations) ? pr.participations.length : 0;
    const nCfg =
      pr.nombreParticipations != null ? Math.max(0, Number(pr.nombreParticipations) || 0) : listLen;
    const reste = Math.max(0, nCfg - listLen);
    const ecartListe = nCfg > 0 && listLen > nCfg;
    return { listLen, nCfg, reste, ecartListe };
  }, [user?.id, socCode, hub.activeId, tick]);

  const [nbEtabPrevuStr, setNbEtabPrevuStr] = useState('');
  const [nbPartPrevuStr, setNbPartPrevuStr] = useState('');

  useEffect(() => {
    if (!user?.id || !socCode || !hub.activeId) {
      setNbEtabPrevuStr('');
      return;
    }
    const er = readExerciceEtablissementsHub(user.id, socCode, hub.activeId);
    if (!er.success) {
      setNbEtabPrevuStr('');
      return;
    }
    const listLen = Array.isArray(er.etablissements) ? er.etablissements.length : 0;
    const cfg =
      er.nombreEtablissements != null ? Math.max(0, Number(er.nombreEtablissements) || 0) : listLen;
    setNbEtabPrevuStr(String(cfg));
  }, [user?.id, socCode, hub.activeId, tick]);

  useEffect(() => {
    if (!user?.id || !socCode || !hub.activeId) {
      setNbPartPrevuStr('');
      return;
    }
    const pr = readExerciceParticipationsHub(user.id, socCode, hub.activeId);
    if (!pr.success) {
      setNbPartPrevuStr('');
      return;
    }
    const listLen = Array.isArray(pr.participations) ? pr.participations.length : 0;
    const cfg =
      pr.nombreParticipations != null ? Math.max(0, Number(pr.nombreParticipations) || 0) : listLen;
    setNbPartPrevuStr(String(cfg));
  }, [user?.id, socCode, hub.activeId, tick]);

  const persistNombreEtabPrevu = useCallback(() => {
    if (!user?.id || !socCode || !hub.activeId) return;
    const er = readExerciceEtablissementsHub(user.id, socCode, hub.activeId);
    if (!er.success) {
      toast.error(er.error || 'Lecture établissements impossible');
      return;
    }
    let list = Array.isArray(er.etablissements) ? er.etablissements.map((x) => ({ ...x })) : [];
    const parsed = parseInt(nbEtabPrevuStr, 10);
    const n = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    const listLen = list.length;
    const storedCfg =
      er.nombreEtablissements != null ? Math.max(0, Number(er.nombreEtablissements) || 0) : listLen;
    const needsTrim = n < list.length;
    if (n === storedCfg && !needsTrim) return;
    if (needsTrim) {
      const dropped = list.slice(n);
      const blocked = dropped.filter((row) =>
        isHubRowDeletionForbidden(completenessEtablissement(row))
      );
      if (blocked.length > 0) {
        toast.error(
          `Réduction impossible : ${blocked.length} ligne(s) à retirer dépassent ${10} % de complétude (établissements). Videz-les dans Siège & établissements ou réduisez leur saisie.`
        );
        return;
      }
      list = list.slice(0, n);
    }
    const res = persistExerciceJuridiqueEtablissements(user.id, socCode, hub.activeId, list, {
      nombreEtablissements: n,
    });
    if (!res.success) {
      toast.error(res.error || 'Erreur enregistrement');
      return;
    }
    dispatchFinaxisDataSaved();
    toast.success('Nombre de fiches établissements enregistré');
    refresh();
  }, [user?.id, socCode, hub.activeId, nbEtabPrevuStr, refresh]);

  const persistNombrePartPrevu = useCallback(() => {
    if (!user?.id || !socCode || !hub.activeId) return;
    const pr = readExerciceParticipationsHub(user.id, socCode, hub.activeId);
    if (!pr.success) {
      toast.error(pr.error || 'Lecture participations impossible');
      return;
    }
    let list = Array.isArray(pr.participations) ? pr.participations.map((x) => ({ ...x })) : [];
    const parsed = parseInt(nbPartPrevuStr, 10);
    const n = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    const listLen = list.length;
    const storedCfg =
      pr.nombreParticipations != null ? Math.max(0, Number(pr.nombreParticipations) || 0) : listLen;
    const needsTrim = n < list.length;
    if (n === storedCfg && !needsTrim) return;
    if (needsTrim) {
      const dropped = list.slice(n);
      const blocked = dropped.filter((row) =>
        isHubRowDeletionForbidden(completenessParticipation(row))
      );
      if (blocked.length > 0) {
        toast.error(
          `Réduction impossible : ${blocked.length} ligne(s) à retirer dépassent ${10} % de complétude (participations). Videz-les dans Participations ou réduisez leur saisie.`
        );
        return;
      }
      list = list.slice(0, n);
    }
    const res = persistExerciceJuridiqueParticipations(user.id, socCode, hub.activeId, list, {
      nombreParticipations: n,
    });
    if (!res.success) {
      toast.error(res.error || 'Erreur enregistrement');
      return;
    }
    dispatchFinaxisDataSaved();
    toast.success('Nombre de fiches participations enregistré');
    refresh();
  }, [user?.id, socCode, hub.activeId, nbPartPrevuStr, refresh]);

  useEffect(() => {
    const [d, f, a] = loadGcNumerosTuple(codeExoCommercial);
    setGcDevis(d);
    setGcFacture(f);
    setGcAvoir(a);
  }, [codeExoCommercial]);

  const flushGcNum = (field, rawStr, setter) => {
    const n = Math.max(1, parseInt(rawStr, 10) || 1);
    setter(String(n));
    saveGcNumeros(codeExoCommercial, { [field]: n });
  };

  const nbColsCard = {
    padding: 20,
    marginBottom: 18,
    borderRadius: 16,
    border: '1px solid var(--nv-border-strong, rgba(148,163,184,.35))',
    background: 'var(--nv-card-bg, #fff)',
    boxShadow: '0 4px 24px rgba(15,23,42,.06)',
  };

  const socBadge =
    exerciceActif?.codeExercice || exerciceActif?.id
      ? `${exerciceActif.codeExercice || exerciceActif.id}`
      : '—';

  /* Éviter flex + flexGrow mélangés (warning React) : retirer le shorthand de NV.page, utiliser uniquement les longhands */
  const {
    flex: _omitFlex,
    flexGrow: _omitFg,
    minHeight: _omitMinH,
    ...nvPageBase
  } = NV.page;
  const pageStyle = {
    ...nvPageBase,
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    width: '100%',
    minHeight: 0,
    overflow: 'visible',
    paddingBottom: 'clamp(28px, 5vw, 56px)',
    boxSizing: 'border-box',
  };

  return (
    <div className="native-view-modern" style={pageStyle}>
      <header style={{ ...NV.header, marginBottom: 18, flexShrink: 0 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            ⚙️
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={NV.headerTitle}>Paramètres</h1>
            <p style={NV.headerSub}>
              Préférences RH, activation des blocs structure (associés, établissements, participations),
              modules optionnels (titres, champs, À propos), numérotation commerciale par exercice et accès
              aux écrans du dossier.
            </p>
          </div>
        </div>
      </header>

      {!user?.id || !socCode ? (
        <div className="card view-card-harmonized" style={{ padding: 24 }}>
          <p style={{ margin: '0 0 12px' }}>Connectez-vous et ouvrez une société depuis le HUB pour configurer le dossier.</p>
          <button type="button" style={btnPrimaryGradient('#3b82f6', '#2563eb')} onClick={() => navigate('/dashboard/maSocieteModules')}>
            🏢 Ouvrir Ma société
          </button>
        </div>
      ) : !hub.activeId ? (
        <div className="card view-card-harmonized" style={{ padding: 24 }}>
          <p style={{ margin: '0 0 12px' }}>Aucun exercice actif : créez ou sélectionnez un exercice pour activer les options ci-dessous.</p>
          <button type="button" style={btnPrimaryGradient('#f59e0b', '#d97706')} onClick={() => navigate('/dashboard/exercices')}>
            📊 Ouvrir les exercices
          </button>
        </div>
      ) : (
        <>
          <div className="card view-card-harmonized" style={{ ...nbColsCard }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Structure du dossier
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: 12, marginTop: 8 }}>
              <div style={{ fontSize: 36, fontWeight: 800, color: scoreTone }}>
                {sectionsIndicator.filled}/{sectionsIndicator.total}
              </div>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                sections « tiers » actives (associés · établissements · participations / filiales)
              </span>
            </div>
            <p style={{ margin: '10px 0 0', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              Exercice affiché : <strong>{socBadge}</strong>. Complétez les vues correspondantes après activation.
              {canAccessHubLiensSiretViews(user) ? (
                <>
                  {' '}
                  Les liaisons SIRET en masse se pilotent depuis{' '}
                  <button type="button" className="btn btn-link btn-sm" style={{ padding: 0 }} onClick={() => navigate('/dashboard/liensEtablissements')}>
                    Liens des sociétés
                  </button>
                  .
                </>
              ) : (
                <span> Les liaisons SIRET en masse sont réservées à un administrateur de la société.</span>
              )}
            </p>
          </div>

          {jurSnapshot && (
            <>
              <div className="card view-card-harmonized" style={{ ...nbColsCard }}>
                <h3 style={{ margin: '0 0 16px', fontSize: 17 }}>Options dossier (exercice actif)</h3>

                <div style={{ marginBottom: 18 }}>
                  <label style={{ display: 'block', fontWeight: 700, fontSize: 13, marginBottom: 6 }}>
                    La société gère-t-elle des salariés ? <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--text-secondary)' }}>
                    Détermine l’accès à la vue <strong>Informations sociales</strong> et aux indicateurs RH du tableau de bord.
                  </p>
                  <select
                    className="form-input"
                    style={{ maxWidth: 320 }}
                    value={gestionSalariesRaw === 'Oui' ? 'Oui' : gestionSalariesRaw === 'Non' ? 'Non' : ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      persistToggles({ gestionSalaries: v });
                    }}
                  >
                    <option value="">Sélectionnez…</option>
                    <option value="Oui">Oui — la société emploie des salariés</option>
                    <option value="Non">Non — pas de salariés</option>
                  </select>
                  {gestionSalariesRaw === 'Oui' ? (
                    <p style={{ margin: '8px 0 0', fontSize: 12, color: '#059669', fontWeight: 600 }}>
                      Section sociale et complétude RH disponibles.
                    </p>
                  ) : gestionSalariesRaw === 'Non' ? (
                    <p style={{ margin: '8px 0 0', fontSize: 12, color: '#b45309' }}>
                      Vue sociale masquée ; vous pouvez réactiver à tout moment.
                    </p>
                  ) : null}
                </div>

                <div style={{ borderTop: '1px solid var(--nv-border-strong, #e2e8f0)', paddingTop: 14 }}>
                  <p style={{ margin: '0 0 12px', fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase' }}>
                    Activation des menus & modules
                  </p>
                  {[
                    ['enableAssocies', 'Associés', 'Liste et fiches associés dans le menu.'],
                    ['enableEtablissements', 'Établissements secondaires', 'Extension siège / établissements.'],
                    ['enableParticipations', 'Participations & filiales', 'Cartographie participations ; lien avec Filiales.'],
                    ['enableCustomTitles', 'Titres personnalisés', 'Renommage des libellés du menu et des vues.'],
                    ['enableFieldsConfiguration', 'Configuration des champs', 'Visibilité et obligation par champ.'],
                    ['enableAbout', 'À propos dans le menu', 'Accès rapide à la version et au changelog.'],
                  ].map(([key, label, hint]) => (
                    <div key={key} style={{ marginBottom: 14 }}>
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 12,
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          style={{ marginTop: 3 }}
                          checked={!!jurSnapshot[key]}
                          onChange={(e) => persistToggles({ [key]: e.target.checked })}
                        />
                        <span>
                          <span style={{ fontWeight: 700 }}>{label}</span>
                          <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{hint}</span>
                        </span>
                      </label>
                      {key === 'enableAssocies' ? (
                        <div
                          style={{
                            marginLeft: 36,
                            marginTop: 10,
                            padding: '12px 14px',
                            borderRadius: 10,
                            background: 'rgba(100, 116, 139, 0.06)',
                            border: '1px solid var(--nv-border-strong, #e2e8f0)',
                          }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                            Volumétrie associés (exercice actif)
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span style={{ fontSize: 12, fontWeight: 600 }}>Nombre de fiches à prévoir</span>
                              <input
                                type="number"
                                min={0}
                                className="form-input"
                                style={{ width: 100 }}
                                value={nbAssocPrevuStr}
                                onChange={(e) => setNbAssocPrevuStr(e.target.value)}
                                onBlur={() => persistNombreAssocPrevu()}
                              />
                            </label>
                          </div>
                          <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                            Diminuer ce nombre retire les fiches en trop en partant de la fin de la liste. Si une fiche à
                            retirer est remplie à plus de 10 %, l&apos;enregistrement est refusé : videz-la d&apos;abord
                            dans la vue Associés.
                          </p>
                          <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                            Fiches déjà présentes dans la liste :{' '}
                            <strong style={{ color: 'var(--text-primary)' }}>{associesMetrics.listLen}</strong>
                            {associesMetrics.nCfg > 0 && associesMetrics.reste > 0 ? (
                              <span style={{ display: 'block', marginTop: 8, color: '#b45309', fontWeight: 600 }}>
                                Il reste {associesMetrics.reste} fiche(s) à créer pour atteindre l’objectif ({associesMetrics.nCfg}).
                              </span>
                            ) : null}
                            {associesMetrics.ecartListe ? (
                              <span style={{ display: 'block', marginTop: 8, color: '#0369a1', fontWeight: 600 }}>
                                La liste compte plus de fiches ({associesMetrics.listLen}) que le nombre prévu (
                                {associesMetrics.nCfg}). Augmentez le nombre prévu ou diminuez-le ici : les lignes en trop
                                sont retirées depuis la fin ; impossible si une fiche dépasse 10 % de complétion.
                              </span>
                            ) : null}
                          </p>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ marginTop: 12 }}
                            onClick={() => navigate('/dashboard/associes')}
                          >
                            Ouvrir la vue Associés →
                          </button>
                        </div>
                      ) : null}
                      {key === 'enableEtablissements' ? (
                        <div
                          style={{
                            marginLeft: 36,
                            marginTop: 10,
                            padding: '12px 14px',
                            borderRadius: 10,
                            background: 'rgba(100, 116, 139, 0.06)',
                            border: '1px solid var(--nv-border-strong, #e2e8f0)',
                          }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                            Volumétrie établissements (exercice actif)
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span style={{ fontSize: 12, fontWeight: 600 }}>Nombre de lignes à prévoir</span>
                              <input
                                type="number"
                                min={0}
                                className="form-input"
                                style={{ width: 100 }}
                                value={nbEtabPrevuStr}
                                onChange={(e) => setNbEtabPrevuStr(e.target.value)}
                                onBlur={() => persistNombreEtabPrevu()}
                              />
                            </label>
                          </div>
                          <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                            Diminuer retire les lignes en trop depuis la fin du tableau (siège + secondaires). Au-delà de{' '}
                            {10} % de complétude sur une ligne à retirer, la réduction est refusée.
                          </p>
                          <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                            Lignes déjà présentes :{' '}
                            <strong style={{ color: 'var(--text-primary)' }}>{etablissementsHubMetrics.listLen}</strong>
                            {etablissementsHubMetrics.nCfg > 0 && etablissementsHubMetrics.reste > 0 ? (
                              <span style={{ display: 'block', marginTop: 8, color: '#b45309', fontWeight: 600 }}>
                                Il reste {etablissementsHubMetrics.reste} ligne(s) à créer ({etablissementsHubMetrics.nCfg}{' '}
                                prévu(es)).
                              </span>
                            ) : null}
                            {etablissementsHubMetrics.ecartListe ? (
                              <span style={{ display: 'block', marginTop: 8, color: '#0369a1', fontWeight: 600 }}>
                                Plus de lignes ({etablissementsHubMetrics.listLen}) que le prévu (
                                {etablissementsHubMetrics.nCfg}). Baissez le nombre ici pour tronquer depuis la fin si les
                                lignes sont peu renseignées.
                              </span>
                            ) : null}
                          </p>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ marginTop: 12 }}
                            onClick={() => navigate('/dashboard/etablissements')}
                          >
                            Ouvrir Siège &amp; établissements →
                          </button>
                        </div>
                      ) : null}
                      {key === 'enableParticipations' ? (
                        <div
                          style={{
                            marginLeft: 36,
                            marginTop: 10,
                            padding: '12px 14px',
                            borderRadius: 10,
                            background: 'rgba(100, 116, 139, 0.06)',
                            border: '1px solid var(--nv-border-strong, #e2e8f0)',
                          }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                            Volumétrie participations (exercice actif)
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
                            <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                              <span style={{ fontSize: 12, fontWeight: 600 }}>Nombre de fiches à prévoir</span>
                              <input
                                type="number"
                                min={0}
                                className="form-input"
                                style={{ width: 100 }}
                                value={nbPartPrevuStr}
                                onChange={(e) => setNbPartPrevuStr(e.target.value)}
                                onBlur={() => persistNombrePartPrevu()}
                              />
                            </label>
                          </div>
                          <p style={{ margin: '10px 0 0', fontSize: 11, color: 'var(--text-secondary)', lineHeight: 1.45 }}>
                            Inclut toutes les lignes du dossier participations (y compris filiales en base). La baisse
                            retire depuis la fin ; au-delà de {10} % de complétude, la ligne doit être vidée dans la vue
                            Participations / Filiales.
                          </p>
                          <p style={{ margin: '12px 0 0', fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                            Fiches déjà présentes :{' '}
                            <strong style={{ color: 'var(--text-primary)' }}>{participationsHubMetrics.listLen}</strong>
                            {participationsHubMetrics.nCfg > 0 && participationsHubMetrics.reste > 0 ? (
                              <span style={{ display: 'block', marginTop: 8, color: '#b45309', fontWeight: 600 }}>
                                Il reste {participationsHubMetrics.reste} fiche(s) à créer (
                                {participationsHubMetrics.nCfg} prévu(es)).
                              </span>
                            ) : null}
                            {participationsHubMetrics.ecartListe ? (
                              <span style={{ display: 'block', marginTop: 8, color: '#0369a1', fontWeight: 600 }}>
                                Plus de fiches ({participationsHubMetrics.listLen}) que le prévu (
                                {participationsHubMetrics.nCfg}). Diminuez ici pour tronquer depuis la fin si autorisé.
                              </span>
                            ) : null}
                          </p>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            style={{ marginTop: 12 }}
                            onClick={() => navigate('/dashboard/participations')}
                          >
                            Ouvrir Participations →
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              </div>

              <div className="card view-card-harmonized" style={{ ...nbColsCard }}>
                <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>Gestion commerciale — premiers numéros</h3>
                <p style={{ margin: '0 0 16px', fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
                  Compteurs pour les prochains documents (<strong>{codeExoCommercial}</strong>), même stockage que la vue Gestion commerciale (localStorage).
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' }}>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>N° devis</span>
                    <input
                      type="number"
                      min={1}
                      className="form-input"
                      style={{ width: 88 }}
                      value={gcDevis}
                      onChange={(e) => setGcDevis(e.target.value)}
                      onBlur={(e) => flushGcNum('devis', e.target.value, setGcDevis)}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>N° facture</span>
                    <input
                      type="number"
                      min={1}
                      className="form-input"
                      style={{ width: 88 }}
                      value={gcFacture}
                      onChange={(e) => setGcFacture(e.target.value)}
                      onBlur={(e) => flushGcNum('facture', e.target.value, setGcFacture)}
                    />
                  </label>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span style={{ fontSize: 12, fontWeight: 600 }}>N° avoir</span>
                    <input
                      type="number"
                      min={1}
                      className="form-input"
                      style={{ width: 88 }}
                      value={gcAvoir}
                      onChange={(e) => setGcAvoir(e.target.value)}
                      onBlur={(e) => flushGcNum('avoir', e.target.value, setGcAvoir)}
                    />
                  </label>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  style={{ marginTop: 14 }}
                  onClick={() => navigate('/dashboard/gestionCommerciale')}
                >
                  Ouvrir la gestion commerciale →
                </button>
              </div>
            </>
          )}

          <div className="card view-card-harmonized" style={{ ...nbColsCard }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 17 }}>Accès rapides</h3>
            <p style={{ margin: '0 0 18px', fontSize: 13, color: 'var(--text-secondary)' }}>
              Raccourcis vers les modules natifs du hub (alignés sur les évolutions récentes : commerce, liens SIRET, complétude).
            </p>
            {linkGroups.map((g) => (
              <div key={g.title} style={{ marginBottom: 22 }}>
                <div style={{ fontWeight: 800, fontSize: 14, marginBottom: 4 }}>{g.title}</div>
                <p style={{ margin: '0 0 10px', fontSize: 12, color: 'var(--text-secondary)' }}>{g.hint}</p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {g.items.map((l) => (
                    <button key={l.path} type="button" className="btn btn-outline btn-sm" onClick={() => navigate(l.path)}>
                      {l.icon} {l.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              padding: '14px 18px',
              borderRadius: 14,
              background: 'rgba(59, 130, 246, 0.08)',
              border: '1px solid rgba(59, 130, 246, 0.22)',
              fontSize: 13,
              color: 'var(--text-secondary)',
              lineHeight: 1.55,
            }}
          >
            <strong style={{ color: 'var(--text-primary)' }}>Vue détaillée legacy.</strong>{' '}
            Le choix du thème couleurs, du stockage fichier (dossier local) et de l’indicateur « Global (%) » dans la barre du haut reste
            disponible dans l’interface <code style={{ fontSize: 12 }}>dashboard.html</code> (menu Paramètres complet). Les réglages ci-dessus
            sont synchronisés avec les mêmes données dossier (exercice actif).
          </div>
        </>
      )}
    </div>
  );
}
