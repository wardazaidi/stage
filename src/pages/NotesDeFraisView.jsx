import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceJuridiqueHub,
  readExerciceNotesDeFraisHub,
  persistExerciceJuridiqueNotesDeFraisHub,
} from '../lib/storageKeys';
import { buildEmetteurFromJuridique } from '../lib/gestionCommerciale/gestionCommercialeDoc.js';
import { syncNdfDocumentToGed } from '../lib/ged/gedAchatsFraisGedSync.js';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import {
  recalcNdfDocumentTotals,
  mergeNdfCycleCommercial,
  defaultNdfCycleCommercial,
  defaultModalitesPaiement,
  mergeModalitesPaiement,
  buildModalitesPayload,
  ndfDocumentOperational,
} from '../lib/ndfHubDocument.js';

const TABS = [
  { id: 'synthese', label: 'Synthèse & mois' },
  { id: 'nouveau', label: 'Nouvelle ligne' },
  { id: 'historique', label: 'Historique' },
  { id: 'modalites', label: 'Règlement & cycle' },
  { id: 'export', label: 'Export' },
  { id: 'regles', label: 'Règles & aide' },
];

/** Catégories regroupées (optgroup) : couvre les types de frais courants en entreprise (hors IK). */
const CATEGORY_GROUPS = [
  {
    label: 'Repas, hébergement & accueil',
    options: [
      { id: 'restauration', label: 'Repas / restaurant professionnel' },
      { id: 'invitation_client', label: 'Invitation client (représentation)' },
      { id: 'hebergement', label: 'Hébergement (hôtel, nuitée)' },
      { id: 'collation_seminaire', label: 'Collation, pause, petit-déj. réunion' },
    ],
  },
  {
    label: 'Déplacements & transports (hors barème IK)',
    options: [
      { id: 'transport_train', label: 'Train, RER, tram' },
      { id: 'transport_avion', label: 'Avion' },
      { id: 'transport_taxi_vtc', label: 'Taxi, VTC, covoiturage pro' },
      { id: 'transport_bus_metro', label: 'Bus, car, métro' },
      { id: 'parking_peage_carburant', label: 'Parking, péage, carburant (hors IK)' },
      { id: 'location_vehicule', label: 'Location de véhicule courte durée' },
      { id: 'deplacement', label: 'Autre déplacement / forfait non IK' },
    ],
  },
  {
    label: 'Fournitures, bureau & envoi',
    options: [
      { id: 'fournitures', label: 'Fournitures de bureau' },
      { id: 'impression_poste', label: 'Impression, affranchissement, colis' },
      { id: 'petit_equipement', label: 'Petit équipement / consommables' },
    ],
  },
  {
    label: 'Numérique, télécom & logiciels',
    options: [
      { id: 'telecom', label: 'Téléphonie, internet, fibre / mobile pro' },
      { id: 'logiciel_saas', label: 'Logiciels, SaaS, licences cloud' },
      { id: 'hebergement_web', label: 'Hébergement web, nom de domaine, API' },
    ],
  },
  {
    label: 'Marketing, prospection & événements',
    options: [
      { id: 'publicite', label: 'Publicité, annonces, réseaux sociaux' },
      { id: 'salon_congres', label: 'Salon, congrès, stand' },
      { id: 'cadeaux_clients', label: 'Cadeaux clients / prospects (dans limites)' },
    ],
  },
  {
    label: 'Honoraires, conseils & prestations intellectuelles',
    options: [
      { id: 'honoraires_conseil', label: 'Honoraires (avocat, conseil, expert)' },
      { id: 'expert_comptable', label: 'Expert-comptable, commissariat' },
      { id: 'etudes_traduction', label: 'Études, traduction, veille' },
    ],
  },
  {
    label: 'Assurances, adhésions & banque',
    options: [
      { id: 'assurance_pro', label: 'Assurances professionnelles (RC, multirisque…)' },
      { id: 'cotisation_ordre', label: 'Cotisations, syndicats, ordres professionnels' },
      { id: 'frais_bancaires', label: 'Frais bancaires, commissions, carte pro' },
    ],
  },
  {
    label: 'Locaux & charges',
    options: [
      { id: 'loyer', label: 'Loyer, bail professionnel' },
      { id: 'charges_locatives', label: 'Charges locatives (eau, énergie, TEOM…)' },
      { id: 'entretien_locaux', label: 'Entretien, nettoyage, petits travaux' },
    ],
  },
  {
    label: 'Formation & RH',
    options: [
      { id: 'formation', label: 'Formation professionnelle' },
      { id: 'medecine_travail', label: 'Visite médicale, prévention, SST' },
      { id: 'recrutement', label: 'Frais de recrutement, annonces' },
    ],
  },
  {
    label: 'Achats, production & sous-traitance',
    options: [
      { id: 'achat_marchandises', label: 'Achats marchandises / matières' },
      { id: 'sous_traitance', label: 'Sous-traitance, prestation opérationnelle' },
      { id: 'documentation_brevet', label: 'Documentation technique, brevets' },
    ],
  },
  {
    label: 'Fiscal, administratif & divers',
    options: [
      { id: 'timbres_greffe', label: 'Timbres, greffe, droits d’enregistrement' },
      { id: 'don_mecenat', label: 'Dons, mécénat (dans conditions)' },
      { id: 'autre', label: 'Autre (à préciser dans le libellé)' },
    ],
  },
];

const CATEGORIES = CATEGORY_GROUPS.flatMap((g) => g.options);

const TAUX_TVA_OPTIONS = [
  { value: 0, label: '0 %' },
  { value: 2.1, label: '2,1 %' },
  { value: 5.5, label: '5,5 %' },
  { value: 10, label: '10 %' },
  { value: 20, label: '20 %' },
];

const STATUTS = [
  { id: 'brouillon', label: 'Brouillon' },
  { id: 'soumis', label: 'Soumis / en attente' },
  { id: 'rembourse', label: 'Remboursé' },
];

const BENEFICIAIRES = [
  { id: 'societe', label: 'Charge société' },
  { id: 'dirigeant', label: 'Dirigeant / mandataire' },
  { id: 'collaborateur', label: 'Collaborateur / salarié' },
  { id: 'tiers', label: 'Tiers / invité' },
];

function labelBeneficiaire(id) {
  return BENEFICIAIRES.find((b) => b.id === id)?.label || id;
}

const MODES_REGLEMENT_RBT = [
  { id: 'virement', label: 'Virement bancaire' },
  { id: 'cheque', label: 'Chèque' },
  { id: 'especes', label: 'Espèces' },
  { id: 'titre_interbancaire', label: 'Titres / prélèvement' },
  { id: 'mixte', label: 'Mixte ou fractionné' },
  { id: 'autre', label: 'Autre (préciser)' },
];

function labelModeReglement(id) {
  return MODES_REGLEMENT_RBT.find((m) => m.id === id)?.label || id || '—';
}

const DEVISES = [
  { id: 'EUR', label: 'EUR — Euro' },
  { id: 'CHF', label: 'CHF — Franc suisse' },
  { id: 'USD', label: 'USD — Dollar US' },
  { id: 'GBP', label: 'GBP — Livre sterling' },
  { id: 'XOF', label: 'XOF — Franc CFA (BCEAO)' },
];

/** Prénom / nom / identifiant — session hub (`useAuth().user`). */
function ndfSessionIdentite(u) {
  if (!u?.id) {
    return { nomComplet: '—', prenom: '', nom: '', identifiant: '', id: '', type: '' };
  }
  const prenom = String(u.prenom || '').trim();
  const nom = String(u.nom || '').trim();
  const fromParts = [prenom, nom].filter(Boolean).join(' ');
  const nomComplet = fromParts || String(u.displayName || '').trim() || '—';
  const identifiant =
    String(u.identifiant || '').trim() ||
    String(u.username || '').trim() ||
    String(u.email || '').trim() ||
    '';
  return {
    nomComplet,
    prenom,
    nom,
    identifiant,
    id: String(u.id),
    type: String(u.type || ''),
  };
}

function readRaisonSociale(s) {
  if (!s || typeof s !== 'object') return '';
  return formatDenominationSociale(s.raisonSociale ?? s.raison_sociale ?? '');
}

function CategorySelect({ value, onChange, style, disabled }) {
  return (
    <select style={style} value={value} onChange={onChange} disabled={disabled}>
      {CATEGORY_GROUPS.map((grp) => (
        <optgroup key={grp.label} label={grp.label}>
          {grp.options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

function CategoryFilterSelect({ value, onChange, style }) {
  return (
    <select style={style} value={value} onChange={onChange}>
      <option value="">Toutes les catégories</option>
      {CATEGORY_GROUPS.map((grp) => (
        <optgroup key={grp.label} label={grp.label}>
          {grp.options.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}

const TOAST_EXERCICE_CLOTURE =
  'Cet exercice est clôturé : vous ne pouvez plus ajouter, modifier ni supprimer de lignes de notes de frais. Rouvrez le dossier dans la vue Exercices puis revenez ici.';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function ymdFromExerciceDateField(v) {
  if (v == null) return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const s = String(v).trim();
  if (!s) return '';
  const prefix = s.split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(prefix)) return prefix;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function periodeExercice(meta) {
  if (!meta?.dateDebut || !meta?.dateFin) return null;
  const min = ymdFromExerciceDateField(meta.dateDebut);
  const max = ymdFromExerciceDateField(meta.dateFin);
  if (!min || !max) return null;
  return { min, max };
}

function formatDateFrDepuisYmd(ymd) {
  const raw = String(ymd ?? '').trim().split('T')[0];
  const parts = raw.split('-');
  if (parts.length !== 3) return raw || '—';
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return raw;
  const dt = new Date(y, mo, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== mo || dt.getDate() !== d) return raw;
  return dt.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
}

function formatMoisFrDepuisYm(ym) {
  const raw = String(ym ?? '').trim();
  const parts = raw.split('-');
  if (parts.length < 2) return raw || '—';
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10) - 1;
  if (!Number.isFinite(y) || !Number.isFinite(mo) || mo < 0 || mo > 11) return raw;
  const dt = new Date(y, mo, 1);
  const s = dt.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  if (!s) return raw;
  return s.charAt(0).toLocaleUpperCase('fr-FR') + s.slice(1);
}

function hubExerciceEstCloture(ex) {
  const s = String(ex?.statut ?? '').trim().toLowerCase();
  return s === 'cloture';
}

function monthKey(y, m) {
  return `${y}-${String(m).padStart(2, '0')}`;
}

function currentYmLocal() {
  const d = new Date();
  return monthKey(d.getFullYear(), d.getMonth() + 1);
}

function periodeYmBounds(periode) {
  if (!periode?.min || !periode?.max) return { minYm: '', maxYm: '' };
  const minYm = String(periode.min).trim().split('T')[0].slice(0, 7);
  const maxYm = String(periode.max).trim().split('T')[0].slice(0, 7);
  return { minYm, maxYm };
}

function ymCompare(a, b) {
  if (!a || !b) return 0;
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function clampYmToPeriode(ym, periode) {
  const { minYm, maxYm } = periodeYmBounds(periode);
  if (!minYm || !maxYm) return ym || '';
  const y = ym || currentYmLocal().slice(0, 7);
  if (ymCompare(y, minYm) < 0) return minYm;
  if (ymCompare(y, maxYm) > 0) return maxYm;
  return y;
}

function enumerateMonthsYm(periode) {
  const { minYm, maxYm } = periodeYmBounds(periode);
  if (!minYm || !maxYm || ymCompare(minYm, maxYm) > 0) return [];
  const out = [];
  let y = parseInt(minYm.slice(0, 4), 10);
  let m = parseInt(minYm.slice(5, 7), 10);
  const ey = parseInt(maxYm.slice(0, 4), 10);
  const em = parseInt(maxYm.slice(5, 7), 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(ey) || !Number.isFinite(em)) return [];
  for (;;) {
    out.push(monthKey(y, m));
    if (y === ey && m === em) break;
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function todayYmdLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function clamperDate(dateStr, p) {
  if (!p || !dateStr) return dateStr;
  if (dateStr < p.min) return p.min;
  if (dateStr > p.max) return p.max;
  return dateStr;
}

function roundMoney(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function formatMontantDevise(montant, devise) {
  const d = String(devise || 'EUR').toUpperCase();
  const n = roundMoney(montant);
  if (d === 'EUR') {
    return n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' });
  }
  try {
    return n.toLocaleString('fr-FR', { style: 'currency', currency: d });
  } catch {
    return `${n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${d}`;
  }
}

function computeHtTvaFromTtc(ttc, tauxTva) {
  const t = roundMoney(ttc);
  const rate = Math.max(0, Number(tauxTva) || 0) / 100;
  if (rate <= 0) return { ht: t, tva: 0, ttc: t };
  const ht = roundMoney(t / (1 + rate));
  const tva = roundMoney(t - ht);
  return { ht, tva, ttc: t };
}

function newNdfId() {
  return `ndf_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeLigne(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const ttc = roundMoney(raw.montantTTC ?? raw.montantTtc ?? 0);
  const taux = Number(raw.tauxTva ?? raw.tauxTVA ?? 20);
  const { ht, tva } = computeHtTvaFromTtc(ttc, taux);
  const beneficiaire = String(raw.beneficiaire || 'societe');
  const benOk = BENEFICIAIRES.some((b) => b.id === beneficiaire) ? beneficiaire : 'societe';
  return {
    id: String(raw.id || newNdfId()),
    date: String(raw.date || '').trim().split('T')[0],
    categorie: String(raw.categorie || 'autre'),
    libelle: String(raw.libelle || '').trim(),
    montantHT: raw.montantHT != null ? roundMoney(raw.montantHT) : ht,
    montantTVA: raw.montantTVA != null ? roundMoney(raw.montantTVA) : tva,
    montantTTC: ttc,
    tauxTva: taux,
    statut: String(raw.statut || 'brouillon'),
    beneficiaire: benOk,
    commentaire: String(raw.commentaire || ''),
    numeroPiece: String(raw.numeroPiece ?? raw.numero_piece ?? '').trim(),
    fournisseur: String(raw.fournisseur || '').trim(),
    lieu: String(raw.lieu || '').trim(),
    devise: String(raw.devise || 'EUR')
      .trim()
      .toUpperCase() || 'EUR',
    createdAt: String(raw.createdAt || new Date().toISOString()),
  };
}

function labelCategorie(id) {
  return CATEGORIES.find((c) => c.id === id)?.label || id;
}

function labelStatut(id) {
  return STATUTS.find((s) => s.id === id)?.label || id;
}

/** Sous-titre tableau : fournisseur, n° pièce, lieu. */
function ligneDetailsSousLibelle(l) {
  const parts = [l.fournisseur, l.numeroPiece, l.lieu].map((x) => String(x || '').trim()).filter(Boolean);
  return parts.join(' · ');
}

function ligneYm(l) {
  const d = String(l?.date || '').trim().split('T')[0];
  return d.length >= 7 ? d.slice(0, 7) : '';
}

function toCsvRow(cells) {
  return cells
    .map((c) => {
      const s = String(c ?? '');
      if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
      return s;
    })
    .join(';');
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#6366f1', '#4f46e5'),
  btnPrimary: btnPrimaryGradient('#6366f1', '#4f46e5'),
  tabs: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
    marginBottom: 18,
  },
  tab: (active) => ({
    padding: '10px 16px',
    borderRadius: 12,
    border: active ? '2px solid #6366f1' : '1px solid var(--nv-border-strong)',
    background: active ? 'rgba(99, 102, 241, 0.12)' : 'var(--nv-card-bg, #fff)',
    color: active ? 'var(--nv-ink, #0f172a)' : 'var(--nv-muted)',
    fontWeight: 700,
    fontSize: 12,
    cursor: 'pointer',
  }),
  tableWrap: {
    overflowX: 'auto',
    borderRadius: 12,
    border: '1px solid var(--nv-border)',
    marginTop: 16,
  },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 700,
    background: 'rgba(99, 102, 241, 0.1)',
    borderBottom: '1px solid var(--nv-border)',
  },
  td: {
    padding: '10px 12px',
    fontSize: 13,
    borderBottom: '1px solid rgba(15,23,42,.06)',
    verticalAlign: 'middle',
  },
  inp: {
    padding: '10px 12px',
    borderRadius: 10,
    border: '1px solid var(--nv-border-strong)',
    fontSize: 13,
    width: '100%',
    boxSizing: 'border-box',
  },
  btnSm: {
    padding: '6px 10px',
    fontSize: 12,
    borderRadius: 8,
    cursor: 'pointer',
    fontWeight: 600,
    border: '1px solid var(--nv-border-strong)',
    background: 'var(--nv-card-bg, #fff)',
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

const emptyForm = () => ({
  date: todayYmdLocal(),
  categorie: 'restauration',
  libelle: '',
  montantTTC: '',
  tauxTva: 20,
  statut: 'brouillon',
  beneficiaire: 'societe',
  commentaire: '',
  numeroPiece: '',
  fournisseur: '',
  lieu: '',
  devise: 'EUR',
});

export default function NotesDeFraisView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const socCode = readSocCode(currentSociete);
  const raisonSocialeAffiche = useMemo(() => readRaisonSociale(currentSociete) || '—', [currentSociete]);
  const ndfUserIdentity = useMemo(() => ndfSessionIdentite(user), [user]);

  const [hubExSnapRev, setHubExSnapRev] = useState(0);
  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode, hubExSnapRev]);

  const activeId = hubSnap.activeId;
  const activeEx = useMemo(
    () => hubSnap.exercices?.find((e) => String(e.id) === String(activeId)),
    [hubSnap.exercices, activeId]
  );

  const exerciceActifCloture = useMemo(() => hubExerciceEstCloture(activeEx), [activeEx]);
  const exerciceMeta = useMemo(
    () =>
      activeEx
        ? {
            dateDebut: activeEx.dateDebut,
            dateFin: activeEx.dateFin,
            codeExercice: activeEx.codeExercice,
            id: activeEx.id,
          }
        : null,
    [activeEx?.id, activeEx?.dateDebut, activeEx?.dateFin, activeEx?.codeExercice]
  );
  const periode = useMemo(() => periodeExercice(exerciceMeta), [exerciceMeta]);

  const ndfEmetteur = useMemo(() => {
    if (!user?.id || !socCode || !activeId) {
      return buildEmetteurFromJuridique({ raisonSociale: raisonSocialeAffiche });
    }
    const jur = readExerciceJuridiqueHub(user.id, socCode, activeId);
    if (!jur.success) return buildEmetteurFromJuridique({ raisonSociale: raisonSocialeAffiche });
    return buildEmetteurFromJuridique(jur.core);
  }, [user?.id, socCode, activeId, raisonSocialeAffiche]);

  const [tab, setTab] = useState('synthese');
  const [ndfDocument, setNdfDocument] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [gridYm, setGridYm] = useState(() => currentYmLocal().slice(0, 7));
  const [histFilterStatut, setHistFilterStatut] = useState('');
  const [histFilterCat, setHistFilterCat] = useState('');
  const [form, setForm] = useState(emptyForm);
  const [editId, setEditId] = useState(null);
  const [editDraft, setEditDraft] = useState(null);
  const [modalitesDraft, setModalitesDraft] = useState(() => defaultModalitesPaiement());

  const lignes = useMemo(() => ndfDocument?.lignes ?? [], [ndfDocument]);
  const ndfOperational = useMemo(() => ndfDocumentOperational(ndfDocument), [ndfDocument]);
  const docEnBrouillon = ndfDocument?.statut === 'Brouillon';

  const moisGrilleOptions = useMemo(() => {
    const list = enumerateMonthsYm(periode);
    if (list.length > 0) return list;
    return [currentYmLocal().slice(0, 7)];
  }, [periode]);

  useEffect(() => {
    const list = enumerateMonthsYm(periode);
    const now = currentYmLocal().slice(0, 7);
    if (list.length === 0) {
      setGridYm(now);
      return;
    }
    setGridYm((prev) => {
      const clamped = clampYmToPeriode(prev, periode);
      if (list.includes(clamped)) return clamped;
      if (list.includes(now)) return now;
      return list[0];
    });
  }, [activeId, periode?.min, periode?.max]);

  const ndfCycleAffiche = useMemo(() => mergeNdfCycleCommercial(ndfDocument), [ndfDocument]);

  const reload = useCallback(() => {
    if (!user?.id || !socCode) {
      setNdfDocument(null);
      setModalitesDraft(defaultModalitesPaiement());
      setLoading(false);
      return;
    }
    const snap = getExercicesHubSnapshot(user.id, socCode);
    const exId = snap.activeId;
    if (!exId) {
      setNdfDocument(null);
      setModalitesDraft(defaultModalitesPaiement());
      setLoading(false);
      return;
    }
    setLoading(true);
    const r = readExerciceNotesDeFraisHub(user.id, socCode, exId);
    if (!r.success) {
      toast.error(r.error || 'Lecture notes de frais impossible');
      setNdfDocument(null);
      setModalitesDraft(defaultModalitesPaiement());
      setLoading(false);
      return;
    }
    const nextLines = (r.document?.lignes || []).map(normalizeLigne).filter(Boolean);
    const doc = recalcNdfDocumentTotals({ ...r.document, lignes: nextLines });
    setNdfDocument(doc);
    setModalitesDraft(mergeModalitesPaiement(doc.cycleCommercial?.modalitesPaiement));
    setLoading(false);
  }, [user?.id, socCode]);

  useEffect(() => {
    reload();
  }, [reload]);

  useEffect(() => {
    const sync = () => {
      setHubExSnapRev((n) => n + 1);
      if (user?.id && socCode) reload();
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, sync);
      window.removeEventListener('storage', sync);
    };
  }, [user?.id, socCode, reload]);

  const persistNotesDeFraisHub = useCallback(
    async (inputPartial) => {
      if (!user?.id || !socCode || !activeId) return { success: false };
      if (exerciceActifCloture) {
        toast.error(TOAST_EXERCICE_CLOTURE);
        return { success: false };
      }
      setSaving(true);
      const res = persistExerciceJuridiqueNotesDeFraisHub(user.id, socCode, activeId, inputPartial);
      setSaving(false);
      if (!res.success) {
        toast.error(res.error || 'Enregistrement impossible');
        return res;
      }
      const keys = Object.keys(inputPartial);
      if (keys.includes('document')) {
        toast.success('Note de frais enregistrée');
      } else if (keys.includes('lignes') || Array.isArray(inputPartial)) {
        toast.success('Lignes enregistrées');
      } else {
        toast.success('Enregistré');
      }
      reload();
      return res;
    },
    [user?.id, socCode, activeId, exerciceActifCloture, reload]
  );

  const persistLignes = useCallback(
    async (nextLignes) => {
      if (!ndfDocument) return { success: false };
      return persistNotesDeFraisHub({
        document: recalcNdfDocumentTotals({ ...ndfDocument, lignes: nextLignes }),
      });
    },
    [ndfDocument, persistNotesDeFraisHub]
  );

  const lignesDuMois = useMemo(
    () => lignes.filter((l) => ligneYm(l) === gridYm),
    [lignes, gridYm]
  );

  const totauxMois = useMemo(() => {
    let ht = 0;
    let tva = 0;
    let ttc = 0;
    lignesDuMois.forEach((l) => {
      ht += l.montantHT;
      tva += l.montantTVA;
      ttc += l.montantTTC;
    });
    return { ht: roundMoney(ht), tva: roundMoney(tva), ttc: roundMoney(ttc) };
  }, [lignesDuMois]);

  const totauxParCategorie = useMemo(() => {
    const map = {};
    lignesDuMois.forEach((l) => {
      const k = l.categorie || 'autre';
      if (!map[k]) map[k] = { ttc: 0, n: 0 };
      map[k].ttc += l.montantTTC;
      map[k].n += 1;
    });
    return Object.entries(map)
      .map(([id, v]) => ({ id, ttc: roundMoney(v.ttc), n: v.n, label: labelCategorie(id) }))
      .sort((a, b) => b.ttc - a.ttc);
  }, [lignesDuMois]);

  const historiqueFiltre = useMemo(() => {
    let list = [...lignes];
    if (histFilterStatut) list = list.filter((l) => l.statut === histFilterStatut);
    if (histFilterCat) list = list.filter((l) => l.categorie === histFilterCat);
    list.sort((a, b) => {
      const c = String(b.date).localeCompare(String(a.date));
      if (c !== 0) return c;
      return String(b.createdAt).localeCompare(String(a.createdAt));
    });
    return list;
  }, [lignes, histFilterStatut, histFilterCat]);

  const csvText = useMemo(() => {
    const header = toCsvRow([
      'Date',
      'Mois',
      'Catégorie',
      'Libellé',
      'Fournisseur',
      'N° pièce / réf.',
      'Lieu',
      'Devise',
      'HT',
      'TVA',
      'TTC',
      'Taux TVA %',
      'Statut',
      'Bénéficiaire',
      'Commentaire',
    ]);
    const rows = historiqueFiltre.map((l) =>
      toCsvRow([
        l.date,
        ligneYm(l),
        labelCategorie(l.categorie),
        l.libelle,
        l.fournisseur,
        l.numeroPiece,
        l.lieu,
        l.devise || 'EUR',
        String(l.montantHT).replace('.', ','),
        String(l.montantTVA).replace('.', ','),
        String(l.montantTTC).replace('.', ','),
        String(l.tauxTva),
        labelStatut(l.statut),
        labelBeneficiaire(l.beneficiaire),
        l.commentaire,
      ])
    );
    return [header, ...rows].join('\r\n');
  }, [historiqueFiltre]);

  const handleAdd = async () => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE);
      return;
    }
    if (!ndfDocument || ndfDocument.statut !== 'Brouillon') {
      toast.error('La note n’est pas en brouillon : impossible d’ajouter des lignes.');
      return;
    }
    const ttc = roundMoney(parseFloat(String(form.montantTTC).replace(',', '.')) || 0);
    if (!form.libelle.trim()) {
      toast.error('Indiquez un libellé');
      return;
    }
    if (ttc <= 0) {
      toast.error('Montant TTC invalide');
      return;
    }
    const d = clamperDate(form.date, periode);
    const { ht, tva } = computeHtTvaFromTtc(ttc, form.tauxTva);
    const ligne = normalizeLigne({
      id: newNdfId(),
      date: d,
      categorie: form.categorie,
      libelle: form.libelle.trim(),
      montantHT: ht,
      montantTVA: tva,
      montantTTC: ttc,
      tauxTva: form.tauxTva,
      statut: form.statut,
      beneficiaire: form.beneficiaire,
      commentaire: form.commentaire.trim(),
      numeroPiece: String(form.numeroPiece || '').trim(),
      fournisseur: String(form.fournisseur || '').trim(),
      lieu: String(form.lieu || '').trim(),
      devise: form.devise || 'EUR',
      createdAt: new Date().toISOString(),
    });
    await persistLignes([...lignes, ligne]);
    setForm(emptyForm());
  };

  const handleDelete = async (id) => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE);
      return;
    }
    if (!ndfDocument || ndfDocument.statut !== 'Brouillon') {
      toast.error('La note n’est pas en brouillon : suppression impossible.');
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Supprimer la ligne',
        body: 'Supprimer cette ligne ?',
        danger: true,
      }))
    ) {
      return;
    }
    await persistLignes(lignes.filter((l) => l.id !== id));
    if (editId === id) {
      setEditId(null);
      setEditDraft(null);
    }
  };

  const openEdit = (l) => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE);
      return;
    }
    if (!ndfDocument || ndfDocument.statut !== 'Brouillon') {
      toast.error('La note n’est pas en brouillon : modification des lignes impossible.');
      return;
    }
    setEditId(l.id);
    setEditDraft({
      date: l.date,
      categorie: l.categorie,
      libelle: l.libelle,
      montantTTC: String(l.montantTTC),
      tauxTva: l.tauxTva,
      statut: l.statut,
      beneficiaire: l.beneficiaire,
      commentaire: l.commentaire,
      numeroPiece: l.numeroPiece || '',
      fournisseur: l.fournisseur || '',
      lieu: l.lieu || '',
      devise: l.devise || 'EUR',
    });
    setTab('nouveau');
  };

  const saveEdit = async () => {
    if (!editId || !editDraft) return;
    if (!ndfDocument || ndfDocument.statut !== 'Brouillon') {
      toast.error('La note n’est pas en brouillon : enregistrement impossible.');
      return;
    }
    const ttc = roundMoney(parseFloat(String(editDraft.montantTTC).replace(',', '.')) || 0);
    if (!editDraft.libelle.trim()) {
      toast.error('Indiquez un libellé');
      return;
    }
    if (ttc <= 0) {
      toast.error('Montant TTC invalide');
      return;
    }
    const d = clamperDate(editDraft.date, periode);
    const { ht, tva } = computeHtTvaFromTtc(ttc, editDraft.tauxTva);
    const next = lignes.map((l) => {
      if (l.id !== editId) return l;
      return normalizeLigne({
        ...l,
        date: d,
        categorie: editDraft.categorie,
        libelle: editDraft.libelle.trim(),
        montantHT: ht,
        montantTVA: tva,
        montantTTC: ttc,
        tauxTva: editDraft.tauxTva,
        statut: editDraft.statut,
        beneficiaire: editDraft.beneficiaire,
        commentaire: editDraft.commentaire.trim(),
        numeroPiece: String(editDraft.numeroPiece || '').trim(),
        fournisseur: String(editDraft.fournisseur || '').trim(),
        lieu: String(editDraft.lieu || '').trim(),
        devise: editDraft.devise || 'EUR',
      });
    });
    await persistLignes(next);
    setEditId(null);
    setEditDraft(null);
  };

  const copyCsv = async () => {
    try {
      await navigator.clipboard.writeText(csvText);
      toast.success('Tableau copié dans le presse-papiers (séparateur ;)');
    } catch {
      toast.error('Copie impossible — sélectionnez le texte manuellement');
    }
  };

  const handleValiderDocument = async () => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE);
      return;
    }
    if (!ndfDocument || ndfDocument.statut !== 'Brouillon') return;
    if (lignes.length === 0) {
      toast.error('Ajoutez au moins une ligne avant de valider le document.');
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Valider le document',
        body: 'Valider le document note de frais ? Même principe qu’une facture : après validation vous pourrez suivre la transmission et le remboursement dans l’onglet « Règlement & cycle ».',
        confirmLabel: 'Valider',
      }))
    ) {
      return;
    }
    const next = {
      ...ndfDocument,
      statut: 'Validée',
      dateValidation: new Date().toISOString().split('T')[0],
      valideeParUserId: ndfUserIdentity.id || '',
      valideeParNom: ndfUserIdentity.nomComplet,
    };
    const res = await persistNotesDeFraisHub({ document: recalcNdfDocumentTotals(next) });
    if (res?.success) setTab('modalites');
  };

  const handleMarquerTransmise = async () => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE);
      return;
    }
    if (!ndfDocument || ndfDocument.statut !== 'Validée') {
      toast.info('Validez d’abord le document (« Valider document »).');
      return;
    }
    const cy = mergeNdfCycleCommercial(ndfDocument);
    if (
      !cy.envoyeLe &&
      !(await hubConfirm({
        title: 'Date de transmission',
        body: 'Indiquer la date du jour comme date de transmission (comptabilité / RH) ?',
        confirmLabel: 'Utiliser la date du jour',
      }))
    ) {
      return;
    }
    const envoyeLe = cy.envoyeLe || new Date().toISOString().split('T')[0];
    const docBase = recalcNdfDocumentTotals({
      ...ndfDocument,
      statut: 'Envoyée',
      cycleCommercial: { ...cy, envoyeLe, canalEnvoi: cy.canalEnvoi || 'email' },
    });
    try {
      const docGed = await syncNdfDocumentToGed({
        doc: docBase,
        exerciceId: activeId,
        codeExercice: exerciceMeta?.codeExercice || '',
        emetteur: ndfEmetteur,
      });
      const res = await persistNotesDeFraisHub({ document: docGed });
      if (res?.success) {
        toast.success('Note transmise et archivée en GED (Achats › Notes de frais).');
      }
    } catch (e) {
      toast.error(e?.message || 'Archivage GED impossible — la note n’a pas été marquée transmise.');
    }
  };

  const handleReopenBrouillon = async () => {
    if (exerciceActifCloture) {
      toast.error(TOAST_EXERCICE_CLOTURE);
      return;
    }
    if (!ndfDocument || ndfDocument.statut === 'Brouillon') return;
    if (
      !(await hubConfirm({
        title: 'Réouvrir en brouillon',
        body: 'Réouvrir la note en brouillon ? Le suivi de transmission, le cycle de remboursement et les modalités bancaires seront réinitialisés.',
        danger: true,
      }))
    ) {
      return;
    }
    await persistNotesDeFraisHub({
      document: recalcNdfDocumentTotals({
        ...ndfDocument,
        statut: 'Brouillon',
        dateValidation: '',
        valideeParUserId: '',
        valideeParNom: '',
        cycleCommercial: defaultNdfCycleCommercial(),
      }),
    });
  };

  const patchNdfCycle = async (partial) => {
    if (exerciceActifCloture || !ndfDocument || !ndfOperational) return;
    const cy = { ...mergeNdfCycleCommercial(ndfDocument), ...partial };
    await persistNotesDeFraisHub({
      document: recalcNdfDocumentTotals({ ...ndfDocument, cycleCommercial: cy }),
    });
  };

  const modalitesRef = useRef(modalitesDraft);
  modalitesRef.current = modalitesDraft;

  const persistModalitesSilent = useCallback(async () => {
    if (exerciceActifCloture) return false;
    if (!ndfDocument || !ndfOperational) return false;
    const cy = mergeNdfCycleCommercial(ndfDocument);
    const next = {
      ...ndfDocument,
      cycleCommercial: { ...cy, modalitesPaiement: buildModalitesPayload(modalitesRef.current) },
    };
    await persistNotesDeFraisHub({ document: recalcNdfDocumentTotals(next) });
    return true;
  }, [exerciceActifCloture, ndfDocument, ndfOperational, persistNotesDeFraisHub]);

  const { saveStatus: modalitesSaveStatus, presentation: modalitesPresentation } = useDebouncedAutosave({
    enabled: Boolean(ndfDocument && ndfOperational && !exerciceActifCloture),
    resetKey: ndfDocument?.id || activeId,
    deps: [modalitesDraft, ndfDocument, ndfOperational, exerciceActifCloture],
    onPersist: persistModalitesSilent,
    delayMs: 900,
  });

  const periodeLabel =
    periode?.min && periode?.max
      ? `${formatDateFrDepuisYmd(periode.min)} → ${formatDateFrDepuisYmd(periode.max)}`
      : '—';

  const linkBtnStyle = {
    border: 'none',
    background: 'none',
    padding: 0,
    font: 'inherit',
    color: 'var(--nv-accent, #4f46e5)',
    cursor: 'pointer',
    textDecoration: 'underline',
  };

  return (
    <div style={S.page}>
      <header style={NV.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flex: '1 1 280px', minWidth: 0 }}>
          <div style={S.headerIcon} aria-hidden>
            🧾
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 style={NV.headerTitle}>Notes de frais</h1>
            <p style={NV.headerSub}>
              Saisie des dépenses sur un <strong>document unique par exercice</strong>, calqué sur une facture (statuts, totaux,
              cycle de règlement). Hors indemnités kilométriques — voir{' '}
              <button type="button" style={linkBtnStyle} onClick={() => navigate(getDashboardModuleHref('fraisKilometriques'))}>
                Frais kilométriques
              </button>
              ).
            </p>
            <div style={{ ...NV.headerSub, marginTop: 8, marginBottom: 0, fontSize: 12, lineHeight: 1.55 }}>
              <div>
                <strong>Raison sociale</strong> : {raisonSocialeAffiche}
              </div>
              <div style={{ marginTop: 4 }}>
                <strong>Utilisateur</strong> : {ndfUserIdentity.nomComplet}
                {ndfUserIdentity.identifiant ? (
                  <>
                    {' '}
                    · <span style={{ color: 'var(--nv-muted)' }}>identifiant</span> {ndfUserIdentity.identifiant}
                  </>
                ) : null}
              </div>
              <div style={{ marginTop: 4 }}>
                Exercice : <strong>{activeEx?.codeExercice || activeId || '—'}</strong>
                {' · '}
                Période : <strong>{periodeLabel}</strong>
                {exerciceActifCloture ? (
                  <span style={{ color: '#b45309', marginLeft: 8, fontWeight: 700 }}>(clôturé — lecture seule)</span>
                ) : null}
              </div>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" style={NV.btnOutline} onClick={reload} disabled={loading}>
            Actualiser
          </button>
          <button type="button" style={NV.btnOutline} onClick={() => navigate(getDashboardModuleHref('exercices'))}>
            Exercices
          </button>
        </div>
      </header>

      <div style={S.tabs}>
        {TABS.map((t) => (
          <button key={t.id} type="button" style={S.tab(tab === t.id)} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p style={{ color: 'var(--nv-muted)' }}>Chargement…</p>
      ) : !activeId ? (
        <p style={{ color: 'var(--nv-muted)' }}>
          Aucun exercice actif : définissez-en un dans la vue Exercices pour saisir des notes de frais.
        </p>
      ) : (
        <>
          {tab === 'synthese' && (
            <section>
              <h2 style={NV.sectionTitle}>Synthèse par mois civil</h2>
              <p style={NV.hint}>
                Filtre aligné sur la période de l’exercice. Totaux sur les lignes dont la date appartient au mois
                sélectionné.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', marginTop: 12 }}>
                <label style={NV.label}>
                  Mois affiché
                  <select
                    style={{ ...S.inp, maxWidth: 280, marginTop: 6 }}
                    value={gridYm}
                    onChange={(e) => setGridYm(e.target.value)}
                  >
                    {moisGrilleOptions.map((ym) => (
                      <option key={ym} value={ym}>
                        {formatMoisFrDepuisYm(ym)}
                      </option>
                    ))}
                  </select>
                </label>
                <div style={{ fontSize: 13 }}>
                  <div>
                    <strong>Total TTC mois :</strong> {totauxMois.ttc.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}
                  </div>
                  <div style={{ color: 'var(--nv-muted)' }}>
                    HT {totauxMois.ht.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} · TVA{' '}
                    {totauxMois.tva.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}
                  </div>
                </div>
              </div>

              <div
                style={{
                  ...NV.card,
                  marginTop: 18,
                  padding: '14px 16px',
                  border:
                    ndfDocument?.statut === 'Brouillon'
                      ? '1px solid var(--nv-border-strong)'
                      : '1px solid rgba(34, 197, 94, 0.45)',
                  background:
                    ndfDocument?.statut === 'Brouillon' ? 'var(--nv-card-bg, #fff)' : 'rgba(34, 197, 94, 0.08)',
                }}
              >
                <h3 style={{ ...NV.sectionTitle, fontSize: 15, marginTop: 0, marginBottom: 8 }}>Document note de frais (modèle facture)</h3>
                <div style={{ fontSize: 13, lineHeight: 1.55, marginBottom: 10 }}>
                  <div>
                    <strong>N° document</strong> : {ndfDocument?.numero || '—'}
                    {' · '}
                    <strong>Statut document</strong> : {ndfDocument?.statut || '—'}
                    {ndfDocument?.gedDocumentId ? (
                      <span style={{ marginLeft: 8, fontSize: 11, color: '#059669', fontWeight: 700 }} title="Archivé en GED">
                        GED
                      </span>
                    ) : null}
                  </div>
                  <div style={{ marginTop: 4, color: 'var(--nv-muted)' }}>
                    Totaux document (toutes lignes) : HT {formatMontantDevise(ndfDocument?.montantHT ?? 0, 'EUR')} · TVA{' '}
                    {formatMontantDevise(ndfDocument?.montantTVA ?? 0, 'EUR')} · TTC{' '}
                    <strong>{formatMontantDevise(ndfDocument?.montantTTC ?? 0, 'EUR')}</strong>
                  </div>
                  {ndfDocument?.statut !== 'Brouillon' && ndfDocument?.dateValidation ? (
                    <div style={{ marginTop: 4 }}>
                      Validé le <strong>{formatDateFrDepuisYmd(ndfDocument.dateValidation)}</strong>
                      {ndfDocument.valideeParNom ? (
                        <>
                          {' '}
                          · <span style={{ color: 'var(--nv-muted)' }}>par</span> {ndfDocument.valideeParNom}
                        </>
                      ) : null}
                    </div>
                  ) : null}
                  {ndfCycleAffiche.envoyeLe ? (
                    <div style={{ marginTop: 4 }}>
                      Transmis le <strong>{ndfCycleAffiche.envoyeLe}</strong>
                      {ndfCycleAffiche.canalEnvoi ? (
                        <>
                          {' '}
                          · canal <strong>{ndfCycleAffiche.canalEnvoi}</strong>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
                <p style={{ margin: '0 0 12px', fontSize: 12, color: 'var(--nv-muted)' }}>
                  Même logique que la gestion commerciale : <strong>Brouillon</strong> (lignes modifiables) →{' '}
                  <strong>Valider document</strong> → <strong>Marquer transmise</strong> (comptabilité / RH) → suivi du
                  remboursement dans « Règlement & cycle ».
                </p>
                <div style={{ marginTop: 12, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {ndfDocument?.statut === 'Brouillon' ? (
                    <button
                      type="button"
                      style={S.btnSuccessSm}
                      onClick={handleValiderDocument}
                      disabled={saving || exerciceActifCloture || lignes.length === 0}
                    >
                      Valider document
                    </button>
                  ) : null}
                  {ndfDocument?.statut === 'Validée' ? (
                    <button type="button" style={S.btnSm} onClick={handleMarquerTransmise} disabled={saving || exerciceActifCloture}>
                      Marquer transmise
                    </button>
                  ) : null}
                  {ndfDocument?.statut !== 'Brouillon' && !exerciceActifCloture ? (
                    <button type="button" style={NV.btnOutline} onClick={handleReopenBrouillon} disabled={saving}>
                      Réouvrir en brouillon
                    </button>
                  ) : null}
                </div>
              </div>

              {totauxParCategorie.length > 0 && (
                <div style={{ marginTop: 20 }}>
                  <h3 style={{ ...NV.sectionTitle, fontSize: 15, marginBottom: 8 }}>Répartition par catégorie (mois)</h3>
                  <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
                    {totauxParCategorie.map((row) => (
                      <li key={row.id} style={{ marginBottom: 4 }}>
                        {row.label} : {row.ttc.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })} ({row.n}{' '}
                        ligne{row.n > 1 ? 's' : ''})
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Date</th>
                      <th style={S.th}>Catégorie</th>
                      <th style={S.th}>Libellé</th>
                      <th style={S.th}>HT</th>
                      <th style={S.th}>TVA</th>
                      <th style={S.th}>TTC</th>
                      <th style={S.th}>Statut</th>
                      <th style={S.th} />
                    </tr>
                  </thead>
                  <tbody>
                    {lignesDuMois.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ ...S.td, color: 'var(--nv-muted)' }}>
                          Aucune ligne pour {formatMoisFrDepuisYm(gridYm)}.
                        </td>
                      </tr>
                    ) : (
                      lignesDuMois.map((l) => (
                        <tr key={l.id}>
                          <td style={S.td}>{formatDateFrDepuisYmd(l.date)}</td>
                          <td style={S.td}>{labelCategorie(l.categorie)}</td>
                          <td style={S.td}>
                            <div>{l.libelle}</div>
                            {ligneDetailsSousLibelle(l) ? (
                              <div style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 4 }}>{ligneDetailsSousLibelle(l)}</div>
                            ) : null}
                          </td>
                          <td style={S.td}>{formatMontantDevise(l.montantHT, l.devise)}</td>
                          <td style={S.td}>{formatMontantDevise(l.montantTVA, l.devise)}</td>
                          <td style={S.td}>{formatMontantDevise(l.montantTTC, l.devise)}</td>
                          <td style={S.td}>{labelStatut(l.statut)}</td>
                          <td style={S.td}>
                            <button type="button" style={NV.btnOutline} onClick={() => openEdit(l)} disabled={exerciceActifCloture || !docEnBrouillon}>
                              Modifier
                            </button>{' '}
                            <button type="button" style={NV.btnOutline} onClick={() => handleDelete(l.id)} disabled={exerciceActifCloture || !docEnBrouillon}>
                              Supprimer
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'nouveau' && (
            <section>
              <h2 style={NV.sectionTitle}>{editId ? 'Modifier une ligne' : 'Nouvelle ligne'}</h2>
              <div
                style={{
                  ...NV.card,
                  marginBottom: 16,
                  padding: '14px 16px',
                  fontSize: 13,
                  lineHeight: 1.55,
                }}
              >
                <strong>Raison sociale</strong> : {raisonSocialeAffiche}
                <br />
                <strong>Utilisateur</strong> : {ndfUserIdentity.nomComplet}
                {ndfUserIdentity.identifiant ? (
                  <>
                    {' '}
                    · identifiant <strong>{ndfUserIdentity.identifiant}</strong>
                  </>
                ) : null}
              </div>
              {editId && editDraft ? (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: '1px solid rgba(99,102,241,.35)',
                    background: 'rgba(99,102,241,.06)',
                    marginBottom: 18,
                  }}
                >
                  <p style={{ margin: '0 0 12px', fontSize: 13 }}>Édition de la ligne sélectionnée depuis la synthèse.</p>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                    <label style={NV.label}>
                      Date
                      <input
                        type="date"
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.date}
                        min={periode?.min}
                        max={periode?.max}
                        onChange={(e) => setEditDraft((d) => ({ ...d, date: e.target.value }))}
                      />
                    </label>
                    <label style={NV.label}>
                      Catégorie
                      <CategorySelect
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.categorie}
                        onChange={(e) => setEditDraft((d) => ({ ...d, categorie: e.target.value }))}
                        disabled={exerciceActifCloture || !docEnBrouillon}
                      />
                    </label>
                    <label style={NV.label}>
                      Statut
                      <select
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.statut}
                        onChange={(e) => setEditDraft((d) => ({ ...d, statut: e.target.value }))}
                      >
                        {STATUTS.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={NV.label}>
                      Bénéficiaire
                      <select
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.beneficiaire}
                        onChange={(e) => setEditDraft((d) => ({ ...d, beneficiaire: e.target.value }))}
                      >
                        {BENEFICIAIRES.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={NV.label}>
                      Devise du montant
                      <select
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.devise}
                        onChange={(e) => setEditDraft((d) => ({ ...d, devise: e.target.value }))}
                      >
                        {DEVISES.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={NV.label}>
                      Montant TTC (dans la devise)
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        inputMode="decimal"
                        value={editDraft.montantTTC}
                        onChange={(e) => setEditDraft((d) => ({ ...d, montantTTC: e.target.value }))}
                      />
                    </label>
                    <label style={NV.label}>
                      Taux TVA
                      <select
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.tauxTva}
                        onChange={(e) => setEditDraft((d) => ({ ...d, tauxTva: Number(e.target.value) }))}
                      >
                        {TAUX_TVA_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={NV.label}>
                      Fournisseur / payeur
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.fournisseur}
                        onChange={(e) => setEditDraft((d) => ({ ...d, fournisseur: e.target.value }))}
                        placeholder="Ex. SNCF, hôtel, Amazon Business…"
                      />
                    </label>
                    <label style={NV.label}>
                      N° facture / ticket
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.numeroPiece}
                        onChange={(e) => setEditDraft((d) => ({ ...d, numeroPiece: e.target.value }))}
                        placeholder="Réf. comptable ou n° de pièce"
                      />
                    </label>
                    <label style={NV.label}>
                      Lieu (ville, pays)
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.lieu}
                        onChange={(e) => setEditDraft((d) => ({ ...d, lieu: e.target.value }))}
                        placeholder="Ex. Paris, Lyon…"
                      />
                    </label>
                    <label style={{ ...NV.label, gridColumn: '1 / -1' }}>
                      Libellé
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.libelle}
                        onChange={(e) => setEditDraft((d) => ({ ...d, libelle: e.target.value }))}
                      />
                    </label>
                    <label style={{ ...NV.label, gridColumn: '1 / -1' }}>
                      Commentaire (optionnel)
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={editDraft.commentaire}
                        onChange={(e) => setEditDraft((d) => ({ ...d, commentaire: e.target.value }))}
                      />
                    </label>
                  </div>
                  <div style={{ marginTop: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <button type="button" style={S.btnPrimary} onClick={saveEdit} disabled={saving || exerciceActifCloture || !docEnBrouillon}>
                      Enregistrer les modifications
                    </button>
                    <button
                      type="button"
                      style={NV.btnOutline}
                      onClick={() => {
                        setEditId(null);
                        setEditDraft(null);
                      }}
                    >
                      Annuler l’édition
                    </button>
                  </div>
                </div>
              ) : null}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
                <label style={NV.label}>
                  Date
                  <input
                    type="date"
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.date}
                    min={periode?.min}
                    max={periode?.max}
                    onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))}
                  />
                </label>
                <label style={NV.label}>
                  Catégorie
                  <CategorySelect
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.categorie}
                    onChange={(e) => setForm((f) => ({ ...f, categorie: e.target.value }))}
                    disabled={exerciceActifCloture || !docEnBrouillon}
                  />
                </label>
                <label style={NV.label}>
                  Statut
                  <select
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.statut}
                    onChange={(e) => setForm((f) => ({ ...f, statut: e.target.value }))}
                  >
                    {STATUTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={NV.label}>
                  Bénéficiaire
                  <select
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.beneficiaire}
                    onChange={(e) => setForm((f) => ({ ...f, beneficiaire: e.target.value }))}
                  >
                    {BENEFICIAIRES.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={NV.label}>
                  Devise du montant
                  <select
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.devise}
                    onChange={(e) => setForm((f) => ({ ...f, devise: e.target.value }))}
                  >
                    {DEVISES.map((x) => (
                      <option key={x.id} value={x.id}>
                        {x.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={NV.label}>
                  Montant TTC (dans la devise)
                  <input
                    style={{ ...S.inp, marginTop: 6 }}
                    inputMode="decimal"
                    value={form.montantTTC}
                    onChange={(e) => setForm((f) => ({ ...f, montantTTC: e.target.value }))}
                    placeholder="0,00"
                  />
                </label>
                <label style={NV.label}>
                  Taux TVA
                  <select
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.tauxTva}
                    onChange={(e) => setForm((f) => ({ ...f, tauxTva: Number(e.target.value) }))}
                  >
                    {TAUX_TVA_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={NV.label}>
                  Fournisseur / payeur
                  <input
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.fournisseur}
                    onChange={(e) => setForm((f) => ({ ...f, fournisseur: e.target.value }))}
                    placeholder="Ex. SNCF, hôtel, fournisseur…"
                  />
                </label>
                <label style={NV.label}>
                  N° facture / ticket
                  <input
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.numeroPiece}
                    onChange={(e) => setForm((f) => ({ ...f, numeroPiece: e.target.value }))}
                    placeholder="Réf. comptable ou n° de pièce"
                  />
                </label>
                <label style={NV.label}>
                  Lieu (ville, pays)
                  <input
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.lieu}
                    onChange={(e) => setForm((f) => ({ ...f, lieu: e.target.value }))}
                    placeholder="Ex. Paris, Bruxelles…"
                  />
                </label>
                <label style={{ ...NV.label, gridColumn: '1 / -1' }}>
                  Libellé
                  <input
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.libelle}
                    onChange={(e) => setForm((f) => ({ ...f, libelle: e.target.value }))}
                    placeholder="Ex. Repas d’affaires avec client X"
                  />
                </label>
                <label style={{ ...NV.label, gridColumn: '1 / -1' }}>
                  Commentaire (optionnel)
                  <input
                    style={{ ...S.inp, marginTop: 6 }}
                    value={form.commentaire}
                    onChange={(e) => setForm((f) => ({ ...f, commentaire: e.target.value }))}
                  />
                </label>
              </div>
              <p style={{ ...NV.hint, marginTop: 10 }}>
                Liste de catégories couvrant les frais professionnels courants (hors indemnités kilométriques). Les
                montants HT et TVA sont calculés à partir du TTC et du taux de TVA dans la devise choisie (arrondi au
                centime).
              </p>
              <button type="button" style={{ ...S.btnPrimary, marginTop: 12 }} onClick={handleAdd} disabled={saving || exerciceActifCloture || !docEnBrouillon}>
                Ajouter la ligne
              </button>
            </section>
          )}

          {tab === 'historique' && (
            <section>
              <h2 style={NV.sectionTitle}>Historique</h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
                <label style={NV.label}>
                  Filtrer par statut
                  <select
                    style={{ ...S.inp, marginTop: 6, maxWidth: 260 }}
                    value={histFilterStatut}
                    onChange={(e) => setHistFilterStatut(e.target.value)}
                  >
                    <option value="">Tous</option>
                    {STATUTS.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={NV.label}>
                  Filtrer par catégorie
                  <CategoryFilterSelect
                    style={{ ...S.inp, marginTop: 6, maxWidth: 420 }}
                    value={histFilterCat}
                    onChange={(e) => setHistFilterCat(e.target.value)}
                  />
                </label>
              </div>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Date</th>
                      <th style={S.th}>Mois</th>
                      <th style={S.th}>Catégorie</th>
                      <th style={S.th}>Libellé</th>
                      <th style={S.th}>HT</th>
                      <th style={S.th}>TVA</th>
                      <th style={S.th}>TTC</th>
                      <th style={S.th}>Statut</th>
                      <th style={S.th} />
                    </tr>
                  </thead>
                  <tbody>
                    {historiqueFiltre.length === 0 ? (
                      <tr>
                        <td colSpan={9} style={{ ...S.td, color: 'var(--nv-muted)' }}>
                          Aucune ligne ne correspond aux filtres.
                        </td>
                      </tr>
                    ) : (
                      historiqueFiltre.map((l) => (
                        <tr key={l.id}>
                          <td style={S.td}>{formatDateFrDepuisYmd(l.date)}</td>
                          <td style={S.td}>{formatMoisFrDepuisYm(ligneYm(l))}</td>
                          <td style={S.td}>{labelCategorie(l.categorie)}</td>
                          <td style={S.td}>
                            <div>{l.libelle}</div>
                            {ligneDetailsSousLibelle(l) ? (
                              <div style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 4 }}>{ligneDetailsSousLibelle(l)}</div>
                            ) : null}
                          </td>
                          <td style={S.td}>{formatMontantDevise(l.montantHT, l.devise)}</td>
                          <td style={S.td}>{formatMontantDevise(l.montantTVA, l.devise)}</td>
                          <td style={S.td}>{formatMontantDevise(l.montantTTC, l.devise)}</td>
                          <td style={S.td}>{labelStatut(l.statut)}</td>
                          <td style={S.td}>
                            <button type="button" style={NV.btnOutline} onClick={() => openEdit(l)} disabled={exerciceActifCloture || !docEnBrouillon}>
                              Modifier
                            </button>{' '}
                            <button type="button" style={NV.btnOutline} onClick={() => handleDelete(l.id)} disabled={exerciceActifCloture || !docEnBrouillon}>
                              Supprimer
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {tab === 'modalites' && (
            <section>
              <h2 style={NV.sectionTitle}>Règlement & cycle de remboursement</h2>
              <p style={NV.hint}>
                Même modèle que la facture dans Gestion commerciale : après « Valider document », vous suivez la transmission,
                les encaissements partiels (acompte) et le solde, puis les coordonnées bancaires pour le virement.
              </p>
              {!ndfOperational ? (
                <div
                  style={{
                    ...NV.card,
                    marginTop: 14,
                    padding: '14px 16px',
                    border: '1px dashed var(--nv-border-strong)',
                  }}
                >
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.55 }}>
                    Validez d’abord le document dans l’onglet <strong>Synthèse & mois</strong> (bouton « Valider document »),
                    comme pour une facture en brouillon.
                  </p>
                  <button type="button" style={{ ...S.btnPrimary, marginTop: 12 }} onClick={() => setTab('synthese')}>
                    Ouvrir la synthèse
                  </button>
                </div>
              ) : exerciceActifCloture ? (
                <div style={{ ...NV.card, marginTop: 14, padding: '14px 16px' }}>
                  <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--nv-muted)' }}>
                    Exercice clôturé : consultation seule.
                  </p>
                  <dl
                    style={{
                      margin: '0 0 16px',
                      display: 'grid',
                      gridTemplateColumns: 'minmax(140px, 200px) 1fr',
                      gap: '8px 16px',
                      fontSize: 13,
                    }}
                  >
                    <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Transmission</dt>
                    <dd style={{ margin: 0 }}>
                      {ndfCycleAffiche.envoyeLe || '—'}
                      {ndfCycleAffiche.canalEnvoi ? ` · ${ndfCycleAffiche.canalEnvoi}` : ''}
                    </dd>
                    <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Avance / acompte</dt>
                    <dd style={{ margin: 0 }}>
                      {ndfCycleAffiche.montantAcompte || '—'} {ndfCycleAffiche.dateAcompte ? `(${ndfCycleAffiche.dateAcompte})` : ''}{' '}
                      {ndfCycleAffiche.acompteCloture ? '· clôturé' : ''}
                    </dd>
                    <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Solde remboursé</dt>
                    <dd style={{ margin: 0 }}>
                      {ndfCycleAffiche.montantSolde || '—'} {ndfCycleAffiche.dateSolde ? `(${ndfCycleAffiche.dateSolde})` : ''}{' '}
                      {ndfCycleAffiche.soldeCloture ? '· clôturé' : ''}
                    </dd>
                  </dl>
                  {(() => {
                    const m = mergeModalitesPaiement(ndfDocument?.cycleCommercial?.modalitesPaiement);
                    return (
                      <dl
                        style={{
                          margin: 0,
                          display: 'grid',
                          gridTemplateColumns: 'minmax(140px, 200px) 1fr',
                          gap: '8px 16px',
                          fontSize: 13,
                        }}
                      >
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Mode de règlement</dt>
                        <dd style={{ margin: 0 }}>{labelModeReglement(m.modeReglement)}</dd>
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>IBAN</dt>
                        <dd style={{ margin: 0 }}>{m.iban || '—'}</dd>
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>BIC</dt>
                        <dd style={{ margin: 0 }}>{m.bic || '—'}</dd>
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Titulaire du compte</dt>
                        <dd style={{ margin: 0 }}>{m.titulaireCompte || '—'}</dd>
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Domiciliation</dt>
                        <dd style={{ margin: 0 }}>{m.domiciliation || '—'}</dd>
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Délai de remboursement (jours)</dt>
                        <dd style={{ margin: 0 }}>
                          {m.delaiRemboursementJours !== '' && m.delaiRemboursementJours != null ? m.delaiRemboursementJours : '—'}
                        </dd>
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Référence interne</dt>
                        <dd style={{ margin: 0 }}>{m.referenceInterne || '—'}</dd>
                        <dt style={{ color: 'var(--nv-muted)', fontWeight: 600 }}>Commentaire</dt>
                        <dd style={{ margin: 0 }}>{m.commentaire || '—'}</dd>
                      </dl>
                    );
                  })()}
                </div>
              ) : (
                <div style={{ marginTop: 14 }}>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 16 }}>
                    <div style={{ padding: 14, borderRadius: 12, border: '1px solid var(--nv-border)' }}>
                      <div style={{ fontWeight: 800, marginBottom: 10 }}>Transmission (comptabilité / RH)</div>
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Date transmission</label>
                      <input
                        type="date"
                        style={{ ...S.inp, marginBottom: 10 }}
                        value={ndfCycleAffiche.envoyeLe || ''}
                        onChange={(e) => patchNdfCycle({ envoyeLe: e.target.value })}
                      />
                      <label style={{ fontSize: 12, display: 'block', marginBottom: 4 }}>Canal</label>
                      <select
                        style={S.inp}
                        value={ndfCycleAffiche.canalEnvoi || 'email'}
                        onChange={(e) => patchNdfCycle({ canalEnvoi: e.target.value })}
                      >
                        <option value="email">E-mail</option>
                        <option value="courrier">Courrier</option>
                        <option value="portail">Portail interne</option>
                        <option value="autre">Autre</option>
                      </select>
                    </div>
                    <div style={{ padding: 14, borderRadius: 12, border: '1px solid #fde68a', background: '#fffbeb' }}>
                      <div style={{ fontWeight: 800, marginBottom: 10 }}>Avance / acompte</div>
                      <label style={{ fontSize: 12 }}>Montant TTC</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        style={{ ...S.inp, marginBottom: 8 }}
                        value={ndfCycleAffiche.montantAcompte}
                        onChange={(e) => patchNdfCycle({ montantAcompte: e.target.value })}
                      />
                      <label style={{ fontSize: 12 }}>Date</label>
                      <input
                        type="date"
                        style={{ ...S.inp, marginBottom: 8 }}
                        value={ndfCycleAffiche.dateAcompte || ''}
                        onChange={(e) => patchNdfCycle({ dateAcompte: e.target.value })}
                      />
                      <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={!!ndfCycleAffiche.acompteCloture}
                          onChange={(e) => patchNdfCycle({ acompteCloture: e.target.checked })}
                        />
                        Avance clôturée
                      </label>
                    </div>
                    <div style={{ padding: 14, borderRadius: 12, border: '1px solid #bbf7d0', background: '#f0fdf4' }}>
                      <div style={{ fontWeight: 800, marginBottom: 10 }}>Solde remboursé</div>
                      <label style={{ fontSize: 12 }}>Montant TTC</label>
                      <input
                        type="text"
                        inputMode="decimal"
                        style={{ ...S.inp, marginBottom: 8 }}
                        value={ndfCycleAffiche.montantSolde}
                        onChange={(e) => patchNdfCycle({ montantSolde: e.target.value })}
                      />
                      <label style={{ fontSize: 12 }}>Date</label>
                      <input
                        type="date"
                        style={{ ...S.inp, marginBottom: 8 }}
                        value={ndfCycleAffiche.dateSolde || ''}
                        onChange={(e) => patchNdfCycle({ dateSolde: e.target.value })}
                      />
                      <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={!!ndfCycleAffiche.soldeCloture}
                          onChange={(e) => patchNdfCycle({ soldeCloture: e.target.checked })}
                        />
                        Solde clôturé
                      </label>
                    </div>
                  </div>

                  <h3 style={{ ...NV.sectionTitle, fontSize: 15, marginTop: 22, marginBottom: 8 }}>Coordonnées bancaires</h3>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
                    <label style={NV.label}>
                      Mode de règlement souhaité
                      <select
                        style={{ ...S.inp, marginTop: 6 }}
                        value={modalitesDraft.modeReglement}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, modeReglement: e.target.value }))}
                      >
                        {MODES_REGLEMENT_RBT.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label style={NV.label}>
                      IBAN
                      <input
                        style={{ ...S.inp, marginTop: 6, fontFamily: 'ui-monospace, monospace' }}
                        value={modalitesDraft.iban}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, iban: e.target.value }))}
                        placeholder="FR…"
                        autoComplete="off"
                      />
                    </label>
                    <label style={NV.label}>
                      BIC / SWIFT
                      <input
                        style={{ ...S.inp, marginTop: 6, fontFamily: 'ui-monospace, monospace' }}
                        value={modalitesDraft.bic}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, bic: e.target.value }))}
                        autoComplete="off"
                      />
                    </label>
                    <label style={NV.label}>
                      Titulaire du compte
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={modalitesDraft.titulaireCompte}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, titulaireCompte: e.target.value }))}
                      />
                    </label>
                    <label style={{ ...NV.label, gridColumn: '1 / -1' }}>
                      Domiciliation (banque)
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={modalitesDraft.domiciliation}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, domiciliation: e.target.value }))}
                      />
                    </label>
                    <label style={NV.label}>
                      Délai de remboursement (jours)
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        inputMode="numeric"
                        value={modalitesDraft.delaiRemboursementJours}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, delaiRemboursementJours: e.target.value }))}
                        placeholder="Ex. 30"
                      />
                    </label>
                    <label style={NV.label}>
                      Référence interne / ordre de mission
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={modalitesDraft.referenceInterne}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, referenceInterne: e.target.value }))}
                      />
                    </label>
                    <label style={{ ...NV.label, gridColumn: '1 / -1' }}>
                      Commentaire (optionnel)
                      <input
                        style={{ ...S.inp, marginTop: 6 }}
                        value={modalitesDraft.commentaire}
                        onChange={(e) => setModalitesDraft((d) => ({ ...d, commentaire: e.target.value }))}
                      />
                    </label>
                  </div>
                  <p style={{ ...NV.hint, marginTop: 10 }}>
                    Données stockées localement avec le dossier exercice : limitez les informations sensibles aux seules
                    données nécessaires au virement.
                  </p>
                  <div style={{ marginTop: 12 }}>
                    <AutosaveStatusBadge
                      label={modalitesPresentation.label}
                      color={modalitesPresentation.color}
                      saveStatus={modalitesSaveStatus}
                    />
                  </div>
                </div>
              )}
            </section>
          )}

          {tab === 'export' && (
            <section>
              <h2 style={NV.sectionTitle}>Export tableur</h2>
              <p style={NV.hint}>
                Les mêmes filtres que l’onglet Historique s’appliquent (statut, catégorie). Séparateur point-virgule pour
                Excel en locale française.
              </p>
              <button type="button" style={{ ...S.btnPrimary, marginBottom: 12 }} onClick={copyCsv}>
                Copier dans le presse-papiers
              </button>
              <textarea
                readOnly
                value={csvText}
                style={{
                  width: '100%',
                  minHeight: 220,
                  fontFamily: 'ui-monospace, monospace',
                  fontSize: 12,
                  padding: 12,
                  borderRadius: 10,
                  border: '1px solid var(--nv-border-strong)',
                  boxSizing: 'border-box',
                }}
              />
            </section>
          )}

          {tab === 'regles' && (
            <section>
              <h2 style={NV.sectionTitle}>Règles & aide</h2>
              <ul style={{ ...NV.hint, lineHeight: 1.6, maxWidth: 720 }}>
                <li>
                  Les données sont stockées dans le dossier juridique de l’exercice actif (partagé avec les autres modules
                  hub).
                </li>
                <li>
                  Les trajets indemnisés au barème kilométrique doivent être saisis dans « Frais kilométriques », pas ici.
                </li>
                <li>
                  Contrôlez la cohérence date / période d’exercice : les dates hors exercice sont automatiquement ramenées
                  aux bornes.
                </li>
                <li>
                  Le document note de frais reprend le cycle des factures (Gestion commerciale) : statuts Brouillon / Validée /
                  Transmise, totaux document, puis suivi acompte / solde et coordonnées bancaires.
                </li>
                <li>
                  Les statuts sur chaque ligne (brouillon, soumis, remboursé) restent un suivi opérationnel indépendant du statut
                  document.
                </li>
                <li>Cet écran ne constitue pas un conseil fiscal : vérifiez plafonds, justificatifs et règles URSSAF / IR.</li>
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
