import { useEffect, useMemo, useState } from 'react';
import HubModal, { HubModalBtn } from '../HubModal.jsx';
import ComptaButton from './ComptaButton.jsx';
import { toast } from '../../lib/toastService.js';
import { formatMontant, round2 } from '../../lib/comptabilite/comptabiliteTypes.js';
import {
  appliquerVentilationEcriture,
  buildVentilationDraft,
  formatSensSolde,
  nouvelleLigneVentilation,
  totauxVentilationDraft,
} from '../../lib/comptabilite/rapprochementBancaire.js';
import { formatDateFrCourt } from '../../lib/comptabilite/saisieDateFr.js';

const inputStyle = {
  width: '100%',
  padding: '6px 8px',
  border: '1px solid var(--nv-border)',
  borderRadius: 6,
  fontSize: 13,
  boxSizing: 'border-box',
};

const thStyle = {
  textAlign: 'left',
  padding: '8px 10px',
  fontSize: 11,
  fontWeight: 700,
  background: '#e2e8f0',
  borderBottom: '1px solid #cbd5e1',
};

const tdStyle = {
  padding: '6px 10px',
  borderBottom: '1px solid #e2e8f0',
  fontSize: 12,
};

function parseMontantInput(raw) {
  if (raw === '' || raw == null) return 0;
  const n = parseFloat(String(raw).replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

export default function VentilationEcritureModal({
  open,
  mouvement,
  compta,
  compteBanque512,
  onClose,
  onApply,
}) {
  const [lignesVentilation, setLignesVentilation] = useState([]);
  const [lignes512, setLignes512] = useState([]);
  const [ecritureId, setEcritureId] = useState(null);

  useEffect(() => {
    if (!open || !mouvement || !compta) return;
    const draft = buildVentilationDraft(compta, mouvement, compteBanque512);
    if (!draft) {
      setLignes512([]);
      setLignesVentilation([]);
      setEcritureId(null);
      return;
    }
    setEcritureId(draft.ecritureId);
    setLignes512(draft.lignes512);
    setLignesVentilation(draft.lignesVentilation);
  }, [open, mouvement, compta, compteBanque512]);

  const totaux = useMemo(
    () => totauxVentilationDraft(lignes512, lignesVentilation),
    [lignes512, lignesVentilation],
  );

  const updateVent = (id, field, raw) => {
    setLignesVentilation((rows) =>
      rows.map((r) => {
        if (r.id !== id) return r;
        if (field === 'debit' || field === 'credit') {
          const v = parseMontantInput(raw);
          const next = { ...r, [field]: v };
          if (field === 'debit' && v > 0) next.credit = 0;
          if (field === 'credit' && v > 0) next.debit = 0;
          return next;
        }
        return { ...r, [field]: raw };
      }),
    );
  };

  const addVent = () => {
    const ref = lignesVentilation[0];
    setLignesVentilation((rows) => [
      ...rows,
      nouvelleLigneVentilation(ref?.date, ref?.piece),
    ]);
  };

  const removeVent = (id) => {
    setLignesVentilation((rows) => {
      if (rows.length <= 1) return rows;
      return rows.filter((r) => r.id !== id);
    });
  };

  const handleValider = () => {
    const r = appliquerVentilationEcriture(
      compta,
      ecritureId,
      compteBanque512,
      lignesVentilation,
    );
    if (!r.ok) return r;
    onApply?.(r.compta);
    onClose?.();
    return r;
  };

  const ln512 = lignes512.find((l) => l.ligneIndex === mouvement?.ligneIndex) || lignes512[0];

  const body = (
    <div style={{ textAlign: 'left' }}>
      <p style={{ margin: '0 0 12px', fontSize: 13, color: '#475569', lineHeight: 1.5 }}>
        Répartissez le mouvement banque sur plusieurs comptes de <strong>contrepartie</strong>{' '}
        (6xx, 401, 411…). Les lignes <strong>512</strong> de l’écriture sont conservées.
      </p>

      {ln512 ? (
        <div
          style={{
            marginBottom: 14,
            padding: '10px 12px',
            borderRadius: 8,
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
            fontSize: 12,
          }}
        >
          <strong>Ligne banque</strong> — {formatDateFrCourt(ln512.date)} · {ln512.libelle || '—'}{' '}
          · D {formatMontant(ln512.debit)} · C {formatMontant(ln512.credit)} ·{' '}
          {formatSensSolde(round2((ln512.debit || 0) - (ln512.credit || 0)))}
        </div>
      ) : null}

      <table style={{ width: '100%', borderCollapse: 'collapse', background: '#fff', marginBottom: 10 }}>
        <thead>
          <tr>
            <th style={thStyle}>Compte</th>
            <th style={thStyle}>Libellé</th>
            <th style={thStyle}>Débit</th>
            <th style={thStyle}>Crédit</th>
            <th style={thStyle} />
          </tr>
        </thead>
        <tbody>
          {lignesVentilation.map((v) => (
            <tr key={v.id}>
              <td style={tdStyle}>
                <input
                  style={{ ...inputStyle, fontFamily: 'monospace' }}
                  value={v.compteNumero || ''}
                  placeholder="607, 401…"
                  onChange={(e) => updateVent(v.id, 'compteNumero', e.target.value)}
                />
              </td>
              <td style={tdStyle}>
                <input
                  style={inputStyle}
                  value={v.libelle || ''}
                  onChange={(e) => updateVent(v.id, 'libelle', e.target.value)}
                />
              </td>
              <td style={tdStyle}>
                <input
                  style={{ ...inputStyle, textAlign: 'right' }}
                  inputMode="decimal"
                  value={v.debit > 0 ? String(v.debit) : ''}
                  onChange={(e) => updateVent(v.id, 'debit', e.target.value)}
                />
              </td>
              <td style={tdStyle}>
                <input
                  style={{ ...inputStyle, textAlign: 'right' }}
                  inputMode="decimal"
                  value={v.credit > 0 ? String(v.credit) : ''}
                  onChange={(e) => updateVent(v.id, 'credit', e.target.value)}
                />
              </td>
              <td style={tdStyle}>
                <button
                  type="button"
                  style={{ fontSize: 11, cursor: 'pointer' }}
                  disabled={lignesVentilation.length <= 1}
                  onClick={() => removeVent(v.id)}
                  title="Supprimer la ligne"
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ComptaButton variant="ghost" size="sm" onClick={addVent}>
        + Ligne de ventilation
      </ComptaButton>

      <div
        style={{
          marginTop: 14,
          padding: '10px 12px',
          borderRadius: 8,
          background: totaux.equilibree ? '#ecfdf5' : '#fef2f2',
          border: `1px solid ${totaux.equilibree ? '#86efac' : '#fecaca'}`,
          fontSize: 12,
        }}
      >
        <div>
          Total écriture : D {formatMontant(totaux.totalDebit)} · C {formatMontant(totaux.totalCredit)}
        </div>
        <div style={{ fontWeight: 700, color: totaux.equilibree ? '#166534' : '#b91c1c' }}>
          {totaux.equilibree ? 'Écriture équilibrée' : 'Écriture déséquilibrée — ajustez les montants'}
        </div>
      </div>
    </div>
  );

  return (
    <HubModal
      open={open}
      icon="📊"
      title="Ventiler l’écriture"
      body={body}
      bodyAlign="left"
      scrollBody
      panelMaxWidth={720}
      bodyScrollMaxHeight="min(60vh, 520px)"
      footerLayout="row"
      onEscape={onClose}
      footer={
        <>
          <HubModalBtn variant="ghost" onClick={onClose}>
            Annuler
          </HubModalBtn>
          <HubModalBtn
            variant="primary"
            onClick={() => {
              const r = handleValider();
              if (r && !r.ok) toast.error(r.error || 'Ventilation impossible');
            }}
            disabled={!totaux.equilibree}
          >
            Valider la ventilation
          </HubModalBtn>
        </>
      }
    />
  );
}
