import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import {
  taxesImpotsLoadItems,
  taxesImpotsSaveItems,
  taxesImpotsAddItem,
  taxesImpotsRemoveItem,
  taxesImpotsResetToDefaults,
  normSiretTaxesImpots,
  TAXES_IMPOTS_DEFAULTS,
} from '../lib/taxesImpotsLocal';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';

function normalizeSiret14(v) {
  const d = String(v || '').replace(/\D/g, '');
  return d.length >= 14 ? d.slice(0, 14) : d;
}

const CAT_LABEL = { fiscal: 'Fiscal', social: 'Social', juridique: 'Juridique' };

const S = {
  ...NV,
  headerIcon: headerIconGradient('#f59e0b', '#d97706'),
  btnPrimary: btnPrimaryGradient('#f59e0b', '#d97706'),
  tableWrap: {
    overflowX: 'auto',
    borderRadius: 12,
    border: '1px solid var(--nv-border)',
    marginTop: 16,
  },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    fontSize: 12,
    fontWeight: 700,
    background: 'rgba(245, 158, 11, 0.1)',
    borderBottom: '1px solid var(--nv-border)',
  },
  td: {
    padding: '10px 12px',
    fontSize: 13,
    borderBottom: '1px solid rgba(15,23,42,.06)',
    verticalAlign: 'middle',
  },
  rowInline: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'flex-end',
    marginTop: 14,
  },
  inp: {
    padding: '10px 12px',
    borderRadius: 10,
    border: '1px solid var(--nv-border-strong)',
    fontSize: 13,
    minWidth: 120,
  },
};

export default function TaxesImpotsView() {
  const { currentSociete } = useAuth();
  const siretPrincipal = useMemo(
    () => normalizeSiret14(currentSociete?.siret || currentSociete?.societeSiret || ''),
    [currentSociete]
  );

  const [siretInput, setSiretInput] = useState(() =>
    siretPrincipal.length === 14 ? siretPrincipal : ''
  );

  const effectiveSiret = useMemo(
    () => normSiretTaxesImpots(siretInput || siretPrincipal || 'default'),
    [siretInput, siretPrincipal]
  );

  const [items, setItems] = useState(() => taxesImpotsLoadItems(effectiveSiret));

  useEffect(() => {
    setItems(taxesImpotsLoadItems(effectiveSiret));
  }, [effectiveSiret]);

  const persistAll = (nextItems) => {
    taxesImpotsSaveItems(effectiveSiret, nextItems);
    setItems(nextItems);
    toast.success('Échéances enregistrées');
  };

  const updateField = (id, patch) => {
    const next = items.map((it) => (it.id === id ? { ...it, ...patch } : it));
    persistAll(next);
  };

  return (
    <div style={S.page}>
      <header style={S.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
          <div style={S.headerIcon} aria-hidden>
            💶
          </div>
          <div>
            <h1 style={NV.headerTitle}>Taxes et impôts</h1>
            <p style={NV.headerSub}>
              Échéances paramétrables par SIRET — utilisées par le calendrier fiscal (même stockage que la vue
              historique).
            </p>
          </div>
        </div>
      </header>

      <div style={{ ...NV.card, padding: '18px 20px', marginBottom: 18 }}>
        <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
          SIRET (14 chiffres)
        </label>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <input
            style={{ ...S.inp, flex: '1 1 220px', maxWidth: 320 }}
            value={siretInput}
            onChange={(e) => setSiretInput(e.target.value)}
            placeholder={siretPrincipal.length === 14 ? siretPrincipal : 'Ex. 73282932000074'}
          />
          {siretPrincipal.length === 14 && (
            <button type="button" style={NV.btnGhost} onClick={() => setSiretInput(siretPrincipal)}>
              Siège ({siretPrincipal})
            </button>
          )}
          <button
            type="button"
            style={S.btnPrimary}
            onClick={() => setItems(taxesImpotsLoadItems(effectiveSiret))}
          >
            Recharger
          </button>
        </div>
        <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginTop: 10, marginBottom: 0 }}>
          Clé stockée : <code style={{ fontSize: 11 }}>{effectiveSiret}</code>
        </p>
      </div>

      <div style={S.rowInline}>
        <button
          type="button"
          style={S.btnPrimary}
          onClick={() => {
            taxesImpotsAddItem({
              siret: effectiveSiret,
              label: 'Nouvelle échéance',
              category: 'fiscal',
              day: 15,
              month: 1,
              periodicite: 'annuel',
            });
            setItems(taxesImpotsLoadItems(effectiveSiret));
          }}
        >
          Ajouter une échéance
        </button>
        <button
          type="button"
          style={NV.btnOutline}
          onClick={async () => {
            if (
              await hubConfirm({
                title: 'Réinitialiser les échéances',
                body: 'Réinitialiser les échéances pour ce SIRET aux valeurs par défaut ? Les lignes personnalisées seront retirées.',
                danger: true,
              })
            ) {
              taxesImpotsResetToDefaults(effectiveSiret);
              setItems(taxesImpotsLoadItems(effectiveSiret));
              toast.success('Réinitialisé');
            }
          }}
        >
          Réinitialiser les défauts
        </button>
      </div>

      <div style={S.tableWrap}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={S.th}>Libellé</th>
              <th style={S.th}>Catégorie</th>
              <th style={S.th}>Jour</th>
              <th style={S.th}>Mois</th>
              <th style={S.th}>Périodicité</th>
              <th style={S.th} />
            </tr>
          </thead>
          <tbody>
            {items.map((it) => (
              <tr key={it.id}>
                <td style={S.td}>
                  <input
                    style={{ ...S.inp, width: '100%', maxWidth: 280 }}
                    value={it.label || ''}
                    onChange={(e) => {
                      const v = e.target.value;
                      setItems((prev) => prev.map((x) => (x.id === it.id ? { ...x, label: v } : x)));
                    }}
                    onBlur={() =>
                      setItems((cur) => {
                        taxesImpotsSaveItems(effectiveSiret, cur);
                        return cur;
                      })
                    }
                  />
                </td>
                <td style={S.td}>
                  <select
                    style={S.inp}
                    value={it.category || 'fiscal'}
                    onChange={(e) => updateField(it.id, { category: e.target.value })}
                  >
                    <option value="fiscal">{CAT_LABEL.fiscal}</option>
                    <option value="social">{CAT_LABEL.social}</option>
                    <option value="juridique">{CAT_LABEL.juridique}</option>
                  </select>
                </td>
                <td style={S.td}>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    style={{ ...S.inp, width: 72 }}
                    value={it.day ?? ''}
                    onChange={(e) =>
                      updateField(it.id, {
                        day: Math.min(31, Math.max(1, parseInt(e.target.value, 10) || 1)),
                      })
                    }
                  />
                </td>
                <td style={S.td}>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    style={{ ...S.inp, width: 72 }}
                    value={it.month ?? ''}
                    onChange={(e) =>
                      updateField(it.id, {
                        month: Math.min(12, Math.max(1, parseInt(e.target.value, 10) || 1)),
                      })
                    }
                  />
                </td>
                <td style={S.td}>
                  <select
                    style={S.inp}
                    value={it.periodicite || 'annuel'}
                    onChange={(e) => updateField(it.id, { periodicite: e.target.value })}
                  >
                    <option value="mensuel">Mensuel</option>
                    <option value="trimestriel">Trimestriel</option>
                    <option value="semestriel">Semestriel</option>
                    <option value="annuel">Annuel</option>
                  </select>
                </td>
                <td style={S.td}>
                  {String(it.id || '').startsWith('custom-') && (
                    <button
                      type="button"
                      style={NV.btnGhost}
                      onClick={() => {
                        taxesImpotsRemoveItem(it.id, effectiveSiret);
                        setItems(taxesImpotsLoadItems(effectiveSiret));
                      }}
                    >
                      Supprimer
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p style={{ fontSize: 12, color: 'var(--nv-muted)', marginTop: 16 }}>
        Référence par défaut : {TAXES_IMPOTS_DEFAULTS.length} échéances types — modifiables ci-dessus (les IDs système ne
        sont pas supprimables).
      </p>
    </div>
  );
}
