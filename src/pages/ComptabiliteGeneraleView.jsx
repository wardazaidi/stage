import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  hubFindExercicePrecedent,
  readExerciceComptabiliteHub,
  persistExerciceComptabiliteHub,
  resetComptabiliteFromFiscalHub,
  mergeComptabilitePlanPcgHub,
  collectComptesMouvementesSocieteHub,
} from '../lib/storageKeys';
import { toast } from '../lib/toastService';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatMontant, newId, round2 } from '../lib/comptabilite/comptabiliteTypes.js';
import {
  PCG_CLASS_LABELS,
  PCG_TYPE_LABELS,
  countPlanByClasse,
  filterPlanComptable,
  groupPlanByClasse,
  libelleComptePcg,
  libelleCataloguePcg,
  findComptePlanAny,
  numerosCompteEgaux,
  alignComptabiliteNumerosComptes,
  alignPlanComptableNumeros,
  commitNumeroComptePlanSaisi,
  LONGUEUR_NUMERO_COMPTE_PCG,
} from '../lib/comptabilite/pcgDefaults.js';
import {
  buildBalanceEdition,
  buildGrandLivreEdition,
  adjacentGrandLivreCompteNumero,
  grandLivreCompteNavDelta,
  grandLivreComptePageIndex,
  resolveGrandLivreCompteActif,
  buildJournalEdition,
  libelleMouvementLigne,
  groupBalanceLignesByClasse,
  comptabiliserLigneAchat,
  comptabiliserToutesLignesAchats,
  previewEcritureFromAchat,
  syncLigneAchatMontants,
  supprimerLigneAchat,
  normalizeSaisieAchatsStatuts,
  normalizeSaisieEcrituresStatuts,
  basculerBrouillardValideVersBrouillon,
  basculerToutesSaisiesEcrituresBrouillardValides,
  basculerSaisieEcritureEnBrouillon,
  validerLigneAchatPourBrouillon,
  comptabiliserSaisieEcriture,
  comptabiliserToutesSaisiesEcrituresBrouillon,
  repasserLigneAchatEnBrouillard,
  repasserSaisieEcritureEnBrouillard,
  SAISIE_ACHAT_STATUT,
  SAISIE_ECRITURE_STATUT,
  exportCsv,
  newLigneAchatVide,
  libelleEcritureEffectifAchat,
  ensureCompteChargeInPlan,
  regularizeComptaEcrituresLibelles,
  appliquerCorrectionsPlanPcgMixte,
  purgerDoublonsOdRegulPlanPcg,
  viderToutesLesEcritures,
  supprimerEcritures,
  decomptabiliserEcritures,
  ecritureEstJournalAn,
  ecritureEstLettree,
  filtrerEcrituresSupprimables,
  isJournalAnCode,
} from '../lib/comptabilite/comptabiliteEngine.js';
import {
  ensureAuxiliairesTiers,
  syncAuxiliairesToPlanComptable,
  findOrCreateAuxiliaireClient,
  findOrCreateAuxiliaireFournisseur,
  reindexAllAuxiliaires,
  deletePlanCompte,
  deleteAuxiliaireEntry,
  purgeAuxiliairesNonMouvementes,
  buildComptesMouvementesSet,
  compteEstMouvemente,
  messageCompteMouvemente,
  nomTiersFromEntry,
  libelleAuxiliaireCompte,
  proposeLibelleCompteAuxiliaire,
  findAuxiliaireByLibelle,
  codeTiersFromNom,
  numeroAuxiliaireTiers,
  RACINE_AUX_FOURNISSEUR,
} from '../lib/comptabilite/comptabiliteAuxiliaires.js';
import {
  adjacentBrouillardRowIndex,
  brouillardRowIndicesFromDisplayOrder,
  focusSaisieAchatField,
  formatMontantHtAffichage,
  htValeurPourEdition,
  isSaisieAchatPlusKey,
  isSaisieAchatMinusKey,
  nextFieldInOrder,
  resolveBrouillardNavTarget,
  saisieAchatColNavDelta,
  saisieAchatRowNavDelta,
  previewSuppressionLigneSaisie,
  partitionBrouillardParValidation,
  nextSaisieAchatField,
  parseMontantSaisie,
  SAISIE_ACHAT_FIELDS,
} from '../lib/comptabilite/saisieAchatsChain.js';
import {
  clampYmdToPeriode,
  formatDateFrCourt,
  parseDateSaisieFr,
  todayYmdLocal,
  ymdFromExerciceDateField,
  ymdNormalize,
} from '../lib/comptabilite/saisieDateFr.js';
import AchatDateFrInput from '../components/AchatDateFrInput.jsx';
import AchatFournisseurInput from '../components/AchatFournisseurInput.jsx';
import ControleTvaPanel from '../components/ControleTvaPanel.jsx';
import LettrageAutomatiquePanel from '../components/compta/LettrageAutomatiquePanel.jsx';
import {
  compteEstClasseLettrable,
  compteEstLettrableExercice,
  buildComptesLettrablesExercice,
  buildSyntheseLettrageClasse4,
} from '../lib/comptabilite/lettrageAutomatique.js';
import {
  fondLigneGroupeLettrage,
  styleCelluleCodeLettrage,
} from '../lib/comptabilite/lettrageAffichage.js';
import ComptaImpactConfirmModal from '../components/compta/ComptaImpactConfirmModal.jsx';
import ComptaButton from '../components/compta/ComptaButton.jsx';
import RapprochementBancairePanel from '../components/compta/RapprochementBancairePanel.jsx';
import {
  compteEligibleRapprochementBancaire,
  comptesBanque512Mouvementes,
  indexPointagesRapprochementGrandLivre,
  isCompteBanque512,
  mouvementComptaKey,
} from '../lib/comptabilite/rapprochementBancaire.js';
import {
  COMPTA_EDITION_TABLIST,
  COMPTA_TOOLBAR,
  comptaButtonStyles,
  comptaClasseChipStyle,
  comptaEditionTabStyle,
  comptaFilterChipStyle,
  comptaMainTabStyle,
} from '../components/compta/comptaButtonStyles.js';
import {
  previewAlignNumerosPcg,
  previewDeleteAuxiliaire,
  previewDeletePlanCompte,
  previewMergePlanPcg,
  previewPurgeAuxiliaires,
  previewReloadPlanPcg,
  previewViderEcritures,
  previewSupprimerEcritures,
} from '../lib/comptabilite/planPcgActionImpact.js';
import CorrigerPlanPcgPanel, {
  BandeauComptesHorsPlan,
  editionCorrigerBackLabel,
} from '../components/CorrigerPlanPcgPanel.jsx';
import { commitFournisseurSurLigne, listFournisseurSuggestions } from '../lib/comptabilite/fournisseurSaisie.js';
import {
  basculerBrouillardValideVersBrouillonVentes,
  comptabiliserLigneVente,
  comptabiliserToutesLignesVentes,
  normalizeSaisieVentesStatuts,
  previewEcritureFromVente,
  repasserLigneVenteEnBrouillard,
  SAISIE_VENTE_STATUT,
  supprimerLigneVente,
} from '../lib/comptabilite/saisieVentes.js';
import {
  ajouterSaisieEcritureManuelle,
  JOURNAL_SAISIE_MANUELLE,
  listSaisiesEcrituresBrouillardParJournal,
  isJournalTresorerie,
} from '../lib/comptabilite/saisieEcritureManuelle.js';
import {
  dupliquerEcritureVersBrouillard,
  extournerEcritureVersBrouillard,
  saisieKindPourJournalCode,
} from '../lib/comptabilite/ecritureCopie.js';
import { hubPrompt } from '../lib/hubDialog.js';
import SaisieEcritureManuellePanel from '../components/compta/SaisieEcritureManuellePanel.jsx';
import GrandLivreLettrageManuelSection from '../components/compta/GrandLivreLettrageManuelSection.jsx';
import SaisieVentesBrouillardSection from '../components/compta/SaisieVentesBrouillardSection.jsx';
import SaisiePeriodiquesBrouillardSection from '../components/compta/SaisiePeriodiquesBrouillardSection.jsx';
import SaisieImmobilisationsSection from '../components/compta/SaisieImmobilisationsSection.jsx';
import SaisieEmpruntsSection from '../components/compta/SaisieEmpruntsSection.jsx';
import { normalizeSaisiePeriodiques } from '../lib/comptabilite/saisiePeriodiques.js';
import { normalizeSaisieImmobilisations } from '../lib/comptabilite/saisieImmobilisations.js';
import { normalizeSaisieEmprunts } from '../lib/comptabilite/saisieEmprunts.js';
import BrouillardGroupeHeader from '../components/compta/BrouillardGroupeHeader.jsx';
import {
  libelleAssietteTva,
  libelleRegimeTvaAvecAssiette,
} from '../lib/comptabilite/fiscalTvaAssiette.js';
import {
  ensureComptesProduitTvaAssociation,
  libelleAssociationTvaProduit,
  listComptesProduitSansTva,
} from '../lib/comptabilite/compteProduitTva.js';

const S_PAGE = {
  ...NV,
  headerIcon: headerIconGradient('#0d9488', '#0891b2'),
  btnPrimary: comptaButtonStyles.primary,
  btnSecondary: comptaButtonStyles.secondary,
  btnDanger: comptaButtonStyles.danger,
  btnGhost: comptaButtonStyles.ghost,
  btnPrimarySm: comptaButtonStyles.primarySm,
  btnSecondarySm: comptaButtonStyles.secondarySm,
  btnDangerSm: comptaButtonStyles.dangerSm,
  toolbar: COMPTA_TOOLBAR,
};

const EDITION_TAB_IDS = ['balance', 'grandlivre', 'journal', 'rapprochement'];

const TABS = [
  { id: 'contexte', label: 'Contexte fiscal' },
  { id: 'plan', label: 'Plan comptable PCG' },
  { id: 'tva', label: 'Codes TVA' },
  { id: 'controletva', label: 'Contrôle TVA' },
  { id: 'auxiliaires', label: 'Auxiliaires 4' },
  { id: 'lettrage', label: 'Lettrage auto' },
  { id: 'brouillard', label: 'Saisie' },
  { id: 'brouillon', label: 'Brouillon' },
  { id: 'balance', label: 'Balance' },
  { id: 'grandlivre', label: 'Grand livre' },
  { id: 'journal', label: 'Journal' },
  { id: 'rapprochement', label: 'Rapprochement bancaire mensuel' },
];

const SAISIE_KINDS = [
  { id: 'achats', label: 'Achats' },
  { id: 'ventes', label: 'Ventes' },
  { id: 'periodiques', label: 'Périodiques' },
  { id: 'immobilisations', label: 'Immobilisations' },
  { id: 'emprunts', label: 'Emprunts' },
  { id: 'od', label: 'OD' },
  { id: 'tresorerie', label: 'Trésorerie' },
];

const COMPTA_TAB_IDS = new Set(TABS.map((t) => t.id));
const SAISIE_KIND_IDS = new Set(SAISIE_KINDS.map((k) => k.id));
const DEFAULT_COMPTA_TAB = 'brouillard';

function BtnSupprimerCompte({ disabled, numero, onDelete }) {
  const title = disabled
    ? messageCompteMouvemente(numero)
    : `Supprimer le compte ${numero || ''}`.trim();
  return (
    <ComptaButton
      variant="danger"
      size="sm"
      title={title}
      disabled={disabled}
      onClick={disabled ? undefined : onDelete}
    >
      Supprimer
    </ComptaButton>
  );
}

const S = {
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--nv-muted)',
    borderBottom: '1px solid var(--nv-border)',
    whiteSpace: 'nowrap',
  },
  td: {
    padding: '10px 12px',
    fontSize: 13,
    borderBottom: '1px solid var(--nv-border-soft, rgba(15,23,42,0.06))',
    verticalAlign: 'middle',
  },
  input: {
    width: '100%',
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid var(--nv-border)',
    fontSize: 13,
    background: '#fff',
  },
  tableWrap: {
    overflowX: 'auto',
    border: '1px solid var(--nv-border)',
    borderRadius: 12,
    background: '#fff',
  },
};

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? '').trim();
}

function formatDateFr(d) {
  if (!d) return '—';
  try {
    const x = new Date(String(d).split('T')[0]);
    if (Number.isNaN(x.getTime())) return String(d);
    return x.toLocaleDateString('fr-FR');
  } catch {
    return String(d);
  }
}

function downloadCsv(filename, content) {
  const blob = new Blob(['\ufeff', content], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

const ComptaNavContext = createContext(null);

function useComptaNav() {
  return useContext(ComptaNavContext);
}

const comptaLinkBtnStyle = {
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  font: 'inherit',
  color: 'var(--nv-accent)',
  cursor: 'pointer',
  textDecoration: 'underline',
  textAlign: 'inherit',
};

function ComptaTextLink({ children, onClick, title, style, disabled }) {
  if (!onClick || disabled) return <span style={style}>{children}</span>;
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      style={{ ...comptaLinkBtnStyle, ...style }}
    >
      {children}
    </button>
  );
}

function planRowHighlightStyle(numero, planCompteFocus) {
  if (!planCompteFocus || !numerosCompteEgaux(numero, planCompteFocus)) return undefined;
  return { background: '#fffbeb', outline: '2px solid #fcd34d' };
}

function filterJournalEdition(journalEdition, focus) {
  if (!focus?.journalId && !focus?.ecritureId && !focus?.compteNumero) return journalEdition;
  return journalEdition
    .filter((sec) => !focus.journalId || sec.journalId === focus.journalId)
    .map((sec) => ({
      ...sec,
      ecritures: sec.ecritures.filter((ec) => {
        if (focus.ecritureId) return ec.id === focus.ecritureId;
        if (focus.compteNumero) {
          return (ec.lignes || []).some((ln) => numerosCompteEgaux(ln.compteNumero, focus.compteNumero));
        }
        return true;
      }),
    }))
    .filter((sec) => sec.ecritures.length > 0);
}

function ComptaEditionsSwitcher({ activeTab }) {
  const nav = useComptaNav();
  if (!nav) return null;

  const { compteContext, journalFocus, clearFilters } = nav;
  const hasFilter = Boolean(
    compteContext ||
      journalFocus?.journalId ||
      journalFocus?.ecritureId ||
      journalFocus?.compteNumero,
  );

  const segments = [
    { id: 'balance', label: 'Balance' },
    { id: 'grandlivre', label: 'Grand livre' },
    { id: 'journal', label: 'Journal' },
    { id: 'rapprochement', label: 'Rapprochement bancaire mensuel' },
  ];

  return (
    <div
      style={{
        marginBottom: 16,
        padding: '12px 16px',
        borderRadius: 12,
        border: '1px solid var(--nv-border)',
        background: '#fff',
        boxShadow: '0 2px 10px rgba(15, 23, 42, 0.05)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div role="tablist" aria-label="Éditions comptables" style={COMPTA_EDITION_TABLIST}>
          {segments.map((seg) => {
            const active = activeTab === seg.id;
            return (
              <button
                key={seg.id}
                type="button"
                role="tab"
                aria-selected={active}
                title={`Afficher ${seg.label}`}
                onClick={() => nav.switchEdition(seg.id)}
                style={comptaEditionTabStyle(active)}
              >
                {seg.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, fontSize: 13 }}>
          {compteContext ? (
            <span style={{ color: 'var(--nv-muted)' }}>
              Compte{' '}
              <strong
                style={{
                  fontFamily: 'Consolas, ui-monospace, monospace',
                  color: 'var(--nv-text)',
                }}
              >
                {compteContext}
              </strong>
            </span>
          ) : (
            <span style={{ color: 'var(--nv-muted)', fontSize: 12 }}>
              Même compte conservé en passant d’une édition à l’autre
            </span>
          )}
          {journalFocus?.ecritureId ? (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '3px 8px',
                borderRadius: 6,
                background: '#eff6ff',
                color: '#0369a1',
              }}
            >
              Écriture ciblée
            </span>
          ) : null}
          {journalFocus?.journalId && !journalFocus?.ecritureId ? (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '3px 8px',
                borderRadius: 6,
                background: '#f0fdf4',
                color: '#047857',
              }}
            >
              Journal filtré
            </span>
          ) : null}
          {journalFocus?.compteNumero && !journalFocus?.journalId && !journalFocus?.ecritureId ? (
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                padding: '3px 8px',
                borderRadius: 6,
                background: '#fef3c7',
                color: '#92400e',
              }}
            >
              Compte filtré
            </span>
          ) : null}
          {journalFocus ? (
            <button
              type="button"
              onClick={() => nav.showAllJournals?.()}
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid var(--nv-border)',
                background: '#fff',
                color: 'var(--nv-text)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Tous les journaux
            </button>
          ) : null}
          {hasFilter ? (
            <button
              type="button"
              onClick={clearFilters}
              title="Réinitialiser filtres et contexte compte"
              style={{
                padding: '6px 12px',
                borderRadius: 8,
                border: '1px solid var(--nv-border)',
                background: '#fff',
                color: 'var(--nv-text)',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Tout afficher
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

const COMPTA_EDITIONS_PAGE = {
  width: '100%',
  maxWidth: 'none',
  alignSelf: 'stretch',
  flex: '1 1 auto',
  display: 'flex',
  flexDirection: 'column',
  minWidth: 0,
  boxSizing: 'border-box',
};

function ComptaEditionsShell({ activeTab, children }) {
  return (
    <section style={{ ...NV.card, ...COMPTA_EDITIONS_PAGE }}>
      <ComptaEditionsSwitcher activeTab={activeTab} />
      <div style={{ width: '100%', minWidth: 0, flex: 1 }}>{children}</div>
    </section>
  );
}

function editionPanelRoot(embedded) {
  return embedded ? { width: '100%', minWidth: 0, boxSizing: 'border-box' } : NV.card;
}

/** Styles type logiciel comptable (Sage / Cegid). */
const ECR = {
  font: 'Segoe UI, Tahoma, system-ui, sans-serif',
  mono: 'Consolas, "Liberation Mono", "Courier New", monospace',
  outerBorder: '2px solid #5a6b7d',
  line: '1px solid #8a9aab',
  titleBg: '#1a4d7c',
  titleFg: '#fff',
  fieldLabel: '#3d4f5f',
  fieldBg: '#fafbfc',
  gridHeadBg: '#c5d0dc',
  gridHeadFg: '#0f1c2e',
  rowBg: '#fff',
  rowAlt: '#f7f9fb',
  totalBg: '#dde4eb',
  okBg: '#e8f5e9',
  okFg: '#1b5e20',
  warnBg: '#fff3e0',
  warnFg: '#e65100',
};

function metaEcriture(ecriture, journaux) {
  const j = (journaux || []).find((x) => x && x.id === ecriture?.journalId);
  return {
    date: ecriture?.date,
    journalCode: ecriture?.journalCode || j?.code || '—',
    journalLibelle: ecriture?.journalLibelle || j?.libelle || '',
    piece:
      String(ecriture?.piece || '').trim() && ecriture?.piece !== 'SANS-PIECE'
        ? String(ecriture.piece).trim()
        : '',
    facture: String(ecriture?.numeroFacture || '').trim(),
    libelle: ecriture?.libelle || '',
  };
}

function cellGrid(borderRight = true) {
  return {
    padding: '5px 8px',
    borderBottom: ECR.line,
    borderRight: borderRight ? ECR.line : undefined,
    verticalAlign: 'middle',
    fontSize: 12,
    lineHeight: 1.35,
  };
}

function cellAmount(borderRight = true) {
  return {
    ...cellGrid(borderRight),
    textAlign: 'right',
    fontFamily: ECR.mono,
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    minWidth: 96,
  };
}

/** Lignes à plat pour affichage journal centralisateur. */
function journalRowsFromSection(sec, plan = [], journauxMap = null, compta = null) {
  const lettrables = compta ? buildComptesLettrablesExercice(compta) : null;
  const rows = [];
  for (const ec of sec.ecritures || []) {
    const jl = ec.journalCode || sec.journalCode || '—';
    const estAn = journauxMap
      ? ecritureEstJournalAn(ec, journauxMap)
      : isJournalAnCode(jl, sec.journalLibelle);
    const estLettree = ecritureEstLettree(ec);
    const suppressionInterdite = estAn || estLettree;
    for (let idx = 0; idx < (ec.lignes || []).length; idx += 1) {
      const ln = ec.lignes[idx];
      rows.push({
        key: `${ec.id}-${idx}`,
        ecritureId: ec.id,
        journalId: sec.journalId,
        suppressionInterdite,
        suppressionMotif: estAn ? 'an' : estLettree ? 'lettrage' : null,
        date: ec.date,
        journalCode: jl,
        compteNumero: ln.compteNumero,
        piece:
          String(ec.piece || '').trim() && ec.piece !== 'SANS-PIECE'
            ? String(ec.piece).trim()
            : '',
        numeroFacture: String(ec.numeroFacture || '').trim(),
        libelle: libelleMouvementLigne(plan, ln.compteNumero, ln.libelle, ec.libelle) || '—',
        debit: Number(ln.debit) || 0,
        credit: Number(ln.credit) || 0,
        lettrage: String(ln.lettrage || '').trim() || null,
        compteLettrable: lettrables
          ? compteEstLettrableExercice(compta, ln.compteNumero, lettrables)
          : compteEstClasseLettrable(ln.compteNumero, plan),
      });
    }
  }
  return rows;
}

const JOUR_TH = {
  background: ECR.gridHeadBg,
  color: ECR.gridHeadFg,
  fontWeight: 700,
  fontSize: 11,
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  padding: '7px 8px',
  borderBottom: ECR.line,
  borderRight: ECR.line,
  whiteSpace: 'nowrap',
  textAlign: 'left',
};

function jourTd(extra = {}, borderRight = true) {
  return {
    ...cellGrid(borderRight),
    verticalAlign: 'middle',
    ...extra,
  };
}

function jourTdCenter(extra = {}, borderRight = true) {
  return jourTd({ ...BAL.center, ...extra }, borderRight);
}

/** Trait de séparation entre écritures dans le journal. */
const JOUR_ECRITURE_SEP = '2px solid #3d4f5f';

function journalEcritureBorderTop(firstOfEc, rowIndex) {
  return firstOfEc && rowIndex > 0 ? { borderTop: JOUR_ECRITURE_SEP } : undefined;
}

function journalFilterChipStyle(active) {
  return comptaFilterChipStyle(active);
}

/** Filtre rapide par code journal (ACH, BQ, …). */
function JournalFilterBar({ catalog, activeJournalId }) {
  const nav = useComptaNav();
  if (!catalog?.length) return null;

  return (
    <div
      role="group"
      aria-label="Filtrer par journal"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
        marginBottom: 14,
        padding: '10px 12px',
        borderRadius: 10,
        border: '1px solid var(--nv-border)',
        background: 'var(--nv-surface-muted, #f8fafc)',
      }}
    >
      <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--nv-muted)', marginRight: 4 }}>
        Journal
      </span>
      <button
        type="button"
        title="Afficher tous les journaux"
        onClick={() => nav?.showAllJournals?.()}
        style={journalFilterChipStyle(!activeJournalId)}
      >
        Tous
      </button>
      {catalog.map((j) => {
        const active = activeJournalId === j.journalId;
        return (
          <button
            key={j.journalId}
            type="button"
            title={j.journalLibelle || j.journalCode}
            onClick={() => nav?.openJournalByJournalId?.(j.journalId)}
            style={journalFilterChipStyle(active)}
          >
            {j.journalCode}
            <span
              style={{
                marginLeft: 6,
                fontSize: 11,
                fontWeight: 500,
                opacity: 0.75,
                fontFamily: ECR.font,
              }}
            >
              ({j.ecritureCount})
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Journal centralisateur : DATE · JL · COMPTE · PIÈCE · N° FACTURE · LIBELLÉ · DÉBIT · CRÉDIT. */
function JournalComptableTable({
  sections,
  planComptable,
  compta = null,
  journaux = [],
  highlightEcritureId,
  focusCompte,
  readOnly = false,
  selectionJournalId = null,
  selectedEcritureIds = null,
  onToggleEcritureSelection,
  showColonneLet = false,
}) {
  const nav = useComptaNav();
  const plan = planComptable || [];
  const journauxMap = useMemo(
    () => new Map((journaux || []).filter((j) => j?.id).map((j) => [j.id, j])),
    [journaux],
  );
  const selection =
    !readOnly && selectedEcritureIds instanceof Set && typeof onToggleEcritureSelection === 'function';

  return (
    <>
      {sections.map((sec) => {
        const rows = journalRowsFromSection(sec, plan, journauxMap, compta);
        const journalEstAn = isJournalAnCode(sec.journalCode, sec.journalLibelle);
        const lineCountByEc = new Map();
        for (const r of rows) {
          lineCountByEc.set(r.ecritureId, (lineCountByEc.get(r.ecritureId) || 0) + 1);
        }
        const totalDebit = round2(rows.reduce((s, r) => s + r.debit, 0));
        const totalCredit = round2(rows.reduce((s, r) => s + r.credit, 0));

        return (
          <div key={sec.journalId} style={{ marginBottom: 28, width: '100%', minWidth: 0 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'baseline',
                flexWrap: 'wrap',
                gap: '6px 12px',
                marginBottom: 8,
                padding: '6px 10px',
                background: ECR.titleBg,
                color: ECR.titleFg,
                borderRadius: '2px 2px 0 0',
                fontFamily: ECR.font,
              }}
            >
              <ComptaTextLink
                title="Filtrer ce journal"
                onClick={nav ? () => nav.openJournalByJournalId(sec.journalId) : undefined}
                style={{
                  fontFamily: ECR.mono,
                  fontWeight: 700,
                  fontSize: 14,
                  letterSpacing: '0.06em',
                  color: nav ? '#93c5fd' : ECR.titleFg,
                }}
              >
                {sec.journalCode}
              </ComptaTextLink>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{sec.journalLibelle}</span>
              <span style={{ fontSize: 12, opacity: 0.85, marginLeft: 'auto' }}>
                {sec.ecritures.length} écriture{sec.ecritures.length !== 1 ? 's' : ''} · {rows.length}{' '}
                ligne{rows.length !== 1 ? 's' : ''}
              </span>
            </div>

            {rows.length === 0 ? (
              <p
                style={{
                  fontSize: 13,
                  color: 'var(--nv-muted)',
                  margin: 0,
                  padding: '12px 10px',
                  border: ECR.outerBorder,
                  borderTop: 'none',
                  background: '#fff',
                }}
              >
                Aucune écriture sur ce journal.
              </p>
            ) : (
              <div
                style={{
                  overflowX: 'auto',
                  border: ECR.outerBorder,
                  borderTop: 'none',
                  background: '#fff',
                  fontFamily: ECR.font,
                }}
              >
                <table
                  style={{
                    width: '100%',
                    minWidth: 820,
                    borderCollapse: 'collapse',
                    tableLayout: 'fixed',
                  }}
                >
                  <colgroup>
                    {selection ? <col style={{ width: 36 }} /> : null}
                    <col style={{ width: '8%' }} />
                    <col style={{ width: '5%' }} />
                    <col style={{ width: '9%' }} />
                    <col style={{ width: '9%' }} />
                    <col style={{ width: '10%' }} />
                    <col />
                    {showColonneLet ? <col style={{ width: 72 }} /> : null}
                    <col style={{ width: '10%' }} />
                    <col style={{ width: '10%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      {selection ? (
                        <th style={{ ...JOUR_TH, ...BAL.center, width: 36 }} aria-label="Sélection" />
                      ) : null}
                      <th style={{ ...JOUR_TH, ...BAL.center }}>Date</th>
                      <th style={{ ...JOUR_TH, ...BAL.center }}>Jl</th>
                      <th style={{ ...JOUR_TH, ...BAL.center }}>Compte</th>
                      <th style={{ ...JOUR_TH, ...BAL.center }}>Pièce</th>
                      <th style={{ ...JOUR_TH, ...BAL.center }}>N° facture</th>
                      <th style={{ ...JOUR_TH, ...BAL.left, borderRight: ECR.line }}>Libellé mouvement</th>
                      {showColonneLet ? (
                        <th style={{ ...JOUR_TH, ...BAL.center }}>LET</th>
                      ) : null}
                      <th style={{ ...JOUR_TH, textAlign: 'right' }}>Débit</th>
                      <th style={{ ...JOUR_TH, borderRight: 'none', textAlign: 'right' }}>Crédit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, idx) => {
                      const prevEc = idx > 0 ? rows[idx - 1].ecritureId : null;
                      const firstOfEc = r.ecritureId !== prevEc;
                      const hlEc =
                        highlightEcritureId && r.ecritureId === highlightEcritureId;
                      const hlCpt =
                        focusCompte &&
                        numerosCompteEgaux(r.compteNumero, focusCompte);
                      let blockNum = 1;
                      for (let i = 1; i <= idx; i += 1) {
                        if (rows[i].ecritureId !== rows[i - 1].ecritureId) blockNum += 1;
                      }
                      const zebra = blockNum % 2 === 1 ? ECR.rowBg : ECR.rowAlt;
                      const rowStyle = hlEc
                        ? { background: '#fffbeb' }
                        : hlCpt
                          ? { background: '#eff6ff' }
                          : fondLigneGroupeLettrage(
                              showColonneLet && r.compteLettrable ? r.lettrage : null,
                              zebra,
                            );
                      const sep = journalEcritureBorderTop(firstOfEc, idx);
                      return (
                        <tr
                          key={r.key}
                          id={hlEc && firstOfEc ? `jour-ec-${r.ecritureId}` : undefined}
                          style={rowStyle}
                        >
                          {selection && firstOfEc ? (
                            <td
                              rowSpan={lineCountByEc.get(r.ecritureId) || 1}
                              style={jourTdCenter({
                                ...sep,
                                verticalAlign: 'middle',
                                textAlign: 'center',
                                padding: '4px 6px',
                              })}
                            >
                              {(() => {
                                const lockedOtherJournal =
                                  selectionJournalId &&
                                  sec.journalId !== selectionJournalId;
                                const interdit = r.suppressionInterdite || journalEstAn;
                                const disabled = lockedOtherJournal || interdit;
                                return (
                                  <input
                                    type="checkbox"
                                    checked={
                                      !disabled &&
                                      selectedEcritureIds.has(r.ecritureId)
                                    }
                                    disabled={disabled}
                                    title={
                                      interdit
                                        ? r.suppressionMotif === 'lettrage'
                                          ? 'Écriture lettrée — suppression interdite (retirez le lettrage d’abord)'
                                          : 'Journal AN (à-nouveaux) — suppression interdite (conformité)'
                                        : lockedOtherJournal
                                          ? 'Sélection en cours sur un autre journal — terminez ou désélectionnez'
                                          : 'Sélectionner cette écriture (suppression par journal)'
                                    }
                                    aria-label={`Sélectionner écriture ${r.piece || r.ecritureId}`}
                                    onChange={(e) =>
                                      onToggleEcritureSelection(
                                        r.ecritureId,
                                        sec.journalId,
                                        e.target.checked,
                                      )
                                    }
                                  />
                                );
                              })()}
                            </td>
                          ) : null}
                          <td
                            style={jourTdCenter({
                              ...sep,
                              fontFamily: ECR.mono,
                              fontSize: 12,
                            })}
                          >
                            {formatDateFr(r.date)}
                          </td>
                          <td
                            style={jourTdCenter({
                              ...sep,
                              fontFamily: ECR.mono,
                              fontWeight: 700,
                              fontSize: 12,
                            })}
                          >
                            <ComptaTextLink
                              title="Filtrer ce journal"
                              onClick={
                                nav ? () => nav.openJournalByJournalId(r.journalId) : undefined
                              }
                              style={{ fontFamily: ECR.mono, fontWeight: 700 }}
                            >
                              {r.journalCode}
                            </ComptaTextLink>
                          </td>
                          <td
                            style={jourTdCenter({
                              ...sep,
                              fontFamily: ECR.mono,
                              fontWeight: 700,
                              fontSize: 12,
                            })}
                          >
                            <ComptaTextLink
                              title="Grand livre du compte"
                              onClick={
                                nav ? () => nav.openGrandLivreCompte(r.compteNumero) : undefined
                              }
                              style={{ fontFamily: ECR.mono, fontWeight: 700 }}
                            >
                              {r.compteNumero}
                            </ComptaTextLink>
                          </td>
                          <td
                            style={jourTdCenter({
                              ...sep,
                              fontFamily: ECR.mono,
                              fontSize: 12,
                            })}
                          >
                            <ComptaTextLink
                              title="Centrer sur cette pièce"
                              onClick={
                                nav
                                  ? () => nav.openJournalByEcriture(r.ecritureId, r.journalId)
                                  : undefined
                              }
                              style={{ fontFamily: ECR.mono }}
                            >
                              {r.piece || ''}
                            </ComptaTextLink>
                          </td>
                          <td
                            style={jourTdCenter({
                              ...sep,
                              fontFamily: ECR.mono,
                              fontSize: 12,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            })}
                            title={r.numeroFacture || undefined}
                          >
                            {r.numeroFacture || ''}
                          </td>
                          <td
                            style={jourTd({
                              ...BAL.left,
                              ...sep,
                              fontSize: 12,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            })}
                            title={r.libelle}
                          >
                            {r.libelle}
                          </td>
                          {showColonneLet ? (
                            <td
                              style={jourTdCenter({
                                ...sep,
                                ...styleCelluleCodeLettrage(
                                  r.compteLettrable ? r.lettrage : null,
                                ),
                              })}
                            >
                              {r.compteLettrable ? r.lettrage || '' : ''}
                            </td>
                          ) : null}
                          <td style={{ ...cellAmount(true), ...sep }}>
                            {r.debit > 0 ? formatMontant(r.debit) : ''}
                          </td>
                          <td style={{ ...cellAmount(false), ...sep }}>
                            {r.credit > 0 ? formatMontant(r.credit) : ''}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr style={{ background: ECR.totalBg }}>
                      <td
                        colSpan={(selection ? 1 : 0) + 6 + (showColonneLet ? 1 : 0)}
                        style={{
                          ...cellGrid(true),
                          fontWeight: 700,
                          textAlign: 'right',
                          fontSize: 11,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          borderTop: '2px solid #5a6b7d',
                        }}
                      >
                        Total journal {sec.journalCode}
                      </td>
                      <td
                        style={{
                          ...cellAmount(true),
                          fontWeight: 700,
                          borderTop: '2px solid #5a6b7d',
                        }}
                      >
                        {formatMontant(totalDebit)}
                      </td>
                      <td
                        style={{
                          ...cellAmount(false),
                          fontWeight: 700,
                          borderTop: '2px solid #5a6b7d',
                        }}
                      >
                        {formatMontant(totalCredit)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

/** Champ TTC : saisie libre au focus, format fr-FR (1 234,56) au blur. */
function AchatTtcInput({ value, disabled, rowIndex, onCommit, onKeyDown, onFocus }) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');

  const afficher = focused ? draft : formatMontantHtAffichage(value);

  return (
    <input
      type="text"
      inputMode="decimal"
      style={{
        ...S.input,
        width: '100%',
        minWidth: 96,
        textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
        fontFamily: 'Consolas, ui-monospace, monospace',
      }}
      disabled={disabled}
      data-achat-row={rowIndex}
      data-achat-field="ttc"
      value={afficher}
      placeholder="0,00"
      onFocus={() => {
        onFocus?.();
        setFocused(true);
        setDraft(htValeurPourEdition(value));
      }}
      onChange={(e) => {
        if (focused) setDraft(e.target.value);
      }}
      onBlur={(e) => {
        setFocused(false);
        if (disabled) return;
        const parsed = parseMontantSaisie(e.target.value);
        onCommit(parsed === '' ? '' : parsed);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !disabled) {
          const parsed = parseMontantSaisie(focused ? draft : e.currentTarget.value);
          onCommit(parsed === '' ? '' : parsed);
          setFocused(false);
        }
        onKeyDown?.(e);
      }}
    />
  );
}

/** Présentation type écriture comptable professionnelle. */
function tiersLibelleEcriture(ecriture, tiersLibelleProp = '') {
  const explicit = String(tiersLibelleProp || ecriture?.tiersLibelle || '').trim();
  if (explicit) return explicit;
  const frs = (ecriture?.lignes || []).find((ln) =>
    /^Fournisseur\s+/i.test(String(ln.libelle || '').trim()),
  );
  if (frs) return String(frs.libelle).replace(/^Fournisseur\s+/i, '').trim();
  return '';
}

function EcritureComptablePanel({
  ecriture,
  journaux,
  planComptable,
  compact = false,
  proposed = false,
  tiersLibelle: tiersLibelleProp = '',
}) {
  if (!ecriture) return null;
  const nav = useComptaNav();
  const meta = metaEcriture(ecriture, journaux);
  const lignes = ecriture.lignes || [];
  const tiersLibelle = tiersLibelleEcriture(ecriture, tiersLibelleProp);
  const afficherLibelleTiers =
    ecriture?.source === 'achat' || Boolean(String(tiersLibelleProp || '').trim());
  const totalDebit = round2(lignes.reduce((s, l) => s + (Number(l.debit) || 0), 0));
  const totalCredit = round2(lignes.reduce((s, l) => s + (Number(l.credit) || 0), 0));
  const balanced = totalDebit === totalCredit && totalDebit > 0;
  const ecart = round2(Math.abs(totalDebit - totalCredit));

  const fieldLabel = {
    display: 'block',
    fontSize: 10,
    fontWeight: 600,
    color: ECR.fieldLabel,
    marginBottom: 2,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
  };

  const thStyle = {
    ...cellGrid(true),
    background: ECR.gridHeadBg,
    color: ECR.gridHeadFg,
    fontWeight: 700,
    fontSize: 11,
    textAlign: 'left',
    padding: '6px 8px',
  };

  return (
    <div
      style={{
        marginTop: compact ? 0 : 6,
        fontFamily: ECR.font,
        border: ECR.outerBorder,
        borderRadius: 2,
        overflow: 'hidden',
        background: ECR.rowBg,
        boxShadow: compact ? 'none' : '0 2px 8px rgba(15, 35, 60, 0.12)',
        maxWidth: '100%',
      }}
    >
      {/* Barre titre journal */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          padding: '6px 10px',
          background: ECR.titleBg,
          color: ECR.titleFg,
          borderBottom: ECR.line,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, minWidth: 0 }}>
          <ComptaTextLink
            title="Voir toutes les écritures de ce journal"
            onClick={nav ? () => nav.openJournalByJournalId(ecriture.journalId) : undefined}
            style={{
              fontFamily: ECR.mono,
              fontWeight: 700,
              fontSize: 15,
              letterSpacing: '0.06em',
              color: nav ? 'var(--nv-accent)' : ECR.titleFg,
            }}
          >
            {meta.journalCode}
          </ComptaTextLink>
          <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.95 }}>
            {meta.journalLibelle || 'Journal'}
          </span>
          {proposed ? (
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                padding: '2px 8px',
                borderRadius: 2,
                background: 'rgba(255,255,255,0.2)',
                border: '1px solid rgba(255,255,255,0.35)',
              }}
            >
              Écriture proposée
            </span>
          ) : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          <span style={{ fontSize: 11, opacity: 0.9 }}>
            Pièce{' '}
            <ComptaTextLink
              title="Voir cette écriture dans le journal"
              onClick={
                nav
                  ? () => nav.openJournalByEcriture(ecriture.id, ecriture.journalId)
                  : undefined
              }
              style={{
                fontFamily: ECR.mono,
                fontWeight: 600,
                color: nav ? 'var(--nv-accent)' : ECR.titleFg,
                display: 'inline',
              }}
            >
              {meta.piece}
            </ComptaTextLink>
          </span>
          <span
            style={{
              fontSize: 10,
              fontWeight: 700,
              padding: '2px 8px',
              borderRadius: 2,
              background: balanced ? ECR.okBg : ECR.warnBg,
              color: balanced ? ECR.okFg : ECR.warnFg,
              border: `1px solid ${balanced ? '#a5d6a7' : '#ffcc80'}`,
            }}
          >
            {balanced ? 'ÉQUILIBRÉE' : `ÉCART ${formatMontant(ecart)}`}
          </span>
        </div>
      </div>

      {/* En-tête pièce : champs structurés */}
      <table
        style={{
          width: '100%',
          borderCollapse: 'collapse',
          background: ECR.fieldBg,
          borderBottom: ECR.line,
        }}
      >
        <tbody>
          <tr>
            <td style={{ ...cellGrid(true), width: '14%', background: ECR.fieldBg }}>
              <span style={fieldLabel}>Date comptable</span>
              <span style={{ fontFamily: ECR.mono, fontWeight: 600, fontSize: 13 }}>
                {formatDateFr(meta.date)}
              </span>
            </td>
            <td style={{ ...cellGrid(true), width: '14%', background: ECR.fieldBg }}>
              <span style={fieldLabel}>N° facture</span>
              <span style={{ fontFamily: ECR.mono, fontWeight: 600, fontSize: 13 }}>
                {meta.facture || ''}
              </span>
            </td>
            <td style={{ ...cellGrid(false), background: ECR.fieldBg }}>
              <span style={fieldLabel}>Libellé de l&apos;écriture</span>
              <span style={{ fontSize: 12, color: '#0f1c2e' }}>{meta.libelle || '—'}</span>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Grille mouvements */}
      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
        <colgroup>
          <col style={{ width: '11%' }} />
          <col style={{ width: '22%' }} />
          <col style={{ width: '11%' }} />
          <col style={{ width: '11%' }} />
          <col />
        </colgroup>
        <thead>
          <tr>
            <th style={{ ...thStyle, fontFamily: ECR.mono }}>Compte</th>
            <th style={thStyle}>Libellé tiers</th>
            <th style={{ ...thStyle, textAlign: 'right' }}>Débit</th>
            <th style={{ ...thStyle, textAlign: 'right', borderRight: ECR.line }}>Crédit</th>
            <th style={{ ...thStyle, borderRight: 'none' }}>Libellé ligne</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map((ln, idx) => {
            const intitule = afficherLibelleTiers
              ? tiersLibelle
              : libelleComptePcg(planComptable, ln.compteNumero) || '';
            const hasDebit = Number(ln.debit) > 0;
            const hasCredit = Number(ln.credit) > 0;
            return (
              <tr
                key={idx}
                style={{ background: idx % 2 === 0 ? ECR.rowBg : ECR.rowAlt }}
              >
                <td
                  style={{
                    ...cellGrid(true),
                    fontFamily: ECR.mono,
                    fontWeight: 700,
                  }}
                >
                  <ComptaTextLink
                    title="Grand livre du compte"
                    onClick={nav ? () => nav.openGrandLivreCompte(ln.compteNumero) : undefined}
                    style={{ fontFamily: ECR.mono, fontWeight: 700 }}
                  >
                    {ln.compteNumero}
                  </ComptaTextLink>
                </td>
                <td
                  style={{
                    ...cellGrid(true),
                    fontSize: 11,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                  title={intitule}
                >
                  {afficherLibelleTiers ? (
                    <span style={{ fontWeight: 600 }}>{intitule || '—'}</span>
                  ) : (
                    <ComptaTextLink
                      title="Voir le compte dans le plan PCG"
                      onClick={nav ? () => nav.openPlanCompte(ln.compteNumero) : undefined}
                    >
                      {intitule || '—'}
                    </ComptaTextLink>
                  )}
                </td>
                <td
                  style={{
                    ...cellAmount(true),
                    fontWeight: hasDebit ? 700 : 400,
                    color: hasDebit ? '#0f1c2e' : '#94a3b8',
                  }}
                >
                  {formatMontant(ln.debit || 0)}
                </td>
                <td
                  style={{
                    ...cellAmount(true),
                    fontWeight: hasCredit ? 700 : 400,
                    color: hasCredit ? '#0f1c2e' : '#94a3b8',
                  }}
                >
                  {formatMontant(ln.credit || 0)}
                </td>
                <td style={{ ...cellGrid(false), color: '#1e293b' }}>
                  {ln.libelle || '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr style={{ background: ECR.totalBg }}>
            <td
              colSpan={2}
              style={{
                ...cellGrid(true),
                fontWeight: 700,
                textAlign: 'right',
                fontSize: 11,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                borderTop: '2px solid #5a6b7d',
                borderBottom: '3px double #3d4f5f',
              }}
            >
              Totaux écriture
            </td>
            <td
              style={{
                ...cellAmount(true),
                fontWeight: 700,
                fontSize: 13,
                borderTop: '2px solid #5a6b7d',
                borderBottom: '3px double #3d4f5f',
                color: '#0f1c2e',
              }}
            >
              {formatMontant(totalDebit)}
            </td>
            <td
              style={{
                ...cellAmount(true),
                fontWeight: 700,
                fontSize: 13,
                borderTop: '2px solid #5a6b7d',
                borderBottom: '3px double #3d4f5f',
                color: '#0f1c2e',
              }}
            >
              {formatMontant(totalCredit)}
            </td>
            <td
              style={{
                ...cellGrid(false),
                borderTop: '2px solid #5a6b7d',
                borderBottom: '3px double #3d4f5f',
                fontSize: 11,
                color: ECR.fieldLabel,
                textAlign: 'right',
              }}
            >
              {lignes.length} ligne{lignes.length > 1 ? 's' : ''}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

const BAL = {
  frameBorder: '1px solid #e2e8f0',
  line: '1px solid #e2e8f0',
  sep: '2px solid #e2e8f0',
  headBg: '#f8fafc',
  headFg: 'var(--nv-text)',
  titleBg: '#f0f9ff',
  titleFg: 'var(--nv-text)',
  text: 'var(--nv-text)',
  muted: 'var(--nv-muted)',
  horsPlan: '#e11d48',
  num: {
    textAlign: 'right',
    fontFamily: 'Consolas, ui-monospace, monospace',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    color: 'var(--nv-text)',
  },
  center: {
    textAlign: 'center',
  },
  left: {
    textAlign: 'left',
  },
};

/** En-tête compte : n° + libellé plan PCG (aligné balance). */
function ComptePlanEntete({ compteNumero, compteLibelle, inPlan, aliasNumeros, classe, highlighted }) {
  const nav = useComptaNav();
  const horsPlan = !inPlan || !compteLibelle;
  const linkColor = horsPlan ? BAL.horsPlan : 'var(--nv-accent)';

  return (
    <h3
      style={{
        fontSize: 14,
        marginBottom: 6,
        marginTop: 0,
        padding: highlighted ? '6px 8px' : undefined,
        background: highlighted ? '#fffbeb' : undefined,
        outline: highlighted ? '2px solid #fcd34d' : undefined,
        borderRadius: highlighted ? 6 : undefined,
      }}
    >
      <span
        style={{
          display: 'inline-block',
          minWidth: 22,
          marginRight: 8,
          fontSize: 12,
          fontWeight: 700,
          color: horsPlan ? BAL.horsPlan : BAL.muted,
        }}
        title="Classe PCG"
      >
        {classe || '—'}
      </span>
      <ComptaTextLink
        title="Grand livre du compte"
        onClick={nav ? () => nav.openGrandLivreCompte(compteNumero) : undefined}
        style={{
          fontFamily: BAL.num.fontFamily,
          fontWeight: 700,
          color: linkColor,
        }}
      >
        {compteNumero}
      </ComptaTextLink>
      {aliasNumeros?.length ? (
        <span style={{ fontSize: 11, fontWeight: 500, color: BAL.muted, marginLeft: 6 }}>
          (fusionné : {aliasNumeros.join(', ')})
        </span>
      ) : null}
      {' — '}
      {compteLibelle ? (
        <ComptaTextLink
          title="Fiche du compte dans le plan PCG"
          onClick={nav ? () => nav.openPlanCompte(compteNumero) : undefined}
          style={{ fontWeight: 600, color: linkColor }}
        >
          {compteLibelle}
        </ComptaTextLink>
      ) : (
        <span style={{ color: BAL.horsPlan, fontWeight: 600, fontStyle: 'italic' }}>Hors plan PCG</span>
      )}
    </h3>
  );
}

function balTh(extra = {}, borderRight = true) {
  return {
    padding: '8px 10px',
    borderTop: BAL.line,
    borderBottom: BAL.line,
    borderRight: borderRight ? BAL.line : undefined,
    background: BAL.headBg,
    color: BAL.headFg,
    fontWeight: 700,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: '0.03em',
    whiteSpace: 'nowrap',
    ...extra,
  };
}

function balTd(extra = {}, borderRight = true) {
  return {
    padding: '8px 10px',
    borderBottom: BAL.line,
    borderRight: borderRight ? BAL.line : undefined,
    verticalAlign: 'middle',
    fontSize: 12,
    lineHeight: 1.35,
    color: BAL.text,
    ...extra,
  };
}

function balTdNum(extra = {}, borderRight = true) {
  return balTd({ ...BAL.num, ...extra }, borderRight);
}

function balThCenter(extra = {}, borderRight = true) {
  return balTh({ ...BAL.center, ...extra }, borderRight);
}

/** Affichage solde cumulé grand livre : montant + sens D/C. */
function formatSoldeCumuleGl(solde) {
  const s = round2(solde);
  if (s === 0) return '';
  const amt = formatMontant(Math.abs(s));
  return s > 0 ? `${amt} D` : `${amt} C`;
}

function balTdCenter(extra = {}, borderRight = true) {
  return balTd({ ...BAL.center, ...extra }, borderRight);
}

function BalanceGeneralePanel({
  balance,
  exerciceSnap,
  planComptable,
  balanceHighlightCompte,
  embedded = false,
}) {
  const nav = useComptaNav();
  const [classeFilter, setClasseFilter] = useState('');
  const [search, setSearch] = useState('');

  const { lignes = [], totaux = {}, exerciceN1 } = balance || {};
  const hasN1 = Boolean(totaux.hasN1);
  const codeN1 = exerciceN1?.codeExercice || 'N−1';
  const classesPresentes = useMemo(() => {
    const set = new Set(lignes.map((r) => r.classe).filter(Boolean));
    return ['1', '2', '3', '4', '5', '6', '7'].filter((cl) => set.has(cl));
  }, [lignes]);

  const lignesFiltrees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lignes.filter((r) => {
      if (classeFilter && r.classe !== classeFilter) return false;
      if (!q) return true;
      const blob = `${r.compteNumero} ${r.compteLibelle} ${r.classe}`.toLowerCase();
      return blob.includes(q);
    });
  }, [lignes, classeFilter, search]);

  const lignesParClasse = useMemo(
    () => groupBalanceLignesByClasse(lignesFiltrees),
    [lignesFiltrees],
  );

  const renderBalanceLigne = (r, rowBg) => {
    const horsPlan = !r.inPlan || !r.compteLibelle;
    const highlighted =
      balanceHighlightCompte && numerosCompteEgaux(r.compteNumero, balanceHighlightCompte);
    return (
      <tr
        key={r.compteNumero}
        id={`bal-${r.compteNumero}`}
        style={{
          background: highlighted ? '#fffbeb' : horsPlan ? '#fef2f2' : rowBg,
          outline: highlighted ? '2px solid #fcd34d' : undefined,
        }}
      >
        <td style={balTdCenter({ fontWeight: 700, color: horsPlan ? BAL.horsPlan : BAL.muted })}>
          {r.classe || '—'}
        </td>
        <td style={balTdCenter({ fontFamily: BAL.num.fontFamily, fontWeight: 700 })}>
          {compteLinkBtn(r.compteNumero, horsPlan)}
          {r.aliasNumeros?.length ? (
            <div style={{ fontSize: 10, fontWeight: 400, color: BAL.muted, marginTop: 2 }}>
              fusionné : {r.aliasNumeros.join(', ')}
            </div>
          ) : null}
        </td>
        <td style={balTd()}>
          {r.compteLibelle ? (
            compteLinkBtn(r.compteNumero, horsPlan, r.compteLibelle, 'plan')
          ) : (
            <span style={{ color: BAL.horsPlan, fontWeight: 600, fontStyle: 'italic' }}>Hors plan PCG</span>
          )}
        </td>
        <td style={tdNum()}>{formatMontant(r.totalDebit)}</td>
        <td style={tdNum()}>{formatMontant(r.totalCredit)}</td>
        <td style={tdNum({ fontWeight: r.soldeDebiteur > 0 ? 700 : 400 })}>
          {formatMontant(r.soldeDebiteur || 0)}
        </td>
        <td style={tdNum({ fontWeight: r.soldeCrediteur > 0 ? 700 : 400 }, !hasN1)}>
          {formatMontant(r.soldeCrediteur || 0)}
        </td>
        {hasN1 ? (
          <>
            <td style={tdNum()}>{formatMontant(r.soldeN1 ?? 0)}</td>
            <td style={tdNum({ fontWeight: 700 }, false)}>{formatMontant(r.variation ?? 0)}</td>
          </>
        ) : null}
      </tr>
    );
  };

  const exportBalanceCsv = () => {
    const rows = [];
    for (const grp of groupBalanceLignesByClasse(lignesFiltrees)) {
      for (const r of grp.lignes) {
        rows.push({
          classe: r.classe,
          compte: r.compteNumero,
          libelle: r.compteLibelle,
          debit: r.totalDebit,
          credit: r.totalCredit,
          soldeDebiteur: r.soldeDebiteur,
          soldeCrediteur: r.soldeCrediteur,
          solde: r.solde,
          soldeN1: r.soldeN1,
          variation: r.variation,
        });
      }
      rows.push({
        classe: grp.classe,
        compte: '',
        libelle: `TOTAL CLASSE ${grp.classe} — ${grp.label}`,
        debit: grp.totaux.debit,
        credit: grp.totaux.credit,
        soldeDebiteur: grp.totaux.soldeDebiteur,
        soldeCrediteur: grp.totaux.soldeCrediteur,
        solde: round2(grp.totaux.soldeDebiteur - grp.totaux.soldeCrediteur),
        soldeN1: grp.totaux.soldeN1,
        variation: grp.totaux.variation,
      });
    }
    const t = totaux;
    rows.push({
      classe: '',
      compte: '',
      libelle: 'TOTAUX GÉNÉRAUX',
      debit: t.debit,
      credit: t.credit,
      soldeDebiteur: t.soldeDebiteur,
      soldeCrediteur: t.soldeCrediteur,
      solde: t.ecart,
    });
    rows.push({
      classe: '',
      compte: '',
      libelle: 'RÉSULTAT CONTRÔLE (D − C)',
      debit: t.ecart,
      credit: '',
      soldeDebiteur: '',
      soldeCrediteur: '',
      solde: t.equilibree ? 'ÉQUILIBRÉE' : 'ÉCART',
    });
    rows.push({
      classe: '6',
      compte: '',
      libelle: 'TOTAL CHARGES CLASSE 6',
      debit: '',
      credit: '',
      soldeDebiteur: '',
      soldeCrediteur: '',
      solde: t.totalCharges6,
    });
    rows.push({
      classe: '7',
      compte: '',
      libelle: 'TOTAL PRODUITS CLASSE 7',
      debit: '',
      credit: '',
      soldeDebiteur: '',
      soldeCrediteur: '',
      solde: t.totalProduits7,
    });
    rows.push({
      classe: '',
      compte: '',
      libelle: 'RÉSULTAT (CLASSE 7 − CLASSE 6)',
      debit: '',
      credit: '',
      soldeDebiteur: '',
      soldeCrediteur: '',
      solde: t.resultat67,
    });
    downloadCsv(
      `balance-${exerciceSnap?.codeExercice || 'ex'}.csv`,
      exportCsv(rows, [
        { key: 'classe', label: 'Classe' },
        { key: 'compte', label: 'Compte' },
        { key: 'libelle', label: 'Libellé plan PCG' },
        { key: 'debit', label: 'Total débit' },
        { key: 'credit', label: 'Total crédit' },
        { key: 'soldeDebiteur', label: 'Solde débiteur' },
        { key: 'soldeCrediteur', label: 'Solde créditeur' },
        { key: 'solde', label: 'Solde (D − C)' },
        { key: 'soldeN1', label: 'Solde N-1' },
        { key: 'variation', label: 'Variation N / N-1' },
      ])
    );
  };

  const tdNum = (extra = {}, borderRight = true) => balTdNum(extra, borderRight);

  const openGrandLivreCompte = (compteNumero) => nav?.openGrandLivreCompte(compteNumero);
  const openJournalCompte = (compteNumero) => nav?.openJournalByCompte(compteNumero);

  const compteLinkBtn = (compteNumero, horsPlan, label = compteNumero, target = 'gl') => {
    const handlers = {
      gl: () => openGrandLivreCompte(compteNumero),
      journal: () => openJournalCompte(compteNumero),
      plan: () => nav?.openPlanCompte(compteNumero),
    };
    const titles = {
      gl: 'Voir le grand livre de ce compte',
      journal: 'Voir les écritures de ce compte dans le journal',
      plan: 'Voir le compte dans le plan comptable PCG',
    };
    const onClick = handlers[target];
    const title = titles[target];
    return (
      <button
        type="button"
        title={title}
        onClick={onClick}
        disabled={!nav}
        style={{
          background: 'none',
          border: 'none',
          padding: 0,
          margin: 0,
          font: 'inherit',
          fontFamily: label === compteNumero ? BAL.num.fontFamily : undefined,
          fontWeight: 700,
          color: horsPlan ? BAL.horsPlan : 'var(--nv-accent)',
          cursor: nav ? 'pointer' : 'default',
          textAlign: 'left',
          textDecoration: nav ? 'underline' : 'none',
        }}
      >
        {label}
      </button>
    );
  };

  return (
    <section style={editionPanelRoot(embedded)}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Balance générale</h2>
          <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: '6px 0 0' }}>
            Exercice {exerciceSnap?.codeExercice || '—'}
            {hasN1 ? ` · comparé à ${codeN1}` : ''} · libellés depuis l’onglet{' '}
            <strong>Plan comptable PCG</strong>
            {' · '}
            <span>Classes 1 à 7, comptes par n° croissant</span>
          </p>
        </div>
        <ComptaButton variant="secondary" onClick={exportBalanceCsv} disabled={!lignes.length}>
          Export CSV
        </ComptaButton>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: 10,
          marginBottom: 16,
        }}
      >
        {[
          { label: 'Comptes', value: String(totaux.nbComptes ?? lignes.length) },
          { label: 'Total débit', value: formatMontant(totaux.debit) },
          { label: 'Total crédit', value: formatMontant(totaux.credit) },
          {
            label: 'Contrôle D − C',
            value: totaux.equilibree ? formatMontant(0) : formatMontant(totaux.ecart),
          },
          {
            label: 'Résultat (cl. 7 − cl. 6)',
            value: formatMontant(totaux.resultat67 ?? 0),
            sub:
              totaux.totalProduits7 != null
                ? `P. ${formatMontant(totaux.totalProduits7)} − Ch. ${formatMontant(totaux.totalCharges6)}`
                : null,
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              border: '1px solid var(--nv-border)',
              background: '#fafafa',
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nv-muted)', textTransform: 'uppercase' }}>
              {kpi.label}
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, color: 'var(--nv-text)', marginTop: 4 }}>{kpi.value}</div>
            {kpi.sub ? (
              <div style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 4 }}>{kpi.sub}</div>
            ) : null}
          </div>
        ))}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12, alignItems: 'center' }}>
        <input
          type="search"
          placeholder="Rechercher compte ou libellé…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ ...S.input, maxWidth: 260, flex: '1 1 200px' }}
        />
        <select
          value={classeFilter}
          onChange={(e) => setClasseFilter(e.target.value)}
          style={{ ...S.input, width: 'auto', minWidth: 160 }}
        >
          <option value="">Toutes les classes</option>
          {classesPresentes.map((cl) => (
            <option key={cl} value={cl}>
              {PCG_CLASS_LABELS[cl] || `Classe ${cl}`}
            </option>
          ))}
        </select>
        <span style={{ fontSize: 12, color: 'var(--nv-muted)' }}>
          {lignesFiltrees.length} / {lignes.length} compte(s)
        </span>
      </div>

      <div
        style={{
          border: BAL.frameBorder,
          borderRadius: 2,
          overflow: 'hidden',
          background: '#fff',
          boxShadow: '0 1px 4px rgba(148, 163, 184, 0.15)',
        }}
      >
        <div
          style={{
            background: BAL.titleBg,
            color: BAL.titleFg,
            padding: '9px 14px',
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '0.06em',
            textTransform: 'uppercase',
            borderBottom: BAL.line,
          }}
        >
          Balance générale — {exerciceSnap?.codeExercice || '—'}
          {hasN1 ? ` · N−1 : ${codeN1}` : ''}
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720, margin: 0 }}>
            <thead>
              <tr>
                <th style={balThCenter({ width: 48 })}>Cl.</th>
                <th style={balThCenter({ width: 100 })}>Compte</th>
                <th style={balTh({ ...BAL.left })}>Libellé (plan PCG)</th>
                <th style={balTh({ ...BAL.num })}>Total débit</th>
                <th style={balTh({ ...BAL.num })}>Total crédit</th>
                <th style={balTh({ ...BAL.num })}>Solde déb.</th>
                <th style={balTh({ ...BAL.num }, !hasN1)}>Solde créd.</th>
                {hasN1 ? (
                  <>
                    <th style={balTh({ ...BAL.num })}>Solde N−1</th>
                    <th style={balTh({ ...BAL.num }, false)}>Var. N / N−1</th>
                  </>
                ) : null}
              </tr>
            </thead>
          <tbody>
            {lignesFiltrees.length === 0 ? (
              <tr>
                <td
                  colSpan={hasN1 ? 9 : 7}
                  style={balTd({ color: BAL.muted, textAlign: 'center', padding: 24 }, false)}
                >
                  {lignes.length === 0
                    ? 'Aucun compte mouvementé — saisissez ou importez des écritures.'
                    : 'Aucun compte ne correspond aux filtres.'}
                </td>
              </tr>
            ) : (
              lignesParClasse.map((grp) => (
                <Fragment key={`bal-cl-${grp.classe}`}>
                  <tr style={{ background: '#eef2f7' }}>
                    <td
                      colSpan={hasN1 ? 9 : 7}
                      style={balTd(
                        {
                          fontWeight: 800,
                          fontSize: 12,
                          textTransform: 'uppercase',
                          letterSpacing: '0.04em',
                          color: BAL.text,
                          paddingTop: 12,
                          paddingBottom: 8,
                        },
                        false,
                      )}
                    >
                      Classe {grp.classe} — {grp.label}
                      <span style={{ fontWeight: 500, textTransform: 'none', marginLeft: 10, color: BAL.muted }}>
                        {grp.lignes.length} compte{grp.lignes.length > 1 ? 's' : ''}
                      </span>
                    </td>
                  </tr>
                  {grp.lignes.map((r, idx) => renderBalanceLigne(r, idx % 2 === 0 ? '#fff' : '#f8fafc'))}
                  <tr style={{ fontWeight: 700, background: '#f8fafc', color: BAL.text }}>
                    <td colSpan={3} style={balTd({ fontWeight: 700, fontStyle: 'italic' })}>
                      Total classe {grp.classe}
                    </td>
                    <td style={tdNum({ fontWeight: 700 })}>{formatMontant(grp.totaux.debit)}</td>
                    <td style={tdNum({ fontWeight: 700 })}>{formatMontant(grp.totaux.credit)}</td>
                    <td style={tdNum({ fontWeight: 700 })}>{formatMontant(grp.totaux.soldeDebiteur)}</td>
                    <td style={tdNum({ fontWeight: 700 }, !hasN1)}>{formatMontant(grp.totaux.soldeCrediteur)}</td>
                    {hasN1 ? (
                      <>
                        <td style={tdNum({ fontWeight: 700 })}>
                          {grp.totaux.soldeN1 != null ? formatMontant(grp.totaux.soldeN1) : '—'}
                        </td>
                        <td style={tdNum({ fontWeight: 700 }, false)}>
                          {grp.totaux.variation != null ? formatMontant(grp.totaux.variation) : '—'}
                        </td>
                      </>
                    ) : null}
                  </tr>
                </Fragment>
              ))
            )}
          </tbody>
          {lignes.length > 0 ? (
            <tfoot>
              <tr style={{ fontWeight: 700, background: '#f8fafc', color: BAL.text }}>
                <td colSpan={3} style={balTd({ fontWeight: 700, borderTop: BAL.sep })}>
                  Totaux généraux
                </td>
                <td style={tdNum({ fontWeight: 700, borderTop: BAL.sep })}>{formatMontant(totaux.debit)}</td>
                <td style={tdNum({ fontWeight: 700, borderTop: BAL.sep })}>{formatMontant(totaux.credit)}</td>
                <td style={tdNum({ fontWeight: 700, borderTop: BAL.sep })}>{formatMontant(totaux.soldeDebiteur)}</td>
                <td style={tdNum({ fontWeight: 700, borderTop: BAL.sep }, !hasN1)}>{formatMontant(totaux.soldeCrediteur)}</td>
                {hasN1 ? <td colSpan={2} style={balTd({ borderTop: BAL.sep }, false)} /> : null}
              </tr>
              <tr
                style={{
                  fontWeight: 700,
                  background: totaux.equilibree ? '#f0fdf4' : '#fff7ed',
                  color: BAL.text,
                }}
              >
                <td colSpan={3} style={balTd({ fontWeight: 700 })}>Résultat contrôle</td>
                <td colSpan={2} style={balTd({ textAlign: 'right', fontWeight: 700 })}>
                  {totaux.equilibree ? (
                    <>ÉQUILIBRÉE · {formatMontant(totaux.debit)} = {formatMontant(totaux.credit)}</>
                  ) : (
                    <>ÉCART · {formatMontant(totaux.debit)} ≠ {formatMontant(totaux.credit)}</>
                  )}
                </td>
                <td colSpan={2} style={tdNum({ fontWeight: 800 })}>
                  {formatMontant(totaux.ecart)}
                </td>
                {hasN1 ? <td colSpan={2} style={balTd({}, false)} /> : null}
              </tr>
              <tr style={{ fontWeight: 700, background: '#f0f9ff', color: BAL.text }}>
                <td colSpan={3} style={balTd({ fontWeight: 700 })}>Total charges — classe 6</td>
                <td colSpan={2} style={balTd({ textAlign: 'right', fontWeight: 700 })}>Mouvement net (D − C)</td>
                <td colSpan={2} style={tdNum({ fontWeight: 800 })}>{formatMontant(totaux.totalCharges6 ?? 0)}</td>
                {hasN1 ? (
                  <>
                    <td style={tdNum({ fontWeight: 800 })}>{formatMontant(0)}</td>
                    <td style={tdNum({ fontWeight: 800 }, false)}>{formatMontant(0)}</td>
                  </>
                ) : null}
              </tr>
              <tr style={{ fontWeight: 700, background: '#f0fdf4', color: BAL.text }}>
                <td colSpan={3} style={balTd({ fontWeight: 700 })}>Total produits — classe 7</td>
                <td colSpan={2} style={balTd({ textAlign: 'right', fontWeight: 700 })}>Mouvement net (C − D)</td>
                <td colSpan={2} style={tdNum({ fontWeight: 800 })}>{formatMontant(totaux.totalProduits7 ?? 0)}</td>
                {hasN1 ? (
                  <>
                    <td style={tdNum({ fontWeight: 800 })}>{formatMontant(0)}</td>
                    <td style={tdNum({ fontWeight: 800 }, false)}>{formatMontant(0)}</td>
                  </>
                ) : null}
              </tr>
              <tr
                style={{
                  fontWeight: 800,
                  background: totaux.resultatBenefice ? '#f0fdf4' : '#fff1f2',
                  color: BAL.text,
                }}
              >
                <td colSpan={3} style={balTd({ fontWeight: 800, borderBottom: 'none' })}>
                  Résultat (classe 7 − classe 6)
                </td>
                <td colSpan={2} style={balTd({ textAlign: 'right', fontWeight: 800, borderBottom: 'none' })}>
                  {formatMontant(totaux.totalProduits7 ?? 0)} − {formatMontant(totaux.totalCharges6 ?? 0)}
                </td>
                <td colSpan={2} style={tdNum({ fontWeight: 800, fontSize: 14, borderBottom: 'none' })}>
                  {formatMontant(totaux.resultat67 ?? 0)}
                  <span style={{ fontWeight: 600, marginLeft: 8, fontSize: 12 }}>
                    {totaux.resultatBenefice ? 'Bénéfice' : 'Perte'}
                  </span>
                </td>
                {hasN1 ? (
                  <>
                    <td style={tdNum({ fontWeight: 800, borderBottom: 'none' })}>
                      {formatMontant(totaux.resultat67N1 ?? 0)}
                    </td>
                    <td style={tdNum({ fontWeight: 800, borderBottom: 'none' }, false)}>
                      {formatMontant(
                        round2((totaux.resultat67 ?? 0) - (totaux.resultat67N1 ?? 0)),
                      )}
                    </td>
                  </>
                ) : null}
              </tr>
            </tfoot>
          ) : null}
        </table>
        </div>
      </div>
    </section>
  );
}

export default function ComptabiliteGeneraleView() {
  const { user, currentSociete } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const patchComptaUrl = useCallback(
    (updates) => {
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          for (const [key, val] of Object.entries(updates)) {
            if (val == null || val === '') p.delete(key);
            else p.set(key, String(val));
          }
          return p;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const tabParam = searchParams.get('tab');
  const tab = COMPTA_TAB_IDS.has(tabParam) ? tabParam : DEFAULT_COMPTA_TAB;

  const setTab = useCallback(
    (next) => {
      const updates = { tab: next === DEFAULT_COMPTA_TAB ? null : next };
      if (next !== 'rapprochement') updates.mois = null;
      if (!['grandlivre', 'balance', 'journal', 'rapprochement'].includes(next)) {
        updates.compte = null;
      }
      patchComptaUrl(updates);
    },
    [patchComptaUrl],
  );

  const saisieParam = searchParams.get('saisie');
  const saisieKind = SAISIE_KIND_IDS.has(saisieParam) ? saisieParam : 'achats';

  const setSaisieKind = useCallback(
    (next) => {
      patchComptaUrl({ saisie: next === 'achats' ? null : next });
    },
    [patchComptaUrl],
  );

  const compteUrl = searchParams.get('compte')?.trim() || null;
  const moisUrl = searchParams.get('mois')?.trim() || null;

  const setMoisUrl = useCallback(
    (ym) => patchComptaUrl({ mois: ym || null }),
    [patchComptaUrl],
  );
  const [planSearch, setPlanSearch] = useState('');
  const [planClasse, setPlanClasse] = useState('');
  const [planGrouped, setPlanGrouped] = useState(true);
  const [compta, setCompta] = useState(null);
  const [comptaN1, setComptaN1] = useState(null);
  const [exerciceN1Snap, setExerciceN1Snap] = useState(null);
  const [fiscal, setFiscal] = useState(null);
  const [exerciceSnap, setExerciceSnap] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [tick, setTick] = useState(0);
  const [savingCorrections, setSavingCorrections] = useState(false);
  const [editionCorrigerPlan, setEditionCorrigerPlan] = useState(false);
  const [comptaConfirm, setComptaConfirm] = useState(null);
  const [glCompteFocus, setGlCompteFocus] = useState(() => compteUrl);
  const [glSelectedEcritureId, setGlSelectedEcritureId] = useState(null);
  const [glSaisieEditionId, setGlSaisieEditionId] = useState(null);
  const [glSaisieEditionKind, setGlSaisieEditionKind] = useState(null);
  const [lettrageCompteFocus, setLettrageCompteFocus] = useState(null);
  const [rapprochementCompteFocus, setRapprochementCompteFocus] = useState(() => compteUrl);
  const [journalFocus, setJournalFocus] = useState(null);
  /** Sélection pour suppression : un seul journal à la fois. */
  const [journalSelection, setJournalSelection] = useState(() => ({
    journalId: null,
    ids: new Set(),
  }));
  const [balanceHighlightCompte, setBalanceHighlightCompte] = useState(null);
  const [planCompteFocus, setPlanCompteFocus] = useState(null);
  const glCompteAnchorRef = useRef(null);
  const journalAnchorRef = useRef(null);
  const achatsTableRef = useRef(null);
  const [brouillardFocusRow, setBrouillardFocusRow] = useState(0);
  const [brouillardFocusField, setBrouillardFocusField] = useState('date');
  const brouillardNavRef = useRef({ row: 0, field: 'date', compta: null });
  const suppressReloadRef = useRef(false);

  const societeCode = useMemo(() => readSocCode(currentSociete), [currentSociete]);
  const exerciceActifId = useMemo(() => {
    if (!user?.id || !societeCode) return null;
    const snap = getExercicesHubSnapshot(user.id, societeCode);
    return snap?.activeId || null;
  }, [user?.id, societeCode, tick]);

  const exercicePrecedentId = useMemo(() => {
    if (!user?.id || !societeCode || !exerciceActifId) return null;
    const snap = getExercicesHubSnapshot(user.id, societeCode);
    const prec = hubFindExercicePrecedent(snap.exercices, exerciceActifId);
    return prec?.id || null;
  }, [user?.id, societeCode, exerciceActifId, tick]);

  const readOnly = exerciceSnap?.statut === 'cloture';

  const reload = useCallback(() => setTick((t) => t + 1), []);

  const closeComptaConfirm = useCallback(() => {
    setComptaConfirm(null);
  }, []);

  const comptaConfirmActionRef = useRef(null);

  const openComptaConfirm = useCallback((impact, onConfirm) => {
    comptaConfirmActionRef.current = onConfirm;
    setComptaConfirm({ impact, busy: false, confirmChecked: false });
  }, []);

  const runComptaConfirm = useCallback(async () => {
    const action = comptaConfirmActionRef.current;
    if (!action) return;
    setComptaConfirm((prev) => (prev ? { ...prev, busy: true } : null));
    try {
      await action();
      comptaConfirmActionRef.current = null;
      setComptaConfirm(null);
    } catch (e) {
      toast.error(e?.message || 'Action impossible');
      setComptaConfirm((prev) => (prev ? { ...prev, busy: false } : null));
    }
  }, []);

  useEffect(() => {
    setGlCompteFocus(null);
    setJournalFocus(null);
    setBalanceHighlightCompte(null);
    setPlanCompteFocus(null);
    if (!user?.id || !societeCode || !exerciceActifId) {
      setCompta(null);
      setComptaN1(null);
      setExerciceN1Snap(null);
      setFiscal(null);
      setExerciceSnap(null);
      return;
    }
    suppressReloadRef.current = true;
    const r = readExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, {
      skipSideEffectPersist: true,
    });
    if (!r.success) {
      suppressReloadRef.current = false;
      setLoadError(r.error || 'Lecture impossible');
      return;
    }
    setLoadError('');
    const draft = JSON.parse(JSON.stringify(r.comptabilite));
    ensureAuxiliairesTiers(draft);
    const planBefore = JSON.stringify(draft.planComptable || []);
    syncAuxiliairesToPlanComptable(draft);
    const planSynced = JSON.stringify(draft.planComptable || []) !== planBefore;
    const { compta: withTva, changed: tvaAssocChanged } = ensureComptesProduitTvaAssociation(draft);
    normalizeSaisieAchatsStatuts(withTva);
    normalizeSaisiePeriodiques(withTva);
    normalizeSaisieImmobilisations(withTva);
    normalizeSaisieEmprunts(withTva);
    normalizeSaisieVentesStatuts(withTva);
    normalizeSaisieEcrituresStatuts(withTva);
    const { compta: libReg, changed: libChanged } = regularizeComptaEcrituresLibelles(withTva);
    const { compta: aligned, changed: numsChanged } = alignComptabiliteNumerosComptes(libReg);
    const { compta: loaded, removed: odDoublonsSupprimes } = purgerDoublonsOdRegulPlanPcg(aligned);
    setCompta(loaded);
    setFiscal(r.fiscal);
    setExerciceSnap(r.exerciceSnapshot);
    const needsPersist =
      (libChanged || planSynced || tvaAssocChanged || numsChanged || odDoublonsSupprimes > 0) &&
      r.exerciceSnapshot?.statut !== 'cloture';
    if (needsPersist) {
      persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, loaded);
    }
    if (odDoublonsSupprimes > 0) {
      toast.info(
        `${odDoublonsSupprimes} OD de régularisation plan PCG en double supprimée(s).`,
      );
    }
    queueMicrotask(() => {
      suppressReloadRef.current = false;
    });
  }, [user?.id, societeCode, exerciceActifId, tick]);

  const planComptableSig = useMemo(
    () =>
      (compta?.planComptable || [])
        .map((c) => c.numero)
        .sort()
        .join('|'),
    [compta?.planComptable],
  );

  useEffect(() => {
    if (!compta || !['journal', 'grandlivre', 'balance', 'rapprochement'].includes(tab)) return;
    setCompta((prev) => {
      if (!prev) return prev;
      const { compta: next, changed } = regularizeComptaEcrituresLibelles(prev);
      return changed ? next : prev;
    });
  }, [tab, planComptableSig]);

  useEffect(() => {
    if (!user?.id || !societeCode || !exercicePrecedentId) {
      setComptaN1(null);
      setExerciceN1Snap(null);
      return;
    }
    const snap = getExercicesHubSnapshot(user.id, societeCode);
    const prec = snap.exercices.find((ex) => ex.id === exercicePrecedentId);
    const r = readExerciceComptabiliteHub(user.id, societeCode, exercicePrecedentId);
    setExerciceN1Snap(prec || null);
    setComptaN1(r.success ? r.comptabilite : null);
  }, [user?.id, societeCode, exercicePrecedentId, tick]);

  const patchCompta = useCallback((updater) => {
    setCompta((prev) => {
      const draft = typeof updater === 'function' ? updater(prev) : updater;
      const next = JSON.parse(JSON.stringify(draft));
      ensureAuxiliairesTiers(next);
      syncAuxiliairesToPlanComptable(next);
      return next;
    });
  }, []);

  const persistComptaSilent = useCallback(async () => {
    if (!user?.id || !societeCode || !exerciceActifId || readOnly || !compta) {
      return { success: false };
    }
    const payload = JSON.parse(JSON.stringify(compta));
    ensureAuxiliairesTiers(payload);
    syncAuxiliairesToPlanComptable(payload);
    const { compta: toSave } = alignComptabiliteNumerosComptes(payload);
    const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, toSave);
    if (r.success) {
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
    }
    return r;
  }, [user?.id, societeCode, exerciceActifId, readOnly, compta]);

  const { saveStatus } = useDebouncedAutosave({
    enabled: Boolean(exerciceActifId && compta && !readOnly),
    resetKey: exerciceActifId,
    deps: [compta],
    onPersist: persistComptaSilent,
    suppressReloadRef,
  });

  /** Lettrage : pas de resync auxiliaires/plan (champ lettrage seul) — évite le lag clavier. */
  const patchComptaLettrage = useCallback((next) => {
    suppressReloadRef.current = true;
    setCompta(next);
    queueMicrotask(() => {
      suppressReloadRef.current = false;
    });
  }, []);

  const updateCompta = patchCompta;
  const updateComptaLettrage = patchComptaLettrage;

  useEffect(() => {
    const bump = () => {
      if (suppressReloadRef.current) return;
      reload();
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, [reload, suppressReloadRef]);

  const journalEdition = useMemo(() => (compta ? buildJournalEdition(compta) : []), [compta]);
  const grandLivre = useMemo(() => (compta ? buildGrandLivreEdition(compta) : []), [compta]);
  /** Grand livre paginé : un seul compte affiché à la fois. */
  const glCompteActif = useMemo(
    () => resolveGrandLivreCompteActif(grandLivre, glCompteFocus),
    [grandLivre, glCompteFocus],
  );
  const grandLivrePageIndex = useMemo(
    () => grandLivreComptePageIndex(grandLivre, glCompteActif),
    [grandLivre, glCompteActif],
  );
  const grandLivrePage = useMemo(() => {
    if (!glCompteActif || grandLivrePageIndex < 0) return null;
    return grandLivre[grandLivrePageIndex] ?? null;
  }, [grandLivre, glCompteActif, grandLivrePageIndex]);
  const grandLivreAffiche = useMemo(
    () => (grandLivrePage ? [grandLivrePage] : []),
    [grandLivrePage],
  );

  /** Dérivés du compte paginé — toujours après `glCompteActif` (pas de useMemo : évite TDZ si réordonnancement). */
  const glCompteLettrable = Boolean(
    compta && glCompteActif && compteEstLettrableExercice(compta, glCompteActif),
  );
  const glCompteRapprochable = Boolean(
    compta && glCompteActif && compteEligibleRapprochementBancaire(compta, glCompteActif),
  );

  useEffect(() => {
    if (tab !== 'lettrage') setLettrageCompteFocus(null);
  }, [tab]);

  const indexPointageGl512 = useMemo(() => {
    if (!compta || !glCompteActif || !isCompteBanque512(glCompteActif)) return null;
    return indexPointagesRapprochementGrandLivre(compta, glCompteActif);
  }, [compta, glCompteActif]);

  const journalEditionAffiche = useMemo(
    () => filterJournalEdition(journalEdition, journalFocus),
    [journalEdition, journalFocus],
  );

  const journalShowColonneLet = useMemo(() => {
    if (!compta) return false;
    return buildComptesLettrablesExercice(compta).size > 0;
  }, [compta]);

  const lettrageNonLettreCount = useMemo(
    () => (compta ? buildSyntheseLettrageClasse4(compta).totaux.nonLettrees : 0),
    [compta],
  );

  const journalCatalog = useMemo(
    () =>
      journalEdition.map((sec) => ({
        journalId: sec.journalId,
        journalCode: sec.journalCode,
        journalLibelle: sec.journalLibelle,
        ecritureCount: sec.ecritures.length,
      })),
    [journalEdition],
  );

  const journalSelectionJournalId = journalSelection.journalId;
  const journalSelectedEcritureIds = journalSelection.ids;

  const journalSelectionMeta = useMemo(() => {
    if (!journalSelectionJournalId) return null;
    const sec = journalEdition.find((s) => s.journalId === journalSelectionJournalId);
    return {
      journalId: journalSelectionJournalId,
      journalCode: sec?.journalCode || '—',
      journalLibelle: sec?.journalLibelle || '',
    };
  }, [journalEdition, journalSelectionJournalId]);

  const journalEcritureIdsPourJournal = useCallback(
    (journalId) => {
      if (!journalId) return [];
      const sec = journalEdition.find((s) => s.journalId === journalId);
      const raw = (sec?.ecritures || []).map((ec) => ec.id).filter(Boolean);
      if (!compta) return raw;
      return filtrerEcrituresSupprimables(compta, raw).ids;
    },
    [journalEdition, compta],
  );

  const journalSelectionSupprimablesCount = useMemo(() => {
    if (!compta) return 0;
    return filtrerEcrituresSupprimables(compta, [...journalSelectedEcritureIds]).ids.length;
  }, [compta, journalSelectedEcritureIds]);

  const journalEditionAfficheSelection = useMemo(() => {
    if (journalSelectionJournalId && journalSelectedEcritureIds.size > 0) {
      return journalEdition.filter((sec) => sec.journalId === journalSelectionJournalId);
    }
    return journalEditionAffiche;
  }, [
    journalEdition,
    journalEditionAffiche,
    journalSelectionJournalId,
    journalSelectedEcritureIds.size,
  ]);

  const clearJournalSelection = useCallback(() => {
    setJournalSelection({ journalId: null, ids: new Set() });
  }, []);

  useEffect(() => {
    setJournalSelection((prev) => {
      if (!prev.journalId || prev.ids.size === 0) return prev;
      const allowed = new Set(journalEcritureIdsPourJournal(prev.journalId));
      const next = new Set([...prev.ids].filter((id) => allowed.has(id)));
      if (next.size === prev.ids.size) return prev;
      if (next.size === 0) return { journalId: null, ids: new Set() };
      return { ...prev, ids: next };
    });
  }, [journalEdition, journalEcritureIdsPourJournal]);

  useEffect(() => {
    if (tab !== 'journal') return;
    if (!journalSelectionJournalId || journalSelectedEcritureIds.size === 0) return;
    if (
      journalFocus?.journalId === journalSelectionJournalId &&
      !journalFocus?.ecritureId &&
      !journalFocus?.compteNumero
    ) {
      return;
    }
    setJournalFocus({ journalId: journalSelectionJournalId });
    setGlCompteFocus(null);
    setBalanceHighlightCompte(null);
    setPlanCompteFocus(null);
  }, [
    tab,
    journalSelectionJournalId,
    journalSelectedEcritureIds.size,
    journalFocus?.journalId,
    journalFocus?.ecritureId,
    journalFocus?.compteNumero,
  ]);

  const toggleJournalEcritureSelection = useCallback(
    (ecritureId, journalId, checked) => {
    if (!ecritureId || !journalId) return;
    if (checked) {
      const ec = (compta?.ecritures || []).find((e) => e?.id === ecritureId);
      const jMap = new Map((compta?.journaux || []).filter((j) => j?.id).map((j) => [j.id, j]));
      if (ec && ecritureEstJournalAn(ec, jMap)) {
        toast.error('Les écritures du journal AN (à-nouveaux) ne peuvent pas être supprimées.');
        return;
      }
      if (ec && ecritureEstLettree(ec)) {
        toast.error(
          'Les écritures lettrées ne peuvent pas être supprimées — retirez le lettrage (onglet Lettrage) d’abord.',
        );
        return;
      }
      setJournalSelection((prev) => {
        if (prev.journalId && prev.journalId !== journalId) {
          return { journalId, ids: new Set([ecritureId]) };
        }
        const next = new Set(prev.ids);
        next.add(ecritureId);
        return { journalId, ids: next };
      });
      setJournalFocus({ journalId });
      setGlCompteFocus(null);
      setBalanceHighlightCompte(null);
      setPlanCompteFocus(null);
      return;
    }
    setJournalSelection((prev) => {
      if (prev.journalId !== journalId) return prev;
      const next = new Set(prev.ids);
      next.delete(ecritureId);
      if (next.size === 0) return { journalId: null, ids: new Set() };
      return { ...prev, ids: next };
    });
  },
    [compta],
  );

  const selectAllEcrituresJournalActif = useCallback(() => {
    const jid = journalSelectionJournalId || journalFocus?.journalId;
    if (!jid) {
      toast.info('Cochez une écriture ou filtrez un journal pour sélectionner par journal.');
      return;
    }
    const ids = journalEcritureIdsPourJournal(jid);
    if (!ids.length) {
      const sec = journalEdition.find((s) => s.journalId === jid);
      if (sec && isJournalAnCode(sec.journalCode, sec.journalLibelle)) {
        toast.info('Le journal AN (à-nouveaux) ne peut pas être supprimé (conformité).');
      } else {
        toast.info('Aucune écriture supprimable sur ce journal.');
      }
      return;
    }
    setJournalSelection({ journalId: jid, ids: new Set(ids) });
    setJournalFocus({ journalId: jid });
    setGlCompteFocus(null);
    setBalanceHighlightCompte(null);
    setPlanCompteFocus(null);
  }, [
    journalSelectionJournalId,
    journalFocus?.journalId,
    journalEcritureIdsPourJournal,
    journalEdition,
  ]);

  const balance = useMemo(
    () =>
      compta
        ? buildBalanceEdition(compta, { comptaN1, exerciceN1Snap })
        : { lignes: [], totaux: {}, exerciceN1: null },
    [compta, comptaN1, exerciceN1Snap],
  );

  const lignesHorsPlanEditions = useMemo(
    () => (balance?.lignes || []).filter((r) => !r.inPlan || !r.compteLibelle),
    [balance],
  );
  const nbSansPlanEditions = balance?.totaux?.nbSansPlan ?? 0;

  useEffect(() => {
    if (!EDITION_TAB_IDS.includes(tab)) setEditionCorrigerPlan(false);
  }, [tab]);

  const achatsBrouillard = useMemo(
    () =>
      (compta?.saisieAchats || []).filter((l) => l.statut === SAISIE_ACHAT_STATUT.BROUILLARD),
    [compta],
  );

  const achatsBrouillardPartition = useMemo(() => {
    if (!compta) return { presentes: [], enCours: [] };
    return partitionBrouillardParValidation(achatsBrouillard, (l) =>
      validerLigneAchatPourBrouillon(compta, l).ok,
    );
  }, [compta, achatsBrouillard]);

  const achatsBrouillardGroups = useMemo(
    () =>
      [
        {
          key: 'encours',
          variant: 'encours',
          title: 'Saisie en cours',
          items: achatsBrouillardPartition.enCours,
        },
        {
          key: 'presentes',
          variant: 'presentes',
          title: 'Lignes déjà présentes',
          items: achatsBrouillardPartition.presentes,
        },
      ].filter((g) => g.items.length > 0),
    [achatsBrouillardPartition],
  );

  const achatsBrouillardNavIndices = useMemo(() => {
    const ids = [];
    for (const g of achatsBrouillardGroups) {
      for (const l of g.items) ids.push(l.id);
    }
    return brouillardRowIndicesFromDisplayOrder(compta?.saisieAchats, ids);
  }, [achatsBrouillardGroups, compta?.saisieAchats]);

  const periodiquesBrouillard = useMemo(
    () => (compta?.saisiePeriodiques || []).filter(Boolean),
    [compta?.saisiePeriodiques],
  );

  const immobilisationsBrouillard = useMemo(
    () => (compta?.immobilisations || []).filter(Boolean),
    [compta?.immobilisations],
  );

  const empruntsBrouillard = useMemo(
    () => (compta?.emprunts || []).filter(Boolean),
    [compta?.emprunts],
  );

  const ventesBrouillard = useMemo(
    () =>
      (compta?.saisieVentes || []).filter((l) => l.statut === SAISIE_VENTE_STATUT.BROUILLARD),
    [compta?.saisieVentes],
  );

  const odBrouillard = useMemo(
    () => listSaisiesEcrituresBrouillardParJournal(compta, [JOURNAL_SAISIE_MANUELLE.OD]),
    [compta],
  );

  const tresorerieBrouillard = useMemo(
    () => listSaisiesEcrituresBrouillardParJournal(compta, [JOURNAL_SAISIE_MANUELLE.BANQUE]),
    [compta],
  );

  const saisieBrouillardCount = useMemo(
    () =>
      achatsBrouillard.length +
      ventesBrouillard.length +
      (compta?.saisieEcritures || []).filter((s) => s.statut === SAISIE_ECRITURE_STATUT.BROUILLARD)
        .length,
    [achatsBrouillard.length, ventesBrouillard.length, compta?.saisieEcritures],
  );

  useEffect(() => {
    if (tab !== 'brouillard') return;
    const indices = (compta?.saisieAchats || [])
      .map((l, idx) => (l.statut === SAISIE_ACHAT_STATUT.BROUILLARD ? idx : -1))
      .filter((idx) => idx >= 0);
    if (!indices.length) {
      setBrouillardFocusRow(0);
      return;
    }
    if (!indices.includes(brouillardFocusRow)) {
      setBrouillardFocusRow(indices[0]);
    }
  }, [tab, compta, achatsBrouillard.length, brouillardFocusRow]);

  const rememberBrouillardCell = useCallback((rowIndex, fieldId) => {
    setBrouillardFocusRow(rowIndex);
    if (fieldId) setBrouillardFocusField(fieldId);
  }, []);

  useEffect(() => {
    brouillardNavRef.current = {
      row: brouillardFocusRow,
      field: brouillardFocusField,
      compta,
      orderIndices: achatsBrouillardNavIndices,
    };
  }, [brouillardFocusRow, brouillardFocusField, compta, achatsBrouillardNavIndices]);

  const navigateBrouillardRow = useCallback(
    (rowIndex, fieldId, delta) => {
      const order = achatsBrouillardNavIndices;
      const targetRow = adjacentBrouillardRowIndex(compta, rowIndex, delta, order);
      if (targetRow == null) return;
      setBrouillardFocusRow(targetRow);
      setBrouillardFocusField(fieldId);
      requestAnimationFrame(() => {
        focusSaisieAchatField(achatsTableRef.current, targetRow, fieldId);
      });
    },
    [compta, achatsBrouillardNavIndices],
  );

  const navigateBrouillardCol = useCallback((rowIndex, fieldId, colDelta) => {
    const nextField = nextFieldInOrder(SAISIE_ACHAT_FIELDS, fieldId, colDelta);
    if (!nextField) return;
    setBrouillardFocusRow(rowIndex);
    setBrouillardFocusField(nextField);
    requestAnimationFrame(() => {
      focusSaisieAchatField(achatsTableRef.current, rowIndex, nextField);
    });
  }, []);

  const ecrituresBrouillard = useMemo(
    () =>
      (compta?.saisieEcritures || []).filter(
        (s) => s.statut === SAISIE_ECRITURE_STATUT.BROUILLARD,
      ),
    [compta?.saisieEcritures],
  );

  const ecrituresBrouillon = useMemo(
    () =>
      (compta?.saisieEcritures || []).filter(
        (s) => s.statut === SAISIE_ECRITURE_STATUT.BROUILLON,
      ),
    [compta?.saisieEcritures],
  );

  const achatsBrouillon = useMemo(
    () =>
      (compta?.saisieAchats || []).filter((l) => l.statut === SAISIE_ACHAT_STATUT.BROUILLON),
    [compta?.saisieAchats],
  );

  const ventesBrouillon = useMemo(
    () =>
      (compta?.saisieVentes || []).filter((l) => l.statut === SAISIE_VENTE_STATUT.BROUILLON),
    [compta?.saisieVentes],
  );

  const ventesComptabilisees = useMemo(
    () =>
      (compta?.saisieVentes || []).filter((l) => l.statut === SAISIE_VENTE_STATUT.COMPTABILISE),
    [compta?.saisieVentes],
  );

  const ecrituresProposeesVente = useMemo(() => {
    const map = new Map();
    if (!compta) return map;
    for (const l of ventesBrouillon) {
      const preview = previewEcritureFromVente(compta, l);
      if (preview.ok && preview.equilibree) map.set(l.id, preview.ecriture);
    }
    return map;
  }, [compta, ventesBrouillon]);

  const achatsComptabilises = useMemo(
    () =>
      (compta?.saisieAchats || []).filter((l) => l.statut === SAISIE_ACHAT_STATUT.COMPTABILISE),
    [compta?.saisieAchats],
  );

  const ecrituresSaisieComptabilisees = useMemo(
    () =>
      (compta?.saisieEcritures || []).filter(
        (s) => s.statut === SAISIE_ECRITURE_STATUT.COMPTABILISE,
      ),
    [compta?.saisieEcritures],
  );

  const achatsPeriode = useMemo(() => {
    if (!exerciceSnap?.dateDebut || !exerciceSnap?.dateFin) return null;
    const min = ymdFromExerciceDateField(exerciceSnap.dateDebut);
    const max = ymdFromExerciceDateField(exerciceSnap.dateFin);
    if (!min || !max) return null;
    return { min, max, defaultYear: parseInt(max.slice(0, 4), 10) };
  }, [exerciceSnap]);

  const ecrituresProposeesAchat = useMemo(() => {
    const map = new Map();
    if (!compta) return map;
    for (const l of achatsBrouillon) {
      const preview = previewEcritureFromAchat(compta, l);
      if (preview.ok && preview.equilibree) {
        map.set(l.id, preview.ecriture);
      }
    }
    return map;
  }, [compta, achatsBrouillon]);

  const glCompteFocusLibelle = useMemo(() => {
    if (!glCompteActif) return '';
    const hit = grandLivre.find((c) => numerosCompteEgaux(c.compteNumero, glCompteActif));
    if (hit?.compteLibelle) return hit.compteLibelle;
    const fromPlan = libelleComptePcg(compta?.planComptable || [], glCompteActif);
    if (fromPlan) return fromPlan;
    return hit && hit.inPlan === false ? 'Hors plan PCG' : '';
  }, [grandLivre, glCompteActif, compta?.planComptable]);

  const comptesRapprochement = useMemo(
    () => (compta ? comptesBanque512Mouvementes(compta) : []),
    [compta],
  );

  const rapprochementCompteActif = useMemo(() => {
    if (!comptesRapprochement.length) return null;
    if (rapprochementCompteFocus) {
      const hit = comptesRapprochement.find((n) => numerosCompteEgaux(n, rapprochementCompteFocus));
      if (hit) return hit;
    }
    return comptesRapprochement[0];
  }, [comptesRapprochement, rapprochementCompteFocus]);

  const rapprochementCompteLibelle = useMemo(() => {
    if (!rapprochementCompteActif) return '';
    const hit = grandLivre.find((c) => numerosCompteEgaux(c.compteNumero, rapprochementCompteActif));
    if (hit?.compteLibelle) return hit.compteLibelle;
    return libelleComptePcg(compta?.planComptable || [], rapprochementCompteActif) || '';
  }, [rapprochementCompteActif, grandLivre, compta?.planComptable]);

  useEffect(() => {
    if (tab !== 'rapprochement' || !comptesRapprochement.length) return;
    const resolved = rapprochementCompteActif;
    if (
      resolved &&
      (!rapprochementCompteFocus || !numerosCompteEgaux(resolved, rapprochementCompteFocus))
    ) {
      setRapprochementCompteFocus(resolved);
    }
  }, [tab, comptesRapprochement, rapprochementCompteActif, rapprochementCompteFocus]);

  useEffect(() => {
    if (tab !== 'grandlivre' || !grandLivre.length) return;
    const resolved = resolveGrandLivreCompteActif(grandLivre, glCompteFocus);
    if (resolved && (!glCompteFocus || !numerosCompteEgaux(resolved, glCompteFocus))) {
      setGlCompteFocus(resolved);
      setBalanceHighlightCompte(resolved);
    }
  }, [tab, grandLivre, glCompteFocus]);

  useEffect(() => {
    let compte = null;
    if (tab === 'rapprochement') {
      compte = rapprochementCompteFocus || rapprochementCompteActif;
    } else if (['grandlivre', 'balance', 'journal'].includes(tab)) {
      compte = glCompteFocus;
    }
    const urlCompte = searchParams.get('compte')?.trim() || null;
    const nextCompte = compte ? String(compte).trim() : null;
    if (urlCompte === nextCompte) return;
    patchComptaUrl({ compte: nextCompte });
  }, [
    tab,
    glCompteFocus,
    rapprochementCompteFocus,
    rapprochementCompteActif,
    searchParams,
    patchComptaUrl,
  ]);

  const navigateGrandLivreCompte = useCallback(
    (delta) => {
      if (!grandLivre.length) return;
      const next = adjacentGrandLivreCompteNumero(grandLivre, glCompteActif, delta);
      if (!next) {
        toast.info(
          delta < 0 ? 'Premier compte du grand livre.' : 'Dernier compte du grand livre.',
        );
        return;
      }
      setGlCompteFocus(next);
      setBalanceHighlightCompte(next);
      setJournalFocus({ compteNumero: next });
      setPlanCompteFocus(null);
    },
    [grandLivre, glCompteActif],
  );

  const compteContext =
    glCompteFocus ||
    planCompteFocus ||
    journalFocus?.compteNumero ||
    balanceHighlightCompte ||
    null;

  const comptaNav = useMemo(
    () => ({
      glCompteFocus,
      journalFocus,
      planCompteFocus,
      compteContext,
      syncCompteContext(compteNumero) {
        if (!compteNumero) return;
        setGlCompteFocus(compteNumero);
        setBalanceHighlightCompte(compteNumero);
        setJournalFocus({ compteNumero });
      },
      switchEdition(editionId) {
        if (!EDITION_TAB_IDS.includes(editionId)) return;
        const c = compteContext;
        if (editionId === 'balance') {
          if (c) {
            setBalanceHighlightCompte(c);
            setGlCompteFocus(c);
          }
          setTab('balance');
          return;
        }
        if (editionId === 'grandlivre') {
          if (c) {
            setGlCompteFocus(c);
            setBalanceHighlightCompte(c);
          } else {
            const first = grandLivre[0]?.compteNumero;
            if (first) {
              setGlCompteFocus(first);
              setBalanceHighlightCompte(first);
            }
          }
          setTab('grandlivre');
          return;
        }
        if (editionId === 'journal') {
          setJournalFocus(null);
          setTab('journal');
          return;
        }
        if (editionId === 'rapprochement') {
          const c5 = comptesBanque512Mouvementes(compta);
          const pick =
            c && compteEligibleRapprochementBancaire(compta, c)
              ? c
              : rapprochementCompteFocus && c5.some((n) => numerosCompteEgaux(n, rapprochementCompteFocus))
                ? rapprochementCompteFocus
                : c5[0] || null;
          if (pick) setRapprochementCompteFocus(pick);
          setTab('rapprochement');
        }
      },
      openRapprochementCompte(compteNumero) {
        if (!compteNumero || !compteEligibleRapprochementBancaire(compta, compteNumero)) return;
        setRapprochementCompteFocus(compteNumero);
        setGlCompteFocus(compteNumero);
        setBalanceHighlightCompte(compteNumero);
        setTab('rapprochement');
      },
      openLettrageCompte(compteNumero) {
        if (!compteNumero || !compteEstLettrableExercice(compta, compteNumero)) return;
        setGlCompteFocus(compteNumero);
        setBalanceHighlightCompte(compteNumero);
        setJournalFocus({ compteNumero });
        setTab('grandlivre');
        requestAnimationFrame(() => {
          document
            .getElementById('gl-lettrage-manuel')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      },
      openGrandLivreCompte(compteNumero) {
        if (!compteNumero) return;
        setGlCompteFocus(compteNumero);
        setBalanceHighlightCompte(compteNumero);
        setJournalFocus({ compteNumero });
        setPlanCompteFocus(null);
        setTab('grandlivre');
      },
      openJournalByCompte(compteNumero) {
        if (!compteNumero) return;
        setJournalFocus({ compteNumero });
        setGlCompteFocus(compteNumero);
        setBalanceHighlightCompte(compteNumero);
        setPlanCompteFocus(null);
        setTab('journal');
      },
      openJournalByEcriture(ecritureId, journalId) {
        if (!ecritureId) return;
        setJournalFocus({ ecritureId, journalId: journalId || null });
        setGlCompteFocus(null);
        setBalanceHighlightCompte(null);
        setPlanCompteFocus(null);
        setTab('journal');
      },
      openJournalByJournalId(journalId) {
        if (!journalId) return;
        setJournalSelection((prev) => {
          if (prev.journalId && prev.journalId !== journalId && prev.ids.size > 0) {
            return { journalId: null, ids: new Set() };
          }
          return prev;
        });
        setJournalFocus({ journalId });
        setGlCompteFocus(null);
        setBalanceHighlightCompte(null);
        setPlanCompteFocus(null);
        setTab('journal');
      },
      openPlanCompte(compteNumero) {
        if (!compteNumero) return;
        const entry = findComptePlanAny(compta?.planComptable || [], compteNumero);
        const numero = entry?.numero || compteNumero;
        setPlanSearch(numero);
        if (entry?.classe) setPlanClasse(String(entry.classe));
        else if (numero) setPlanClasse(String(numero)[0] || '');
        setPlanCompteFocus(numero);
        setGlCompteFocus(null);
        setJournalFocus(null);
        setBalanceHighlightCompte(null);
        setTab('plan');
      },
      openBalanceCompte(compteNumero) {
        if (!compteNumero) return;
        setBalanceHighlightCompte(compteNumero);
        setGlCompteFocus(compteNumero);
        setJournalFocus({ compteNumero });
        setPlanCompteFocus(null);
        setTab('balance');
      },
      openBalance() {
        const c = compteContext;
        if (c) {
          setBalanceHighlightCompte(c);
          setGlCompteFocus(c);
        }
        setTab('balance');
      },
      openGrandLivre() {
        const c = compteContext;
        if (c) {
          setGlCompteFocus(c);
          setBalanceHighlightCompte(c);
        } else {
          const first = grandLivre[0]?.compteNumero;
          if (first) {
            setGlCompteFocus(first);
            setBalanceHighlightCompte(first);
          }
        }
        setTab('grandlivre');
      },
      openJournal() {
        setJournalFocus(null);
        setTab('journal');
      },
      showAllJournals() {
        clearJournalSelection();
        setJournalFocus(null);
        setTab('journal');
      },
      openPlan() {
        if (glCompteFocus && !planCompteFocus) {
          const entry = findComptePlanAny(compta?.planComptable || [], glCompteFocus);
          setPlanCompteFocus(entry?.numero || glCompteFocus);
          setPlanSearch(entry?.numero || glCompteFocus);
        } else if (journalFocus?.compteNumero && !planCompteFocus) {
          setPlanCompteFocus(journalFocus.compteNumero);
          setPlanSearch(journalFocus.compteNumero);
        }
        setTab('plan');
      },
      clearFilters() {
        setGlCompteFocus(null);
        setJournalFocus(null);
        setBalanceHighlightCompte(null);
        setPlanCompteFocus(null);
      },
    }),
    [
      glCompteFocus,
      journalFocus,
      planCompteFocus,
      compteContext,
      compta,
      compta?.planComptable,
      clearJournalSelection,
      grandLivre,
      rapprochementCompteFocus,
    ],
  );

  useEffect(() => {
    if (tab !== 'grandlivre' || !glCompteActif) return undefined;
    const id = requestAnimationFrame(() => {
      glCompteAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(id);
  }, [tab, glCompteActif, grandLivrePage?.compteNumero]);

  /** Grand livre paginé : P / S = compte précédent / suivant (hors champs de saisie). */
  useEffect(() => {
    if (tab !== 'grandlivre' || grandLivre.length === 0) return undefined;
    const handler = (e) => {
      const delta = grandLivreCompteNavDelta(e);
      if (delta == null) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      navigateGrandLivreCompte(delta);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [tab, grandLivre.length, navigateGrandLivreCompte]);

  useEffect(() => {
    if (tab !== 'journal' || !journalFocus?.ecritureId) return undefined;
    const id = requestAnimationFrame(() => {
      const el = document.getElementById(`jour-ec-${journalFocus.ecritureId}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(id);
  }, [tab, journalFocus, journalEditionAffiche]);

  useEffect(() => {
    if (tab !== 'balance' || !balanceHighlightCompte) return undefined;
    const id = requestAnimationFrame(() => {
      const hit = balance.lignes?.find((r) => numerosCompteEgaux(r.compteNumero, balanceHighlightCompte));
      const key = hit?.compteNumero || balanceHighlightCompte;
      document.getElementById(`bal-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
    return () => cancelAnimationFrame(id);
  }, [tab, balanceHighlightCompte, balance.lignes]);

  const planCounts = useMemo(
    () => countPlanByClasse(compta?.planComptable || []),
    [compta?.planComptable]
  );

  const planFiltered = useMemo(() => {
    if (!compta?.planComptable) return [];
    return filterPlanComptable(compta.planComptable, {
      search: planSearch,
      classe: planClasse,
    });
  }, [compta?.planComptable, planSearch, planClasse]);

  useEffect(() => {
    if (tab !== 'plan' || !planCompteFocus) return undefined;
    const id = requestAnimationFrame(() => {
      const hit = (compta?.planComptable || []).find((c) =>
        numerosCompteEgaux(c.numero, planCompteFocus),
      );
      if (hit?.id) {
        document.getElementById(`plan-row-${hit.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    return () => cancelAnimationFrame(id);
  }, [tab, planCompteFocus, planFiltered, compta?.planComptable]);

  const planGroups = useMemo(() => groupPlanByClasse(planFiltered), [planFiltered]);

  const comptesMouvementesSociete = useMemo(() => {
    if (!user?.id || !societeCode) return { numeros: new Set(), planRows: [], key: '' };
    const r = collectComptesMouvementesSocieteHub(user.id, societeCode);
    const numeros = r.success ? r.numeros : new Set();
    const key = r.success ? [...numeros].sort().join('|') : '';
    return { numeros, planRows: r.success ? r.planRows : [], key };
  }, [user?.id, societeCode, compta?.ecritures]);

  const comptesMouvementes = useMemo(
    () => buildComptesMouvementesSet(compta, comptesMouvementesSociete.numeros),
    [compta?.ecritures, comptesMouvementesSociete.key],
  );

  const executeViderToutesEcritures = async () => {
    const { compta: next, removedCount, achatsReouverts, nbAnConservees, nbLettreesConservees } =
      viderToutesLesEcritures(compta);
    const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
    if (r.success) {
      suppressReloadRef.current = true;
      setCompta(next);
      setJournalFocus(null);
      setGlCompteFocus(null);
      setBalanceHighlightCompte(null);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      const detail =
        achatsReouverts > 0 ? ` · ${achatsReouverts} ligne(s) achat en brouillon` : '';
      const anDetail =
        nbAnConservees > 0
          ? ` · ${nbAnConservees} écriture(s) AN conservée(s) (non supprimables)`
          : '';
      const letDetail =
        nbLettreesConservees > 0
          ? ` · ${nbLettreesConservees} écriture(s) lettrée(s) conservée(s)`
          : '';
      toast.success(`${removedCount} écriture(s) supprimée(s)${detail}${anDetail}${letDetail}.`);
    } else {
      toast.error(r.error || 'Échec de la suppression');
    }
  };

  const handleViderToutesEcritures = () => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    if ((compta.ecritures || []).length === 0) {
      toast.info('Aucune écriture à supprimer.');
      return;
    }
    openComptaConfirm(
      previewViderEcritures(compta, exerciceSnap?.codeExercice),
      executeViderToutesEcritures,
    );
  };

  const executeSupprimerEcrituresJournal = async (ids) => {
    const {
      compta: next,
      removedCount,
      achatsReouverts,
      saisiesReouvertes,
      nbAnBloquees,
      nbLettreesBloquees,
      errors,
    } = supprimerEcritures(compta, ids);
    const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
    if (r.success) {
      suppressReloadRef.current = true;
      setCompta(next);
      clearJournalSelection();
      if (journalFocus?.ecritureId && ids.includes(journalFocus.ecritureId)) {
        setJournalFocus((f) => (f ? { ...f, ecritureId: null } : null));
      }
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      const parts = [`${removedCount} écriture(s) supprimée(s)`];
      if (achatsReouverts > 0) parts.push(`${achatsReouverts} achat(s) en brouillard`);
      if (saisiesReouvertes > 0) parts.push(`${saisiesReouvertes} saisie(s) en brouillard`);
      if (removedCount > 0) {
        toast.success(parts.join(' · '));
      } else if (errors?.length) {
        toast.warn(errors[0]);
      } else if (nbAnBloquees > 0 || nbLettreesBloquees > 0) {
        toast.warn('Aucune écriture supprimée (écritures AN ou lettrées exclues).');
      }
    } else {
      toast.error(r.error || 'Échec de la suppression');
    }
  };

  const handleSupprimerEcrituresJournal = () => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    const { ids, nbAn, nbLettrees } = filtrerEcrituresSupprimables(compta, [
      ...journalSelectedEcritureIds,
    ]);
    if (!ids.length) {
      toast.error(
        nbAn > 0
          ? 'Les écritures du journal AN (à-nouveaux) ne peuvent pas être supprimées (conformité).'
          : nbLettrees > 0
            ? 'Les écritures lettrées ne peuvent pas être supprimées — retirez le lettrage d’abord.'
            : 'Sélectionnez au moins une écriture supprimable (case à cocher).',
      );
      return;
    }
    if (nbAn > 0) {
      toast.warn(
        nbAn === 1
          ? '1 écriture AN exclue de la suppression.'
          : `${nbAn} écritures AN exclues de la suppression.`,
      );
    }
    if (nbLettrees > 0) {
      toast.warn(
        nbLettrees === 1
          ? '1 écriture lettrée exclue de la suppression.'
          : `${nbLettrees} écritures lettrées exclues de la suppression.`,
      );
    }
    openComptaConfirm(
      previewSupprimerEcritures(compta, ids, exerciceSnap?.codeExercice),
      () => executeSupprimerEcrituresJournal(ids),
    );
  };

  const executeResetFromFiscal = async () => {
    const r = resetComptabiliteFromFiscalHub(user.id, societeCode, exerciceActifId);
    if (r.success) {
      toast.success('Plan PCG 2026 (ANC) chargé.');
      reload();
    } else {
      toast.error(r.error || 'Échec');
    }
  };

  const handleResetFromFiscal = () => {
    if (!user?.id || !societeCode || !exerciceActifId || !compta) return;
    openComptaConfirm(
      previewReloadPlanPcg(compta, fiscal?.categorieRevenu, comptesMouvementesSociete),
      executeResetFromFiscal,
    );
  };

  const handlePurgeDoublonsOdRegul = async () => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    const { compta: next, removed } = purgerDoublonsOdRegulPlanPcg(compta);
    if (removed === 0) {
      toast.info('Aucune OD de régularisation en double.');
      return;
    }
    const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
    if (r.success) {
      suppressReloadRef.current = true;
      setCompta(next);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      toast.success(`${removed} OD en double supprimée(s).`);
    } else {
      toast.error(r.error || 'Échec enregistrement');
    }
  };

  const handleSaveCorrectionsPlan = async (payload, onDone) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    setSavingCorrections(true);
    try {
      const normalized =
        Array.isArray(payload)
          ? { corrections: payload, transferts: [] }
          : {
              corrections: payload?.corrections || [],
              transferts: payload?.transferts || [],
            };
      const { compta: next, fixed, errors } = appliquerCorrectionsPlanPcgMixte(
        compta,
        normalized,
        { dateOd: normalized.dateExerciceDebut || exerciceSnap?.dateDebut },
      );
      if (errors.length && fixed === 0) {
        toast.error(errors[0] || 'Correction impossible');
        return;
      }
      const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
      if (r.success) {
        suppressReloadRef.current = true;
        setCompta(next);
        window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
        const nbTransferts = normalized.transferts.length;
        const nbCorrections = normalized.corrections.length;
        if (errors.length) {
          toast.warn(`${fixed} opération(s) · ${errors.length} alerte(s)`);
        } else if (nbTransferts && nbCorrections) {
          toast.success(
            `${nbTransferts} transfert(s) et ${nbCorrections} ajout(s) — plan PCG, journal, grand livre et balance mis à jour.`,
          );
        } else if (nbTransferts) {
          toast.success(
            `${fixed} compte(s) transféré(s) — journal, grand livre et balance mis à jour.`,
          );
        } else {
          toast.success(
            `${fixed} compte(s) corrigé(s) — plan PCG, journal, grand livre et balance mis à jour.`,
          );
        }
        onDone?.();
      } else {
        toast.error(r.error || 'Échec enregistrement');
      }
    } catch (e) {
      toast.error(e.message || 'Correction impossible');
    } finally {
      setSavingCorrections(false);
    }
  };

  const executeMergePcg = async () => {
    const r = mergeComptabilitePlanPcgHub(user.id, societeCode, exerciceActifId);
    if (!r.success) {
      toast.error(r.error || 'Échec fusion');
      throw new Error(r.error);
    }
    const read = readExerciceComptabiliteHub(user.id, societeCode, exerciceActifId);
    if (read.success) {
      suppressReloadRef.current = true;
      ensureAuxiliairesTiers(read.comptabilite);
      syncAuxiliairesToPlanComptable(read.comptabilite);
      setCompta(read.comptabilite);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
    }
    toast.success('Catalogue PCG fusionné — plan et écritures alignés.');
  };

  const handleMergePcg = () => {
    if (!user?.id || !societeCode || !exerciceActifId || !compta) return;
    openComptaConfirm(
      previewMergePlanPcg(compta, fiscal?.categorieRevenu, comptesMouvementesSociete),
      executeMergePcg,
    );
  };

  const executeAlignPlanNumerosPcg = async () => {
    const { compta: next, changed } = alignComptabiliteNumerosComptes(compta);
    if (!changed) return;
    updateCompta(next);
    if (user?.id && societeCode && exerciceActifId && !readOnly) {
      const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
      if (r.success) {
        suppressReloadRef.current = true;
        window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      }
    }
    toast.success(
      `Plan, paramètres, codes TVA et écritures alignés sur ${LONGUEUR_NUMERO_COMPTE_PCG} caractères.`,
    );
  };

  const handleAlignPlanNumerosPcg = () => {
    if (!compta || readOnly) return;
    openComptaConfirm(previewAlignNumerosPcg(compta), executeAlignPlanNumerosPcg);
  };

  const patchPlanCompteNumero = (compteId, rawNumero) => {
    const numero = commitNumeroComptePlanSaisi(rawNumero);
    const plan = [...(compta.planComptable || [])];
    const i = plan.findIndex((x) => x.id === compteId);
    if (i < 0) return;
    const dup = plan.find(
      (x, j) => j !== i && x.actif !== false && numerosCompteEgaux(x.numero, numero),
    );
    if (dup && numero) {
      toast.warn(`Le compte ${numero} existe déjà (${dup.libelle}).`);
      return;
    }
    plan[i] = {
      ...plan[i],
      numero,
      classe: numero && /^\d/.test(numero) ? String(numero)[0] : plan[i].classe,
    };
    updateCompta({ ...compta, planComptable: alignPlanComptableNumeros(plan) });
  };

  const handleComptabiliserLigne = async (ligneId) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    try {
      const { compta: next } = comptabiliserLigneAchat(compta, ligneId);
      const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
      if (r.success) {
        suppressReloadRef.current = true;
        setCompta(next);
        window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
        toast.success('Écriture générée.');
      } else {
        toast.error(r.error || 'Échec');
      }
    } catch (e) {
      toast.error(e.message || 'Comptabilisation impossible');
    }
  };

  const handleBasculerBrouillardValide = async () => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    const achats = basculerBrouillardValideVersBrouillon(compta);
    const ventes = basculerBrouillardValideVersBrouillonVentes(achats.compta);
    const od = basculerToutesSaisiesEcrituresBrouillardValides(ventes.compta);
    const next = od.compta;
    const count = achats.count + ventes.count + od.count;
    const errors = [...(achats.errors || []), ...(ventes.errors || []), ...(od.errors || [])];
    const persist = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
    if (persist.success) {
      suppressReloadRef.current = true;
      ensureAuxiliairesTiers(next);
      syncAuxiliairesToPlanComptable(next);
      setCompta(next);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      if (count > 0) toast.success(`${count} élément(s) basculé(s) en brouillon.`);
      if (errors.length) {
        const detail = errors[0]?.message ? ` — ${errors[0].message}` : '';
        toast.warn(`${errors.length} élément(s) ignoré(s) (incomplet ou invalide)${detail}`);
      }
      if (count === 0 && !errors.length) toast.info('Aucune ligne brouillard à basculer.');
    } else {
      toast.error(persist.error || 'Échec enregistrement');
    }
  };

  const handleDecomptabiliserEcriture = async (ecritureId) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId || !ecritureId) return;
    const {
      compta: next,
      removedCount,
      errors,
      nbAnBloquees,
      nbLettreesBloquees,
    } = decomptabiliserEcritures(compta, [ecritureId]);
    if (removedCount === 0) {
      if (errors?.length) toast.warn(errors[0]);
      else if (nbAnBloquees > 0) {
        toast.warn('Écriture du journal AN — décomptabilisation impossible.');
      } else if (nbLettreesBloquees > 0) {
        toast.warn('Écriture lettrée — retirez le lettrage avant de décomptabiliser.');
      } else {
        toast.error('Décomptabilisation impossible.');
      }
      return;
    }
    const persist = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
    if (persist.success) {
      suppressReloadRef.current = true;
      ensureAuxiliairesTiers(next);
      syncAuxiliairesToPlanComptable(next);
      setCompta(next);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      toast.success('Écriture décomptabilisée — repassée en brouillon.');
    } else {
      toast.error(persist.error || 'Échec enregistrement');
    }
  };

  const handleComptabiliserLigneVente = async (ligneId) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    try {
      const { compta: next, ecriture } = comptabiliserLigneVente(compta, ligneId);
      const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
      if (r.success) {
        suppressReloadRef.current = true;
        setCompta(next);
        window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
        toast.success(
          `Vente ${ecriture.journalCode || 'VTE'} — ${ecriture.piece}, ${formatMontant(ecriture.totalDebit)}.`,
        );
      } else {
        toast.error(r.error || 'Échec');
      }
    } catch (e) {
      toast.error(e.message || 'Comptabilisation impossible');
    }
  };

  const handleRepasserVenteEnBrouillard = async (ligneId) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    const r = repasserLigneVenteEnBrouillard(compta, ligneId);
    if (!r.ok) {
      toast.error(r.error || 'Impossible');
      return;
    }
    const persist = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, r.compta);
    if (persist.success) {
      suppressReloadRef.current = true;
      setCompta(r.compta);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      toast.success('Ligne vente repassée en brouillard.');
    }
  };

  const handleRepasserEnBrouillard = async (ligneId) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    const r = repasserLigneAchatEnBrouillard(compta, ligneId);
    if (!r.ok) {
      toast.error(r.error || 'Impossible');
      return;
    }
    const persist = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, r.compta);
    if (persist.success) {
      suppressReloadRef.current = true;
      setCompta(r.compta);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      toast.success('Ligne repassée en brouillard.');
    }
  };

  const handleComptabiliserTout = async () => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    const achats = comptabiliserToutesLignesAchats(compta);
    const ventes = comptabiliserToutesLignesVentes(achats.compta);
    const od = comptabiliserToutesSaisiesEcrituresBrouillon(ventes.compta);
    const next = od.compta;
    const count = achats.count + ventes.count + od.count;
    const errors = [...(achats.errors || []), ...(ventes.errors || []), ...(od.errors || [])];
    const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
    if (r.success) {
      suppressReloadRef.current = true;
      setCompta(next);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      if (count > 0) toast.success(`${count} écriture(s) générée(s).`);
      if (errors.length) toast.warn(`${errors.length} élément(s) en erreur.`);
    }
  };

  const handleComptabiliserSaisieEcriture = async (saisieId) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    try {
      const { compta: next, ecriture } = comptabiliserSaisieEcriture(compta, saisieId);
      const r = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, next);
      if (r.success) {
        suppressReloadRef.current = true;
        setCompta(next);
        window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
        if (saisieId === glSaisieEditionId) {
          setGlSaisieEditionId(null);
          setGlSaisieEditionKind(null);
        }
        toast.success(
          `Écriture ${ecriture.journalCode || 'OD'} enregistrée (${ecriture.piece}, ${formatMontant(ecriture.totalDebit)}).`,
        );
      } else {
        toast.error(r.error || 'Échec');
      }
    } catch (e) {
      toast.error(e.message || 'Comptabilisation impossible');
    }
  };

  const handleRepasserSaisieEcritureEnBrouillard = async (saisieId) => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    const r = repasserSaisieEcritureEnBrouillard(compta, saisieId);
    if (!r.ok) {
      toast.error(r.error || 'Impossible');
      return;
    }
    const persist = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, r.compta);
    if (persist.success) {
      suppressReloadRef.current = true;
      setCompta(r.compta);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      toast.success('Écriture repassée en brouillard.');
    }
  };

  const commitFournisseurLigne = useCallback(
    (ligneIndex, raw, extra = {}) => {
      if (!compta || readOnly || ligneIndex < 0) return null;
      const out = commitFournisseurSurLigne(compta, ligneIndex, raw, extra);
      if (!out.ok) {
        if (out.error) toast.error(out.error);
        return null;
      }
      patchCompta(out.compta);
      if (out.result.created) {
        toast.success(
          `Compte tiers ${out.result.numero} créé (${out.result.libelle}) — vérifiez la contrepartie.`,
        );
      }
      return out.result;
    },
    [compta, readOnly, patchCompta],
  );

  const comptesProduitVentes = useMemo(() => {
    if (!compta?.planComptable) return [];
    return [...compta.planComptable]
      .filter((c) => c.actif !== false && String(c.numero).startsWith('7'))
      .sort((a, b) => String(a.numero).localeCompare(String(b.numero), 'fr'));
  }, [compta?.planComptable]);

  const addSaisieEcritureManuelle = useCallback(
    (journalCode) => {
      if (!compta || readOnly) return;
      const r = ajouterSaisieEcritureManuelle(compta, journalCode);
      if (r.ok) patchCompta(r.compta);
    },
    [compta, readOnly, patchCompta],
  );

  const glEcritureSelectionnee = useMemo(() => {
    if (!glSelectedEcritureId || !compta) return null;
    return (compta.ecritures || []).find((e) => e.id === glSelectedEcritureId) || null;
  }, [compta, glSelectedEcritureId]);

  const glSaisieEditionRow = useMemo(() => {
    if (!glSaisieEditionId || !compta) return null;
    return (compta.saisieEcritures || []).find((s) => s.id === glSaisieEditionId) || null;
  }, [compta, glSaisieEditionId]);

  const patchComptaGlSaisie = useCallback(
    (next) => {
      patchCompta(next);
      if (
        glSaisieEditionId &&
        !(next.saisieEcritures || []).some((s) => s.id === glSaisieEditionId)
      ) {
        setGlSaisieEditionId(null);
        setGlSaisieEditionKind(null);
      }
    },
    [patchCompta, glSaisieEditionId],
  );

  const ouvrirSaisieOngletPourEcriture = useCallback(
    (ecriture, saisieId) => {
      const kind = saisieKindPourJournalCode(ecriture?.journalCode);
      if (kind) setSaisieKind(kind);
      if (saisieId) setGlSaisieEditionId(saisieId);
      setTab('brouillard');
    },
    [setSaisieKind, setTab],
  );

  const scrollGlSaisieEdition = useCallback(() => {
    requestAnimationFrame(() => {
      document
        .getElementById('gl-saisie-edition')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, []);

  const demanderDateCopieEcriture = useCallback(
    async (ecriture, { extourne = false } = {}) => {
      if (!ecriture) return null;
      const defaut = formatDateFrCourt(ecriture.date) || formatDateFrCourt(todayYmdLocal());
      const raw = await hubPrompt({
        title: extourne ? 'Extourner l’écriture' : 'Dupliquer l’écriture',
        body: extourne
          ? 'Date de l’écriture d’extourne (JJ/MM/AAAA) :'
          : 'Date de la nouvelle écriture (JJ/MM/AAAA) :',
        placeholder: 'JJ/MM/AAAA',
        defaultValue: defaut,
        confirmLabel: extourne ? 'Extourner' : 'Dupliquer',
      });
      if (raw == null) return null;
      const parsed = parseDateSaisieFr(raw);
      if (!parsed.ok) {
        toast.error(parsed.error || 'Date invalide');
        return null;
      }
      return parsed.ymd;
    },
    [],
  );

  const handleBasculerGlSaisieEnBrouillon = useCallback(async () => {
    if (!compta || readOnly || !glSaisieEditionId || !user?.id || !societeCode || !exerciceActifId) {
      return;
    }
    const r = basculerSaisieEcritureEnBrouillon(compta, glSaisieEditionId);
    if (!r.ok) {
      toast.error(r.error || 'Impossible');
      return;
    }
    const persist = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, r.compta);
    if (persist.success) {
      suppressReloadRef.current = true;
      setCompta(r.compta);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      toast.success('Écriture basculée en brouillon — comptabilisez depuis le grand livre ou l’onglet Brouillon.');
    }
  }, [compta, readOnly, glSaisieEditionId, user?.id, societeCode, exerciceActifId]);

  const handleDupliquerEcritureGrandLivre = useCallback(async () => {
    if (!compta || readOnly || !glEcritureSelectionnee) return;
    const date = await demanderDateCopieEcriture(glEcritureSelectionnee, { extourne: false });
    if (!date) return;
    const r = dupliquerEcritureVersBrouillard(compta, glEcritureSelectionnee.id, date);
    if (!r.ok) {
      toast.error(r.error || 'Duplication impossible');
      return;
    }
    patchCompta(r.compta);
    setGlSaisieEditionId(r.saisieId);
    setGlSaisieEditionKind('copie');
    scrollGlSaisieEdition();
    toast.success('Copie en brouillard — modifiez ci-dessous comme en saisie OD / trésorerie.');
  }, [
    compta,
    readOnly,
    glEcritureSelectionnee,
    demanderDateCopieEcriture,
    patchCompta,
    scrollGlSaisieEdition,
  ]);

  const handleExtournerEcritureGrandLivre = useCallback(async () => {
    if (!compta || readOnly || !glEcritureSelectionnee) return;
    const date = await demanderDateCopieEcriture(glEcritureSelectionnee, { extourne: true });
    if (!date) return;
    const r = extournerEcritureVersBrouillard(compta, glEcritureSelectionnee.id, date);
    if (!r.ok) {
      toast.error(r.error || 'Extourne impossible');
      return;
    }
    patchCompta(r.compta);
    setGlSaisieEditionId(r.saisieId);
    setGlSaisieEditionKind('extourne');
    scrollGlSaisieEdition();
    toast.success('Extourne en brouillard — modifiez ci-dessous (débit/crédit inversés).');
  }, [
    compta,
    readOnly,
    glEcritureSelectionnee,
    demanderDateCopieEcriture,
    patchCompta,
    scrollGlSaisieEdition,
  ]);

  const fournisseurSuggestions = useMemo(
    () => (compta ? listFournisseurSuggestions(compta) : []),
    [compta],
  );

  const comptesChargeAchats = useMemo(() => {
    if (!compta?.planComptable) return [];
    return [...compta.planComptable]
      .filter((c) => c.actif !== false && String(c.numero).startsWith('6'))
      .sort((a, b) => String(a.numero).localeCompare(String(b.numero), 'fr'));
  }, [compta?.planComptable]);

  const comptesEmpruntPlan = useMemo(() => {
    if (!compta?.planComptable) return [];
    return [...compta.planComptable]
      .filter(
        (c) =>
          c.actif !== false &&
          /^16[0-9]/.test(String(c.numero)) &&
          !String(c.numero).startsWith('169'),
      )
      .sort((a, b) => String(a.numero).localeCompare(String(b.numero), 'fr'));
  }, [compta?.planComptable]);

  const comptesInteretsPlan = useMemo(() => {
    if (!compta?.planComptable) return [];
    return [...compta.planComptable]
      .filter((c) => c.actif !== false && String(c.numero).startsWith('661'))
      .sort((a, b) => String(a.numero).localeCompare(String(b.numero), 'fr'));
  }, [compta?.planComptable]);

  const addLigneAchat = useCallback(
    (opts = {}) => {
      if (!compta || readOnly) return;
      const rows = compta.saisieAchats || [];
      const ligne = newLigneAchatVide(compta.parametres, compta.codesTva);
      ligne.dateFacture = clampYmdToPeriode(
        todayYmdLocal(),
        achatsPeriode,
      );
      const inheritIdx = opts.inheritFromIndex;
      if (inheritIdx != null && rows[inheritIdx]) {
        const src = rows[inheritIdx];
        if (src.dateFacture) ligne.dateFacture = src.dateFacture;
        if (src.codeTvaId) ligne.codeTvaId = src.codeTvaId;
      }
      if (achatsPeriode) {
        ligne.dateFacture = clampYmdToPeriode(ligne.dateFacture, achatsPeriode);
      }
      const insertAfter = opts.insertAfterIndex;
      let newRows;
      let newIndex;
      if (insertAfter != null && insertAfter >= 0 && insertAfter < rows.length) {
        newRows = [...rows];
        newRows.splice(insertAfter + 1, 0, ligne);
        newIndex = insertAfter + 1;
      } else {
        newRows = [...rows, ligne];
        newIndex = newRows.length - 1;
      }
      updateCompta({ ...compta, saisieAchats: newRows });
      setBrouillardFocusRow(newIndex);
      const focusField = opts.focusField ?? 'date';
      if (focusField) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            focusSaisieAchatField(achatsTableRef.current, newIndex, focusField);
          });
        });
      }
    },
    [achatsPeriode, compta, readOnly, updateCompta],
  );

  /** Brouillard vide : touche + (ou pavé num.) ajoute la première ligne, comme « + Ligne ». */
  useEffect(() => {
    if (tab !== 'brouillard' || saisieKind !== 'achats' || readOnly || achatsBrouillard.length > 0) return;
    const handler = (e) => {
      if (!isSaisieAchatPlusKey(e)) return;
      const active = document.activeElement;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      addLigneAchat({ focusField: 'date' });
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [tab, readOnly, achatsBrouillard.length, addLigneAchat]);

  const removeLigneAchatAt = useCallback(
    (rowIndex, ligne) => {
      if (!compta || readOnly || !ligne?.id) return;
      const rows = compta.saisieAchats || [];
      if (rows.length === 0) return;
      openComptaConfirm(previewSuppressionLigneSaisie(ligne), async () => {
        const r = supprimerLigneAchat(compta, ligne.id);
        if (!r.ok) {
          toast.error(r.error || 'Suppression impossible');
          throw new Error(r.error);
        }
        updateCompta(r.compta);
        if (r.ecritureSupprimee) {
          toast.success('Ligne et écriture supprimées.');
        }
        const remaining = (r.compta.saisieAchats || []).length;
        if (remaining === 0) return;
        const focusIdx = Math.min(rowIndex, remaining - 1);
        setBrouillardFocusRow(focusIdx);
        requestAnimationFrame(() => {
          focusSaisieAchatField(achatsTableRef.current, focusIdx, 'date');
        });
      });
    },
    [compta, readOnly, updateCompta, openComptaConfirm],
  );

  const requestRemoveLigneVente = useCallback(
    (ligne) => {
      if (!compta || readOnly || !ligne?.id) return;
      openComptaConfirm(
        previewSuppressionLigneSaisie(ligne, {
          kindLabel: 'ligne vente',
          tierLabel: 'Client',
        }),
        async () => {
          const r = supprimerLigneVente(compta, ligne.id);
          if (!r.ok) {
            toast.error(r.error || 'Suppression impossible');
            throw new Error(r.error);
          }
          updateCompta(r.compta);
          if (r.ecritureSupprimee) {
            toast.success('Ligne et écriture supprimées.');
          }
        },
      );
    },
    [compta, readOnly, updateCompta, openComptaConfirm],
  );

  /** Navigation + / − sur la ligne sélectionnée (même sans focus dans un champ). */
  useEffect(() => {
    if (tab !== 'brouillard' || saisieKind !== 'achats' || readOnly) return;
    const handler = (e) => {
      const { row, field, compta: c, orderIndices } = brouillardNavRef.current;
      const ctx = resolveBrouillardNavTarget({
        tableEl: achatsTableRef.current,
        activeElement: document.activeElement,
        fallbackRow: row,
        fallbackField: field,
        compta: c,
      });
      if (!ctx) return;

      const colNav = saisieAchatColNavDelta(e, ctx.fieldId);
      if (colNav != null) {
        e.preventDefault();
        e.stopPropagation();
        navigateBrouillardCol(ctx.rowIndex, ctx.fieldId, colNav);
        return;
      }

      if (isSaisieAchatPlusKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        addLigneAchat({
          inheritFromIndex: ctx.rowIndex,
          insertAfterIndex: ctx.rowIndex,
          focusField: 'date',
        });
        return;
      }

      if (isSaisieAchatMinusKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        const ligne = (c?.saisieAchats || [])[ctx.rowIndex];
        if (ligne?.statut === SAISIE_ACHAT_STATUT.BROUILLARD) {
          removeLigneAchatAt(ctx.rowIndex, ligne);
        }
        return;
      }

      if (achatsBrouillard.length === 0) return;
      const rowNav = saisieAchatRowNavDelta(e, ctx.fieldId, {
        fieldFilled: ctx.fieldFilled,
      });
      if (rowNav == null) return;
      e.preventDefault();
      e.stopPropagation();
      navigateBrouillardRow(ctx.rowIndex, ctx.fieldId, rowNav);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [
    tab,
    saisieKind,
    readOnly,
    achatsBrouillard.length,
    navigateBrouillardRow,
    navigateBrouillardCol,
    addLigneAchat,
    removeLigneAchatAt,
  ]);

  const advanceAchatChain = useCallback(
    (rowIndex, fieldId) => {
      const nextField = nextSaisieAchatField(fieldId);
      if (nextField) {
        requestAnimationFrame(() => {
          focusSaisieAchatField(achatsTableRef.current, rowIndex, nextField);
        });
        return;
      }
      addLigneAchat({
        inheritFromIndex: rowIndex,
        insertAfterIndex: rowIndex,
        focusField: 'date',
      });
    },
    [addLigneAchat],
  );

  const applyContrepartieLigne = useCallback(
    (rowIndex, numero, libelleHint) => {
      if (!compta || rowIndex < 0) return;
      const num = String(numero || '').trim();
      if (!num) return;
      const draft = JSON.parse(JSON.stringify(compta));
      const ligne = draft.saisieAchats?.[rowIndex];
      if (!ligne) return;
      const lib =
        libelleHint ||
        (ligne.fournisseur ? `Charge ${ligne.fournisseur}` : '') ||
        ligne.libelle ||
        '';
      const r = ensureCompteChargeInPlan(draft, num, lib);
      if (!r.ok) {
        toast.error(r.message || 'Contrepartie invalide');
        return;
      }
      const rows = [...draft.saisieAchats];
      rows[rowIndex] = { ...ligne, compteCharge: r.compte.numero };
      if (ligne.auxiliaireFournisseurId) {
        const ent = draft.auxiliairesTiers?.fournisseurs?.entries?.find(
          (x) => x.id === ligne.auxiliaireFournisseurId
        );
        if (ent) ent.compteContrepartie = r.compte.numero;
      }
      draft.saisieAchats = rows;
      patchCompta(draft);
      if (r.created) {
        toast.success(`Compte ${r.compte.numero} créé au plan PCG.`);
      }
    },
    [compta, patchCompta]
  );

  const handleAchatChainKeyDown = useCallback(
    (e, rowIndex, fieldId, ligne) => {
      if (ligne.statut !== SAISIE_ACHAT_STATUT.BROUILLARD) return;
      if (isSaisieAchatPlusKey(e)) {
        e.preventDefault();
        if (!readOnly) {
          addLigneAchat({
            inheritFromIndex: rowIndex,
            insertAfterIndex: rowIndex,
            focusField: 'date',
          });
        }
        return;
      }
      if (isSaisieAchatMinusKey(e)) {
        e.preventDefault();
        if (!readOnly) removeLigneAchatAt(rowIndex, ligne);
        return;
      }
      if (e.key !== 'Enter' || e.shiftKey || e.altKey) return;
      if (readOnly || ligne.statut === 'comptabilise') return;

      e.preventDefault();

      if (fieldId === 'date') {
        const parsed = parseDateSaisieFr(e.currentTarget.value, {
          defaultYear: achatsPeriode?.defaultYear,
        });
        if (!parsed.ok && !parsed.empty) {
          toast.error(parsed.error || 'Date invalide');
          return;
        }
        if (parsed.empty && !ymdNormalize(ligne.dateFacture)) {
          toast.error('Date requise');
          return;
        }
        if (parsed.ok) {
          let ymd = parsed.ymd;
          const before = ymd;
          if (achatsPeriode) ymd = clampYmdToPeriode(ymd, achatsPeriode);
          if (ymd !== String(ligne.dateFacture || '').slice(0, 10)) {
            const rows = [...compta.saisieAchats];
            rows[rowIndex] = { ...ligne, dateFacture: ymd };
            updateCompta({ ...compta, saisieAchats: rows });
          }
          if (achatsPeriode && ymd !== before) {
            toast.info(
              `Date ajustée aux limites de l'exercice (${achatsPeriode.min} – ${achatsPeriode.max}).`,
            );
          }
        }
      } else if (fieldId === 'fournisseur') {
        const nom = e.currentTarget.value.trim();
        if (!nom) {
          toast.error('Libellé tiers requis');
          return;
        }
        const committed = commitFournisseurLigne(rowIndex, nom, {
          codeTvaId: ligne.codeTvaId,
          compteCharge: ligne.compteCharge,
        });
        if (!committed) return;
      } else if (fieldId === 'ttc') {
        const parsed = parseMontantSaisie(e.currentTarget.value);
        if (parsed !== '' && parsed !== ligne.ttc) {
          const rows = [...compta.saisieAchats];
          rows[rowIndex] = syncLigneAchatMontants({ ...ligne, ttc: parsed }, compta.codesTva);
          updateCompta({ ...compta, saisieAchats: rows });
        }
      } else if (fieldId === 'compteCharge') {
        const cp = e.currentTarget.value.trim();
        if (cp) applyContrepartieLigne(rowIndex, cp);
      }

      advanceAchatChain(rowIndex, fieldId);
    },
    [
      achatsPeriode,
      readOnly,
      compta,
      commitFournisseurLigne,
      applyContrepartieLigne,
      advanceAchatChain,
      addLigneAchat,
      removeLigneAchatAt,
      navigateBrouillardRow,
      updateCompta,
    ],
  );

  const handleDeletePlanCompte = (compteId, numero) => {
    if (!compta || readOnly) return;
    const compte = (compta.planComptable || []).find((c) => c.id === compteId);
    const impact = previewDeletePlanCompte(compta, compte || { numero }, comptesMouvementesSociete.numeros);
    openComptaConfirm(impact, async () => {
      const draft = JSON.parse(JSON.stringify(compta));
      const r = deletePlanCompte(draft, compteId, comptesMouvementesSociete.numeros);
      if (r.ok) {
        patchCompta(draft);
        toast.success('Compte supprimé.');
      } else {
        toast.error(r.message || 'Suppression impossible');
        throw new Error(r.message);
      }
    });
  };

  const handleDeleteAuxiliaire = (kind, entryId, numero) => {
    if (!compta || readOnly) return;
    const impact = previewDeleteAuxiliaire(compta, numero, comptesMouvementesSociete.numeros);
    openComptaConfirm(impact, async () => {
      const draft = JSON.parse(JSON.stringify(compta));
      const r = deleteAuxiliaireEntry(draft, kind, entryId, comptesMouvementesSociete.numeros);
      if (r.ok) {
        patchCompta(draft);
        toast.success('Auxiliaire supprimé.');
      } else {
        toast.error(r.message || 'Suppression impossible');
        throw new Error(r.message);
      }
    });
  };

  const handleReindexAux = () => {
    if (!compta) return;
    const draft = JSON.parse(JSON.stringify(compta));
    reindexAllAuxiliaires(draft);
    syncAuxiliairesToPlanComptable(draft);
    patchCompta(draft);
    toast.success('Auxiliaires réindexés (A, B, C… par ordre alphabétique).');
  };

  const executePurgeAuxNonMouvementes = async () => {
    const draft = JSON.parse(JSON.stringify(compta));
    const r = purgeAuxiliairesNonMouvementes(draft, comptesMouvementesSociete.numeros);
    const removed = r.removedFournisseurs + r.removedClients;
    const kept = r.keptFournisseurs + r.keptClients;
    const persist = persistExerciceComptabiliteHub(user.id, societeCode, exerciceActifId, draft);
    if (persist.success) {
      suppressReloadRef.current = true;
      setCompta(draft);
      window.dispatchEvent(new CustomEvent(FINAXIS_EVENT.DATA_SAVED));
      toast.success(
        `${removed} auxiliaire(s) supprimé(s), ${kept} conservé(s) (mouvementés).`,
      );
    } else {
      toast.error(persist.error || 'Échec enregistrement');
      throw new Error(persist.error);
    }
  };

  const handlePurgeAuxNonMouvementes = () => {
    if (!compta || readOnly || !user?.id || !societeCode || !exerciceActifId) return;
    openComptaConfirm(
      previewPurgeAuxiliaires(compta, comptesMouvementesSociete.numeros),
      executePurgeAuxNonMouvementes,
    );
  };

  const auxFournisseurs = compta?.auxiliairesTiers?.fournisseurs?.entries || [];
  const auxClients = compta?.auxiliairesTiers?.clients?.entries || [];
  const comptesCharges = (compta?.planComptable || []).filter(
    (c) => c.actif !== false && String(c.numero).startsWith('6')
  );
  const comptesProduits = (compta?.planComptable || []).filter(
    (c) => c.actif !== false && String(c.numero).startsWith('7') && !c.auxiliaireTiers
  );
  const produitsSansTva = useMemo(
    () => (compta ? listComptesProduitSansTva(compta) : []),
    [compta],
  );

  const patchCodeTvaCompteProduit = (compteId, codeTvaId) => {
    const plan = [...(compta.planComptable || [])];
    const i = plan.findIndex((c) => c.id === compteId);
    if (i < 0) return;
    plan[i] = { ...plan[i], codeTvaId: codeTvaId || null };
    updateCompta({ ...compta, planComptable: plan });
  };

  if (!user?.id || !societeCode) {
    return (
      <div style={NV.page}>
        <p style={NV.muted}>Sélectionnez une société pour accéder à la comptabilité.</p>
      </div>
    );
  }

  if (!exerciceActifId) {
    return (
      <div style={NV.page}>
        <p style={NV.muted}>Aucun exercice actif — créez ou activez un exercice.</p>
        <Link to="/dashboard/exercices" style={{ color: 'var(--nv-accent)' }}>
          Ouvrir Exercices
        </Link>
      </div>
    );
  }

  if (loadError) {
    return (
      <div style={NV.page}>
        <p style={{ color: '#b91c1c' }}>{loadError}</p>
      </div>
    );
  }

  if (!compta) {
    return (
      <div style={NV.page}>
        <p style={NV.muted}>Chargement…</p>
      </div>
    );
  }

  const catLabel = fiscal?.categorieRevenu || '—';

  return (
    <ComptaNavContext.Provider value={comptaNav}>
    <div style={NV.page}>
      <header style={NV.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
          <div style={S_PAGE.headerIcon}>📒</div>
          <div style={{ flex: 1 }}>
            <h1 style={NV.headerTitle}>Comptabilité générale</h1>
            <p style={NV.headerSub}>
              Exercice {exerciceSnap?.codeExercice || '—'} · Catégorie de revenu :{' '}
              <strong>{catLabel}</strong>
              {fiscal?.regimeTVA
                ? ` · ${libelleRegimeTvaAvecAssiette(fiscal.regimeTVA, fiscal.assietteTVA)}`
                : ''}
              {readOnly ? ' · Lecture seule (exercice clôturé)' : ''}
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <AutosaveStatusBadge status={saveStatus} />
            <Link to="/dashboard/fiscal" style={{ fontSize: 13, color: 'var(--nv-accent)' }}>
              Vue Fiscal
            </Link>
          </div>
        </div>
      </header>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          marginBottom: 16,
        }}
      >
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (EDITION_TAB_IDS.includes(t.id)) {
                comptaNav.switchEdition(t.id);
              } else {
                setTab(t.id);
              }
            }}
            style={comptaMainTabStyle(tab === t.id)}
          >
            {t.id === 'brouillard'
              ? `Saisie${saisieBrouillardCount ? ` (${saisieBrouillardCount})` : ''}`
              : t.id === 'brouillon'
                ? `Brouillon${
                    achatsBrouillon.length +
                    ventesBrouillon.length +
                    ecrituresBrouillon.length
                      ? ` (${achatsBrouillon.length + ventesBrouillon.length + ecrituresBrouillon.length})`
                      : ''
                  }`
                : t.id === 'lettrage'
                  ? `Lettrage auto${lettrageNonLettreCount ? ` (${lettrageNonLettreCount})` : ''}`
                  : t.label}
          </button>
        ))}
      </div>

      {tab === 'contexte' && (
        <section style={NV.card}>
          <h2 style={NV.sectionTitle}>Lien avec le fiscal</h2>
          <p style={{ fontSize: 14, color: 'var(--nv-muted)', marginBottom: 16 }}>
            Le plan comptable PCG et les comptes par défaut (charges, fournisseurs, banque) sont
            proposés selon la <strong>catégorie de revenu</strong> saisie dans la vue Fiscal.
          </p>
          <dl style={{ display: 'grid', gridTemplateColumns: '180px 1fr', gap: '8px 16px', fontSize: 14 }}>
            <dt style={{ color: 'var(--nv-muted)' }}>Exercice</dt>
            <dd>{exerciceSnap?.codeExercice || '—'}</dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Période (dates)</dt>
            <dd>
              {exerciceSnap?.dateDebut && exerciceSnap?.dateFin
                ? `${formatDateFr(exerciceSnap.dateDebut)} → ${formatDateFr(exerciceSnap.dateFin)}`
                : '—'}
              {exerciceSnap?.statut ? (
                <span style={{ marginLeft: 8, fontSize: 12, color: 'var(--nv-muted)' }}>
                  ({exerciceSnap.statut === 'cloture' ? 'clôturé' : 'ouvert'})
                </span>
              ) : null}
            </dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Jour de dépôt TVA (fiscal)</dt>
            <dd>
              {fiscal?.jourDepotTVA
                ? `${fiscal.jourDepotTVA}${String(fiscal.jourDepotTVA).match(/^\d+$/) ? ' du mois' : ''}`
                : '—'}
            </dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Catégorie de revenu</dt>
            <dd>{fiscal?.categorieRevenu || '—'}</dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Type d’impôt</dt>
            <dd>{fiscal?.typeImpot || '—'}</dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Régime fiscal</dt>
            <dd>{fiscal?.regimeFiscal || '—'}</dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Régime TVA (et assiette)</dt>
            <dd>
              {libelleRegimeTvaAvecAssiette(
                fiscal?.regimeTVA,
                fiscal?.assietteTVA || compta.parametres?.assietteTvaSource,
              ) || '—'}
            </dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Compte charge défaut</dt>
            <dd>{compta.parametres?.compteChargeDefault}</dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Compte fournisseur</dt>
            <dd>{compta.parametres?.compteFournisseur}</dd>
            <dt style={{ color: 'var(--nv-muted)' }}>Écritures</dt>
            <dd>{(compta.ecritures || []).length}</dd>
          </dl>
          {!readOnly && (
            <div
              style={{
                marginTop: 20,
                paddingTop: 16,
                borderTop: '1px solid var(--nv-border)',
                ...S_PAGE.toolbar,
              }}
            >
              <ComptaButton
                variant="secondary"
                title="Aperçu des impacts sur le plan et les écritures"
                onClick={handleResetFromFiscal}
              >
                Charger le plan PCG 2026 (ANC)…
              </ComptaButton>
              <ComptaButton
                variant="danger"
                title="Supprimer toutes les écritures de l’exercice actif"
                disabled={(compta.ecritures || []).length === 0}
                onClick={handleViderToutesEcritures}
              >
                Supprimer toutes les écritures…
              </ComptaButton>
            </div>
          )}
        </section>
      )}

      {tab === 'plan' && (
        <section style={NV.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ ...NV.sectionTitle, margin: 0 }}>
                Plan comptable PCG ({compta.planComptable?.length || 0} comptes)
              </h2>
              {planCompteFocus ? (
                <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginTop: 6, marginBottom: 0 }}>
                  Compte <strong>{planCompteFocus}</strong>
                  {findComptePlanAny(compta.planComptable || [], planCompteFocus)?.libelle
                    ? ` — ${findComptePlanAny(compta.planComptable || [], planCompteFocus).libelle}`
                    : ' — hors plan ou non trouvé'}
                  {' · '}
                  <ComptaTextLink
                    title="Grand livre"
                    onClick={() => comptaNav.openGrandLivreCompte(planCompteFocus)}
                  >
                    Grand livre
                  </ComptaTextLink>
                  {' · '}
                  <ComptaTextLink title="Balance" onClick={() => comptaNav.openBalanceCompte(planCompteFocus)}>
                    Balance
                  </ComptaTextLink>
                </p>
              ) : (
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginTop: 6, marginBottom: 0 }}>
                Catalogue développé : classes 1 à 7 — adapté à la catégorie de revenu{' '}
                <strong>{fiscal?.categorieRevenu || 'BIC'}</strong>. Les comptes numériques sont sur{' '}
                <strong>{LONGUEUR_NUMERO_COMPTE_PCG} caractères</strong> (zéros finaux, ex.{' '}
                <code style={{ fontSize: 12 }}>60700000</code>). Utilisez <strong>+ Compte</strong> pour
                ajouter, <strong>Supprimer</strong> pour retirer un compte sans mouvement.
              </p>
              )}
            </div>
            {!readOnly && (
              <div style={S_PAGE.toolbar}>
                <ComptaButton
                  variant="secondary"
                  title="Aperçu des comptes ajoutés, mis à jour ou normalisés avant validation"
                  onClick={handleMergePcg}
                >
                  Fusionner catalogue PCG…
                </ComptaButton>
                <ComptaButton
                  variant="secondary"
                  title={`Compléter les numéros numériques à ${LONGUEUR_NUMERO_COMPTE_PCG} caractères (plan, écritures, TVA)`}
                  onClick={handleAlignPlanNumerosPcg}
                >
                  Normaliser numéros ({LONGUEUR_NUMERO_COMPTE_PCG} car.)
                </ComptaButton>
                <ComptaButton
                  variant="secondary"
                  title="Aperçu des comptes retirés et des écritures concernées avant validation"
                  onClick={handleResetFromFiscal}
                >
                  Recharger PCG complet…
                </ComptaButton>
                <ComptaButton
                  variant="primary"
                  onClick={() => {
                    updateCompta({
                      ...compta,
                      planComptable: [
                        ...(compta.planComptable || []),
                        {
                          id: newId('pcg'),
                          numero: '',
                          libelle: 'Nouveau compte',
                          classe: planClasse || '6',
                          type: planClasse === '7' ? 'produit' : planClasse === '5' ? 'tresorerie' : planClasse === '4' ? 'passif' : planClasse === '2' || planClasse === '3' ? 'actif' : 'charge',
                          actif: true,
                          custom: true,
                        },
                      ],
                    });
                  }}
                >
                  + Compte
                </ComptaButton>
              </div>
            )}
          </div>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 6,
              marginBottom: 12,
            }}
          >
            <button
              type="button"
              onClick={() => setPlanClasse('')}
              style={comptaClasseChipStyle(planClasse === '')}
            >
              Toutes ({compta.planComptable?.length || 0})
            </button>
            {Object.entries(PCG_CLASS_LABELS).map(([cl, label]) => (
              <button
                key={cl}
                type="button"
                title={label}
                onClick={() => setPlanClasse(planClasse === cl ? '' : cl)}
                style={comptaClasseChipStyle(planClasse === cl)}
              >
                Cl. {cl} ({planCounts[cl] || 0})
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 12, alignItems: 'center' }}>
            <input
              type="search"
              placeholder="Rechercher n° compte ou libellé…"
              value={planSearch}
              onChange={(e) => setPlanSearch(e.target.value)}
              style={{ ...S.input, maxWidth: 320, flex: '1 1 200px' }}
            />
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={planGrouped}
                onChange={(e) => setPlanGrouped(e.target.checked)}
              />
              Affichage par classe
            </label>
            <span style={{ fontSize: 12, color: 'var(--nv-muted)' }}>
              {planFiltered.length} compte(s) affiché(s)
            </span>
          </div>

          {planFiltered.length === 0 ? (
            <p style={NV.muted}>
              Aucun compte — utilisez « Fusionner catalogue PCG » ou « Recharger PCG complet ».
            </p>
          ) : planGrouped ? (
            planGroups.map((grp) => (
              <div key={grp.classe} style={{ marginBottom: 20 }}>
                <h3
                  style={{
                    fontSize: 14,
                    fontWeight: 700,
                    marginBottom: 8,
                    padding: '8px 12px',
                    background: 'var(--nv-surface-muted, #f1f5f9)',
                    borderRadius: 8,
                  }}
                >
                  {grp.label} ({grp.comptes.length})
                </h3>
                <div style={S.tableWrap}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr>
                        <th style={{ ...S.th, width: 120 }}>
                          N° compte ({LONGUEUR_NUMERO_COMPTE_PCG} car.)
                        </th>
                        <th style={S.th}>Libellé</th>
                        {grp.classe === '7' && (
                          <>
                            <th style={S.th}>Code TVA</th>
                            <th style={S.th}>Compte TVA coll.</th>
                          </>
                        )}
                        <th style={{ ...S.th, width: 90 }}>Type</th>
                        {!readOnly && <th style={{ ...S.th, width: 88 }}>Actions</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {grp.comptes.map((c) => {
                        const i = (compta.planComptable || []).findIndex((x) => x.id === c.id);
                        return (
                          <tr
                            key={c.id}
                            id={`plan-row-${c.id}`}
                            style={planRowHighlightStyle(c.numero, planCompteFocus)}
                          >
                            <td style={S.td}>
                              <input
                                style={{ ...S.input, fontFamily: 'monospace' }}
                                value={c.numero}
                                disabled={readOnly || Boolean(c.auxiliaireTiers)}
                                inputMode="numeric"
                                maxLength={12}
                                placeholder={`${'0'.repeat(LONGUEUR_NUMERO_COMPTE_PCG)}`}
                                title={
                                  c.auxiliaireTiers
                                    ? 'Compte auxiliaire : numéro géré par les tiers'
                                    : `Saisie numérique : complétée à ${LONGUEUR_NUMERO_COMPTE_PCG} caractères à la validation`
                                }
                                onChange={(e) => {
                                  if (i < 0) return;
                                  const plan = [...compta.planComptable];
                                  const raw = e.target.value.replace(/\D/g, '');
                                  plan[i] = {
                                    ...c,
                                    numero: raw,
                                    classe: raw[0] || c.classe,
                                  };
                                  updateCompta({ ...compta, planComptable: plan });
                                }}
                                onBlur={(e) => {
                                  if (i < 0 || c.auxiliaireTiers) return;
                                  patchPlanCompteNumero(c.id, e.target.value);
                                }}
                              />
                            </td>
                            <td style={S.td}>
                              <input
                                style={S.input}
                                value={c.libelle}
                                disabled={readOnly}
                                onChange={(e) => {
                                  if (i < 0) return;
                                  const plan = [...compta.planComptable];
                                  plan[i] = { ...c, libelle: e.target.value };
                                  updateCompta({ ...compta, planComptable: plan });
                                }}
                              />
                            </td>
                            {grp.classe === '7' && (
                              <>
                                <td style={S.td}>
                                  {readOnly ? (
                                    libelleAssociationTvaProduit(compta, c)
                                  ) : (
                                    <select
                                      style={S.input}
                                      value={c.codeTvaId || ''}
                                      onChange={(e) =>
                                        patchCodeTvaCompteProduit(c.id, e.target.value || null)
                                      }
                                    >
                                      <option value="">— Spécifier —</option>
                                      {(compta.codesTva || [])
                                        .filter((t) => t.actif !== false)
                                        .map((t) => (
                                          <option key={t.id} value={t.id}>
                                            {t.code} ({t.taux} %)
                                          </option>
                                        ))}
                                    </select>
                                  )}
                                </td>
                                <td style={{ ...S.td, fontFamily: 'monospace', fontSize: 12 }}>
                                  {(compta.codesTva || []).find((t) => t.id === c.codeTvaId)
                                    ?.compteTvaCollectee || '—'}
                                </td>
                              </>
                            )}
                            <td style={S.td}>{PCG_TYPE_LABELS[c.type] || c.type}</td>
                            {!readOnly && (
                              <td style={S.td}>
                                <BtnSupprimerCompte
                                  numero={c.numero}
                                  disabled={compteEstMouvemente(compta, c.numero, comptesMouvementes)}
                                  onDelete={() => handleDeletePlanCompte(c.id, c.numero)}
                                />
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          ) : (
            <div style={S.tableWrap}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead>
                  <tr>
                    <th style={S.th}>N°</th>
                    <th style={S.th}>Libellé</th>
                    {planClasse === '7' && (
                      <>
                        <th style={S.th}>Code TVA</th>
                        <th style={S.th}>Compte TVA coll.</th>
                      </>
                    )}
                    <th style={S.th}>Cl.</th>
                    <th style={S.th}>Type</th>
                    {!readOnly && <th style={S.th}>Actions</th>}
                  </tr>
                </thead>
                <tbody>
                  {planFiltered.map((c) => (
                    <tr
                      key={c.id}
                      id={`plan-row-${c.id}`}
                      style={planRowHighlightStyle(c.numero, planCompteFocus)}
                    >
                      <td style={{ ...S.td, fontFamily: 'monospace', fontSize: 12 }}>{c.numero}</td>
                      <td style={S.td}>{c.libelle}</td>
                      {planClasse === '7' && String(c.numero).startsWith('7') && !c.auxiliaireTiers && (
                        <>
                          <td style={S.td}>
                            {readOnly ? (
                              libelleAssociationTvaProduit(compta, c)
                            ) : (
                              <select
                                style={S.input}
                                value={c.codeTvaId || ''}
                                onChange={(e) =>
                                  patchCodeTvaCompteProduit(c.id, e.target.value || null)
                                }
                              >
                                <option value="">— Spécifier —</option>
                                {(compta.codesTva || [])
                                  .filter((t) => t.actif !== false)
                                  .map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.code} ({t.taux} %)
                                    </option>
                                  ))}
                              </select>
                            )}
                          </td>
                          <td style={{ ...S.td, fontFamily: 'monospace', fontSize: 12 }}>
                            {(compta.codesTva || []).find((t) => t.id === c.codeTvaId)
                              ?.compteTvaCollectee || '—'}
                          </td>
                        </>
                      )}
                      {planClasse === '7' && (!String(c.numero).startsWith('7') || c.auxiliaireTiers) && (
                        <>
                          <td style={S.td}>—</td>
                          <td style={S.td}>—</td>
                        </>
                      )}
                      <td style={S.td}>{c.classe}</td>
                      <td style={S.td}>{PCG_TYPE_LABELS[c.type] || c.type}</td>
                      {!readOnly && (
                        <td style={S.td}>
                          <BtnSupprimerCompte
                            numero={c.numero}
                            disabled={compteEstMouvemente(compta, c.numero, comptesMouvementes)}
                            onDelete={() => handleDeletePlanCompte(c.id, c.numero)}
                          />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'lettrage' && (
        <LettrageAutomatiquePanel
          compta={compta}
          readOnly={readOnly}
          exerciceCode={exerciceSnap?.codeExercice}
          compteFocusExterne={lettrageCompteFocus}
          onApplyCompta={updateComptaLettrage}
        />
      )}

      {tab === 'controletva' && (
        <ControleTvaPanel
          compta={compta}
          fiscal={fiscal}
          exerciceSnap={exerciceSnap}
          readOnly={readOnly}
          savingCorrections={savingCorrections}
          onSaveCorrections={handleSaveCorrectionsPlan}
          onPurgeDoublonsOd={readOnly ? undefined : handlePurgeDoublonsOdRegul}
          onUpdateCompta={updateCompta}
          onApplyRegularisation={(next) => {
            updateCompta(next);
            toast.success(
              'OD de régularisation TVA ajoutée au brouillard — basculez en brouillon puis comptabilisez.',
            );
          }}
        />
      )}

      {tab === 'tva' && (
        <section style={NV.card}>
          <h2 style={NV.sectionTitle}>Codes TVA</h2>
          {produitsSansTva.length > 0 && (
            <p
              style={{
                fontSize: 13,
                color: '#b45309',
                background: '#fffbeb',
                padding: '10px 12px',
                borderRadius: 8,
                marginBottom: 16,
                lineHeight: 1.45,
              }}
            >
              {produitsSansTva.length} compte(s) de vente sans TVA associée — renseignez le code
              TVA dans le plan comptable (classe 7).
            </p>
          )}
          <div style={S.tableWrap}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={S.th}>Code</th>
                  <th style={S.th}>Libellé</th>
                  <th style={S.th}>Taux %</th>
                  <th style={S.th}>Compte TVA déductible</th>
                  <th style={S.th}>Compte TVA collectée</th>
                </tr>
              </thead>
              <tbody>
                {(compta.codesTva || []).map((c) => (
                  <tr key={c.id}>
                    <td style={S.td}>
                      <strong>{c.code}</strong>
                    </td>
                    <td style={S.td}>{c.libelle}</td>
                    <td style={S.td}>{c.taux} %</td>
                    <td style={S.td}>{c.compteTvaDeductible}</td>
                    <td style={S.td}>{c.compteTvaCollectee}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {tab === 'auxiliaires' && (
        <section style={NV.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Auxiliaires classe 4</h2>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginTop: 6, marginBottom: 0 }}>
                Fournisseurs : <strong>401FREE</strong>, <strong>401EDF</strong>… (401 + libellé, sans 0) —
                Clients : <strong>411…</strong>. La <strong>raison sociale</strong> est le nom saisi en achats.
              </p>
            </div>
            {!readOnly && (
              <div style={S_PAGE.toolbar}>
                <ComptaButton variant="secondary" onClick={handleReindexAux}>
                  Réindexer A → Z
                </ComptaButton>
                <ComptaButton variant="danger" onClick={handlePurgeAuxNonMouvementes}>
                  Supprimer les non mouvementés
                </ComptaButton>
              </div>
            )}
          </div>

          {[
            {
              title: 'Fournisseurs (401…)',
              kind: 'fournisseur',
              block: compta.auxiliairesTiers?.fournisseurs,
              entries: auxFournisseurs,
              comptesCp: comptesCharges,
              defaultCp: compta.parametres?.compteChargeDefault,
              onAdd: () => {
                const draft = JSON.parse(JSON.stringify(compta));
                findOrCreateAuxiliaireFournisseur(draft, `FOURNISSEUR ${auxFournisseurs.length + 1}`, {
                  reindex: true,
                });
                patchCompta(draft);
              },
            },
            {
              title: 'Clients (411…)',
              kind: 'client',
              block: compta.auxiliairesTiers?.clients,
              entries: auxClients,
              comptesCp: comptesProduits,
              defaultCp: compta.parametres?.compteProduitDefault || '707000',
              onAdd: () => {
                const draft = JSON.parse(JSON.stringify(compta));
                findOrCreateAuxiliaireClient(draft, `CLIENT ${auxClients.length + 1}`, { reindex: true });
                patchCompta(draft);
              },
            },
          ].map((section) => (
            <div key={section.kind} style={{ marginBottom: 28 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <h3 style={{ fontSize: 15, margin: 0 }}>{section.title}</h3>
                {!readOnly && (
                  <ComptaButton variant="primary" size="sm" onClick={section.onAdd}>
                    + {section.kind === 'client' ? 'Client' : 'Fournisseur'}
                  </ComptaButton>
                )}
              </div>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Lettre</th>
                      <th style={S.th}>N° compte</th>
                      <th style={S.th}>Libellé tiers</th>
                      <th style={S.th}>Raison sociale</th>
                      <th style={S.th}>Contrepartie</th>
                      <th style={S.th}>Code TVA</th>
                      {!readOnly && <th style={{ ...S.th, width: 88 }}>Actions</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {section.entries.filter((e) => e.actif !== false).length === 0 ? (
                      <tr>
                        <td colSpan={readOnly ? 6 : 7} style={{ ...S.td, color: 'var(--nv-muted)' }}>
                          Aucun auxiliaire — ajoutez-en ou saisissez un fournisseur en achats.
                        </td>
                      </tr>
                    ) : (
                      section.entries
                        .filter((e) => e.actif !== false)
                        .map((entry) => {
                          const blockKey = section.kind === 'client' ? 'clients' : 'fournisseurs';
                          return (
                            <tr key={entry.id}>
                              <td style={S.td}>
                                <strong>{entry.lettre}</strong>
                              </td>
                              <td style={S.td}>
                                <code>{entry.numero}</code>
                              </td>
                              <td style={S.td}>
                                <strong>
                                  {entry.libelle ||
                                    libelleAuxiliaireCompte(
                                      section.kind,
                                      entry.codeTiers || entry.lettre,
                                      nomTiersFromEntry(entry)
                                    )}
                                </strong>
                              </td>
                              <td style={S.td}>
                                <input
                                  style={S.input}
                                  disabled={readOnly}
                                  value={nomTiersFromEntry(entry)}
                                  placeholder={
                                    section.kind === 'client'
                                      ? 'Nom du client'
                                      : 'Raison sociale fournisseur'
                                  }
                                  onChange={(e) => {
                                    const draft = JSON.parse(JSON.stringify(compta));
                                    const ent = draft.auxiliairesTiers[blockKey].entries.find(
                                      (x) => x.id === entry.id
                                    );
                                    if (ent) ent.nomTiers = e.target.value.toUpperCase();
                                    patchCompta(draft);
                                  }}
                                  onBlur={() => {
                                    const draft = JSON.parse(JSON.stringify(compta));
                                    reindexAllAuxiliaires(draft);
                                    patchCompta(draft);
                                  }}
                                />
                              </td>
                              <td style={S.td}>
                                <input
                                  style={{ ...S.input, fontFamily: 'monospace' }}
                                  disabled={readOnly}
                                  value={entry.compteContrepartie || ''}
                                  placeholder="607000…"
                                  onChange={(e) => {
                                    const draft = JSON.parse(JSON.stringify(compta));
                                    const ent = draft.auxiliairesTiers[blockKey].entries.find(
                                      (x) => x.id === entry.id
                                    );
                                    if (ent) ent.compteContrepartie = e.target.value;
                                    patchCompta(draft);
                                  }}
                                  onBlur={(e) => {
                                    const num = e.target.value.trim();
                                    if (!num) return;
                                    const draft = JSON.parse(JSON.stringify(compta));
                                    const ent = draft.auxiliairesTiers[blockKey].entries.find(
                                      (x) => x.id === entry.id
                                    );
                                    if (!ent) return;
                                    const r = ensureCompteChargeInPlan(
                                      draft,
                                      num,
                                      `Charge ${nomTiersFromEntry(ent)}`
                                    );
                                    if (!r.ok) {
                                      toast.error(r.message || 'Contrepartie invalide');
                                      return;
                                    }
                                    ent.compteContrepartie = r.compte.numero;
                                    patchCompta(draft);
                                    if (r.created) {
                                      toast.success(`Compte ${r.compte.numero} créé au plan PCG.`);
                                    }
                                  }}
                                />
                              </td>
                              <td style={S.td}>
                                <select
                                  style={S.input}
                                  disabled={readOnly}
                                  value={entry.codeTvaId || ''}
                                  onChange={(e) => {
                                    const draft = JSON.parse(JSON.stringify(compta));
                                    const ent = draft.auxiliairesTiers[blockKey].entries.find(
                                      (x) => x.id === entry.id
                                    );
                                    if (ent) ent.codeTvaId = e.target.value || null;
                                    patchCompta(draft);
                                  }}
                                >
                                  <option value="">—</option>
                                  {(compta.codesTva || []).map((t) => (
                                    <option key={t.id} value={t.id}>
                                      {t.code} ({t.taux} %)
                                    </option>
                                  ))}
                                </select>
                              </td>
                              {!readOnly && (
                                <td style={S.td}>
                                  <BtnSupprimerCompte
                                    numero={entry.numero}
                                    disabled={compteEstMouvemente(
                                      compta,
                                      entry.numero,
                                      comptesMouvementes
                                    )}
                                    onDelete={() =>
                                      handleDeleteAuxiliaire(section.kind, entry.id, entry.numero)
                                    }
                                  />
                                </td>
                              )}
                            </tr>
                          );
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </section>
      )}

      {tab === 'brouillard' && (
        <section style={NV.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Saisie — brouillard obligatoire</h2>
            {!readOnly ? (
              <ComptaButton variant="primary" onClick={handleBasculerBrouillardValide}>
                Basculer le brouillard valide → brouillon
              </ComptaButton>
            ) : null}
          </div>
          <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12 }}>
            Saisissez ici les <strong>achats</strong>, <strong>ventes</strong>, <strong>périodiques</strong>{' '}
            (loyer, assurances…), <strong>OD</strong> et <strong>trésorerie</strong>. Chaque saisie passe par le
            brouillard : les lignes{' '}
            <strong>prêtes</strong> (validation OK) sont séparées des lignes <strong>en cours</strong>, puis
            bascule vers le brouillon.
          </p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
            {SAISIE_KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setSaisieKind(k.id)}
                style={comptaMainTabStyle(saisieKind === k.id)}
              >
                {k.label}
              </button>
            ))}
          </div>

          {saisieKind === 'achats' ? (
          <>
          <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 16 }}>
            Achats — date <strong>JJ/MM/AAAA</strong>, fournisseur avec liste filtrée (401 auto), montant{' '}
            <strong>TTC</strong>. Les lignes <strong>prêtes</strong> peuvent être basculées vers le brouillon ; les
            lignes <strong>en cours</strong> restent à compléter. Cliquez une ligne pour la sélectionner.
            Clavier : <strong>+</strong> / <strong>−</strong>, <strong>↑</strong> / <strong>↓</strong> entre lignes,{' '}
            <strong>←</strong> / <strong>→</strong> entre champs, <strong>Home</strong> / <strong>End</strong> première /
            dernière ligne, <strong>P</strong> / <strong>S</strong> ligne préc./suiv. si le champ est rempli.
          </p>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginBottom: 10,
            }}
          >
            {!readOnly && (
              <div style={S_PAGE.toolbar}>
                <ComptaButton
                  variant="secondary"
                  onClick={() => {
                    const last = achatsBrouillard.length - 1;
                    const fullIdx =
                      last >= 0
                        ? (compta.saisieAchats || []).findIndex((x) => x.id === achatsBrouillard[last].id)
                        : -1;
                    addLigneAchat({
                      inheritFromIndex: fullIdx >= 0 ? fullIdx : undefined,
                      insertAfterIndex: fullIdx >= 0 ? fullIdx : undefined,
                      focusField: 'date',
                    });
                  }}
                >
                  + Ligne
                </ComptaButton>
              </div>
            )}
          </div>
          <datalist id="achat-charges-list">
            {comptesChargeAchats.map((c) => (
              <option key={c.numero} value={c.numero}>
                {c.libelle}
              </option>
            ))}
          </datalist>
          <div
            style={{ ...S.tableWrap, outline: 'none' }}
            ref={achatsTableRef}
            tabIndex={achatsBrouillard.length > 0 && !readOnly ? 0 : -1}
            aria-label="Grille brouillard achats"
            onFocus={() => {
              if (Number.isFinite(brouillardFocusRow)) {
                rememberBrouillardCell(brouillardFocusRow, brouillardFocusField);
              }
            }}
          >
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1200 }}>
              <thead>
                <tr>
                  <th style={S.th}>Date</th>
                  <th style={S.th}>Libellé tiers</th>
                  <th style={S.th}>Cpt aux.</th>
                  <th style={S.th}>N° facture</th>
                  <th style={S.th}>TTC</th>
                  <th style={S.th}>Code TVA</th>
                  <th style={S.th}>Contrepartie</th>
                  <th style={S.th}>Libellé écriture</th>
                  <th style={S.th}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {achatsBrouillard.length === 0 ? (
                  <tr>
                    <td colSpan={9} style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)' }}>
                      Aucune ligne en brouillard — touche <strong>+</strong> ou « + Ligne »
                    </td>
                  </tr>
                ) : (
                  achatsBrouillardGroups.map((group) => (
                    <Fragment key={group.key}>
                      <BrouillardGroupeHeader
                        titre={group.title}
                        count={group.items.length}
                        variant={group.variant}
                      />
                      {group.items.map((l) => {
                    const i = (compta.saisieAchats || []).findIndex((x) => x.id === l.id);
                    if (i < 0) return null;
                    const sectionVariant = group.variant;
                    const tvaRow = (compta.codesTva || []).find((t) => t.id === l.codeTvaId);
                    const ligneMontants = syncLigneAchatMontants(l, compta.codesTva);
                    const ht = round2(ligneMontants.ht);
                    const ttc = round2(ligneMontants.ttc);
                    const tva = tvaRow ? round2(ttc - ht) : 0;
                    const cpLibellePlan =
                      libelleComptePcg(compta.planComptable, l.compteCharge) ||
                      libelleCataloguePcg(l.compteCharge) ||
                      '';
                    const rowActive = i === brouillardFocusRow;
                    const rowStyle = {
                      background: rowActive
                        ? '#ecfdf5'
                        : sectionVariant === 'presentes'
                          ? '#f8fdf9'
                          : '#fffdf7',
                      boxShadow: rowActive
                        ? 'inset 3px 0 0 #0d9488'
                        : sectionVariant === 'presentes'
                          ? 'inset 3px 0 0 #22c55e'
                          : 'inset 3px 0 0 #f59e0b',
                    };
                    const onCellFocus = (fieldId) => () => rememberBrouillardCell(i, fieldId);
                    return (
                      <Fragment key={l.id}>
                      <tr
                        style={rowStyle}
                        aria-selected={rowActive}
                        onMouseDown={(e) => {
                          if (readOnly) return;
                          if (e.target.closest('input,select,textarea,button,a,label')) return;
                          const field = brouillardFocusField || 'date';
                          rememberBrouillardCell(i, field);
                          requestAnimationFrame(() => {
                            focusSaisieAchatField(achatsTableRef.current, i, field);
                          });
                        }}
                      >
                        <td style={S.td}>
                          <AchatDateFrInput
                            disabled={readOnly}
                            data-achat-row={i}
                            data-achat-field="date"
                            onFocus={onCellFocus('date')}
                            value={l.dateFacture}
                            defaultYear={achatsPeriode?.defaultYear}
                            periode={achatsPeriode}
                            inputStyle={S.input}
                            onCommit={(ymd) => {
                              if (ymd === String(l.dateFacture || '').slice(0, 10)) return;
                              const rows = [...compta.saisieAchats];
                              rows[i] = { ...l, dateFacture: ymd };
                              updateCompta({ ...compta, saisieAchats: rows });
                            }}
                            onKeyDown={(e) => handleAchatChainKeyDown(e, i, 'date', l)}
                            autoFocus={i === 0}
                          />
                        </td>
                        <td style={S.td}>
                          <AchatFournisseurInput
                            disabled={readOnly}
                            data-achat-row={i}
                            data-achat-field="fournisseur"
                            onFocus={onCellFocus('fournisseur')}
                            listId="achat-fournisseurs-list"
                            value={l.fournisseur}
                            compta={compta}
                            suggestions={fournisseurSuggestions}
                            inputStyle={S.input}
                            onChange={(nom) => {
                              const rows = [...compta.saisieAchats];
                              rows[i] = { ...l, fournisseur: nom };
                              updateCompta({ ...compta, saisieAchats: rows });
                            }}
                            onCommit={(nom) => {
                              commitFournisseurLigne(i, nom, {
                                codeTvaId: l.codeTvaId,
                                compteCharge: l.compteCharge,
                              });
                            }}
                            onKeyDown={(e) => handleAchatChainKeyDown(e, i, 'fournisseur', l)}
                          />
                        </td>
                        <td style={S.td}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
                            {l.compteFournisseurAux || '—'}
                          </span>
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            data-achat-row={i}
                            data-achat-field="numeroFacture"
                            onFocus={onCellFocus('numeroFacture')}
                            value={l.numeroFacture}
                            onChange={(e) => {
                              const rows = [...compta.saisieAchats];
                              rows[i] = { ...l, numeroFacture: e.target.value };
                              updateCompta({ ...compta, saisieAchats: rows });
                            }}
                            onKeyDown={(e) => handleAchatChainKeyDown(e, i, 'numeroFacture', l)}
                          />
                        </td>
                        <td style={S.td}>
                          <AchatTtcInput
                            value={ligneMontants.ttc}
                            disabled={readOnly}
                            rowIndex={i}
                            onFocus={onCellFocus('ttc')}
                            onCommit={(ttc) => {
                              const rows = [...compta.saisieAchats];
                              rows[i] = syncLigneAchatMontants({ ...l, ttc }, compta.codesTva);
                              updateCompta({ ...compta, saisieAchats: rows });
                            }}
                            onKeyDown={(e) => handleAchatChainKeyDown(e, i, 'ttc', l)}
                          />
                          {ttc > 0 && tvaRow && (
                            <div style={{ fontSize: 11, color: 'var(--nv-muted)' }}>
                              HT {formatMontant(ht)}
                              {tva > 0 ? ` · TVA ${formatMontant(tva)}` : ''}
                            </div>
                          )}
                        </td>
                        <td style={S.td}>
                          <select
                            style={S.input}
                            disabled={readOnly}
                            data-achat-row={i}
                            data-achat-field="codeTva"
                            onFocus={onCellFocus('codeTva')}
                            value={l.codeTvaId || ''}
                            onKeyDown={(e) => handleAchatChainKeyDown(e, i, 'codeTva', l)}
                            onChange={(e) => {
                              const draft = JSON.parse(JSON.stringify(compta));
                              const codeTvaId = e.target.value || null;
                              const rows = [...draft.saisieAchats];
                              rows[i] = syncLigneAchatMontants({ ...l, codeTvaId }, draft.codesTva);
                              if (rows[i].auxiliaireFournisseurId) {
                                const ent = draft.auxiliairesTiers.fournisseurs.entries.find(
                                  (x) => x.id === rows[i].auxiliaireFournisseurId
                                );
                                if (ent) ent.codeTvaId = codeTvaId;
                              }
                              draft.saisieAchats = rows;
                              patchCompta(draft);
                            }}
                          >
                            <option value="">—</option>
                            {(compta.codesTva || []).map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.code} ({t.taux} %)
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={S.td}>
                          <input
                            style={{ ...S.input, fontFamily: 'monospace', minWidth: 100 }}
                            disabled={readOnly}
                            list="achat-charges-list"
                            data-achat-row={i}
                            data-achat-field="compteCharge"
                            onFocus={onCellFocus('compteCharge')}
                            value={l.compteCharge || ''}
                            placeholder="607000…"
                            onChange={(e) => {
                              const rows = [...compta.saisieAchats];
                              rows[i] = { ...l, compteCharge: e.target.value };
                              updateCompta({ ...compta, saisieAchats: rows });
                            }}
                            onKeyDown={(e) => handleAchatChainKeyDown(e, i, 'compteCharge', l)}
                            onBlur={(e) => {
                              applyContrepartieLigne(i, e.target.value);
                            }}
                          />
                          {cpLibellePlan ? (
                            <div
                              style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 4, lineHeight: 1.3 }}
                              title="Intitulé plan PCG"
                            >
                              {cpLibellePlan}
                            </div>
                          ) : null}
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            data-achat-row={i}
                            data-achat-field="libelle"
                            onFocus={onCellFocus('libelle')}
                            value={
                              String(l.libelle ?? '').trim() !== ''
                                ? l.libelle
                                : l.fournisseur || ''
                            }
                            placeholder={
                              l.fournisseur
                                ? `Défaut : ${l.fournisseur}`
                                : 'Reprend le libellé tiers'
                            }
                            title="Libellé de l’écriture — vide = libellé tiers"
                            onChange={(e) => {
                              const rows = [...compta.saisieAchats];
                              rows[i] = { ...l, libelle: e.target.value };
                              updateCompta({ ...compta, saisieAchats: rows });
                            }}
                            onBlur={() => {
                              if (!String(l.libelle ?? '').trim() && l.fournisseur) {
                                const rows = [...compta.saisieAchats];
                                rows[i] = {
                                  ...l,
                                  libelle: libelleEcritureEffectifAchat({
                                    ...l,
                                    libelle: '',
                                  }),
                                };
                                updateCompta({ ...compta, saisieAchats: rows });
                              }
                            }}
                            onKeyDown={(e) => handleAchatChainKeyDown(e, i, 'libelle', l)}
                          />
                        </td>
                        <td style={S.td}>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: 6,
                              color: sectionVariant === 'presentes' ? '#15803d' : '#b45309',
                              background: sectionVariant === 'presentes' ? '#dcfce7' : '#fef3c7',
                            }}
                          >
                            {sectionVariant === 'presentes' ? 'Prête' : 'En cours'}
                          </span>
                        </td>
                      </tr>
                      </Fragment>
                    );
                  })}
                    </Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
          </>
          ) : null}

          {saisieKind === 'ventes' ? (
            <SaisieVentesBrouillardSection
              compta={compta}
              readOnly={readOnly}
              rows={ventesBrouillard}
              comptesProduit={comptesProduitVentes}
              onPatchCompta={patchCompta}
              onUpdateCompta={updateCompta}
              onRequestRemoveRow={requestRemoveLigneVente}
            />
          ) : null}

          {saisieKind === 'periodiques' ? (
            <SaisiePeriodiquesBrouillardSection
              compta={compta}
              readOnly={readOnly}
              rows={periodiquesBrouillard}
              comptesCharge={comptesChargeAchats}
              onPatchCompta={patchCompta}
              onSwitchToAchats={() => setSaisieKind('achats')}
            />
          ) : null}

          {saisieKind === 'immobilisations' ? (
            <SaisieImmobilisationsSection
              compta={compta}
              readOnly={readOnly}
              rows={immobilisationsBrouillard}
              periodeExercice={achatsPeriode}
              onPatchCompta={patchCompta}
              onSwitchToOd={() => setSaisieKind('od')}
            />
          ) : null}

          {saisieKind === 'emprunts' ? (
            <SaisieEmpruntsSection
              compta={compta}
              readOnly={readOnly}
              rows={empruntsBrouillard}
              comptesEmprunt={comptesEmpruntPlan}
              comptesInterets={comptesInteretsPlan}
              onPatchCompta={patchCompta}
              onSwitchToTresorerie={() => setSaisieKind('tresorerie')}
            />
          ) : null}

          {saisieKind === 'od' ? (
            <SaisieEcritureManuellePanel
              compta={compta}
              readOnly={readOnly}
              journalCodes={[JOURNAL_SAISIE_MANUELLE.OD]}
              rows={odBrouillard}
              onPatchCompta={patchCompta}
              onAdd={addSaisieEcritureManuelle}
            />
          ) : null}

          {saisieKind === 'tresorerie' ? (
            <SaisieEcritureManuellePanel
              compta={compta}
              readOnly={readOnly}
              journalCodes={[JOURNAL_SAISIE_MANUELLE.BANQUE]}
              rows={tresorerieBrouillard}
              onPatchCompta={patchCompta}
              onAdd={addSaisieEcritureManuelle}
              tresorerie
            />
          ) : null}

          {ecrituresBrouillard.filter(
            (s) =>
              !['OD', 'BQ', 'CAI'].includes(String(s.ecriture?.journalCode || '').toUpperCase()) ||
              ['controle-tva', 'lettrage', 'import'].some((x) =>
                String(s.origin || s.ecriture?.source || '').includes(x),
              ),
          ).length > 0 ? (
            <div style={{ marginTop: 20 }}>
              <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 8px' }}>
                Écritures générées (TVA, lettrage, import…)
              </h3>
              <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10, lineHeight: 1.45 }}>
                Provenant des assistants — basculez en brouillon puis comptabilisez.
              </p>
              <div style={S.tableWrap}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Date</th>
                      <th style={S.th}>Journal</th>
                      <th style={S.th}>Libellé</th>
                      <th style={S.th}>Montant</th>
                      <th style={S.th}>Origine</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ecrituresBrouillard
                      .filter(
                        (s) =>
                          !['OD', 'BQ', 'CAI'].includes(
                            String(s.ecriture?.journalCode || '').toUpperCase(),
                          ) ||
                          ['controle-tva', 'lettrage', 'import'].some((x) =>
                            String(s.origin || s.ecriture?.source || '').includes(x),
                          ),
                      )
                      .map((s) => {
                      const ec = s.ecriture || {};
                      return (
                        <tr key={s.id}>
                          <td style={S.td}>{formatDateFr(ec.date)}</td>
                          <td style={S.td}>
                            <code>{ec.journalCode || 'OD'}</code>
                          </td>
                          <td style={S.td}>{s.libelleResume || ec.libelle || '—'}</td>
                          <td style={S.td}>{formatMontant(ec.totalDebit)}</td>
                          <td style={S.td}>{s.origin || ec.source || '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </section>
      )}

      {tab === 'brouillon' && (
        <section style={NV.card}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Brouillon — à comptabiliser</h2>
            {!readOnly &&
            achatsBrouillon.length + ventesBrouillon.length + ecrituresBrouillon.length > 0 ? (
              <ComptaButton variant="primary" onClick={handleComptabiliserTout}>
                Comptabiliser tout
              </ComptaButton>
            ) : null}
          </div>
          <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 16 }}>
            Lignes validées depuis le brouillard : vérifiez l’<strong>écriture proposée</strong>, puis{' '}
            <strong>comptabilisez</strong>. Vous pouvez renvoyer une ligne vers le brouillard pour la modifier,
            ou <strong>décomptabiliser</strong> une écriture déjà passée en journal pour la repasser en brouillon.
          </p>
          <div style={S.tableWrap}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1200 }}>
              <thead>
                <tr>
                  <th style={S.th}>Date</th>
                  <th style={S.th}>Libellé tiers</th>
                  <th style={S.th}>Cpt aux.</th>
                  <th style={S.th}>N° facture</th>
                  <th style={S.th}>TTC</th>
                  <th style={S.th}>Code TVA</th>
                  <th style={S.th}>Contrepartie</th>
                  <th style={S.th}>Libellé écriture</th>
                  <th style={S.th}>Statut</th>
                  <th style={S.th} />
                </tr>
              </thead>
              <tbody>
                {achatsBrouillon.length === 0 &&
                ventesBrouillon.length === 0 &&
                ecrituresBrouillon.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)' }}>
                      Aucune ligne en brouillon — basculez des lignes depuis le brouillard
                    </td>
                  </tr>
                ) : null}
                {achatsBrouillon.map((l) => {
                    const tvaRow = (compta.codesTva || []).find((t) => t.id === l.codeTvaId);
                    const ligneMontants = syncLigneAchatMontants(l, compta.codesTva);
                    const ht = round2(ligneMontants.ht);
                    const ttc = round2(ligneMontants.ttc);
                    const tva = tvaRow ? round2(ttc - ht) : 0;
                    const ecritureProposee = ecrituresProposeesAchat.get(l.id) || null;
                    return (
                      <Fragment key={l.id}>
                        <tr style={{ background: '#fffbeb' }}>
                          <td style={S.td}>{formatDateFr(l.dateFacture)}</td>
                          <td style={S.td}>{l.fournisseur || '—'}</td>
                          <td style={S.td}>
                            <code>{l.compteFournisseurAux || '—'}</code>
                          </td>
                          <td style={S.td}>{l.numeroFacture || '—'}</td>
                          <td style={S.td}>
                            <strong>{formatMontant(ttc)}</strong>
                            {ttc > 0 && tvaRow && (
                              <div style={{ fontSize: 11, color: 'var(--nv-muted)' }}>
                                HT {formatMontant(ht)}
                                {tva > 0 ? ` · TVA ${formatMontant(tva)}` : ''}
                              </div>
                            )}
                          </td>
                          <td style={S.td}>
                            {tvaRow ? `${tvaRow.code} (${tvaRow.taux} %)` : '—'}
                          </td>
                          <td style={S.td}>
                            <code>{l.compteCharge || '—'}</code>
                          </td>
                          <td style={S.td}>{l.libelle || '—'}</td>
                          <td style={S.td}>
                            <span
                              style={{
                                display: 'inline-block',
                                fontSize: 11,
                                fontWeight: 700,
                                padding: '3px 8px',
                                borderRadius: 6,
                                color: '#b45309',
                                background: '#fef3c7',
                              }}
                            >
                              Brouillon
                            </span>
                          </td>
                          <td style={S.td}>
                            {!readOnly && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <ComptaButton
                                  variant="primary"
                                  size="sm"
                                  onClick={() => handleComptabiliserLigne(l.id)}
                                >
                                  Comptabiliser
                                </ComptaButton>
                                <ComptaButton
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRepasserEnBrouillard(l.id)}
                                >
                                  ← Brouillard
                                </ComptaButton>
                              </div>
                            )}
                          </td>
                        </tr>
                        {ecritureProposee ? (
                          <tr>
                            <td
                              colSpan={10}
                              style={{
                                padding: '10px 12px 14px',
                                verticalAlign: 'top',
                                borderBottom: '2px solid var(--nv-border)',
                                background: '#f0fdf4',
                              }}
                            >
                              <EcritureComptablePanel
                                ecriture={ecritureProposee}
                                journaux={compta.journaux}
                                planComptable={compta.planComptable}
                                tiersLibelle={l.fournisseur}
                                compact
                                proposed
                              />
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                {ventesBrouillon.map((l) => {
                    const tvaRow = (compta.codesTva || []).find((t) => t.id === l.codeTvaId);
                    const ligneMontants = syncLigneAchatMontants(l, compta.codesTva);
                    const ttc = round2(ligneMontants.ttc);
                    const ht = round2(ligneMontants.ht);
                    const ecritureProposee = ecrituresProposeesVente.get(l.id) || null;
                    return (
                      <Fragment key={`vte-${l.id}`}>
                        <tr style={{ background: '#eff6ff' }}>
                          <td style={S.td}>{formatDateFr(l.dateFacture)}</td>
                          <td style={S.td}>{l.client || '—'}</td>
                          <td style={S.td}>
                            <code>{l.compteClientAux || '—'}</code>
                          </td>
                          <td style={S.td}>{l.numeroFacture || '—'}</td>
                          <td style={S.td}>
                            <strong>{formatMontant(ttc)}</strong>
                            {ttc > 0 && tvaRow ? (
                              <div style={{ fontSize: 11, color: 'var(--nv-muted)' }}>
                                HT {formatMontant(ht)}
                              </div>
                            ) : null}
                          </td>
                          <td style={S.td}>
                            {tvaRow ? `${tvaRow.code} (${tvaRow.taux} %)` : '—'}
                          </td>
                          <td style={S.td}>
                            <code>{l.compteProduit || '—'}</code>
                          </td>
                          <td style={S.td}>{l.libelle || '—'}</td>
                          <td style={S.td}>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6, color: '#1d4ed8', background: '#dbeafe' }}>
                              Brouillon
                            </span>
                          </td>
                          <td style={S.td}>
                            {!readOnly && (
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                <ComptaButton variant="primary" size="sm" onClick={() => handleComptabiliserLigneVente(l.id)}>
                                  Comptabiliser
                                </ComptaButton>
                                <ComptaButton variant="ghost" size="sm" onClick={() => handleRepasserVenteEnBrouillard(l.id)}>
                                  ← Brouillard
                                </ComptaButton>
                              </div>
                            )}
                          </td>
                        </tr>
                        {ecritureProposee ? (
                          <tr>
                            <td colSpan={10} style={{ padding: '10px 12px 14px', background: '#f0fdf4', borderBottom: '2px solid var(--nv-border)' }}>
                              <EcritureComptablePanel
                                ecriture={ecritureProposee}
                                journaux={compta.journaux}
                                planComptable={compta.planComptable}
                                tiersLibelle={l.client}
                                compact
                                proposed
                              />
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                {ecrituresBrouillon.map((s) => {
                  const ec = s.ecriture || {};
                  return (
                    <Fragment key={s.id}>
                      <tr style={{ background: '#fffbeb' }}>
                        <td style={S.td}>{formatDateFr(ec.date)}</td>
                        <td style={S.td} colSpan={2}>
                          <strong>{s.libelleResume || ec.libelle || '—'}</strong>
                          <div style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 2 }}>
                            {ec.journalCode || 'OD'} · {s.origin || ec.source || 'od'}
                          </div>
                        </td>
                        <td style={S.td} colSpan={3}>
                          <strong>{formatMontant(ec.totalDebit)}</strong>
                        </td>
                        <td style={S.td}>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: 6,
                              color: '#b45309',
                              background: '#fef3c7',
                            }}
                          >
                            Brouillon
                          </span>
                        </td>
                        <td style={S.td}>
                          {!readOnly && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                              <ComptaButton
                                variant="primary"
                                size="sm"
                                onClick={() => handleComptabiliserSaisieEcriture(s.id)}
                              >
                                Comptabiliser
                              </ComptaButton>
                              <ComptaButton
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRepasserSaisieEcritureEnBrouillard(s.id)}
                              >
                                ← Brouillard
                              </ComptaButton>
                            </div>
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td
                          colSpan={10}
                          style={{
                            padding: '10px 12px 14px',
                            verticalAlign: 'top',
                            borderBottom: '2px solid var(--nv-border)',
                            background: '#f0fdf4',
                          }}
                        >
                          <EcritureComptablePanel
                            ecriture={ec}
                            journaux={compta.journaux}
                            planComptable={compta.planComptable}
                            compact
                            proposed
                          />
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
                {achatsComptabilises.length + ventesComptabilisees.length + ecrituresSaisieComptabilisees.length > 0 ? (
                  <tr>
                    <td
                      colSpan={10}
                      style={{
                        ...S.td,
                        padding: '14px 12px 8px',
                        fontSize: 12,
                        fontWeight: 700,
                        color: 'var(--nv-muted)',
                        background: 'var(--nv-surface-muted, #f8fafc)',
                        borderTop: '2px solid var(--nv-border)',
                      }}
                    >
                      Comptabilisé — décomptabiliser pour repasser en brouillon
                    </td>
                  </tr>
                ) : null}
                {achatsComptabilises.map((l) => {
                    const ecritureLigne = l.ecritureId
                      ? (compta.ecritures || []).find((e) => e.id === l.ecritureId)
                      : null;
                    if (!ecritureLigne) return null;
                    return (
                      <Fragment key={`cpt-${l.id}`}>
                        <tr style={{ background: 'rgba(220, 252, 231, 0.35)' }}>
                          <td style={S.td}>{formatDateFr(l.dateFacture)}</td>
                          <td style={S.td}>{l.fournisseur || '—'}</td>
                          <td style={S.td}>
                            <code>{l.compteFournisseurAux || '—'}</code>
                          </td>
                          <td style={S.td}>{l.numeroFacture || '—'}</td>
                          <td style={S.td}>
                            {formatMontant(syncLigneAchatMontants(l, compta.codesTva).ttc)}
                          </td>
                          <td style={S.td}>—</td>
                          <td style={S.td}>
                            <code>{l.compteCharge || '—'}</code>
                          </td>
                          <td style={S.td}>{l.libelle || '—'}</td>
                          <td style={S.td}>
                            <span
                              style={{
                                display: 'inline-block',
                                fontSize: 11,
                                fontWeight: 700,
                                padding: '3px 8px',
                                borderRadius: 6,
                                color: '#15803d',
                                background: '#dcfce7',
                              }}
                            >
                              Comptabilisé
                            </span>
                          </td>
                          <td style={S.td}>
                            {!readOnly && (
                              <ComptaButton
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDecomptabiliserEcriture(ecritureLigne.id)}
                              >
                                Décomptabiliser
                              </ComptaButton>
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={10} style={{ padding: '10px 12px 14px', background: '#f8fafc' }}>
                            <EcritureComptablePanel
                              ecriture={ecritureLigne}
                              journaux={compta.journaux}
                              planComptable={compta.planComptable}
                              tiersLibelle={l.fournisseur}
                              compact
                            />
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                {ventesComptabilisees.map((l) => {
                    const ecritureLigne = l.ecritureId
                      ? (compta.ecritures || []).find((e) => e.id === l.ecritureId)
                      : null;
                    if (!ecritureLigne) return null;
                    return (
                      <Fragment key={`cpt-vte-${l.id}`}>
                        <tr style={{ background: 'rgba(219, 234, 254, 0.45)' }}>
                          <td style={S.td}>{formatDateFr(l.dateFacture)}</td>
                          <td style={S.td}>{l.client || '—'}</td>
                          <td style={S.td}>
                            <code>{l.compteClientAux || '—'}</code>
                          </td>
                          <td style={S.td}>{l.numeroFacture || '—'}</td>
                          <td style={S.td}>
                            {formatMontant(syncLigneAchatMontants(l, compta.codesTva).ttc)}
                          </td>
                          <td style={S.td}>—</td>
                          <td style={S.td}>
                            <code>{l.compteProduit || '—'}</code>
                          </td>
                          <td style={S.td}>{l.libelle || '—'}</td>
                          <td style={S.td}>
                            <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 8px', borderRadius: 6, color: '#15803d', background: '#dcfce7' }}>
                              Comptabilisé
                            </span>
                          </td>
                          <td style={S.td}>
                            {!readOnly && (
                              <ComptaButton variant="ghost" size="sm" onClick={() => handleDecomptabiliserEcriture(ecritureLigne.id)}>
                                Décomptabiliser
                              </ComptaButton>
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={10} style={{ padding: '10px 12px 14px', background: '#f8fafc' }}>
                            <EcritureComptablePanel
                              ecriture={ecritureLigne}
                              journaux={compta.journaux}
                              planComptable={compta.planComptable}
                              tiersLibelle={l.client}
                              compact
                            />
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                {ecrituresSaisieComptabilisees.map((s) => {
                  const ecritureLigne = s.ecritureId
                    ? (compta.ecritures || []).find((e) => e.id === s.ecritureId)
                    : null;
                  const ec = ecritureLigne || s.ecriture || {};
                  if (!ecritureLigne) return null;
                  return (
                    <Fragment key={`cpt-s-${s.id}`}>
                      <tr style={{ background: 'rgba(220, 252, 231, 0.35)' }}>
                        <td style={S.td}>{formatDateFr(ec.date)}</td>
                        <td style={S.td} colSpan={2}>
                          <strong>{s.libelleResume || ec.libelle || '—'}</strong>
                          <div style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 2 }}>
                            {ec.journalCode || 'OD'} · {s.origin || ec.source || 'od'}
                          </div>
                        </td>
                        <td style={S.td} colSpan={3}>
                          <strong>{formatMontant(ec.totalDebit)}</strong>
                        </td>
                        <td style={S.td} colSpan={2} />
                        <td style={S.td}>
                          <span
                            style={{
                              display: 'inline-block',
                              fontSize: 11,
                              fontWeight: 700,
                              padding: '3px 8px',
                              borderRadius: 6,
                              color: '#15803d',
                              background: '#dcfce7',
                            }}
                          >
                            Comptabilisé
                          </span>
                        </td>
                        <td style={S.td}>
                          {!readOnly && (
                            <ComptaButton
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDecomptabiliserEcriture(ecritureLigne.id)}
                            >
                              Décomptabiliser
                            </ComptaButton>
                          )}
                        </td>
                      </tr>
                      <tr>
                        <td colSpan={10} style={{ padding: '10px 12px 14px', background: '#f8fafc' }}>
                          <EcritureComptablePanel
                            ecriture={ec}
                            journaux={compta.journaux}
                            planComptable={compta.planComptable}
                            compact
                          />
                        </td>
                      </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {EDITION_TAB_IDS.includes(tab) ? (
        <ComptaEditionsShell activeTab={tab}>
          {editionCorrigerPlan ? (
            <CorrigerPlanPcgPanel
              lignesHorsPlan={lignesHorsPlanEditions}
              planComptable={compta?.planComptable || []}
              compta={compta}
              dateExerciceDebut={exerciceSnap?.dateDebut}
              readOnly={readOnly}
              saving={savingCorrections}
              backLabel={editionCorrigerBackLabel(tab)}
              onBack={() => setEditionCorrigerPlan(false)}
              onPurgeDoublonsOd={readOnly ? undefined : handlePurgeDoublonsOdRegul}
              onSave={(payload) =>
                handleSaveCorrectionsPlan(payload, () => setEditionCorrigerPlan(false))
              }
            />
          ) : (
            <>
              <BandeauComptesHorsPlan
                nbSansPlan={nbSansPlanEditions}
                readOnly={readOnly}
                onCorriger={readOnly ? undefined : () => setEditionCorrigerPlan(true)}
              />

              {tab === 'balance' && (
            <BalanceGeneralePanel
              embedded
              balance={balance}
              exerciceSnap={exerciceSnap}
              planComptable={compta?.planComptable || []}
              balanceHighlightCompte={balanceHighlightCompte}
            />
              )}

              {tab === 'journal' && (
            <div style={{ width: '100%' }} ref={journalFocus?.ecritureId ? journalAnchorRef : undefined}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
            <div>
              <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Journal des écritures</h2>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: '6px 0 0' }}>
                {(compta.journaux || []).filter((j) => j?.actif !== false).length} journal(aux) ·{' '}
                {journalEdition.length} affiché(s)
                {journalFocus ? ' · filtre actif' : ''}
                {!readOnly
                  ? ' · sélection par journal ; écritures AN et lettrées non supprimables'
                  : ''}
              </p>
            </div>
            <div style={S_PAGE.toolbar}>
              {journalFocus && !journalSelectionJournalId ? (
                <ComptaButton variant="ghost" onClick={() => comptaNav.showAllJournals()}>
                  Tous les journaux
                </ComptaButton>
              ) : null}
            {!readOnly ? (
              <>
                <ComptaButton
                  variant="secondary"
                  title="Sélectionner toutes les écritures du journal actif"
                  disabled={
                    !journalSelectionJournalId &&
                    !journalFocus?.journalId
                  }
                  onClick={selectAllEcrituresJournalActif}
                >
                  Tout sélectionner (journal)
                </ComptaButton>
                {journalSelectedEcritureIds.size > 0 ? (
                  <ComptaButton variant="ghost" onClick={clearJournalSelection}>
                    Désélectionner
                  </ComptaButton>
                ) : null}
                <ComptaButton
                  variant="danger"
                  title={
                    journalSelectionMeta
                      ? `Supprimer les écritures cochées du journal ${journalSelectionMeta.journalCode}`
                      : 'Supprimer les écritures cochées'
                  }
                  disabled={
                    journalSelectionSupprimablesCount === 0 || !journalSelectionJournalId
                  }
                  onClick={handleSupprimerEcrituresJournal}
                >
                  Supprimer la sélection
                  {journalSelectionSupprimablesCount > 0 && journalSelectionMeta
                    ? ` · ${journalSelectionMeta.journalCode} (${journalSelectionSupprimablesCount})`
                    : ''}
                </ComptaButton>
              </>
            ) : null}
            {!readOnly ? (
              <ComptaButton
                variant="danger"
                title="Supprimer toutes les écritures après confirmation"
                disabled={(compta.ecritures || []).length === 0}
                onClick={handleViderToutesEcritures}
              >
                Vider toutes les écritures
              </ComptaButton>
            ) : null}
            <ComptaButton
              variant="secondary"
              onClick={() => {
                const rows = [];
                const source = journalFocus ? journalEditionAffiche : journalEdition;
                for (const sec of source) {
                  for (const ec of sec.ecritures) {
                    for (const ln of ec.lignes || []) {
                      rows.push({
                        journal: sec.journalCode,
                        date: ec.date,
                        piece: ec.piece,
                        numeroFacture: ec.numeroFacture || '',
                        compte: ln.compteNumero,
                        libelleMouvement: libelleMouvementLigne(
                          compta.planComptable,
                          ln.compteNumero,
                          ln.libelle,
                          ec.libelle,
                        ),
                        debit: ln.debit,
                        credit: ln.credit,
                      });
                    }
                  }
                }
                downloadCsv(
                  `journal-${exerciceSnap?.codeExercice || 'ex'}.csv`,
                  exportCsv(rows, [
                    { key: 'journal', label: 'Journal' },
                    { key: 'date', label: 'Date' },
                    { key: 'piece', label: 'Pièce' },
                    { key: 'numeroFacture', label: 'N° facture' },
                    { key: 'compte', label: 'Compte' },
                    { key: 'libelleMouvement', label: 'Libellé mouvement' },
                    { key: 'debit', label: 'Débit' },
                    { key: 'credit', label: 'Crédit' },
                  ])
                );
              }}
            >
              Export CSV
            </ComptaButton>
            </div>
          </div>
          {journalFocus ? (
            <div
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 10,
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontSize: 13,
                color: '#1e40af',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>
                {journalFocus.ecritureId
                  ? 'Affichage d’une écriture — '
                  : journalFocus.journalId
                    ? 'Journal filtré — '
                    : journalFocus.compteNumero
                      ? `Écritures du compte ${journalFocus.compteNumero} — `
                      : ''}
                <button
                  type="button"
                  onClick={() => comptaNav.showAllJournals()}
                  style={{
                    background: 'none',
                    border: 'none',
                    padding: 0,
                    color: 'var(--nv-accent)',
                    cursor: 'pointer',
                    textDecoration: 'underline',
                    font: 'inherit',
                    fontSize: 'inherit',
                  }}
                >
                  Afficher tous les journaux
                </button>
              </span>
            </div>
          ) : null}
          {journalSelectionMeta && journalSelectedEcritureIds.size > 0 ? (
            <div
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 10,
                background: '#ecfdf5',
                border: '1px solid #99f6e4',
                fontSize: 13,
                color: '#0f766e',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>
                Journal <strong>{journalSelectionMeta.journalCode}</strong>
                {journalSelectionMeta.journalLibelle
                  ? ` — ${journalSelectionMeta.journalLibelle}`
                  : ''}
                {' · '}
                <strong>{journalSelectedEcritureIds.size}</strong> écriture
                {journalSelectedEcritureIds.size > 1 ? 's' : ''} sélectionnée
                {journalSelectedEcritureIds.size > 1 ? 's' : ''} — suppression limitée à ce journal
              </span>
              <ComptaButton variant="ghost" size="sm" onClick={clearJournalSelection}>
                Annuler la sélection
              </ComptaButton>
            </div>
          ) : null}
          <JournalFilterBar
            catalog={journalCatalog}
            activeJournalId={journalSelectionJournalId || journalFocus?.journalId || null}
          />
          {journalEditionAfficheSelection.length === 0 ? (
            <p style={NV.muted}>
              {journalFocus
                ? 'Aucune écriture ne correspond au filtre.'
                : 'Aucune écriture — comptabilisez des achats.'}
            </p>
          ) : (
            <JournalComptableTable
              sections={journalEditionAfficheSelection}
              planComptable={compta.planComptable}
              compta={compta}
              journaux={compta.journaux}
              showColonneLet={journalShowColonneLet}
              highlightEcritureId={journalFocus?.ecritureId || null}
              focusCompte={
                journalSelectionJournalId && journalSelectedEcritureIds.size > 0
                  ? null
                  : journalFocus?.compteNumero || null
              }
              readOnly={readOnly}
              selectionJournalId={journalSelectionJournalId}
              selectedEcritureIds={journalSelectedEcritureIds}
              onToggleEcritureSelection={toggleJournalEcritureSelection}
            />
          )}
            </div>
          )}

          {tab === 'grandlivre' && (
            <div style={{ width: '100%' }} ref={glCompteActif ? glCompteAnchorRef : undefined}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
            <div>
              <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Grand livre</h2>
              <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: '6px 0 0' }}>
                Affichage <strong>paginé par compte</strong> (un compte à la fois)
                {glCompteActif && glCompteFocusLibelle ? (
                  <>
                    {' '}
                    · <strong>{glCompteActif}</strong> — {glCompteFocusLibelle}
                  </>
                ) : null}
                {' · '}
                <strong>Libellé mouvement</strong> = libellé opérationnel ·{' '}
                <strong>Solde cumulé</strong> après chaque ligne
                {!readOnly ? (
                  <>
                    {' '}
                    · <strong>P</strong> / <strong>S</strong> ou boutons : compte précédent / suivant
                    {' '}
                    · cliquer une <strong>ligne</strong> ou la <strong>pièce</strong>, puis{' '}
                    <strong>Dupliquer</strong> / <strong>Extourner</strong> (éditeur saisie ci-dessous)
                    {' '}
                    · compte lettrable : lettrage manuel ci-dessous · compte 512 :{' '}
                    <strong>Rapprocher</strong>
                  </>
                ) : null}
              </p>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {!readOnly && glEcritureSelectionnee ? (
              <>
                <ComptaButton
                  variant="secondary"
                  size="sm"
                  title="Copier l’écriture en brouillard avec une nouvelle date"
                  onClick={handleDupliquerEcritureGrandLivre}
                >
                  Dupliquer…
                </ComptaButton>
                <ComptaButton
                  variant="secondary"
                  size="sm"
                  title="Créer une extourne (débit/crédit inversés) en brouillard"
                  onClick={handleExtournerEcritureGrandLivre}
                >
                  Extourner…
                </ComptaButton>
              </>
            ) : null}
            <ComptaButton
              variant="secondary"
              onClick={() => {
                const rows = [];
                for (const c of grandLivreAffiche) {
                  for (const m of c.mouvements) {
                    rows.push({
                      classe: c.classe,
                      compte: c.compteNumero,
                      libelleCompte: c.compteLibelle || (c.inPlan === false ? 'Hors plan PCG' : ''),
                      journal: m.journalCode,
                      date: m.date,
                      piece: m.piece,
                      libelleMouvement: m.libelleLigne,
                      debit: m.debit,
                      credit: m.credit,
                      soldeCumule: m.soldeCumule,
                      lettrage: m.lettrage || '',
                    });
                  }
                }
                downloadCsv(
                  `grand-livre-${exerciceSnap?.codeExercice || 'ex'}${glCompteActif ? `-${glCompteActif}` : ''}.csv`,
                  exportCsv(rows, [
                    { key: 'classe', label: 'Classe' },
                    { key: 'compte', label: 'Compte' },
                    { key: 'libelleCompte', label: 'Libellé plan PCG' },
                    { key: 'journal', label: 'Journal' },
                    { key: 'date', label: 'Date' },
                    { key: 'piece', label: 'Pièce' },
                    { key: 'libelleMouvement', label: 'Libellé mouvement' },
                    { key: 'debit', label: 'Débit' },
                    { key: 'credit', label: 'Crédit' },
                    { key: 'soldeCumule', label: 'Solde cumulé' },
                    { key: 'lettrage', label: 'LET' },
                  ])
                );
              }}
            >
              Export CSV (compte affiché)
            </ComptaButton>
            </div>
          </div>
          {!readOnly && glEcritureSelectionnee ? (
            <div
              style={{
                marginBottom: 14,
                padding: '10px 14px',
                borderRadius: 10,
                background: '#eff6ff',
                border: '1px solid #bfdbfe',
                fontSize: 13,
                color: '#1e40af',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>
                Écriture sélectionnée — pièce <strong>{glEcritureSelectionnee.piece || '—'}</strong>
                {' · '}
                {formatDateFr(glEcritureSelectionnee.date)}
                {' · '}
                {glEcritureSelectionnee.libelle || 'Sans libellé'}
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <ComptaButton
                  variant="secondary"
                  size="sm"
                  title="Copier l’écriture en brouillard avec une nouvelle date"
                  onClick={handleDupliquerEcritureGrandLivre}
                >
                  Dupliquer…
                </ComptaButton>
                <ComptaButton
                  variant="secondary"
                  size="sm"
                  title="Créer une extourne (débit/crédit inversés) en brouillard"
                  onClick={handleExtournerEcritureGrandLivre}
                >
                  Extourner…
                </ComptaButton>
                <ComptaButton variant="ghost" size="sm" onClick={() => setGlSelectedEcritureId(null)}>
                  Désélectionner
                </ComptaButton>
              </div>
            </div>
          ) : null}
          {glSaisieEditionRow ? (
            <div
              id="gl-saisie-edition"
              style={{
                marginBottom: 18,
                padding: 14,
                borderRadius: 10,
                border: '2px solid #a5b4fc',
                background: '#fafaff',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 12,
                }}
              >
                <div>
                  <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 4px', color: '#3730a3' }}>
                    {glSaisieEditionKind === 'extourne'
                      ? 'Extourne — saisie en brouillard'
                      : 'Copie — saisie en brouillard'}
                  </h3>
                  <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: 0, lineHeight: 1.45 }}>
                    Même écran que l’onglet <strong>Saisie</strong> (OD / trésorerie) : modifiez l’écriture,
                    puis <strong>Valider → brouillon</strong> pour comptabiliser.
                  </p>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {!readOnly && glSaisieEditionRow.statut === SAISIE_ECRITURE_STATUT.BROUILLARD ? (
                    <ComptaButton variant="primary" size="sm" onClick={handleBasculerGlSaisieEnBrouillon}>
                      Valider → brouillon
                    </ComptaButton>
                  ) : null}
                  {!readOnly && glSaisieEditionRow.statut === SAISIE_ECRITURE_STATUT.BROUILLON ? (
                    <>
                      <ComptaButton
                        variant="primary"
                        size="sm"
                        onClick={() => handleComptabiliserSaisieEcriture(glSaisieEditionRow.id)}
                      >
                        Comptabiliser
                      </ComptaButton>
                      <ComptaButton
                        variant="ghost"
                        size="sm"
                        onClick={() => handleRepasserSaisieEcritureEnBrouillard(glSaisieEditionRow.id)}
                      >
                        ← Brouillard
                      </ComptaButton>
                    </>
                  ) : null}
                  <ComptaButton
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      ouvrirSaisieOngletPourEcriture(
                        glSaisieEditionRow.ecriture,
                        glSaisieEditionRow.id,
                      )
                    }
                  >
                    Ouvrir onglet Saisie
                  </ComptaButton>
                  <ComptaButton
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setGlSaisieEditionId(null);
                      setGlSaisieEditionKind(null);
                    }}
                  >
                    Fermer
                  </ComptaButton>
                </div>
              </div>
              <SaisieEcritureManuellePanel
                compta={compta}
                readOnly={readOnly}
                journalCodes={[
                  String(glSaisieEditionRow.ecriture?.journalCode || JOURNAL_SAISIE_MANUELLE.OD).toUpperCase(),
                ]}
                rows={[glSaisieEditionRow]}
                onPatchCompta={patchComptaGlSaisie}
                tresorerie={isJournalTresorerie(glSaisieEditionRow.ecriture?.journalCode)}
              />
            </div>
          ) : null}
          {grandLivre.length > 0 ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 10,
                marginBottom: 14,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--nv-border)',
                background: '#f8fafc',
              }}
            >
              <ComptaButton
                variant="secondary"
                size="sm"
                disabled={grandLivrePageIndex <= 0}
                onClick={() => navigateGrandLivreCompte(-1)}
                title="Compte précédent (touche P)"
              >
                ← Précédent
              </ComptaButton>
              <span
                style={{
                  fontSize: 13,
                  fontWeight: 700,
                  color: 'var(--nv-text)',
                  fontFamily: 'Consolas, ui-monospace, monospace',
                }}
              >
                Compte {grandLivrePageIndex + 1} / {grandLivre.length}
              </span>
              <ComptaButton
                variant="secondary"
                size="sm"
                disabled={grandLivrePageIndex < 0 || grandLivrePageIndex >= grandLivre.length - 1}
                onClick={() => navigateGrandLivreCompte(1)}
                title="Compte suivant (touche S)"
              >
                Suivant →
              </ComptaButton>
              {glCompteLettrable ? (
                <ComptaButton
                  variant="secondary"
                  size="sm"
                  title="Aller au bloc lettrage manuel"
                  onClick={() => comptaNav?.openLettrageCompte?.(glCompteActif)}
                  disabled={!comptaNav}
                >
                  Lettrage manuel
                </ComptaButton>
              ) : null}
              {glCompteRapprochable ? (
                <ComptaButton
                  variant="secondary"
                  size="sm"
                  title="Ouvrir le rapprochement bancaire mensuel sur ce compte 512"
                  onClick={() => comptaNav?.openRapprochementCompte?.(glCompteActif)}
                  disabled={!comptaNav}
                >
                  Rapprocher
                </ComptaButton>
              ) : null}
              {!readOnly && glEcritureSelectionnee ? (
                <>
                  <span
                    style={{
                      width: 1,
                      alignSelf: 'stretch',
                      minHeight: 28,
                      background: 'var(--nv-border, #e2e8f0)',
                      margin: '0 4px',
                    }}
                    aria-hidden
                  />
                  <ComptaButton
                    variant="primary"
                    size="sm"
                    onClick={handleDupliquerEcritureGrandLivre}
                  >
                    Dupliquer…
                  </ComptaButton>
                  <ComptaButton
                    variant="secondary"
                    size="sm"
                    onClick={handleExtournerEcritureGrandLivre}
                  >
                    Extourner…
                  </ComptaButton>
                </>
              ) : null}
            </div>
          ) : null}
          {grandLivreAffiche.length === 0 ? (
            <p style={NV.muted}>
              {grandLivre.length === 0
                ? 'Aucun compte mouvementé dans le grand livre.'
                : glCompteActif
                  ? `Aucun mouvement pour le compte ${glCompteActif}.`
                  : 'Aucun mouvement.'}
            </p>
          ) : (
            grandLivreAffiche.map((c) => {
              const horsPlan = !c.inPlan || !c.compteLibelle;
              const highlighted =
                glCompteActif && numerosCompteEgaux(c.compteNumero, glCompteActif);
              const showColLet =
                compta &&
                compteEstLettrableExercice(compta, c.compteNumero);
              const showColRapp = isCompteBanque512(c.compteNumero);
              return (
              <div
                key={c.compteNumero}
                style={{
                  marginBottom: 20,
                  padding: horsPlan ? '10px 10px 4px' : undefined,
                  borderRadius: horsPlan ? 10 : undefined,
                  background: horsPlan ? '#fef2f2' : undefined,
                  border: horsPlan ? '1px solid #fecaca' : undefined,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: 8,
                  }}
                >
                  <ComptePlanEntete
                    compteNumero={c.compteNumero}
                    compteLibelle={c.compteLibelle}
                    inPlan={c.inPlan}
                    aliasNumeros={c.aliasNumeros}
                    classe={c.classe}
                    highlighted={highlighted}
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    {showColLet ? (
                      <ComptaButton
                        variant="secondary"
                        size="sm"
                        title="Lettrage manuel sur ce compte"
                        onClick={() => comptaNav?.openLettrageCompte?.(c.compteNumero)}
                        disabled={!comptaNav}
                      >
                        Lettrage manuel
                      </ComptaButton>
                    ) : null}
                    {compteEligibleRapprochementBancaire(compta, c.compteNumero) ? (
                      <ComptaButton
                        variant="secondary"
                        size="sm"
                        title="Rapprochement bancaire mensuel — compte 512"
                        onClick={() => comptaNav?.openRapprochementCompte?.(c.compteNumero)}
                        disabled={!comptaNav}
                      >
                        Rapprocher
                      </ComptaButton>
                    ) : null}
                  </div>
                </div>
                {showColLet ? (
                  <GrandLivreLettrageManuelSection
                    compta={compta}
                    compteGl={c}
                    readOnly={readOnly}
                    onApplyCompta={updateComptaLettrage}
                    selectedEcritureId={glSelectedEcritureId}
                    onSelectEcritureId={(id) =>
                      setGlSelectedEcritureId((prev) => (prev === id ? null : id))
                    }
                  />
                ) : (
                <div
                  style={{
                    border: BAL.frameBorder,
                    borderRadius: 2,
                    overflow: 'hidden',
                    background: '#fff',
                    boxShadow: '0 1px 4px rgba(148, 163, 184, 0.15)',
                  }}
                >
                  <div style={{ overflowX: 'auto' }}>
                    <table
                      style={{
                        width: '100%',
                        borderCollapse: 'collapse',
                        minWidth: 760,
                        margin: 0,
                      }}
                    >
                      <thead>
                        <tr>
                          <th style={balThCenter({ width: 92 })}>Date</th>
                          <th style={balThCenter({ width: 48 })}>Jnl</th>
                          <th style={balThCenter({ width: 88 })}>Pièce</th>
                          <th style={balTh({ ...BAL.left })}>Libellé mouvement</th>
                          <th style={balTh({ ...BAL.num })}>Débit</th>
                          <th style={balTh({ ...BAL.num })}>Crédit</th>
                          {showColRapp ? (
                            <th
                              style={balThCenter({ width: 72 })}
                              title="Pointage rapprochement bancaire (P + date)"
                            >
                              Rapp.
                            </th>
                          ) : null}
                          <th style={balTh({ ...BAL.num }, false)}>Solde cumulé</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.mouvements.map((m, idx) => {
                          const ligneSelectionnee =
                            !readOnly && glSelectedEcritureId === m.ecritureId;
                          return (
                          <tr
                            key={idx}
                            role={readOnly ? undefined : 'button'}
                            tabIndex={readOnly ? undefined : 0}
                            title={
                              readOnly
                                ? undefined
                                : 'Sélectionner l’écriture (dupliquer / extourner)'
                            }
                            onClick={(e) => {
                              if (readOnly) return;
                              if (e.target.closest('button')) return;
                              setGlSelectedEcritureId((prev) =>
                                prev === m.ecritureId ? null : m.ecritureId,
                              );
                            }}
                            onKeyDown={(e) => {
                              if (readOnly) return;
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                setGlSelectedEcritureId((prev) =>
                                  prev === m.ecritureId ? null : m.ecritureId,
                                );
                              }
                            }}
                            style={{
                              ...fondLigneGroupeLettrage(
                                m.lettrage,
                                idx % 2 === 0 ? '#fff' : '#f8fafc',
                              ),
                              ...(ligneSelectionnee
                                ? {
                                    boxShadow: 'inset 0 0 0 2px var(--nv-accent, #0d9488)',
                                    background: '#ecfdf5',
                                  }
                                : {}),
                              cursor: readOnly ? undefined : 'pointer',
                            }}
                          >
                            <td style={balTdCenter({ fontFamily: BAL.num.fontFamily })}>
                              {formatDateFr(m.date)}
                            </td>
                            <td style={balTdCenter()}>
                              <ComptaTextLink
                                title="Ouvrir le journal"
                                onClick={() => comptaNav.openJournalByJournalId(m.journalId)}
                              >
                                {m.journalCode}
                              </ComptaTextLink>
                            </td>
                            <td style={balTdCenter({ fontFamily: BAL.num.fontFamily })}>
                              {readOnly ? (
                                m.piece || '—'
                              ) : (
                                <button
                                  type="button"
                                  title="Sélectionner l’écriture (dupliquer / extourner)"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setGlSelectedEcritureId((prev) =>
                                      prev === m.ecritureId ? null : m.ecritureId,
                                    );
                                  }}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: 0,
                                    font: 'inherit',
                                    fontFamily: BAL.num.fontFamily,
                                    color: 'var(--nv-accent, #0d9488)',
                                    cursor: 'pointer',
                                    textDecoration: 'underline',
                                    fontWeight:
                                      glSelectedEcritureId === m.ecritureId ? 700 : 400,
                                  }}
                                >
                                  {m.piece || '—'}
                                </button>
                              )}
                            </td>
                            <td style={balTd({ ...BAL.left })}>{m.libelleLigne}</td>
                            <td style={balTdNum()}>
                              {m.debit > 0 ? formatMontant(m.debit) : ''}
                            </td>
                            <td style={balTdNum()}>
                              {m.credit > 0 ? formatMontant(m.credit) : ''}
                            </td>
                            {showColRapp ? (
                              <td
                                style={balTdCenter({
                                  fontSize: 11,
                                  lineHeight: 1.25,
                                  fontWeight: 600,
                                  color: '#166534',
                                })}
                              >
                                {(() => {
                                  const pt = indexPointageGl512?.get(mouvementComptaKey(m));
                                  if (!pt) return '';
                                  return (
                                    <>
                                      <span title="Pointée au rapprochement">P</span>
                                      <br />
                                      <span style={{ fontWeight: 500, fontSize: 10, color: '#475569' }}>
                                        {formatDateFrCourt(pt.dateYmd)}
                                      </span>
                                    </>
                                  );
                                })()}
                              </td>
                            ) : null}
                            <td
                              style={balTdNum(
                                {
                                  fontWeight: m.soldeCumule !== 0 ? 600 : 400,
                                  color:
                                    (m.soldeCumule || 0) > 0
                                      ? BAL.text
                                      : (m.soldeCumule || 0) < 0
                                        ? '#b45309'
                                        : BAL.muted,
                                },
                                false,
                              )}
                            >
                              {formatSoldeCumuleGl(m.soldeCumule)}
                            </td>
                          </tr>
                        );
                        })}
                        <tr style={{ fontWeight: 700, background: '#f8fafc', color: BAL.text }}>
                          <td
                            colSpan={4}
                            style={balTd({
                              ...BAL.left,
                              fontWeight: 700,
                              borderTop: BAL.sep,
                            })}
                          >
                            Solde compte
                          </td>
                          <td style={balTdNum({ fontWeight: 700, borderTop: BAL.sep })}>
                            {formatMontant(c.totalDebit)}
                          </td>
                          <td style={balTdNum({ fontWeight: 700, borderTop: BAL.sep })}>
                            {formatMontant(c.totalCredit)}
                          </td>
                          {showColRapp ? (
                            <td style={balTdCenter({ borderTop: BAL.sep })} />
                          ) : null}
                          <td
                            style={balTdNum(
                              { fontWeight: 700, borderTop: BAL.sep },
                              false,
                            )}
                          >
                            {formatSoldeCumuleGl(c.solde)}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                )}
              </div>
            );
            })
          )}
            </div>
          )}

          {tab === 'rapprochement' && (
            <div style={{ width: '100%' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: 12,
                  marginBottom: 12,
                }}
              >
                <div>
                  <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Rapprochement bancaire mensuel</h2>
                  <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: '6px 0 0' }}>
                    Comptes banque <strong>512</strong> uniquement — pointage, état de rapprochement et archivage{' '}
                    <strong>obligatoire en GED</strong> avant le mois suivant.
                  </p>
                </div>
                {comptesRapprochement.length > 0 ? (
                  <label style={{ fontSize: 13, minWidth: 220 }}>
                    <span style={{ fontWeight: 600, display: 'block', marginBottom: 4 }}>
                      Compte trésorerie
                    </span>
                    <select
                      value={rapprochementCompteActif || ''}
                      onChange={(e) => {
                        const v = e.target.value;
                        setRapprochementCompteFocus(v);
                        setGlCompteFocus(v);
                        patchComptaUrl({ compte: v || null });
                      }}
                      disabled={readOnly}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid var(--nv-border)',
                        fontFamily: 'Consolas, ui-monospace, monospace',
                        fontSize: 13,
                      }}
                    >
                      {comptesRapprochement.map((num) => (
                        <option key={num} value={num}>
                          {num}
                          {libelleComptePcg(compta?.planComptable || [], num)
                            ? ` — ${libelleComptePcg(compta?.planComptable || [], num)}`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}
              </div>
              {comptesRapprochement.length === 0 ? (
                <p style={NV.muted}>
                  Aucun compte <strong>512</strong> mouvementé — comptabilisez des écritures sur un compte
                  banque (512…).
                </p>
              ) : rapprochementCompteActif && compta ? (
                <RapprochementBancairePanel
                  compta={compta}
                  compteNumero={rapprochementCompteActif}
                  compteLibelle={rapprochementCompteLibelle}
                  periodeExercice={achatsPeriode}
                  periodeYmUrl={moisUrl}
                  onPeriodeYmChange={setMoisUrl}
                  exerciceSnap={exerciceSnap}
                  exerciceActifId={exerciceActifId}
                  raisonSociale={currentSociete?.raisonSociale || currentSociete?.denomination || ''}
                  readOnly={readOnly}
                  onUpdateCompta={updateCompta}
                  showHeading={false}
                />
              ) : null}
            </div>
          )}
            </>
          )}
        </ComptaEditionsShell>
      ) : null}
    </div>
      <ComptaImpactConfirmModal
        open={Boolean(comptaConfirm)}
        impact={comptaConfirm?.impact}
        busy={comptaConfirm?.busy}
        confirmChecked={Boolean(comptaConfirm?.confirmChecked)}
        onConfirmCheckedChange={(v) =>
          setComptaConfirm((prev) => (prev ? { ...prev, confirmChecked: v } : null))
        }
        onClose={closeComptaConfirm}
        onConfirm={runComptaConfirm}
      />
    </ComptaNavContext.Provider>
  );
}
