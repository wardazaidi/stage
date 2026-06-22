/**
 * Vue native Participations (hors filiales) — hub aligné sur persistExerciceJuridiqueParticipations.
 * Les fiches au rôle « filiale » sont conservées mais éditées dans l’onglet / vue Filiales.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getExercicesHubSnapshot,
  readExerciceParticipationsHub,
  persistExerciceJuridiqueParticipations,
} from '../lib/storageKeys';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { canAccessHubLiensSiretViews } from '../lib/adminAccountsHub';
import { completenessParticipation, isParticipationFilialeRole } from '../lib/reseauTierUtils';
import { dateSortieToInputValue, HUB_ROW_DELETE_MAX_COMPLETION_PERCENT } from '../lib/hubDeletionRules';
import { toast } from '../lib/toastService';
import { NV, btnPrimaryGradient, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import AutosaveStatusBadge from '../components/AutosaveStatusBadge';
import { useDebouncedAutosave } from '../hooks/useDebouncedAutosave';
import {
  hubTableScroll,
  hubTable,
  hubTableTh,
  hubTableTd,
  hubTableCellInput,
} from '../theme/hubDataTableStyles';

function readSocCode(s) {
  if (!s || typeof s !== 'object') return '';
  return String(
    s.codeInterne ?? s.code_interne ?? s.societeCodeInterne ?? s.societe_code_interne ?? ''
  ).trim();
}

function formatDateFr(d) {
  if (!d) return '—';
  try {
    const x = new Date(String(d).split('T')[0] || d);
    if (Number.isNaN(x.getTime())) return String(d);
    return x.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (_) {
    return String(d);
  }
}

function siretDigitsStored(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 14);
}

function sirenDigitsStored(raw) {
  return String(raw || '').replace(/\D/g, '').slice(0, 9);
}

function genererCodeInternePart() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 50; i += 1) {
    s += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return s;
}

function emptyParticipation() {
  return {
    codeInterne: genererCodeInternePart(),
    societe: '',
    forme: '',
    siren: '',
    siret: '',
    pourcentageCapital: 0,
    pourcentageVote: 0,
    role: '',
    participationLiens: [],
    participationLie: false,
    dateSortie: '',
  };
}

const S = {
  ...NV,
  headerIcon: headerIconGradient('#7c3aed', '#6d28d9'),
  btnPrimary: btnPrimaryGradient('#7c3aed', '#6d28d9'),
  cellInput: hubTableCellInput,
  warnBanner: {
    marginBottom: 14,
    padding: '12px 16px',
    borderRadius: 12,
    border: '1px solid rgba(245, 158, 11, 0.4)',
    background: 'linear-gradient(180deg, rgba(254, 243, 199, 0.65) 0%, rgba(255, 251, 235, 0.9) 100%)',
    fontSize: 13,
    color: '#92400e',
    lineHeight: 1.5,
    flexShrink: 0,
  },
  infoBanner: {
    marginBottom: 14,
    padding: '12px 16px',
    borderRadius: 12,
    border: '1px solid rgba(139, 92, 246, 0.22)',
    background: 'linear-gradient(180deg, rgba(245, 243, 255, 0.95) 0%, #fff 100%)',
    fontSize: 13,
    color: '#5b21b6',
    lineHeight: 1.5,
    flexShrink: 0,
    fontVariantNumeric: 'tabular-nums',
  },
  mutedNote: {
    fontSize: 12,
    color: '#64748b',
    marginBottom: 12,
    lineHeight: 1.5,
  },
};

export default function ParticipationsView({ embedded = false }) {
  const { user, currentSociete } = useAuth();
  const canLiensHub = canAccessHubLiensSiretViews(user);
  const socCode = readSocCode(currentSociete);

  const hubSnap = useMemo(() => {
    if (!user?.id || !socCode) return { exercices: [], activeId: null };
    return getExercicesHubSnapshot(user.id, socCode);
  }, [user?.id, socCode]);

  const activeId = hubSnap.activeId;
  const activeExercice = useMemo(() => {
    const list = Array.isArray(hubSnap.exercices) ? hubSnap.exercices : [];
    return list.find((e) => e && e.id === activeId) || null;
  }, [hubSnap.exercices, activeId]);

  const [horsFilialesRows, setHorsFilialesRows] = useState([]);
  const [filialesPreserved, setFilialesPreserved] = useState([]);
  const [exerciceMeta, setExerciceMeta] = useState(null);
  const [loading, setLoading] = useState(true);
  const horsRowsRef = useRef([]);
  const filialesRowsRef = useRef([]);
  const suppressHubReloadRef = useRef(false);

  horsRowsRef.current = horsFilialesRows;
  filialesRowsRef.current = filialesPreserved;

  const reload = useCallback(() => {
    if (!user?.id || !socCode || !activeId) {
      setHorsFilialesRows([]);
      setFilialesPreserved([]);
      setExerciceMeta(null);
      setLoading(false);
      return;
    }
    const r = readExerciceParticipationsHub(user.id, socCode, activeId);
    if (!r.success) {
      toast.error(r.error || 'Lecture impossible');
      setHorsFilialesRows([]);
      setFilialesPreserved([]);
      setLoading(false);
      return;
    }
    let fullList = Array.isArray(r.participations) ? r.participations.map((x) => ({ ...x })) : [];
    const nbDemand = Math.max(0, Number(r.nombreParticipations) || 0);

    if (nbDemand > fullList.length) {
      const added = nbDemand - fullList.length;
      while (fullList.length < nbDemand) {
        fullList.push(emptyParticipation());
      }
      suppressHubReloadRef.current = true;
      try {
        const pr = persistExerciceJuridiqueParticipations(user.id, socCode, activeId, fullList, {
          nombreParticipations: nbDemand,
        });
        if (!pr.success) {
          toast.error(pr.error || 'Impossible d’ajouter les fiches automatiquement');
          fullList = Array.isArray(r.participations) ? r.participations.map((x) => ({ ...x })) : [];
        } else {
          toast.info(
            `${added} fiche(s) vide(s) ajoutée(s) automatiquement pour atteindre le nombre prévu (${nbDemand}).`
          );
        }
      } finally {
        suppressHubReloadRef.current = false;
      }
    }

    setFilialesPreserved(fullList.filter((p) => isParticipationFilialeRole(p)));
    setHorsFilialesRows(fullList.filter((p) => !isParticipationFilialeRole(p)));
    setExerciceMeta(r.exerciceSnapshot || null);
    setLoading(false);
  }, [user?.id, socCode, activeId]);

  useEffect(() => {
    setLoading(true);
    reload();
  }, [reload]);

  useEffect(() => {
    const bump = () => {
      if (suppressHubReloadRef.current) return;
      reload();
      requestAnimationFrame(() => reload());
    };
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    window.addEventListener(FINAXIS_EVENT.API_CACHE_READY, bump);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
      window.removeEventListener(FINAXIS_EVENT.API_CACHE_READY, bump);
    };
  }, [reload]);

  const mergedParticipationsList = useMemo(
    () => [...horsFilialesRows.map((x) => ({ ...x })), ...filialesPreserved.map((x) => ({ ...x }))],
    [horsFilialesRows, filialesPreserved]
  );

  const persistParticipationsSilent = useCallback(async () => {
    if (!user?.id || !socCode || !activeId) return false;
    const merged = [...horsRowsRef.current.map((x) => ({ ...x })), ...filialesRowsRef.current.map((x) => ({ ...x }))];
    const res = persistExerciceJuridiqueParticipations(user.id, socCode, activeId, merged);
    if (!res.success) {
      toast.error(res.error || 'Sauvegarde automatique impossible');
      return false;
    }
    return true;
  }, [user?.id, socCode, activeId]);

  const { saveStatus, presentation } = useDebouncedAutosave({
    enabled: Boolean(user?.id && socCode && activeId && !loading),
    resetKey: activeId,
    deps: [mergedParticipationsList, loading],
    onPersist: persistParticipationsSilent,
    delayMs: 850,
    suppressReloadRef: suppressHubReloadRef,
  });

  const updateRow = (idx, patch) => {
    setHorsFilialesRows((prev) => prev.map((r, j) => (j === idx ? { ...r, ...patch } : r)));
  };

  const rs = String(currentSociete?.raisonSociale || currentSociete?.raison_sociale || '—').trim();

  if (!currentSociete) {
    return (
      <div className="native-view-modern" style={S.page}>
        <p style={{ padding: 24, color: '#64748b' }}>Choisissez une société dans le HUB.</p>
      </div>
    );
  }

  const innerBody = () => {
    if (!activeId) {
      if (!embedded) return null;
      return (
        <p style={{ padding: 12, color: '#64748b', margin: 0 }}>
          Sélectionnez un exercice actif pour charger les participations.
        </p>
      );
    }

    if (loading) {
      return <p style={{ padding: 24, color: '#64748b' }}>Chargement…</p>;
    }

    return (
      <>
        {embedded && activeId ? (
          <div style={{ ...S.infoBanner, marginBottom: 12 }}>
            <strong>Participations</strong> (hors filiales) · exercice{' '}
            <strong>{activeExercice?.codeExercice || exerciceMeta?.codeExercice || activeId}</strong>
          </div>
        ) : null}

        {filialesPreserved.length > 0 ? (
          <p style={S.mutedNote}>
            <strong>{filialesPreserved.length}</strong> fiche(s) au rôle « filiale » sont conservées dans le dossier — les
            modifier dans l’onglet{' '}
            <Link to={getDashboardModuleHref('filiales')} style={{ fontWeight: 700 }}>
              Filiales
            </Link>{' '}
            ou la route dédiée.
          </p>
        ) : null}

        <p style={{ ...S.mutedNote, marginTop: 0 }}>
          Participations <strong>autres que les filiales</strong> : sociétés du réseau, parts et rôles.
          {canLiensHub ? (
            <>
              {' '}
              Liaisons SIRET dans{' '}
              <Link to={getDashboardModuleHref('liensEtablissements')} style={{ fontWeight: 700, color: '#6d28d9' }}>
                Liens des sociétés
              </Link>
              .
            </>
          ) : (
            <span> Liaisons SIRET : réservées aux administrateurs de la société.</span>
          )}{' '}
          Le nombre de fiches et les réductions se règlent dans{' '}
          <Link to={getDashboardModuleHref('parametres')} style={{ fontWeight: 700 }}>
            Paramètres
          </Link>
          . La saisie est <strong>enregistrée automatiquement</strong>. Si la complétude dépasse{' '}
          <strong>{HUB_ROW_DELETE_MAX_COMPLETION_PERCENT}&nbsp;%</strong>, utilisez la <strong>date de sortie</strong>.
        </p>

        {embedded ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 10 }}>
            <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
          </div>
        ) : null}

        <div style={hubTableScroll}>
          <table style={hubTable}>
            <thead>
              <tr>
                <th style={hubTableTh}>%</th>
                <th style={hubTableTh}>Société</th>
                <th style={hubTableTh}>Forme</th>
                <th style={hubTableTh}>SIREN</th>
                <th style={hubTableTh}>SIRET</th>
                <th style={hubTableTh}>% Capital</th>
                <th style={hubTableTh}>% Vote</th>
                <th style={hubTableTh}>Rôle</th>
                <th style={hubTableTh} title="Liens SIRET (Liens des sociétés)">
                  Liens
                </th>
                <th style={hubTableTh}>Sortie</th>
              </tr>
            </thead>
            <tbody>
              {horsFilialesRows.length === 0 ? (
                <tr>
                  <td colSpan={10} style={{ ...hubTableTd, color: '#64748b', fontStyle: 'italic' }}>
                    Aucune participation hors filiale — définissez le nombre prévu dans Paramètres puis rafraîchissez, ou
                    classez une société depuis Liens des sociétés.
                  </td>
                </tr>
              ) : (
                horsFilialesRows.map((p, idx) => {
                  const pct = completenessParticipation(p);
                  const liensN = Array.isArray(p.participationLiens) ? p.participationLiens.length : 0;
                  const linked =
                    liensN > 0 || p.participationLie === true || p.participationLie === 'true';
                  return (
                    <tr key={p.codeInterne || `part-${idx}`}>
                      <td style={hubTableTd}>
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: 8,
                            fontSize: 11,
                            fontWeight: 800,
                            background: pct >= 100 ? 'rgba(16,185,129,0.15)' : 'rgba(148,163,184,0.2)',
                            color: pct >= 100 ? '#047857' : '#64748b',
                          }}
                        >
                          {pct}%
                        </span>
                      </td>
                      <td style={hubTableTd}>
                        <input
                          style={{ ...S.cellInput, minWidth: 140 }}
                          value={p.societe || ''}
                          onChange={(ev) => updateRow(idx, { societe: ev.target.value })}
                        />
                      </td>
                      <td style={hubTableTd}>
                        <input
                          style={{ ...S.cellInput, minWidth: 88 }}
                          value={p.forme || ''}
                          onChange={(ev) => updateRow(idx, { forme: ev.target.value })}
                        />
                      </td>
                      <td style={hubTableTd}>
                        <input
                          style={{ ...S.cellInput, maxWidth: 96, fontVariantNumeric: 'tabular-nums' }}
                          inputMode="numeric"
                          value={sirenDigitsStored(p.siren)}
                          maxLength={9}
                          onChange={(ev) => updateRow(idx, { siren: sirenDigitsStored(ev.target.value) })}
                        />
                      </td>
                      <td style={hubTableTd}>
                        <input
                          style={{ ...S.cellInput, minWidth: 132, fontVariantNumeric: 'tabular-nums' }}
                          inputMode="numeric"
                          value={siretDigitsStored(p.siret)}
                          maxLength={14}
                          title="SIRET 14 chiffres"
                          onChange={(ev) => updateRow(idx, { siret: siretDigitsStored(ev.target.value) })}
                        />
                      </td>
                      <td style={hubTableTd}>
                        <input
                          type="number"
                          style={{ ...S.cellInput, maxWidth: 88 }}
                          step={0.01}
                          min={0}
                          max={100}
                          value={p.pourcentageCapital === 0 || p.pourcentageCapital ? String(p.pourcentageCapital) : ''}
                          onChange={(ev) =>
                            updateRow(idx, { pourcentageCapital: parseFloat(ev.target.value) || 0 })
                          }
                        />
                      </td>
                      <td style={hubTableTd}>
                        <input
                          type="number"
                          style={{ ...S.cellInput, maxWidth: 88 }}
                          step={0.01}
                          min={0}
                          max={100}
                          value={p.pourcentageVote === 0 || p.pourcentageVote ? String(p.pourcentageVote) : ''}
                          onChange={(ev) =>
                            updateRow(idx, { pourcentageVote: parseFloat(ev.target.value) || 0 })
                          }
                        />
                      </td>
                      <td style={hubTableTd}>
                        <input
                          style={{ ...S.cellInput, minWidth: 120 }}
                          value={p.role || ''}
                          placeholder="Associé, Coentreprise…"
                          title="Évitez « filiale » — utilisez l’onglet Filiales"
                          onChange={(ev) => updateRow(idx, { role: ev.target.value })}
                        />
                      </td>
                      <td style={{ ...hubTableTd, textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={linked}
                          title={`${liensN} lien(s) — détail dans Liens des sociétés`}
                          onChange={(ev) => {
                            const c = ev.target.checked;
                            updateRow(
                              idx,
                              c
                                ? { participationLie: true }
                                : { participationLie: false, participationLiens: [] }
                            );
                          }}
                        />
                      </td>
                      <td style={hubTableTd}>
                        <input
                          type="date"
                          style={{ ...S.cellInput, maxWidth: 138 }}
                          value={dateSortieToInputValue(p.dateSortie)}
                          title="Date de sortie du périmètre"
                          onChange={(ev) => updateRow(idx, { dateSortie: ev.target.value || '' })}
                        />
                      </td>
                      <td style={hubTableTd}>
                        <button
                          type="button"
                          style={forbidDel ? { ...S.btnDanger, opacity: 0.45, cursor: 'not-allowed' } : S.btnDanger}
                          disabled={forbidDel}
                          title={
                            forbidDel
                              ? `Complétude > ${HUB_ROW_DELETE_MAX_COMPLETION_PERCENT} % : date de sortie obligatoire à la place de la suppression`
                              : 'Supprimer la ligne'
                          }
                          onClick={() => removeRow(idx)}
                        >
                          Suppr.
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  if (embedded) {
    return (
      <div
        style={{
          flex: '0 0 auto',
          width: '100%',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
          boxSizing: 'border-box',
        }}
      >
        {innerBody()}
      </div>
    );
  }

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.header}>
        <div style={S.headerLeft}>
          <div style={S.headerIcon}>🤝</div>
          <div>
            <h2 style={S.headerTitle}>Participations</h2>
            <p style={S.headerSub}>
              Sociétés détenues ou associées (hors filiales) pour <strong>{rs}</strong>. Filiales :{' '}
              <Link to={getDashboardModuleHref('filiales')} style={{ fontWeight: 700 }}>
                vue Filiales
              </Link>
              {' '}·{' '}
              <Link to={getDashboardModuleHref('etablissements')} style={{ fontWeight: 700 }}>
                Établissements
              </Link>
              .
            </p>
          </div>
        </div>
        <div style={{ ...S.actions, flexWrap: 'wrap' }}>
          <AutosaveStatusBadge label={presentation.label} color={presentation.color} saveStatus={saveStatus} />
          <Link to={getDashboardModuleHref('exercices')} style={S.btnOutline}>
            Exercices
          </Link>
          {canLiensHub ? (
            <Link to={getDashboardModuleHref('liensEtablissements')} style={S.btnOutline}>
              Liens des sociétés
            </Link>
          ) : null}
        </div>
      </div>

      {!activeId ? (
        <div style={S.warnBanner}>
          <strong>Aucun exercice actif.</strong> Sélectionnez ou créez un exercice.
          <div style={{ marginTop: 10 }}>
            <Link to={getDashboardModuleHref('exercices')} style={{ ...S.btnOutline, fontWeight: 700, color: '#b45309' }}>
              Ouvrir Exercices
            </Link>
          </div>
        </div>
      ) : (
        <div style={S.infoBanner}>
          Données pour l&apos;exercice actif{' '}
          <strong>{activeExercice?.codeExercice || exerciceMeta?.codeExercice || activeId}</strong>
          {(activeExercice?.dateDebut || exerciceMeta?.dateDebut) ? (
            <>
              {' '}
              · {formatDateFr(activeExercice?.dateDebut || exerciceMeta?.dateDebut)} →{' '}
              {formatDateFr(activeExercice?.dateFin || exerciceMeta?.dateFin)}
            </>
          ) : null}
        </div>
      )}

      {innerBody()}
    </div>
  );
}
