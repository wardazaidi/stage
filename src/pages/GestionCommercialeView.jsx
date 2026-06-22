import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceEtablissementsHub,
  readExerciceFiscalHub,
  readExerciceJuridiqueHub,
} from '../lib/storageKeys';
import { juridiqueCompletenessDetails } from '../lib/hubGlobalCompletion';
import { completenessEtablissement, normSiret14 } from '../lib/reseauTierUtils';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { dispatchFinaxisDataSaved } from '../lib/societeHubSync';
import {
  archiverDocumentCommercialGed,
  buildHtmlDocumentCommercial,
  resolveGedCommercialDocumentId,
} from '../lib/gestionCommerciale/gestionCommercialeGed.js';
import {
  buildClientFromEtablissement,
  buildEmetteurFromJuridique,
  defaultMetaCommercial,
  enrichirDocumentCommercial,
  formatDateFr,
  recalcDocMontants,
  GC_CONDITIONS_PAIEMENT_DEFAUT,
  GC_MODES_REGLEMENT,
  labelModeReglementCommercial,
  normalizeIban,
  validateIbanFormat,
  validerMetaCommercial,
} from '../lib/gestionCommerciale/gestionCommercialeDoc.js';
import {
  GC_STORAGE_PARAMETRES_KEY,
  loadGcParametres,
  saveGcParametres,
} from '../lib/gestionCommerciale/gestionCommercialeParametres.js';
const STORAGE_KEY = 'gestionCommerciale';
const STORAGE_NUMEROS_KEY = 'gestionCommerciale_numeros';

const TAB_IDS = ['processus', 'parametres', 'siret', 'articles', 'devis', 'factures', 'avoirs'];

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

function genArticleRef(existingRefs) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const set = new Set((existingRefs || []).map((r) => String(r || '').toUpperCase()));
  let ref;
  do {
    ref = '';
    for (let i = 0; i < 7; i += 1) ref += chars.charAt(Math.floor(Math.random() * chars.length));
  } while (set.has(ref));
  return ref;
}

function articleMontants(a) {
  let ht = parseFloat(a.prixHT);
  const taux = parseFloat(a.tauxTVA);
  if (Number.isNaN(ht) && a.prixTTC != null) {
    ht = (parseFloat(a.prixTTC) || 0) / (1 + (Number.isNaN(taux) ? 20 : taux) / 100);
  }
  if (Number.isNaN(ht)) ht = 0;
  const tTaux = Number.isNaN(taux) ? 20 : taux;
  const tva = Math.round(ht * (tTaux / 100) * 100) / 100;
  const ttc = Math.round((ht + tva) * 100) / 100;
  return { ht, tva, ttc, taux: tTaux };
}

function loadGcBundle(codeExo) {
  let articles = [];
  let devis = [];
  let factures = [];
  let avoirs = [];
  let numeros = { devis: 1, facture: 1, avoir: 1 };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const all = raw ? JSON.parse(raw) : {};
    const block = all[codeExo] || {};
    articles = Array.isArray(block.articles) ? block.articles : [];
    devis = Array.isArray(block.devis) ? block.devis : [];
    factures = Array.isArray(block.factures) ? block.factures : [];
    avoirs = Array.isArray(block.avoirs) ? block.avoirs : [];
  } catch (_) {}
  try {
    const rawN = localStorage.getItem(STORAGE_NUMEROS_KEY);
    const allN = rawN ? JSON.parse(rawN) : {};
    const exoNum = allN[codeExo] || {};
    numeros = {
      devis: parseInt(exoNum.devis, 10) || 1,
      facture: parseInt(exoNum.facture, 10) || 1,
      avoir: parseInt(exoNum.avoir, 10) || 1,
    };
  } catch (_) {}
  return { articles, devis, factures, avoirs, numeros };
}

function saveGcData(codeExo, data) {
  const raw = localStorage.getItem(STORAGE_KEY);
  const all = raw ? JSON.parse(raw) : {};
  all[codeExo] = data;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  dispatchFinaxisDataSaved();
}

function saveNumeros(codeExo, numeros) {
  const raw = localStorage.getItem(STORAGE_NUMEROS_KEY);
  const all = raw ? JSON.parse(raw) : {};
  all[codeExo] = { ...all[codeExo], ...numeros };
  localStorage.setItem(STORAGE_NUMEROS_KEY, JSON.stringify(all));
  dispatchFinaxisDataSaved();
}

function incNumero(codeExo, type, cur) {
  const n = { ...cur };
  if (type === 'devis') n.devis = (cur.devis || 1) + 1;
  if (type === 'facture') n.facture = (cur.facture || 1) + 1;
  if (type === 'avoir') n.avoir = (cur.avoir || 1) + 1;
  saveNumeros(codeExo, n);
  return n;
}

function defaultCycleCommercial() {
  return {
    envoyeLe: '',
    canalEnvoi: '',
    montantAcompte: '',
    dateAcompte: '',
    acompteCloture: false,
    montantSolde: '',
    dateSolde: '',
    soldeCloture: false,
  };
}

function mergeCycleCommercial(f) {
  if (f && f.cycleCommercial && typeof f.cycleCommercial === 'object') {
    return { ...defaultCycleCommercial(), ...f.cycleCommercial };
  }
  return defaultCycleCommercial();
}

/** Facture éligible avoir / paiements : Validée ou Envoyée (exclut brouillon). */
function factureOperational(f) {
  const s = f?.statut || '';
  return s === 'Validée' || s === 'Envoyée';
}

const GC_STATUT_COLORS = {
  Brouillon: { bg: '#f1f5f9', color: '#475569' },
  Transmis: { bg: '#dbeafe', color: '#1d4ed8' },
  Validé: { bg: '#dcfce7', color: '#15803d' },
  Validée: { bg: '#dcfce7', color: '#15803d' },
  Envoyée: { bg: '#e0e7ff', color: '#4338ca' },
  Émis: { bg: '#fce7f3', color: '#be185d' },
  Comptabilisé: { bg: '#f3e8ff', color: '#7e22ce' },
};

function inferAvoirStatut(a) {
  if (a?.statut) return a.statut;
  if (a?.gedDocumentId) return 'Émis';
  return '—';
}

function GcStatutBadge({ statut, gedDocumentId }) {
  const label = statut || '—';
  const c = GC_STATUT_COLORS[label] || { bg: '#f8fafc', color: '#334155' };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <span
        style={{
          fontSize: 12,
          fontWeight: 700,
          padding: '2px 8px',
          borderRadius: 6,
          background: c.bg,
          color: c.color,
        }}
      >
        {label}
      </span>
      {gedDocumentId ? (
        <span style={{ fontSize: 11, color: '#059669', fontWeight: 700 }} title="Archivé en GED">
          GED
        </span>
      ) : null}
    </span>
  );
}

function formatMoney(n) {
  const x = typeof n === 'number' ? n : parseFloat(n);
  if (Number.isNaN(x)) return '—';
  return `${x.toFixed(2)} €`;
}

function formatSiretDash(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length !== 14) return raw || '—';
  return `${d.slice(0, 9)} ${d.slice(9)}`;
}

function openGcPreview({ titre, emetteur, doc }) {
  const w = window.open('', 'gcApercuReact', 'width=900,height=700,scrollbars=yes');
  if (!w) {
    toast.error('Autorisez les fenêtres pop-up pour l’aperçu.');
    return;
  }
  const type = titre.toLowerCase().startsWith('facture')
    ? 'facture'
    : titre.toLowerCase().startsWith('avoir')
      ? 'avoir'
      : 'devis';
  const html = buildHtmlDocumentCommercial({ titre, emetteur, doc, type });
  w.document.write(html);
  w.document.close();
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#8b5cf6', '#7c3aed'),
  btnPrimary: btnPrimaryGradient('#8b5cf6', '#7c3aed'),
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 140px), 1fr))',
    gap: 14,
    marginBottom: 22,
  },
  kpi: {
    ...NV.card,
    padding: '16px 18px',
    border: '1px solid rgba(139, 92, 246, 0.22)',
    background: 'linear-gradient(180deg, #ffffff 0%, #f5f3ff 100%)',
  },
  tabs: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 18,
    borderBottom: '1px solid var(--nv-border)',
    paddingBottom: 10,
  },
  tab: (active) => ({
    padding: '10px 16px',
    borderRadius: 10,
    border: active ? '2px solid #7c3aed' : '1px solid var(--nv-border)',
    background: active ? 'rgba(139,92,246,.12)' : '#fff',
    fontWeight: 700,
    fontSize: 13,
    cursor: 'pointer',
    color: active ? '#5b21b6' : 'var(--nv-muted)',
  }),
  tableWrap: {
    overflowX: 'auto',
    borderRadius: 12,
    border: '1px solid var(--nv-border)',
  },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 700,
    background: 'rgba(139, 92, 246, 0.08)',
    borderBottom: '1px solid var(--nv-border)',
    whiteSpace: 'nowrap',
  },
  td: {
    padding: '10px 12px',
    fontSize: 13,
    borderBottom: '1px solid rgba(15,23,42,.06)',
    verticalAlign: 'top',
  },
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'rgba(15,23,42,.45)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10050,
    padding: 16,
  },
  modal: {
    background: '#fff',
    borderRadius: 16,
    maxWidth: 720,
    width: '100%',
    maxHeight: '90vh',
    overflow: 'auto',
    boxShadow: '0 24px 48px rgba(0,0,0,.2)',
  },
  btnSm: {
    padding: '6px 10px',
    fontSize: 12,
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 600,
    border: '1px solid var(--nv-border-strong)',
    background: '#fff',
  },
  btnSuccessSm: {
    padding: '6px 10px',
    fontSize: 12,
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 700,
    border: 'none',
    background: 'linear-gradient(135deg,#10b981,#059669)',
    color: '#fff',
  },
};

export default function GestionCommercialeView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeEx = useMemo(
    () => hubSnap.exercices?.find((e) => String(e.id) === String(hubSnap.activeId)),
    [hubSnap.exercices, hubSnap.activeId]
  );

  const activeId = hubSnap.activeId;
  const codeExo = codeExerciceFromSnap(activeEx);

  const [hubRev, setHubRev] = useState(0);
  const [tab, setTab] = useState('processus');
  const [bundle, setBundle] = useState(() => loadGcBundle(codeExo));
  const [gcParametres, setGcParametres] = useState(() => loadGcParametres(codeExo));
  const [parametresDraft, setParametresDraft] = useState(() => loadGcParametres(codeExo));

  const jurEtEtabs = useMemo(() => {
    if (!user?.id || !socCode || !activeId) {
      return { jurOk: false, core: null, etablissements: [], jurPct: 0, numeroTVA: '' };
    }
    const jur = readExerciceJuridiqueHub(user.id, socCode, activeId);
    const et = readExerciceEtablissementsHub(user.id, socCode, activeId);
    const fis = readExerciceFiscalHub(user.id, socCode, activeId);
    const core = jur.success ? jur.core : null;
    const { pct } = juridiqueCompletenessDetails(core);
    const etablissements = et.success && Array.isArray(et.etablissements) ? et.etablissements : [];
    const fiscalObj = fis.success && fis.fiscal ? fis.fiscal : {};
    return {
      jurOk: jur.success,
      core,
      etablissements,
      jurPct: pct,
      numeroTVA: String(fiscalObj.numeroTVA || '').trim(),
    };
  }, [user?.id, socCode, activeId, hubRev]);

  const emetteur = useMemo(
    () => buildEmetteurFromJuridique(jurEtEtabs.core, jurEtEtabs.numeroTVA),
    [jurEtEtabs.core, jurEtEtabs.numeroTVA],
  );

  const clientsGc = useMemo(() => {
    const ps = normSiret14(emetteur.siret || '');
    return jurEtEtabs.etablissements
      .map((e) => {
        const client = buildClientFromEtablissement(e);
        return {
          ...client,
          row: e,
          completude: completenessEtablissement(e),
        };
      })
      .filter((c) => c.siret.length === 14 && c.siret !== ps);
  }, [jurEtEtabs.etablissements, emetteur.siret]);

  const reload = useCallback(() => {
    setBundle(loadGcBundle(codeExo));
    const p = loadGcParametres(codeExo);
    setGcParametres(p);
    setParametresDraft(p);
  }, [codeExo]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const bump = () => setHubRev((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    const onStorage = (ev) => {
      if (ev.key === STORAGE_KEY || ev.key === STORAGE_NUMEROS_KEY || ev.key === GC_STORAGE_PARAMETRES_KEY) {
        reload();
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
      window.removeEventListener('storage', onStorage);
    };
  }, [reload]);

  const validateEmetteurEtClient = useCallback(
    (clientOpt) => {
      if (!jurEtEtabs.jurOk || !jurEtEtabs.core) {
        return { ok: false, message: 'Exercice ou données juridiques indisponibles.' };
      }
      if (jurEtEtabs.jurPct !== 100) {
        return {
          ok: false,
          message: `La société doit être complète à 100 % pour établir un document commercial. Complétude juridique : ${jurEtEtabs.jurPct} %.`,
        };
      }
      if (!clientOpt?.siret) return { ok: true, message: '' };
      const sn = normSiret14(clientOpt.siret);
      if (sn.length !== 14) return { ok: false, message: 'SIRET client invalide.' };
      const hit = clientsGc.find((c) => c.siret === sn);
      if (!hit) {
        return {
          ok: false,
          message: 'Ce SIRET ne correspond à aucun établissement du dossier (hors siège). Complétez Siège & établissements.',
        };
      }
      if (hit.completude !== 100) {
        return {
          ok: false,
          message: `Le client « ${hit.denomination} » doit être à 100 % de complétude (actuellement ${hit.completude} %).`,
        };
      }
      return { ok: true, message: '' };
    },
    [jurEtEtabs, clientsGc]
  );

  const persist = useCallback(
    (nextArticles, nextDevis, nextFactures, nextAvoirs, nextNumeros) => {
      saveGcData(codeExo, {
        articles: nextArticles,
        devis: nextDevis,
        factures: nextFactures,
        avoirs: nextAvoirs,
      });
      if (nextNumeros) saveNumeros(codeExo, nextNumeros);
      reload();
    },
    [codeExo, reload]
  );

  const archiverPieceCommercialeGed = useCallback(
    async ({ type, doc, titre, extraLines = [] }) => {
      if (!activeId) {
        throw new Error('Aucun exercice actif — archivage GED impossible.');
      }
      const html = buildHtmlDocumentCommercial({
        titre,
        emetteur,
        doc,
        type,
        extraLines,
      });
      const gedDocumentIdExistant = await resolveGedCommercialDocumentId(
        activeId,
        type,
        doc.numero,
        doc.gedDocumentId,
        codeExo,
      );
      return archiverDocumentCommercialGed({
        html,
        exerciceId: activeId,
        codeExercice: codeExo,
        type,
        numero: doc.numero,
        raisonSociale: emetteur.denomination,
        documentId: gedDocumentIdExistant,
      });
    },
    [activeId, codeExo, emetteur]
  );

  const montants = useMemo(() => {
    const sumTtc = (arr) => arr.reduce((acc, x) => acc + (parseFloat(x.montantTTC) || 0), 0);
    return {
      devis: sumTtc(bundle.devis),
      factures: sumTtc(bundle.factures),
      avoirs: sumTtc(bundle.avoirs),
    };
  }, [bundle]);

  /* ——— Modals locaux ——— */
  const [articleModal, setArticleModal] = useState(null);
  const [devisModalOpen, setDevisModalOpen] = useState(false);
  const [devisClientIdx, setDevisClientIdx] = useState('');
  const [devisLignes, setDevisLignes] = useState([]);
  const [editDevisIdx, setEditDevisIdx] = useState(null);
  const [editDevisLignes, setEditDevisLignes] = useState([]);
  const [avoirModal, setAvoirModal] = useState(null);
  const [facturePanelIdx, setFacturePanelIdx] = useState(null);
  const [devisMeta, setDevisMeta] = useState(() => defaultMetaCommercial(loadGcParametres(codeExo)));
  const [editDevisMeta, setEditDevisMeta] = useState(() => defaultMetaCommercial(loadGcParametres(codeExo)));

  const metaFromForm = (m) => ({
    objet: String(m.objet || '').trim(),
    referenceCommande: String(m.referenceCommande || '').trim(),
    validiteJours: parseInt(m.validiteJours, 10) || 30,
    delaiPaiementJours: parseInt(m.delaiPaiementJours, 10) || 30,
    conditionsPaiement: String(m.conditionsPaiement || GC_CONDITIONS_PAIEMENT_DEFAUT).trim(),
    mentionsLegales: String(m.mentionsLegales || '').trim(),
    modeReglement: String(m.modeReglement || 'virement').trim(),
    iban: normalizeIban(m.iban || ''),
    bic: String(m.bic || '')
      .trim()
      .toUpperCase(),
    bonCommandeObligatoire: Boolean(m.bonCommandeObligatoire),
  });

  const saveParametresCommercial = () => {
    const next = {
      modeReglement: parametresDraft.modeReglement || 'virement',
      iban: normalizeIban(parametresDraft.iban),
      bic: String(parametresDraft.bic || '')
        .trim()
        .toUpperCase(),
      bonCommandeObligatoire: Boolean(parametresDraft.bonCommandeObligatoire),
    };
    if (next.iban) {
      const vIban = validateIbanFormat(next.iban);
      if (!vIban.ok) {
        toast.error(vIban.message);
        return;
      }
    }
    saveGcParametres(codeExo, next);
    setGcParametres(next);
    toast.success('Paramètres commerciaux enregistrés pour cet exercice.');
  };

  const resetDevisForm = () => {
    setDevisMeta(defaultMetaCommercial(gcParametres));
    setDevisClientIdx(clientsGc.length ? '0' : '');
    setDevisLignes([
      {
        articleIdx: bundle.articles.length ? 0 : -1,
        designation: bundle.articles[0]?.designation || '',
        quantite: 1,
        prixUnitaireHT: bundle.articles[0] ? articleMontants(bundle.articles[0]).ht : 0,
        tauxTVA: bundle.articles[0]?.tauxTVA ?? 20,
      },
    ]);
  };

  const openNouveauDevis = () => {
    const v = validateEmetteurEtClient(null);
    if (!v.ok) {
      toast.error(v.message);
      return;
    }
    if (clientsGc.length === 0) {
      toast.error('Ajoutez au moins un établissement client (SIRET 14 ch.) dans Siège & établissements.');
      return;
    }
    resetDevisForm();
    setDevisModalOpen(true);
  };

  const createDevis = () => {
    const ci = parseInt(devisClientIdx, 10);
    const client = !Number.isNaN(ci) ? clientsGc[ci] : null;
    if (!client) {
      toast.error('Choisissez un client.');
      return;
    }
    const v = validateEmetteurEtClient(client);
    if (!v.ok) {
      toast.error(v.message);
      return;
    }
    const lignes = devisLignes
      .map((l) => {
        const art = l.articleIdx >= 0 ? bundle.articles[l.articleIdx] : null;
        return {
          designation: l.designation || '',
          quantite: l.quantite || 1,
          prixUnitaireHT: parseFloat(l.prixUnitaireHT) || 0,
          tauxTVA: parseFloat(l.tauxTVA) || 20,
          articleRef: art?.reference || undefined,
          unite: art?.unite || l.unite || 'u',
        };
      })
      .filter((l) => l.quantite > 0 && l.prixUnitaireHT > 0);
    if (!lignes.length) {
      toast.error('Ajoutez au moins une ligne avec quantité et prix HT.');
      return;
    }
    const meta = metaFromForm(devisMeta);
    const vMeta = validerMetaCommercial(meta);
    if (!vMeta.ok) {
      toast.error(vMeta.message);
      return;
    }
    const num = `DEV-${String(bundle.numeros.devis).padStart(4, '0')}`;
    const clientSnap = buildClientFromEtablissement(client.row, client.denomination);
    let doc = recalcDocMontants(
      enrichirDocumentCommercial({
        doc: {
          numero: num,
          emetteurSource: 'Société',
          statut: 'Brouillon',
          lignes,
          montantHT: 0,
          montantTVA: 0,
          montantTTC: 0,
          dateCreation: new Date().toISOString().split('T')[0],
        },
        type: 'devis',
        codeExercice: codeExo,
        emetteur,
        client: clientSnap,
        meta,
      }),
    );
    const numeros = incNumero(codeExo, 'devis', bundle.numeros);
    persist([...bundle.articles], [...bundle.devis, doc], [...bundle.factures], [...bundle.avoirs], numeros);
    toast.success(`Devis ${num} créé.`);
    setDevisModalOpen(false);
  };

  const saveArticle = () => {
    if (!articleModal) return;
    const { mode, idx } = articleModal;
    const des = String(articleModal.designation || '').trim();
    if (!des) {
      toast.error('La désignation est obligatoire.');
      return;
    }
    const prixHT = parseFloat(articleModal.prixHT) || 0;
    const tauxTVA = parseFloat(articleModal.tauxTVA) || 20;
    const m = articleMontants({ prixHT, tauxTVA });
    const article = {
      reference: articleModal.reference || genArticleRef(bundle.articles.map((a) => a.reference)),
      designation: des,
      description: String(articleModal.description || '').trim(),
      unite: String(articleModal.unite || 'u').trim() || 'u',
      prixHT: m.ht,
      tauxTVA: m.taux,
      montantTVA: m.tva,
      montantTTC: m.ttc,
    };
    const arts = [...bundle.articles];
    if (mode === 'edit' && idx != null) arts[idx] = article;
    else arts.push(article);
    persist(arts, bundle.devis, bundle.factures, bundle.avoirs);
    toast.success(mode === 'edit' ? 'Article modifié.' : 'Article créé.');
    setArticleModal(null);
  };

  const deleteArticle = async (i) => {
    const ref = bundle.articles[i]?.reference;
    const used =
      bundle.devis.some((d) => (d.lignes || []).some((l) => l.articleRef === ref)) ||
      bundle.factures.some((f) => (f.lignes || []).some((l) => l.articleRef === ref));
    if (used) {
      toast.error('Article utilisé dans un devis ou une facture — suppression impossible.');
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Supprimer l’article',
        body: 'Supprimer cet article ?',
        danger: true,
      }))
    ) {
      return;
    }
    const arts = bundle.articles.filter((_, j) => j !== i);
    persist(arts, bundle.devis, bundle.factures, bundle.avoirs);
    toast.success('Article supprimé.');
  };

  const articleUsed = (ref) => {
    const r = String(ref || '').trim().toUpperCase();
    if (!r) return false;
    return (
      bundle.devis.some((d) => (d.lignes || []).some((l) => String(l.articleRef || '').toUpperCase() === r)) ||
      bundle.factures.some((f) => (f.lignes || []).some((l) => String(l.articleRef || '').toUpperCase() === r))
    );
  };

  const patchDevis = (idx, patch) => {
    const next = bundle.devis.map((d, j) => (j === idx ? { ...d, ...patch } : d));
    persist(bundle.articles, next, bundle.factures, bundle.avoirs);
  };

  const openEditDevis = (idx) => {
    const d = bundle.devis[idx];
    if (!d || d.statut !== 'Brouillon') return;
    const lignes = (d.lignes || []).map((l) => {
      const ai = bundle.articles.findIndex((a) => a.reference === l.articleRef);
      return {
        articleIdx: ai >= 0 ? ai : -1,
        designation: l.designation || '',
        quantite: l.quantite || 1,
        prixUnitaireHT: l.prixUnitaireHT ?? l.prixUnitaire ?? 0,
        tauxTVA: l.tauxTVA ?? 20,
      };
    });
    setEditDevisLignes(lignes.length ? lignes : [{ articleIdx: -1, designation: '', quantite: 1, prixUnitaireHT: 0, tauxTVA: 20 }]);
    setEditDevisMeta({
      objet: d.objet || '',
      referenceCommande: d.referenceCommande || '',
      validiteJours: d.validiteJours ?? 30,
      delaiPaiementJours: d.delaiPaiementJours ?? 30,
      conditionsPaiement: d.conditionsPaiement || GC_CONDITIONS_PAIEMENT_DEFAUT,
      mentionsLegales: d.mentionsLegales || '',
      modeReglement: d.modeReglement || gcParametres.modeReglement,
      iban: d.iban || d.emetteur?.iban || gcParametres.iban,
      bic: d.bic || d.emetteur?.bic || gcParametres.bic,
      bonCommandeObligatoire: Boolean(d.bonCommandeObligatoire ?? gcParametres.bonCommandeObligatoire),
    });
    setEditDevisIdx(idx);
  };

  const saveEditDevis = () => {
    if (editDevisIdx == null) return;
    const d = bundle.devis[editDevisIdx];
    if (!d || d.statut !== 'Brouillon') return;
    const lignes = editDevisLignes
      .map((l) => {
        const art = l.articleIdx >= 0 ? bundle.articles[l.articleIdx] : null;
        return {
          designation: l.designation || '',
          quantite: l.quantite || 1,
          prixUnitaireHT: parseFloat(l.prixUnitaireHT) || 0,
          tauxTVA: parseFloat(l.tauxTVA) || 20,
          articleRef: art?.reference || undefined,
          unite: art?.unite || l.unite || 'u',
        };
      })
      .filter((l) => l.quantite > 0 && l.prixUnitaireHT > 0);
    const meta = metaFromForm(editDevisMeta);
    const vMeta = validerMetaCommercial(meta);
    if (!vMeta.ok) {
      toast.error(vMeta.message);
      return;
    }
    const updated = recalcDocMontants(
      enrichirDocumentCommercial({
        doc: { ...d, lignes },
        type: 'devis',
        codeExercice: codeExo,
        emetteur: d.emetteur || emetteur,
        client:
          d.client ||
          buildClientFromEtablissement({
            denomination: d.clientDenomination,
            siret: d.clientSiret,
          }),
        meta,
      }),
    );
    patchDevis(editDevisIdx, updated);
    toast.success('Devis mis à jour.');
    setEditDevisIdx(null);
  };

  const transformerEnFacture = (idx) => {
    const d = bundle.devis[idx];
    if (!d || d.statut !== 'Validé') return;
    const client = { siret: d.clientSiret, denomination: d.clientDenomination };
    const v = validateEmetteurEtClient(client);
    if (!v.ok) {
      toast.error(v.message);
      return;
    }
    const num = `FAC-${String(bundle.numeros.facture).padStart(4, '0')}`;
    const facture = recalcDocMontants(
      enrichirDocumentCommercial({
        doc: {
          numero: num,
          emetteurSource: 'Société',
          devisNumero: d.numero,
          statut: 'Brouillon',
          lignes: JSON.parse(JSON.stringify(d.lignes || [])),
          montantHT: d.montantHT,
          montantTVA: d.montantTVA,
          montantTTC: d.montantTTC,
          dateFacture: new Date().toISOString().split('T')[0],
          cycleCommercial: defaultCycleCommercial(),
          objet: d.objet,
          referenceCommande: d.referenceCommande,
          conditionsPaiement: d.conditionsPaiement,
          mentionsLegales: d.mentionsLegales,
          delaiPaiementJours: d.delaiPaiementJours,
          modeReglement: d.modeReglement,
          iban: d.iban,
          bic: d.bic,
          bonCommandeObligatoire: d.bonCommandeObligatoire,
        },
        type: 'facture',
        codeExercice: codeExo,
        emetteur: d.emetteur || emetteur,
        client:
          d.client ||
          buildClientFromEtablissement({
            denomination: d.clientDenomination,
            siret: d.clientSiret,
          }),
        meta: {
          objet: d.objet,
          referenceCommande: d.referenceCommande,
          delaiPaiementJours: d.delaiPaiementJours,
          conditionsPaiement: d.conditionsPaiement,
          mentionsLegales: d.mentionsLegales,
          modeReglement: d.modeReglement,
          iban: d.iban,
          bic: d.bic,
          bonCommandeObligatoire: d.bonCommandeObligatoire,
        },
      }),
    );
    const numeros = incNumero(codeExo, 'facture', bundle.numeros);
    persist(bundle.articles, bundle.devis, [...bundle.factures, facture], bundle.avoirs, numeros);
    toast.success(`Facture ${num} créée — validez le document pour la suite du cycle (envoi, paiements).`);
  };

  const patchFacture = (idx, patch) => {
    const next = bundle.factures.map((f, j) => (j === idx ? { ...f, ...patch } : f));
    persist(bundle.articles, bundle.devis, next, bundle.avoirs);
  };

  const validerFacture = (idx) => {
    const f = bundle.factures[idx];
    if (!f || f.statut !== 'Brouillon') return;
    const vMeta = validerMetaCommercial({
      referenceCommande: f.referenceCommande,
      bonCommandeObligatoire: f.bonCommandeObligatoire,
      modeReglement: f.modeReglement,
      iban: f.iban || f.emetteur?.iban,
    });
    if (!vMeta.ok) {
      toast.error(vMeta.message);
      return;
    }
    patchFacture(idx, { statut: 'Validée' });
    toast.success(`Facture ${f.numero} validée.`);
  };

  const transmettreDevis = async (idx) => {
    const d = bundle.devis[idx];
    if (!d || d.statut !== 'Brouillon') return;
    const transmisLe = new Date().toISOString().split('T')[0];
    try {
      const { documentId, updated } = await archiverPieceCommercialeGed({
        type: 'devis',
        doc: { ...d, statut: 'Transmis', transmisLe },
        titre: `Devis ${d.numero}`,
        extraLines: [`Transmis le ${transmisLe}`],
      });
      patchDevis(idx, {
        statut: 'Transmis',
        transmisLe,
        gedDocumentId: documentId,
        gedArchiveAt: new Date().toISOString(),
      });
      toast.success(
        updated
          ? `Devis transmis — document GED mis à jour (Ventes › Devis).`
          : `Devis transmis et archivé en GED (Ventes › Devis).`,
      );
    } catch (e) {
      toast.error(e?.message || 'Archivage GED impossible — le devis n’a pas été marqué transmis.');
    }
  };

  const marquerFactureEnvoyee = async (idx) => {
    const f = bundle.factures[idx];
    if (!f || f.statut !== 'Validée') {
      toast.info('Validez d’abord la facture (« Valider document ») avant de marquer l’envoi.');
      return;
    }
    const cycle = mergeCycleCommercial(f);
    if (
      !cycle.envoyeLe &&
      !(await hubConfirm({
        title: 'Date d’envoi',
        body: 'Indiquer la date du jour comme date d’envoi au client ? Le document sera archivé en GED.',
        confirmLabel: 'Utiliser la date du jour',
      }))
    ) {
      return;
    }
    const envoyeLe = cycle.envoyeLe || new Date().toISOString().split('T')[0];
    const canal = cycle.canalEnvoi || 'email';
    try {
      const { documentId, updated } = await archiverPieceCommercialeGed({
        type: 'facture',
        doc: { ...f, statut: 'Envoyée', cycleCommercial: { ...cycle, envoyeLe, canalEnvoi: canal } },
        titre: `Facture ${f.numero}`,
        extraLines: [`Envoyée le ${envoyeLe}`, `Canal : ${canal}`],
      });
      patchFacture(idx, {
        statut: 'Envoyée',
        cycleCommercial: { ...cycle, envoyeLe, canalEnvoi: canal },
        gedDocumentId: documentId,
        gedArchiveAt: new Date().toISOString(),
      });
      toast.success(
        updated
          ? `Facture envoyée — document GED mis à jour (Ventes › Factures clients).`
          : `Facture envoyée et archivée en GED (Ventes › Factures clients).`,
      );
    } catch (e) {
      toast.error(e?.message || 'Archivage GED impossible — la facture reste validée (non envoyée).');
    }
  };

  const patchFactureCycleSilent = (idx, partial) => {
    const f = bundle.factures[idx];
    if (!f) return;
    const cycle = { ...mergeCycleCommercial(f), ...partial };
    patchFacture(idx, { cycleCommercial: cycle });
  };

  const creerAvoir = async (factureIdx, type, montantPartiel) => {
    const f = bundle.factures[factureIdx];
    if (!f || !factureOperational(f)) {
      toast.error('La facture doit être validée ou envoyée pour émettre un avoir.');
      return;
    }
    const client = { siret: f.clientSiret, denomination: f.clientDenomination };
    const v = validateEmetteurEtClient(client);
    if (!v.ok) {
      toast.error(v.message);
      return;
    }
    let mt = parseFloat(f.montantTTC) || 0;
    if (type === 'partiel') {
      mt = parseFloat(montantPartiel) || 0;
      if (mt <= 0 || mt > (parseFloat(f.montantTTC) || 0)) {
        toast.error('Montant avoir invalide.');
        return;
      }
    }
    const num = `AVO-${String(bundle.numeros.avoir).padStart(4, '0')}`;
    const avoir = enrichirDocumentCommercial({
      doc: {
        numero: num,
        emetteurSource: 'Société',
        factureNumero: f.numero,
        factureId: factureIdx,
        type,
        montantTTC: mt,
        montantHT: type === 'total' ? f.montantHT : undefined,
        montantTVA: type === 'total' ? f.montantTVA : undefined,
        dateAvoir: new Date().toISOString().split('T')[0],
      },
      type: 'avoir',
      codeExercice: codeExo,
      emetteur: f.emetteur || emetteur,
      client:
        f.client ||
        buildClientFromEtablissement({
          denomination: f.clientDenomination,
          siret: f.clientSiret,
        }),
      meta: {
        objet: `Avoir ${type} — facture ${f.numero}`,
        conditionsPaiement: f.conditionsPaiement,
        mentionsLegales: f.mentionsLegales,
      },
    });
    try {
      const { documentId, updated } = await archiverPieceCommercialeGed({
        type: 'avoir',
        doc: avoir,
        titre: `Avoir ${num}`,
        extraLines: [
          `Émis le ${avoir.dateAvoir}`,
          `Type : ${type === 'partiel' ? 'partiel' : 'total'}`,
        ],
      });
      const avoirGed = {
        ...avoir,
        statut: 'Émis',
        gedDocumentId: documentId,
        gedArchiveAt: new Date().toISOString(),
      };
      const numeros = incNumero(codeExo, 'avoir', bundle.numeros);
      persist(bundle.articles, bundle.devis, bundle.factures, [...bundle.avoirs, avoirGed], numeros);
      toast.success(
        updated
          ? `Avoir ${num} créé — document GED mis à jour.`
          : `Avoir ${num} créé et archivé en GED (Ventes › Avoirs clients).`,
      );
      setAvoirModal(null);
    } catch (e) {
      toast.error(e?.message || 'Archivage GED impossible — l’avoir n’a pas été enregistré.');
    }
  };

  const selectedFacture = facturePanelIdx != null ? bundle.factures[facturePanelIdx] : null;
  const cycleSel = selectedFacture ? mergeCycleCommercial(selectedFacture) : defaultCycleCommercial();

  return (
    <div className="native-view-modern" style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={S.headerIcon} aria-hidden>
            📑
          </div>
          <div>
            <h1 style={NV.headerTitle}>Gestion commerciale</h1>
            <p style={NV.headerSub}>
              Cycle complet sur l&apos;exercice actif : <strong>devis</strong> → validation → <strong>facture</strong> → validation interne →{' '}
              <strong>envoi</strong> → suivi <strong>acompte / solde</strong> (clôture ou déclôturation) → <strong>avoirs</strong>. Données stockées localement
              (compatibles avec le module historique).
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('etablissements'))}>
            Siège &amp; établissements
          </button>
          <button type="button" style={S.btnOutline} onClick={() => navigate(getDashboardModuleHref('juridique'))}>
            Juridique
          </button>
          <button type="button" style={S.btnPrimary} onClick={reload}>
            Actualiser
          </button>
        </div>
      </header>

      {!activeId && (
        <div style={NV.banner}>Sélectionnez un exercice actif pour accéder au cycle commercial.</div>
      )}

      {activeId && (
        <>
          <div style={{ marginBottom: 14, fontSize: 13, color: 'var(--nv-muted)' }}>
            Exercice : <strong>{activeEx?.codeExercice || activeEx?.id || codeExo}</strong>
            {activeEx?.dateDebut && activeEx?.dateFin ? (
              <>
                {' '}
                · {activeEx.dateDebut} → {activeEx.dateFin}
              </>
            ) : null}
            {' · '}
            Juridique société :{' '}
            <strong style={{ color: jurEtEtabs.jurPct === 100 ? '#059669' : '#d97706' }}>{jurEtEtabs.jurPct} %</strong>
          </div>

          <div style={S.kpiGrid}>
            <div style={S.kpi}>
              <div style={{ fontSize: 12, color: 'var(--nv-muted)' }}>Articles</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{bundle.articles.length}</div>
            </div>
            <div style={S.kpi}>
              <div style={{ fontSize: 12, color: 'var(--nv-muted)' }}>Devis</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{bundle.devis.length}</div>
              <div style={{ fontSize: 12 }}>{formatMoney(montants.devis)} TTC</div>
              <div style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 6 }}>Prochain DEV-{String(bundle.numeros.devis).padStart(4, '0')}</div>
            </div>
            <div style={S.kpi}>
              <div style={{ fontSize: 12, color: 'var(--nv-muted)' }}>Factures</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{bundle.factures.length}</div>
              <div style={{ fontSize: 12 }}>{formatMoney(montants.factures)} TTC</div>
            </div>
            <div style={S.kpi}>
              <div style={{ fontSize: 12, color: 'var(--nv-muted)' }}>Avoirs</div>
              <div style={{ fontSize: 22, fontWeight: 800 }}>{bundle.avoirs.length}</div>
              <div style={{ fontSize: 12 }}>{formatMoney(montants.avoirs)} TTC</div>
            </div>
          </div>

          <nav style={S.tabs} aria-label="Sections gestion commerciale">
            {TAB_IDS.map((id) => (
              <button key={id} type="button" style={S.tab(tab === id)} onClick={() => setTab(id)}>
                {id === 'processus'
                  ? 'Processus'
                  : id === 'parametres'
                    ? 'Paramètres'
                    : id === 'siret'
                      ? 'Clients & SIRET'
                      : id.charAt(0).toUpperCase() + id.slice(1)}
              </button>
            ))}
          </nav>

          {tab === 'processus' && (
            <section style={{ ...NV.card, padding: 20, marginBottom: 24 }}>
              <h2 style={{ ...S.sectionTitle, marginTop: 0 }}>Parcours recommandé</h2>
              <ol style={{ margin: 0, paddingLeft: 22, lineHeight: 1.75, fontSize: 14, color: '#334155' }}>
                <li>
                  <strong>Articles</strong> — créez ou importez vos lignes de vente (référence, PU HT, TVA).
                </li>
                <li>
                  <strong>Devis</strong> — client issu des établissements (hors siège), lignes, statuts <em>Brouillon → Transmis → Validé</em>. À la transmission, le devis est archivé en <strong>GED</strong> (Ventes › Devis).
                </li>
                <li>
                  <strong>Facture</strong> — depuis un devis validé ; la facture naît en <em>Brouillon</em>, puis <strong>Valider le document</strong>,{' '}
                  <strong>Marquer envoyée</strong> (archivage GED Ventes › Factures), saisir <strong>acompte / solde</strong> et clôturer ou déclôturer les encaissements.
                </li>
                <li>
                  <strong>Avoir</strong> — total ou partiel sur facture validée ou envoyée ; statut <em>Émis</em> (archivage GED Ventes › Avoirs).
                </li>
              </ol>
              <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button type="button" style={S.btnOutline} onClick={() => setTab('parametres')}>
                  Paramètres (IBAN, BC…)
                </button>
                <button type="button" style={S.btnPrimary} onClick={() => setTab('articles')}>
                  Gérer les articles
                </button>
                <button type="button" style={S.btnOutline} onClick={openNouveauDevis}>
                  Nouveau devis
                </button>
                <button type="button" style={S.btnOutline} onClick={() => setTab('factures')}>
                  Voir les factures &amp; paiements
                </button>
              </div>
            </section>
          )}

          {tab === 'parametres' && (
            <section style={{ ...NV.card, padding: 20, marginBottom: 24, maxWidth: 720 }}>
              <h2 style={{ ...S.sectionTitle, marginTop: 0 }}>Paramètres commerciaux (exercice)</h2>
              <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
                Valeurs par défaut pour les nouveaux devis : mode de règlement, coordonnées bancaires et obligation du bon de
                commande client. Elles sont reprises sur les factures issues des devis.
              </p>
              <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Mode de règlement par défaut</label>
              <select
                style={{ width: '100%', padding: 10, marginBottom: 14 }}
                value={parametresDraft.modeReglement}
                onChange={(e) => setParametresDraft({ ...parametresDraft, modeReglement: e.target.value })}
              >
                {GC_MODES_REGLEMENT.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>IBAN société (encaissement)</label>
              <input
                style={{ width: '100%', padding: 10, marginBottom: 14, fontFamily: 'ui-monospace, monospace' }}
                value={parametresDraft.iban}
                onChange={(e) => setParametresDraft({ ...parametresDraft, iban: e.target.value })}
                placeholder="FR76…"
                autoComplete="off"
              />
              <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>BIC / SWIFT</label>
              <input
                style={{ width: '100%', padding: 10, marginBottom: 14, fontFamily: 'ui-monospace, monospace' }}
                value={parametresDraft.bic}
                onChange={(e) => setParametresDraft({ ...parametresDraft, bic: e.target.value })}
                autoComplete="off"
              />
              <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                <input
                  type="checkbox"
                  checked={parametresDraft.bonCommandeObligatoire}
                  onChange={(e) =>
                    setParametresDraft({ ...parametresDraft, bonCommandeObligatoire: e.target.checked })
                  }
                />
                Bon de commande client obligatoire sur chaque devis / facture
              </label>
              <button type="button" style={S.btnPrimary} onClick={saveParametresCommercial}>
                Enregistrer les paramètres
              </button>
            </section>
          )}

          {tab === 'siret' && (
            <section style={{ marginBottom: 24 }}>
              <h2 style={{ ...S.sectionTitle, marginBottom: 12 }}>Émetteur (siège)</h2>
              <div style={{ ...S.tableWrap, marginBottom: 20 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <tbody>
                    <tr>
                      <td style={{ ...S.th, width: 140 }}>Raison sociale</td>
                      <td style={S.td}>{emetteur.denomination || '—'}</td>
                    </tr>
                    <tr>
                      <td style={S.th}>Forme / capital</td>
                      <td style={S.td}>
                        {emetteur.formeJuridique || '—'}
                        {emetteur.capitalSocial !== '' && emetteur.capitalSocial != null
                          ? ` · Capital ${emetteur.capitalSocial} €`
                          : ''}
                      </td>
                    </tr>
                    <tr>
                      <td style={S.th}>SIRET / RCS / TVA</td>
                      <td style={S.td}>
                        {formatSiretDash(emetteur.siret)}
                        {emetteur.numeroRCS ? ` · RCS ${emetteur.numeroRCS}` : ''}
                        {emetteur.numeroTVA ? ` · TVA ${emetteur.numeroTVA}` : ''}
                      </td>
                    </tr>
                    <tr>
                      <td style={S.th}>Adresse siège</td>
                      <td style={S.td}>
                        {[emetteur.adresse, emetteur.codePostal, emetteur.ville].filter(Boolean).join(', ') || '—'}
                      </td>
                    </tr>
                    <tr>
                      <td style={S.th}>Complétude juridique</td>
                      <td style={S.td}>{jurEtEtabs.jurPct} %</td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <h2 style={{ ...S.sectionTitle, marginBottom: 12 }}>Clients potentiels (établissements hors siège)</h2>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>#</th>
                      <th style={S.th}>SIRET</th>
                      <th style={S.th}>Dénomination</th>
                      <th style={S.th}>Adresse</th>
                      <th style={S.th}>Contact</th>
                      <th style={S.th}>Complétude</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientsGc.map((c, i) => (
                      <tr key={c.siret}>
                        <td style={S.td}>{i + 1}</td>
                        <td style={S.td}>{formatSiretDash(c.siret)}</td>
                        <td style={S.td}>{c.denomination}</td>
                        <td style={{ ...S.td, fontSize: 12 }}>
                          {[c.adresse, [c.codePostal, c.ville].filter(Boolean).join(' ')].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td style={{ ...S.td, fontSize: 12 }}>
                          {c.email || '—'}
                          {c.telephone ? ` · ${c.telephone}` : ''}
                        </td>
                        <td style={S.td}>
                          <span style={{ fontWeight: 700, color: c.completude === 100 ? '#059669' : '#d97706' }}>{c.completude} %</span>
                        </td>
                      </tr>
                    ))}
                    {clientsGc.length === 0 && (
                      <tr>
                        <td colSpan={6} style={S.td}>
                          Aucun établissement secondaire avec SIRET distinct du siège — voir Siège &amp; établissements.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'articles' && (
            <section style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                <h2 style={{ ...S.sectionTitle, margin: 0 }}>Articles</h2>
                <button
                  type="button"
                  style={S.btnPrimary}
                  onClick={() =>
                    setArticleModal({
                      mode: 'create',
                      reference: genArticleRef(bundle.articles.map((a) => a.reference)),
                      designation: '',
                      description: '',
                      unite: 'u',
                      prixHT: '0',
                      tauxTVA: '20',
                    })
                  }
                >
                  + Nouvel article
                </button>
              </div>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Réf.</th>
                      <th style={S.th}>Désignation</th>
                      <th style={S.th}>Unité</th>
                      <th style={S.th}>HT</th>
                      <th style={S.th}>TVA</th>
                      <th style={S.th}>TTC</th>
                      <th style={S.th}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.articles.map((a, i) => {
                      const m = articleMontants(a);
                      return (
                        <tr key={a.reference || i}>
                          <td style={S.td}>
                            <code>{a.reference}</code>
                          </td>
                          <td style={S.td}>
                            {a.designation}
                            {a.description ? (
                              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{a.description}</div>
                            ) : null}
                          </td>
                          <td style={S.td}>{a.unite || 'u'}</td>
                          <td style={S.td}>{formatMoney(m.ht)}</td>
                          <td style={S.td}>{m.taux} %</td>
                          <td style={S.td}>{formatMoney(m.ttc)}</td>
                          <td style={S.td}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              <button
                                type="button"
                                style={S.btnSm}
                                onClick={() =>
                                  setArticleModal({
                                    mode: 'edit',
                                    idx: i,
                                    reference: a.reference,
                                    designation: a.designation,
                                    description: a.description || '',
                                    unite: a.unite || 'u',
                                    prixHT: String(m.ht),
                                    tauxTVA: String(m.taux),
                                  })
                                }
                              >
                                Modifier
                              </button>
                              <button type="button" style={{ ...S.btnSm, opacity: articleUsed(a.reference) ? 0.5 : 1 }} disabled={articleUsed(a.reference)} onClick={() => deleteArticle(i)}>
                                Supprimer
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {bundle.articles.length === 0 && (
                      <tr>
                        <td colSpan={6} style={S.td}>
                          Aucun article — créez-en au moins un avant les devis.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'devis' && (
            <section style={{ marginBottom: 24 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
                <h2 style={{ ...S.sectionTitle, margin: 0 }}>Devis</h2>
                <button type="button" style={S.btnPrimary} onClick={openNouveauDevis}>
                  + Nouveau devis
                </button>
              </div>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>N°</th>
                      <th style={S.th}>Date</th>
                      <th style={S.th}>Client</th>
                      <th style={S.th}>Objet</th>
                      <th style={S.th}>TTC</th>
                      <th style={S.th}>Statut</th>
                      <th style={S.th}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.devis
                      .map((d, idx) => ({ d, idx }))
                      .reverse()
                      .map(({ d, idx }) => (
                        <tr key={d.numero}>
                          <td style={S.td}>
                            <strong>{d.numero}</strong>
                          </td>
                          <td style={{ ...S.td, fontSize: 12, whiteSpace: 'nowrap' }}>
                            {formatDateFr(d.dateCreation)}
                            {d.dateValidite ? (
                              <div style={{ color: '#64748b' }}>Val. {formatDateFr(d.dateValidite)}</div>
                            ) : null}
                          </td>
                          <td style={S.td}>{d.clientDenomination}</td>
                          <td style={{ ...S.td, maxWidth: 160, fontSize: 12 }} title={d.objet || ''}>
                            {d.objet || '—'}
                            {d.referenceCommande ? (
                              <div style={{ color: '#64748b', marginTop: 4 }}>BC : {d.referenceCommande}</div>
                            ) : d.bonCommandeObligatoire ? (
                              <div style={{ color: '#d97706', marginTop: 4 }}>BC manquant</div>
                            ) : null}
                            {d.modeReglement ? (
                              <div style={{ color: '#64748b', marginTop: 2, fontSize: 11 }}>
                                {labelModeReglementCommercial(d.modeReglement)}
                              </div>
                            ) : null}
                          </td>
                          <td style={S.td}>{formatMoney(d.montantTTC)}</td>
                          <td style={S.td}>
                            {d.statut}
                            {d.gedDocumentId ? (
                              <span style={{ marginLeft: 6, fontSize: 11, color: '#059669', fontWeight: 700 }} title="Archivé en GED">
                                GED
                              </span>
                            ) : null}
                          </td>
                          <td style={S.td}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {d.statut === 'Brouillon' && (
                                <>
                                  <button type="button" style={S.btnSm} onClick={() => openEditDevis(idx)}>
                                    Modifier lignes
                                  </button>
                                  <button type="button" style={S.btnSuccessSm} onClick={() => transmettreDevis(idx)}>
                                    Transmettre
                                  </button>
                                  <button type="button" style={S.btnSuccessSm} onClick={() => patchDevis(idx, { statut: 'Validé' })}>
                                    Valider
                                  </button>
                                </>
                              )}
                              {d.statut === 'Transmis' && (
                                <button type="button" style={S.btnSuccessSm} onClick={() => patchDevis(idx, { statut: 'Validé' })}>
                                  Valider
                                </button>
                              )}
                              {d.statut === 'Validé' && (
                                <button type="button" style={S.btnSuccessSm} onClick={() => transformerEnFacture(idx)}>
                                  → Facture
                                </button>
                              )}
                              <button type="button" style={S.btnSm} onClick={() => openGcPreview({ titre: `Devis ${d.numero}`, emetteur, doc: d })}>
                                Aperçu
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    {bundle.devis.length === 0 && (
                      <tr>
                        <td colSpan={7} style={S.td}>
                          Aucun devis.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'factures' && (
            <section style={{ marginBottom: 24 }}>
              <h2 style={{ ...S.sectionTitle, marginBottom: 12 }}>Factures &amp; cycle de paiement</h2>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>N°</th>
                      <th style={S.th}>Dates</th>
                      <th style={S.th}>Devis</th>
                      <th style={S.th}>Client</th>
                      <th style={S.th}>Objet</th>
                      <th style={S.th}>TTC</th>
                      <th style={S.th}>Statut</th>
                      <th style={S.th}>Envoi</th>
                      <th style={S.th}>Paiement</th>
                      <th style={S.th}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {bundle.factures
                      .map((f, idx) => ({ f, idx }))
                      .reverse()
                      .map(({ f, idx }) => {
                      const cy = mergeCycleCommercial(f);
                      const paySummary = [
                        cy.acompteCloture ? 'Acompte ✓' : cy.montantAcompte ? 'Acompte saisi' : '',
                        cy.soldeCloture ? 'Solde ✓' : cy.montantSolde ? 'Solde saisi' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ');
                      return (
                        <tr key={f.numero}>
                          <td style={S.td}>
                            <strong>{f.numero}</strong>
                          </td>
                          <td style={{ ...S.td, fontSize: 12, whiteSpace: 'nowrap' }}>
                            {formatDateFr(f.dateFacture)}
                            {f.dateEcheance ? (
                              <div style={{ color: '#64748b' }}>Éch. {formatDateFr(f.dateEcheance)}</div>
                            ) : null}
                          </td>
                          <td style={S.td}>{f.devisNumero || '—'}</td>
                          <td style={S.td}>{f.clientDenomination}</td>
                          <td style={{ ...S.td, maxWidth: 140, fontSize: 12 }} title={f.objet || ''}>
                            {f.objet || '—'}
                          </td>
                          <td style={S.td}>{formatMoney(f.montantTTC)}</td>
                          <td style={S.td}>
                            <GcStatutBadge statut={f.statut} gedDocumentId={f.gedDocumentId} />
                          </td>
                          <td style={S.td}>{cy.envoyeLe ? cy.envoyeLe : '—'}</td>
                          <td style={{ ...S.td, fontSize: 12 }}>{paySummary || '—'}</td>
                          <td style={S.td}>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                              {f.statut === 'Brouillon' && (
                                <button type="button" style={S.btnSuccessSm} onClick={() => validerFacture(idx)}>
                                  Valider document
                                </button>
                              )}
                              {f.statut === 'Validée' && (
                                <button type="button" style={S.btnSm} onClick={() => marquerFactureEnvoyee(idx)}>
                                  Marquer envoyée
                                </button>
                              )}
                              <button type="button" style={S.btnSm} onClick={() => setFacturePanelIdx(idx)}>
                                Cycle paiement
                              </button>
                              <button type="button" style={S.btnSm} onClick={() => openGcPreview({ titre: `Facture ${f.numero}`, emetteur, doc: f })}>
                                Aperçu
                              </button>
                              {factureOperational(f) && (
                                <>
                                  <button type="button" style={S.btnSuccessSm} onClick={() => creerAvoir(idx, 'total')}>
                                    Avoir total
                                  </button>
                                  <button type="button" style={S.btnSm} onClick={() => setAvoirModal({ factureIdx: idx })}>
                                    Avoir partiel
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                    {bundle.factures.length === 0 && (
                      <tr>
                        <td colSpan={10} style={S.td}>
                          Aucune facture — convertissez un devis validé.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {selectedFacture && (
                <div style={{ marginTop: 20, ...NV.card, padding: 18 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
                    <div>
                      <h3 style={{ margin: '0 0 8px', fontSize: 16 }}>Cycle — {selectedFacture.numero}</h3>
                      <p style={{ margin: 0, fontSize: 13, color: '#64748b' }}>
                        Total TTC facture : <strong>{formatMoney(selectedFacture.montantTTC)}</strong>
                      </p>
                    </div>
                    <button type="button" style={S.btnSm} onClick={() => setFacturePanelIdx(null)}>
                      Fermer le panneau
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16, marginTop: 16 }}>
                    <div style={{ padding: 14, borderRadius: 12, border: '1px solid #e2e8f0' }}>
                      <div style={{ fontWeight: 800, marginBottom: 10 }}>Envoi au client</div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Date envoi</label>
                      <input
                        type="date"
                        style={{ width: '100%', padding: 8, marginBottom: 10 }}
                        value={cycleSel.envoyeLe || ''}
                        onChange={(e) => patchFactureCycleSilent(facturePanelIdx, { envoyeLe: e.target.value })}
                      />
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Canal</label>
                      <select
                        style={{ width: '100%', padding: 8 }}
                        value={cycleSel.canalEnvoi || 'email'}
                        onChange={(e) => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, canalEnvoi: e.target.value } })}
                      >
                        <option value="email">E-mail</option>
                        <option value="courrier">Courrier</option>
                        <option value="portail">Portail client</option>
                        <option value="autre">Autre</option>
                      </select>
                      <button type="button" style={{ ...S.btnSuccessSm, marginTop: 10, width: '100%' }} onClick={() => marquerFactureEnvoyee(facturePanelIdx)}>
                        Enregistrer comme envoyée
                      </button>
                    </div>
                    <div style={{ padding: 14, borderRadius: 12, border: '1px solid #fde68a', background: '#fffbeb' }}>
                      <div style={{ fontWeight: 800, marginBottom: 10 }}>Acompte</div>
                      <label style={{ fontSize: 12 }}>Montant TTC</label>
                      <input
                        type="number"
                        step="0.01"
                        style={{ width: '100%', padding: 8, marginBottom: 8 }}
                        value={cycleSel.montantAcompte}
                        onChange={(e) => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, montantAcompte: e.target.value } })}
                      />
                      <label style={{ fontSize: 12 }}>Date encaissement</label>
                      <input
                        type="date"
                        style={{ width: '100%', padding: 8, marginBottom: 8 }}
                        value={cycleSel.dateAcompte || ''}
                        onChange={(e) => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, dateAcompte: e.target.value } })}
                      />
                      <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={cycleSel.acompteCloture}
                          onChange={(e) => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, acompteCloture: e.target.checked } })}
                        />
                        Acompte clôturé
                      </label>
                      <button
                        type="button"
                        style={{ ...S.btnSm, marginTop: 10, width: '100%' }}
                        onClick={() => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, acompteCloture: false } })}
                      >
                        Déclôturer l&apos;acompte
                      </button>
                    </div>
                    <div style={{ padding: 14, borderRadius: 12, border: '1px solid #bbf7d0', background: '#f0fdf4' }}>
                      <div style={{ fontWeight: 800, marginBottom: 10 }}>Solde</div>
                      <label style={{ fontSize: 12 }}>Montant TTC</label>
                      <input
                        type="number"
                        step="0.01"
                        style={{ width: '100%', padding: 8, marginBottom: 8 }}
                        value={cycleSel.montantSolde}
                        onChange={(e) => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, montantSolde: e.target.value } })}
                      />
                      <label style={{ fontSize: 12 }}>Date encaissement</label>
                      <input
                        type="date"
                        style={{ width: '100%', padding: 8, marginBottom: 8 }}
                        value={cycleSel.dateSolde || ''}
                        onChange={(e) => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, dateSolde: e.target.value } })}
                      />
                      <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={cycleSel.soldeCloture}
                          onChange={(e) => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, soldeCloture: e.target.checked } })}
                        />
                        Solde clôturé
                      </label>
                      <button
                        type="button"
                        style={{ ...S.btnSm, marginTop: 10, width: '100%' }}
                        onClick={() => patchFacture(facturePanelIdx, { cycleCommercial: { ...cycleSel, soldeCloture: false } })}
                      >
                        Déclôturer le solde
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {tab === 'avoirs' && (
            <section>
              <h2 style={{ ...S.sectionTitle, marginBottom: 12 }}>Avoirs</h2>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>N°</th>
                      <th style={S.th}>Facture</th>
                      <th style={S.th}>Client</th>
                      <th style={S.th}>Montant TTC</th>
                      <th style={S.th}>Type</th>
                      <th style={S.th}>Statut</th>
                      <th style={S.th}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...bundle.avoirs].reverse().map((a) => (
                      <tr key={a.numero}>
                        <td style={S.td}>
                          <strong>{a.numero}</strong>
                        </td>
                        <td style={S.td}>{a.factureNumero}</td>
                        <td style={S.td}>{a.clientDenomination}</td>
                        <td style={S.td}>{formatMoney(a.montantTTC)}</td>
                        <td style={S.td}>{a.type === 'partiel' ? 'Partiel' : 'Total'}</td>
                        <td style={S.td}>
                          <GcStatutBadge statut={inferAvoirStatut(a)} gedDocumentId={a.gedDocumentId} />
                        </td>
                        <td style={S.td}>
                          <button type="button" style={S.btnSm} onClick={() => openGcPreview({ titre: `Avoir ${a.numero}`, emetteur, doc: a })}>
                            Aperçu
                          </button>
                        </td>
                      </tr>
                    ))}
                    {bundle.avoirs.length === 0 && (
                      <tr>
                        <td colSpan={7} style={S.td}>
                          Aucun avoir — utilisez une facture validée ou envoyée.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}

      {/* Modal Article */}
      {articleModal && (
        <div style={S.modalOverlay} role="presentation" onClick={() => setArticleModal(null)}>
          <div style={S.modal} role="dialog" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: 0 }}>{articleModal.mode === 'edit' ? 'Modifier l’article' : 'Nouvel article'}</h3>
            </div>
            <div style={{ padding: 22 }}>
              <label style={{ fontSize: 12 }}>Référence</label>
              <input style={{ width: '100%', padding: 10, marginBottom: 12 }} value={articleModal.reference} readOnly disabled />
              <label style={{ fontSize: 12 }}>Désignation *</label>
              <input
                style={{ width: '100%', padding: 10, marginBottom: 12 }}
                value={articleModal.designation}
                onChange={(e) => setArticleModal({ ...articleModal, designation: e.target.value })}
              />
              <label style={{ fontSize: 12 }}>Description (facultatif)</label>
              <textarea
                style={{ width: '100%', padding: 10, marginBottom: 12, minHeight: 56 }}
                value={articleModal.description || ''}
                onChange={(e) => setArticleModal({ ...articleModal, description: e.target.value })}
              />
              <label style={{ fontSize: 12 }}>Unité de vente</label>
              <select
                style={{ width: '100%', padding: 10, marginBottom: 12 }}
                value={articleModal.unite || 'u'}
                onChange={(e) => setArticleModal({ ...articleModal, unite: e.target.value })}
              >
                <option value="u">Unité (u)</option>
                <option value="h">Heure (h)</option>
                <option value="j">Jour (j)</option>
                <option value="forfait">Forfait</option>
                <option value="m²">m²</option>
              </select>
              <label style={{ fontSize: 12 }}>Prix unitaire HT</label>
              <input
                type="number"
                step="0.01"
                style={{ width: '100%', padding: 10, marginBottom: 12 }}
                value={articleModal.prixHT}
                onChange={(e) => setArticleModal({ ...articleModal, prixHT: e.target.value })}
              />
              <label style={{ fontSize: 12 }}>TVA %</label>
              <select style={{ width: '100%', padding: 10 }} value={articleModal.tauxTVA} onChange={(e) => setArticleModal({ ...articleModal, tauxTVA: e.target.value })}>
                <option value="20">20 %</option>
                <option value="10">10 %</option>
                <option value="5.5">5,5 %</option>
                <option value="2.1">2,1 %</option>
                <option value="0">0 %</option>
              </select>
            </div>
            <div style={{ padding: '14px 22px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" style={S.btnOutline} onClick={() => setArticleModal(null)}>
                Annuler
              </button>
              <button type="button" style={S.btnPrimary} onClick={saveArticle}>
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Devis création */}
      {devisModalOpen && (
        <div style={S.modalOverlay} role="presentation" onClick={() => setDevisModalOpen(false)}>
          <div style={S.modal} role="dialog" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: 0 }}>Nouveau devis</h3>
            </div>
            <div style={{ padding: 22 }}>
              <label style={{ fontSize: 12 }}>Client</label>
              <select style={{ width: '100%', padding: 10, marginBottom: 16 }} value={devisClientIdx} onChange={(e) => setDevisClientIdx(e.target.value)}>
                {clientsGc.map((c, i) => (
                  <option key={c.siret} value={String(i)}>
                    {c.denomination} ({formatSiretDash(c.siret)}) — {c.completude}%
                  </option>
                ))}
              </select>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12 }}>Objet du devis</label>
                  <input
                    style={{ width: '100%', padding: 10 }}
                    value={devisMeta.objet}
                    onChange={(e) => setDevisMeta({ ...devisMeta, objet: e.target.value })}
                    placeholder="Ex. Prestation conseil T2"
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>
                    Réf. bon de commande client
                    {(devisMeta.bonCommandeObligatoire || gcParametres.bonCommandeObligatoire) ? ' *' : ''}
                  </label>
                  <input
                    style={{ width: '100%', padding: 10 }}
                    value={devisMeta.referenceCommande}
                    onChange={(e) => setDevisMeta({ ...devisMeta, referenceCommande: e.target.value })}
                    placeholder="N° BC client"
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>Validité (jours)</label>
                  <input
                    type="number"
                    min={1}
                    style={{ width: '100%', padding: 10 }}
                    value={devisMeta.validiteJours}
                    onChange={(e) => setDevisMeta({ ...devisMeta, validiteJours: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>Délai paiement facture (jours)</label>
                  <input
                    type="number"
                    min={0}
                    style={{ width: '100%', padding: 10 }}
                    value={devisMeta.delaiPaiementJours}
                    onChange={(e) => setDevisMeta({ ...devisMeta, delaiPaiementJours: e.target.value })}
                  />
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12 }}>Mode de règlement</label>
                  <select
                    style={{ width: '100%', padding: 10 }}
                    value={devisMeta.modeReglement}
                    onChange={(e) => setDevisMeta({ ...devisMeta, modeReglement: e.target.value })}
                  >
                    {GC_MODES_REGLEMENT.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 8, marginTop: 22 }}>
                    <input
                      type="checkbox"
                      checked={devisMeta.bonCommandeObligatoire}
                      onChange={(e) =>
                        setDevisMeta({ ...devisMeta, bonCommandeObligatoire: e.target.checked })
                      }
                    />
                    BC obligatoire (ce devis)
                  </label>
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>IBAN</label>
                  <input
                    style={{ width: '100%', padding: 10, fontFamily: 'ui-monospace, monospace' }}
                    value={devisMeta.iban}
                    onChange={(e) => setDevisMeta({ ...devisMeta, iban: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>BIC</label>
                  <input
                    style={{ width: '100%', padding: 10, fontFamily: 'ui-monospace, monospace' }}
                    value={devisMeta.bic}
                    onChange={(e) => setDevisMeta({ ...devisMeta, bic: e.target.value })}
                  />
                </div>
              </div>
              <label style={{ fontSize: 12 }}>Conditions de paiement</label>
              <input
                style={{ width: '100%', padding: 10, marginBottom: 12 }}
                value={devisMeta.conditionsPaiement}
                onChange={(e) => setDevisMeta({ ...devisMeta, conditionsPaiement: e.target.value })}
              />
              <label style={{ fontSize: 12 }}>Mentions légales</label>
              <textarea
                style={{ width: '100%', padding: 10, marginBottom: 16, minHeight: 48 }}
                value={devisMeta.mentionsLegales}
                onChange={(e) => setDevisMeta({ ...devisMeta, mentionsLegales: e.target.value })}
              />
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Lignes</div>
              {devisLignes.map((l, li) => (
                <div key={li} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, marginBottom: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px 80px', gap: 8 }}>
                    <select
                      style={{ padding: 8 }}
                      value={l.articleIdx}
                      onChange={(e) => {
                        const ai = parseInt(e.target.value, 10);
                        const art = bundle.articles[ai];
                        const m = art ? articleMontants(art) : { ht: 0, taux: 20 };
                        const next = [...devisLignes];
                        next[li] = {
                          ...next[li],
                          articleIdx: ai,
                          designation: art?.designation || next[li].designation,
                          prixUnitaireHT: m.ht,
                          tauxTVA: m.taux,
                          unite: art?.unite || 'u',
                        };
                        setDevisLignes(next);
                      }}
                    >
                      <option value={-1}>Libre</option>
                      {bundle.articles.map((a, ai) => (
                        <option key={a.reference} value={ai}>
                          {a.reference}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      placeholder="Qté"
                      style={{ padding: 8 }}
                      value={l.quantite}
                      onChange={(e) => {
                        const next = [...devisLignes];
                        next[li] = { ...next[li], quantite: e.target.value };
                        setDevisLignes(next);
                      }}
                    />
                    <input
                      type="number"
                      step="0.01"
                      placeholder="PU HT"
                      style={{ padding: 8 }}
                      value={l.prixUnitaireHT}
                      onChange={(e) => {
                        const next = [...devisLignes];
                        next[li] = { ...next[li], prixUnitaireHT: e.target.value };
                        setDevisLignes(next);
                      }}
                    />
                    <input
                      type="number"
                      placeholder="TVA"
                      style={{ padding: 8 }}
                      value={l.tauxTVA}
                      onChange={(e) => {
                        const next = [...devisLignes];
                        next[li] = { ...next[li], tauxTVA: e.target.value };
                        setDevisLignes(next);
                      }}
                    />
                  </div>
                  <input
                    placeholder="Désignation ligne"
                    style={{ width: '100%', padding: 8, marginTop: 8 }}
                    value={l.designation}
                    onChange={(e) => {
                      const next = [...devisLignes];
                      next[li] = { ...next[li], designation: e.target.value };
                      setDevisLignes(next);
                    }}
                  />
                  {devisLignes.length > 1 && (
                    <button type="button" style={{ ...S.btnSm, marginTop: 8 }} onClick={() => setDevisLignes(devisLignes.filter((_, j) => j !== li))}>
                      Supprimer ligne
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                style={S.btnOutline}
                onClick={() =>
                  setDevisLignes([
                    ...devisLignes,
                    {
                      articleIdx: bundle.articles.length ? 0 : -1,
                      designation: bundle.articles[0]?.designation || '',
                      quantite: 1,
                      prixUnitaireHT: bundle.articles[0] ? articleMontants(bundle.articles[0]).ht : 0,
                      tauxTVA: bundle.articles[0]?.tauxTVA ?? 20,
                    },
                  ])
                }
              >
                + Ligne
              </button>
            </div>
            <div style={{ padding: '14px 22px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" style={S.btnOutline} onClick={() => setDevisModalOpen(false)}>
                Annuler
              </button>
              <button type="button" style={S.btnPrimary} onClick={createDevis}>
                Créer le devis
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal édition devis */}
      {editDevisIdx != null && (
        <div style={S.modalOverlay} role="presentation" onClick={() => setEditDevisIdx(null)}>
          <div style={S.modal} role="dialog" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: 0 }}>Modifier le devis {bundle.devis[editDevisIdx]?.numero}</h3>
            </div>
            <div style={{ padding: 22 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                <div>
                  <label style={{ fontSize: 12 }}>Objet</label>
                  <input
                    style={{ width: '100%', padding: 10 }}
                    value={editDevisMeta.objet}
                    onChange={(e) => setEditDevisMeta({ ...editDevisMeta, objet: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>
                    Réf. bon de commande
                    {editDevisMeta.bonCommandeObligatoire ? ' *' : ''}
                  </label>
                  <input
                    style={{ width: '100%', padding: 10 }}
                    value={editDevisMeta.referenceCommande}
                    onChange={(e) => setEditDevisMeta({ ...editDevisMeta, referenceCommande: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>Mode de règlement</label>
                  <select
                    style={{ width: '100%', padding: 10 }}
                    value={editDevisMeta.modeReglement}
                    onChange={(e) => setEditDevisMeta({ ...editDevisMeta, modeReglement: e.target.value })}
                  >
                    {GC_MODES_REGLEMENT.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>IBAN</label>
                  <input
                    style={{ width: '100%', padding: 10, fontFamily: 'ui-monospace, monospace' }}
                    value={editDevisMeta.iban}
                    onChange={(e) => setEditDevisMeta({ ...editDevisMeta, iban: e.target.value })}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12 }}>BIC</label>
                  <input
                    style={{ width: '100%', padding: 10, fontFamily: 'ui-monospace, monospace' }}
                    value={editDevisMeta.bic}
                    onChange={(e) => setEditDevisMeta({ ...editDevisMeta, bic: e.target.value })}
                  />
                </div>
              </div>
              <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <input
                  type="checkbox"
                  checked={editDevisMeta.bonCommandeObligatoire}
                  onChange={(e) =>
                    setEditDevisMeta({ ...editDevisMeta, bonCommandeObligatoire: e.target.checked })
                  }
                />
                Bon de commande obligatoire
              </label>
              <label style={{ fontSize: 12 }}>Conditions de paiement</label>
              <input
                style={{ width: '100%', padding: 10, marginBottom: 12 }}
                value={editDevisMeta.conditionsPaiement}
                onChange={(e) => setEditDevisMeta({ ...editDevisMeta, conditionsPaiement: e.target.value })}
              />
              <div style={{ fontWeight: 700, marginBottom: 8 }}>Lignes</div>
              {editDevisLignes.map((l, li) => (
                <div key={li} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 12, marginBottom: 10 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 80px 100px 80px', gap: 8 }}>
                    <select
                      style={{ padding: 8 }}
                      value={l.articleIdx}
                      onChange={(e) => {
                        const ai = parseInt(e.target.value, 10);
                        const art = bundle.articles[ai];
                        const m = art ? articleMontants(art) : { ht: 0, taux: 20 };
                        const next = [...editDevisLignes];
                        next[li] = {
                          ...next[li],
                          articleIdx: ai,
                          designation: art?.designation || next[li].designation,
                          prixUnitaireHT: m.ht,
                          tauxTVA: m.taux,
                        };
                        setEditDevisLignes(next);
                      }}
                    >
                      <option value={-1}>Libre</option>
                      {bundle.articles.map((a, ai) => (
                        <option key={a.reference} value={ai}>
                          {a.reference}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      style={{ padding: 8 }}
                      value={l.quantite}
                      onChange={(e) => {
                        const next = [...editDevisLignes];
                        next[li] = { ...next[li], quantite: e.target.value };
                        setEditDevisLignes(next);
                      }}
                    />
                    <input
                      type="number"
                      step="0.01"
                      style={{ padding: 8 }}
                      value={l.prixUnitaireHT}
                      onChange={(e) => {
                        const next = [...editDevisLignes];
                        next[li] = { ...next[li], prixUnitaireHT: e.target.value };
                        setEditDevisLignes(next);
                      }}
                    />
                    <input
                      type="number"
                      style={{ padding: 8 }}
                      value={l.tauxTVA}
                      onChange={(e) => {
                        const next = [...editDevisLignes];
                        next[li] = { ...next[li], tauxTVA: e.target.value };
                        setEditDevisLignes(next);
                      }}
                    />
                  </div>
                  <input
                    style={{ width: '100%', padding: 8, marginTop: 8 }}
                    value={l.designation}
                    onChange={(e) => {
                      const next = [...editDevisLignes];
                      next[li] = { ...next[li], designation: e.target.value };
                      setEditDevisLignes(next);
                    }}
                  />
                  {editDevisLignes.length > 1 && (
                    <button type="button" style={{ ...S.btnSm, marginTop: 8 }} onClick={() => setEditDevisLignes(editDevisLignes.filter((_, j) => j !== li))}>
                      Supprimer ligne
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                style={S.btnOutline}
                onClick={() =>
                  setEditDevisLignes([
                    ...editDevisLignes,
                    {
                      articleIdx: bundle.articles.length ? 0 : -1,
                      designation: bundle.articles[0]?.designation || '',
                      quantite: 1,
                      prixUnitaireHT: bundle.articles[0] ? articleMontants(bundle.articles[0]).ht : 0,
                      tauxTVA: bundle.articles[0]?.tauxTVA ?? 20,
                    },
                  ])
                }
              >
                + Ligne
              </button>
            </div>
            <div style={{ padding: '14px 22px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" style={S.btnOutline} onClick={() => setEditDevisIdx(null)}>
                Annuler
              </button>
              <button type="button" style={S.btnPrimary} onClick={saveEditDevis}>
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal avoir partiel */}
      {avoirModal && (
        <div style={S.modalOverlay} role="presentation" onClick={() => setAvoirModal(null)}>
          <div style={{ ...S.modal, maxWidth: 420 }} role="dialog" onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: '18px 22px', borderBottom: '1px solid #e2e8f0' }}>
              <h3 style={{ margin: 0 }}>Avoir partiel</h3>
            </div>
            <div style={{ padding: 22 }}>
              <AvoirPartielBody
                maxTtc={bundle.factures[avoirModal.factureIdx]?.montantTTC}
                onConfirm={(mt) => creerAvoir(avoirModal.factureIdx, 'partiel', mt)}
                onCancel={() => setAvoirModal(null)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AvoirPartielBody({ maxTtc, onConfirm, onCancel }) {
  const [val, setVal] = useState(String(maxTtc || ''));
  return (
    <>
      <label style={{ fontSize: 12 }}>Montant TTC (max {formatMoney(maxTtc)})</label>
      <input type="number" step="0.01" style={{ width: '100%', padding: 10, marginBottom: 16 }} value={val} onChange={(e) => setVal(e.target.value)} />
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button type="button" style={S.btnOutline} onClick={onCancel}>
          Annuler
        </button>
        <button type="button" style={S.btnPrimary} onClick={() => onConfirm(val)}>
          Créer l&apos;avoir
        </button>
      </div>
    </>
  );
}
