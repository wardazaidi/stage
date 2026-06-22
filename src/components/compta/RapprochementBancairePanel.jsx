import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import AchatDateFrInput from '../AchatDateFrInput.jsx';
import HubModal, { HubModalBtn } from '../HubModal.jsx';
import ComptaButton from './ComptaButton.jsx';
import {
  COMPTA_MOIS_NAV_BTN,
  COMPTA_MOIS_NAV_GROUP,
  COMPTA_TOOLBAR_CARD,
  COMPTA_TOOLBAR_DIVIDER,
  comptaStatutPillStyle,
} from './comptaButtonStyles.js';
import { toast } from '../../lib/toastService.js';
import { formatMontant } from '../../lib/comptabilite/comptabiliteTypes.js';
import { libelleComptePcg } from '../../lib/comptabilite/pcgDefaults.js';
import { formatDateFrCourt, formatMoisCivilFr } from '../../lib/comptabilite/saisieDateFr.js';
import {
  formatMontantHtAffichage,
  htValeurPourEdition,
  parseMontantSaisie,
} from '../../lib/comptabilite/saisieAchatsChain.js';
import {
  appliquerFinalisationAutoSession,
  autoPointerRapprochement,
  buildCalculRapprochement,
  buildHtmlEtatRapprochement,
  calculSiComptaToutPointe,
  totauxMouvementsComptaRapprochement,
  clampYmToPeriode,
  currentYmLocal,
  ensureSessionRapprochement,
  enumerateMonthsYm,
  formatSensSolde,
  getSessionRapprochement,
  lastDayOfMonthYmString,
  moisPrecedent,
  moisRapprochementRequis,
  moisSuivant,
  mouvementComptaKey,
  mouvementsComptaPourRapprochementMois,
  nouvelleLigneBanque,
  peutAccederMoisRapprochement,
  ecritureMouvementModifiable,
  modifierLigneMouvementCompta,
  rapprochementMoisCloture,
  sessionMoisClotureGed,
  peutDeverrouillerRapprochementGed,
  soldeComptaFinMois,
  upsertSessionRapprochement,
} from '../../lib/comptabilite/rapprochementBancaire.js';
import {
  archiverEtatRapprochementGed,
  deverrouillerRapprochementGed,
  resolveGedRapprochementDocumentId,
} from '../../lib/comptabilite/rapprochementBancaireGed.js';
import VentilationEcritureModal from './VentilationEcritureModal.jsx';

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  border: '1px solid var(--nv-border)',
  borderRadius: 6,
  fontSize: 13,
  boxSizing: 'border-box',
};

const thStyle = {
  textAlign: 'left',
  padding: '8px 10px',
  fontSize: 11,
  fontWeight: 700,
  background: '#e2e8f0',
  borderBottom: '1px solid #cbd5e1',
};

const tdStyle = {
  padding: '6px 10px',
  borderBottom: '1px solid #e2e8f0',
  fontSize: 12,
};

function parseMontantInput(raw) {
  const parsed = parseMontantSaisie(raw);
  if (parsed === '' || typeof parsed === 'string') return null;
  return parsed;
}

/** Saisie montant FR : affichage 1 234,56 ; point accepté comme virgule à la saisie. */
function MontantFrInput({ value, disabled, onCommit, style, placeholder }) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState('');
  const afficher = focused ? draft : formatMontantHtAffichage(value ?? '');

  const commitSaisie = (raw) => {
    const parsed = parseMontantSaisie(raw);
    if (parsed === '') {
      onCommit(null);
      return true;
    }
    if (typeof parsed === 'number') {
      onCommit(parsed);
      return true;
    }
    toast.error('Montant invalide — utilisez la virgule décimale (ex. 12 345,67).');
    setDraft(htValeurPourEdition(value));
    return false;
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      style={{
        ...style,
        textAlign: 'right',
        fontVariantNumeric: 'tabular-nums',
        fontFamily: 'Consolas, ui-monospace, monospace',
      }}
      disabled={disabled}
      value={afficher}
      placeholder={placeholder ?? '0,00'}
      onFocus={() => {
        setFocused(true);
        setDraft(htValeurPourEdition(value));
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => {
        setFocused(false);
        if (disabled) return;
        commitSaisie(e.target.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !disabled) {
          e.preventDefault();
          setFocused(false);
          commitSaisie(draft);
        }
      }}
    />
  );
}

export default function RapprochementBancairePanel({
  compta,
  compteNumero,
  compteLibelle = '',
  periodeExercice,
  periodeYmUrl = null,
  onPeriodeYmChange,
  exerciceSnap,
  exerciceActifId,
  raisonSociale = '',
  readOnly = false,
  onUpdateCompta,
  showHeading = true,
}) {
  const resolvePeriodeYm = useCallback(
    (ymHint) => {
      if (ymHint) {
        const clamped = clampYmToPeriode(ymHint, periodeExercice);
        if (clamped) return clamped;
      }
      return clampYmToPeriode(currentYmLocal(), periodeExercice);
    },
    [periodeExercice],
  );

  const [periodeYm, setPeriodeYmState] = useState(() => resolvePeriodeYm(periodeYmUrl));

  const setPeriodeYm = useCallback(
    (ym) => {
      setPeriodeYmState(ym);
      onPeriodeYmChange?.(ym);
    },
    [onPeriodeYmChange],
  );

  useEffect(() => {
    if (!periodeYmUrl) return;
    const next = resolvePeriodeYm(periodeYmUrl);
    if (next && next !== periodeYm) setPeriodeYmState(next);
  }, [periodeYmUrl, resolvePeriodeYm, periodeYm]);
  const [archiving, setArchiving] = useState(false);
  const [confirmArchiveOpen, setConfirmArchiveOpen] = useState(false);
  const [confirmDeverrouOpen, setConfirmDeverrouOpen] = useState(false);
  const [autoFinalOpen, setAutoFinalOpen] = useState(false);
  const [autoFinalRunning, setAutoFinalRunning] = useState(false);
  const [autoFinalChecks, setAutoFinalChecks] = useState({
    compta: false,
    pointageAuto: false,
    releve: false,
    ged: false,
  });
  const [ventilationMouvement, setVentilationMouvement] = useState(null);
  /** Lignes compta en mode édition (clé mouvement) — lecture seule par défaut. */
  const [lignesComptaEnEdition, setLignesComptaEnEdition] = useState(() => new Set());

  const months = useMemo(
    () => enumerateMonthsYm(periodeExercice),
    [periodeExercice],
  );

  const session = useMemo(() => {
    const base = ensureSessionRapprochement(compta, compteNumero, periodeYm);
    const stored = getSessionRapprochement(compta, compteNumero, periodeYm);
    return stored ? { ...base, ...stored } : base;
  }, [compta, compteNumero, periodeYm]);

  const mouvementsMois = useMemo(
    () => mouvementsComptaPourRapprochementMois(compta, compteNumero, periodeYm, periodeExercice),
    [compta, compteNumero, periodeYm, periodeExercice],
  );

  const nbReportsMoisPrecedent = useMemo(
    () => mouvementsMois.filter((m) => m.rapportMoisPrecedent).length,
    [mouvementsMois],
  );

  const soldeComptaFin = useMemo(
    () => soldeComptaFinMois(compta, compteNumero, periodeYm),
    [compta, compteNumero, periodeYm],
  );

  const calcul = useMemo(
    () => buildCalculRapprochement(session, mouvementsMois, soldeComptaFin),
    [session, mouvementsMois, soldeComptaFin],
  );

  const totauxComptaMois = useMemo(
    () => totauxMouvementsComptaRapprochement(mouvementsMois),
    [mouvementsMois],
  );

  const calculComptaToutPointe = useMemo(
    () => calculSiComptaToutPointe(calcul),
    [calcul],
  );

  const clotureGed = sessionMoisClotureGed(session);
  /** Mois archivé en GED : pointage compta figé (plus de décocher / cocher). */
  const pointageComptaVerrouille = clotureGed;
  const deverrouillageGed = useMemo(
    () => peutDeverrouillerRapprochementGed(compta, compteNumero, periodeYm),
    [compta, compteNumero, periodeYm],
  );
  const moisRequis = useMemo(
    () => moisRapprochementRequis(compta, compteNumero, periodeYm),
    [compta, compteNumero, periodeYm],
  );

  const libellePlan =
    compteLibelle || libelleComptePcg(compta?.planComptable || [], compteNumero);

  const patchSession = useCallback(
    (patch, baseSession) => {
      if (readOnly || !onUpdateCompta) return;
      const base = baseSession ?? session;
      const nextSession = { ...base, ...patch };
      onUpdateCompta(upsertSessionRapprochement(compta, nextSession));
    },
    [readOnly, onUpdateCompta, session, compta],
  );

  const goMois = useCallback(
    (ym) => {
      const access = peutAccederMoisRapprochement(compta, compteNumero, ym, periodeExercice);
      if (!access.ok) {
        toast.error(access.message);
        return;
      }
      setPeriodeYm(ym);
    },
    [compta, compteNumero, periodeExercice],
  );

  const goMoisPrecedent = () => {
    const prev = moisPrecedent(periodeYm);
    if (!prev || !months.includes(prev)) return;
    goMois(prev);
  };

  const goMoisSuivant = () => {
    const next = moisSuivant(periodeYm);
    if (!next || !months.includes(next)) return;
    if (
      moisRequis &&
      !rapprochementMoisCloture(compta, compteNumero, periodeYm)
    ) {
      toast.error(
        `Imprimez et archivez le rapprochement de ${formatMoisCivilFr(periodeYm)} en GED avant de passer au mois suivant.`,
      );
      return;
    }
    const access = peutAccederMoisRapprochement(compta, compteNumero, next, periodeExercice);
    if (!access.ok) {
      toast.error(access.message);
      return;
    }
    setPeriodeYm(next);
  };

  const togglePointageCompta = (m) => {
    if (readOnly || pointageComptaVerrouille) return;
    const key = mouvementComptaKey(m);
    const pointages = { ...(session.pointages || {}) };
    const pointagesBanque = { ...(session.pointagesBanque || {}) };
    if (pointages[key]) {
      const lbId = pointages[key];
      delete pointages[key];
      if (lbId && pointagesBanque[lbId] === key) delete pointagesBanque[lbId];
    } else {
      pointages[key] = true;
    }
    patchSession({ pointages, pointagesBanque });
  };

  const togglePointageBanque = (lb) => {
    if (readOnly) return;
    const pointagesBanque = { ...(session.pointagesBanque || {}) };
    const pointages = { ...(session.pointages || {}) };
    if (pointagesBanque[lb.id]) {
      const ck = pointagesBanque[lb.id];
      delete pointagesBanque[lb.id];
      if (ck && pointages[ck] === lb.id) delete pointages[ck];
    } else {
      pointagesBanque[lb.id] = true;
    }
    patchSession({ pointagesBanque, pointages });
  };

  const lignesBanque = session.lignesBanque || [];

  const allComptaPointes =
    mouvementsMois.length > 0 &&
    mouvementsMois.every((m) => Boolean(session.pointages?.[mouvementComptaKey(m)]));
  const someComptaPointes = mouvementsMois.some((m) =>
    Boolean(session.pointages?.[mouvementComptaKey(m)]),
  );

  const allBanquePointees =
    lignesBanque.length > 0 &&
    lignesBanque.every((lb) => Boolean(session.pointagesBanque?.[lb.id]));
  const someBanquePointees = lignesBanque.some((lb) =>
    Boolean(session.pointagesBanque?.[lb.id]),
  );

  const toggleToutesLignesCompta = () => {
    if (readOnly || pointageComptaVerrouille || mouvementsMois.length === 0) return;
    const pointages = { ...(session.pointages || {}) };
    const pointagesBanque = { ...(session.pointagesBanque || {}) };
    if (allComptaPointes) {
      for (const m of mouvementsMois) {
        const key = mouvementComptaKey(m);
        const lbId = pointages[key];
        delete pointages[key];
        if (lbId && pointagesBanque[lbId] === key) delete pointagesBanque[lbId];
      }
    } else {
      for (const m of mouvementsMois) {
        pointages[mouvementComptaKey(m)] = true;
      }
    }
    patchSession({ pointages, pointagesBanque });
  };

  const toggleToutesLignesBanque = () => {
    if (readOnly || lignesBanque.length === 0) return;
    const pointagesBanque = { ...(session.pointagesBanque || {}) };
    const pointages = { ...(session.pointages || {}) };
    if (allBanquePointees) {
      for (const lb of lignesBanque) {
        const ck = pointagesBanque[lb.id];
        delete pointagesBanque[lb.id];
        if (ck && pointages[ck] === lb.id) delete pointages[ck];
      }
    } else {
      for (const lb of lignesBanque) {
        pointagesBanque[lb.id] = true;
      }
    }
    patchSession({ pointagesBanque, pointages });
  };

  const updateMouvementCompta = (m, field, value) => {
    if (readOnly || !onUpdateCompta) return;
    const r = modifierLigneMouvementCompta(compta, m, field, value);
    if (!r.ok) {
      toast.error(r.error || 'Modification impossible');
      return;
    }
    onUpdateCompta(r.compta);
  };

  const montantSaisieAffiche = (n) => {
    const v = Number(n) || 0;
    return v > 0 ? String(v) : '';
  };

  const updateLigneBanque = (id, field, value) => {
    if (readOnly) return;
    const lignes = (session.lignesBanque || []).map((lb) => {
      if (lb.id !== id) return lb;
      if (field === 'debit' || field === 'credit') {
        return { ...lb, [field]: parseMontantInput(value) ?? 0 };
      }
      return { ...lb, [field]: value };
    });
    patchSession({ lignesBanque: lignes });
  };

  const addLigneBanque = () => {
    const lb = nouvelleLigneBanque(`${periodeYm}-01`);
    patchSession({ lignesBanque: [...(session.lignesBanque || []), lb] });
  };

  const removeLigneBanque = (id) => {
    const lignes = (session.lignesBanque || []).filter((lb) => lb.id !== id);
    const pointagesBanque = { ...(session.pointagesBanque || {}) };
    const pointages = { ...(session.pointages || {}) };
    if (pointagesBanque[id]) {
      const ck = pointagesBanque[id];
      delete pointagesBanque[id];
      if (ck && pointages[ck] === id) delete pointages[ck];
    }
    patchSession({ lignesBanque: lignes, pointagesBanque, pointages });
  };

  const runAutoPointage = () => {
    const next = autoPointerRapprochement(session, mouvementsMois);
    patchSession(next);
    toast.success('Pointage automatique appliqué (montant + date).');
  };

  const executerDeverrouillageGed = async () => {
    if (readOnly) return;
    const r = await deverrouillerRapprochementGed(compta, compteNumero, periodeYm);
    if (!r.ok) {
      toast.error(r.message);
      return;
    }
    onUpdateCompta?.(r.compta);
    setConfirmDeverrouOpen(false);
    toast.success(
      r.gedDocumentSupprime
        ? `Rapprochement de ${formatMoisCivilFr(periodeYm)} déverrouillé — état GED supprimé (ré-archivage possible).`
        : `Rapprochement de ${formatMoisCivilFr(periodeYm)} déverrouillé — pointage modifiable.`,
    );
  };

  const demanderArchivageGed = () => {
    if (readOnly) return;
    if (!moisRequis) {
      toast.info('Aucun mouvement comptable ce mois — rapprochement non requis.');
      return;
    }
    if (calcul.soldeReleve == null) {
      toast.error('Saisissez le solde de relevé bancaire en fin de mois (format 12 345,67).');
      return;
    }
    if (!calcul.equilibre) {
      toast.error(
        `L’écart de rapprochement doit être nul (écart actuel : ${formatMontant(calcul.ecart ?? 0)} €).`,
      );
      return;
    }
    setConfirmArchiveOpen(true);
  };

  const imprimerEtArchiverGed = async (overrides = {}) => {
    if (readOnly) return;
    const sess = overrides.session ?? session;
    const calc =
      overrides.calcul ?? buildCalculRapprochement(sess, mouvementsMois, soldeComptaFin);
    setArchiving(true);
    try {
      const html = buildHtmlEtatRapprochement({
        raisonSociale,
        codeExercice: exerciceSnap?.codeExercice || '',
        compteNumero,
        compteLibelle: libellePlan,
        periodeYm,
        calcul: calc,
        session: sess,
      });
      const w = window.open('', 'rapprochementBancaire', 'width=960,height=800,scrollbars=yes');
      if (!w) {
        toast.error('Autorisez les fenêtres pop-up pour l’impression.');
        return;
      }
      w.document.write(html);
      w.document.close();

      const gedDocumentIdExistant = await resolveGedRapprochementDocumentId(
        exerciceActifId,
        compteNumero,
        periodeYm,
        sess.gedDocumentId,
      );

      const { documentId, updated } = await archiverEtatRapprochementGed({
        html,
        exerciceId: exerciceActifId,
        codeExercice: exerciceSnap?.codeExercice || '',
        compteNumero,
        periodeYm,
        raisonSociale,
        documentId: gedDocumentIdExistant,
      });
      patchSession(
        {
          gedDocumentId: documentId,
          gedArchiveAt: new Date().toISOString(),
          valideAt: new Date().toISOString(),
        },
        sess,
      );
      toast.success(
        updated
          ? 'État imprimé — document GED existant mis à jour (annexe incluse).'
          : 'État imprimé et archivé en GED (Trésorerie › Rapprochements bancaires).',
      );
    } catch (e) {
      toast.error(e?.message || 'Archivage GED impossible');
    } finally {
      setArchiving(false);
    }
  };

  const moisIdx = months.indexOf(periodeYm);
  const defaultYear = periodeExercice?.defaultYear;
  const periodeDates =
    periodeExercice?.min && periodeExercice?.max
      ? { min: periodeExercice.min, max: periodeExercice.max }
      : null;

  useEffect(() => {
    setLignesComptaEnEdition(new Set());
  }, [periodeYm, compteNumero]);

  useEffect(() => {
    if (readOnly || session.dateReleve) return;
    const finMois = lastDayOfMonthYmString(periodeYm);
    if (finMois) patchSession({ dateReleve: finMois });
  }, [periodeYm, compteNumero, readOnly, session.dateReleve, patchSession]);

  const toggleEditionCompta = (key) => {
    setLignesComptaEnEdition((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const peutProposerFinalisationAuto =
    !readOnly &&
    !pointageComptaVerrouille &&
    moisRequis &&
    calculComptaToutPointe.equilibre &&
    calcul.soldeReleve != null;

  const autoFinalAuMoinsUneEtape =
    autoFinalChecks.compta ||
    autoFinalChecks.pointageAuto ||
    autoFinalChecks.releve ||
    autoFinalChecks.ged;

  const autoFinalToutesEtapesCochees =
    autoFinalChecks.compta &&
    autoFinalChecks.pointageAuto &&
    autoFinalChecks.releve &&
    autoFinalChecks.ged;

  const ouvrirFinalisationAuto = () => {
    setAutoFinalChecks({
      compta: false,
      pointageAuto: false,
      releve: false,
      ged: false,
    });
    setAutoFinalOpen(true);
  };

  const executerFinalisationAuto = async () => {
    if (!autoFinalAuMoinsUneEtape) {
      toast.error('Cochez la confirmation de chaque étape à exécuter.');
      return;
    }
    setAutoFinalRunning(true);
    try {
      let nextSession = appliquerFinalisationAutoSession(session, mouvementsMois, {
        compta: autoFinalChecks.compta,
        pointageAuto: autoFinalChecks.pointageAuto,
        releve: autoFinalChecks.releve,
      });
      // En fin de parcours : toutes les écritures compta cochées dans le tableau
      nextSession = appliquerFinalisationAutoSession(nextSession, mouvementsMois, {
        compta: true,
      });
      patchSession(
        {
          pointages: nextSession.pointages,
          pointagesBanque: nextSession.pointagesBanque,
        },
        nextSession,
      );
      const calcFin = buildCalculRapprochement(nextSession, mouvementsMois, soldeComptaFin);
      if (autoFinalChecks.ged) {
        if (!calcFin.equilibre) {
          toast.error(
            `Écart de rapprochement non nul (${formatMontant(calcFin.ecart ?? 0)} €) — vérifiez le pointage avant l’archivage GED.`,
          );
          return;
        }
        setAutoFinalOpen(false);
        await imprimerEtArchiverGed({ session: nextSession, calcul: calcFin });
      } else {
        toast.success('Étapes de finalisation appliquées.');
        setAutoFinalOpen(false);
      }
    } catch (e) {
      toast.error(e?.message || 'Finalisation automatique impossible');
    } finally {
      setAutoFinalRunning(false);
    }
  };

  const autoFinalStepStyle = {
    display: 'flex',
    alignItems: 'flex-start',
    gap: 10,
    padding: '10px 12px',
    marginBottom: 8,
    borderRadius: 8,
    border: '1px solid #e2e8f0',
    background: '#fff',
    cursor: 'pointer',
  };

  const actionsCellStyle = {
    display: 'inline-flex',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minWidth: 108,
  };

  const moisSelectStyle = {
    ...inputStyle,
    width: 'auto',
    minWidth: 128,
    border: 'none',
    background: 'transparent',
    fontWeight: 700,
    fontSize: 12,
    color: '#1a4d7c',
    boxShadow: 'none',
    padding: '6px 8px',
    cursor: readOnly ? 'default' : 'pointer',
  };

  return (
    <section
      style={{
        marginTop: showHeading ? 24 : 0,
        padding: 16,
        borderRadius: 10,
        border: '2px solid #1a4d7c',
        background: '#f0f7ff',
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
        {showHeading ? (
          <div>
            <h3 style={{ margin: 0, fontSize: 16, color: '#1a4d7c' }}>
              Rapprochement bancaire mensuel
            </h3>
            <p style={{ margin: '6px 0 0', fontSize: 12, color: '#475569', maxWidth: 640 }}>
              Compte banque 512 — pointage compta / relevé, état de rapprochement et archivage{' '}
              <strong>obligatoire en GED</strong> avant le mois suivant.
            </p>
          </div>
        ) : (
          <div style={{ fontSize: 13, fontWeight: 700, color: '#1a4d7c' }}>
            {compteNumero}
            {libellePlan ? ` — ${libellePlan}` : ''}
          </div>
        )}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <div style={COMPTA_MOIS_NAV_GROUP} role="group" aria-label="Navigation par mois">
            <ComptaButton
              variant="ghost"
              size="sm"
              disabled={moisIdx <= 0}
              onClick={goMoisPrecedent}
              title="Mois précédent"
              aria-label="Mois précédent"
              style={COMPTA_MOIS_NAV_BTN}
              startIcon="◀"
            />
            <select
              value={periodeYm}
              onChange={(e) => goMois(e.target.value)}
              style={moisSelectStyle}
              disabled={readOnly}
              aria-label="Mois du rapprochement"
            >
              {months.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMoisCivilFr(ym)}
                </option>
              ))}
            </select>
            <ComptaButton
              variant="ghost"
              size="sm"
              disabled={moisIdx < 0 || moisIdx >= months.length - 1}
              onClick={goMoisSuivant}
              title={clotureGed ? 'Mois suivant' : 'Archivage GED requis pour ce mois'}
              aria-label="Mois suivant"
              style={COMPTA_MOIS_NAV_BTN}
              startIcon="▶"
            />
          </div>
          {!moisRequis ? (
            <span style={comptaStatutPillStyle('neutral')} title="Aucune écriture compta sur ce mois">
              <span aria-hidden>○</span>
              Non requis
            </span>
          ) : clotureGed ? (
            <span style={comptaStatutPillStyle('ok')} title="Rapprochement archivé en GED">
              <span aria-hidden>✓</span>
              Archivé GED
            </span>
          ) : (
            <span style={comptaStatutPillStyle('warn')} title="Impression et archivage GED obligatoires">
              <span aria-hidden>!</span>
              GED requis
            </span>
          )}
          {!readOnly && moisRequis && clotureGed && deverrouillageGed.ok ? (
            <ComptaButton
              variant="warning"
              size="sm"
              startIcon="🔓"
              onClick={() => setConfirmDeverrouOpen(true)}
              title="Retirer le verrouillage GED (dernier rapprochement archivé uniquement)"
            >
              Déverrouiller
            </ComptaButton>
          ) : null}
        </div>
      </div>

      {!moisRequis ? (
        <p
          style={{
            margin: '0 0 14px',
            padding: '10px 12px',
            borderRadius: 8,
            background: '#fff',
            border: '1px solid #cbd5e1',
            fontSize: 13,
            color: '#475569',
          }}
        >
          Aucun mouvement comptable sur ce compte pour <strong>{formatMoisCivilFr(periodeYm)}</strong> — pas de
          rapprochement ni d’archivage GED pour ce mois. Vous pouvez passer au mois suivant.
        </p>
      ) : null}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <label style={{ fontSize: 12 }}>
          <span style={{ fontWeight: 600 }}>Date relevé</span>
          <div style={{ marginTop: 4 }}>
            <AchatDateFrInput
              value={session.dateReleve || ''}
              disabled={readOnly}
              defaultYear={defaultYear}
              periode={periodeDates}
              inputStyle={inputStyle}
              onCommit={(ymd) => patchSession({ dateReleve: ymd })}
            />
          </div>
        </label>
        <label style={{ fontSize: 12 }}>
          <span style={{ fontWeight: 600 }}>Solde relevé fin de mois (€)</span>
          <div style={{ marginTop: 4 }}>
            <MontantFrInput
              value={session.soldeReleveFin}
              disabled={readOnly}
              style={inputStyle}
              placeholder="Solde extrait bancaire"
              onCommit={(v) => patchSession({ soldeReleveFin: v })}
            />
          </div>
        </label>
        <div style={{ fontSize: 12, padding: '8px 10px', background: '#fff', borderRadius: 8, border: '1px solid #cbd5e1' }}>
          <div>
            <strong>Solde comptable</strong> : {formatSensSolde(calcul.soldeComptaFin)}
          </div>
          <div>
            <strong>Calculé relevé</strong> : {formatSensSolde(calcul.soldeCalculeReleve)}
          </div>
          <div style={{ color: calcul.equilibre ? '#166534' : '#b91c1c', fontWeight: 700 }}>
            Écart : {calcul.ecart != null ? `${formatMontant(calcul.ecart)} €` : '—'}
          </div>
        </div>
      </div>

      <div style={{ ...COMPTA_TOOLBAR_CARD, marginBottom: 14 }} role="toolbar" aria-label="Actions rapprochement">
        {!readOnly && moisRequis ? (
          <>
            <ComptaButton
              variant="secondary"
              size="sm"
              startIcon="⟳"
              onClick={runAutoPointage}
              title="Rapprocher les lignes de même date et montant"
            >
              Pointage auto
            </ComptaButton>
            <ComptaButton variant="secondary" size="sm" startIcon="＋" onClick={addLigneBanque}>
              Ligne relevé
            </ComptaButton>
            {!clotureGed ? (
              <ComptaButton
                variant="primary"
                size="sm"
                startIcon="📄"
                disabled={archiving}
                onClick={demanderArchivageGed}
                title={
                  calcul.equilibre
                    ? 'Imprimer l’état et archiver en GED'
                    : 'Écart non nul — équilibrez avant l’archivage'
                }
              >
                {archiving ? 'Archivage…' : 'Imprimer & archiver GED'}
              </ComptaButton>
            ) : (
              <ComptaButton variant="success" size="sm" startIcon="✓" disabled title="Mois déjà archivé en GED">
                Archivé
              </ComptaButton>
            )}
            {peutProposerFinalisationAuto ? (
              <>
                <span style={COMPTA_TOOLBAR_DIVIDER} aria-hidden />
                <ComptaButton
                  variant="accent"
                  size="sm"
                  startIcon="⚡"
                  onClick={ouvrirFinalisationAuto}
                >
                  Finalisation auto
                </ComptaButton>
              </>
            ) : null}
          </>
        ) : null}
        <span style={COMPTA_TOOLBAR_DIVIDER} aria-hidden />
        <Link
          to="/documents"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            fontSize: 12,
            fontWeight: 600,
            color: 'var(--nv-accent, #0d9488)',
            textDecoration: 'none',
            padding: '7px 12px',
            borderRadius: 10,
            border: '1px solid rgba(13, 148, 136, 0.25)',
            background: 'rgba(255,255,255,.9)',
          }}
        >
          <span aria-hidden>📁</span>
          Ouvrir la GED
        </Link>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, minWidth: 0 }}>
        <div style={{ minWidth: 0, overflow: 'auto' }}>
          <h4 style={{ margin: '0 0 4px', fontSize: 13 }}>
            Écritures comptables ({formatMoisCivilFr(periodeYm)})
            {nbReportsMoisPrecedent > 0 ? (
              <span style={{ fontWeight: 500, color: '#b45309' }}>
                {' '}
                · {nbReportsMoisPrecedent} reportée{nbReportsMoisPrecedent > 1 ? 's' : ''} non
                pointée{nbReportsMoisPrecedent > 1 ? 's' : ''}
              </span>
            ) : null}
          </h4>
          {!readOnly && moisRequis ? (
            <p style={{ margin: '0 0 8px', fontSize: 11, color: '#64748b' }}>
              Lignes du mois + écritures des mois précédents encore non pointées (badge{' '}
              <strong>Report</strong>). <strong>Modif.</strong> pour éditer date, libellé et
              montants ; <strong>Vent.</strong> pour ventiler.
              {pointageComptaVerrouille ? (
                <>
                  {' '}
                  <strong style={{ color: '#166534' }}>
                    Pointage verrouillé — rapprochement archivé en GED.
                  </strong>
                </>
              ) : null}
            </p>
          ) : null}
          {mouvementsMois.length > 0 ? (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                gap: '8px 14px',
                marginBottom: 10,
                padding: '10px 12px',
                fontSize: 11,
                lineHeight: 1.45,
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
              }}
            >
              <div>
                <div style={{ color: '#64748b', marginBottom: 2 }}>Total débit</div>
                <div
                  style={{
                    fontWeight: 700,
                    fontFamily: 'Consolas, ui-monospace, monospace',
                    fontSize: 13,
                  }}
                >
                  {formatMontant(totauxComptaMois.totalDebit)} €
                </div>
              </div>
              <div>
                <div style={{ color: '#64748b', marginBottom: 2 }}>Total crédit</div>
                <div
                  style={{
                    fontWeight: 700,
                    fontFamily: 'Consolas, ui-monospace, monospace',
                    fontSize: 13,
                  }}
                >
                  {formatMontant(totauxComptaMois.totalCredit)} €
                </div>
              </div>
              <div>
                <div style={{ color: '#64748b', marginBottom: 2 }}>Net (D − C)</div>
                <div
                  style={{
                    fontWeight: 700,
                    fontFamily: 'Consolas, ui-monospace, monospace',
                    fontSize: 13,
                  }}
                >
                  {formatMontant(totauxComptaMois.net)} €
                </div>
              </div>
              <div title="Toutes les écritures compta cochées — seul le relevé non pointé compte">
                <div style={{ color: '#64748b', marginBottom: 2 }}>Solde relevé calculé</div>
                <div style={{ fontWeight: 700, fontSize: 13 }}>
                  {calculComptaToutPointe.soldeCalculeReleve != null
                    ? formatSensSolde(calculComptaToutPointe.soldeCalculeReleve)
                    : '—'}
                </div>
              </div>
              <div>
                <div style={{ color: '#64748b', marginBottom: 2 }}>
                  Écart (compta tout coché)
                </div>
                <div
                  style={{
                    fontWeight: 700,
                    fontSize: 13,
                    color: calculComptaToutPointe.equilibre ? '#166534' : '#b91c1c',
                  }}
                >
                  {calculComptaToutPointe.ecart != null
                    ? `${formatMontant(calculComptaToutPointe.ecart)} €`
                    : '—'}
                </div>
              </div>
              {peutProposerFinalisationAuto ? (
                <div style={{ gridColumn: '1 / -1', marginTop: 4, fontSize: 11, color: '#166534' }}>
                  Écart nul — utilisez <strong>Finalisation auto</strong> dans la barre d’actions.
                </div>
              ) : null}
            </div>
          ) : null}
          <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff' }}>
            <thead>
              <tr>
                <th style={thStyle}>
                  {mouvementsMois.length > 0 && !readOnly ? (
                    <input
                      type="checkbox"
                      disabled={pointageComptaVerrouille}
                      title={
                        pointageComptaVerrouille
                          ? 'Rapprochement archivé en GED — pointage verrouillé'
                          : allComptaPointes
                            ? 'Tout décocher (écritures compta)'
                            : 'Tout cocher (écritures compta)'
                      }
                      checked={allComptaPointes}
                      ref={(el) => {
                        if (el) el.indeterminate = someComptaPointes && !allComptaPointes;
                      }}
                      onChange={toggleToutesLignesCompta}
                    />
                  ) : (
                    '✓'
                  )}
                </th>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Libellé</th>
                <th style={thStyle}>D</th>
                <th style={thStyle}>C</th>
                {!readOnly && moisRequis ? (
                  <th
                    style={{ ...thStyle, width: 108, textAlign: 'center' }}
                    title="Modifier ou ventiler une écriture"
                  >
                    Actions
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {mouvementsMois.length === 0 ? (
                <tr>
                  <td colSpan={readOnly || !moisRequis ? 5 : 6} style={tdStyle}>
                    Aucun mouvement ce mois.
                  </td>
                </tr>
              ) : (
                mouvementsMois.map((m) => {
                  const key = mouvementComptaKey(m);
                  const pointe = Boolean(session.pointages?.[key]);
                  const { modifiable, motif } = ecritureMouvementModifiable(compta, m.ecritureId);
                  const enEdition = lignesComptaEnEdition.has(key);
                  const canEdit =
                    !readOnly && !pointageComptaVerrouille && modifiable && enEdition;
                  return (
                    <tr
                      key={key}
                      style={{
                        background: enEdition
                          ? '#fffbeb'
                          : pointe
                            ? '#ecfdf5'
                            : m.rapportMoisPrecedent
                              ? '#fff7ed'
                              : undefined,
                        boxShadow: enEdition ? 'inset 3px 0 0 #f59e0b' : undefined,
                      }}
                    >
                      <td style={tdStyle}>
                        <input
                          type="checkbox"
                          checked={pointe}
                          disabled={readOnly || pointageComptaVerrouille}
                          title={
                            pointageComptaVerrouille
                              ? 'Rapprochement archivé en GED — pointage verrouillé'
                              : undefined
                          }
                          onChange={() => togglePointageCompta(m)}
                        />
                      </td>
                      <td style={tdStyle} title={!canEdit ? motif : undefined}>
                        {m.rapportMoisPrecedent ? (
                          <span
                            style={{
                              display: 'inline-block',
                              marginRight: 6,
                              padding: '1px 6px',
                              borderRadius: 4,
                              fontSize: 10,
                              fontWeight: 700,
                              background: '#ffedd5',
                              color: '#9a3412',
                            }}
                            title="Mois précédent — non pointée"
                          >
                            Report
                          </span>
                        ) : null}
                        {canEdit ? (
                          <AchatDateFrInput
                            value={m.date || ''}
                            defaultYear={defaultYear}
                            periode={periodeDates}
                            inputStyle={inputStyle}
                            onCommit={(ymd) => updateMouvementCompta(m, 'date', ymd)}
                          />
                        ) : (
                          formatDateFrCourt(m.date) || '—'
                        )}
                      </td>
                      <td style={tdStyle} title={!canEdit ? motif : undefined}>
                        {canEdit ? (
                          <input
                            style={inputStyle}
                            defaultValue={m.libelleLigne || ''}
                            key={`${key}-lib`}
                            onBlur={(e) => {
                              const v = e.target.value;
                              if (v !== (m.libelleLigne || '')) {
                                updateMouvementCompta(m, 'libelle', v);
                              }
                            }}
                          />
                        ) : (
                          m.libelleLigne
                        )}
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }} title={!canEdit ? motif : undefined}>
                        {canEdit ? (
                          <input
                            style={{ ...inputStyle, textAlign: 'right' }}
                            inputMode="decimal"
                            value={montantSaisieAffiche(m.debit)}
                            onChange={(e) => updateMouvementCompta(m, 'debit', e.target.value)}
                          />
                        ) : (
                          formatMontant(m.debit)
                        )}
                      </td>
                      <td style={{ ...tdStyle, textAlign: 'right' }} title={!canEdit ? motif : undefined}>
                        {canEdit ? (
                          <input
                            style={{ ...inputStyle, textAlign: 'right' }}
                            inputMode="decimal"
                            value={montantSaisieAffiche(m.credit)}
                            onChange={(e) => updateMouvementCompta(m, 'credit', e.target.value)}
                          />
                        ) : (
                          formatMontant(m.credit)
                        )}
                      </td>
                      {!readOnly && moisRequis ? (
                        <td style={{ ...tdStyle, textAlign: 'center', verticalAlign: 'middle' }}>
                          {modifiable && !pointageComptaVerrouille ? (
                            <div style={actionsCellStyle}>
                              <ComptaButton
                                variant={enEdition ? 'accent' : 'secondary'}
                                size="sm"
                                aria-pressed={enEdition}
                                startIcon={enEdition ? '✕' : '✎'}
                                title={
                                  enEdition
                                    ? 'Quitter le mode édition (lecture seule)'
                                    : 'Modifier date, libellé et montants'
                                }
                                onClick={() => toggleEditionCompta(key)}
                                style={{ minWidth: 72, paddingLeft: 8, paddingRight: 8 }}
                              >
                                {enEdition ? 'Fermer' : 'Modif.'}
                              </ComptaButton>
                              <ComptaButton
                                variant="ghost"
                                size="sm"
                                startIcon="⊞"
                                disabled={enEdition}
                                onClick={() => setVentilationMouvement(m)}
                                title={
                                  enEdition
                                    ? 'Fermez l’édition avant de ventiler'
                                    : 'Répartir sur plusieurs comptes de contrepartie'
                                }
                                style={{ minWidth: 64, paddingLeft: 8, paddingRight: 8 }}
                              >
                                Vent.
                              </ComptaButton>
                            </div>
                          ) : (
                            <ComptaButton
                              variant="ghost"
                              size="sm"
                              disabled
                              startIcon="🔒"
                              title={
                                pointageComptaVerrouille
                                  ? 'Rapprochement archivé en GED'
                                  : motif
                              }
                              style={{
                                minWidth: 72,
                                opacity: 0.85,
                                cursor: 'help',
                                color: '#94a3b8',
                              }}
                            >
                              Verrou.
                            </ComptaButton>
                          )}
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div style={{ minWidth: 0, overflow: 'auto' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 8,
            }}
          >
            <h4 style={{ margin: 0, fontSize: 13 }}>Relevé bancaire (saisie)</h4>
            {!readOnly && moisRequis ? (
              <ComptaButton variant="secondary" size="sm" startIcon="＋" onClick={addLigneBanque}>
                Ligne relevé
              </ComptaButton>
            ) : null}
          </div>
          <p style={{ margin: '0 0 8px', fontSize: 11, color: '#64748b', lineHeight: 1.45 }}>
            Saisissez ici uniquement les opérations de l’extrait qui ne figurent pas dans les
            écritures comptables (frais bancaires, prélèvements oui non passés en compta, erreurs
            d’OD, etc.). Même sens débit / crédit que sur le compte 512.
          </p>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff' }}>
            <thead>
              <tr>
                <th style={thStyle}>
                  {lignesBanque.length > 0 && !readOnly ? (
                    <input
                      type="checkbox"
                      title={
                        allBanquePointees
                          ? 'Tout décocher (relevé bancaire)'
                          : 'Tout cocher (relevé bancaire)'
                      }
                      checked={allBanquePointees}
                      ref={(el) => {
                        if (el) el.indeterminate = someBanquePointees && !allBanquePointees;
                      }}
                      onChange={toggleToutesLignesBanque}
                    />
                  ) : (
                    '✓'
                  )}
                </th>
                <th style={thStyle}>Date</th>
                <th style={thStyle}>Libellé</th>
                <th style={thStyle}>D</th>
                <th style={thStyle}>C</th>
                {!readOnly ? <th style={thStyle} /> : null}
              </tr>
            </thead>
            <tbody>
              {lignesBanque.length === 0 ? (
                <tr>
                  <td
                    colSpan={readOnly ? 5 : 6}
                    style={{
                      ...tdStyle,
                      padding: 16,
                      textAlign: 'center',
                      background: '#f8fafc',
                    }}
                  >
                    <p style={{ margin: '0 0 10px', fontSize: 12, color: '#334155' }}>
                      Aucune ligne relevé pour ce mois.
                    </p>
                    {!readOnly && moisRequis ? (
                      <>
                        <ol
                          style={{
                            margin: '0 auto 12px',
                            paddingLeft: 20,
                            maxWidth: 400,
                            textAlign: 'left',
                            fontSize: 12,
                            color: '#475569',
                            lineHeight: 1.5,
                          }}
                        >
                          <li>Ouvrez l’extrait bancaire du mois.</li>
                          <li>
                            Pour chaque opération absente du tableau de gauche, cliquez{' '}
                            <strong>+ Ligne relevé</strong>.
                          </li>
                          <li>
                            Renseignez la <strong>date</strong> (JJ/MM/AAAA), le <strong>libellé</strong>,
                            le <strong>débit</strong> ou le <strong>crédit</strong>.
                          </li>
                          <li>Cochez la ligne une fois traitée (ou « Pointage auto »).</li>
                        </ol>
                        <ComptaButton variant="primary" size="sm" startIcon="＋" onClick={addLigneBanque}>
                          Ajouter une ligne relevé
                        </ComptaButton>
                      </>
                    ) : (
                      <span style={{ fontSize: 12, color: '#64748b' }}>
                        {readOnly
                          ? 'Aucune opération relevé saisie.'
                          : 'Rapprochement non requis ce mois (pas de mouvement compta).'}
                      </span>
                    )}
                  </td>
                </tr>
              ) : (
                lignesBanque.map((lb) => {
                  const pointe = Boolean(session.pointagesBanque?.[lb.id]);
                  return (
                    <tr key={lb.id} style={{ background: pointe ? '#ecfdf5' : undefined }}>
                      <td style={tdStyle}>
                        <input
                          type="checkbox"
                          checked={pointe}
                          disabled={readOnly}
                          onChange={() => togglePointageBanque(lb)}
                        />
                      </td>
                      <td style={tdStyle}>
                        {readOnly ? (
                          formatDateFrCourt(lb.date) || '—'
                        ) : (
                          <AchatDateFrInput
                            value={lb.date || ''}
                            defaultYear={defaultYear}
                            periode={periodeDates}
                            inputStyle={inputStyle}
                            onCommit={(ymd) => updateLigneBanque(lb.id, 'date', ymd)}
                          />
                        )}
                      </td>
                      <td style={tdStyle}>
                        <input
                          style={inputStyle}
                          disabled={readOnly}
                          value={lb.libelle || ''}
                          onChange={(e) => updateLigneBanque(lb.id, 'libelle', e.target.value)}
                        />
                      </td>
                      <td style={tdStyle}>
                        <input
                          style={{ ...inputStyle, textAlign: 'right' }}
                          disabled={readOnly}
                          value={lb.debit || ''}
                          onChange={(e) => updateLigneBanque(lb.id, 'debit', e.target.value)}
                        />
                      </td>
                      <td style={tdStyle}>
                        <input
                          style={{ ...inputStyle, textAlign: 'right' }}
                          disabled={readOnly}
                          value={lb.credit || ''}
                          onChange={(e) => updateLigneBanque(lb.id, 'credit', e.target.value)}
                        />
                      </td>
                      {!readOnly ? (
                        <td style={tdStyle}>
                          <button
                            type="button"
                            style={{ fontSize: 11, cursor: 'pointer' }}
                            onClick={() => removeLigneBanque(lb.id)}
                          >
                            ×
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {!readOnly && moisRequis ? (
        <p style={{ fontSize: 11, color: '#64748b', marginTop: 10, lineHeight: 1.45 }}>
          <strong>Pointage :</strong> cochez les écritures déjà sur l’extrait ; ajoutez à droite
          celles qui manquent en compta. « Pointage auto » rapproche les lignes de même date et
          montant.
        </p>
      ) : null}

      <HubModal
        open={autoFinalOpen}
        icon="⚡"
        title="Finalisation automatique"
        bodyAlign="left"
        scrollBody
        panelMaxWidth={520}
        onEscape={() => !autoFinalRunning && !archiving && setAutoFinalOpen(false)}
        body={
          <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--nv-ink-soft)' }}>
            <p style={{ margin: '0 0 12px' }}>
              Écart (compta tout coché) : <strong style={{ color: '#166534' }}>nul</strong>. Cochez
              chaque étape que vous autorisez, puis lancez l’exécution. À la fin,{' '}
              <strong>toutes les écritures comptables</strong> seront cochées dans le tableau.
            </p>
            <label style={{ ...autoFinalStepStyle, borderColor: autoFinalChecks.compta ? '#0d9488' : '#e2e8f0' }}>
              <input
                type="checkbox"
                checked={autoFinalChecks.compta}
                disabled={autoFinalRunning}
                onChange={(e) =>
                  setAutoFinalChecks((c) => ({ ...c, compta: e.target.checked }))
                }
              />
              <span>
                <strong>1. Écritures comptables</strong> — cocher toutes les lignes du tableau (
                {mouvementsMois.length} ligne{mouvementsMois.length > 1 ? 's' : ''}).
              </span>
            </label>
            <label
              style={{
                ...autoFinalStepStyle,
                borderColor: autoFinalChecks.pointageAuto ? '#0d9488' : '#e2e8f0',
              }}
            >
              <input
                type="checkbox"
                checked={autoFinalChecks.pointageAuto}
                disabled={autoFinalRunning}
                onChange={(e) =>
                  setAutoFinalChecks((c) => ({ ...c, pointageAuto: e.target.checked }))
                }
              />
              <span>
                <strong>2. Pointage auto</strong> — rapprocher les lignes de même date et montant
                entre compta et relevé.
              </span>
            </label>
            <label style={{ ...autoFinalStepStyle, borderColor: autoFinalChecks.releve ? '#0d9488' : '#e2e8f0' }}>
              <input
                type="checkbox"
                checked={autoFinalChecks.releve}
                disabled={autoFinalRunning}
                onChange={(e) =>
                  setAutoFinalChecks((c) => ({ ...c, releve: e.target.checked }))
                }
              />
              <span>
                <strong>3. Relevé bancaire</strong> — cocher toutes les lignes relevé encore non
                pointées
                {lignesBanque.length > 0
                  ? ` (${lignesBanque.length} ligne${lignesBanque.length > 1 ? 's' : ''})`
                  : ''}
                .
              </span>
            </label>
            <label style={{ ...autoFinalStepStyle, borderColor: autoFinalChecks.ged ? '#0d9488' : '#e2e8f0', marginBottom: 0 }}>
              <input
                type="checkbox"
                checked={autoFinalChecks.ged}
                disabled={autoFinalRunning}
                onChange={(e) => setAutoFinalChecks((c) => ({ ...c, ged: e.target.checked }))}
              />
              <span>
                <strong>4. Impression & GED</strong> — générer l’état, l’ouvrir pour impression et
                archiver en GED (obligatoire avant le mois suivant).
              </span>
            </label>
          </div>
        }
        footer={
          <>
            <HubModalBtn
              variant="ghost"
              disabled={autoFinalRunning || archiving}
              onClick={() => setAutoFinalOpen(false)}
            >
              Annuler
            </HubModalBtn>
            <HubModalBtn
              variant="primary"
              disabled={autoFinalRunning || archiving || !autoFinalAuMoinsUneEtape}
              onClick={executerFinalisationAuto}
            >
              {autoFinalRunning || archiving
                ? 'Traitement…'
                : autoFinalToutesEtapesCochees
                  ? 'Tout exécuter'
                  : 'Exécuter les étapes cochées'}
            </HubModalBtn>
          </>
        }
      />

      <HubModal
        open={confirmDeverrouOpen}
        icon="🔓"
        title="Déverrouiller le rapprochement"
        bodyAlign="left"
        scrollBody
        panelMaxWidth={480}
        onEscape={() => setConfirmDeverrouOpen(false)}
        body={
          <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--nv-ink-soft)' }}>
            <p style={{ margin: '0 0 10px' }}>
              Vous allez déverrouiller le rapprochement de{' '}
              <strong>{formatMoisCivilFr(periodeYm)}</strong> pour le compte{' '}
              <strong>{compteNumero}</strong>.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>Les cases d’écritures comptables redeviennent modifiables.</li>
              <li>
                L’état en GED sera <strong>supprimé</strong> ; un nouvel archivage recréera le
                document après correction.
              </li>
              <li>
                Seul le <strong>dernier</strong> mois archivé peut être déverrouillé (les mois
                antérieurs le seront ensuite, un par un).
              </li>
            </ul>
          </div>
        }
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={() => setConfirmDeverrouOpen(false)}>
              Annuler
            </HubModalBtn>
            <HubModalBtn variant="danger" onClick={executerDeverrouillageGed}>
              🔓 Déverrouiller
            </HubModalBtn>
          </>
        }
      />

      <HubModal
        open={confirmArchiveOpen}
        icon="✓"
        title="Rapprochement équilibré"
        bodyAlign="left"
        scrollBody
        panelMaxWidth={480}
        onEscape={() => !archiving && setConfirmArchiveOpen(false)}
        body={
          <div style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--nv-ink-soft)' }}>
            <p style={{ margin: '0 0 10px' }}>
              L’écart de rapprochement est <strong style={{ color: '#166534' }}>nul</strong> pour{' '}
              <strong>{formatMoisCivilFr(periodeYm)}</strong>.
            </p>
            <ul style={{ margin: 0, paddingLeft: 18 }}>
              <li>
                Solde relevé saisi : <strong>{formatSensSolde(calcul.soldeReleve)}</strong>
              </li>
              <li>
                Solde calculé relevé : <strong>{formatSensSolde(calcul.soldeCalculeReleve)}</strong>
              </li>
            </ul>
            <p style={{ margin: '12px 0 0' }}>
              Confirmez l’impression et l’archivage obligatoire en GED (Trésorerie › Rapprochements
              bancaires).
            </p>
          </div>
        }
        footer={
          <>
            <HubModalBtn
              variant="ghost"
              disabled={archiving}
              onClick={() => setConfirmArchiveOpen(false)}
            >
              Annuler
            </HubModalBtn>
            <HubModalBtn
              variant="primary"
              disabled={archiving}
              onClick={async () => {
                setConfirmArchiveOpen(false);
                await imprimerEtArchiverGed();
              }}
            >
              {archiving ? 'Archivage…' : '📄 Imprimer et archiver'}
            </HubModalBtn>
          </>
        }
      />

      <VentilationEcritureModal
        open={Boolean(ventilationMouvement)}
        mouvement={ventilationMouvement}
        compta={compta}
        compteBanque512={compteNumero}
        onClose={() => setVentilationMouvement(null)}
        onApply={(nextCompta) => {
          onUpdateCompta?.(nextCompta);
          toast.success('Ventilation enregistrée.');
        }}
      />
    </section>
  );
}
