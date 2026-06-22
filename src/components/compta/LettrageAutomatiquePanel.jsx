import { useCallback, useEffect, useMemo, useRef, useState, startTransition, memo } from 'react';
import { formatMontant } from '../../lib/comptabilite/comptabiliteTypes.js';
import { numerosCompteEgaux } from '../../lib/comptabilite/pcgDefaults.js';
import {
  adjacentGrandLivreCompteNumero,
  grandLivreCompteNavDelta,
  grandLivreComptePageIndex,
  resolveGrandLivreCompteActif,
} from '../../lib/comptabilite/comptabiliteEngine.js';
import {
  appliquerLettrageLignesRapide,
  appliquerLettrageSurCompta,
  buildGrandLivreLettrablesClasse4,
  buildLignesLettrageClasse4,
  buildPreLettrageAutomatique,
  buildSyntheseLettrageClasse4,
  collectCodesLettrageCompte,
  effacerLettrageClasse4,
  formatCodeLettrage,
  LIBELLE_CLASSES_LETTRABLES,
  normalizeCodeLettrageManuel,
  prepareLettrageManuel,
  prochainCodeLettrageCompte,
} from '../../lib/comptabilite/lettrageAutomatique.js';
import { NV } from '../../theme/nativeViewStyles';
import ComptaButton from './ComptaButton.jsx';
import GrandLivreLettrageCompteTable from './GrandLivreLettrageCompteTable.jsx';
import {
  fondLigneGroupeLettrage,
  styleCelluleCodeLettrage,
} from '../../lib/comptabilite/lettrageAffichage.js';
import { toast } from '../../lib/toastService';

const TH = {
  padding: '8px 10px',
  borderBottom: '2px solid #e2e8f0',
  fontSize: 11,
  fontWeight: 700,
  color: '#64748b',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  background: '#f8fafc',
  whiteSpace: 'nowrap',
};

const TD = {
  padding: '8px 10px',
  borderBottom: '1px solid #f1f5f9',
  fontSize: 12,
  verticalAlign: 'middle',
};

/** Limite d’affichage tableau pré-lettrage (calcul complet conservé). */
const PRELETTRAGE_AFFICHAGE_MAX = 100;

function patchLigneLettrageInList(rows, ligneKey, codeLet, nonLettreSeulement, effacer) {
  const idx = rows.findIndex((r) => r.key === ligneKey);
  if (idx < 0) return rows;
  const newLet = codeLet || null;
  if (nonLettreSeulement && !effacer && newLet) {
    if (rows.length === 1) return [];
    const next = rows.slice();
    next.splice(idx, 1);
    return next;
  }
  if (rows[idx].lettrage === newLet) return rows;
  const next = rows.slice();
  next[idx] = { ...rows[idx], lettrage: newLet };
  return next;
}

function formatDateFr(ymd) {
  const s = String(ymd || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

function lettrageLigneRowPropsEqual(prev, next) {
  return (
    prev.row.key === next.row.key &&
    prev.row.lettrage === next.row.lettrage &&
    prev.row.debit === next.row.debit &&
    prev.row.credit === next.row.credit &&
    prev.idx === next.idx &&
    prev.isFocus === next.isFocus &&
    prev.isSelected === next.isSelected &&
    prev.readOnly === next.readOnly
  );
}

const LettrageLigneRow = memo(function LettrageLigneRow({
  row,
  idx,
  readOnly,
  isFocus,
  isSelected,
  rowRef,
  onFocus,
  onToggleSelect,
  onDoubleLettrer,
}) {
  const zebra = idx % 2 ? '#f8fafc' : '#fff';
  const baseLet = fondLigneGroupeLettrage(row.lettrage, zebra);
  return (
    <tr
      ref={rowRef}
      onClick={onFocus}
      onDoubleClick={readOnly ? undefined : onDoubleLettrer}
      style={{
        ...baseLet,
        cursor: readOnly ? undefined : 'pointer',
        ...(isFocus ? { boxShadow: 'inset 0 0 0 2px #4338ca', background: '#eef2ff' } : {}),
        ...(isSelected ? { outline: '2px solid #6366f1', outlineOffset: -2 } : {}),
      }}
    >
      {!readOnly ? (
        <td style={{ ...TD, textAlign: 'center' }}>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={onToggleSelect}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Sélectionner ligne ${row.piece || row.date}`}
          />
        </td>
      ) : null}
      <td style={{ ...TD, fontFamily: 'monospace' }}>{formatDateFr(row.date)}</td>
      <td style={TD}>{row.journalCode}</td>
      <td style={{ ...TD, fontFamily: 'monospace' }}>{row.piece || '—'}</td>
      <td style={{ ...TD, fontFamily: 'monospace', fontWeight: 600 }}>{row.compteNumero}</td>
      <td style={TD}>{row.libelle || row.tiersLibelle || '—'}</td>
      <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>
        {row.debit > 0 ? formatMontant(row.debit) : ''}
      </td>
      <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>
        {row.credit > 0 ? formatMontant(row.credit) : ''}
      </td>
      <td style={{ ...TD, textAlign: 'center', ...styleCelluleCodeLettrage(row.lettrage) }}>
        {row.lettrage || '—'}
      </td>
    </tr>
  );
}, lettrageLigneRowPropsEqual);

export default function LettrageAutomatiquePanel({
  compta,
  readOnly = false,
  exerciceCode = '',
  compteFocusExterne = null,
  onApplyCompta,
}) {
  const [comptaDraft, setComptaDraft] = useState(compta);
  const [lignesAffiche, setLignesAffiche] = useState([]);
  const flushScheduledRef = useRef(false);
  const pendingFlushRef = useRef(null);
  const localDirtyRef = useRef(false);

  const synthese = useMemo(() => buildSyntheseLettrageClasse4(comptaDraft), [comptaDraft]);
  const comptes = synthese.comptes;

  const [compteFocus, setCompteFocus] = useState(null);
  const [nonLettreSeulement, setNonLettreSeulement] = useState(false);
  const [busy, setBusy] = useState(false);
  /** Pré-lettrage simulé (étape 1) — validation séparée (étape 2). */
  const [preLettrage, setPreLettrage] = useState(null);
  /** Lettrage manuel : lignes cochées sur le compte affiché. */
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [codeLetSaisi, setCodeLetSaisi] = useState('');
  /** Ligne active pour lettrage clavier (+ / −). */
  const [ligneFocusIdx, setLigneFocusIdx] = useState(-1);
  /** Parcours : grand livre compte par compte + validation individuelle. */
  const [parcoursConfirmation, setParcoursConfirmation] = useState(false);
  const [parcoursStatut, setParcoursStatut] = useState(() => ({}));

  const comptaRef = useRef(compta);
  const compteActifRef = useRef(null);
  const codeLetSaisiRef = useRef('');
  const nonLettreSeulementRef = useRef(false);
  const lignesAfficheRef = useRef([]);
  const ligneFocusIdxRef = useRef(-1);
  const codeLetInputRef = useRef(null);
  const ligneRowRefs = useRef(new Map());

  const grandLivreLettrables = useMemo(
    () => buildGrandLivreLettrablesClasse4(comptaDraft),
    [comptaDraft],
  );

  const compteActif = useMemo(() => {
    const liste = parcoursConfirmation ? grandLivreLettrables : comptes;
    if (!liste.length) return null;
    const resolved = resolveGrandLivreCompteActif(
      liste.map((c) => ({ compteNumero: c.compteNumero })),
      compteFocus,
    );
    if (resolved) return resolved;
    return liste[0].compteNumero;
  }, [comptes, compteFocus, grandLivreLettrables, parcoursConfirmation]);

  const pageIndex = useMemo(() => {
    if (!compteActif) return -1;
    const liste = parcoursConfirmation ? grandLivreLettrables : comptes;
    return liste.findIndex((c) => numerosCompteEgaux(c.compteNumero, compteActif));
  }, [comptes, compteActif, grandLivreLettrables, parcoursConfirmation]);

  const compteGlPage = useMemo(() => {
    if (!compteActif || pageIndex < 0) return null;
    return grandLivreLettrables[pageIndex] ?? null;
  }, [grandLivreLettrables, compteActif, pageIndex]);

  const preLettrageCompteCourant =
    preLettrage?.ok &&
    (!preLettrage.compteNumero || numerosCompteEgaux(preLettrage.compteNumero, compteActif));

  const parcoursStats = useMemo(() => {
    const total = grandLivreLettrables.length;
    let valides = 0;
    let passes = 0;
    for (const c of grandLivreLettrables) {
      const st = parcoursStatut[c.compteNumero];
      if (st === 'valide') valides += 1;
      if (st === 'passe') passes += 1;
    }
    return { total, valides, passes, restants: total - valides - passes };
  }, [grandLivreLettrables, parcoursStatut]);

  const refreshLignesAffiche = useCallback((src = comptaRef.current) => {
    let rows = buildLignesLettrageClasse4(src, {
      compteNumero: compteActifRef.current,
      skipSort: Boolean(compteActifRef.current),
    });
    if (nonLettreSeulementRef.current) rows = rows.filter((r) => !r.lettrage);
    setLignesAffiche(rows);
  }, []);

  const codesLetCompte = useMemo(
    () => (compteActif ? collectCodesLettrageCompte(comptaDraft, compteActif) : []),
    [comptaDraft, compteActif],
  );

  const compteCourant = useMemo(
    () => comptes.find((c) => numerosCompteEgaux(c.compteNumero, compteActif)),
    [comptes, compteActif],
  );

  comptaRef.current = comptaDraft;
  compteActifRef.current = compteActif;
  codeLetSaisiRef.current = codeLetSaisi;
  nonLettreSeulementRef.current = nonLettreSeulement;
  lignesAfficheRef.current = lignesAffiche;
  ligneFocusIdxRef.current = ligneFocusIdx;

  const scheduleComptaFlush = useCallback(
    (next) => {
      pendingFlushRef.current = next;
      if (flushScheduledRef.current) return;
      flushScheduledRef.current = true;
      queueMicrotask(() => {
        flushScheduledRef.current = false;
        const payload = pendingFlushRef.current;
        pendingFlushRef.current = null;
        localDirtyRef.current = false;
        if (payload && onApplyCompta) onApplyCompta(payload);
      });
    },
    [onApplyCompta],
  );

  const flushComptaNow = useCallback(() => {
    flushScheduledRef.current = false;
    const payload = pendingFlushRef.current ?? (localDirtyRef.current ? comptaRef.current : null);
    pendingFlushRef.current = null;
    if (!payload || !onApplyCompta) return;
    localDirtyRef.current = false;
    onApplyCompta(payload);
  }, [onApplyCompta]);

  useEffect(() => {
    if (localDirtyRef.current) return;
    setComptaDraft(compta);
    comptaRef.current = compta;
    refreshLignesAffiche(compta);
  }, [compta, refreshLignesAffiche]);

  useEffect(() => {
    if (!compteFocusExterne) return;
    setCompteFocus(compteFocusExterne);
    setParcoursConfirmation(false);
    setPreLettrage(null);
    setSelectedKeys(new Set());
  }, [compteFocusExterne]);

  useEffect(() => () => flushComptaNow(), [flushComptaNow]);

  useEffect(() => {
    if (pendingFlushRef.current || flushScheduledRef.current) flushComptaNow();
    refreshLignesAffiche(comptaRef.current);
  }, [compteActif, nonLettreSeulement, flushComptaNow, refreshLignesAffiche]);

  useEffect(() => {
    setSelectedKeys(new Set());
    setCodeLetSaisi('');
  }, [compteActif]);

  useEffect(() => {
    setLigneFocusIdx(lignesAffiche.length ? 0 : -1);
  }, [compteActif, nonLettreSeulement]);

  useEffect(() => {
    setLigneFocusIdx((i) => {
      if (!lignesAffiche.length) return -1;
      if (i < 0) return 0;
      return Math.min(i, lignesAffiche.length - 1);
    });
  }, [lignesAffiche.length]);

  useEffect(() => {
    const el = ligneRowRefs.current.get(ligneFocusIdx);
    el?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  }, [ligneFocusIdx, lignesAffiche.length]);

  const selectedCount = selectedKeys.size;
  const allLignesSelected =
    lignesAffiche.length > 0 && lignesAffiche.every((r) => selectedKeys.has(r.key));

  const toggleLigneSelection = useCallback((key) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const toggleToutesLignes = useCallback(() => {
    if (allLignesSelected) {
      setSelectedKeys(new Set());
      return;
    }
    setSelectedKeys(new Set(lignesAffiche.map((r) => r.key)));
  }, [allLignesSelected, lignesAffiche]);

  const avancerParcoursCompte = useCallback(
    (delta) => {
      const next = adjacentGrandLivreCompteNumero(grandLivreLettrables, compteActif, delta);
      if (next) {
        setCompteFocus(next);
        setPreLettrage(null);
        setSelectedKeys(new Set());
      } else if (delta > 0) {
        toast.info('Dernier compte du parcours.');
      } else {
        toast.info('Premier compte du parcours.');
      }
    },
    [grandLivreLettrables, compteActif],
  );

  const demarrerParcoursConfirmation = useCallback(() => {
    if (!grandLivreLettrables.length) {
      toast.warn(`Aucun compte lettrable (${LIBELLE_CLASSES_LETTRABLES}) à parcourir.`);
      return;
    }
    setParcoursConfirmation(true);
    setParcoursStatut({});
    setPreLettrage(null);
    const avecNonLettre = comptes.find((c) => c.nbNonLettrees > 0);
    setCompteFocus((avecNonLettre || grandLivreLettrables[0]).compteNumero);
    toast.info(
      `Parcours : ${grandLivreLettrables.length} compte(s) — grand livre et validation un par un.`,
    );
  }, [grandLivreLettrables, comptes]);

  const arreterParcoursConfirmation = useCallback(() => {
    setParcoursConfirmation(false);
    setPreLettrage(null);
    toast.info('Parcours de confirmation arrêté.');
  }, []);

  const marquerParcoursEtAvancer = useCallback(
    (statut) => {
      if (!compteActif) return;
      setParcoursStatut((prev) => ({ ...prev, [compteActif]: statut }));
      setPreLettrage(null);
      const idx = grandLivreComptePageIndex(grandLivreLettrables, compteActif);
      if (idx >= 0 && idx < grandLivreLettrables.length - 1) {
        setCompteFocus(grandLivreLettrables[idx + 1].compteNumero);
      } else {
        toast.success('Parcours terminé — tous les comptes ont été parcourus.');
        setParcoursConfirmation(false);
      }
    },
    [compteActif, grandLivreLettrables],
  );

  const navigateCompte = useCallback(
    (delta) => {
      if (parcoursConfirmation) {
        avancerParcoursCompte(delta);
        return;
      }
      const numeros = comptes.map((c) => c.compteNumero);
      const next = adjacentGrandLivreCompteNumero(
        numeros.map((n) => ({ compteNumero: n })),
        compteActif,
        delta,
      );
      if (!next) {
        toast.info(
          delta < 0 ? 'Premier compte lettrable (exercice).' : 'Dernier compte lettrable (exercice).',
        );
        return;
      }
      setCompteFocus(next);
    },
    [comptes, compteActif, parcoursConfirmation, avancerParcoursCompte],
  );

  /** Pré-lettrage automatique à l’arrivée sur chaque compte du parcours. */
  useEffect(() => {
    if (!parcoursConfirmation || readOnly || !compteActif) return undefined;
    setPreLettrage(null);
    const t = window.setTimeout(() => {
      try {
        const pre = buildPreLettrageAutomatique(comptaRef.current, {
          compteNumero: compteActif,
          modeRapide: true,
        });
        if (pre.ok && (pre.stats.nbModifications > 0 || pre.stats.nbEcrituresEcart > 0)) setPreLettrage(pre);
      } catch (_) {
        /* ignore */
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [parcoursConfirmation, readOnly, compteActif, compta]);

  const isCodeLetInputFocus = useCallback(() => {
    const active = document.activeElement;
    return Boolean(active && active.dataset?.lettrageCodeLet === '1');
  }, []);

  const saisieClavierBloquee = useCallback(
    (opts = {}) => {
      const { allowCodeLet = false, allowCodeLetNavigation = false } = opts;
      const active = document.activeElement;
      if (!active) return false;
      if (isCodeLetInputFocus()) {
        if (allowCodeLet || allowCodeLetNavigation) return false;
        return true;
      }
      return Boolean(
        active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable,
      );
    },
    [isCodeLetInputFocus],
  );

  /** Pagination par compte : P / S (hors champs de saisie). */
  useEffect(() => {
    const listeLen = parcoursConfirmation ? grandLivreLettrables.length : comptes.length;
    if (!listeLen) return undefined;
    const handler = (e) => {
      const delta = grandLivreCompteNavDelta(e);
      if (delta == null) return;
      if (saisieClavierBloquee()) return;
      e.preventDefault();
      e.stopPropagation();
      navigateCompte(delta);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [comptes.length, grandLivreLettrables.length, parcoursConfirmation, navigateCompte, saisieClavierBloquee]);

  const applyPreLettrageResult = useCallback((pre, scopeCompte) => {
    if (!pre.ok) {
      toast.warn(pre.erreur);
      setPreLettrage(null);
      return;
    }
    if (pre.stats.nbModifications === 0 && !(pre.stats.nbEcrituresEcart > 0)) {
      toast.info(
        scopeCompte
          ? 'Aucun nouveau lettrage proposé pour ce compte (déjà lettré ou non apparié).'
          : `Aucun nouveau lettrage proposé sur les comptes ${LIBELLE_CLASSES_LETTRABLES}.`,
      );
      setPreLettrage(null);
      return;
    }
    setPreLettrage(pre);
    if (scopeCompte) setCompteFocus(scopeCompte);
    const duree =
      pre.stats.dureeMs != null ? ` · ${(pre.stats.dureeMs / 1000).toFixed(2)} s` : '';
    const ecartMsg =
      pre.stats.nbEcrituresEcart > 0
        ? ` · ${pre.stats.nbEcrituresEcart} écriture(s) d’écart`
        : '';
    toast.success(
      `Pré-lettrage : ${pre.stats.nbModifications} ligne(s) · ${pre.stats.nbCodesLet} code(s) LET${ecartMsg}${duree} — validez pour appliquer.`,
    );
  }, []);

  const prepareLettrage = useCallback(
    (scopeCompte = null) => {
      if (readOnly) return;
      setBusy(true);
      setPreLettrage(null);
      const t0 = performance.now();
      window.setTimeout(() => {
        try {
          const pre = buildPreLettrageAutomatique(comptaRef.current, {
            compteNumero: scopeCompte,
            modeRapide: true,
          });
          pre.stats = { ...pre.stats, dureeMs: Math.round(performance.now() - t0) };
          applyPreLettrageResult(pre, scopeCompte);
        } catch (e) {
          toast.error(e?.message || 'Pré-lettrage impossible');
          setPreLettrage(null);
        } finally {
          setBusy(false);
        }
      }, 0);
    },
    [compta, readOnly, applyPreLettrageResult],
  );

  const preLettrageLignesAffiche = useMemo(() => {
    if (!preLettrage?.lignesPreview) return [];
    return preLettrage.lignesPreview.slice(0, PRELETTRAGE_AFFICHAGE_MAX);
  }, [preLettrage]);

  const preLettrageTableTronque = (preLettrage?.lignesPreview?.length || 0) > PRELETTRAGE_AFFICHAGE_MAX;

  const validatePreLettrage = useCallback(() => {
    if (readOnly || !preLettrage?.ok || !onApplyCompta) return;
    if (parcoursConfirmation && !preLettrageCompteCourant) {
      toast.warn('Le pré-lettrage affiché ne correspond pas au compte en cours.');
      return;
    }
    const next = appliquerLettrageSurCompta(
      comptaRef.current,
      preLettrage.assignments,
      preLettrage.ecrituresProposees,
    );
    comptaRef.current = next;
    localDirtyRef.current = false;
    setComptaDraft(next);
    refreshLignesAffiche(next);
    pendingFlushRef.current = null;
    flushScheduledRef.current = false;
    onApplyCompta(next);
    setPreLettrage(null);
    const ecartMsg =
      preLettrage.stats.nbEcrituresEcart > 0
        ? ` · ${preLettrage.stats.nbEcrituresEcart} écriture(s) d’écart créée(s)`
        : '';
    toast.success(
      `${preLettrage.stats.nbModifications} ligne(s) lettrée(s) · ${preLettrage.stats.nbCodesLet} code(s) LET enregistré(s)${ecartMsg}.`,
    );
    if (parcoursConfirmation) marquerParcoursEtAvancer('valide');
  }, [
    readOnly,
    preLettrage,
    preLettrageCompteCourant,
    parcoursConfirmation,
    onApplyCompta,
    marquerParcoursEtAvancer,
    refreshLignesAffiche,
  ]);

  const annulerPreLettrage = useCallback(() => {
    setPreLettrage(null);
    toast.info('Pré-lettrage annulé — aucune modification enregistrée.');
  }, []);

  const appliquerLettrageManuelPrepare = useCallback(
    (prepared, { resetSelection = true, toastMsg = null, flush = 'defer' } = {}) => {
      if (!prepared?.ok || !onApplyCompta) return false;
      const next = appliquerLettrageLignesRapide(comptaRef.current, prepared.assignments);
      comptaRef.current = next;
      localDirtyRef.current = false;
      setComptaDraft(next);
      refreshLignesAffiche(next);
      setPreLettrage(null);
      if (resetSelection) setSelectedKeys(new Set());
      if (flush === 'now') {
        pendingFlushRef.current = null;
        flushScheduledRef.current = false;
        onApplyCompta(next);
      } else {
        scheduleComptaFlush(next);
      }
      if (toastMsg) toast.success(toastMsg);
      return true;
    },
    [onApplyCompta, scheduleComptaFlush, refreshLignesAffiche],
  );

  const avancerFocusApresLettrage = useCallback((effacer, { removedFromList = false } = {}) => {
    if (effacer) return;
    setLigneFocusIdx((i) => {
      let len = lignesAfficheRef.current?.length || 0;
      if (removedFromList) len = Math.max(0, len - 1);
      if (!len) return -1;
      const cur = i >= 0 ? i : 0;
      if (nonLettreSeulementRef.current) {
        return Math.min(cur, len - 1);
      }
      return Math.min(len - 1, cur + 1);
    });
  }, []);

  /** Lettrage manuel : application immédiate (sans modale). */
  const confirmerLettrageManuel = useCallback(
    (prepared, { toastMsg = null, resetSelection = true, silencieux = false, flush = 'defer' } = {}) => {
      if (!prepared?.ok || !onApplyCompta) return false;
      const msg =
        silencieux
          ? null
          : toastMsg ??
            (prepared.effacer
              ? `${prepared.stats.nbModifications} code(s) LET retiré(s).`
              : `${prepared.stats.nbModifications} ligne(s) lettrée(s) avec ${prepared.codeLet}.`);
      return appliquerLettrageManuelPrepare(prepared, { resetSelection, toastMsg: msg, flush });
    },
    [appliquerLettrageManuelPrepare, onApplyCompta],
  );

  /** Lettrage / délettrage immédiat d’une ligne (raccourcis + / − / Entrée). */
  const lettreLigneAuClavier = useCallback(
    (ligneKey, effacer = false, { avancer = true } = {}) => {
      if (readOnly || !compteActifRef.current || !ligneKey) return false;

      const row = lignesAfficheRef.current.find((r) => r.key === ligneKey);
      let code = effacer ? null : normalizeCodeLettrageManuel(codeLetSaisiRef.current);
      if (!effacer && !code) {
        code = prochainCodeLettrageCompte(comptaRef.current, compteActifRef.current);
        codeLetSaisiRef.current = code;
        setCodeLetSaisi(code);
      }

      const cible = effacer ? null : code;
      const actuel = row?.lettrage || null;
      if (actuel === cible) return false;
      if (effacer && !actuel) return false;

      const next = appliquerLettrageLignesRapide(
        comptaRef.current,
        new Map([[ligneKey, cible ?? '']]),
      );
      comptaRef.current = next;
      localDirtyRef.current = true;

      setLignesAffiche((prev) =>
        patchLigneLettrageInList(prev, ligneKey, cible, nonLettreSeulementRef.current, effacer),
      );
      startTransition(() => setComptaDraft(next));
      scheduleComptaFlush(next);
      if (avancer) {
        avancerFocusApresLettrage(effacer, {
          removedFromList: Boolean(nonLettreSeulementRef.current && !effacer && cible),
        });
      }
      return true;
    },
    [readOnly, scheduleComptaFlush, avancerFocusApresLettrage],
  );

  const lettreLigneFocusCourante = useCallback(
    (effacer = false) => {
      const rows = lignesAfficheRef.current;
      if (!rows?.length) return false;
      const idx = ligneFocusIdxRef.current >= 0 ? ligneFocusIdxRef.current : 0;
      const row = rows[idx];
      if (!row) return false;
      return lettreLigneAuClavier(row.key, effacer);
    },
    [lettreLigneAuClavier],
  );

  /** Lettrage manuel clavier : ↑↓ ligne active, + lettrer, − délettrer. */
  useEffect(() => {
    if (readOnly || !compteActif || parcoursConfirmation) return undefined;

    const handler = (e) => {
      const rows = lignesAfficheRef.current;
      if (!rows?.length) return;

      const navBloquee = saisieClavierBloquee({ allowCodeLetNavigation: true });
      const lettrageBloque = saisieClavierBloquee({ allowCodeLet: true });

      if (e.key === 'ArrowDown' && !navBloquee) {
        e.preventDefault();
        e.stopPropagation();
        setLigneFocusIdx((i) => {
          if (i < 0) return 0;
          return Math.min(rows.length - 1, i + 1);
        });
        return;
      }
      if (e.key === 'ArrowUp' && !navBloquee) {
        e.preventDefault();
        e.stopPropagation();
        setLigneFocusIdx((i) => Math.max(0, i < 0 ? 0 : i - 1));
        return;
      }

      const isPlus =
        e.key === '+' || e.code === 'NumpadAdd' || (e.key === '=' && e.shiftKey);
      const isMinus = e.key === '-' || e.code === 'NumpadSubtract';
      const isEnter = e.key === 'Enter';

      if (lettrageBloque || (!isPlus && !isMinus && !isEnter)) return;

      e.preventDefault();
      e.stopPropagation();
      if (isMinus) lettreLigneFocusCourante(true);
      else lettreLigneFocusCourante(false);
    };

    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [
    readOnly,
    compteActif,
    parcoursConfirmation,
    lettreLigneFocusCourante,
    saisieClavierBloquee,
  ]);

  const executerLettrageManuel = useCallback(
    (opts = {}) => {
      if (readOnly || !compteActif) return;
      const code =
        opts.codeLet != null
          ? normalizeCodeLettrageManuel(opts.codeLet)
          : normalizeCodeLettrageManuel(codeLetSaisiRef.current);
      const prepared = prepareLettrageManuel(comptaRef.current, {
        compteNumero: compteActif,
        ligneKeys: [...selectedKeys],
        codeLet: code,
        effacer: opts.effacer === true,
      });
      if (!prepared.ok) {
        toast.warn(prepared.erreur);
        return;
      }
      confirmerLettrageManuel(prepared, { resetSelection: true, silencieux: false, flush: 'now' });
    },
    [readOnly, compteActif, selectedKeys, confirmerLettrageManuel],
  );

  const nouveauCodeEtLettrer = useCallback(() => {
    if (readOnly || !compteActif || !selectedKeys.size) {
      toast.warn('Sélectionnez au moins une ligne sur le compte affiché.');
      return;
    }
    const code = prochainCodeLettrageCompte(comptaRef.current, compteActif);
    setCodeLetSaisi(code);
    executerLettrageManuel({ codeLet: code });
  }, [readOnly, compteActif, selectedKeys.size, executerLettrageManuel]);

  const clearLettrage = useCallback(
    (scopeCompte = null) => {
      if (readOnly || !onApplyCompta) return;
      const { compta: next, cleared } = effacerLettrageClasse4(comptaRef.current, {
        compteNumero: scopeCompte,
      });
      comptaRef.current = next;
      localDirtyRef.current = false;
      setComptaDraft(next);
      refreshLignesAffiche(next);
      pendingFlushRef.current = null;
      flushScheduledRef.current = false;
      onApplyCompta(next);
      setPreLettrage(null);
      toast.success(
        cleared
          ? `${cleared} code(s) LET supprimé(s)${scopeCompte ? ` sur ${scopeCompte}` : ` (${LIBELLE_CLASSES_LETTRABLES})`}.`
          : 'Aucun lettrage à effacer.',
      );
    },
    [readOnly, onApplyCompta, refreshLignesAffiche],
  );

  return (
    <section style={NV.card}>
      <h2 style={{ ...NV.sectionTitle, marginTop: 0 }}>Lettrage — {LIBELLE_CLASSES_LETTRABLES}</h2>
      <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: '0 0 16px' }}>
        Comptes de <strong>{LIBELLE_CLASSES_LETTRABLES} mouvementés dans l’exercice courant</strong>{' '}
        uniquement · codes{' '}
        <strong>LET</strong> 3 lettres ({formatCodeLettrage('40100000', 1)},{' '}
        {formatCodeLettrage('40100000', 2)}…) · écarts ≤ <strong>9 centimes</strong> : écriture OD
        658/758 proposée · <strong>1 règlement → N factures</strong> (ou l’inverse) ·{' '}
        <strong>parcours confirmation</strong> : grand livre compte par compte · lignes au{' '}
        <strong>même code LET</strong> : même couleur de fond · lettrage manuel · <strong>P</strong> /{' '}
        <strong>S</strong>
        {exerciceCode ? ` · exercice ${exerciceCode}` : ''}
      </p>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: 10,
          marginBottom: 16,
        }}
      >
        {[
          { label: 'Comptes', value: comptes.length },
          { label: 'Lignes', value: synthese.totaux.lignes },
          { label: 'Lettrées', value: synthese.totaux.lettrees },
          { label: 'Non lettrées', value: synthese.totaux.nonLettrees },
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
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--nv-muted)' }}>{kpi.label}</div>
            <div style={{ fontSize: 20, fontWeight: 800, marginTop: 4 }}>{kpi.value}</div>
          </div>
        ))}
      </div>

      {!readOnly ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
          {!parcoursConfirmation ? (
            <ComptaButton
              variant="primary"
              disabled={!grandLivreLettrables.length}
              onClick={demarrerParcoursConfirmation}
            >
              Parcours confirmation (grand livre)
            </ComptaButton>
          ) : (
            <ComptaButton variant="ghost" onClick={arreterParcoursConfirmation}>
              Quitter le parcours
            </ComptaButton>
          )}
          <ComptaButton
            variant="primary"
            disabled={busy || !comptes.length || parcoursConfirmation}
            onClick={() => prepareLettrage(null)}
          >
            Pré-lettrage — tous les comptes ({LIBELLE_CLASSES_LETTRABLES})
          </ComptaButton>
          <ComptaButton
            variant="secondary"
            disabled={busy || !compteActif}
            onClick={() => prepareLettrage(compteActif)}
          >
            Pré-lettrage — compte affiché
          </ComptaButton>
          {preLettrage && !parcoursConfirmation ? (
            <>
              <ComptaButton variant="primary" disabled={busy} onClick={validatePreLettrage}>
                Valider le lettrage
              </ComptaButton>
              <ComptaButton variant="ghost" disabled={busy} onClick={annulerPreLettrage}>
                Annuler le pré-lettrage
              </ComptaButton>
            </>
          ) : null}
          <ComptaButton variant="secondary" disabled={!comptes.length} onClick={() => clearLettrage(null)}>
            Effacer LET ({LIBELLE_CLASSES_LETTRABLES})
          </ComptaButton>
          <ComptaButton
            variant="ghost"
            disabled={!compteActif}
            onClick={() => clearLettrage(compteActif)}
          >
            Effacer LET — compte affiché
          </ComptaButton>
        </div>
      ) : null}

      {preLettrage && !parcoursConfirmation ? (
        <div
          style={{
            marginBottom: 16,
            padding: '14px 16px',
            borderRadius: 10,
            border: '2px solid #99f6e4',
            background: '#f0fdfa',
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 16px', alignItems: 'baseline', marginBottom: 10 }}>
            <strong style={{ fontSize: 14, color: '#0f766e' }}>Pré-lettrage (simulation)</strong>
            <span style={{ fontSize: 13, color: '#115e59' }}>
              {preLettrage.stats.nbModifications} ligne(s) · {preLettrage.stats.nbCodesLet} code(s) LET ·{' '}
              {preLettrage.stats.lignesNonLettrees} non lettrée(s) après validation
              {preLettrage.stats.nbEcrituresEcart > 0
                ? ` · ${preLettrage.stats.nbEcrituresEcart} écriture(s) d’écart`
                : ''}
            </span>
          </div>
          {preLettrage.codes?.length > 0 ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 6,
                marginBottom: 10,
                maxHeight: 72,
                overflowY: 'auto',
              }}
            >
              {preLettrage.codes.map((c) => (
                <span
                  key={c.code}
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    padding: '4px 8px',
                    borderRadius: 6,
                    background: '#ecfdf5',
                    color: '#047857',
                    border: '1px solid #a7f3d0',
                  }}
                >
                  {c.code} ({c.nbLignes})
                </span>
              ))}
            </div>
          ) : null}
          {preLettrage.ecrituresPreview?.length > 0 ? (
            <div
              style={{
                marginBottom: 10,
                padding: '10px 12px',
                borderRadius: 8,
                background: '#fffbeb',
                border: '1px solid #fde68a',
                fontSize: 12,
                color: '#92400e',
              }}
            >
              <strong>Écritures d’écart proposées (OD 658/758)</strong>
              <ul style={{ margin: '8px 0 0', paddingLeft: 18, lineHeight: 1.5 }}>
                {preLettrage.ecrituresPreview.map((e) => (
                  <li key={e.codeLet}>
                    {e.codeLet} · {e.compteNumero} · écart {formatMontant(e.ecart)} ·{' '}
                    {String(e.date || '').slice(0, 10)} — {e.libelle}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div style={{ overflowX: 'auto', border: '1px solid #99f6e4', borderRadius: 8, background: '#fff' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
              <thead>
                <tr>
                  <th style={TH}>Date</th>
                  <th style={TH}>Compte</th>
                  <th style={TH}>Pièce</th>
                  <th style={{ ...TH, textAlign: 'center' }}>LET actuel</th>
                  <th style={{ ...TH, textAlign: 'center' }}>LET proposé</th>
                </tr>
              </thead>
              <tbody>
                {preLettrageLignesAffiche.map((r, idx) => {
                  const zebra = idx % 2 ? '#f8fafc' : '#fff';
                  const codeProp = r.lettragePropose || r.lettrageAvant || null;
                  return (
                  <tr key={r.key} style={fondLigneGroupeLettrage(codeProp, zebra)}>
                    <td style={{ ...TD, fontFamily: 'monospace' }}>{formatDateFr(r.date)}</td>
                    <td style={{ ...TD, fontFamily: 'monospace', fontWeight: 600 }}>{r.compteNumero}</td>
                    <td style={{ ...TD, fontFamily: 'monospace' }}>{r.piece || '—'}</td>
                    <td style={{ ...TD, textAlign: 'center', ...styleCelluleCodeLettrage(r.lettrageAvant) }}>
                      {r.lettrageAvant || '—'}
                    </td>
                    <td style={{ ...TD, textAlign: 'center', ...styleCelluleCodeLettrage(r.lettragePropose) }}>
                      {r.lettragePropose}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {preLettrageTableTronque ? (
            <p style={{ fontSize: 12, color: '#64748b', margin: '8px 0 0' }}>
              Aperçu limité aux {PRELETTRAGE_AFFICHAGE_MAX} premières lignes —{' '}
              {preLettrage.lignesPreview.length} modification(s) au total (validation complète).
            </p>
          ) : null}
          <p style={{ fontSize: 12, color: '#0f766e', margin: '10px 0 0' }}>
            Cliquez sur <strong>Valider le lettrage</strong> pour enregistrer les codes LET dans les écritures.
          </p>
        </div>
      ) : null}

      {comptes.length === 0 ? (
        <p style={NV.muted}>
          Aucun compte {LIBELLE_CLASSES_LETTRABLES} mouvementé dans cet exercice — saisissez ou importez des écritures
          sur les comptes tiers (401, 411, etc.).
        </p>
      ) : (
        <>
          {(() => {
            const listeNav = parcoursConfirmation ? grandLivreLettrables : comptes;
            const listeLen = listeNav.length;
            const statutCourant = compteActif ? parcoursStatut[compteActif] : null;
            return (
              <>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 10,
              marginBottom: 12,
              padding: '10px 12px',
              borderRadius: 10,
              border: parcoursConfirmation ? '2px solid #fcd34d' : '1px solid var(--nv-border)',
              background: parcoursConfirmation ? '#fffbeb' : '#f8fafc',
            }}
          >
            {parcoursConfirmation ? (
              <strong style={{ fontSize: 13, color: '#92400e', width: '100%', marginBottom: 4 }}>
                Parcours confirmation — grand livre compte par compte
              </strong>
            ) : null}
            <ComptaButton
              variant="secondary"
              size="sm"
              disabled={pageIndex <= 0}
              onClick={() => navigateCompte(-1)}
              title="Compte précédent (touche P)"
            >
              ← Précédent (P)
            </ComptaButton>
            <select
              value={compteActif || ''}
              onChange={(e) => setCompteFocus(e.target.value)}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                border: '1px solid var(--nv-border)',
                fontSize: 13,
                minWidth: 280,
                fontFamily: 'Consolas, ui-monospace, monospace',
              }}
            >
              {listeNav.map((c) => {
                const syn = comptes.find((x) => numerosCompteEgaux(x.compteNumero, c.compteNumero));
                const st = parcoursStatut[c.compteNumero];
                const badge =
                  st === 'valide' ? ' ✓' : st === 'passe' ? ' ○' : '';
                return (
                  <option key={c.compteNumero} value={c.compteNumero}>
                    {c.compteNumero}
                    {syn
                      ? ` — ${syn.compteLibelle || '…'} (${syn.nbLettrees}/${syn.nbLignes})`
                      : ` — ${c.compteLibelle || '…'}`}
                    {badge}
                  </option>
                );
              })}
            </select>
            <span style={{ fontSize: 13, fontWeight: 700 }}>
              Compte {pageIndex + 1} / {listeLen}
            </span>
            {parcoursConfirmation ? (
              <span style={{ fontSize: 12, color: '#92400e' }}>
                {parcoursStats.valides} validé(s) · {parcoursStats.passes} passé(s) ·{' '}
                {parcoursStats.restants} restant(s)
                {statutCourant === 'valide'
                  ? ' · ce compte : validé'
                  : statutCourant === 'passe'
                    ? ' · ce compte : passé'
                    : ''}
              </span>
            ) : null}
            <ComptaButton
              variant="secondary"
              size="sm"
              disabled={pageIndex < 0 || pageIndex >= listeLen - 1}
              onClick={() => navigateCompte(1)}
              title="Compte suivant (touche S)"
            >
              Suivant (S) →
            </ComptaButton>
            {!parcoursConfirmation ? (
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, marginLeft: 'auto' }}>
                <input
                  type="checkbox"
                  checked={nonLettreSeulement}
                  onChange={(e) => setNonLettreSeulement(e.target.checked)}
                />
                Non lettrées seulement
              </label>
            ) : null}
          </div>

          {parcoursConfirmation && !readOnly ? (
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                marginBottom: 12,
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #99f6e4',
                background: '#f0fdfa',
              }}
            >
              <ComptaButton
                variant="secondary"
                size="sm"
                disabled={busy || !compteActif}
                onClick={() => prepareLettrage(compteActif)}
              >
                Recalculer pré-lettrage
              </ComptaButton>
              <ComptaButton
                variant="primary"
                size="sm"
                disabled={
                  !preLettrageCompteCourant ||
                  (!preLettrage?.stats?.nbModifications && !preLettrage?.stats?.nbEcrituresEcart)
                }
                onClick={validatePreLettrage}
              >
                Valider ce compte
              </ComptaButton>
              <ComptaButton
                variant="ghost"
                size="sm"
                disabled={!compteActif}
                onClick={() => marquerParcoursEtAvancer('passe')}
              >
                Passer sans valider →
              </ComptaButton>
              {preLettrageCompteCourant ? (
                <span style={{ fontSize: 12, color: '#0f766e', alignSelf: 'center' }}>
                  {preLettrage.stats.nbModifications} ligne(s) · {preLettrage.stats.nbCodesLet} code(s) LET
                  proposé(s)
                  {preLettrage.stats.nbEcrituresEcart > 0
                    ? ` · ${preLettrage.stats.nbEcrituresEcart} écriture(s) d’écart`
                    : ''}
                </span>
              ) : (
                <span style={{ fontSize: 12, color: '#64748b', alignSelf: 'center' }}>
                  Aucune proposition — vérifiez le grand livre puis passez ou lettrage manuel.
                </span>
              )}
            </div>
          ) : null}

          {parcoursConfirmation && compteGlPage ? (
            <div style={{ marginBottom: 16 }}>
              <GrandLivreLettrageCompteTable
                compte={compteGlPage}
                assignmentsProposes={preLettrageCompteCourant ? preLettrage.assignments : null}
                showProposition={Boolean(preLettrageCompteCourant)}
              />
            </div>
          ) : null}

          {compteCourant ? (
            <p style={{ fontSize: 12, color: 'var(--nv-muted)', margin: '0 0 10px' }}>
              Solde compte {formatMontant(compteCourant.solde)} · non lettré{' '}
              {formatMontant(compteCourant.soldeNonLettre)} · {compteCourant.nbNonLettrees} ligne(s) sans
              LET
            </p>
          ) : null}

          {!readOnly && compteActif ? (
            <div
              style={{
                marginBottom: 12,
                padding: '12px 14px',
                borderRadius: 10,
                border: '1px solid #c7d2fe',
                background: '#eef2ff',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '8px 12px',
                  marginBottom: codesLetCompte.length ? 10 : 0,
                }}
              >
                <strong style={{ fontSize: 13, color: '#3730a3' }}>Lettrage manuel</strong>
                <span style={{ fontSize: 12, color: '#4f46e5' }}>
                  {selectedCount} ligne(s) sélectionnée(s) · compte{' '}
                  <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{compteActif}</span>
                  {!parcoursConfirmation ? (
                    <>
                      {' '}
                      · ↑↓ ligne · <strong>+</strong> / <strong>Entrée</strong> lettrer ·{' '}
                      <strong>−</strong> délettrer · double-clic lettrer
                    </>
                  ) : null}
                </span>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                  <span style={{ fontWeight: 600, color: '#4338ca' }}>Code LET</span>
                  <input
                    ref={codeLetInputRef}
                    type="text"
                    data-lettrage-code-let="1"
                    value={codeLetSaisi}
                    onChange={(e) =>
                      setCodeLetSaisi(
                        e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z]/g, '')
                          .slice(0, 3),
                      )
                    }
                    placeholder="AAA"
                    maxLength={3}
                    spellCheck={false}
                    autoComplete="off"
                    title="Code LET — Entrée ou + lettrer la ligne active"
                    style={{
                      width: 56,
                      padding: '6px 8px',
                      borderRadius: 6,
                      border: '1px solid #a5b4fc',
                      fontFamily: 'monospace',
                      fontWeight: 700,
                      fontSize: 14,
                      textAlign: 'center',
                      letterSpacing: '0.08em',
                    }}
                    aria-label="Code LET manuel (3 lettres)"
                  />
                </label>
                <ComptaButton
                  variant="primary"
                  size="sm"
                  disabled={!selectedCount || !normalizeCodeLettrageManuel(codeLetSaisi)}
                  onClick={() => executerLettrageManuel()}
                >
                  Lettrer la sélection
                </ComptaButton>
                <ComptaButton
                  variant="secondary"
                  size="sm"
                  disabled={!selectedCount}
                  onClick={nouveauCodeEtLettrer}
                >
                  Nouveau code + lettrer
                </ComptaButton>
                <ComptaButton
                  variant="ghost"
                  size="sm"
                  disabled={!selectedCount}
                  onClick={() => executerLettrageManuel({ effacer: true })}
                >
                  Retirer LET (sélection)
                </ComptaButton>
              </div>
              {codesLetCompte.length > 0 ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 600, color: '#6366f1' }}>Codes sur ce compte :</span>
                  {codesLetCompte.map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setCodeLetSaisi(normalizeCodeLettrageManuel(code) || code)}
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        fontFamily: 'monospace',
                        padding: '4px 8px',
                        borderRadius: 6,
                        background: codeLetSaisi === code ? '#4f46e5' : '#e0e7ff',
                        color: codeLetSaisi === code ? '#fff' : '#3730a3',
                        border: '1px solid #a5b4fc',
                        cursor: 'pointer',
                      }}
                    >
                      {code}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}

          {!parcoursConfirmation ? (
          <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
              <thead>
                <tr>
                  {!readOnly ? (
                    <th style={{ ...TH, width: 36, textAlign: 'center' }}>
                      <input
                        type="checkbox"
                        checked={allLignesSelected}
                        onChange={toggleToutesLignes}
                        aria-label="Sélectionner toutes les lignes affichées"
                        title="Sélectionner toutes les lignes du compte affiché"
                      />
                    </th>
                  ) : null}
                  <th style={TH}>Date</th>
                  <th style={TH}>Jnl</th>
                  <th style={TH}>Pièce</th>
                  <th style={TH}>Compte</th>
                  <th style={TH}>Libellé</th>
                  <th style={{ ...TH, textAlign: 'right' }}>Débit</th>
                  <th style={{ ...TH, textAlign: 'right' }}>Crédit</th>
                  <th style={{ ...TH, textAlign: 'center', width: 88 }}>LET</th>
                </tr>
              </thead>
              <tbody>
                {lignesAffiche.length === 0 ? (
                  <tr>
                    <td
                      colSpan={readOnly ? 8 : 9}
                      style={{ ...TD, textAlign: 'center', color: 'var(--nv-muted)' }}
                    >
                      {nonLettreSeulement
                        ? 'Toutes les lignes de ce compte sont lettrées.'
                        : 'Aucune ligne.'}
                    </td>
                  </tr>
                ) : (
                  lignesAffiche.map((r, idx) => (
                    <LettrageLigneRow
                      key={r.key}
                      row={r}
                      idx={idx}
                      readOnly={readOnly}
                      isFocus={idx === ligneFocusIdx}
                      isSelected={selectedKeys.has(r.key)}
                      rowRef={(el) => {
                        if (el) ligneRowRefs.current.set(idx, el);
                        else ligneRowRefs.current.delete(idx);
                      }}
                      onFocus={() => setLigneFocusIdx(idx)}
                      onToggleSelect={() => toggleLigneSelection(r.key)}
                      onDoubleLettrer={(e) => {
                        e.preventDefault();
                        setLigneFocusIdx(idx);
                        lettreLigneAuClavier(r.key, false);
                      }}
                    />
                  ))
                )}
              </tbody>
            </table>
          </div>
          ) : null}
              </>
            );
          })()}
        </>
      )}
    </section>
  );
}
