import { useEffect, useMemo, useState } from 'react';
import ComptaButton from './ComptaButton.jsx';
import ImmoFicheEditor from './immo/ImmoFicheEditor.jsx';
import ImmoRegistreTable from './immo/ImmoRegistreTable.jsx';
import { immoS } from './immo/immoUiStyles.js';
import {
  ajouterFicheImmobilisation,
  calculerEcartsImmobilisations,
  dureeMoisFromAnnees,
  genererDotationsMois,
  genererEcritureAcquisition,
  mettreAJourFicheImmobilisation,
  groupPlanAmortissementParAnnee,
  planAmortissementGlobal,
  planAmortissementGlobalParAnnee,
  suggererComptesLiesImmo,
  peutSupprimerFicheImmobilisation,
  supprimerEtRecreerFicheImmobilisation,
  supprimerFicheImmobilisation,
} from '../../lib/comptabilite/saisieImmobilisations.js';
import { todayYmdLocal } from '../../lib/comptabilite/saisieDateFr.js';
import { formatMontant } from '../../lib/comptabilite/comptabiliteTypes.js';
import {
  comptesAmortDuPlan,
  comptesDotationImmoDuPlan,
  comptesImmoDuPlan,
  referentielPlanImmo,
} from '../../lib/comptabilite/planComptableImmoListes.js';
import { toast } from '../../lib/toastService.js';

export default function SaisieImmobilisationsSection({
  compta,
  readOnly = false,
  rows = [],
  periodeExercice = null,
  onPatchCompta,
  onSwitchToOd,
}) {
  const [selectedId, setSelectedId] = useState(null);
  const [planGranularite, setPlanGranularite] = useState('annee');
  const periodeDotation = todayYmdLocal().slice(0, 7);

  const ecarts = useMemo(() => (compta ? calculerEcartsImmobilisations(compta) : { lignes: [], totaux: {} }), [compta]);
  const planGlobalMois = useMemo(() => (compta ? planAmortissementGlobal(compta) : []), [compta]);
  const planGlobalAnnee = useMemo(() => (compta ? planAmortissementGlobalParAnnee(compta) : []), [compta]);
  const planGlobalGrouped = useMemo(
    () => groupPlanAmortissementParAnnee(planGlobalAnnee),
    [planGlobalAnnee],
  );

  const planPcg = useMemo(() => (compta ? referentielPlanImmo(compta) : []), [compta]);
  const comptesImmoListe = useMemo(() => comptesImmoDuPlan(planPcg), [planPcg]);
  const comptesAmortListe = useMemo(() => comptesAmortDuPlan(planPcg), [planPcg]);
  const comptesDotationListe = useMemo(() => comptesDotationImmoDuPlan(planPcg), [planPcg]);

  const selectedFiche = useMemo(
    () => rows.find((f) => f.id === selectedId) || rows[0] || null,
    [rows, selectedId],
  );

  const suppressionSelected = useMemo(
    () => (selectedFiche && compta ? peutSupprimerFicheImmobilisation(compta, selectedFiche) : { ok: false }),
    [compta, selectedFiche],
  );

  useEffect(() => {
    if (!rows.length) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !rows.some((f) => f.id === selectedId)) {
      setSelectedId(rows[0].id);
    }
  }, [rows, selectedId]);

  const patchRow = (id, patch, options) => {
    const r = mettreAJourFicheImmobilisation(compta, id, patch, options);
    if (!r.ok) {
      toast.error(r.error || 'Mise à jour impossible');
      return false;
    }
    onPatchCompta(r.compta);
    return true;
  };

  const patchLight = (id, patch) => patchRow(id, patch, { recalculer: false });

  const patchEssentiel = (id, patch) => {
    const next = { ...patch };
    if (next.dureeAnnees != null) {
      next.dureeMois = dureeMoisFromAnnees(next.dureeAnnees);
      delete next.dureeAnnees;
    }
    patchRow(id, next, { recalculer: true });
  };

  const handleAddFiche = () => {
    const next = ajouterFicheImmobilisation(compta);
    onPatchCompta(next);
    const id = next.immobilisations?.[next.immobilisations.length - 1]?.id;
    if (id) setSelectedId(id);
  };

  const handleSuggererComptes = (id) => {
    const fiche = rows.find((f) => f.id === id);
    if (!fiche) return;
    const patch = suggererComptesLiesImmo(compta, fiche);
    if (!patch.compteAmort && !patch.compteDotation) {
      toast.info('Aucune suggestion — vérifiez le plan comptable ou le compte immo.');
      return;
    }
    patchRow(id, patch);
    toast.success('Comptes 28 / 681 repris du plan comptable PCG.');
  };

  const handleGenererAcquisition = (id) => {
    const r = genererEcritureAcquisition(compta, id);
    if (!r.ok) {
      if (r.errors?.length) toast.error(r.errors.join(' · '));
      else toast.error(r.error || 'Génération impossible');
      return;
    }
    onPatchCompta(r.compta);
    toast.success('Acquisition → brouillard ACH. Puis : valider et comptabiliser.');
    onSwitchToOd?.();
  };

  const handleGenererDotations = () => {
    const r = genererDotationsMois(compta, periodeDotation);
    if (!r.ok) {
      toast.error(r.error || 'Génération impossible');
      return;
    }
    onPatchCompta(r.compta);
    if (r.created === 0) {
      toast.info(`Aucune dotation pour ${periodeDotation}.`);
    } else {
      toast.success(`${r.created} dotation(s) → brouillard OD pour ${periodeDotation}.`);
      onSwitchToOd?.();
    }
    if (r.errors?.length) toast.warn(r.errors.join(' · '));
  };

  const datalists = (
    <>
      <datalist id="immo-comptes-pcg-list">
        {comptesImmoListe.map((c) => (
          <option key={c.numero} value={c.numero}>
            {c.libelle}
          </option>
        ))}
      </datalist>
      <datalist id="immo-amort-pcg-list">
        {comptesAmortListe.map((c) => (
          <option key={c.numero} value={c.numero}>
            {c.libelle}
          </option>
        ))}
      </datalist>
      <datalist id="immo-dotation-pcg-list">
        {comptesDotationListe.map((c) => (
          <option key={c.numero} value={c.numero}>
            {c.libelle}
          </option>
        ))}
      </datalist>
    </>
  );

  const scrollToFiche = (ficheId) => {
    setSelectedId(ficheId);
    requestAnimationFrame(() => {
      document.getElementById(`immo-fiche-${ficheId}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  };

  return (
    <>
      {!readOnly ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14, justifyContent: 'flex-end' }}>
          <ComptaButton variant="secondary" onClick={handleAddFiche}>
            + Immobilisation
          </ComptaButton>
          <ComptaButton variant="secondary" onClick={handleGenererDotations}>
            Générer dotations du mois → OD
          </ComptaButton>
        </div>
      ) : null}

      <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.45 }}>
        Comptes 2, 28 et 681 : saisie <strong>uniquement</strong> parmi les comptes du plan PCG (
        {comptesImmoListe.length} immo., {comptesAmortListe.length} amort., {comptesDotationListe.length}{' '}
        dotation). Tout numéro hors plan est refusé à la sortie du champ.
      </p>

      {datalists}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(280px, 340px) minmax(0, 1fr)',
          gap: 16,
          alignItems: 'start',
          marginBottom: 24,
        }}
      >
          <aside style={{ ...immoS.panel, padding: 0, overflow: 'hidden' }}>
            <div
              style={{
                padding: '10px 12px',
                borderBottom: '1px solid var(--nv-border)',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              Registre ({rows.length})
            </div>
            <ImmoRegistreTable
              rows={rows}
              selectedId={selectedFiche?.id}
              onSelect={setSelectedId}
              readOnly={readOnly}
            />
          </aside>

          <div>
            {selectedFiche ? (
              <ImmoFicheEditor
                f={selectedFiche}
                compta={compta}
                readOnly={readOnly}
                periode={periodeExercice}
                onPatchEssentiel={patchEssentiel}
                onPatchLight={patchLight}
                onPatchRow={patchRow}
                onGenererAcquisition={handleGenererAcquisition}
                onSuggererComptes={handleSuggererComptes}
                suppression={suppressionSelected}
                onSupprimer={(id) => {
                  const r = supprimerFicheImmobilisation(compta, id);
                  if (r.ok) {
                    onPatchCompta(r.compta);
                    toast.success('Fiche supprimée.');
                  } else toast.error(r.error);
                }}
                onSupprimerEtRecreer={(id) => {
                  const r = supprimerEtRecreerFicheImmobilisation(compta, id);
                  if (!r.ok) {
                    toast.error(r.error);
                    return;
                  }
                  onPatchCompta(r.compta);
                  if (r.ficheId) setSelectedId(r.ficheId);
                  toast.success('Fiche supprimée et recréée (sans écritures OD).');
                }}
              />
            ) : (
              <div style={{ ...immoS.panel, textAlign: 'center', color: 'var(--nv-muted)', padding: 40 }}>
                <p style={{ margin: 0, fontSize: 14 }}>Aucune fiche sélectionnée</p>
                {!readOnly ? (
                  <ComptaButton variant="secondary" style={{ marginTop: 12 }} onClick={handleAddFiche}>
                    Créer une immobilisation
                  </ComptaButton>
                ) : null}
              </div>
            )}
          </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <section>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                marginBottom: 8,
              }}
            >
              <h4 style={{ fontSize: 14, fontWeight: 700, margin: 0 }}>Plan d&apos;amortissement global</h4>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  style={immoS.viewTab(planGranularite === 'annee')}
                  onClick={() => setPlanGranularite('annee')}
                >
                  Par année
                </button>
                <button
                  type="button"
                  style={immoS.viewTab(planGranularite === 'mois')}
                  onClick={() => setPlanGranularite('mois')}
                >
                  Par mois
                </button>
              </div>
            </div>
            <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8, maxHeight: 400 }}>
              {planGranularite === 'annee' ? (
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
                  <thead>
                    <tr>
                      <th style={immoS.th}>Année</th>
                      <th style={immoS.th}>Immobilisation</th>
                      <th style={immoS.th}>Dotation annuelle</th>
                      <th style={immoS.th}>Cumul fin d&apos;année</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planGlobalAnnee.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          style={{ ...immoS.td, textAlign: 'center', color: 'var(--nv-muted)', padding: 16 }}
                        >
                          Aucun plan — complétez les fiches (comptes 28 / 681).
                        </td>
                      </tr>
                    ) : (
                      planGlobalGrouped.map((row) =>
                        row.kind === 'subtotal' ? (
                          <tr
                            key={`total-${row.annee}`}
                            style={{ background: 'var(--nv-surface-muted, #f8fafc)' }}
                          >
                            <td
                              colSpan={2}
                              style={{ ...immoS.td, fontWeight: 700, fontSize: 12 }}
                            >
                              Total {row.annee}
                            </td>
                            <td style={{ ...immoS.td, textAlign: 'right', fontWeight: 700 }}>
                              {formatMontant(row.montant)}
                            </td>
                            <td style={immoS.td} />
                          </tr>
                        ) : (
                          <tr
                            key={`${row.ficheId}-${row.annee}`}
                            style={{ cursor: 'pointer' }}
                            onClick={() => scrollToFiche(row.ficheId)}
                            title="Ouvrir la fiche"
                          >
                            <td style={immoS.td}>{row.annee}</td>
                            <td style={immoS.td}>{row.libelle}</td>
                            <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(row.montant)}</td>
                            <td style={{ ...immoS.td, textAlign: 'right' }}>
                              {formatMontant(row.cumulFinAnnee)}
                            </td>
                          </tr>
                        ),
                      )
                    )}
                  </tbody>
                </table>
              ) : (
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
                  <thead>
                    <tr>
                      <th style={immoS.th}>Période</th>
                      <th style={immoS.th}>Immobilisation</th>
                      <th style={immoS.th}>Dotation</th>
                      <th style={immoS.th}>Cumul</th>
                    </tr>
                  </thead>
                  <tbody>
                    {planGlobalMois.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          style={{ ...immoS.td, textAlign: 'center', color: 'var(--nv-muted)', padding: 16 }}
                        >
                          Aucun plan — complétez les fiches (comptes 28 / 681).
                        </td>
                      </tr>
                    ) : (
                      planGlobalMois.map((r) => (
                        <tr
                          key={`${r.ficheId}-${r.periodeYm}`}
                          style={{ cursor: 'pointer' }}
                          onClick={() => scrollToFiche(r.ficheId)}
                          title="Ouvrir la fiche"
                        >
                          <td style={immoS.td}>{r.periodeYm}</td>
                          <td style={immoS.td}>{r.libelle}</td>
                          <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(r.montant)}</td>
                          <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(r.cumul)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              )}
            </div>
          </section>

          <section>
            <h4 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px' }}>Écarts module / comptabilité</h4>
            <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.45 }}>
              Comparaison fiches actives vs soldes des écritures comptabilisées.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginBottom: 12, fontSize: 13 }}>
              <span>
                Écart immo : <strong>{formatMontant(ecarts.totaux?.ecartImmo || 0)}</strong>
              </span>
              <span>
                Écart amort. : <strong>{formatMontant(ecarts.totaux?.ecartAmort || 0)}</strong>
              </span>
              <span>
                Écart dotations : <strong>{formatMontant(ecarts.totaux?.ecartDotation || 0)}</strong>
              </span>
            </div>
            <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8, marginBottom: 16 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
                <thead>
                  <tr>
                    <th style={immoS.th}>Type</th>
                    <th style={immoS.th}>Compte</th>
                    <th style={immoS.th}>Libellé</th>
                    <th style={immoS.th}>Module</th>
                    <th style={immoS.th}>Compta</th>
                    <th style={immoS.th}>Écart</th>
                  </tr>
                </thead>
                <tbody>
                  {ecarts.lignes.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ ...immoS.td, textAlign: 'center', color: 'var(--nv-muted)', padding: 16 }}>
                        Aucune fiche active.
                      </td>
                    </tr>
                  ) : (
                    ecarts.lignes.map((l) => (
                      <tr key={`${l.type}-${l.compte}`}>
                        <td style={immoS.td}>{l.type}</td>
                        <td style={immoS.td}>{l.compte}</td>
                        <td style={immoS.td}>{l.libelle}</td>
                        <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(l.module)}</td>
                        <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(l.compta)}</td>
                        <td
                          style={{
                            ...immoS.td,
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
              <div style={{ overflowX: 'auto', border: '1px solid var(--nv-border)', borderRadius: 8 }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 800 }}>
                  <thead>
                    <tr>
                      <th style={immoS.th}>Libellé</th>
                      <th style={immoS.th}>Compte</th>
                      <th style={immoS.th}>Brut</th>
                      <th style={immoS.th}>Cumul module</th>
                      <th style={immoS.th}>Dot. comptabilisées</th>
                      <th style={immoS.th}>VNC</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ecarts.synthese.map((s) => (
                      <tr
                        key={s.ficheId}
                        style={{ cursor: 'pointer' }}
                        onClick={() => scrollToFiche(s.ficheId)}
                      >
                        <td style={immoS.td}>{s.libelle}</td>
                        <td style={immoS.td}>{s.compteImmo}</td>
                        <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(s.brut)}</td>
                        <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(s.cumulModule)}</td>
                        <td style={{ ...immoS.td, textAlign: 'right' }}>
                          {formatMontant(s.cumulDotationsComptabilisees)}
                        </td>
                        <td style={{ ...immoS.td, textAlign: 'right', fontWeight: 600 }}>{formatMontant(s.vnc)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
        </section>
      </div>
    </>
  );
}
