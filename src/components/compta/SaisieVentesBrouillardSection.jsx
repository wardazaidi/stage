import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ComptaButton from './ComptaButton.jsx';
import BrouillardGroupeHeader from './BrouillardGroupeHeader.jsx';
import { formatMontant, round2 } from '../../lib/comptabilite/comptabiliteTypes.js';
import { syncLigneAchatMontants } from '../../lib/comptabilite/comptabiliteEngine.js';
import { commitClientSurLigne, filterClientSuggestions, listClientSuggestions } from '../../lib/comptabilite/clientSaisie.js';
import {
  newLigneVenteVide,
  ensureCompteProduitInPlan,
  validerLigneVentePourBrouillon,
  SAISIE_VENTE_FIELDS,
  saisieVenteLigneFieldFilled,
} from '../../lib/comptabilite/saisieVentes.js';
import { libelleComptePcg, libelleCataloguePcg } from '../../lib/comptabilite/pcgDefaults.js';
import {
  adjacentIndexInOrder,
  brouillardRowIndicesFromDisplayOrder,
  focusSaisieFieldInTable,
  isSaisieAchatMinusKey,
  isSaisieAchatPlusKey,
  nextFieldInOrder,
  partitionBrouillardParValidation,
  resolveBrouillardNavTarget,
  saisieAchatColNavDelta,
  saisieAchatRowNavDelta,
} from '../../lib/comptabilite/saisieAchatsChain.js';

const S = {
  th: {
    textAlign: 'left',
    padding: '8px 10px',
    fontSize: 12,
    fontWeight: 700,
    borderBottom: '2px solid var(--nv-border)',
    whiteSpace: 'nowrap',
  },
  td: { padding: '6px 10px', borderBottom: '1px solid var(--nv-border)', verticalAlign: 'middle' },
  input: {
    width: '100%',
    padding: '6px 8px',
    border: '1px solid var(--nv-border)',
    borderRadius: 6,
    fontSize: 13,
  },
};

const VENTE_ROW_ATTR = 'data-vente-row';
const VENTE_FIELD_ATTR = 'data-vente-field';

export default function SaisieVentesBrouillardSection({
  compta,
  readOnly,
  rows,
  comptesProduit,
  onPatchCompta,
  onUpdateCompta,
  onRequestRemoveRow,
}) {
  const suggestions = listClientSuggestions(compta);
  const tableRef = useRef(null);
  const [focusRowIndex, setFocusRowIndex] = useState(0);
  const [focusField, setFocusField] = useState('date');
  const navRef = useRef({ focusRowIndex: 0, focusField: 'date', compta, orderIndices: [] });

  const ventesPartition = useMemo(() => {
    if (!compta) return { presentes: [], enCours: [] };
    return partitionBrouillardParValidation(rows, (l) =>
      validerLigneVentePourBrouillon(compta, l).ok,
    );
  }, [compta, rows]);

  const ventesGroups = useMemo(
    () =>
      [
        {
          key: 'encours',
          variant: 'encours',
          title: 'Saisie en cours',
          items: ventesPartition.enCours,
        },
        {
          key: 'presentes',
          variant: 'presentes',
          title: 'Lignes déjà présentes',
          items: ventesPartition.presentes,
        },
      ].filter((g) => g.items.length > 0),
    [ventesPartition],
  );

  const ventesNavIndices = useMemo(() => {
    const ids = [];
    for (const g of ventesGroups) {
      for (const l of g.items) ids.push(l.id);
    }
    return brouillardRowIndicesFromDisplayOrder(compta?.saisieVentes, ids);
  }, [ventesGroups, compta?.saisieVentes]);

  useEffect(() => {
    const indices = ventesNavIndices;
    if (!indices.length) {
      setFocusRowIndex(0);
      return;
    }
    if (!indices.includes(focusRowIndex)) {
      setFocusRowIndex(indices[0]);
    }
  }, [ventesNavIndices, focusRowIndex]);

  const rememberCell = useCallback((rowIndex, fieldId) => {
    setFocusRowIndex(rowIndex);
    if (fieldId) setFocusField(fieldId);
  }, []);

  useEffect(() => {
    navRef.current = {
      focusRowIndex,
      focusField,
      compta,
      orderIndices: ventesNavIndices,
    };
  }, [focusRowIndex, focusField, compta, ventesNavIndices]);

  const focusFieldOnRow = useCallback((rowIndex, fieldId) => {
    focusSaisieFieldInTable(tableRef.current, rowIndex, fieldId, {
      rowAttr: VENTE_ROW_ATTR,
      fieldAttr: VENTE_FIELD_ATTR,
    });
  }, []);

  const navigateRow = useCallback(
    (rowIndex, fieldId, delta) => {
      const targetRow = adjacentIndexInOrder(ventesNavIndices, rowIndex, delta);
      if (targetRow == null) return;
      setFocusRowIndex(targetRow);
      setFocusField(fieldId);
      requestAnimationFrame(() => focusFieldOnRow(targetRow, fieldId));
    },
    [ventesNavIndices, focusFieldOnRow],
  );

  const navigateCol = useCallback(
    (rowIndex, fieldId, colDelta) => {
      const nextField = nextFieldInOrder(SAISIE_VENTE_FIELDS, fieldId, colDelta);
      if (!nextField) return;
      setFocusRowIndex(rowIndex);
      setFocusField(nextField);
      requestAnimationFrame(() => focusFieldOnRow(rowIndex, nextField));
    },
    [focusFieldOnRow],
  );

  const addLigne = useCallback(
    (afterRowIndex) => {
      const ligne = newLigneVenteVide(compta.parametres, compta.codesTva);
      const all = [...(compta.saisieVentes || [])];
      if (afterRowIndex != null && afterRowIndex >= 0 && afterRowIndex < all.length) {
        all.splice(afterRowIndex + 1, 0, ligne);
      } else {
        all.push(ligne);
      }
      onUpdateCompta({ ...compta, saisieVentes: all });
      const newIndex = all.findIndex((x) => x.id === ligne.id);
      setFocusRowIndex(newIndex);
      setFocusField('date');
      requestAnimationFrame(() => {
        requestAnimationFrame(() => focusFieldOnRow(newIndex, 'date'));
      });
    },
    [compta, onUpdateCompta, focusFieldOnRow],
  );

  const patchRow = (rowIndex, patch) => {
    const rowsAll = [...(compta.saisieVentes || [])];
    rowsAll[rowIndex] = { ...rowsAll[rowIndex], ...patch };
    onPatchCompta({ ...compta, saisieVentes: rowsAll });
  };

  const commitClient = (rowIndex, raw, extra) => {
    const out = commitClientSurLigne(compta, rowIndex, raw, extra);
    if (!out.ok) return;
    onPatchCompta(out.compta);
  };

  const removeRowAt = useCallback(
    (rowIndex, ligne) => {
      if (!ligne?.id || !onRequestRemoveRow) return;
      onRequestRemoveRow(ligne);
      const remaining = (compta?.saisieVentes || []).length;
      if (remaining === 0) return;
      const focusIdx = Math.min(rowIndex, remaining - 1);
      setFocusRowIndex(focusIdx);
      requestAnimationFrame(() => focusFieldOnRow(focusIdx, 'date'));
    },
    [compta?.saisieVentes, onRequestRemoveRow, focusFieldOnRow],
  );

  useEffect(() => {
    if (readOnly || rows.length === 0) return;
    const handler = (e) => {
      const { focusRowIndex: row, focusField: field, compta: c, orderIndices } = navRef.current;
      const ctx = resolveBrouillardNavTarget({
        tableEl: tableRef.current,
        activeElement: document.activeElement,
        fallbackRow: row,
        fallbackField: field,
        rowAttr: VENTE_ROW_ATTR,
        fieldAttr: VENTE_FIELD_ATTR,
        getLigne: (rowIndex) => (c?.saisieVentes || [])[rowIndex],
        statut: 'brouillard',
        fieldFilledFn: saisieVenteLigneFieldFilled,
      });
      if (!ctx) return;

      const colNav = saisieAchatColNavDelta(e, ctx.fieldId, SAISIE_VENTE_FIELDS);
      if (colNav != null) {
        e.preventDefault();
        e.stopPropagation();
        navigateCol(ctx.rowIndex, ctx.fieldId, colNav);
        return;
      }

      if (isSaisieAchatPlusKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        addLigne(ctx.rowIndex);
        return;
      }

      if (isSaisieAchatMinusKey(e)) {
        e.preventDefault();
        e.stopPropagation();
        const ligne = (c?.saisieVentes || [])[ctx.rowIndex];
        if (ligne?.statut === 'brouillard') removeRowAt(ctx.rowIndex, ligne);
        return;
      }

      const rowNav = saisieAchatRowNavDelta(e, ctx.fieldId, { fieldFilled: ctx.fieldFilled });
      if (rowNav == null) return;
      e.preventDefault();
      e.stopPropagation();
      if (adjacentIndexInOrder(orderIndices, ctx.rowIndex, rowNav) == null) return;
      navigateRow(ctx.rowIndex, ctx.fieldId, rowNav);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [readOnly, rows.length, addLigne, removeRowAt, navigateRow, navigateCol]);

  useEffect(() => {
    if (readOnly || rows.length > 0) return;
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
      addLigne();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [readOnly, rows.length, addLigne]);

  const onCellFocus = (rowIndex, fieldId) => () => rememberCell(rowIndex, fieldId);

  return (
    <div>
      <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12 }}>
        Cliquez une ligne pour la sélectionner. Clavier : <strong>+</strong> / <strong>−</strong>,{' '}
        <strong>↑</strong> / <strong>↓</strong> entre lignes, <strong>←</strong> / <strong>→</strong> entre champs,{' '}
        <strong>Home</strong> / <strong>End</strong>, <strong>P</strong> / <strong>S</strong> si le champ est rempli.
      </p>
      {!readOnly ? (
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginBottom: 10 }}>
          <ComptaButton variant="secondary" onClick={() => addLigne(focusRowIndex)}>
            + Ligne vente
          </ComptaButton>
        </div>
      ) : null}

      <datalist id="vente-produits-list">
        {comptesProduit.map((c) => (
          <option key={c.numero} value={c.numero}>
            {c.libelle}
          </option>
        ))}
      </datalist>

      <div
        ref={tableRef}
        tabIndex={rows.length > 0 && !readOnly ? 0 : -1}
        style={{ overflowX: 'auto', outline: 'none' }}
        aria-label="Grille brouillard ventes"
        onFocus={() => {
          if (Number.isFinite(focusRowIndex)) {
            rememberCell(focusRowIndex, focusField);
          }
        }}
      >
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1100 }}>
          <thead>
            <tr>
              <th style={S.th}>Date</th>
              <th style={S.th}>Client</th>
              <th style={S.th}>Cpt aux.</th>
              <th style={S.th}>N° facture</th>
              <th style={S.th}>TTC</th>
              <th style={S.th}>Code TVA</th>
              <th style={S.th}>Produit</th>
              <th style={S.th}>Libellé écriture</th>
              <th style={S.th} />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={9} style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)' }}>
                  Aucune ligne vente — touche <strong>+</strong> ou « + Ligne vente »
                </td>
              </tr>
            ) : (
              ventesGroups.map((group) => (
                <Fragment key={group.key}>
                  <BrouillardGroupeHeader
                    titre={group.title}
                    count={group.items.length}
                    variant={group.variant}
                  />
                  {group.items.map((l) => {
                    const i = (compta.saisieVentes || []).findIndex((x) => x.id === l.id);
                    if (i < 0) return null;
                    const sectionVariant = group.variant;
                    const tvaRow = (compta.codesTva || []).find((t) => t.id === l.codeTvaId);
                    const ligneMontants = syncLigneAchatMontants(l, compta.codesTva);
                    const ttc = round2(ligneMontants.ttc);
                    const ht = round2(ligneMontants.ht);
                    const filteredClients = filterClientSuggestions(suggestions, l.client, 12);
                    const rowActive = i === focusRowIndex;
                    return (
                      <tr
                        key={l.id}
                        data-vente-id={l.id}
                        aria-selected={rowActive}
                        style={{
                          background: rowActive
                            ? '#eff6ff'
                            : sectionVariant === 'presentes'
                              ? '#f8fdf9'
                              : '#fffdf7',
                          boxShadow: rowActive
                            ? 'inset 3px 0 0 #2563eb'
                            : sectionVariant === 'presentes'
                              ? 'inset 3px 0 0 #22c55e'
                              : 'inset 3px 0 0 #f59e0b',
                        }}
                        onMouseDown={(e) => {
                          if (readOnly) return;
                          if (e.target.closest('input,select,textarea,button,a,label')) return;
                          const field = focusField || 'date';
                          rememberCell(i, field);
                          requestAnimationFrame(() => focusFieldOnRow(i, field));
                        }}
                      >
                        <td style={S.td}>
                          <input
                            type="date"
                            style={S.input}
                            disabled={readOnly}
                            data-vente-row={i}
                            data-vente-field="date"
                            value={String(l.dateFacture || '').slice(0, 10)}
                            onFocus={onCellFocus(i, 'date')}
                            onChange={(e) => patchRow(i, { dateFacture: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            list={`clients-list-${l.id}`}
                            data-vente-row={i}
                            data-vente-field="client"
                            value={l.client || ''}
                            onFocus={onCellFocus(i, 'client')}
                            onChange={(e) => patchRow(i, { client: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitClient(i, e.target.value, {
                                  codeTvaId: l.codeTvaId,
                                  compteProduit: l.compteProduit,
                                });
                              }
                            }}
                          />
                          <datalist id={`clients-list-${l.id}`}>
                            {filteredClients.map((s) => (
                              <option key={`${s.norm}-${s.numero}`} value={s.libelle} />
                            ))}
                          </datalist>
                        </td>
                        <td style={S.td}>
                          <code>{l.compteClientAux || '—'}</code>
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            data-vente-row={i}
                            data-vente-field="numeroFacture"
                            value={l.numeroFacture || ''}
                            onFocus={onCellFocus(i, 'numeroFacture')}
                            onChange={(e) => patchRow(i, { numeroFacture: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            data-vente-row={i}
                            data-vente-field="ttc"
                            value={l.ttc ?? ''}
                            onFocus={onCellFocus(i, 'ttc')}
                            onChange={(e) => {
                              const draft = JSON.parse(JSON.stringify(compta));
                              const rowsAll = [...(draft.saisieVentes || [])];
                              rowsAll[i] = syncLigneAchatMontants(
                                { ...l, ttc: e.target.value },
                                draft.codesTva,
                              );
                              onPatchCompta({ ...draft, saisieVentes: rowsAll });
                            }}
                          />
                          {ttc > 0 && tvaRow ? (
                            <div style={{ fontSize: 11, color: 'var(--nv-muted)' }}>
                              HT {formatMontant(ht)}
                            </div>
                          ) : null}
                        </td>
                        <td style={S.td}>
                          <select
                            style={S.input}
                            disabled={readOnly}
                            data-vente-row={i}
                            data-vente-field="codeTva"
                            value={l.codeTvaId || ''}
                            onFocus={onCellFocus(i, 'codeTva')}
                            onChange={(e) => {
                              const draft = JSON.parse(JSON.stringify(compta));
                              const rowsAll = [...(draft.saisieVentes || [])];
                              rowsAll[i] = syncLigneAchatMontants(
                                { ...l, codeTvaId: e.target.value || null },
                                draft.codesTva,
                              );
                              onPatchCompta({ ...draft, saisieVentes: rowsAll });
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
                            style={{ ...S.input, fontFamily: 'monospace' }}
                            disabled={readOnly}
                            list="vente-produits-list"
                            data-vente-row={i}
                            data-vente-field="compteProduit"
                            value={l.compteProduit || ''}
                            placeholder="707000…"
                            onFocus={onCellFocus(i, 'compteProduit')}
                            onChange={(e) => patchRow(i, { compteProduit: e.target.value })}
                            onBlur={() => {
                              const cp = String(l.compteProduit || '').trim();
                              if (!cp.startsWith('7')) return;
                              const draft = JSON.parse(JSON.stringify(compta));
                              const r = ensureCompteProduitInPlan(draft, cp, l.client ? `Vente ${l.client}` : '');
                              if (r.ok) {
                                const rowsAll = [...(draft.saisieVentes || [])];
                                rowsAll[i] = { ...rowsAll[i], compteProduit: r.compte.numero };
                                onPatchCompta({ ...draft, saisieVentes: rowsAll });
                              }
                            }}
                          />
                          <div style={{ fontSize: 10, color: 'var(--nv-muted)' }}>
                            {libelleComptePcg(compta.planComptable, l.compteProduit) ||
                              libelleCataloguePcg(l.compteProduit) ||
                              ''}
                          </div>
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            data-vente-row={i}
                            data-vente-field="libelle"
                            value={l.libelle || ''}
                            onFocus={onCellFocus(i, 'libelle')}
                            onChange={(e) => patchRow(i, { libelle: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          {!readOnly ? (
                            <ComptaButton variant="ghost" size="sm" onClick={() => removeRowAt(i, l)}>
                              Suppr.
                            </ComptaButton>
                          ) : null}
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
