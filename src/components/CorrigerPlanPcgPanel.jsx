import { useEffect, useId, useMemo, useState } from 'react';
import {
  compterDoublonsOdRegulPlanPcg,
  mapPremiersMouvementsParComptesHorsPlan,
  mapStatsMouvementsAnParComptesHorsPlan,
} from '../lib/comptabilite/comptabiliteEngine.js';
import { formatMontant } from '../lib/comptabilite/comptabiliteTypes.js';
import { formatDateFrCourt } from '../lib/comptabilite/saisieDateFr.js';
import { proposeLibelleCompteAuxiliaire } from '../lib/comptabilite/comptabiliteAuxiliaires.js';
import {
  classeCompteFromNumero,
  comptesMemePrefixeCiblePcg,
  commitNumeroComptePlanSaisi,
  filterPlanComptableParPrefixe,
  findComptePlanAny,
  formatNumeroComptePcg,
  libelleCataloguePcg,
  libelleComptePcg,
  normalizeNumeroCompte,
  numeroCompteCanonique,
  numerosCompteEgaux,
  PCG_CLASS_LABELS,
  prefixeCompteCibleFromNumero,
} from '../lib/comptabilite/pcgDefaults.js';
import { NV } from '../theme/nativeViewStyles';
import ComptaButton from './compta/ComptaButton.jsx';
import { COMPTA_TOOLBAR } from './compta/comptaButtonStyles.js';

const S = {
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    borderBottom: '2px solid var(--nv-border, #e2e8f0)',
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--nv-muted, #64748b)',
    background: '#f8fafc',
  },
  td: {
    padding: '10px 12px',
    borderBottom: '1px solid #f1f5f9',
    fontSize: 13,
    verticalAlign: 'top',
  },
  input: {
    width: '100%',
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid var(--nv-border, #e2e8f0)',
    fontSize: 13,
    boxSizing: 'border-box',
  },
  select: {
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid var(--nv-border, #e2e8f0)',
    fontSize: 13,
    width: '100%',
    boxSizing: 'border-box',
  },
};

function formatMouvementMontant(m) {
  if (m.debit > 0) return `D ${formatMontant(m.debit)}`;
  if (m.credit > 0) return `C ${formatMontant(m.credit)}`;
  return '—';
}

function ApercuMouvements({ mouvements }) {
  if (!mouvements?.length) {
    return <span style={{ fontSize: 11, color: '#94a3b8' }}>—</span>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {mouvements.map((m, i) => (
        <div key={`${m.date}-${m.piece}-${i}`} style={{ fontSize: 11, lineHeight: 1.35, color: '#334155' }}>
          <div style={{ fontWeight: 600 }}>
            {formatDateFrCourt(m.date)} · {m.journalCode} · {m.piece || '—'}
          </div>
          <div style={{ color: '#64748b', marginTop: 1 }}>
            {(m.libelle || '—').slice(0, 48)}
            {(m.libelle || '').length > 48 ? '…' : ''}
          </div>
          <div style={{ fontFamily: 'Consolas, ui-monospace, monospace', marginTop: 1 }}>
            {formatMouvementMontant(m)}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Bandeau comptes hors plan — balance, grand livre, journal. */
export function BandeauComptesHorsPlan({ nbSansPlan, readOnly, onCorriger }) {
  if (!nbSansPlan) return null;
  return (
    <div
      style={{
        marginBottom: 14,
        padding: '10px 14px',
        borderRadius: 10,
        background: '#fffbeb',
        border: '1px solid #fde68a',
        fontSize: 13,
        color: '#92400e',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 10,
        justifyContent: 'space-between',
      }}
    >
      <span>
        {nbSansPlan} compte(s) hors plan PCG — les écritures concernées figurent dans la balance, le
        grand livre et le journal. Transférez vers le plan ou ajoutez le compte (Corriger à la
        chaîne). Ajouter au plan : saisir le nouveau n° et le libellé. Transférer : compte existant
        du plan (y compris mouvements journal AN).
      </span>
      {!readOnly && onCorriger ? (
        <ComptaButton variant="primary" onClick={onCorriger}>
          Corriger à la chaîne
        </ComptaButton>
      ) : null}
    </div>
  );
}

const EDITION_BACK_LABELS = {
  balance: '← Retour balance',
  grandlivre: '← Retour grand livre',
  journal: '← Retour journal',
  rapprochement: '← Retour rapprochement bancaire',
};

export function editionCorrigerBackLabel(tab) {
  return EDITION_BACK_LABELS[tab] || '← Retour';
}

/** Normalise les lignes hors plan (balance ou contrôle TVA). */
export function normalizeLignesHorsPlan(items) {
  return (items || []).map((item) => ({
    sourceNumero: item.sourceNumero || item.numero || item.compteNumero,
    aliasNumeros: item.aliasNumeros || item.numerosBruts || [],
    compteLibelle: item.compteLibelle || '',
    nbMouvements: item.nbMouvements,
  }));
}

function suggestLibelleAjouterPlan(sourceNumero, compteNumero, hintLibelle = '') {
  const n = normalizeNumeroCompte(compteNumero);
  const src = normalizeNumeroCompte(sourceNumero);
  if (!n) return '';
  return (
    libelleCataloguePcg(n) ||
    proposeLibelleCompteAuxiliaire(src, hintLibelle || libelleCataloguePcg(src) || '') ||
    ''
  );
}

const SCENARIO_HINTS = {
  transfert: 'Transfert vers un compte déjà dans le plan',
  ajouter: 'Création du compte dans le plan (même n° ou nouveau)',
  ajouter_puis_transfert: 'Créer le compte cible au plan puis transférer les écritures',
};

function listCiblesTransfert(sourceNumero, plan) {
  const prefixe = prefixeCompteCibleFromNumero(sourceNumero, plan);
  return filterPlanComptableParPrefixe(plan, prefixe)
    .filter((c) => c.actif !== false)
    .sort((a, b) => String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }));
}

/** Compte du plan le plus adapté pour un transfert direct (préremplissage). */
function pickDefaultTransfertCible(sourceNumero, plan) {
  const source = normalizeNumeroCompte(sourceNumero);
  const cibles = listCiblesTransfert(source, plan).filter((c) => !numerosCompteEgaux(c.numero, source));
  if (!cibles.length) return '';
  const sorted = [...cibles].sort(
    (a, b) => String(a.numero).length - String(b.numero).length || String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }),
  );
  return normalizeNumeroCompte(sorted[0].numero);
}

/** N° à créer au plan avant transfert (compte canonique ou cible hors plan). */
function suggestCompteAjouterPuisTransfert(sourceNumero, plan) {
  const source = normalizeNumeroCompte(sourceNumero);
  const canon = numeroCompteCanonique(plan, source);
  if (canon && !numerosCompteEgaux(canon, source) && !findComptePlanAny(plan, canon)) {
    return canon;
  }
  const cible = pickDefaultTransfertCible(source, plan);
  if (cible && !findComptePlanAny(plan, cible)) return cible;
  return formatNumeroComptePcg(source);
}

function inferCorrectionScenario(item, plan, compta) {
  const source = item.sourceNumero;
  const cibles = listCiblesTransfert(source, plan);
  const canTransfer = cibles.length > 0;
  const cibleTransfert = pickDefaultTransfertCible(source, plan);
  const transfertPossible = Boolean(cibleTransfert);
  const nbAn = mapStatsMouvementsAnParComptesHorsPlan(compta, [item]).get(source)?.nbAn || 0;
  const compteAjoutPuis = suggestCompteAjouterPuisTransfert(source, plan);
  const ajouterPuisPossible =
    canTransfer &&
    compteAjoutPuis &&
    !numerosCompteEgaux(compteAjoutPuis, source) &&
    !findComptePlanAny(plan, compteAjoutPuis);

  const base = {
    peutTransfert: canTransfer && transfertPossible,
    peutAjouterPuisTransfert: ajouterPuisPossible,
  };

  if (!canTransfer) {
    return {
      ...base,
      scenario: 'ajouter',
      mode: 'ajouter',
      compteNumero: source,
      libelle: suggestLibelleAjouterPlan(source, source, item.compteLibelle),
      peutTransfert: false,
      peutAjouterPuisTransfert: false,
      nbMouvementsAn: nbAn,
    };
  }

  if (ajouterPuisPossible && !transfertPossible) {
    return {
      ...base,
      scenario: 'ajouter_puis_transfert',
      mode: 'ajouter_puis_transfert',
      compteNumero: compteAjoutPuis,
      libelle: suggestLibelleAjouterPlan(source, compteAjoutPuis, item.compteLibelle),
      nbMouvementsAn: nbAn,
    };
  }

  if (transfertPossible && cibles.length === 1) {
    return {
      ...base,
      scenario: 'transfert',
      mode: 'transfert',
      compteNumero: cibleTransfert,
      libelle: '',
      nbMouvementsAn: nbAn,
    };
  }

  if (ajouterPuisPossible && transfertPossible) {
    const cibleDansPlan = Boolean(findComptePlanAny(plan, cibleTransfert));
    if (cibleDansPlan) {
      return {
        ...base,
        scenario: 'transfert',
        mode: 'transfert',
        compteNumero: cibleTransfert,
        libelle: '',
        nbMouvementsAn: nbAn,
      };
    }
    return {
      ...base,
      scenario: 'ajouter_puis_transfert',
      mode: 'ajouter_puis_transfert',
      compteNumero: compteAjoutPuis,
      libelle: suggestLibelleAjouterPlan(source, compteAjoutPuis, item.compteLibelle),
      nbMouvementsAn: nbAn,
    };
  }

  if (transfertPossible) {
    return {
      ...base,
      scenario: 'transfert',
      mode: 'transfert',
      compteNumero: cibleTransfert,
      libelle: '',
      nbMouvementsAn: nbAn,
    };
  }

  return {
    ...base,
    scenario: 'ajouter',
    mode: 'ajouter',
    compteNumero: source,
    libelle: suggestLibelleAjouterPlan(source, source, item.compteLibelle),
    peutTransfert: false,
    peutAjouterPuisTransfert: false,
    nbMouvementsAn: nbAn,
  };
}

function prefillRowForMode(row, mode, plan) {
  const source = row.sourceNumero;
  const hint = row.compteLibelleHint || '';
  if (mode === 'transfert') {
    return {
      compteNumero: pickDefaultTransfertCible(source, plan),
      libelle: '',
      libelleTouched: false,
    };
  }
  if (mode === 'ajouter_puis_transfert') {
    const compte = suggestCompteAjouterPuisTransfert(source, plan);
    return {
      compteNumero: compte,
      libelle: suggestLibelleAjouterPlan(source, compte, hint),
      libelleTouched: false,
    };
  }
  return {
    compteNumero: source,
    libelle: suggestLibelleAjouterPlan(source, source, hint),
    libelleTouched: false,
  };
}

function buildCorrectionRows(items, plan, compta) {
  return normalizeLignesHorsPlan(items).map((item) => {
    const inferred = inferCorrectionScenario(item, plan, compta);
    return {
      sourceNumero: item.sourceNumero,
      aliasNumeros: item.aliasNumeros,
      nbMouvements: item.nbMouvements,
      compteLibelleHint: item.compteLibelle,
      scenario: inferred.scenario,
      mode: inferred.mode,
      compteNumero: inferred.compteNumero,
      libelle: inferred.libelle,
      libelleTouched: false,
      peutTransfert: inferred.peutTransfert,
      peutAjouterPuisTransfert: inferred.peutAjouterPuisTransfert,
      nbMouvementsAn: inferred.nbMouvementsAn ?? 0,
      valide: false,
    };
  });
}

function rowTransfertComplete(row, plan) {
  const target = normalizeNumeroCompte(row.compteNumero);
  if (!target) return false;
  const entry = findComptePlanAny(plan, target);
  if (!entry) return false;
  if (numerosCompteEgaux(target, row.sourceNumero)) return false;
  return comptesMemePrefixeCiblePcg(row.sourceNumero, target, plan).ok;
}

function rowAjouterComplete(row, plan) {
  const compte = normalizeNumeroCompte(row.compteNumero);
  const libelle = String(row.libelle || '').trim();
  if (!compte || !libelle) return false;
  return comptesMemePrefixeCiblePcg(row.sourceNumero, compte, plan).ok;
}

function rowCorrectionComplete(row, plan) {
  if (row.mode === 'transfert') return rowTransfertComplete(row, plan);
  return rowAjouterComplete(row, plan);
}

function rowModeEstAjout(mode) {
  return mode === 'ajouter' || mode === 'ajouter_puis_transfert';
}

function resolveLibellePlan(plan, compteNumero) {
  const entry = findComptePlanAny(plan, compteNumero);
  if (!entry) return '';
  return libelleComptePcg(plan, entry.numero);
}

/** Saisie du nouveau compte (plan existant) avec liste de suggestions. */
function CompteCibleSaisie({ plan, value, onChange, sourceNumero, disabled, requireInPlan }) {
  const listId = useId();
  const sourcePrefixe = prefixeCompteCibleFromNumero(sourceNumero, plan);
  const options = useMemo(() => {
    const filtered = filterPlanComptableParPrefixe(plan, sourcePrefixe);
    return filtered.sort((a, b) =>
      String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }),
    );
  }, [plan, sourcePrefixe]);

  const entry = findComptePlanAny(plan, value);
  const prefixeMismatch =
    value && sourcePrefixe && !comptesMemePrefixeCiblePcg(sourceNumero, value, plan).ok;
  const absentPlan = requireInPlan && value && !entry;

  if (!sourcePrefixe) {
    return (
      <p style={{ fontSize: 12, color: '#b45309', margin: 0, lineHeight: 1.4 }}>
        Préfixe indéterminé — utilisez « Ajouter au plan PCG ».
      </p>
    );
  }

  if (options.length === 0) {
    return (
      <p style={{ fontSize: 12, color: '#b45309', margin: 0, lineHeight: 1.4 }}>
        Aucun compte « {sourcePrefixe}… » dans le plan — utilisez « Ajouter au plan PCG ».
      </p>
    );
  }

  return (
    <div>
      <input
        type="text"
        list={listId}
        value={value}
        disabled={disabled}
        placeholder={`${sourcePrefixe}… — saisir ou choisir`}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => {
          const n = commitNumeroComptePlanSaisi(value);
          if (n && n !== value) onChange(n);
        }}
        style={{
          ...S.input,
          fontFamily: 'Consolas, ui-monospace, monospace',
          fontWeight: 700,
          borderColor: prefixeMismatch || absentPlan ? '#fca5a5' : undefined,
        }}
      />
      <datalist id={listId}>
        {options.map((c) => (
          <option key={c.id} value={c.numero}>
            {c.libelle}
          </option>
        ))}
      </datalist>
      {entry ? (
        <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>{entry.libelle}</div>
      ) : null}
      {prefixeMismatch ? (
        <div style={{ fontSize: 10, color: '#b91c1c', marginTop: 4 }}>
          Le compte cible doit commencer par {sourcePrefixe}
        </div>
      ) : null}
      {absentPlan ? (
        <div style={{ fontSize: 10, color: '#b91c1c', marginTop: 4 }}>
          Compte absent du plan PCG — choisissez un n° existant ou « Ajouter au plan »
        </div>
      ) : null}
    </div>
  );
}

/**
 * Correction à la chaîne : ajouter au plan PCG ou transférer vers un compte existant.
 * @param {{ corrections: object[], transferts: object[] }} payload
 */
export default function CorrigerPlanPcgPanel({
  lignesHorsPlan,
  planComptable = [],
  compta,
  dateExerciceDebut,
  readOnly,
  saving,
  onSave,
  onPurgeDoublonsOd,
  onBack,
  backLabel = '← Retour',
  subtitle,
}) {
  const [rows, setRows] = useState(() => buildCorrectionRows(lignesHorsPlan, planComptable, compta));

  const premiersMouvements = useMemo(
    () => mapPremiersMouvementsParComptesHorsPlan(compta, lignesHorsPlan, 2),
    [compta, lignesHorsPlan],
  );

  const statsAn = useMemo(
    () => mapStatsMouvementsAnParComptesHorsPlan(compta, lignesHorsPlan),
    [compta, lignesHorsPlan],
  );

  const nbDoublonsOd = useMemo(() => compterDoublonsOdRegulPlanPcg(compta), [compta]);

  useEffect(() => {
    setRows(buildCorrectionRows(lignesHorsPlan, planComptable, compta));
  }, [lignesHorsPlan, planComptable, compta]);

  const updateRow = (idx, patch) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row;
        let next = { ...row, ...patch };
        if (patch.mode === 'transfert' || patch.mode === 'ajouter' || patch.mode === 'ajouter_puis_transfert') {
          const pre = prefillRowForMode(row, patch.mode, planComptable);
          next = {
            ...next,
            ...pre,
            mode: patch.mode,
            scenario: patch.mode,
            libelleTouched: false,
          };
        }
        if (patch.compteNumero !== undefined && next.mode === 'transfert') {
          next.libelle = resolveLibellePlan(planComptable, patch.compteNumero);
        }
        if (patch.compteNumero !== undefined && rowModeEstAjout(next.mode) && !next.libelleTouched) {
          next.libelle = suggestLibelleAjouterPlan(row.sourceNumero, patch.compteNumero);
        }
        if (patch.libelle !== undefined) {
          next.libelleTouched = true;
        }
        if (!rowCorrectionComplete(next, planComptable)) next.valide = false;
        return next;
      }),
    );
  };

  const toggleValide = (idx, checked) => {
    setRows((prev) => prev.map((row, i) => (i === idx ? { ...row, valide: checked } : row)));
  };

  const toggleTout = (checked) => {
    setRows((prev) =>
      prev.map((row) => ({
        ...row,
        valide: checked && rowCorrectionComplete(row, planComptable),
      })),
    );
  };

  const rowsValidees = rows.filter((r) => r.valide);
  const canSave =
    rowsValidees.length > 0 &&
    rowsValidees.every((r) => rowCorrectionComplete(r, planComptable));
  const allComplete =
    rows.length > 0 && rows.every((r) => rowCorrectionComplete(r, planComptable));
  const allChecked =
    rows.length > 0 &&
    rows.every((r) => r.valide || !rowCorrectionComplete(r, planComptable)) &&
    rowsValidees.length === rows.filter((r) => rowCorrectionComplete(r, planComptable)).length;

  const buildPayload = () => {
    const corrections = [];
    const transferts = [];
    for (const { valide, mode, libelle, ...row } of rowsValidees) {
      const base = {
        sourceNumero: row.sourceNumero,
        aliasNumeros: row.aliasNumeros,
      };
      if (mode === 'transfert') {
        transferts.push({
          ...base,
          compteNumero: normalizeNumeroCompte(
            findComptePlanAny(planComptable, row.compteNumero)?.numero || row.compteNumero,
          ),
        });
      } else {
        corrections.push({
          ...base,
          compteNumero: normalizeNumeroCompte(row.compteNumero),
          libelle: String(libelle || '').trim(),
        });
      }
    }
    return { corrections, transferts, dateExerciceDebut };
  };

  const handleSave = () => {
    onSave(buildPayload());
  };

  return (
    <section style={NV.card}>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div>
          <h2 style={{ ...NV.sectionTitle, margin: 0 }}>Corriger à la chaîne</h2>
          <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: '6px 0 0', lineHeight: 1.45 }}>
            {subtitle ||
              'Cas détecté et prérempli par ligne : transfert (compte du plan), ajout au plan, ou ajout puis transfert. Vous pouvez changer l’action ; les champs se réinitialisent selon le cas.'}
          </p>
        </div>
        <div style={COMPTA_TOOLBAR}>
          {nbDoublonsOd > 0 && onPurgeDoublonsOd ? (
            <ComptaButton
              variant="danger"
              onClick={onPurgeDoublonsOd}
              disabled={saving}
              title="Conserve la plus ancienne OD par reclassement"
            >
              Supprimer {nbDoublonsOd} OD en double
            </ComptaButton>
          ) : null}
          <ComptaButton variant="ghost" onClick={onBack} disabled={saving}>
            {backLabel}
          </ComptaButton>
        </div>
      </div>

      {nbDoublonsOd > 0 ? (
        <p
          style={{
            fontSize: 13,
            margin: '0 0 14px',
            padding: '10px 12px',
            borderRadius: 8,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            lineHeight: 1.45,
          }}
        >
          {nbDoublonsOd} OD de régularisation plan PCG en double détectée(s).{' '}
          {onPurgeDoublonsOd
            ? 'Utilisez le bouton ci-dessus ou rouvrez la compta : les doublons sont aussi retirés à l’ouverture de l’exercice.'
            : 'Rouvrez la comptabilité pour les retirer automatiquement.'}
        </p>
      ) : null}

      <div
        style={{
          overflowX: 'auto',
          border: '1px solid #fde68a',
          borderRadius: 10,
          marginBottom: 16,
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1040 }}>
          <thead>
            <tr style={{ background: '#fffbeb' }}>
              <th style={{ ...S.th, width: 44, textAlign: 'center' }}>
                <input
                  type="checkbox"
                  checked={allChecked && allComplete}
                  disabled={readOnly || saving || !rows.length}
                  title="Tout valider"
                  onChange={(e) => toggleTout(e.target.checked)}
                />
              </th>
              <th style={{ ...S.th, width: '12%' }}>Compte source</th>
              <th style={{ ...S.th, width: '22%' }}>2 premiers mouvements (info)</th>
              <th style={{ ...S.th, width: '14%' }}>Action</th>
              <th style={{ ...S.th, width: '20%' }}>Nouveau compte (saisie)</th>
              <th style={S.th}>Nouveau libellé (plan PCG)</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} style={{ ...S.td, textAlign: 'center', color: '#64748b', padding: 20 }}>
                  Tous les comptes mouvementés sont dans le plan PCG.
                </td>
              </tr>
            ) : (
              rows.map((row, idx) => {
                const complete = rowCorrectionComplete(row, planComptable);
                const libelleTransfert = resolveLibellePlan(planComptable, row.compteNumero);
                const sourcePrefixe = prefixeCompteCibleFromNumero(row.sourceNumero, planComptable);
                const sourceClasse = classeCompteFromNumero(row.sourceNumero, planComptable);
                const peutTransfert = row.peutTransfert;
                const peutAjouterPuisTransfert = row.peutAjouterPuisTransfert;
                const classeLabel = sourceClasse
                  ? PCG_CLASS_LABELS[sourceClasse] || `Classe ${sourceClasse}`
                  : null;
                const ajouterPrefixeOk =
                  !rowModeEstAjout(row.mode) ||
                  !row.compteNumero ||
                  comptesMemePrefixeCiblePcg(row.sourceNumero, row.compteNumero, planComptable).ok;
                const rowStatsAn = statsAn.get(row.sourceNumero);
                return (
                  <tr
                    key={`${row.sourceNumero}-${idx}`}
                    style={{
                      background: row.valide ? '#ecfdf5' : idx % 2 === 0 ? '#fff' : '#fffef7',
                      opacity: complete ? 1 : 0.85,
                    }}
                  >
                    <td style={{ ...S.td, textAlign: 'center', verticalAlign: 'middle' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(row.valide)}
                        disabled={readOnly || saving || !complete}
                        title={complete ? 'Valider cette ligne' : 'Complétez la ligne'}
                        onChange={(e) => toggleValide(idx, e.target.checked)}
                      />
                    </td>
                    <td style={S.td}>
                      <div
                        style={{
                          fontFamily: 'Consolas, ui-monospace, monospace',
                          fontWeight: 700,
                          color: '#b91c1c',
                        }}
                      >
                        {row.sourceNumero}
                      </div>
                      {classeLabel ? (
                        <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>
                          {classeLabel}
                          {sourcePrefixe ? ` · préfixe ${sourcePrefixe}` : ''}
                        </div>
                      ) : sourcePrefixe ? (
                        <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>
                          Préfixe {sourcePrefixe}
                        </div>
                      ) : null}
                      {row.aliasNumeros?.length ? (
                        <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 4 }}>
                          variantes : {row.aliasNumeros.join(', ')}
                        </div>
                      ) : null}
                      {row.nbMouvements != null ? (
                        <div style={{ fontSize: 10, color: '#94a3b8', marginTop: 2 }}>
                          {row.nbMouvements} mouvement(s)
                        </div>
                      ) : null}
                      {row.scenario && SCENARIO_HINTS[row.scenario] ? (
                        <div
                          style={{
                            fontSize: 10,
                            color: '#0369a1',
                            marginTop: 6,
                            lineHeight: 1.35,
                            fontWeight: 600,
                          }}
                        >
                          Cas : {SCENARIO_HINTS[row.scenario]}
                        </div>
                      ) : null}
                      {(rowStatsAn?.nbAn || 0) > 0 ? (
                        <div
                          style={{
                            fontSize: 10,
                            color: '#b45309',
                            marginTop: 4,
                            lineHeight: 1.35,
                            fontWeight: 600,
                          }}
                        >
                          Journal AN : {rowStatsAn.nbAn} mvmt — reclassement direct à
                          l&apos;enregistrement
                          {rowStatsAn.nbAutres > 0
                            ? ` · ${rowStatsAn.nbAutres} autre(s) mouvement(s) hors AN`
                            : ''}
                        </div>
                      ) : null}
                    </td>
                    <td style={S.td}>
                      <ApercuMouvements mouvements={premiersMouvements.get(row.sourceNumero)} />
                    </td>
                    <td style={S.td}>
                      <select
                        value={row.mode}
                        disabled={readOnly || saving}
                        onChange={(e) => updateRow(idx, { mode: e.target.value })}
                        style={S.select}
                      >
                        <option value="transfert" disabled={!peutTransfert}>
                          Transférer — compte du plan ({sourcePrefixe}…)
                        </option>
                        <option value="ajouter">Ajouter au plan PCG</option>
                        <option value="ajouter_puis_transfert" disabled={!peutAjouterPuisTransfert}>
                          Ajouter au plan puis transférer
                        </option>
                      </select>
                    </td>
                    <td style={S.td}>
                      {row.mode === 'transfert' ? (
                        <>
                        <CompteCibleSaisie
                          plan={planComptable}
                          value={row.compteNumero}
                          sourceNumero={row.sourceNumero}
                          disabled={readOnly || saving}
                          requireInPlan
                          onChange={(v) => updateRow(idx, { compteNumero: v })}
                        />
                        </>
                      ) : (
                        <>
                          <input
                            type="text"
                            value={row.compteNumero}
                            disabled={readOnly || saving}
                            onChange={(e) => updateRow(idx, { compteNumero: e.target.value })}
                            onBlur={() => {
                              const n = commitNumeroComptePlanSaisi(row.compteNumero);
                              if (n && n !== row.compteNumero) updateRow(idx, { compteNumero: n });
                            }}
                            placeholder={sourcePrefixe ? `${sourcePrefixe}… — nouveau n°` : '10130000'}
                            style={{
                              ...S.input,
                              fontFamily: 'Consolas, ui-monospace, monospace',
                              fontWeight: 700,
                              borderColor: !ajouterPrefixeOk ? '#fca5a5' : undefined,
                            }}
                          />
                          {sourcePrefixe && !ajouterPrefixeOk ? (
                            <div style={{ fontSize: 10, color: '#b91c1c', marginTop: 4 }}>
                              Le n° de compte doit commencer par {sourcePrefixe}
                            </div>
                          ) : null}
                          <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>
                            {row.mode === 'ajouter_puis_transfert'
                              ? 'N° à créer au plan, puis transfert des écritures vers ce compte'
                              : 'N° du compte à créer dans le plan PCG'}
                          </div>
                        </>
                      )}
                    </td>
                    <td style={S.td}>
                      {row.mode === 'transfert' ? (
                        <span style={{ color: 'var(--nv-muted)' }}>{libelleTransfert || '—'}</span>
                      ) : rowModeEstAjout(row.mode) ? (
                        <>
                          <input
                            type="text"
                            value={row.libelle}
                            disabled={readOnly || saving}
                            onChange={(e) => updateRow(idx, { libelle: e.target.value })}
                            placeholder="Saisir le libellé du nouveau compte"
                            style={{
                              ...S.input,
                              borderColor: !String(row.libelle || '').trim() ? '#fca5a5' : undefined,
                            }}
                          />
                          {!String(row.libelle || '').trim() ? (
                            <div style={{ fontSize: 10, color: '#b91c1c', marginTop: 4 }}>
                              Libellé obligatoire pour ajouter au plan PCG
                            </div>
                          ) : (
                            <div style={{ fontSize: 10, color: '#64748b', marginTop: 4 }}>
                              Intitulé affiché dans le plan, le journal et le grand livre
                            </div>
                          )}
                        </>
                      ) : null}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div style={COMPTA_TOOLBAR}>
        <ComptaButton
          variant="primary"
          disabled={readOnly || saving || !canSave}
          onClick={handleSave}
        >
          {saving
            ? 'Enregistrement…'
            : `Enregistrer · ${rowsValidees.length} ligne(s) validée(s)`}
        </ComptaButton>
        <ComptaButton variant="ghost" onClick={onBack} disabled={saving}>
          Annuler
        </ComptaButton>
      </div>
    </section>
  );
}
