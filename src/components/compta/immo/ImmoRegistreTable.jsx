import { useMemo } from 'react';
import { vncFiche } from '../../../lib/comptabilite/saisieImmobilisations.js';
import { formatMontant } from '../../../lib/comptabilite/comptabiliteTypes.js';
import { immoS } from './immoUiStyles.js';

export default function ImmoRegistreTable({ rows, selectedId, onSelect, readOnly }) {
  const lignes = useMemo(
    () =>
      rows.map((f) => {
        const brut = parseFloat(String(f.valeurOrigine || '0').replace(',', '.')) || 0;
        return { f, brut, vnc: vncFiche(f) };
      }),
    [rows],
  );

  if (lignes.length === 0) {
    return (
      <p style={{ fontSize: 13, color: 'var(--nv-muted)', padding: 16, textAlign: 'center', margin: 0 }}>
        Aucune immobilisation — créez une fiche pour commencer.
      </p>
    );
  }

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 280 }}>
        <thead>
          <tr>
            <th style={immoS.th}>Libellé</th>
            <th style={{ ...immoS.th, textAlign: 'right' }}>Brut</th>
            <th style={{ ...immoS.th, textAlign: 'right' }}>VNC</th>
          </tr>
        </thead>
        <tbody>
          {lignes.map(({ f, brut, vnc }) => {
            const selected = f.id === selectedId;
            return (
              <tr
                key={f.id}
                onClick={() => onSelect?.(f.id)}
                style={{
                  cursor: readOnly ? 'default' : 'pointer',
                  background: selected ? '#ecfdf5' : undefined,
                }}
                title="Cliquer pour ouvrir la fiche"
              >
                <td style={{ ...immoS.td, fontWeight: selected ? 700 : 400, maxWidth: 160 }}>
                  <span
                    style={{
                      display: 'block',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {f.libelle || 'Sans libellé'}
                  </span>
                  <span style={{ fontSize: 10, color: 'var(--nv-muted)' }}>{f.compteImmo || '—'}</span>
                </td>
                <td style={{ ...immoS.td, textAlign: 'right', fontSize: 12 }}>{formatMontant(brut)}</td>
                <td style={{ ...immoS.td, textAlign: 'right', fontSize: 12, fontWeight: 600 }}>
                  {formatMontant(vnc)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
