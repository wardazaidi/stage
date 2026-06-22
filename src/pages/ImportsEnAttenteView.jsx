/**
 * Imports en attente — vue React native (file d’attente post-import Excel, alignée sur le legacy).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import { getExercicesHubSnapshot } from '../lib/storageKeys';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { refreshLegacyAdministratorSnapshot } from '../lib/societeHubSync';
import {
  getImportsEnAttenteSnapshot,
  buildAssocieEnAttenteKey,
  buildEtablissementEnAttenteKey,
  buildParticipationEnAttenteKey,
  buildSocieteEnAttenteKey,
  buildUtilisateurEnAttenteKey,
  societeEnAttenteLabel,
  confirmAssocieEnAttenteHub,
  removeAssociesEnAttenteByKeysHub,
  confirmEtablissementEnAttenteHub,
  removeEtablissementsEnAttenteByKeysHub,
  confirmParticipationEnAttenteHub,
  removeParticipationsEnAttenteByKeysHub,
  removeUtilisateursEnAttenteByKeysHub,
  removeSocietesEnAttenteByKeysHub,
} from '../lib/importsEnAttenteHub';

const LIGHT = {
  page: {
    ...NV.page,
    background: 'linear-gradient(168deg, #fffbeb 0%, #fef9c3 18%, #ffffff 100%)',
    color: '#0f172a',
  },
  header: {
    ...NV.header,
    marginBottom: 18,
    background: '#ffffff',
    border: '1px solid rgba(180, 83, 9, 0.15)',
    boxShadow: '0 2px 12px rgba(15, 23, 42, 0.06)',
  },
  title: { ...NV.headerTitle, color: '#0f172a' },
  sub: { ...NV.headerSub, color: '#64748b' },
  card: {
    background: '#ffffff',
    border: '1px solid rgba(180, 83, 9, 0.14)',
    boxShadow: '0 2px 10px rgba(15, 23, 42, 0.05)',
    color: '#0f172a',
  },
};

function readSocCode(s) {
  return String(s?.codeInterne ?? s?.code_interne ?? s?.societeCodeInterne ?? '').trim();
}

function sectionTitle(icon, label) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
      <span style={{ fontSize: 22 }} aria-hidden>
        {icon}
      </span>
      <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: 'var(--nv-field-title, #1d4ed8)' }}>{label}</h2>
    </div>
  );
}

export default function ImportsEnAttenteView() {
  const { user, currentSociete } = useAuth();
  const [tick, setTick] = useState(0);

  const societeCode = useMemo(() => readSocCode(currentSociete), [currentSociete]);

  const exerciceActifId = useMemo(() => {
    if (!user?.id || !societeCode) return null;
    const snap = getExercicesHubSnapshot(user.id, societeCode);
    return snap?.activeId || null;
  }, [user?.id, societeCode, tick]);

  const snap = useMemo(() => {
    if (!user?.id || !societeCode || !exerciceActifId) {
      return { ready: false, error: null, societesEnAttente: [], jur: null, societeActionsLocked: false };
    }
    const r = getImportsEnAttenteSnapshot(user.id, societeCode, exerciceActifId);
    if (!r.success) {
      return {
        ready: false,
        error: r.error || 'Lecture impossible',
        societesEnAttente: r.societesEnAttente || [],
        jur: null,
        societeActionsLocked: !!r.societeActionsLocked,
      };
    }
    return {
      ready: true,
      error: null,
      societesEnAttente: r.societesEnAttente,
      jur: r.jur,
      exerciceSnapshot: r.exerciceSnapshot,
      societeActionsLocked: r.societeActionsLocked,
    };
  }, [user?.id, societeCode, exerciceActifId, tick]);

  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
    return () => window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, bump);
  }, []);

  const bump = useCallback(() => setTick((n) => n + 1), []);

  const afterMutation = useCallback(() => {
    refreshLegacyAdministratorSnapshot();
    bump();
  }, [bump]);

  const jur = snap.jur || {};
  const associesEA = Array.isArray(jur.associesEnAttente) ? jur.associesEnAttente : [];
  const etabEA = Array.isArray(jur.etablissementsEnAttente) ? jur.etablissementsEnAttente : [];
  const partEA = Array.isArray(jur.participationsEnAttente) ? jur.participationsEnAttente : [];
  const usersEA = Array.isArray(jur.utilisateursEnAttente) ? jur.utilisateursEnAttente : [];

  const runJur = async (fn, okMsg) => {
    if (!user?.id || !societeCode || !exerciceActifId) return;
    const r = await Promise.resolve(fn());
    if (r.success) {
      toast.success(okMsg);
      afterMutation();
    } else toast.error(r.error || 'Action impossible.');
  };

  const headerIcon = headerIconGradient('#d97706', '#ea580c');

  if (!currentSociete || !user?.id) {
    return (
      <div className="native-view-modern" style={LIGHT.page}>
        <header style={LIGHT.header}>
          <h1 style={LIGHT.title}>Imports en attente</h1>
          <p style={LIGHT.sub}>Sélectionnez une société pour afficher les files d’import.</p>
        </header>
      </div>
    );
  }

  if (!exerciceActifId) {
    return (
      <div className="native-view-modern" style={LIGHT.page}>
        <header style={LIGHT.header}>
          <h1 style={LIGHT.title}>Imports en attente</h1>
          <p style={LIGHT.sub}>Aucun exercice actif — choisissez un exercice dans le bandeau HUB.</p>
        </header>
      </div>
    );
  }

  if (!snap.ready) {
    return (
      <div className="native-view-modern" style={LIGHT.page}>
        <header style={LIGHT.header}>
          <h1 style={LIGHT.title}>Imports en attente</h1>
          <p style={LIGHT.sub}>{snap.error || 'Chargement…'}</p>
        </header>
      </div>
    );
  }

  const exLabel = snap.exerciceSnapshot?.codeExercice || 'Exercice';

  return (
    <div className="native-view-modern" style={LIGHT.page}>
      <header style={LIGHT.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', width: '100%' }}>
          <div style={headerIcon} aria-hidden>
            ⏳
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={LIGHT.title}>Imports en attente</h1>
            <p style={LIGHT.sub}>
              Données importées en attente de validation pour{' '}
              <strong>{formatDenominationSociale(currentSociete?.raisonSociale || currentSociete?.raison_sociale || '') || societeCode}</strong> — exercice <strong>{exLabel}</strong>.
              Confirmer intègre la ligne dans la liste principale ; supprimer retire uniquement la file d’attente.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link to="/dashboard/importExcel" className="btn btn-outline btn-sm">
              Import Excel
            </Link>
            <Link to="/dashboard/utilisateursMaSociete" className="btn btn-outline btn-sm">
              Utilisateurs Ma Société
            </Link>
          </div>
        </div>
      </header>

      <div
        className="card view-card-harmonized"
        style={{
          padding: 14,
          marginBottom: 16,
          borderLeft: '4px solid #f59e0b',
          ...LIGHT.card,
        }}
      >
        <strong>Sociétés (compte)</strong> : la confirmation d’une société importée repose sur le moteur métier
        (classes Société / Exercice). Retirez les lignes obsolètes ici ; pour une intégration complète, passez par{' '}
        <Link to="/dashboard/importExcel">Import Excel (vue classique)</Link> si le moteur est chargé.
      </div>

      {/* Sociétés en attente */}
      <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, ...LIGHT.card }}>
        {sectionTitle('🏢', 'Sociétés en attente (compte administrateur)')}
        {snap.societeActionsLocked ? (
          <p style={{ margin: 0, fontSize: 13, color: '#b45309' }}>
            Actions indisponibles sur ce compte (compte délégué).
          </p>
        ) : null}
        {snap.societesEnAttente.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>Aucune société en attente.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', fontSize: 13, margin: 0 }}>
              <thead>
                <tr style={{ background: '#fffbeb' }}>
                  <th style={{ padding: 10 }}>Société</th>
                  <th style={{ padding: 10 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {snap.societesEnAttente.map((s, i) => {
                  const k = buildSocieteEnAttenteKey(s).toLowerCase();
                  return (
                    <tr key={`${k}-${i}`}>
                      <td style={{ padding: 10 }}>{societeEnAttenteLabel(s)}</td>
                      <td style={{ padding: 10 }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ borderColor: '#ef4444', color: '#b91c1c' }}
                          disabled={snap.societeActionsLocked}
                          onClick={async () => {
                            if (
                              !(await hubConfirm({
                                title: 'Retirer de la file',
                                body: 'Retirer cette société de la file d’attente ?',
                                danger: true,
                              }))
                            ) {
                              return;
                            }
                            const r = removeSocietesEnAttenteByKeysHub(user.id, [k]);
                            if (r.success) {
                              toast.success('Ligne retirée de la file.');
                              afterMutation();
                            } else toast.error(r.error || 'Erreur');
                          }}
                        >
                          Supprimer de la file
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Associés */}
      <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, ...LIGHT.card }}>
        {sectionTitle('👥', 'Associés en attente')}
        {associesEA.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>Aucun associé en attente.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', fontSize: 13, margin: 0 }}>
              <thead>
                <tr style={{ background: '#fffbeb' }}>
                  <th style={{ padding: 10 }}>Nom</th>
                  <th style={{ padding: 10 }}>Prénom</th>
                  <th style={{ padding: 10 }}>E-mail</th>
                  <th style={{ padding: 10 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {associesEA.map((a, i) => {
                  const k = buildAssocieEnAttenteKey(a).toLowerCase();
                  return (
                    <tr key={`${k}-${i}`}>
                      <td style={{ padding: 10 }}>{a.nom || '—'}</td>
                      <td style={{ padding: 10 }}>{a.prenom || '—'}</td>
                      <td style={{ padding: 10 }}>{a.email || '—'}</td>
                      <td style={{ padding: 10, whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ marginRight: 8 }}
                          onClick={() =>
                            runJur(
                              () => confirmAssocieEnAttenteHub(user.id, societeCode, exerciceActifId, k),
                              'Associé confirmé et ajouté à la liste.'
                            )
                          }
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ borderColor: '#ef4444', color: '#b91c1c' }}
                          onClick={async () => {
                            if (
                              !(await hubConfirm({
                                title: 'Retirer de la file',
                                body: 'Supprimer cette ligne de la file ?',
                                danger: true,
                              }))
                            ) {
                              return;
                            }
                            runJur(
                              () => removeAssociesEnAttenteByKeysHub(user.id, societeCode, exerciceActifId, [k]),
                              'Ligne supprimée.'
                            );
                          }}
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Établissements */}
      <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, ...LIGHT.card }}>
        {sectionTitle('🏭', 'Établissements secondaires en attente')}
        {etabEA.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>Aucun établissement en attente.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', fontSize: 13, margin: 0 }}>
              <thead>
                <tr style={{ background: '#fffbeb' }}>
                  <th style={{ padding: 10 }}>SIRET</th>
                  <th style={{ padding: 10 }}>Dénomination</th>
                  <th style={{ padding: 10 }}>Ville</th>
                  <th style={{ padding: 10 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {etabEA.map((e, i) => {
                  const k = buildEtablissementEnAttenteKey(e).toLowerCase();
                  return (
                    <tr key={`${k}-${i}`}>
                      <td style={{ padding: 10, fontFamily: 'monospace' }}>{e.siret || '—'}</td>
                      <td style={{ padding: 10 }}>{formatDenominationSociale(e.denomination || '') || '—'}</td>
                      <td style={{ padding: 10 }}>{e.ville || '—'}</td>
                      <td style={{ padding: 10, whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ marginRight: 8 }}
                          onClick={() =>
                            runJur(
                              () => confirmEtablissementEnAttenteHub(user.id, societeCode, exerciceActifId, k),
                              'Établissement confirmé.'
                            )
                          }
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ borderColor: '#ef4444', color: '#b91c1c' }}
                          onClick={async () => {
                            if (
                              !(await hubConfirm({
                                title: 'Retirer de la file',
                                body: 'Supprimer cette ligne ?',
                                danger: true,
                              }))
                            ) {
                              return;
                            }
                            runJur(
                              () => removeEtablissementsEnAttenteByKeysHub(user.id, societeCode, exerciceActifId, [k]),
                              'Ligne supprimée.'
                            );
                          }}
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Participations */}
      <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, ...LIGHT.card }}>
        {sectionTitle('📌', 'Participations en attente')}
        {partEA.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>Aucune participation en attente.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', fontSize: 13, margin: 0 }}>
              <thead>
                <tr style={{ background: '#fffbeb' }}>
                  <th style={{ padding: 10 }}>SIRET</th>
                  <th style={{ padding: 10 }}>Société</th>
                  <th style={{ padding: 10 }}>Forme</th>
                  <th style={{ padding: 10 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {partEA.map((p, i) => {
                  const k = buildParticipationEnAttenteKey(p).toLowerCase();
                  return (
                    <tr key={`${k}-${i}`}>
                      <td style={{ padding: 10, fontFamily: 'monospace' }}>{p.siret || '—'}</td>
                      <td style={{ padding: 10 }}>{formatDenominationSociale(p.societe || p.denomination || '') || '—'}</td>
                      <td style={{ padding: 10 }}>{p.forme || '—'}</td>
                      <td style={{ padding: 10, whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          style={{ marginRight: 8 }}
                          onClick={() =>
                            runJur(
                              () => confirmParticipationEnAttenteHub(user.id, societeCode, exerciceActifId, k),
                              'Participation confirmée.'
                            )
                          }
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ borderColor: '#ef4444', color: '#b91c1c' }}
                          onClick={async () => {
                            if (
                              !(await hubConfirm({
                                title: 'Retirer de la file',
                                body: 'Supprimer cette ligne ?',
                                danger: true,
                              }))
                            ) {
                              return;
                            }
                            runJur(
                              () => removeParticipationsEnAttenteByKeysHub(user.id, societeCode, exerciceActifId, [k]),
                              'Ligne supprimée.'
                            );
                          }}
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Utilisateurs importés sans compte */}
      <div className="card view-card-harmonized" style={{ padding: 20, marginBottom: 18, ...LIGHT.card }}>
        {sectionTitle('🪪', 'Utilisateurs importés (sans compte)')}
        <p style={{ margin: '0 0 12px', fontSize: 13, color: '#64748b' }}>
          Retrait de la file uniquement ; pour créer les comptes, utilisez{' '}
          <Link to="/dashboard/utilisateursMaSociete">Utilisateurs Ma Société</Link>.
        </p>
        {usersEA.length === 0 ? (
          <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>Aucun utilisateur en attente d’identifiants.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table className="table" style={{ width: '100%', fontSize: 13, margin: 0 }}>
              <thead>
                <tr style={{ background: '#fffbeb' }}>
                  <th style={{ padding: 10 }}>Prénom</th>
                  <th style={{ padding: 10 }}>Nom</th>
                  <th style={{ padding: 10 }}>E-mail</th>
                  <th style={{ padding: 10 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {usersEA.map((u, i) => {
                  const k = buildUtilisateurEnAttenteKey(u).toLowerCase();
                  return (
                    <tr key={`${k}-${i}`}>
                      <td style={{ padding: 10 }}>{u.prenom || '—'}</td>
                      <td style={{ padding: 10 }}>{u.nom || '—'}</td>
                      <td style={{ padding: 10 }}>{u.email || '—'}</td>
                      <td style={{ padding: 10 }}>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          style={{ borderColor: '#ef4444', color: '#b91c1c' }}
                          onClick={async () => {
                            if (
                              !(await hubConfirm({
                                title: 'Retirer de la file',
                                body: 'Retirer cet import de la file ?',
                                danger: true,
                              }))
                            ) {
                              return;
                            }
                            runJur(
                              () => removeUtilisateursEnAttenteByKeysHub(user.id, societeCode, exerciceActifId, [k]),
                              'Ligne supprimée.'
                            );
                          }}
                        >
                          Supprimer de la file
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
