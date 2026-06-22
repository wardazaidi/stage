import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import ComptaButton from './ComptaButton.jsx';
import BrouillardGroupeHeader from './BrouillardGroupeHeader.jsx';
import { formatMontant } from '../../lib/comptabilite/comptabiliteTypes.js';
import {
  appliquerContrepartieBanque,
  compteBanqueTresorerie,
  ecritureDraftEquilibree,
  ecritureTresoreriePrette,
  JOURNAL_SAISIE_MANUELLE,
  mettreAJourSaisieEcritureManuelle,
  recalcEcritureDraft,
  splitLignesTresorerie,
  supprimerSaisieEcritureManuelle,
} from '../../lib/comptabilite/saisieEcritureManuelle.js';
import { parseMontantSaisie, partitionBrouillardParValidation } from '../../lib/comptabilite/saisieAchatsChain.js';
import { todayYmdLocal } from '../../lib/comptabilite/saisieDateFr.js';
import { inverserEcritureDraft } from '../../lib/comptabilite/ecritureCopie.js';
import { toast } from '../../lib/toastService.js';

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  border: '1px solid var(--nv-border)',
  borderRadius: 6,
  fontSize: 13,
};

const thStyle = {
  textAlign: 'left',
  padding: '8px 10px',
  fontSize: 12,
  fontWeight: 700,
  borderBottom: '2px solid var(--nv-border)',
};

const tdStyle = {
  padding: '6px 10px',
  borderBottom: '1px solid var(--nv-border)',
  verticalAlign: 'middle',
};

function montantAffiche(v) {
  if (v === '' || v == null) return '';
  if (v === 0) return '';
  return String(v).replace('.', ',');
}

export default function SaisieEcritureManuellePanel({
  compta,
  readOnly,
  journalCodes,
  rows,
  onPatchCompta,
  onAdd,
  tresorerie = false,
}) {
  const compteBanque = compteBanqueTresorerie(compta);
  const [focusedSaisieId, setFocusedSaisieId] = useState(null);

  const patchSaisie = (saisieId, patch) => {
    const r = mettreAJourSaisieEcritureManuelle(compta, saisieId, patch);
    if (r.ok) onPatchCompta(r.compta);
  };

  const removeSaisie = (saisieId) => {
    const r = supprimerSaisieEcritureManuelle(compta, saisieId);
    if (r.ok) onPatchCompta(r.compta);
  };

  const ecrituresPartition = useMemo(
    () =>
      partitionBrouillardParValidation(rows, (s) => {
        const ec = s.ecriture || {};
        return tresorerie
          ? ecritureTresoreriePrette(ec, compta)
          : ecritureDraftEquilibree(recalcEcritureDraft(ec));
      }),
    [rows, compta, tresorerie],
  );

  const ecrituresGroups = useMemo(
    () =>
      [
        {
          key: 'encours',
          variant: 'encours',
          title: 'Saisie en cours',
          items: ecrituresPartition.enCours,
        },
        {
          key: 'presentes',
          variant: 'presentes',
          title: 'Écritures déjà présentes (équilibrées)',
          items: ecrituresPartition.presentes,
        },
      ].filter((g) => g.items.length > 0),
    [ecrituresPartition],
  );

  const inverserSaisie = useCallback(
    (saisieId) => {
      const row = rows.find((s) => s.id === saisieId);
      if (!row?.ecriture) return;
      const ecInv = inverserEcritureDraft(row.ecriture, compta);
      patchSaisie(saisieId, { ecriture: ecInv });
      toast.success('Écriture inversée (débit ↔ crédit).');
    },
    [rows, compta, patchSaisie],
  );

  useEffect(() => {
    if (readOnly || rows.length === 0) return;
    const handler = (e) => {
      if (e.key !== 'i' && e.key !== 'I') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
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
      const targetId =
        focusedSaisieId ||
        ecrituresPartition.presentes[0]?.id ||
        ecrituresPartition.enCours[0]?.id;
      if (!targetId) return;
      e.preventDefault();
      inverserSaisie(targetId);
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [readOnly, rows.length, focusedSaisieId, ecrituresPartition, inverserSaisie]);

  const renderSaisieOd = (s, sectionVariant) => {
    const ec = recalcEcritureDraft(s.ecriture || {});
    const ok = ecritureDraftEquilibree(ec);
    const borderAccent =
      sectionVariant === 'presentes' ? '3px solid #22c55e' : '3px solid #f59e0b';

    const updateLigne = (lineIndex, field, raw) => {
      const lignes = [...(ec.lignes || [])];
      const ln = { ...(lignes[lineIndex] || {}) };
      if (field === 'debit' || field === 'credit') {
        ln[field] = raw === '' ? 0 : parseMontantSaisie(raw);
      } else {
        ln[field] = raw;
      }
      lignes[lineIndex] = ln;
      patchSaisie(s.id, { ecriture: { ...ec, lignes } });
    };

    const addLigne = () => {
      const lignes = [...(ec.lignes || []), { compteNumero: '', libelle: '', debit: 0, credit: 0 }];
      patchSaisie(s.id, { ecriture: { ...ec, lignes } });
    };

    const removeLigne = (lineIndex) => {
      const lignes = (ec.lignes || []).filter((_, i) => i !== lineIndex);
      if (lignes.length < 2) return;
      patchSaisie(s.id, { ecriture: { ...ec, lignes } });
    };

    const carteFocus = focusedSaisieId === s.id;
    return (
      <div
        key={s.id}
        onMouseDown={() => setFocusedSaisieId(s.id)}
        style={{
          border: '1px solid var(--nv-border)',
          borderLeft: borderAccent,
          borderRadius: 8,
          padding: 12,
          marginBottom: 14,
          background: sectionVariant === 'presentes' ? '#f8fdf9' : '#fffdf7',
          ...(carteFocus ? { boxShadow: '0 0 0 2px var(--nv-accent, #0d9488)' } : {}),
        }}
      >
        {renderEnteteCarte(
          s,
          ec,
          ok,
          sectionVariant,
          readOnly ? null : () => removeSaisie(s.id),
          readOnly ? null : () => inverserSaisie(s.id),
        )}
        {renderChampsEntete(s.id, ec, readOnly, patchSaisie)}
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={thStyle}>Compte</th>
              <th style={thStyle}>Libellé</th>
              <th style={thStyle}>Débit</th>
              <th style={thStyle}>Crédit</th>
              {!readOnly ? <th style={thStyle} /> : null}
            </tr>
          </thead>
          <tbody>
            {(ec.lignes || []).map((ln, li) => (
              <tr key={`${s.id}-ln-${li}`}>
                <td style={tdStyle}>
                  <input
                    style={{ ...inputStyle, fontFamily: 'monospace' }}
                    disabled={readOnly}
                    value={ln.compteNumero || ''}
                    placeholder="607000…"
                    onChange={(e) => updateLigne(li, 'compteNumero', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={inputStyle}
                    disabled={readOnly}
                    value={ln.libelle || ''}
                    onChange={(e) => updateLigne(li, 'libelle', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={inputStyle}
                    disabled={readOnly}
                    value={montantAffiche(ln.debit)}
                    onChange={(e) => updateLigne(li, 'debit', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={inputStyle}
                    disabled={readOnly}
                    value={montantAffiche(ln.credit)}
                    onChange={(e) => updateLigne(li, 'credit', e.target.value)}
                  />
                </td>
                {!readOnly ? (
                  <td style={tdStyle}>
                    {(ec.lignes || []).length > 2 ? (
                      <ComptaButton variant="ghost" size="sm" onClick={() => removeLigne(li)}>
                        −
                      </ComptaButton>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={2} style={{ ...tdStyle, fontWeight: 700 }}>
                Total
              </td>
              <td style={{ ...tdStyle, fontWeight: 700 }}>{formatMontant(ec.totalDebit)}</td>
              <td style={{ ...tdStyle, fontWeight: 700 }}>{formatMontant(ec.totalCredit)}</td>
              {!readOnly ? <td style={tdStyle} /> : null}
            </tr>
          </tfoot>
        </table>
        {!readOnly ? (
          <div style={{ marginTop: 8 }}>
            <ComptaButton variant="ghost" size="sm" onClick={addLigne}>
              + Ligne comptable
            </ComptaButton>
          </div>
        ) : null}
      </div>
    );
  };

  const renderSaisieTresorerie = (s, sectionVariant) => {
    const ecritureSaisie = s.ecriture || {};
    const { mouvements: mouvementsSaisie } = splitLignesTresorerie(
      ecritureSaisie.lignes,
      compteBanque,
    );
    const ec = appliquerContrepartieBanque(ecritureSaisie, compta);
    const ok = ecritureTresoreriePrette(ec, compta);
    const { banqueLignes } = splitLignesTresorerie(ec.lignes, compteBanque);
    const mouvementsTries = [...mouvementsSaisie].sort((a, b) =>
      String(a.date || '').localeCompare(String(b.date || '')),
    );
    const borderAccent =
      sectionVariant === 'presentes' ? '3px solid #22c55e' : '3px solid #f59e0b';

    const patchMouvements = (nextMouvements) => {
      patchSaisie(s.id, {
        ecriture: {
          ...ecritureSaisie,
          lignes: [...nextMouvements],
        },
      });
    };

    const updateMouvement = (lineIndex, field, raw) => {
      const lignes = [...mouvementsSaisie];
      const ln = { ...(lignes[lineIndex] || {}) };
      if (field === 'debit' || field === 'credit') {
        ln[field] = raw === '' ? 0 : parseMontantSaisie(raw);
      } else {
        ln[field] = raw;
      }
      lignes[lineIndex] = ln;
      patchMouvements(lignes);
    };

    const addMouvement = () => {
      patchMouvements([
        ...mouvementsSaisie,
        {
          compteNumero: '',
          libelle: '',
          debit: 0,
          credit: 0,
          date: todayYmdLocal(),
          piece: '',
        },
      ]);
    };

    const removeMouvement = (lineIndex) => {
      if (mouvementsSaisie.length <= 1) return;
      patchMouvements(mouvementsSaisie.filter((_, i) => i !== lineIndex));
    };

    const carteFocus = focusedSaisieId === s.id;
    return (
      <div
        key={s.id}
        onMouseDown={() => setFocusedSaisieId(s.id)}
        style={{
          border: '1px solid var(--nv-border)',
          borderLeft: borderAccent,
          borderRadius: 8,
          padding: 12,
          marginBottom: 14,
          background: sectionVariant === 'presentes' ? '#f8fdf9' : '#fffdf7',
          ...(carteFocus ? { boxShadow: '0 0 0 2px var(--nv-accent, #0d9488)' } : {}),
        }}
      >
        {renderEnteteCarte(
          s,
          ec,
          ok,
          sectionVariant,
          readOnly ? null : () => removeSaisie(s.id),
          readOnly ? null : () => inverserSaisie(s.id),
        )}
        <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 4 }}>
          <thead>
            <tr>
              <th style={thStyle}>Date</th>
              <th style={thStyle}>Compte</th>
              <th style={thStyle}>Pièce</th>
              <th style={thStyle}>Libellé</th>
              <th style={thStyle}>Débit</th>
              <th style={thStyle}>Crédit</th>
              {!readOnly ? <th style={thStyle} /> : null}
            </tr>
          </thead>
          <tbody>
            {mouvementsTries.map((ln) => {
              const li = mouvementsSaisie.indexOf(ln);
              return (
              <tr key={`${s.id}-mv-${li}-${ln.date}`}>
                <td style={tdStyle}>
                  <input
                    type="date"
                    style={inputStyle}
                    disabled={readOnly}
                    value={String(ln.date || '').slice(0, 10)}
                    onChange={(e) => updateMouvement(li, 'date', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={{ ...inputStyle, fontFamily: 'monospace' }}
                    disabled={readOnly}
                    value={ln.compteNumero || ''}
                    placeholder="401, 411, 6xx, 7xx…"
                    onChange={(e) => updateMouvement(li, 'compteNumero', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={inputStyle}
                    disabled={readOnly}
                    value={ln.piece ?? ''}
                    onChange={(e) => updateMouvement(li, 'piece', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={inputStyle}
                    disabled={readOnly}
                    value={ln.libelle ?? ''}
                    onChange={(e) => updateMouvement(li, 'libelle', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={{ ...inputStyle, textAlign: 'right' }}
                    disabled={readOnly}
                    value={montantAffiche(ln.debit)}
                    onChange={(e) => updateMouvement(li, 'debit', e.target.value)}
                  />
                </td>
                <td style={tdStyle}>
                  <input
                    style={{ ...inputStyle, textAlign: 'right' }}
                    disabled={readOnly}
                    value={montantAffiche(ln.credit)}
                    onChange={(e) => updateMouvement(li, 'credit', e.target.value)}
                  />
                </td>
                {!readOnly ? (
                  <td style={tdStyle}>
                    {mouvementsSaisie.length > 1 ? (
                      <ComptaButton variant="ghost" size="sm" onClick={() => removeMouvement(li)}>
                        −
                      </ComptaButton>
                    ) : null}
                  </td>
                ) : null}
              </tr>
            );
            })}
          </tbody>
        </table>
        {!readOnly ? (
          <div style={{ marginTop: 8 }}>
            <ComptaButton variant="ghost" size="sm" onClick={addMouvement}>
              + Ligne de mouvement
            </ComptaButton>
          </div>
        ) : null}
        <div
          style={{
            marginTop: 12,
            padding: '10px 12px',
            borderRadius: 8,
            background: '#f0f9ff',
            border: '1px solid #bae6fd',
            fontSize: 13,
          }}
        >
          <div style={{ fontWeight: 700, marginBottom: 6, color: '#0369a1' }}>
            Contrepartie banque (automatique, par date)
          </div>
          {banqueLignes.length === 0 ? (
            <span style={{ color: 'var(--nv-muted)' }}>—</span>
          ) : (
            <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
              {banqueLignes.map((bn, i) => (
                <li key={`${s.id}-bq-${i}-${bn.date}`} style={{ fontFamily: 'monospace' }}>
                  {String(bn.date || '').slice(0, 10)} · {bn.compteNumero || compteBanque} · D{' '}
                  {formatMontant(bn.debit || 0)} · C {formatMontant(bn.credit || 0)}
                </li>
              ))}
            </ul>
          )}
          <div style={{ marginTop: 8, fontWeight: 700 }}>
            Total écriture {formatMontant(ec.totalDebit)} / {formatMontant(ec.totalCredit)}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      {tresorerie ? (
        <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12 }}>
          Journal <strong>banque (BQ)</strong> uniquement — pas de saisie caisse. Une ou plusieurs lignes de
          mouvement ; le compte banque des paramètres ({' '}
          <code style={{ fontFamily: 'monospace' }}>{compteBanque}</code>) équilibre l’écriture.
          {!readOnly ? (
            <>
              {' '}
              · touche <strong>I</strong> : inverser débit/crédit de l’écriture active
            </>
          ) : null}
        </p>
      ) : (
        !readOnly ? (
          <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12 }}>
            Touche <strong>I</strong> : inverser débit et crédit de l’écriture sélectionnée (cliquez une
            carte avant d’utiliser le raccourci).
          </p>
        ) : null
      )}
      {!readOnly ? (
        <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          {tresorerie ? (
            <ComptaButton
              variant="secondary"
              onClick={() => onAdd(JOURNAL_SAISIE_MANUELLE.BANQUE)}
            >
              + Mouvement bancaire
            </ComptaButton>
          ) : (
            <ComptaButton variant="secondary" onClick={() => onAdd(JOURNAL_SAISIE_MANUELLE.OD)}>
              + Écriture OD
            </ComptaButton>
          )}
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--nv-muted)', margin: 0 }}>
          {tresorerie
            ? 'Aucun mouvement — utilisez « + Mouvement bancaire ».'
            : 'Aucune écriture — utilisez le bouton ci-dessus pour commencer.'}
        </p>
      ) : (
        ecrituresGroups.map((group) => (
          <Fragment key={group.key}>
            <BrouillardGroupeHeader
              as="div"
              titre={group.title}
              count={group.items.length}
              variant={group.variant}
            />
            {group.items.map((s) =>
              tresorerie ? renderSaisieTresorerie(s, group.variant) : renderSaisieOd(s, group.variant),
            )}
          </Fragment>
        ))
      )}
    </div>
  );
}

function renderEnteteCarte(s, ec, ok, sectionVariant, onRemove, onInverser) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 8,
        marginBottom: 10,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <code style={{ fontWeight: 700 }}>{ec.journalCode || '—'}</code>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: 6,
            color: ok ? '#15803d' : '#b45309',
            background: ok ? '#dcfce7' : '#fef3c7',
          }}
        >
          {ok ? 'Équilibrée' : `Écart ${formatMontant(Math.abs(ec.totalDebit - ec.totalCredit))}`}
        </span>
        <span
          style={{
            fontSize: 10,
            fontWeight: 700,
            textTransform: 'uppercase',
            color: sectionVariant === 'presentes' ? '#15803d' : '#b45309',
          }}
        >
          {sectionVariant === 'presentes' ? 'Prête' : 'En cours'}
        </span>
      </div>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {onInverser ? (
          <ComptaButton variant="ghost" size="sm" title="Inverser débit/crédit (raccourci I)" onClick={onInverser}>
            Inverser
          </ComptaButton>
        ) : null}
        {onRemove ? (
          <ComptaButton variant="ghost" size="sm" onClick={onRemove}>
            Supprimer
          </ComptaButton>
        ) : null}
      </div>
    </div>
  );
}

function renderChampsEntete(saisieId, ec, readOnly, patchSaisie) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
        gap: 8,
        marginBottom: 10,
      }}
    >
      <label style={{ fontSize: 12 }}>
        Date
        <input
          type="date"
          style={inputStyle}
          disabled={readOnly}
          value={String(ec.date || '').slice(0, 10)}
          onChange={(e) => patchSaisie(saisieId, { ecriture: { ...ec, date: e.target.value } })}
        />
      </label>
      <label style={{ fontSize: 12, gridColumn: 'span 2' }}>
        Libellé écriture
        <input
          style={inputStyle}
          disabled={readOnly}
          value={ec.libelle || ''}
          onChange={(e) =>
            patchSaisie(saisieId, {
              ecriture: { ...ec, libelle: e.target.value },
            })
          }
        />
      </label>
      <label style={{ fontSize: 12 }}>
        Pièce
        <input
          style={inputStyle}
          disabled={readOnly}
          value={ec.piece || ''}
          onChange={(e) => patchSaisie(saisieId, { ecriture: { ...ec, piece: e.target.value } })}
        />
      </label>
    </div>
  );
}
