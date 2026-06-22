/**
 * Tableau mensuel — libellés en 1ʳᵉ colonne, 12 mois avec cases à cocher.
 */
import { useMemo } from 'react';
import {
  formatEcheanceLabel,
  getItemDoneForMonth,
  isItemDueInMonth,
  MONTH_SHORT_FR,
} from '../lib/etatAvancementEcheances';
import {
  hubTable,
  hubTableScroll,
  hubTableTd,
  hubTableTh,
} from '../theme/hubDataTableStyles';

function normalizeSearch(str) {
  return String(str || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export default function EtatAvancementMonthTable({
  items,
  sectionState,
  monthKeys,
  disabled,
  accent,
  filter,
  onToggleCell,
  onToggleColumn,
  onRemoveCustom,
}) {
  const filtered = useMemo(() => {
    const q = normalizeSearch(filter);
    if (!q) return items;
    return items.filter((it) => normalizeSearch(it.label).includes(q));
  }, [items, filter]);

  const columnDone = useMemo(() => {
    const map = {};
    for (const mk of monthKeys) {
      const dueRows = filtered.filter((it) => isItemDueInMonth(it, mk));
      if (!dueRows.length) {
        map[mk] = { all: false, some: false, none: true };
        continue;
      }
      const doneCount = dueRows.filter((it) => getItemDoneForMonth(sectionState, it.id, mk)).length;
      map[mk] = {
        all: doneCount === dueRows.length,
        some: doneCount > 0 && doneCount < dueRows.length,
        none: doneCount === 0,
      };
    }
    return map;
  }, [filtered, monthKeys, sectionState]);

  if (!filtered.length) {
    return (
      <p style={{ margin: 0, fontSize: 13, color: '#64748b', fontStyle: 'italic' }}>
        Aucune ligne à afficher.
      </p>
    );
  }

  return (
    <div style={{ ...hubTableScroll, marginTop: 4 }}>
      <table
        style={{
          ...hubTable,
          minWidth: 280 + monthKeys.length * 52,
        }}
      >
        <thead>
          <tr>
            <th
              style={{
                ...hubTableTh,
                position: 'sticky',
                left: 0,
                zIndex: 3,
                minWidth: 280,
                maxWidth: 420,
                background: '#f1f5f9',
              }}
            >
              Libellé
            </th>
            {monthKeys.map((mk, idx) => {
              const col = columnDone[mk] || { all: false, some: false };
              return (
                <th
                  key={mk}
                  style={{
                    ...hubTableTh,
                    textAlign: 'center',
                    minWidth: 48,
                    padding: '8px 4px',
                    verticalAlign: 'bottom',
                  }}
                  title={`Cocher / décocher la colonne ${MONTH_SHORT_FR[idx]}`}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                    <span>{MONTH_SHORT_FR[idx]}</span>
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={col.all}
                      ref={(el) => {
                        if (el) el.indeterminate = col.some && !col.all;
                      }}
                      onChange={(e) => onToggleColumn(mk, e.target.checked)}
                      style={{ width: 16, height: 16, accentColor: accent, cursor: disabled ? 'default' : 'pointer' }}
                      aria-label={`Tout cocher ${MONTH_SHORT_FR[idx]}`}
                    />
                  </div>
                </th>
              );
            })}
            <th style={{ ...hubTableTh, width: 40 }} aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {filtered.map((it) => (
            <tr key={it.id}>
              <td
                style={{
                  ...hubTableTd,
                  position: 'sticky',
                  left: 0,
                  zIndex: 2,
                  background: '#fff',
                  minWidth: 280,
                  maxWidth: 420,
                  boxShadow: '2px 0 6px -4px rgba(15,23,42,.12)',
                }}
              >
                <span
                  style={{
                    display: 'inline-block',
                    fontSize: 10,
                    fontWeight: 800,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    padding: '2px 7px',
                    borderRadius: 6,
                    marginBottom: 4,
                    background: `${accent}18`,
                    color: accent,
                  }}
                >
                  {formatEcheanceLabel(it.echeance)}
                </span>
                <span style={{ display: 'block', fontSize: 13, lineHeight: 1.4, color: '#334155' }}>
                  {it.label}
                </span>
              </td>
              {monthKeys.map((mk) => {
                const due = isItemDueInMonth(it, mk);
                const checked = getItemDoneForMonth(sectionState, it.id, mk);
                return (
                  <td
                    key={mk}
                    style={{
                      ...hubTableTd,
                      textAlign: 'center',
                      verticalAlign: 'middle',
                      background: !due
                        ? '#f8fafc'
                        : checked
                          ? `${accent}14`
                          : '#fffbeb',
                      opacity: due ? 1 : 0.45,
                    }}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled || !due}
                      checked={checked}
                      onChange={() => onToggleCell(it.id, mk)}
                      style={{
                        width: 17,
                        height: 17,
                        accentColor: accent,
                        cursor: disabled || !due ? 'default' : 'pointer',
                      }}
                      title={due ? undefined : 'Hors échéance ce mois'}
                      aria-label={`${it.label} — ${mk}`}
                    />
                  </td>
                );
              })}
              <td style={{ ...hubTableTd, textAlign: 'center', verticalAlign: 'middle' }}>
                {it.removable && onRemoveCustom && !disabled ? (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    title="Supprimer cette ligne"
                    style={{ padding: '2px 8px', color: '#64748b' }}
                    onClick={() => onRemoveCustom(it.id)}
                  >
                    ×
                  </button>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
