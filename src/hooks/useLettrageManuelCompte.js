/**
 * Lettrage manuel sur un compte (classe 4) — logique partagée grand livre / onglet lettrage.
 */
import { useCallback, useEffect, useMemo, useRef, useState, startTransition } from 'react';
import { numerosCompteEgaux } from '../lib/comptabilite/pcgDefaults.js';
import {
  appliquerLettrageLignesRapide,
  buildLignesLettrageClasse4,
  collectCodesLettrageCompte,
  normalizeCodeLettrageManuel,
  prepareLettrageManuel,
  prochainCodeLettrageCompte,
  ligneLettrageKey,
} from '../lib/comptabilite/lettrageAutomatique.js';
import { toast } from '../lib/toastService.js';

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

export function useLettrageManuelCompte({
  compta,
  compteNumero,
  readOnly = false,
  onApplyCompta,
  enabled = true,
}) {
  const [comptaDraft, setComptaDraft] = useState(compta);
  const [lignesAffiche, setLignesAffiche] = useState([]);
  const [nonLettreSeulement, setNonLettreSeulement] = useState(false);
  const [selectedKeys, setSelectedKeys] = useState(() => new Set());
  const [codeLetSaisi, setCodeLetSaisi] = useState('');
  const [ligneFocusIdx, setLigneFocusIdx] = useState(-1);

  const flushScheduledRef = useRef(false);
  const pendingFlushRef = useRef(null);
  const localDirtyRef = useRef(false);
  const comptaRef = useRef(compta);
  const compteActifRef = useRef(compteNumero);
  const codeLetSaisiRef = useRef('');
  const nonLettreSeulementRef = useRef(false);
  const lignesAfficheRef = useRef([]);
  const ligneFocusIdxRef = useRef(-1);
  const codeLetInputRef = useRef(null);

  const compteActif = compteNumero || null;

  const refreshLignesAffiche = useCallback((src = comptaRef.current) => {
    if (!compteActifRef.current) {
      setLignesAffiche([]);
      return;
    }
    let rows = buildLignesLettrageClasse4(src, {
      compteNumero: compteActifRef.current,
      skipSort: true,
    });
    if (nonLettreSeulementRef.current) rows = rows.filter((r) => !r.lettrage);
    setLignesAffiche(rows);
  }, []);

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
    if (!enabled) return;
    if (localDirtyRef.current) return;
    setComptaDraft(compta);
    comptaRef.current = compta;
    refreshLignesAffiche(compta);
  }, [compta, enabled, refreshLignesAffiche]);

  useEffect(() => () => flushComptaNow(), [flushComptaNow]);

  useEffect(() => {
    compteActifRef.current = compteActif;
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

  comptaRef.current = comptaDraft;
  codeLetSaisiRef.current = codeLetSaisi;
  nonLettreSeulementRef.current = nonLettreSeulement;
  lignesAfficheRef.current = lignesAffiche;
  ligneFocusIdxRef.current = ligneFocusIdx;

  const codesLetCompte = useMemo(
    () => (compteActif ? collectCodesLettrageCompte(comptaDraft, compteActif) : []),
    [comptaDraft, compteActif],
  );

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

  const appliquerLettrageManuelPrepare = useCallback(
    (prepared, { resetSelection = true, toastMsg = null, flush = 'defer' } = {}) => {
      if (!prepared?.ok || !onApplyCompta) return false;
      const next = appliquerLettrageLignesRapide(comptaRef.current, prepared.assignments);
      comptaRef.current = next;
      localDirtyRef.current = false;
      setComptaDraft(next);
      refreshLignesAffiche(next);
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

  useEffect(() => {
    if (!enabled || readOnly || !compteActif) return undefined;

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
    enabled,
    readOnly,
    compteActif,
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
      const msg = prepared.effacer
        ? `${prepared.stats.nbModifications} code(s) LET retiré(s).`
        : `${prepared.stats.nbModifications} ligne(s) lettrée(s) avec ${prepared.codeLet}.`;
      appliquerLettrageManuelPrepare(prepared, { resetSelection: true, toastMsg: msg, flush: 'now' });
    },
    [readOnly, compteActif, selectedKeys, appliquerLettrageManuelPrepare],
  );

  const nouveauCodeEtLettrer = useCallback(() => {
    if (readOnly || !compteActif || !selectedKeys.size) {
      toast.warn('Sélectionnez au moins une ligne.');
      return;
    }
    const code = prochainCodeLettrageCompte(comptaRef.current, compteActif);
    setCodeLetSaisi(code);
    executerLettrageManuel({ codeLet: code });
  }, [readOnly, compteActif, selectedKeys.size, executerLettrageManuel]);

  /** Lignes ordonnées comme le grand livre (solde cumulé conservé). */
  const lignesGrandLivre = useCallback(
    (mouvements) => {
      const byKey = new Map(lignesAffiche.map((r) => [r.key, r]));
      return (mouvements || []).map((m) => {
        const key = ligneLettrageKey(m.ecritureId, m.ligneIndex);
        const row = byKey.get(key);
        if (row) {
          return {
            ...row,
            ecritureId: row.ecritureId || m.ecritureId,
            soldeCumule: m.soldeCumule,
            libelleLigne: m.libelleLigne ?? row.libelle,
          };
        }
        if (!m.ecritureId) return null;
        return {
          key,
          ecritureId: m.ecritureId,
          ligneIndex: m.ligneIndex,
          date: m.date,
          piece: m.piece,
          journalCode: m.journalCode,
          libelleLigne: m.libelleLigne,
          debit: m.debit,
          credit: m.credit,
          lettrage: m.lettrage,
          soldeCumule: m.soldeCumule,
        };
      }).filter(Boolean);
    },
    [lignesAffiche],
  );

  return {
    comptaDraft,
    lignesAffiche,
    lignesGrandLivre,
    selectedKeys,
    selectedCount,
    allLignesSelected,
    codeLetSaisi,
    setCodeLetSaisi,
    ligneFocusIdx,
    setLigneFocusIdx,
    nonLettreSeulement,
    setNonLettreSeulement,
    codesLetCompte,
    codeLetInputRef,
    toggleLigneSelection,
    toggleToutesLignes,
    executerLettrageManuel,
    nouveauCodeEtLettrer,
    lettreLigneAuClavier,
    normalizeCodeLettrageManuel,
    numerosCompteEgaux,
  };
}
