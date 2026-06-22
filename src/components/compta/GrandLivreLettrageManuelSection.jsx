import { useMemo, useRef } from 'react';
import { formatMontant } from '../../lib/comptabilite/comptabiliteTypes.js';
import { formatSoldeCumuleLettrage } from '../../lib/comptabilite/lettrageAutomatique.js';
import {
  fondLigneGroupeLettrage,
  styleCelluleCodeLettrage,
} from '../../lib/comptabilite/lettrageAffichage.js';
import { useLettrageManuelCompte } from '../../hooks/useLettrageManuelCompte.js';
import ComptaButton from './ComptaButton.jsx';

const BAL = {
  frameBorder: '1px solid #e2e8f0',
  line: '1px solid #e2e8f0',
  sep: '2px solid #e2e8f0',
  headBg: '#f8fafc',
  headFg: 'var(--nv-text)',
  text: 'var(--nv-text)',
  muted: 'var(--nv-muted)',
  num: {
    textAlign: 'right',
    fontFamily: 'Consolas, ui-monospace, monospace',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    color: 'var(--nv-text)',
  },
  center: { textAlign: 'center' },
  left: { textAlign: 'left' },
};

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

function balTdCenter(extra = {}, borderRight = true) {
  return balTd({ ...BAL.center, ...extra }, borderRight);
}

function formatDateFr(ymd) {
  const s = String(ymd || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Grand livre avec lettrage manuel intégré (comptes classe 4 lettrables).
 */
export default function GrandLivreLettrageManuelSection({
  compteGl,
  readOnly = false,
  onApplyCompta,
  compta,
  selectedEcritureId = null,
  onSelectEcritureId,
}) {
  const ligneRowRefs = useRef(new Map());
  const compteNumero = compteGl?.compteNumero;

  const lettrage = useLettrageManuelCompte({
    compta,
    compteNumero,
    readOnly,
    onApplyCompta,
    enabled: Boolean(compteNumero),
  });

  const rowsGl = useMemo(
    () => lettrage.lignesGrandLivre(compteGl?.mouvements),
    [lettrage, compteGl?.mouvements],
  );

  if (!compteGl) return null;

  return (
    <div id="gl-lettrage-manuel">
      {!readOnly ? (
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
              marginBottom: lettrage.codesLetCompte.length ? 10 : 0,
            }}
          >
            <strong style={{ fontSize: 13, color: '#3730a3' }}>Lettrage manuel</strong>
            <span style={{ fontSize: 12, color: '#4f46e5' }}>
              {lettrage.selectedCount} ligne(s) sélectionnée(s) · ↑↓ ligne ·{' '}
              <strong>+</strong> / <strong>Entrée</strong> lettrer · <strong>−</strong> délettrer ·
              double-clic lettrer
            </span>
            <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
              <span style={{ fontWeight: 600, color: '#4338ca' }}>Code LET</span>
              <input
                ref={lettrage.codeLetInputRef}
                type="text"
                data-lettrage-code-let="1"
                value={lettrage.codeLetSaisi}
                onChange={(e) =>
                  lettrage.setCodeLetSaisi(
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
              disabled={
                !lettrage.selectedCount ||
                !lettrage.normalizeCodeLettrageManuel(lettrage.codeLetSaisi)
              }
              onClick={() => lettrage.executerLettrageManuel()}
            >
              Lettrer la sélection
            </ComptaButton>
            <ComptaButton
              variant="secondary"
              size="sm"
              disabled={!lettrage.selectedCount}
              onClick={lettrage.nouveauCodeEtLettrer}
            >
              Nouveau code + lettrer
            </ComptaButton>
            <ComptaButton
              variant="ghost"
              size="sm"
              disabled={!lettrage.selectedCount}
              onClick={() => lettrage.executerLettrageManuel({ effacer: true })}
            >
              Retirer LET
            </ComptaButton>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13,
                marginLeft: 'auto',
              }}
            >
              <input
                type="checkbox"
                checked={lettrage.nonLettreSeulement}
                onChange={(e) => lettrage.setNonLettreSeulement(e.target.checked)}
              />
              Non lettrées seulement
            </label>
          </div>
          {lettrage.codesLetCompte.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <span style={{ fontSize: 11, fontWeight: 600, color: '#6366f1' }}>
                Codes sur ce compte :
              </span>
              {lettrage.codesLetCompte.map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() =>
                    lettrage.setCodeLetSaisi(lettrage.normalizeCodeLettrageManuel(code) || code)
                  }
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    fontFamily: 'monospace',
                    padding: '4px 8px',
                    borderRadius: 6,
                    background: lettrage.codeLetSaisi === code ? '#4f46e5' : '#e0e7ff',
                    color: lettrage.codeLetSaisi === code ? '#fff' : '#3730a3',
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
              minWidth: 820,
              margin: 0,
            }}
          >
            <thead>
              <tr>
                {!readOnly ? (
                  <th style={balThCenter({ width: 36 })}>
                    <input
                      type="checkbox"
                      checked={lettrage.allLignesSelected}
                      onChange={lettrage.toggleToutesLignes}
                      aria-label="Sélectionner toutes les lignes"
                    />
                  </th>
                ) : null}
                <th style={balThCenter({ width: 92 })}>Date</th>
                <th style={balThCenter({ width: 48 })}>Jnl</th>
                <th style={balThCenter({ width: 88 })}>Pièce</th>
                <th style={balTh({ ...BAL.left })}>Libellé mouvement</th>
                <th style={balTh({ ...BAL.num })}>Débit</th>
                <th style={balTh({ ...BAL.num })}>Crédit</th>
                <th style={balTh({ ...BAL.center })}>LET</th>
                <th style={balTh({ ...BAL.num }, false)}>Solde cumulé</th>
              </tr>
            </thead>
            <tbody>
              {rowsGl.length === 0 ? (
                <tr>
                  <td
                    colSpan={readOnly ? 8 : 9}
                    style={{ ...balTd({ ...BAL.left }), textAlign: 'center', color: BAL.muted }}
                  >
                    {lettrage.nonLettreSeulement
                      ? 'Toutes les lignes de ce compte sont lettrées.'
                      : 'Aucun mouvement.'}
                  </td>
                </tr>
              ) : (
                rowsGl.map((r, idx) => {
                  const isFocus = idx === lettrage.ligneFocusIdx;
                  const isSelected = lettrage.selectedKeys.has(r.key);
                  const ecritureSelectionnee =
                    Boolean(r.ecritureId && selectedEcritureId === r.ecritureId);
                  const zebra = idx % 2 === 0 ? '#fff' : '#f8fafc';
                  const toggleEcritureSelection = () => {
                    if (readOnly || !r.ecritureId || !onSelectEcritureId) return;
                    onSelectEcritureId(r.ecritureId);
                  };
                  return (
                    <tr
                      key={r.key}
                      ref={(el) => {
                        if (el) ligneRowRefs.current.set(idx, el);
                        else ligneRowRefs.current.delete(idx);
                      }}
                      onClick={() => {
                        lettrage.setLigneFocusIdx(idx);
                        toggleEcritureSelection();
                      }}
                      onDoubleClick={
                        readOnly
                          ? undefined
                          : (e) => {
                              e.preventDefault();
                              lettrage.setLigneFocusIdx(idx);
                              lettrage.lettreLigneAuClavier(r.key, false);
                            }
                      }
                      title={
                        readOnly
                          ? undefined
                          : 'Cliquer pour sélectionner l’écriture (dupliquer / extourner) · double-clic : lettrer'
                      }
                      style={{
                        ...fondLigneGroupeLettrage(r.lettrage, zebra),
                        cursor: readOnly ? undefined : 'pointer',
                        ...(ecritureSelectionnee
                          ? {
                              boxShadow: 'inset 0 0 0 2px var(--nv-accent, #0d9488)',
                              background: '#ecfdf5',
                            }
                          : isFocus
                            ? { boxShadow: 'inset 0 0 0 2px #4338ca', background: '#eef2ff' }
                            : {}),
                        ...(isSelected
                          ? { outline: '2px solid #6366f1', outlineOffset: -2 }
                          : {}),
                      }}
                    >
                      {!readOnly ? (
                        <td style={balTdCenter()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => lettrage.toggleLigneSelection(r.key)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`Sélectionner ${r.piece || r.date}`}
                          />
                        </td>
                      ) : null}
                      <td style={balTdCenter({ fontFamily: BAL.num.fontFamily })}>
                        {formatDateFr(r.date)}
                      </td>
                      <td style={balTdCenter()}>{r.journalCode}</td>
                      <td style={balTdCenter({ fontFamily: BAL.num.fontFamily })}>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectEcritureId?.(r.ecritureId);
                          }}
                          title="Sélectionner l’écriture (dupliquer / extourner)"
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: 0,
                            font: 'inherit',
                            fontFamily: BAL.num.fontFamily,
                            color:
                              selectedEcritureId === r.ecritureId
                                ? 'var(--nv-accent, #0d9488)'
                                : 'var(--nv-accent)',
                            cursor: 'pointer',
                            textDecoration: 'underline',
                            fontWeight: selectedEcritureId === r.ecritureId ? 700 : 400,
                          }}
                        >
                          {r.piece || '—'}
                        </button>
                      </td>
                      <td style={balTd({ ...BAL.left })}>
                        {r.libelleLigne || r.libelle || r.tiersLibelle || '—'}
                      </td>
                      <td style={balTdNum()}>
                        {r.debit > 0 ? formatMontant(r.debit) : ''}
                      </td>
                      <td style={balTdNum()}>
                        {r.credit > 0 ? formatMontant(r.credit) : ''}
                      </td>
                      <td
                        style={balTdCenter({
                          ...styleCelluleCodeLettrage(r.lettrage),
                        })}
                      >
                        {r.lettrage || ''}
                      </td>
                      <td
                        style={balTdNum(
                          {
                            fontWeight: r.soldeCumule !== 0 ? 600 : 400,
                            color:
                              (r.soldeCumule || 0) > 0
                                ? BAL.text
                                : (r.soldeCumule || 0) < 0
                                  ? '#b45309'
                                  : BAL.muted,
                          },
                          false,
                        )}
                      >
                        {formatSoldeCumuleLettrage(r.soldeCumule)}
                      </td>
                    </tr>
                  );
                })
              )}
              <tr style={{ fontWeight: 700, background: '#f8fafc', color: BAL.text }}>
                <td
                  colSpan={readOnly ? 4 : 5}
                  style={balTd({ ...BAL.left, fontWeight: 700, borderTop: BAL.sep })}
                >
                  Solde compte
                </td>
                <td style={balTdNum({ fontWeight: 700, borderTop: BAL.sep })}>
                  {formatMontant(compteGl.totalDebit)}
                </td>
                <td style={balTdNum({ fontWeight: 700, borderTop: BAL.sep })}>
                  {formatMontant(compteGl.totalCredit)}
                </td>
                <td style={balTdCenter({ borderTop: BAL.sep })} />
                <td
                  style={balTdNum({ fontWeight: 700, borderTop: BAL.sep }, false)}
                >
                  {formatSoldeCumuleLettrage(compteGl.solde)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
