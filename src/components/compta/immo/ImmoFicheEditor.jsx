import { useEffect, useMemo, useRef, useState } from 'react';
import ComptaButton from '../ComptaButton.jsx';
import ComptaCompteInput from '../ComptaCompteInput.jsx';
import ComptaDateInput from '../ComptaDateInput.jsx';
import ComptaMontantInput from '../ComptaMontantInput.jsx';
import {
  IMMO_AMORT_MODE_OPTIONS,
  IMMO_STATUT,
  calculerPlanAmortissement,
  categoriserImmoParCompteNumero,
  dureeAnneesFromFiche,
  dureeMoisFromAnnees,
  recalculerFicheImmobilisation,
  validerFicheImmobilisation,
  vncFiche,
} from '../../../lib/comptabilite/saisieImmobilisations.js';
import { handleImmoFieldKeyDown } from '../../../lib/comptabilite/immoSaisieChain.js';
import { formatMontant } from '../../../lib/comptabilite/comptabiliteTypes.js';
import { resoudreCompteImmoPcg } from '../../../lib/comptabilite/planComptableImmoListes.js';
import { toast } from '../../../lib/toastService.js';
import { immoS } from './immoUiStyles.js';

const PLAN_PREVIEW_MAX = 8;
const DUREE_RAPIDES = [3, 5, 10, 20];

function snapshotTextFields(fiche) {
  return {
    libelle: fiche?.libelle || '',
    fournisseur: fiche?.fournisseur || '',
    pieceFacture: fiche?.pieceFacture || '',
    numeroInterne: fiche?.numeroInterne || '',
  };
}

function snapshotComptes(fiche) {
  return {
    compteImmo: fiche?.compteImmo || '',
    compteAmort: fiche?.compteAmort || '',
    compteDotation: fiche?.compteDotation || '',
  };
}

export default function ImmoFicheEditor({
  f,
  compta,
  readOnly,
  periode,
  onPatchEssentiel,
  onPatchLight,
  onPatchRow,
  onGenererAcquisition,
  onSupprimer,
  onSupprimerEtRecreer,
  suppression,
  onSuggererComptes,
}) {
  const formRef = useRef(null);
  const libelleRef = useRef(null);
  const compteFocusRef = useRef(null);
  const [planOpen, setPlanOpen] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [textDraft, setTextDraft] = useState(() => snapshotTextFields(f));
  const [compteDraft, setCompteDraft] = useState(() => snapshotComptes(f));

  useEffect(() => {
    setTextDraft(snapshotTextFields(f));
    setCompteDraft(snapshotComptes(f));
    compteFocusRef.current = null;
    setPlanOpen(false);
    setOptionsOpen(false);
    if (!readOnly && libelleRef.current) {
      requestAnimationFrame(() => libelleRef.current?.focus());
    }
  }, [f?.id, readOnly]);

  useEffect(() => {
    if (compteFocusRef.current) return;
    setCompteDraft(snapshotComptes(f));
  }, [f.compteImmo, f.compteAmort, f.compteDotation]);

  const flushTextDraft = () => {
    if (!onPatchLight) return;
    onPatchLight(f.id, {
      libelle: textDraft.libelle,
      fournisseur: textDraft.fournisseur,
      pieceFacture: textDraft.pieceFacture,
      numeroInterne: textDraft.numeroInterne,
    });
  };

  const flushCompteField = (field) => {
    const draft = String(compteDraft[field] ?? '').trim();
    const stored = String(f[field] ?? '').trim();

    if (!draft) {
      if (stored) onPatchEssentiel(f.id, { [field]: '' });
      return;
    }

    if (!compta) return;

    const resolved = resoudreCompteImmoPcg(compta, draft, field);
    if (!resolved.ok) {
      toast.error(resolved.error);
      setCompteDraft((d) => ({ ...d, [field]: f[field] ?? '' }));
      return;
    }

    if (resolved.numero !== stored) {
      setCompteDraft((d) => ({ ...d, [field]: resolved.numero }));
      onPatchEssentiel(f.id, { [field]: resolved.numero });
      return;
    }

    if (resolved.numero !== draft) {
      setCompteDraft((d) => ({ ...d, [field]: resolved.numero }));
    }
  };

  const onCompteFocus = (field) => {
    compteFocusRef.current = field;
  };

  const onCompteBlur = (field) => {
    compteFocusRef.current = null;
    flushCompteField(field);
  };

  const onFormKeyDownCapture = (e) => {
    if (e.key !== 'Enter' && e.key !== 'Tab') return;
    const field = e.target?.getAttribute?.('data-immo-field');
    if (!field) return;
    handleImmoFieldKeyDown(e, formRef.current, field);
  };

  const ficheAffichee = useMemo(
    () => ({
      ...f,
      libelle: textDraft.libelle,
      fournisseur: textDraft.fournisseur,
      pieceFacture: textDraft.pieceFacture,
      numeroInterne: textDraft.numeroInterne,
      compteImmo: compteDraft.compteImmo,
      compteAmort: compteDraft.compteAmort,
      compteDotation: compteDraft.compteDotation,
    }),
    [f, textDraft, compteDraft],
  );

  const validation = compta ? validerFicheImmobilisation(compta, ficheAffichee) : { ok: false, errors: [] };
  const { synthese } = compta ? recalculerFicheImmobilisation(compta, ficheAffichee) : { synthese: {} };
  const categorieCompte = categoriserImmoParCompteNumero(compteDraft.compteImmo);
  const amortissable = categorieCompte ? categorieCompte !== 'financiere' : ficheAffichee.typeId !== 'financiere';
  const vnc = vncFiche(ficheAffichee);
  const plan = useMemo(
    () => (amortissable ? calculerPlanAmortissement(ficheAffichee) : []),
    [ficheAffichee, amortissable],
  );
  const planPreview = plan.slice(0, PLAN_PREVIEW_MAX);

  return (
    <article id={`immo-fiche-${f.id}`} style={{ ...immoS.panel, scrollMarginTop: 12 }}>
      <header
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          alignItems: 'center',
          marginBottom: 10,
          paddingBottom: 8,
          borderBottom: '1px solid var(--nv-border)',
        }}
      >
        <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, flex: '1 1 160px' }}>
          {textDraft.libelle || 'Nouvelle immobilisation'}
        </h3>
        {!readOnly ? (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <ComptaButton
              variant="ghost"
              size="sm"
              disabled={!suppression?.ok || f.statut === IMMO_STATUT.SORTI}
              title={suppression?.error || 'Supprimer'}
              onClick={() => onSupprimer(f.id)}
            >
              Supprimer
            </ComptaButton>
            {onSupprimerEtRecreer ? (
              <ComptaButton
                variant="ghost"
                size="sm"
                disabled={!suppression?.ok || f.statut === IMMO_STATUT.SORTI}
                title={suppression?.error || 'Supprimer et recréer'}
                onClick={() => onSupprimerEtRecreer(f.id)}
              >
                Recréer
              </ComptaButton>
            ) : null}
          </div>
        ) : null}
      </header>

      <div ref={formRef} style={immoS.gridSaisie} onKeyDownCapture={onFormKeyDownCapture}>
        <div style={{ gridColumn: '1 / -1' }}>
          <label style={immoS.labelCompact}>Libellé</label>
          <input
            ref={libelleRef}
            style={immoS.inputCompact}
            disabled={readOnly}
            data-immo-field="libelle"
            value={textDraft.libelle}
            placeholder="Matériel, logiciel…"
            onChange={(e) => setTextDraft((d) => ({ ...d, libelle: e.target.value }))}
            onBlur={flushTextDraft}
          />
        </div>

        <div>
          <label style={immoS.labelCompact}>Date</label>
          <ComptaDateInput
            dataImmoField="date"
            value={f.dateMiseEnService || f.dateAcquisition}
            disabled={readOnly}
            periode={periode}
            showHint={false}
            showTodayButton={false}
            showCalendar={false}
            style={{ padding: '5px 7px', fontSize: 13 }}
            onChange={(ymd) =>
              onPatchEssentiel(f.id, { dateMiseEnService: ymd, dateAcquisition: ymd })
            }
          />
        </div>

        <div>
          <label style={immoS.labelCompact}>Valeur HT</label>
          <ComptaMontantInput
            dataImmoField="valeurOrigine"
            value={f.valeurOrigine}
            disabled={readOnly}
            placeholder="0"
            style={{ padding: '5px 7px', fontSize: 13 }}
            onChange={(v) => onPatchEssentiel(f.id, { valeurOrigine: v })}
          />
        </div>

        <div>
          <label style={immoS.labelCompact}>Fournisseur</label>
          <input
            style={immoS.inputCompact}
            disabled={readOnly}
            data-immo-field="fournisseur"
            value={textDraft.fournisseur}
            placeholder="Raison sociale"
            onChange={(e) => setTextDraft((d) => ({ ...d, fournisseur: e.target.value }))}
            onBlur={flushTextDraft}
          />
        </div>

        <div>
          <label style={immoS.labelCompact} title="Plan comptable PCG — classe 2">
            Compte immo. (2, PCG)
          </label>
          <ComptaCompteInput
            dataImmoField="compteImmo"
            padOnBlur={false}
            value={compteDraft.compteImmo}
            disabled={readOnly}
            list="immo-comptes-pcg-list"
            placeholder=""
            style={{ padding: '5px 7px', fontSize: 13 }}
            onFocus={() => onCompteFocus('compteImmo')}
            onBlur={() => onCompteBlur('compteImmo')}
            onChange={(v) => setCompteDraft((d) => ({ ...d, compteImmo: v }))}
          />
        </div>

        {amortissable ? (
          <>
            <div>
              <label style={immoS.labelCompact} title="Plan comptable PCG — classe 28">
                Amort. (28, PCG)
              </label>
              <ComptaCompteInput
                dataImmoField="compteAmort"
                padOnBlur={false}
                value={compteDraft.compteAmort}
                disabled={readOnly}
                list="immo-amort-pcg-list"
                placeholder=""
                style={{ padding: '5px 7px', fontSize: 13 }}
                onFocus={() => onCompteFocus('compteAmort')}
                onBlur={() => onCompteBlur('compteAmort')}
                onChange={(v) => setCompteDraft((d) => ({ ...d, compteAmort: v }))}
              />
            </div>
            <div>
              <label style={immoS.labelCompact} title="Plan comptable PCG — compte 681">
                Dotation (681, PCG)
              </label>
              <ComptaCompteInput
                dataImmoField="compteDotation"
                padOnBlur={false}
                value={compteDraft.compteDotation}
                disabled={readOnly}
                list="immo-dotation-pcg-list"
                placeholder=""
                style={{ padding: '5px 7px', fontSize: 13 }}
                onFocus={() => onCompteFocus('compteDotation')}
                onBlur={() => onCompteBlur('compteDotation')}
                onChange={(v) => setCompteDraft((d) => ({ ...d, compteDotation: v }))}
              />
            </div>
            <div>
              <label style={immoS.labelCompact}>Durée (ans)</label>
              <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                <input
                  style={{ ...immoS.inputCompact, width: 52, textAlign: 'center', flex: '0 0 auto' }}
                  type="number"
                  min={1}
                  max={99}
                  disabled={readOnly}
                  data-immo-field="dureeAnnees"
                  value={dureeAnneesFromFiche(f)}
                  onChange={(e) =>
                    onPatchEssentiel(f.id, {
                      dureeMois: dureeMoisFromAnnees(Math.max(1, parseInt(e.target.value, 10) || 1)),
                    })
                  }
                />
                {!readOnly
                  ? DUREE_RAPIDES.map((ans) => (
                      <button
                        key={ans}
                        type="button"
                        title={`${ans} ans`}
                        style={{
                          padding: '4px 6px',
                          fontSize: 10,
                          fontWeight: 600,
                          border: '1px solid var(--nv-border)',
                          borderRadius: 4,
                          background:
                            dureeAnneesFromFiche(f) === ans ? '#ecfdf5' : '#fff',
                          cursor: 'pointer',
                        }}
                        onClick={() => onPatchEssentiel(f.id, { dureeMois: dureeMoisFromAnnees(ans) })}
                      >
                        {ans}
                      </button>
                    ))
                  : null}
              </div>
            </div>
            <div>
              <label style={immoS.labelCompact}>Mode</label>
              <select
                style={{ ...immoS.inputCompact, padding: '5px 6px' }}
                disabled={readOnly}
                value={f.modeAmort || 'lineaire'}
                onChange={(e) => onPatchEssentiel(f.id, { modeAmort: e.target.value })}
              >
                {IMMO_AMORT_MODE_OPTIONS.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        ) : null}

        <div>
          <label style={immoS.labelCompact}>N° facture</label>
          <input
            style={immoS.inputCompact}
            disabled={readOnly}
            data-immo-field="pieceFacture"
            value={textDraft.pieceFacture}
            placeholder="Facultatif"
            onChange={(e) => setTextDraft((d) => ({ ...d, pieceFacture: e.target.value }))}
            onBlur={flushTextDraft}
          />
        </div>

        {!readOnly && onSuggererComptes && amortissable ? (
          <div style={{ gridColumn: '1 / -1' }}>
            <ComptaButton variant="ghost" size="sm" onClick={() => onSuggererComptes(f.id)}>
              Suggérer 28 / 681
            </ComptaButton>
          </div>
        ) : null}

        <div style={{ gridColumn: '1 / -1', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
          {amortissable ? (
            <label style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input
                type="checkbox"
                disabled={readOnly}
                checked={f.decomposer !== false}
                onChange={(e) => onPatchEssentiel(f.id, { decomposer: e.target.checked })}
              />
              Prorata 1<sup>er</sup> mois
            </label>
          ) : null}
          <label style={{ fontSize: 11, display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              disabled={readOnly}
              checked={Boolean(f.decomposerTva)}
              onChange={(e) => onPatchEssentiel(f.id, { decomposerTva: e.target.checked })}
            />
            HT + TVA
          </label>
          <button
            type="button"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--nv-accent, #0d9488)',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0,
            }}
            onClick={() => setOptionsOpen((o) => !o)}
          >
            {optionsOpen ? '▾ Options' : '▸ Options'}
          </button>
        </div>

        {optionsOpen ? (
          <div
            style={{
              ...immoS.gridSaisie,
              gridColumn: '1 / -1',
              paddingTop: 8,
              borderTop: '1px solid var(--nv-border)',
            }}
          >
            <div>
              <label style={immoS.labelCompact}>Valeur résiduelle</label>
              <ComptaMontantInput
                value={f.valeurResiduelle}
                disabled={readOnly}
                allowEmpty
                style={{ padding: '5px 7px', fontSize: 13 }}
                onChange={(v) => onPatchEssentiel(f.id, { valeurResiduelle: v === '' ? 0 : v })}
              />
            </div>
            <div>
              <label style={immoS.labelCompact}>N° interne</label>
              <input
                style={immoS.inputCompact}
                disabled={readOnly}
                value={textDraft.numeroInterne}
                onChange={(e) => setTextDraft((d) => ({ ...d, numeroInterne: e.target.value }))}
                onBlur={flushTextDraft}
              />
            </div>
            <div>
              <label style={immoS.labelCompact}>Compte fournisseur</label>
              <ComptaCompteInput
                padOnBlur={false}
                value={f.compteFournisseur || ''}
                disabled={readOnly}
                placeholder=""
                style={{ padding: '5px 7px', fontSize: 13 }}
                onChange={(v) => onPatchLight?.(f.id, { compteFournisseur: v || '404000' })}
              />
            </div>
          </div>
        ) : null}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          marginTop: 12,
          fontSize: 12,
          color: 'var(--nv-muted)',
        }}
      >
        <span>
          VNC <strong style={{ color: 'inherit' }}>{formatMontant(vnc)}</strong>
        </span>
        <span>
          Base <strong style={{ color: 'inherit' }}>{formatMontant(synthese.baseAmortissable || 0)}</strong>
        </span>
        <span>
          TTC <strong style={{ color: 'inherit' }}>{formatMontant(synthese.ttcAcquisition || 0)}</strong>
        </span>
      </div>

      {!validation.ok && validation.errors?.length ? (
        <p style={{ margin: '8px 0 0', fontSize: 11, color: '#b45309' }}>{validation.errors.join(' · ')}</p>
      ) : null}

      {!readOnly ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 12, alignItems: 'center' }}>
          <ComptaButton
            variant="primary"
            size="sm"
            disabled={!validation.ok || Boolean(f.saisieAcquisitionId) || f.statut === IMMO_STATUT.SORTI}
            onClick={() => {
              flushTextDraft();
              onGenererAcquisition(f.id);
            }}
          >
            Générer acquisition
          </ComptaButton>
          {plan.length > 0 ? (
            <button
              type="button"
              style={{
                background: 'none',
                border: 'none',
                fontSize: 12,
                color: 'var(--nv-accent, #0d9488)',
                fontWeight: 600,
                cursor: 'pointer',
              }}
              onClick={() => setPlanOpen((o) => !o)}
            >
              {planOpen ? 'Masquer le plan' : `Voir le plan (${plan.length} mois)`}
            </button>
          ) : null}
        </div>
      ) : null}

      {planOpen && planPreview.length > 0 ? (
        <div
          style={{
            marginTop: 10,
            overflowX: 'auto',
            border: '1px solid var(--nv-border)',
            borderRadius: 8,
            maxHeight: 200,
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
            <thead>
              <tr>
                <th style={immoS.th}>Période</th>
                <th style={{ ...immoS.th, textAlign: 'right' }}>Dotation</th>
              </tr>
            </thead>
            <tbody>
              {planPreview.map((p) => (
                <tr key={p.periodeYm}>
                  <td style={immoS.td}>{p.periodeYm}</td>
                  <td style={{ ...immoS.td, textAlign: 'right' }}>{formatMontant(p.montant)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
}
