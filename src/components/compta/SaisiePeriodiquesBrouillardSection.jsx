import { useMemo } from 'react';
import ComptaButton from './ComptaButton.jsx';
import {
  SAISIE_PERIODICITE_OPTIONS,
  SAISIE_PERIODIQUE_TYPES,
  ajouterSaisiePeriodique,
  deployerPeriodiqueVersAchats,
  libelleTypePeriodique,
  listerEcheancesPeriodique,
  mettreAJourSaisiePeriodique,
  suggererCompteChargePeriodique,
  supprimerSaisiePeriodique,
  validerSaisiePeriodique,
} from '../../lib/comptabilite/saisiePeriodiques.js';
import { formatDateFrCourt, parseDateSaisieFr } from '../../lib/comptabilite/saisieDateFr.js';
import { toast } from '../../lib/toastService.js';

const S = {
  th: {
    textAlign: 'left',
    padding: '8px 10px',
    fontSize: 11,
    fontWeight: 700,
    borderBottom: '2px solid var(--nv-border)',
    whiteSpace: 'nowrap',
    verticalAlign: 'bottom',
  },
  td: { padding: '6px 8px', borderBottom: '1px solid var(--nv-border)', verticalAlign: 'middle' },
  input: {
    width: '100%',
    minWidth: 0,
    padding: '6px 8px',
    border: '1px solid var(--nv-border)',
    borderRadius: 6,
    fontSize: 13,
    boxSizing: 'border-box',
  },
  select: {
    width: '100%',
    minWidth: 0,
    padding: '6px 8px',
    border: '1px solid var(--nv-border)',
    borderRadius: 6,
    fontSize: 13,
    background: '#fff',
  },
};

function parseDateField(raw, fallbackYmd) {
  const parsed = parseDateSaisieFr(raw, {
    defaultYear: fallbackYmd ? parseInt(String(fallbackYmd).slice(0, 4), 10) : undefined,
  });
  if (parsed.ok) return parsed.ymd;
  if (parsed.empty) return '';
  toast.error(parsed.error || 'Date invalide');
  return null;
}

export default function SaisiePeriodiquesBrouillardSection({
  compta,
  readOnly = false,
  rows = [],
  comptesCharge = [],
  onPatchCompta,
  onSwitchToAchats,
}) {
  const codesTvaActifs = useMemo(
    () => (compta?.codesTva || []).filter((c) => c.actif !== false),
    [compta?.codesTva],
  );

  const patchRow = (id, patch) => {
    const r = mettreAJourSaisiePeriodique(compta, id, patch);
    if (r.ok) onPatchCompta(r.compta);
  };

  const handleDateBlur = (id, field, raw, current) => {
    const next = parseDateField(raw, current);
    if (next === null) return;
    if (next !== current) patchRow(id, { [field]: next });
  };

  const handleTypeChange = (id, typeId, row) => {
    const hint = suggererCompteChargePeriodique(compta, typeId);
    const patch = { typeId };
    if (!String(row.compteCharge || '').trim()) patch.compteCharge = hint;
    if (!String(row.libelle || '').trim()) patch.libelle = libelleTypePeriodique(typeId);
    patchRow(id, patch);
  };

  const handleDeploy = (id) => {
    const r = deployerPeriodiqueVersAchats(compta, id);
    if (!r.ok) {
      if (r.errors?.length) toast.error(r.errors.join(' · '));
      else toast.error(r.error || 'Génération impossible');
      return;
    }
    onPatchCompta(r.compta);
    toast.success(
      `${r.created} ligne(s) achat créée(s) en brouillard` +
        (r.skipped ? ` (${r.skipped} déjà présente(s))` : '') +
        ` — ${r.total} échéance(s) sur la période.`,
    );
    onSwitchToAchats?.();
  };

  const handleDeployAll = () => {
    let total = 0;
    let next = compta;
    for (const p of rows) {
      const r = deployerPeriodiqueVersAchats(next, p.id);
      if (!r.ok) continue;
      next = r.compta;
      total += r.created;
    }
    if (total === 0) {
      toast.info('Aucune nouvelle ligne à générer (vérifiez les contrats ou les dates).');
      return;
    }
    onPatchCompta(next);
    toast.success(`${total} ligne(s) achat générée(s) — onglet Achats.`);
    onSwitchToAchats?.();
  };

  return (
    <>
      <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.5 }}>
        Définissez les charges récurrentes (<strong>loyer</strong>, <strong>assurances</strong>, abonnements…)
        avec <strong>date de début</strong> et <strong>date de fin</strong>, la{' '}
        <strong>périodicité</strong> et le <strong>compte de charge</strong> du plan PCG (classe 6). Puis{' '}
        <strong>générez les lignes</strong> vers l’onglet Achats (brouillard), validez et basculez comme une saisie
        classique.
      </p>

      {!readOnly ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          <ComptaButton
            variant="secondary"
            onClick={() => onPatchCompta(ajouterSaisiePeriodique(compta))}
          >
            + Contrat périodique
          </ComptaButton>
          {rows.length > 1 ? (
            <ComptaButton variant="ghost" onClick={handleDeployAll}>
              Générer tout vers Achats
            </ComptaButton>
          ) : null}
        </div>
      ) : null}

      <datalist id="periodique-charges-list">
        {comptesCharge.map((c) => (
          <option key={c.numero} value={c.numero}>
            {c.libelle}
          </option>
        ))}
      </datalist>

      <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1280 }}>
          <thead>
            <tr>
              <th style={S.th}>Type</th>
              <th style={S.th}>Libellé</th>
              <th style={{ ...S.th, minWidth: 100 }}>Cpt charge</th>
              <th style={S.th}>Fournisseur</th>
              <th style={S.th}>Début</th>
              <th style={S.th}>Fin</th>
              <th style={S.th}>Périodicité</th>
              <th style={{ ...S.th, width: 52 }}>Jour</th>
              <th style={S.th}>TTC</th>
              <th style={S.th}>TVA</th>
              <th style={S.th}>Réf. pièce</th>
              <th style={S.th}>Échéances</th>
              {!readOnly ? <th style={S.th}>Actions</th> : null}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={readOnly ? 11 : 12}
                  style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)', padding: 20 }}
                >
                  Aucun contrat — « + Contrat périodique » pour loyer, assurance, etc.
                </td>
              </tr>
            ) : (
              rows.map((p) => {
                const echeances = listerEcheancesPeriodique(p);
                const deployed = (compta?.saisieAchats || []).filter(
                  (l) => l.periodiqueId === p.id,
                ).length;
                const validation = compta ? validerSaisiePeriodique(compta, p) : { ok: false };
                return (
                  <tr key={p.id}>
                    <td style={S.td}>
                      <select
                        style={S.select}
                        disabled={readOnly}
                        value={p.typeId || 'autre'}
                        onChange={(e) => handleTypeChange(p.id, e.target.value, p)}
                      >
                        {SAISIE_PERIODIQUE_TYPES.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={S.td}>
                      <input
                        style={S.input}
                        disabled={readOnly}
                        value={p.libelle || ''}
                        placeholder={libelleTypePeriodique(p.typeId)}
                        onChange={(e) => patchRow(p.id, { libelle: e.target.value })}
                      />
                    </td>
                    <td style={S.td}>
                      <input
                        style={S.input}
                        disabled={readOnly}
                        list="periodique-charges-list"
                        value={p.compteCharge || ''}
                        placeholder={suggererCompteChargePeriodique(compta, p.typeId)}
                        title="Compte de charge — plan PCG classe 6"
                        onChange={(e) => patchRow(p.id, { compteCharge: e.target.value })}
                      />
                    </td>
                    <td style={S.td}>
                      <input
                        style={S.input}
                        disabled={readOnly}
                        value={p.fournisseur || ''}
                        placeholder="Libellé fournisseur"
                        onChange={(e) => patchRow(p.id, { fournisseur: e.target.value })}
                      />
                    </td>
                    <td style={S.td}>
                      <input
                        key={`${p.id}-deb-${p.dateDebut}`}
                        style={S.input}
                        disabled={readOnly}
                        defaultValue={formatDateFrCourt(p.dateDebut)}
                        placeholder="JJ/MM/AAAA"
                        onBlur={(e) =>
                          handleDateBlur(p.id, 'dateDebut', e.target.value, p.dateDebut)
                        }
                      />
                    </td>
                    <td style={S.td}>
                      <input
                        key={`${p.id}-fin-${p.dateFin}`}
                        style={S.input}
                        disabled={readOnly}
                        defaultValue={formatDateFrCourt(p.dateFin)}
                        placeholder="JJ/MM/AAAA"
                        onBlur={(e) => handleDateBlur(p.id, 'dateFin', e.target.value, p.dateFin)}
                      />
                    </td>
                    <td style={S.td}>
                      <select
                        style={S.select}
                        disabled={readOnly}
                        value={p.periodicite || 'mensuel'}
                        onChange={(e) => patchRow(p.id, { periodicite: e.target.value })}
                      >
                        {SAISIE_PERIODICITE_OPTIONS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={S.td}>
                      <input
                        style={{ ...S.input, textAlign: 'center' }}
                        type="number"
                        min={1}
                        max={28}
                        disabled={readOnly}
                        value={p.jourDuMois ?? 1}
                        title="Jour du mois pour chaque échéance (1–28)"
                        onChange={(e) =>
                          patchRow(p.id, {
                            jourDuMois: Math.min(28, Math.max(1, parseInt(e.target.value, 10) || 1)),
                          })
                        }
                      />
                    </td>
                    <td style={S.td}>
                      <input
                        style={{ ...S.input, textAlign: 'right' }}
                        disabled={readOnly}
                        value={p.montantTtc ?? ''}
                        placeholder="0,00"
                        onChange={(e) => patchRow(p.id, { montantTtc: e.target.value })}
                      />
                    </td>
                    <td style={S.td}>
                      <select
                        style={S.select}
                        disabled={readOnly}
                        value={p.codeTvaId || ''}
                        onChange={(e) =>
                          patchRow(p.id, { codeTvaId: e.target.value || null })
                        }
                      >
                        <option value="">—</option>
                        {codesTvaActifs.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.code} ({c.taux}%)
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={S.td}>
                      <input
                        style={S.input}
                        disabled={readOnly}
                        value={p.refPiece || ''}
                        placeholder="LOYER"
                        title="Préfixe pièce sur les lignes achats générées"
                        onChange={(e) => patchRow(p.id, { refPiece: e.target.value })}
                      />
                    </td>
                    <td style={{ ...S.td, fontSize: 12, whiteSpace: 'nowrap' }}>
                      <strong>{echeances.length}</strong> prév.
                      {deployed > 0 ? (
                        <>
                          {' '}
                          · <span style={{ color: '#0d9488' }}>{deployed} en achats</span>
                        </>
                      ) : null}
                      {!validation.ok && echeances.length > 0 ? (
                        <div style={{ color: '#b45309', fontSize: 11, marginTop: 4 }}>
                          À compléter
                        </div>
                      ) : null}
                    </td>
                    {!readOnly ? (
                      <td style={S.td}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <ComptaButton
                            variant="primary"
                            size="sm"
                            disabled={!validation.ok}
                            title={
                              validation.ok
                                ? 'Créer les lignes achats en brouillard'
                                : validation.errors?.join(' · ')
                            }
                            onClick={() => handleDeploy(p.id)}
                          >
                            → Achats
                          </ComptaButton>
                          <ComptaButton
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              const r = supprimerSaisiePeriodique(compta, p.id);
                              if (r.ok) onPatchCompta(r.compta);
                              else toast.error(r.error);
                            }}
                          >
                            Suppr.
                          </ComptaButton>
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {rows.length > 0 ? (
        <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginTop: 10, lineHeight: 1.45 }}>
          Le <strong>montant TTC</strong> s’applique à chaque échéance. Les doublons (même contrat + même mois) ne
          sont pas recréés. Passez par l’onglet <strong>Achats</strong> pour valider et basculer vers le brouillon.
        </p>
      ) : null}
    </>
  );
}
