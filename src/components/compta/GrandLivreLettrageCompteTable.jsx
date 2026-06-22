import { formatMontant } from '../../lib/comptabilite/comptabiliteTypes.js';
import {
  formatSoldeCumuleLettrage,
  ligneLettrageKey,
} from '../../lib/comptabilite/lettrageAutomatique.js';
import {
  fondLigneGroupeLettrage,
  styleCelluleCodeLettrage,
} from '../../lib/comptabilite/lettrageAffichage.js';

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

function formatDateFr(ymd) {
  const s = String(ymd || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s || '—';
  const [y, m, d] = s.split('-');
  return `${d}/${m}/${y}`;
}

/**
 * Grand livre d’un compte (lettrage) : solde cumulé + LET actuel / proposé.
 */
export default function GrandLivreLettrageCompteTable({
  compte,
  assignmentsProposes = null,
  showProposition = false,
}) {
  if (!compte) return null;

  const proposeMap = assignmentsProposes instanceof Map ? assignmentsProposes : null;

  return (
    <div
      style={{
        border: '1px solid var(--nv-border)',
        borderRadius: 8,
        overflow: 'hidden',
        background: '#fff',
      }}
    >
      <div
        style={{
          padding: '10px 12px',
          borderBottom: '1px solid #e2e8f0',
          background: '#fffbeb',
          borderLeft: '4px solid #f59e0b',
        }}
      >
        <div style={{ fontSize: 12, color: '#92400e', fontWeight: 600, marginBottom: 4 }}>
          Classe {compte.classe || '4'}
        </div>
        <div style={{ fontFamily: 'Consolas, ui-monospace, monospace', fontWeight: 800, fontSize: 15 }}>
          {compte.compteNumero}
        </div>
        <div style={{ fontSize: 13, color: 'var(--nv-muted)', marginTop: 2 }}>
          {compte.compteLibelle || '—'}
        </div>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
          <thead>
            <tr>
              <th style={TH}>Date</th>
              <th style={TH}>Jnl</th>
              <th style={TH}>Pièce</th>
              <th style={TH}>Libellé mouvement</th>
              <th style={{ ...TH, textAlign: 'right' }}>Débit</th>
              <th style={{ ...TH, textAlign: 'right' }}>Crédit</th>
              <th style={{ ...TH, textAlign: 'center' }}>LET actuel</th>
              {showProposition ? (
                <th style={{ ...TH, textAlign: 'center', background: '#ecfdf5' }}>LET proposé</th>
              ) : null}
              <th style={{ ...TH, textAlign: 'right' }}>Solde cumulé</th>
            </tr>
          </thead>
          <tbody>
            {(compte.mouvements || []).map((m, idx) => {
              const key = ligneLettrageKey(m.ecritureId, m.ligneIndex);
              const letActuel = String(m.lettrage || '').trim() || '—';
              const letPropose = proposeMap?.has(key) ? proposeMap.get(key) : null;
              const modifie =
                showProposition && letPropose != null && letPropose !== (m.lettrage || null);
              const codeGroupe =
                (modifie ? letPropose : null) || (letActuel !== '—' ? letActuel : null);
              const zebra = idx % 2 ? '#f8fafc' : '#fff';
              return (
                <tr
                  key={key}
                  style={fondLigneGroupeLettrage(codeGroupe, zebra)}
                >
                  <td style={{ ...TD, fontFamily: 'monospace' }}>{formatDateFr(m.date)}</td>
                  <td style={TD}>{m.journalCode}</td>
                  <td style={{ ...TD, fontFamily: 'monospace' }}>{m.piece || '—'}</td>
                  <td style={TD}>{m.libelleLigne || '—'}</td>
                  <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>
                    {m.debit > 0 ? formatMontant(m.debit) : ''}
                  </td>
                  <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>
                    {m.credit > 0 ? formatMontant(m.credit) : ''}
                  </td>
                  <td style={{ ...TD, textAlign: 'center', ...styleCelluleCodeLettrage(letActuel !== '—' ? letActuel : null) }}>
                    {letActuel}
                  </td>
                  {showProposition ? (
                    <td
                      style={{
                        ...TD,
                        textAlign: 'center',
                        ...styleCelluleCodeLettrage(
                          letPropose || (letActuel !== '—' ? letActuel : null),
                        ),
                      }}
                    >
                      {letPropose || '—'}
                    </td>
                  ) : null}
                  <td
                    style={{
                      ...TD,
                      textAlign: 'right',
                      fontFamily: 'monospace',
                      fontWeight: m.soldeCumule !== 0 ? 600 : 400,
                      color:
                        (m.soldeCumule || 0) > 0
                          ? '#0f172a'
                          : (m.soldeCumule || 0) < 0
                            ? '#b45309'
                            : '#64748b',
                    }}
                  >
                    {formatSoldeCumuleLettrage(m.soldeCumule)}
                  </td>
                </tr>
              );
            })}
            <tr style={{ fontWeight: 700, background: '#f1f5f9' }}>
              <td colSpan={4} style={{ ...TD, fontWeight: 700 }}>
                Solde compte
              </td>
              <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(compte.totalDebit)}
              </td>
              <td style={{ ...TD, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(compte.totalCredit)}
              </td>
              <td style={TD} />
              {showProposition ? <td style={TD} /> : null}
              <td
                style={{
                  ...TD,
                  textAlign: 'right',
                  fontFamily: 'monospace',
                  fontWeight: 800,
                }}
              >
                {formatSoldeCumuleLettrage(compte.solde)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
