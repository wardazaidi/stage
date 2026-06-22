import { useMemo, useState } from 'react';
import ComptaButton from './ComptaButton.jsx';
import {
  EMPRUNT_MODE,
  EMPRUNT_MODE_OPTIONS,
  EMPRUNT_PERIODICITE_OPTIONS,
  EMPRUNT_STATUT,
  EMPRUNT_TYPE_OPTIONS,
  ajouterFicheEmprunt,
  calculerEcartsEmprunts,
  calculerTableauEmprunt,
  capitalRestantDu,
  genererEcritureDeblocage,
  genererEcritureEcheance,
  genererEcheancesPeriode,
  libelleModeEmprunt,
  libelleTypeEmprunt,
  mettreAJourFicheEmprunt,
  regenererTableauEmprunt,
  supprimerFicheEmprunt,
  tableauEmpruntGlobal,
  totalInteretsTableau,
  validerFicheEmprunt,
} from '../../lib/comptabilite/saisieEmprunts.js';
import { formatDateFrCourt, parseDateSaisieFr, todayYmdLocal } from '../../lib/comptabilite/saisieDateFr.js';
import { formatMontant } from '../../lib/comptabilite/comptabiliteTypes.js';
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
  subTab: (active) => ({
    padding: '8px 14px',
    borderRadius: 8,
    border: '1px solid var(--nv-border)',
    background: active ? 'var(--nv-accent, #0d9488)' : '#fff',
    color: active ? '#fff' : 'inherit',
    fontWeight: 600,
    fontSize: 13,
    cursor: 'pointer',
  }),
};

const SUB_TABS = [
  { id: 'fiches', label: 'Fiches emprunt' },
  { id: 'tableau', label: 'Tableau d\'amortissement' },
  { id: 'ecarts', label: 'Écarts compta / module' },
];

function parseDateField(raw, fallbackYmd) {
  const parsed = parseDateSaisieFr(raw, {
    defaultYear: fallbackYmd ? parseInt(String(fallbackYmd).slice(0, 4), 10) : undefined,
  });
  if (parsed.ok) return parsed.ymd;
  if (parsed.empty) return '';
  toast.error(parsed.error || 'Date invalide');
  return null;
}

function statutLabel(s) {
  if (s === EMPRUNT_STATUT.ACTIF) return 'Actif';
  if (s === EMPRUNT_STATUT.SOLDE) return 'Soldé';
  return 'Brouillard';
}

function statutEchLabel(s) {
  if (s === 'comptabilise') return 'Comptabilisé';
  if (s === 'brouillon') return 'Brouillon';
  if (s === 'brouillard') return 'Brouillard';
  return 'Prévu';
}

function typeLigneLabel(t) {
  const map = {
    amortissement: 'Amortissement',
    in_fine_interets: 'In fine — intérêts',
    in_fine_capital: 'In fine — capital',
    differe_capitalisation: 'Différé — capitalisation',
    differe_interets: 'Différé — intérêts',
    echeance: 'Échéance',
  };
  return map[t] || t || '—';
}

export default function SaisieEmpruntsSection({
  compta,
  readOnly = false,
  rows = [],
  comptesEmprunt = [],
  comptesInterets = [],
  onPatchCompta,
  onSwitchToTresorerie,
}) {
  const [subTab, setSubTab] = useState('fiches');
  const [periodeGen, setPeriodeGen] = useState(todayYmdLocal().slice(0, 7));
  const [ficheTableauId, setFicheTableauId] = useState('');

  const ecarts = useMemo(() => (compta ? calculerEcartsEmprunts(compta) : { lignes: [], synthese: [] }), [compta]);
  const tableauGlobal = useMemo(() => (compta ? tableauEmpruntGlobal(compta) : []), [compta]);

  const patchRow = (id, patch) => {
    const r = mettreAJourFicheEmprunt(compta, id, patch);
    if (r.ok) onPatchCompta(r.compta);
  };

  const handleDateBlur = (id, field, raw, current) => {
    const next = parseDateField(raw, current);
    if (next === null) return;
    if (next !== current) patchRow(id, { [field]: next });
  };

  const ficheTableau = useMemo(() => {
    const f = rows.find((x) => x.id === ficheTableauId) || rows[0];
    if (!f) return { fiche: null, lignes: [] };
    const lignes = f.echeances?.length ? f.echeances : calculerTableauEmprunt(f);
    return { fiche: f, lignes };
  }, [rows, ficheTableauId]);

  const handleRegenererTableau = (id) => {
    const r = regenererTableauEmprunt(compta, id);
    if (!r.ok) {
      if (r.errors?.length) toast.error(r.errors.join(' · '));
      else toast.error(r.error || 'Tableau impossible');
      return;
    }
    onPatchCompta(r.compta);
    toast.success(`${r.count} échéance(s) calculée(s).`);
    setSubTab('tableau');
    setFicheTableauId(id);
  };

  const handleDeblocage = (id) => {
    const r = genererEcritureDeblocage(compta, id);
    if (!r.ok) {
      if (r.errors?.length) toast.error(r.errors.join(' · '));
      else toast.error(r.error || 'Déblocage impossible');
      return;
    }
    onPatchCompta(r.compta);
    toast.success('Écriture de déblocage en brouillard — validez puis comptabilisez.');
    onSwitchToTresorerie?.();
  };

  const handleGenererPeriode = () => {
    const r = genererEcheancesPeriode(compta, periodeGen);
    if (!r.ok) {
      toast.error(r.error || 'Génération impossible');
      return;
    }
    onPatchCompta(r.compta);
    if (r.created === 0) {
      toast.info(`Aucune échéance à générer pour ${periodeGen}.`);
    } else {
      toast.success(`${r.created} échéance(s) → brouillard banque.`);
      onSwitchToTresorerie?.();
    }
    if (r.errors?.length) toast.warn(r.errors.join(' · '));
  };

  return (
    <>
      <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.5 }}>
        Gérez les <strong>emprunts</strong> (crédit bancaire, obligataire, participatif…) :{' '}
        <strong>tableau d&apos;amortissement</strong> (mensualités constantes, capital constant, in
        fine, différé total ou partiel), <strong>écritures</strong> de déblocage et d&apos;échéances,
        contrôle des <strong>écarts</strong> avec la comptabilité.
      </p>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
        {SUB_TABS.map((t) => (
          <button key={t.id} type="button" style={S.subTab(subTab === t.id)} onClick={() => setSubTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'fiches' ? (
        <>
          {!readOnly ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
              <ComptaButton variant="secondary" onClick={() => onPatchCompta(ajouterFicheEmprunt(compta))}>
                + Fiche emprunt
              </ComptaButton>
            </div>
          ) : null}

          <datalist id="emp-comptes-list">
            {comptesEmprunt.map((c) => (
              <option key={c.numero} value={c.numero}>
                {c.libelle}
              </option>
            ))}
          </datalist>
          <datalist id="emp-interets-list">
            {comptesInterets.map((c) => (
              <option key={c.numero} value={c.numero}>
                {c.libelle}
              </option>
            ))}
          </datalist>

          <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 1600 }}>
              <thead>
                <tr>
                  <th style={S.th}>Type</th>
                  <th style={S.th}>Libellé</th>
                  <th style={S.th}>Organisme</th>
                  <th style={S.th}>Montant</th>
                  <th style={S.th}>Taux %</th>
                  <th style={S.th}>Durée (mois)</th>
                  <th style={S.th}>Différé (mois)</th>
                  <th style={S.th}>Mode</th>
                  <th style={S.th}>Périodicité</th>
                  <th style={S.th}>Déblocage</th>
                  <th style={S.th}>1re échéance</th>
                  <th style={S.th}>Cpt emprunt</th>
                  <th style={S.th}>Cpt intérêts</th>
                  <th style={S.th}>CRD</th>
                  <th style={S.th}>Intérêts tot.</th>
                  <th style={S.th}>Statut</th>
                  {!readOnly ? <th style={S.th}>Actions</th> : null}
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={readOnly ? 15 : 16}
                      style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)', padding: 20 }}
                    >
                      Aucune fiche — « + Fiche emprunt » pour commencer.
                    </td>
                  </tr>
                ) : (
                  rows.map((f) => {
                    const validation = compta ? validerFicheEmprunt(compta, f) : { ok: false };
                    const crd = capitalRestantDu(f);
                    const interetsTot = totalInteretsTableau(f);
                    const showDiffere =
                      f.modeRemboursement === EMPRUNT_MODE.DIFFERE_TOTAL ||
                      f.modeRemboursement === EMPRUNT_MODE.DIFFERE_PARTIEL;
                    return (
                      <tr key={f.id}>
                        <td style={S.td}>
                          <select
                            style={S.select}
                            disabled={readOnly}
                            value={f.typeId || 'credit_bancaire'}
                            onChange={(e) => patchRow(f.id, { typeId: e.target.value })}
                          >
                            {EMPRUNT_TYPE_OPTIONS.map((t) => (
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
                            value={f.libelle || ''}
                            placeholder={libelleTypeEmprunt(f.typeId)}
                            onChange={(e) => patchRow(f.id, { libelle: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            value={f.organisme || ''}
                            placeholder="Banque / prêteur"
                            onChange={(e) => patchRow(f.id, { organisme: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={{ ...S.input, textAlign: 'right' }}
                            disabled={readOnly}
                            value={f.montantEmprunte ?? ''}
                            onChange={(e) => patchRow(f.id, { montantEmprunte: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={{ ...S.input, textAlign: 'right' }}
                            disabled={readOnly}
                            value={f.tauxAnnuel ?? ''}
                            placeholder="3,50"
                            onChange={(e) => patchRow(f.id, { tauxAnnuel: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={{ ...S.input, textAlign: 'center' }}
                            type="number"
                            min={1}
                            disabled={readOnly}
                            value={f.dureeMois ?? 60}
                            onChange={(e) =>
                              patchRow(f.id, { dureeMois: Math.max(1, parseInt(e.target.value, 10) || 60) })
                            }
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={{ ...S.input, textAlign: 'center' }}
                            type="number"
                            min={0}
                            disabled={readOnly || !showDiffere}
                            value={showDiffere ? (f.differeMois ?? 0) : '—'}
                            onChange={(e) =>
                              patchRow(f.id, {
                                differeMois: Math.max(0, parseInt(e.target.value, 10) || 0),
                              })
                            }
                          />
                        </td>
                        <td style={S.td}>
                          <select
                            style={S.select}
                            disabled={readOnly}
                            value={f.modeRemboursement || EMPRUNT_MODE.MENSUALITES_CONSTANTES}
                            onChange={(e) => patchRow(f.id, { modeRemboursement: e.target.value })}
                          >
                            {EMPRUNT_MODE_OPTIONS.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={S.td}>
                          <select
                            style={S.select}
                            disabled={readOnly}
                            value={f.periodicite || 'mensuel'}
                            onChange={(e) => patchRow(f.id, { periodicite: e.target.value })}
                          >
                            {EMPRUNT_PERIODICITE_OPTIONS.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td style={S.td}>
                          <input
                            key={`${f.id}-deb-${f.dateDeblocage}`}
                            style={S.input}
                            disabled={readOnly}
                            defaultValue={formatDateFrCourt(f.dateDeblocage)}
                            onBlur={(e) =>
                              handleDateBlur(f.id, 'dateDeblocage', e.target.value, f.dateDeblocage)
                            }
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            key={`${f.id}-prem-${f.datePremiereEcheance}`}
                            style={S.input}
                            disabled={readOnly}
                            defaultValue={formatDateFrCourt(f.datePremiereEcheance)}
                            onBlur={(e) =>
                              handleDateBlur(
                                f.id,
                                'datePremiereEcheance',
                                e.target.value,
                                f.datePremiereEcheance,
                              )
                            }
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            list="emp-comptes-list"
                            value={f.compteEmprunt || ''}
                            onChange={(e) => patchRow(f.id, { compteEmprunt: e.target.value })}
                          />
                        </td>
                        <td style={S.td}>
                          <input
                            style={S.input}
                            disabled={readOnly}
                            list="emp-interets-list"
                            value={f.compteInterets || ''}
                            onChange={(e) => patchRow(f.id, { compteInterets: e.target.value })}
                          />
                        </td>
                        <td style={{ ...S.td, textAlign: 'right', fontWeight: 600 }}>
                          {formatMontant(crd)}
                        </td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(interetsTot)}</td>
                        <td style={{ ...S.td, fontSize: 12 }}>{statutLabel(f.statut)}</td>
                        {!readOnly ? (
                          <td style={S.td}>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 100 }}>
                              <ComptaButton
                                variant="secondary"
                                size="sm"
                                disabled={!validation.ok}
                                title={validation.ok ? 'Calculer le tableau' : validation.errors?.join(' · ')}
                                onClick={() => handleRegenererTableau(f.id)}
                              >
                                Tableau
                              </ComptaButton>
                              <ComptaButton
                                variant="primary"
                                size="sm"
                                disabled={
                                  !validation.ok ||
                                  Boolean(f.saisieDeblocageId || f.deblocageDejaComptabilise)
                                }
                                onClick={() => handleDeblocage(f.id)}
                              >
                                Déblocage
                              </ComptaButton>
                              <ComptaButton
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const r = supprimerFicheEmprunt(compta, f.id);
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

          <div
            style={{
              marginTop: 16,
              padding: 12,
              border: '1px solid var(--nv-border)',
              borderRadius: 8,
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              alignItems: 'center',
            }}
          >
            <label style={{ fontSize: 13, fontWeight: 600 }}>Générer échéances du mois :</label>
            <input
              type="month"
              value={periodeGen}
              disabled={readOnly}
              onChange={(e) => setPeriodeGen(e.target.value)}
              style={{ ...S.input, width: 'auto' }}
            />
            {!readOnly ? (
              <ComptaButton variant="secondary" onClick={handleGenererPeriode}>
                → brouillard Banque
              </ComptaButton>
            ) : null}
          </div>
        </>
      ) : null}

      {subTab === 'tableau' ? (
        <>
          <div style={{ marginBottom: 12, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>Emprunt :</label>
            <select
              style={{ ...S.select, width: 'auto', minWidth: 240 }}
              value={ficheTableauId || rows[0]?.id || ''}
              onChange={(e) => setFicheTableauId(e.target.value)}
            >
              {rows.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.libelle || f.organisme || f.id.slice(-8)}
                </option>
              ))}
            </select>
            {ficheTableau.fiche ? (
              <>
                <span style={{ fontSize: 12, color: 'var(--nv-muted)' }}>
                  {libelleModeEmprunt(ficheTableau.fiche.modeRemboursement)} — CRD{' '}
                  <strong>{formatMontant(capitalRestantDu(ficheTableau.fiche))}</strong>
                </span>
                {!readOnly ? (
                  <ComptaButton
                    variant="secondary"
                    size="sm"
                    onClick={() => handleRegenererTableau(ficheTableau.fiche.id)}
                  >
                    Recalculer
                  </ComptaButton>
                ) : null}
              </>
            ) : null}
          </div>

          {ficheTableau.fiche ? (
            <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8, marginBottom: 16 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 960 }}>
                <thead>
                  <tr>
                    <th style={S.th}>N°</th>
                    <th style={S.th}>Période</th>
                    <th style={S.th}>Date</th>
                    <th style={S.th}>Type</th>
                    <th style={S.th}>Capital début</th>
                    <th style={S.th}>Intérêts</th>
                    <th style={S.th}>Capital remb.</th>
                    <th style={S.th}>Assurance</th>
                    <th style={S.th}>Mensualité</th>
                    <th style={S.th}>Capital fin</th>
                    <th style={S.th}>Statut</th>
                    {!readOnly ? <th style={S.th}>Écriture</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {ficheTableau.lignes.length === 0 ? (
                    <tr>
                      <td colSpan={readOnly ? 11 : 12} style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)' }}>
                        Tableau vide — complétez la fiche puis « Tableau ».
                      </td>
                    </tr>
                  ) : (
                    ficheTableau.lignes.map((e) => (
                      <tr key={`${ficheTableau.fiche.id}-${e.numero}`}>
                        <td style={S.td}>{e.numero}</td>
                        <td style={S.td}>{e.periodeYm}</td>
                        <td style={S.td}>{formatDateFrCourt(e.dateEcheance)}</td>
                        <td style={{ ...S.td, fontSize: 11 }}>{typeLigneLabel(e.typeLigne)}</td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(e.capitalDebut)}</td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(e.interets)}</td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(e.capitalRembourse)}</td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(e.assurance)}</td>
                        <td style={{ ...S.td, textAlign: 'right', fontWeight: 600 }}>
                          {formatMontant(e.mensualite)}
                        </td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(e.capitalFin)}</td>
                        <td style={S.td}>{statutEchLabel(e.statut || 'prevu')}</td>
                        {!readOnly ? (
                          <td style={S.td}>
                            {!e.saisieEcritureId && e.mensualite > 0 ? (
                              <ComptaButton
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  const r = genererEcritureEcheance(compta, ficheTableau.fiche.id, e.numero);
                                  if (!r.ok) toast.error(r.error);
                                  else {
                                    onPatchCompta(r.compta);
                                    toast.success(`Échéance ${e.numero} → brouillard.`);
                                  }
                                }}
                              >
                                → BQ
                              </ComptaButton>
                            ) : (
                              '—'
                            )}
                          </td>
                        ) : null}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <p style={{ color: 'var(--nv-muted)' }}>Aucune fiche.</p>
          )}

          <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px' }}>Vue globale (tous emprunts)</h4>
          <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8, maxHeight: 400 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 800 }}>
              <thead>
                <tr>
                  <th style={S.th}>Emprunt</th>
                  <th style={S.th}>Mode</th>
                  <th style={S.th}>Période</th>
                  <th style={S.th}>Mensualité</th>
                  <th style={S.th}>Intérêts</th>
                  <th style={S.th}>Capital remb.</th>
                  <th style={S.th}>Statut</th>
                </tr>
              </thead>
              <tbody>
                {tableauGlobal.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)', padding: 16 }}>
                      Aucun tableau généré.
                    </td>
                  </tr>
                ) : (
                  tableauGlobal.map((r) => (
                    <tr key={`${r.ficheId}-${r.numero}`}>
                      <td style={S.td}>{r.libelle}</td>
                      <td style={{ ...S.td, fontSize: 11 }}>{r.mode}</td>
                      <td style={S.td}>{r.periodeYm}</td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(r.mensualite)}</td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(r.interets)}</td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(r.capitalRembourse)}</td>
                      <td style={S.td}>{statutEchLabel(r.statut || 'prevu')}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {subTab === 'ecarts' ? (
        <>
          <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.45 }}>
            Comparaison du <strong>capital restant dû</strong> (module) et des soldes comptables des
            comptes emprunt (164…) et intérêts (661…).
          </p>
          <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8, marginBottom: 16 }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
              <thead>
                <tr>
                  <th style={S.th}>Compte</th>
                  <th style={S.th}>Libellé</th>
                  <th style={S.th}>Module</th>
                  <th style={S.th}>Compta</th>
                  <th style={S.th}>Écart</th>
                </tr>
              </thead>
              <tbody>
                {ecarts.lignes.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ ...S.td, textAlign: 'center', color: 'var(--nv-muted)', padding: 16 }}>
                      Aucun emprunt actif.
                    </td>
                  </tr>
                ) : (
                  ecarts.lignes.map((l) => (
                    <tr key={l.compte}>
                      <td style={S.td}>{l.compte}</td>
                      <td style={S.td}>{l.libelle}</td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(l.module)}</td>
                      <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(l.compta)}</td>
                      <td
                        style={{
                          ...S.td,
                          textAlign: 'right',
                          fontWeight: Math.abs(l.ecart) > 0.01 ? 700 : 400,
                          color: Math.abs(l.ecart) > 0.01 ? '#b45309' : '#0d9488',
                        }}
                      >
                        {formatMontant(l.ecart)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          {ecarts.synthese?.length > 0 ? (
            <>
              <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px' }}>Par emprunt</h4>
              <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Libellé</th>
                      <th style={S.th}>Compte</th>
                      <th style={S.th}>Montant initial</th>
                      <th style={S.th}>CRD</th>
                      <th style={S.th}>Capital remboursé</th>
                      <th style={S.th}>Intérêts comptabilisés</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ecarts.synthese.map((s) => (
                      <tr key={s.ficheId}>
                        <td style={S.td}>{s.libelle}</td>
                        <td style={S.td}>{s.compteEmprunt}</td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(s.montantInitial)}</td>
                        <td style={{ ...S.td, textAlign: 'right', fontWeight: 600 }}>
                          {formatMontant(s.capitalRestant)}
                        </td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(s.capitalRembourse)}</td>
                        <td style={{ ...S.td, textAlign: 'right' }}>{formatMontant(s.interetsComptabilises)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </>
  );
}
