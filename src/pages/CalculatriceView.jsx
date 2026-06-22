/**
 * Calculatrice fiscale — équivalent React du module legacy fiscalCalculator.
 */
import { useMemo, useState } from 'react';
import {
  TVA_RATES,
  IS_RATES,
  PME_SEUIL_IS,
  IR_TRANCHES,
  SOCIAL_CHARGES,
  formatMoney,
  parseAmount,
  calculateTVA,
  calculateHTFromTTC,
  calculateIS,
  calculateIR,
  calculateSocialCharges,
  simulateScenario,
} from '../lib/fiscalCalculatorEngine';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';

const TAB_IDS = ['tva', 'is', 'ir', 'social', 'scenario', 'refs'];

function TabBtn({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={active ? 'btn btn-primary btn-sm' : 'btn btn-outline btn-sm'}
      style={{ borderRadius: 10 }}
    >
      {children}
    </button>
  );
}

function Card({ title, children, accent }) {
  return (
    <div
      className="card view-card-harmonized"
      style={{
        padding: 18,
        marginBottom: 16,
        borderTop: accent ? `4px solid ${accent}` : undefined,
      }}
    >
      {title && <h3 style={{ margin: '0 0 14px', fontSize: 17 }}>{title}</h3>}
      {children}
    </div>
  );
}

export default function CalculatriceView() {
  const [tab, setTab] = useState('tva');

  const [tvaMode, setTvaMode] = useState('ht');
  const [tvaAmount, setTvaAmount] = useState('');
  const [tvaRateKey, setTvaRateKey] = useState('normal');

  const [isBenef, setIsBenef] = useState('');
  const [isPME, setIsPME] = useState(false);

  const [irRev, setIrRev] = useState('');
  const [irParts, setIrParts] = useState('1');

  const [socBrut, setSocBrut] = useState('');

  const [scCa, setScCa] = useState('');
  const [scCharges, setScCharges] = useState('');
  const [scType, setScType] = useState('IS');
  const [scPME, setScPME] = useState(false);
  const [scParts, setScParts] = useState('1');
  const [scSal, setScSal] = useState('');
  const [scTva, setScTva] = useState('normal');

  const tvaRes = useMemo(() => {
    if (!tvaAmount || parseAmount(tvaAmount) === 0) return null;
    return tvaMode === 'ht'
      ? calculateTVA(tvaAmount, tvaRateKey)
      : calculateHTFromTTC(tvaAmount, tvaRateKey);
  }, [tvaAmount, tvaMode, tvaRateKey]);

  const isRes = useMemo(() => {
    if (!isBenef || parseAmount(isBenef) === 0) return null;
    return calculateIS(isBenef, isPME);
  }, [isBenef, isPME]);

  const irRes = useMemo(() => {
    if (!irRev || parseAmount(irRev) === 0) return null;
    return calculateIR(irRev, irParts);
  }, [irRev, irParts]);

  const socRes = useMemo(() => {
    if (!socBrut || parseAmount(socBrut) === 0) return null;
    return calculateSocialCharges(socBrut);
  }, [socBrut]);

  const scenarioRes = useMemo(() => {
    if (!scCa || parseAmount(scCa) === 0) return null;
    return simulateScenario({
      ca: scCa,
      charges: scCharges,
      typeImpot: scType,
      isPME: scPME,
      parts: scParts,
      salairesBruts: scSal,
      tauxTVA: scTva,
    });
  }, [scCa, scCharges, scType, scPME, scParts, scSal, scTva]);

  const headerIcon = headerIconGradient('#6366f1', '#a855f7');

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            🧮
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <h1 style={NV.headerTitle}>Calculatrice fiscale</h1>
            <p style={NV.headerSub}>
              TVA, IS, IR et charges sociales — simulations hors dossier, mêmes hypothèses que le module legacy
              (taux indicatifs).
            </p>
          </div>
        </div>
      </header>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 18 }}>
        {TAB_IDS.map((id) => (
          <TabBtn key={id} active={tab === id} onClick={() => setTab(id)}>
            {id === 'tva' && '💰 TVA'}
            {id === 'is' && '🏢 IS'}
            {id === 'ir' && '👤 IR'}
            {id === 'social' && '👷 Charges'}
            {id === 'scenario' && '📊 Simulateur'}
            {id === 'refs' && 'ℹ️ Références'}
          </TabBtn>
        ))}
      </div>

      {tab === 'tva' && (
        <Card title="TVA" accent="#3b82f6">
          <div style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Mode
              <select
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                value={tvaMode}
                onChange={(e) => setTvaMode(e.target.value)}
              >
                <option value="ht">HT → TTC</option>
                <option value="ttc">TTC → HT</option>
              </select>
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Taux
              <select
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                value={tvaRateKey}
                onChange={(e) => setTvaRateKey(e.target.value)}
              >
                {Object.keys(TVA_RATES).map((k) => (
                  <option key={k} value={k}>
                    {k} ({TVA_RATES[k]} %)
                  </option>
                ))}
              </select>
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              {tvaMode === 'ht' ? 'Montant HT (€)' : 'Montant TTC (€)'}
              <input
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                inputMode="decimal"
                value={tvaAmount}
                onChange={(e) => setTvaAmount(e.target.value)}
                placeholder="0"
              />
            </label>
          </div>
          {tvaRes && (
            <div
              style={{
                marginTop: 18,
                padding: 16,
                borderRadius: 12,
                background: 'linear-gradient(135deg, rgba(59,130,246,.08), rgba(99,102,241,.06))',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(140px,1fr))',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>HT</div>
                <div style={{ fontWeight: 700 }}>{formatMoney(tvaRes.ht)} €</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>TVA ({tvaRes.taux}%)</div>
                <div style={{ fontWeight: 700 }}>{formatMoney(tvaRes.tva)} €</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>TTC</div>
                <div style={{ fontWeight: 700, color: '#059669' }}>{formatMoney(tvaRes.ttc)} €</div>
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'is' && (
        <Card title="Impôt sur les sociétés" accent="#10b981">
          <div style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Bénéfice imposable (€)
              <input
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                inputMode="decimal"
                value={isBenef}
                onChange={(e) => setIsBenef(e.target.value)}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
              <input type="checkbox" checked={isPME} onChange={(e) => setIsPME(e.target.checked)} />
              PME (taux réduit jusqu’à {formatMoney(PME_SEUIL_IS)} € de bénéfice)
            </label>
          </div>
          {isRes && (
            <div style={{ marginTop: 18, display: 'grid', gap: 12 }}>
              {isRes.hasDecomposition && isPME && (
                <div
                  style={{
                    padding: 14,
                    borderRadius: 10,
                    borderLeft: '4px solid #3b82f6',
                    background: '#f0f9ff',
                    fontSize: 13,
                  }}
                >
                  {isRes.part1Base > 0 && (
                    <div style={{ marginBottom: 8 }}>
                      1ʳᵉ tranche (≤ {formatMoney(PME_SEUIL_IS)} €) à {isRes.part1Taux}% — IS{' '}
                      {formatMoney(isRes.part1IS)} €
                    </div>
                  )}
                  {isRes.part2Base > 0 && (
                    <div>
                      Au-delà à {isRes.part2Taux}% — base {formatMoney(isRes.part2Base)} € — IS{' '}
                      {formatMoney(isRes.part2IS)} €
                    </div>
                  )}
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>IS</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: '#dc2626' }}>{formatMoney(isRes.is)} €</div>
                </div>
                <div>
                  <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Net après IS</div>
                  <div style={{ fontSize: 22, fontWeight: 800, color: '#059669' }}>{formatMoney(isRes.net)} €</div>
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'ir' && (
        <Card title="Impôt sur le revenu (barème progressif simplifié)" accent="#f59e0b">
          <div style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Revenu imposable (€)
              <input
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                inputMode="decimal"
                value={irRev}
                onChange={(e) => setIrRev(e.target.value)}
              />
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Parts
              <input
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                inputMode="decimal"
                value={irParts}
                onChange={(e) => setIrParts(e.target.value)}
              />
            </label>
          </div>
          {irRes && (
            <div style={{ marginTop: 18, display: 'grid', gap: 10 }}>
              <div style={{ fontSize: 13 }}>
                Quotient familial : <strong>{formatMoney(irRes.quotientFamilial)} €</strong>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>
                  IR (taux moyen {irRes.tauxMoyen.toFixed(2)} %)
                </div>
                <div style={{ fontSize: 22, fontWeight: 800, color: '#dc2626' }}>{formatMoney(irRes.ir)} €</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Net après IR</div>
                <div style={{ fontSize: 22, fontWeight: 800, color: '#059669' }}>{formatMoney(irRes.net)} €</div>
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'social' && (
        <Card title="Charges sociales (ordre de grandeur)" accent="#ef4444">
          <p style={{ margin: '0 0 12px', fontSize: 13, color: 'var(--text-secondary)' }}>
            Patronales ~{(SOCIAL_CHARGES.patronales * 100).toFixed(0)} %, salariales ~
            {(SOCIAL_CHARGES.salariales * 100).toFixed(0)} % du brut — même approximation que le legacy.
          </p>
          <label style={{ fontSize: 13, fontWeight: 600 }}>
            Salaire brut (€)
            <input
              className="form-input"
              style={{ marginTop: 6, width: '100%', maxWidth: 420 }}
              inputMode="decimal"
              value={socBrut}
              onChange={(e) => setSocBrut(e.target.value)}
            />
          </label>
          {socRes && (
            <div
              style={{
                marginTop: 18,
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit,minmax(160px,1fr))',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Net approximatif</div>
                <div style={{ fontWeight: 700, color: '#059669' }}>{formatMoney(socRes.net)} €</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Patronales</div>
                <div style={{ fontWeight: 700 }}>{formatMoney(socRes.patronales)} €</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Coût employeur</div>
                <div style={{ fontWeight: 700, color: '#2563eb' }}>{formatMoney(socRes.coutTotal)} €</div>
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'scenario' && (
        <Card title="Simulateur rapide" accent="#8b5cf6">
          <div style={{ display: 'grid', gap: 12, maxWidth: 520 }}>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Chiffre d’affaires HT (€)
              <input
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                value={scCa}
                onChange={(e) => setScCa(e.target.value)}
              />
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Charges déductibles (€)
              <input
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                value={scCharges}
                onChange={(e) => setScCharges(e.target.value)}
              />
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Impôt sur le résultat
              <select
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                value={scType}
                onChange={(e) => setScType(e.target.value)}
              >
                <option value="IS">IS</option>
                <option value="IR">IR (quotient)</option>
              </select>
            </label>
            {scType === 'IS' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                <input type="checkbox" checked={scPME} onChange={(e) => setScPME(e.target.checked)} />
                PME (IS)
              </label>
            )}
            {scType === 'IR' && (
              <label style={{ fontSize: 13, fontWeight: 600 }}>
                Parts (IR)
                <input
                  className="form-input"
                  style={{ marginTop: 6, width: '100%' }}
                  value={scParts}
                  onChange={(e) => setScParts(e.target.value)}
                />
              </label>
            )}
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Salaires bruts optionnels (€)
              <input
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                value={scSal}
                onChange={(e) => setScSal(e.target.value)}
                placeholder="0 pour ignorer"
              />
            </label>
            <label style={{ fontSize: 13, fontWeight: 600 }}>
              Taux TVA sur le CA (information)
              <select
                className="form-input"
                style={{ marginTop: 6, width: '100%' }}
                value={scTva}
                onChange={(e) => setScTva(e.target.value)}
              >
                {Object.keys(TVA_RATES).map((k) => (
                  <option key={k} value={k}>
                    {k} ({TVA_RATES[k]} %)
                  </option>
                ))}
              </select>
            </label>
          </div>
          {scenarioRes && (
            <div style={{ marginTop: 18 }}>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 8 }}>
                TVA indicative sur CA : {formatMoney(scenarioRes.tva.tva)} € (non déduite du résultat net ci-dessous).
              </div>
              <div
                style={{
                  padding: 18,
                  borderRadius: 12,
                  border: '2px solid rgba(16,185,129,.25)',
                  background: 'linear-gradient(135deg,rgba(16,185,129,.08),rgba(5,150,105,.06))',
                }}
              >
                <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 6 }}>Résultat net après impôt</div>
                <div style={{ fontSize: 30, fontWeight: 800, color: '#059669' }}>
                  {formatMoney(scenarioRes.resultatNet)} €
                </div>
              </div>
            </div>
          )}
        </Card>
      )}

      {tab === 'refs' && (
        <Card title="Références utilisées (indicatif)" accent="#6366f1">
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.65, fontSize: 13 }}>
            <li>TVA : {Object.entries(TVA_RATES).map(([k, v]) => `${k} ${v}%`).join(' ; ')}.</li>
            <li>IS : standard {IS_RATES.standard} %, réduit PME {IS_RATES.reduit} % jusqu’à {formatMoney(PME_SEUIL_IS)} €.</li>
            <li>
              IR : barème par parts ({IR_TRANCHES.length} tranches), aligné sur le fichier legacy fiscal-calculator.js.
            </li>
            <li>
              Charges : patronales {(SOCIAL_CHARGES.patronales * 100).toFixed(0)} %, salariales{' '}
              {(SOCIAL_CHARGES.salariales * 100).toFixed(0)} % — ordre de grandeur uniquement.
            </li>
          </ul>
        </Card>
      )}
    </div>
  );
}
