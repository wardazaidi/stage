import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collectKnownSiretEntriesForLiens, lierAuSiretPresentDansDossier } from '../lib/storageKeys';
import { normSiret14 } from '../lib/reseauTierUtils';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient } from '../theme/nativeViewStyles';

const S = {
  wrap: {
    marginBottom: 18,
    padding: 20,
    borderRadius: 14,
    border: '2px solid rgba(20, 184, 166, 0.45)',
    background: 'linear-gradient(180deg, rgba(240, 253, 250, 0.95) 0%, #ffffff 55%)',
    boxSizing: 'border-box',
  },
  panelTitle: {
    margin: '0 0 8px',
    fontSize: 16,
    fontWeight: 800,
    color: '#0f766e',
  },
  panelSub: {
    margin: '0 0 18px',
    fontSize: 13,
    color: '#475569',
    lineHeight: 1.5,
  },
  hint: {
    margin: '0 0 14px',
    fontSize: 12,
    color: '#64748b',
    lineHeight: 1.45,
  },
  btnPrimary: btnPrimaryGradient('#14b8a6', '#0f766e'),
  monoHint: {
    fontSize: 11,
    color: '#94a3b8',
    marginTop: 6,
    fontVariantNumeric: 'tabular-nums',
  },
  rowsBox: {
    marginBottom: 18,
    padding: 14,
    borderRadius: 12,
    border: '1px solid rgba(13, 148, 136, 0.35)',
    background: 'rgba(255, 255, 255, 0.85)',
  },
  rowsBoxTitle: {
    margin: '0 0 10px',
    fontSize: 12,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: '#0f766e',
  },
  rowCard: {
    padding: '10px 12px',
    marginBottom: 8,
    borderRadius: 10,
    border: '1px solid rgba(148, 163, 184, 0.45)',
    background: '#f8fafc',
    fontSize: 13,
    color: '#334155',
    lineHeight: 1.45,
  },
  rowCardLast: {
    marginBottom: 0,
  },
  rowMeta: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 6,
    fontVariantNumeric: 'tabular-nums',
  },
};

function siretDigits(raw, max = 14) {
  return String(raw || '')
    .replace(/\D/g, '')
    .slice(0, max);
}

function formatSiretFr14(d) {
  if (!d || d.length === 0) return '';
  if (d.length <= 9) return d;
  return `${d.slice(0, 9)}\u00a0${d.slice(9)}`;
}

/** SIRET propres aux fiches sélectionnées — exclus du sélecteur « connu » (pas d’auto-lien). */
function ownSiretNormsFromPreview(previewEtabs) {
  const set = new Set();
  if (!Array.isArray(previewEtabs)) return set;
  previewEtabs.forEach((e) => {
    const n = normSiret14(e?.siret || e?.numeroSIRET || '');
    if (n.length === 14 && n !== '00000000000000') set.add(n);
  });
  return set;
}

export default function LierEtablissementSocietePanel({
  userId,
  socCode,
  activeId,
  indices,
  /** 'etab' = indices dans le tableau établissements ; 'participation' = indices dans le tableau participations */
  lienKind = 'etab',
  /** Fiches cibles (SIRET propres) — pour masquer les auto-liens et le contrôle « même SIRET » */
  previewTargets,
  /** @deprecated utiliser previewTargets */
  previewEtabs,
  /** SIRET siège / principal du dossier (hub juridique ou établissements) — proposition par défaut */
  siretSiegeDossier = '',
  onCancel,
  onSuccess,
}) {
  const preview = previewTargets ?? previewEtabs ?? [];
  const [known, setKnown] = useState([]);
  const [pickValue, setPickValue] = useState('');
  const [denomination, setDenomination] = useState('');
  const [siretDigitsState, setSiretDigitsState] = useState('');
  const [busy, setBusy] = useState(false);
  /** Dès que l’utilisateur modifie liste ou saisie SIRET, on ne réapplique pas le siège automatiquement. */
  const userOverrodeTargetRef = useRef(false);

  useEffect(() => {
    if (!userId || !socCode || !activeId) {
      setKnown([]);
      return;
    }
    setKnown(collectKnownSiretEntriesForLiens(userId, socCode, activeId));
  }, [userId, socCode, activeId]);

  useEffect(() => {
    userOverrodeTargetRef.current = false;
    setPickValue('');
    setDenomination('');
    setSiretDigitsState('');
  }, [indices, lienKind]);

  const excludeOwn = useMemo(() => ownSiretNormsFromPreview(preview), [preview]);

  const lignesAvecIndex = useMemo(
    () =>
      indices.map((tableIdx, pos) => ({
        tableIdx,
        row: preview[pos],
      })),
    [indices, preview]
  );

  const knownSelectable = useMemo(
    () => known.filter((k) => !excludeOwn.has(k.siret)),
    [known, excludeOwn]
  );

  /** Par défaut : rattachement au SIRET siège du dossier s’il est connu et pas « soi-même » pour la sélection. */
  useEffect(() => {
    if (userOverrodeTargetRef.current) return;
    const siege = normSiret14(siretSiegeDossier || '');
    if (!siege || siege.length !== 14 || siege === '00000000000000') return;
    if (excludeOwn.has(siege)) return;
    const hit = knownSelectable.find((k) => k.siret === siege);
    if (!hit) return;
    setPickValue(hit.siret);
    setDenomination(hit.denomination || '');
    setSiretDigitsState(siretDigits(hit.siret));
  }, [indices, lienKind, siretSiegeDossier, knownSelectable, excludeOwn]);

  useEffect(() => {
    if (pickValue && excludeOwn.has(pickValue)) {
      setPickValue('');
      setDenomination('');
      setSiretDigitsState('');
    }
  }, [excludeOwn, pickValue]);

  const applyPick = useCallback(
    (raw) => {
      const v = String(raw || '').trim();
      const entry = knownSelectable.find((k) => k.siret === v);
      if (entry) {
        setDenomination(entry.denomination || '');
        setSiretDigitsState(siretDigits(entry.siret));
      }
    },
    [knownSelectable]
  );

  const resolvedNorm = useMemo(() => {
    const fromPick = pickValue ? normSiret14(pickValue) : '';
    const fromManual = siretDigitsState.length >= 14 ? siretDigitsState.slice(0, 14) : '';
    if (fromManual.length === 14) return fromManual;
    if (fromPick.length === 14) return fromPick;
    return '';
  }, [pickValue, siretDigitsState]);

  const validationHint = useMemo(() => {
    const d = siretDigitsState.replace(/\D/g, '');
    if (d.length === 0 && !pickValue) return '';
    if (resolvedNorm.length === 14 && resolvedNorm !== '00000000000000') return '';
    if (d.length > 0 && d.length < 14) return `${14 - d.length} chiffre(s) manquant(s).`;
    return 'SIRET incomplet ou invalide.';
  }, [pickValue, resolvedNorm, siretDigitsState]);

  const canSubmit =
    !busy &&
    indices.length > 0 &&
    resolvedNorm.length === 14 &&
    resolvedNorm !== '00000000000000';

  const onSiretInputChange = useCallback((ev) => {
    userOverrodeTargetRef.current = true;
    setSiretDigitsState(siretDigits(ev.target.value));
    if (pickValue) setPickValue('');
  }, [pickValue]);

  const submit = useCallback(() => {
    const sn = resolvedNorm;
    const denom = String(denomination || '').trim();
    if (!userId || !socCode || !activeId || indices.length === 0) return;
    if (!sn || sn.length !== 14 || sn === '00000000000000') {
      toast.error('Indiquez un SIRET valide à 14 chiffres.');
      return;
    }

    if (Array.isArray(preview) && preview.length > 0) {
      const clash = preview.some((e) => normSiret14(e?.siret || e?.numeroSIRET || '') === sn);
      if (clash) {
        toast.error('Impossible de lier une fiche à son propre SIRET.');
        return;
      }
    }

    setBusy(true);
    try {
      const r = lierAuSiretPresentDansDossier(userId, socCode, activeId, {
        lienKind,
        indices,
        siret: sn,
        denominationHint: denom,
      });

      if (!r.success) {
        toast.error(r.error || 'Échec de la liaison');
        return;
      }

      const s = r.summary || {};
      const { linksAdded = 0, duplicateRows = 0, siegeSkipped = 0, invalidIndex = 0 } = s;

      if (linksAdded === 0 && duplicateRows > 0) {
        toast.info('Aucun nouveau lien : ce SIRET était déjà présent sur toutes les fiches éligibles.');
      } else if (linksAdded > 0) {
        toast.success(indices.length > 1 ? 'Liens enregistrés pour la sélection.' : 'Lien enregistré.');
        if (duplicateRows > 0) {
          toast.info(`${duplicateRows} autre(s) fiche(s) avaient déjà ce lien ; les autres ont été mises à jour.`);
        }
      } else {
        toast.success('Enregistrement effectué.');
      }

      if (siegeSkipped > 0 && lienKind !== 'participation') {
        toast.info(`${siegeSkipped} ligne(s) siège exclue(s) — pas de liaison manuelle sur le siège.`);
      }
      if (invalidIndex > 0) {
        toast.info(`${invalidIndex} indice de tableau ignoré (hors plage).`);
      }

      onSuccess();
    } finally {
      setBusy(false);
    }
  }, [activeId, denomination, indices, lienKind, onSuccess, preview, resolvedNorm, socCode, userId]);

  const lineLabels = indices.map((i) => i + 1).join(', ');
  const cibleLibelle =
    lienKind === 'participation'
      ? 'participation(s) (ligne tableau)'
      : 'fiche(s) établissement — lignes tableau';

  return (
    <section aria-labelledby="lier-etab-panel-title" style={S.wrap}>
      <h3 id="lier-etab-panel-title" style={S.panelTitle}>
        🔗 Rattacher à une société (SIRET)
      </h3>
      <p style={S.panelSub}>
        <strong>{indices.length}</strong> {cibleLibelle} : <strong>{lineLabels}</strong>. Par défaut, le rattachement est
        proposé sur le <strong>SIRET siège</strong> de la société dossier ; changez la liste ou la saisie pour une autre
        société déjà connue dans le dossier. La liaison n’est enregistrée que si le SIRET cible existe dans le périmètre ;
        vous pouvez ajuster la dénomination affichée sur le lien.
      </p>

      {lignesAvecIndex.length > 0 ? (
        <div style={S.rowsBox}>
          <h4 style={S.rowsBoxTitle}>Ligne(s) concernée(s) — données du tableau</h4>
          {lignesAvecIndex.map(({ tableIdx, row }, i) => {
            const last = i === lignesAvecIndex.length - 1;
            const cardStyle = last ? { ...S.rowCard, ...S.rowCardLast } : S.rowCard;
            if (lienKind === 'participation' && row && typeof row === 'object') {
              const soc = formatDenominationSociale(row.societe || '') || '—';
              const sr = siretDigits(row.siret || '');
              const siren = String(row.siren || '')
                .replace(/\D/g, '')
                .slice(0, 9);
              const role = String(row.role || '').trim();
              return (
                <div key={`part-${tableIdx}-${row.codeInterne || i}`} style={cardStyle}>
                  <strong>Ligne participation {tableIdx + 1}</strong>
                  <div style={{ marginTop: 6 }}>
                    <strong>{soc}</strong>
                  </div>
                  <div style={S.rowMeta}>
                    {sr.length === 14 ? <>SIRET {formatSiretFr14(sr)}</> : sr ? <>SIRET incomplet ({sr.length}/14)</> : <>SIRET —</>}
                    {siren ? <> · SIREN {siren}</> : null}
                    {role ? <> · Rôle {role}</> : null}
                  </div>
                </div>
              );
            }
            if (row && typeof row === 'object') {
              const denom = formatDenominationSociale(row.denomination || '') || '—';
              const sr = siretDigits(row.siret || row.numeroSIRET || '');
              const ville = String(row.ville || '').trim();
              const cp = String(row.codePostal || '').trim();
              const addr = String(row.adresse || '').trim();
              return (
                <div key={`etab-${tableIdx}-${row.codeInterne || i}`} style={cardStyle}>
                  <strong>Ligne établissement {tableIdx + 1}</strong>
                  <div style={{ marginTop: 6 }}>
                    <strong>{denom}</strong>
                  </div>
                  <div style={S.rowMeta}>
                    {sr.length === 14 ? <>SIRET {formatSiretFr14(sr)}</> : sr ? <>SIRET incomplet ({sr.length}/14)</> : <>SIRET —</>}
                    {[cp, ville].filter(Boolean).length ? (
                      <>
                        {' '}
                        · {[cp, ville].filter(Boolean).join(' ')}
                      </>
                    ) : null}
                  </div>
                  {addr ? (
                    <div style={{ ...S.rowMeta, marginTop: 4 }}>{addr}</div>
                  ) : null}
                </div>
              );
            }
            return (
              <div key={`missing-${tableIdx}-${i}`} style={cardStyle}>
                <strong>Ligne {tableIdx + 1}</strong>
                <div style={{ ...S.rowMeta, marginTop: 6 }}>Données de ligne indisponibles (rechargement conseillé).</div>
              </div>
            );
          })}
        </div>
      ) : null}

      {excludeOwn.size > 0 ? (
        <p style={S.hint}>
          Les SIRET des fiches sélectionnées sont masqués dans la liste déroulante (impossible de lier une fiche à elle-même).
        </p>
      ) : null}

      <form
        onSubmit={(ev) => {
          ev.preventDefault();
          if (canSubmit) submit();
        }}
      >
        {knownSelectable.length > 0 ? (
          <div style={{ marginBottom: 18 }}>
            <label style={NV.label} htmlFor="lier-etab-known-siret">
              SIRET connu dans le dossier
            </label>
            <select
              id="lier-etab-known-siret"
              style={NV.input}
              value={pickValue}
              onChange={(ev) => {
                userOverrodeTargetRef.current = true;
                const v = ev.target.value;
                setPickValue(v);
                applyPick(v);
              }}
            >
              <option value="">— Sélectionner —</option>
              {knownSelectable.map((k) => (
                <option key={k.siret} value={k.siret}>
                  {formatDenominationSociale(k.denomination || '')} · {formatSiretFr14(k.siret)}
                </option>
              ))}
            </select>
          </div>
        ) : known.length > 0 ? (
          <p style={{ ...S.hint, marginBottom: 16 }}>
            Tous les SIRET connus correspondent aux fiches sélectionnées : utilisez la saisie manuelle pour un autre établissement.
          </p>
        ) : null}

        <div style={{ marginBottom: 14 }}>
          <label style={NV.label} htmlFor="lier-etab-denom">
            Dénomination liée
          </label>
          <input
            id="lier-etab-denom"
            style={NV.input}
            value={denomination}
            onChange={(ev) => setDenomination(ev.target.value)}
            placeholder="Raison sociale liée au SIRET"
            autoComplete="organization"
          />
        </div>
        <div style={{ marginBottom: 22 }}>
          <label style={NV.label} htmlFor="lier-etab-siret">
            SIRET (14 chiffres)
          </label>
          <input
            id="lier-etab-siret"
            style={{ ...NV.input, fontVariantNumeric: 'tabular-nums' }}
            inputMode="numeric"
            pattern="\d*"
            maxLength={32}
            value={siretDigitsState}
            onChange={onSiretInputChange}
            placeholder="ex. 123 456 789 00012"
            aria-invalid={validationHint ? 'true' : 'false'}
            aria-describedby={validationHint ? 'lier-etab-siret-hint' : undefined}
          />
          <div id="lier-etab-siret-hint" style={S.monoHint}>
            {validationHint
              ? validationHint
              : resolvedNorm.length === 14
                ? `SIRET retenu : ${formatSiretFr14(resolvedNorm)}`
                : 'Saisissez 14 chiffres ou choisissez une entrée ci-dessus.'}
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <button type="submit" style={S.btnPrimary} disabled={!canSubmit}>
            {busy ? 'Enregistrement…' : 'Valider la liaison'}
          </button>
          <button type="button" style={NV.btnOutline} disabled={busy} onClick={onCancel}>
            Annuler
          </button>
        </div>
      </form>
    </section>
  );
}
