import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatMontant, round2 } from '../lib/comptabilite/comptabiliteTypes.js';
import { buildRapprochementFormulaire } from '../lib/comptabilite/declarationTva.js';
import {
  appliquerRegularisationTva,
  mergeDeclarationTvaPeriode,
  runControleTva,
} from '../lib/comptabilite/controleTva.js';
import { ASSIETTE_TVA } from '../lib/comptabilite/fiscalTvaAssiette.js';
import CorrigerPlanPcgPanel from './CorrigerPlanPcgPanel.jsx';
import { NV } from '../theme/nativeViewStyles';
import ComptaButton from './compta/ComptaButton.jsx';

const S = {
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    borderBottom: '2px solid var(--nv-border, #e2e8f0)',
    fontSize: 12,
    fontWeight: 700,
    color: 'var(--nv-muted, #64748b)',
    background: '#f8fafc',
  },
  td: {
    padding: '10px 12px',
    borderBottom: '1px solid #f1f5f9',
    fontSize: 13,
    verticalAlign: 'top',
  },
  badge: (niveau) => {
    const map = {
      ok: { bg: '#ecfdf5', color: '#047857' },
      warn: { bg: '#fffbeb', color: '#b45309' },
      error: { bg: '#fef2f2', color: '#b91c1c' },
      info: { bg: '#eff6ff', color: '#1d4ed8' },
    };
    const x = map[niveau] || map.info;
    return {
      display: 'inline-block',
      padding: '2px 10px',
      borderRadius: 999,
      fontSize: 11,
      fontWeight: 700,
      background: x.bg,
      color: x.color,
    };
  },
  inputDecl: {
    width: '100%',
    maxWidth: 120,
    padding: '6px 8px',
    borderRadius: 6,
    border: '1px solid var(--nv-border, #e2e8f0)',
    fontSize: 13,
    fontFamily: 'monospace',
    textAlign: 'right',
  },
  select: {
    padding: '8px 12px',
    borderRadius: 8,
    border: '1px solid var(--nv-border, #e2e8f0)',
    fontSize: 14,
    minWidth: 200,
  },
  input: {
    width: '100%',
    padding: '8px 10px',
    borderRadius: 8,
    border: '1px solid var(--nv-border, #e2e8f0)',
    fontSize: 13,
    boxSizing: 'border-box',
  },
};

function BadgeNiveau({ niveau }) {
  const labels = { ok: 'OK', warn: 'Écart', error: 'Alerte', info: 'Info' };
  return <span style={S.badge(niveau)}>{labels[niveau] || niveau}</span>;
}

function formatValeurCalcul(etape) {
  if (etape.value == null || etape.value === '') return '—';
  if (etape.unite === '%') return `${etape.value} %`;
  if (etape.unite === 'lignes') return String(etape.value);
  return formatMontant(etape.value);
}

function DetailCalculEcart({ controle }) {
  if (!controle?.calculDetail?.length) return null;
  return (
    <div
      style={{
        marginTop: 10,
        padding: 12,
        borderRadius: 8,
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
      }}
    >
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--nv-muted)', marginBottom: 8 }}>
        Détail du calcul — {controle.titre}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
        <thead>
          <tr>
            <th style={{ ...S.th, padding: '6px 8px' }}>Étape</th>
            <th style={{ ...S.th, padding: '6px 8px' }}>Formule</th>
            <th style={{ ...S.th, padding: '6px 8px', textAlign: 'right' }}>Montant</th>
          </tr>
        </thead>
        <tbody>
          {controle.calculDetail.map((etape, i) => (
            <tr
              key={i}
              style={etape.highlight ? { background: '#ecfdf5', fontWeight: 700 } : undefined}
            >
              <td style={{ ...S.td, padding: '6px 8px' }}>{etape.label}</td>
              <td style={{ ...S.td, padding: '6px 8px', color: 'var(--nv-muted)' }}>
                {etape.formule}
                {etape.note ? (
                  <div style={{ fontSize: 11, marginTop: 2, fontStyle: 'italic' }}>{etape.note}</div>
                ) : null}
              </td>
              <td
                style={{
                  ...S.td,
                  padding: '6px 8px',
                  textAlign: 'right',
                  fontFamily: 'monospace',
                }}
              >
                {formatValeurCalcul(etape)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableauVentilation({ ventilation }) {
  if (!ventilation?.lignes?.length) {
    return (
      <p style={{ fontSize: 14, color: 'var(--nv-muted)' }}>
        Aucune TVA ventilée par taux sur la période (libellés « TVA x % — CODE » attendus).
      </p>
    );
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
        <thead>
          <tr>
            <th style={S.th}>Code</th>
            <th style={S.th}>Taux</th>
            <th style={{ ...S.th, textAlign: 'right' }}>HT ventes</th>
            <th style={{ ...S.th, textAlign: 'right' }}>TVA collectée</th>
            <th style={{ ...S.th, textAlign: 'right' }}>HT achats</th>
            <th style={{ ...S.th, textAlign: 'right' }}>TVA déductible</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Écritures</th>
          </tr>
        </thead>
        <tbody>
          {ventilation.lignes.map((r) => (
            <tr key={r.code}>
              <td style={{ ...S.td, fontWeight: 600 }}>{r.code}</td>
              <td style={S.td}>{r.taux != null ? `${r.taux} %` : '—'}</td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(r.htVentes)}
              </td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(r.tvaCollectee + (r.tvaCollecteeIntra || 0))}
              </td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(r.htAchats)}
              </td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(r.tvaDeductible)}
              </td>
              <td style={{ ...S.td, textAlign: 'right' }}>{r.nbEcritures}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3} style={{ ...S.td, fontWeight: 700 }}>
              Total
            </td>
            <td style={{ ...S.td, textAlign: 'right', fontWeight: 700, fontFamily: 'monospace' }}>
              {formatMontant(ventilation.totalTvaCollectee)}
            </td>
            <td style={S.td} />
            <td style={{ ...S.td, textAlign: 'right', fontWeight: 700, fontFamily: 'monospace' }}>
              {formatMontant(ventilation.totalTvaDeductible)}
            </td>
            <td style={S.td} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function TableauRapprochement({ rapprochement, readOnly, declareDraft, onDeclareChange }) {
  if (!rapprochement?.lignes?.length) return null;
  const auto = rapprochement.montantsDeclareComptes || {};
  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 820 }}>
        <thead>
          <tr>
            <th style={S.th}>Case</th>
            <th style={S.th}>Libellé</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Théorique</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Déclaré (445…)</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Écart</th>
            <th style={S.th}>Statut</th>
          </tr>
        </thead>
        <tbody>
          {rapprochement.lignes.map((l) => {
            const isInfo = l.type === 'info';
            const draftVal = declareDraft[l.case] ?? '';
            const autoVal = auto[l.case];
            const showEcart = !isInfo && l.declare != null;
            return (
              <tr
                key={l.case}
                style={l.highlight ? { background: '#f0fdf4' } : undefined}
              >
                <td style={{ ...S.td, fontFamily: 'monospace', fontWeight: 700 }}>{l.case}</td>
                <td style={S.td}>
                  {l.libelle}
                  {l.declareSource === 'manuel' ? (
                    <span
                      style={{
                        marginLeft: 6,
                        fontSize: 10,
                        color: '#b45309',
                        fontWeight: 600,
                      }}
                    >
                      corrigé
                    </span>
                  ) : null}
                </td>
                <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                  {isInfo && l.unite === 'lignes' ? l.compta : formatMontant(l.compta)}
                </td>
                <td style={{ ...S.td, textAlign: 'right' }}>
                  {isInfo ? (
                    '—'
                  ) : readOnly ? (
                    <span style={{ fontFamily: 'monospace' }} title="Issu des comptes TVA 445…">
                      {l.declare != null ? formatMontant(l.declare) : '—'}
                    </span>
                  ) : (
                    <div>
                      <span
                        style={{
                          fontFamily: 'monospace',
                          fontSize: 11,
                          color: 'var(--nv-muted)',
                          display: 'block',
                          marginBottom: 2,
                        }}
                        title="Montant lu sur les comptes TVA"
                      >
                        Auto : {autoVal != null ? formatMontant(autoVal) : '—'}
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        style={S.inputDecl}
                        value={draftVal}
                        placeholder={autoVal != null ? String(autoVal).replace('.', ',') : '—'}
                        title="Correction manuelle (optionnelle)"
                        onChange={(e) => onDeclareChange(l.case, e.target.value)}
                      />
                    </div>
                  )}
                </td>
                <td
                  style={{
                    ...S.td,
                    textAlign: 'right',
                    fontFamily: 'monospace',
                    color:
                      showEcart && !l.ok
                        ? '#b45309'
                        : showEcart && l.ok
                          ? '#047857'
                          : undefined,
                  }}
                >
                  {showEcart ? formatMontant(l.ecart) : '—'}
                </td>
                <td style={S.td}>
                  {showEcart ? (
                    <BadgeNiveau niveau={l.ok ? 'ok' : 'warn'} />
                  ) : (
                    <BadgeNiveau niveau="info" />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function compteurControles(controles) {
  const list = controles || [];
  return {
    ok: list.filter((c) => c.niveau === 'ok').length,
    warn: list.filter((c) => c.niveau === 'warn').length,
    error: list.filter((c) => c.niveau === 'error').length,
    info: list.filter((c) => c.niveau === 'info').length,
    total: list.length,
  };
}

function CarteKpi({ label, value, accent }) {
  const isNum = typeof value === 'number';
  return (
    <div
      style={{
        padding: 12,
        borderRadius: 10,
        border: `1px solid ${accent ? accent.border : 'var(--nv-border, #e2e8f0)'}`,
        background: accent?.bg || '#f8fafc',
      }}
    >
      <div style={{ fontSize: 11, color: 'var(--nv-muted)', marginBottom: 4 }}>{label}</div>
      <div
        style={{
          fontSize: 16,
          fontWeight: 700,
          fontVariantNumeric: 'tabular-nums',
          color: accent?.color,
        }}
      >
        {isNum ? formatMontant(value) : value ?? '—'}
      </div>
    </div>
  );
}

function BandeauSynthese({ rapport, stats }) {
  const net = rapport.analyseComptes?.synthese;
  const ecartsDecl = rapport.rapprochement?.nbEcarts ?? 0;
  return (
    <div
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 10,
        alignItems: 'center',
        padding: '12px 14px',
        borderRadius: 10,
        background: '#f0fdfa',
        border: '1px solid #99f6e4',
        marginBottom: 20,
      }}
    >
      <span style={{ fontSize: 13, fontWeight: 700, color: '#0f766e' }}>Synthèse période</span>
      <BadgeNiveau niveau="ok" />
      <span style={{ fontSize: 12 }}>{stats.ok} OK</span>
      {stats.warn > 0 ? (
        <>
          <BadgeNiveau niveau="warn" />
          <span style={{ fontSize: 12 }}>{stats.warn} écart(s)</span>
        </>
      ) : null}
      {stats.error > 0 ? (
        <>
          <BadgeNiveau niveau="error" />
          <span style={{ fontSize: 12 }}>{stats.error} alerte(s)</span>
        </>
      ) : null}
      {ecartsDecl > 0 ? (
        <span style={{ fontSize: 12, color: '#b45309', marginLeft: 4 }}>
          · {ecartsDecl} écart(s) {rapport.formulaire}
        </span>
      ) : null}
      {net ? (
        <span style={{ fontSize: 12, marginLeft: 'auto', fontFamily: 'monospace' }}>
          TVA nette (445…) :{' '}
          <strong>{formatMontant(net.netDue > 0 ? net.netDue : net.credit)}</strong>
          {net.netDue > 0 ? ' due' : net.credit > 0 ? ' crédit' : ''}
        </span>
      ) : null}
    </div>
  );
}

function TableauControles({ controles, titre, showAssietteFiscale }) {
  if (!controles?.length) {
    return (
      <p style={{ fontSize: 14, color: 'var(--nv-muted)', marginBottom: 24 }}>
        Aucun contrôle dans cette section.
      </p>
    );
  }
  return (
    <div style={{ overflowX: 'auto', marginBottom: 24 }}>
      {titre ? (
        <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>{titre}</h3>
      ) : null}
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
        <thead>
          <tr>
            <th style={S.th}>Statut</th>
            <th style={S.th}>Contrôle</th>
            <th style={S.th}>Détail</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Écart</th>
          </tr>
        </thead>
        <tbody>
          {controles.map((c) => (
            <tr key={c.id}>
              <td style={S.td}>
                <BadgeNiveau niveau={c.niveau} />
              </td>
              <td style={{ ...S.td, fontWeight: 600 }}>
                {c.titre}
                {showAssietteFiscale && c.assietteFiscale ? (
                  <span
                    style={{
                      display: 'inline-block',
                      marginLeft: 8,
                      padding: '2px 8px',
                      borderRadius: 999,
                      fontSize: 10,
                      fontWeight: 700,
                      background: '#ccfbf1',
                      color: '#0f766e',
                    }}
                  >
                    Assiette fiscale
                  </span>
                ) : null}
              </td>
              <td style={{ ...S.td, color: 'var(--nv-muted)', lineHeight: 1.45 }}>{c.detail}</td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {typeof c.ecart === 'number' ? formatMontant(c.ecart) : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SectionComptesHorsPlan({ comptesHorsPlan, readOnly, onCorriger }) {
  if (!comptesHorsPlan?.length) return null;
  return (
    <div
      style={{
        marginTop: 14,
        padding: 14,
        borderRadius: 10,
        background: '#fef2f2',
        border: '1px solid #fecaca',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          marginBottom: 10,
        }}
      >
        <p style={{ fontSize: 13, fontWeight: 700, color: '#b91c1c', margin: 0 }}>
          Comptes hors plan PCG ({comptesHorsPlan.length})
        </p>
        {!readOnly && onCorriger ? (
          <ComptaButton variant="primary" onClick={onCorriger}>
            Corriger à la chaîne
          </ComptaButton>
        ) : null}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 360 }}>
          <thead>
            <tr>
              <th style={S.th}>N° compte</th>
              <th style={{ ...S.th, textAlign: 'right' }}>Mouvements</th>
              <th style={S.th}>Variantes saisies</th>
            </tr>
          </thead>
          <tbody>
            {comptesHorsPlan.map((c) => (
              <tr key={c.numero}>
                <td style={{ ...S.td, fontFamily: 'monospace', fontWeight: 700, color: '#b91c1c' }}>
                  {c.numero}
                </td>
                <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>{c.nbMouvements}</td>
                <td style={{ ...S.td, color: 'var(--nv-muted)', fontSize: 12 }}>
                  {c.numerosBruts?.length ? c.numerosBruts.join(', ') : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p style={{ fontSize: 12, color: '#991b1b', marginTop: 10, marginBottom: 0, lineHeight: 1.45 }}>
        Transférez les écritures vers un compte du plan ou ajoutez le compte au plan PCG via{' '}
        <strong>Corriger à la chaîne</strong>.
      </p>
    </div>
  );
}

const IDS_CONTROLES_CA = ['facturation-ca-tva', 'encaissement-paiements-tva'];

function SectionControlesChiffreAffaires({ controles, assietteLabel }) {
  const controlesCa = IDS_CONTROLES_CA.map((id) => controles.find((c) => c.id === id)).filter(
    Boolean,
  );
  if (!controlesCa.length) return null;

  return (
    <div style={{ marginBottom: 24 }}>
      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 6 }}>
        Contrôle du chiffre d’affaires
      </h3>
      <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 14, lineHeight: 1.45 }}>
        Les deux assiettes sont calculées sur la période :{' '}
        <strong>facturation</strong> (CA HT comptes 70…) et{' '}
        <strong>encaissement</strong> (base TTC 411 / 418). Assiette fiscale retenue :{' '}
        <strong>{assietteLabel}</strong>.
      </p>
      <TableauControles controles={controlesCa} showAssietteFiscale />
    </div>
  );
}

function formatSolde(montant, sens) {
  if (montant == null || montant === 0) return '—';
  return `${formatMontant(montant)} ${sens !== '—' ? sens : ''}`.trim();
}

function TableauSoldesPeriode({ soldesPeriode }) {
  if (!soldesPeriode?.lignes?.length) {
    return (
      <p style={{ fontSize: 14, color: 'var(--nv-muted)' }}>
        Sélectionnez une période pour afficher les soldes début / fin.
      </p>
    );
  }
  return (
    <div style={{ overflowX: 'auto' }}>
      <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginBottom: 10 }}>
        Période {soldesPeriode.dateDebut} → {soldesPeriode.dateFin} — soldes cumulés depuis
        l’ouverture du grand livre chargé.
      </p>
      <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 720 }}>
        <thead>
          <tr>
            <th style={S.th}>Poste</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Solde début</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Débit période</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Crédit période</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Solde fin</th>
          </tr>
        </thead>
        <tbody>
          {soldesPeriode.lignes.map((l) => (
            <tr key={l.id}>
              <td style={{ ...S.td, fontWeight: 600 }}>{l.libelle}</td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatSolde(l.soldeDebut, l.soldeDebutSens)}
              </td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(l.debitPeriode)}
              </td>
              <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                {formatMontant(l.creditPeriode)}
              </td>
              <td
                style={{
                  ...S.td,
                  textAlign: 'right',
                  fontFamily: 'monospace',
                  fontWeight: 700,
                }}
              >
                {formatSolde(l.soldeFin, l.soldeFinSens)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TableauComptesTva({ analyseComptes }) {
  if (!analyseComptes?.parCompte?.length) {
    return (
      <p style={{ fontSize: 14, color: 'var(--nv-muted)' }}>
        Aucun mouvement sur les comptes TVA (445…) sur cette période.
      </p>
    );
  }
  const syn = analyseComptes.synthese || {};
  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: 10,
          marginBottom: 12,
        }}
      >
        {[
          ['Collectée', syn.totalCollectee],
          ['Déductible', syn.totalDeductible],
          ['Net due', syn.netDue],
          ['Crédit', syn.credit],
        ].map(([lab, val]) => (
          <div
            key={lab}
            style={{
              padding: 10,
              borderRadius: 8,
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
              fontSize: 12,
            }}
          >
            <div style={{ color: 'var(--nv-muted)' }}>{lab}</div>
            <div style={{ fontWeight: 700, fontFamily: 'monospace' }}>{formatMontant(val)}</div>
          </div>
        ))}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
          <thead>
            <tr>
              <th style={S.th}>Compte</th>
            <th style={S.th}>Famille</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Solde début</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Débit période</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Crédit période</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Solde fin</th>
            <th style={{ ...S.th, textAlign: 'right' }}>Lignes</th>
            </tr>
          </thead>
          <tbody>
            {analyseComptes.parCompte.map((c) => (
              <tr key={c.compteNumero}>
                <td style={{ ...S.td, fontFamily: 'monospace', fontWeight: 600 }}>
                  {c.compteNumero}
                </td>
                <td style={{ ...S.td, fontSize: 12, color: 'var(--nv-muted)' }}>{c.famille}</td>
                <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                  {formatSolde(c.soldeDebut, c.soldeDebutSens)}
                </td>
                <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                  {formatMontant(c.debitPeriode ?? c.debit)}
                </td>
                <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                  {formatMontant(c.creditPeriode ?? c.credit)}
                </td>
                <td
                  style={{
                    ...S.td,
                    textAlign: 'right',
                    fontFamily: 'monospace',
                    fontWeight: 600,
                  }}
                >
                  {formatSolde(c.soldeFin, c.soldeFinSens) !== '—'
                    ? formatSolde(c.soldeFin, c.soldeFinSens)
                    : formatMontant(Math.abs(c.net)) + (c.net < 0 ? ' C' : c.net > 0 ? ' D' : '')}
                </td>
                <td style={{ ...S.td, textAlign: 'right' }}>{c.nbLignes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function ControleTvaPanel({
  compta,
  fiscal,
  exerciceSnap,
  readOnly,
  savingCorrections,
  onApplyRegularisation,
  onUpdateCompta,
  onSaveCorrections,
  onPurgeDoublonsOd,
}) {
  const [appliedIds, setAppliedIds] = useState(() => new Set());
  const [periodeId, setPeriodeId] = useState('');
  const [declareDraft, setDeclareDraft] = useState({});
  const [modePlan, setModePlan] = useState('resume');

  const dateFin = exerciceSnap?.dateFin
    ? String(exerciceSnap.dateFin).slice(0, 10)
    : undefined;
  const dateDebut = exerciceSnap?.dateDebut
    ? String(exerciceSnap.dateDebut).slice(0, 10)
    : undefined;

  const rapportBase = useMemo(
    () =>
      runControleTva(compta, fiscal, {
        dateRegularisation: dateFin,
        exercice: { dateDebut, dateFin },
      }),
    [compta, fiscal, dateFin, dateDebut],
  );

  const periodeEffective = useMemo(() => {
    if (periodeId && rapportBase.periodes?.length) {
      return rapportBase.periodes.find((p) => p.id === periodeId) || rapportBase.periode;
    }
    return rapportBase.periode;
  }, [periodeId, rapportBase]);

  const rapport = useMemo(
    () =>
      runControleTva(compta, fiscal, {
        dateRegularisation: dateFin,
        exercice: { dateDebut, dateFin },
        periodeId: periodeEffective?.id,
      }),
    [compta, fiscal, dateFin, dateDebut, periodeEffective?.id],
  );

  const initDeclareDraft = useCallback(() => {
    const pid = rapport.periode?.id;
    const auto = rapport.rapprochement?.montantsDeclareComptes || {};
    const store = compta?.parametres?.declarationsTva?.[pid]?.corrections || {};
    const keys = new Set([...Object.keys(auto), ...Object.keys(store)]);
    setDeclareDraft(
      Object.fromEntries(
        [...keys].map((k) => [
          k,
          store[k] != null
            ? String(store[k]).replace('.', ',')
            : auto[k] != null
              ? String(auto[k]).replace('.', ',')
              : '',
        ]),
      ),
    );
  }, [compta, rapport.periode?.id, rapport.rapprochement?.montantsDeclareComptes]);

  useEffect(() => {
    initDeclareDraft();
  }, [initDeclareDraft]);

  useEffect(() => {
    if (rapport.applicable) setModePlan('resume');
  }, [rapport.applicable]);

  const declareParsed = useMemo(() => {
    const auto = rapport.rapprochement?.montantsDeclareComptes || {};
    const corrections = {};
    for (const [k, v] of Object.entries(declareDraft)) {
      const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
      if (!s) continue;
      const n = parseFloat(s);
      if (Number.isNaN(n)) continue;
      const autoN = auto[k];
      if (autoN == null || Math.abs(round2(n - autoN)) > 0.001) {
        corrections[k] = n;
      }
    }
    return corrections;
  }, [declareDraft, rapport.rapprochement?.montantsDeclareComptes]);

  const rapprochementLive = useMemo(() => {
    if (!rapport.ventilation || !rapport.formulaire || !rapport.analyseComptes) {
      return rapport.rapprochement;
    }
    return buildRapprochementFormulaire(
      rapport.formulaire,
      rapport.ventilation,
      rapport.indicateurs,
      rapport.analyseComptes,
      declareParsed,
    );
  }, [rapport, declareParsed]);

  const assietteLabel =
    rapport.assiette === ASSIETTE_TVA.ENCAISSEMENT
      ? 'TVA sur les encaissements'
      : rapport.assiette === ASSIETTE_TVA.FACTURATION
        ? 'TVA au débit (facturation)'
        : '—';

  const handleApply = (prop) => {
    if (readOnly || appliedIds.has(prop.id)) return;
    const r = appliquerRegularisationTva(compta, prop);
    if (!r.ok) return;
    setAppliedIds((prev) => new Set(prev).add(prop.id));
    onApplyRegularisation?.(r.compta, r.ecriture, prop);
  };

  const handleDeclareChange = (caseId, raw) => {
    setDeclareDraft((prev) => ({ ...prev, [caseId]: raw }));
  };

  const handleSaveDeclaration = () => {
    if (readOnly || !rapport.periode?.id || !onUpdateCompta) return;
    const auto = rapport.rapprochement?.montantsDeclareComptes || {};
    const corrections = {};
    for (const [k, v] of Object.entries(declareDraft)) {
      const s = String(v ?? '').trim().replace(/\s/g, '').replace(',', '.');
      if (!s) continue;
      const n = parseFloat(s);
      if (Number.isNaN(n)) continue;
      if (auto[k] == null || Math.abs(round2(n - auto[k])) > 0.001) {
        corrections[k] = n;
      }
    }
    const r = mergeDeclarationTvaPeriode(compta, rapport.periode.id, corrections);
    if (r.ok) onUpdateCompta(r.compta);
  };

  const controlesMultiTaux = rapport.controles.filter((c) => c.type === 'multi-taux');
  const controlesPrincipaux = rapport.controles.filter(
    (c) => c.type !== 'multi-taux' && !IDS_CONTROLES_CA.includes(c.id),
  );
  const controlesAvecCalcul = rapport.controles.filter((c) => c.calculDetail?.length);
  const statsControles = compteurControles(rapport.controles);
  const syn = rapport.analyseComptes?.synthese;
  const ind = rapport.indicateurs;

  const kpisCommuns = [
    { label: 'CA HT (70…)', value: ind.caHt, accent: { bg: '#fef3c7', border: '#fcd34d', color: '#92400e' } },
    { label: 'Achats HT (60…)', value: ind.achatsHt },
    { label: 'TVA collectée (4457…)', value: ind.tvaCollectee },
    { label: 'TVA déductible (4456…)', value: ind.tvaDeductible },
  ];
  const kpisFacturation = [
    { label: 'Factures clients 411 (crédit)', value: ind.facturesClients411Ttc },
    { label: 'FAE 418 (débit)', value: ind.clients418DebitTtc },
    { label: 'Factures clients (411+418)', value: ind.facturesClientsTtc },
  ];
  const kpisEncaissement = [
    { label: 'Solde début 411 (net)', value: ind.solde411DebutNet },
    { label: 'Solde fin 411 (net)', value: ind.solde411FinNet },
    { label: 'Encaissements 411 (soldes)', value: ind.enc411ParSoldes, accent: { bg: '#ecfdf5', border: '#6ee7b7', color: '#047857' } },
    { label: 'Base encaissement TTC', value: ind.baseEncaissementParSoldes, accent: { bg: '#ecfdf5', border: '#6ee7b7', color: '#047857' } },
    { label: 'Paiements 411 (débits)', value: ind.paiementsClientsTtc },
  ];
  const kpisNet = syn
    ? [
        {
          label: syn.netDue > 0 ? 'TVA nette due (445…)' : 'Crédit TVA (445…)',
          value: syn.netDue > 0 ? syn.netDue : syn.credit,
          accent: { bg: '#eff6ff', border: '#93c5fd', color: '#1d4ed8' },
        },
      ]
    : [];
  const kpis = [...kpisCommuns, ...kpisFacturation, ...kpisEncaissement, ...kpisNet];

  if (!rapport.applicable) {
    if (
      modePlan === 'corriger' &&
      rapport.comptesHorsPlan?.length &&
      onSaveCorrections
    ) {
      return (
        <CorrigerPlanPcgPanel
          lignesHorsPlan={rapport.comptesHorsPlan}
          planComptable={compta?.planComptable || []}
          compta={compta}
          dateExerciceDebut={exerciceSnap?.dateDebut}
          readOnly={readOnly}
          saving={savingCorrections}
          backLabel="← Retour contrôle TVA"
          subtitle="Corrigez les comptes hors plan pour relancer le contrôle TVA : transfert vers un compte existant ou ajout au plan PCG."
          onPurgeDoublonsOd={onPurgeDoublonsOd}
          onSave={(payload) =>
            onSaveCorrections(payload, () => setModePlan('resume'))
          }
          onBack={() => setModePlan('resume')}
        />
      );
    }

    return (
      <section style={NV.card}>
        <h2 style={NV.sectionTitle}>Contrôle TVA</h2>
        <p style={{ fontSize: 14, color: 'var(--nv-muted)' }}>
          {rapport.message || 'Contrôle non disponible.'}
        </p>
        {rapport.regimeLabel ? (
          <p style={{ fontSize: 13, marginTop: 8 }}>
            Régime fiscal : <strong>{rapport.regimeLabel}</strong>
          </p>
        ) : null}
        <SectionComptesHorsPlan
          comptesHorsPlan={rapport.comptesHorsPlan}
          readOnly={readOnly}
          onCorriger={onSaveCorrections ? () => setModePlan('corriger') : undefined}
        />
      </section>
    );
  }

  return (
    <section style={NV.card}>
      <h2 style={NV.sectionTitle}>Contrôle TVA — grand livre</h2>
      <p style={{ fontSize: 14, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.55 }}>
        Analyse du grand livre sur la <strong>période de déclaration</strong> sélectionnée :
        ventilation multi-taux, soldes 411 / 418 / 445, rapprochement{' '}
        <strong>{rapport.formulaire}</strong>, contrôles selon l’assiette{' '}
        <strong>{assietteLabel}</strong> ({rapport.regimeLabel}). Tolérance ± {rapport.tolerance} €.
      </p>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 8,
          marginBottom: 16,
          fontSize: 12,
        }}
      >
        {[
          ['Formulaire', rapport.formulaire],
          ['Assiette', assietteLabel],
          ['Taux ref.', `${rapport.tauxReference} %`],
          ['Période', rapport.periode?.label],
        ].map(([k, v]) => (
          <span
            key={k}
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              background: '#f1f5f9',
              color: '#475569',
            }}
          >
            {k} : <strong>{v || '—'}</strong>
          </span>
        ))}
      </div>

      <BandeauSynthese rapport={rapport} stats={statsControles} />

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 12,
          alignItems: 'center',
          marginBottom: 20,
        }}
      >
        <label style={{ fontSize: 13, fontWeight: 600 }}>
          Période de déclaration
          <select
            style={{ ...S.select, display: 'block', marginTop: 6 }}
            value={periodeEffective?.id || ''}
            onChange={(e) => setPeriodeId(e.target.value)}
          >
            {(rapport.periodes || []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} ({p.dateDebut} → {p.dateFin})
              </option>
            ))}
          </select>
        </label>
        {rapport.periode ? (
          <div style={{ fontSize: 13, color: 'var(--nv-muted)', paddingTop: 18 }}>
            {ind.nbEcritures} écriture(s) · {ind.nbMouvements} mouvement(s)
            {ind.nbEcrituresTotal !== ind.nbEcritures
              ? ` · ${ind.nbEcrituresTotal} écritures sur l’exercice`
              : ''}
          </div>
        ) : null}
      </div>

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
        Indicateurs de la période
      </h3>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(155px, 1fr))',
          gap: 12,
          marginBottom: 24,
        }}
      >
        {kpis.map(({ label, value, accent }) => (
          <CarteKpi key={label} label={label} value={value} accent={accent} />
        ))}
      </div>

      <SectionControlesChiffreAffaires
        controles={rapport.controles}
        assietteLabel={assietteLabel}
      />

      <TableauControles
        controles={controlesPrincipaux}
        titre="Autres contrôles"
      />

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
        Soldes début et fin de période (411 / 418 / 445…)
      </h3>
      <div style={{ marginBottom: 24 }}>
        <TableauSoldesPeriode soldesPeriode={rapport.soldesPeriode} />
      </div>

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
        Ventilation multi-taux
      </h3>
      <div style={{ marginBottom: 24 }}>
        <TableauVentilation ventilation={rapport.ventilation} />
      </div>

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
        Analyse des comptes TVA (445…) — source « Déclaré »
      </h3>
      <div style={{ marginBottom: 24 }}>
        <TableauComptesTva analyseComptes={rapport.analyseComptes} />
      </div>

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
        Rapprochement {rapport.formulaire} — théorique vs comptes TVA
      </h3>
      <p style={{ fontSize: 13, color: 'var(--nv-muted)', marginBottom: 12, lineHeight: 1.45 }}>
        Colonne <strong>Théorique</strong> : bases HT et TVA estimées (comptes 70… / 60…).
        Colonne <strong>Déclaré (445…)</strong> : montants lus sur les comptes TVA du grand livre,
        ventilés par taux (libellés « TVA x % — CODE »). Correction manuelle optionnelle.
      </p>
      <TableauRapprochement
        rapprochement={rapprochementLive}
        readOnly={readOnly}
        declareDraft={declareDraft}
        onDeclareChange={handleDeclareChange}
      />
      {!readOnly && onUpdateCompta ? (
        <div style={{ marginTop: 12, marginBottom: 24 }}>
          <ComptaButton variant="primary" onClick={handleSaveDeclaration}>
            Enregistrer les corrections manuelles
          </ComptaButton>
        </div>
      ) : (
        <div style={{ marginBottom: 24 }} />
      )}

      <TableauControles controles={controlesMultiTaux} titre="Contrôles par taux" />

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
        Détail des calculs d’écart
      </h3>
      {controlesAvecCalcul.length === 0 ? (
        <p style={{ fontSize: 14, color: 'var(--nv-muted)', marginBottom: 24 }}>
          Aucun calcul détaillé disponible.
        </p>
      ) : (
        <div style={{ marginBottom: 24, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {controlesAvecCalcul.map((c) => (
            <DetailCalculEcart key={`calc-${c.id}`} controle={c} />
          ))}
        </div>
      )}

      <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 10 }}>
        Écritures de régularisation proposées
      </h3>
      {rapport.regularisationsProposees.length === 0 ? (
        <p style={{ fontSize: 14, color: 'var(--nv-muted)' }}>
          Aucune régularisation nécessaire (écarts dans la tolérance).
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {rapport.regularisationsProposees.map((prop) => {
            const done = appliedIds.has(prop.id);
            const e = prop.ecriture;
            return (
              <div
                key={prop.id}
                style={{
                  border: '1px solid var(--nv-border, #e2e8f0)',
                  borderRadius: 10,
                  padding: 14,
                  background: done ? '#f0fdf4' : '#fff',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{prop.motif}</div>
                    <div style={{ fontSize: 12, color: 'var(--nv-muted)', marginTop: 4 }}>
                      Journal {e.journalCode} · Pièce {e.piece} · {e.date}
                    </div>
                  </div>
                  {!readOnly && (
                    <ComptaButton
                      variant={done ? 'ghost' : 'primary'}
                      disabled={done}
                      onClick={() => handleApply(prop)}
                      style={
                        done
                          ? {
                              background: '#86efac',
                              borderColor: '#4ade80',
                              color: '#14532d',
                            }
                          : undefined
                      }
                    >
                      {done ? 'Au brouillard' : 'Ajouter au brouillard'}
                    </ComptaButton>
                  )}
                </div>
                <table style={{ width: '100%', borderCollapse: 'collapse', marginTop: 12 }}>
                  <thead>
                    <tr>
                      <th style={S.th}>Compte</th>
                      <th style={S.th}>Libellé</th>
                      <th style={{ ...S.th, textAlign: 'right' }}>Débit</th>
                      <th style={{ ...S.th, textAlign: 'right' }}>Crédit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(e.lignes || []).map((l, i) => (
                      <tr key={i}>
                        <td style={{ ...S.td, fontFamily: 'monospace' }}>{l.compteNumero}</td>
                        <td style={S.td}>{l.libelle}</td>
                        <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                          {l.debit ? formatMontant(l.debit) : ''}
                        </td>
                        <td style={{ ...S.td, textAlign: 'right', fontFamily: 'monospace' }}>
                          {l.credit ? formatMontant(l.credit) : ''}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2} style={{ ...S.td, fontWeight: 700 }}>
                        Total
                      </td>
                      <td style={{ ...S.td, textAlign: 'right', fontWeight: 700 }}>
                        {formatMontant(e.totalDebit)}
                      </td>
                      <td style={{ ...S.td, textAlign: 'right', fontWeight: 700 }}>
                        {formatMontant(e.totalCredit)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
                <p style={{ fontSize: 11, color: 'var(--nv-muted)', marginTop: 8, marginBottom: 0 }}>
                  Contrepartie d’attente 445800 — à reclasser ou lettrer après analyse.
                </p>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
