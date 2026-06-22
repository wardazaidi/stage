/**
 * Gestion de tous les comptes — fusion par e-mail, filtres, exports, actions (legacy admin-manager / gestion-comptes-manager).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getAdminAccounts,
  hubChangeAdministrateurRole,
  hubDeleteAdministrateur,
  hubSwitchAdministrateurSession,
  hubUpdateAdministrateurPassword,
} from '../lib/storageKeys';
import {
  mergeAdministrateursByEmail,
  sortMergedAdministrateurs,
  filterAdministrateursMerged,
  exportAdministrateursCsv,
  exportAdministrateursJson,
  adminDisplayName,
  adminPrimarySocieteLabel,
  societesCount,
  canAccessGestionComptesHub,
  formatEffectiveLastConnection,
} from '../lib/adminAccountsHub';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { toast } from '../lib/toastService';
import { hubConfirm } from '../lib/hubDialog.js';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';

function roleLabel(role) {
  if (role === 'super-admin') return '⭐ Super-Admin';
  if (role === 'admin') return '👑 Admin';
  return '👤 Utilisateur';
}

const modalOverlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(148, 163, 184, 0.38)',
  zIndex: 100000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 20,
  backdropFilter: 'blur(4px)',
};

/** Contourne `body.theme-modern` (styles.css : fond / cartes sombres). */
const LIGHT = {
  page: {
    ...NV.page,
    background: 'linear-gradient(168deg, #eef6f7 0%, #f4f8fc 42%, #ffffff 100%)',
    color: '#0f172a',
  },
  header: {
    ...NV.header,
    marginBottom: 18,
    background: '#ffffff',
    border: '1px solid rgba(15, 23, 42, 0.09)',
    boxShadow: '0 2px 12px rgba(15, 23, 42, 0.06)',
  },
  title: { ...NV.headerTitle, color: '#0f172a' },
  sub: { ...NV.headerSub, color: '#64748b' },
  card: {
    background: '#ffffff',
    border: '1px solid rgba(15, 23, 42, 0.09)',
    boxShadow: '0 2px 10px rgba(15, 23, 42, 0.05)',
    color: '#0f172a',
  },
};

const modalPanel = {
  background: '#fff',
  borderRadius: 16,
  maxWidth: 520,
  width: '100%',
  maxHeight: '90vh',
  overflow: 'auto',
  boxShadow: '0 25px 80px rgba(0,0,0,0.22)',
};

function generatePassword(len = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  let pwd = '';
  for (let i = 0; i < len; i += 1) pwd += chars.charAt(Math.floor(Math.random() * chars.length));
  return pwd;
}

function societeOptions(admin) {
  const societes = Array.isArray(admin?.societes) ? admin.societes : [];
  return societes
    .filter(Boolean)
    .map((s) => ({
      code: String(s.codeInterne || '').trim(),
      label:
        formatDenominationSociale(s.raisonSociale || s.raison_sociale || '') ||
        String(s.siret || s.codeInterne || '').trim() ||
        'Société',
    }))
    .filter((x) => x.code);
}

export default function GestionComptesHubView() {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const [accessAdmin, setAccessAdmin] = useState(null);
  const [accessSocCode, setAccessSocCode] = useState('');

  const [pwdAdmin, setPwdAdmin] = useState(null);
  const [pwdNew, setPwdNew] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');

  const [roleAdmin, setRoleAdmin] = useState(null);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const onSaved = () => refresh();
    window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
    window.addEventListener('storage', onSaved);
    return () => {
      window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
      window.removeEventListener('storage', onSaved);
    };
  }, [refresh]);

  const administrateurs = useMemo(() => {
    const { administrateurs: list } = getAdminAccounts();
    return Array.isArray(list) ? list : [];
  }, [tick]);

  const merged = useMemo(
    () => sortMergedAdministrateurs(mergeAdministrateursByEmail(administrateurs)),
    [administrateurs]
  );

  const filtered = useMemo(
    () =>
      filterAdministrateursMerged(merged, {
        search,
        roleFilter,
        statusFilter,
      }),
    [merged, search, roleFilter, statusFilter]
  );

  const stats = useMemo(() => {
    const superAdmins = merged.filter((a) => a.role === 'super-admin').length;
    const admins = merged.filter((a) => a.role === 'admin').length;
    const users = merged.length - superAdmins - admins;
    return { total: merged.length, superAdmins, admins, users };
  }, [merged]);

  const allowed = canAccessGestionComptesHub(user);
  const actorId = user?.id;

  const openAccessModal = (admin) => {
    const opts = societeOptions(admin);
    setAccessAdmin(admin);
    setAccessSocCode(opts[0]?.code || String(admin.societeCouranteCodeInterne || '').trim() || '');
  };

  const confirmAccess = async () => {
    if (!accessAdmin || !actorId) return;
    if (accessAdmin.id === actorId) {
      toast.info('Vous êtes déjà connecté avec ce compte.');
      setAccessAdmin(null);
      return;
    }
    const msg =
      'Vous allez basculer sur ce compte et quitter la session actuelle. Les données non enregistrées ailleurs peuvent être perdues. Continuer ?';
    if (
      !(await hubConfirm({
        title: 'Changer de compte administrateur',
        body: msg,
        confirmLabel: 'Basculer',
      }))
    ) {
      return;
    }
    const res = hubSwitchAdministrateurSession(accessAdmin.id, accessSocCode || undefined);
    if (!res.success) {
      toast.error(res.error || 'Impossible de basculer');
      return;
    }
    toast.success('Session mise à jour — rechargement…');
    setAccessAdmin(null);
    window.setTimeout(() => window.location.reload(), 350);
  };

  const submitPassword = () => {
    if (!pwdAdmin || !actorId) return;
    if (pwdNew !== pwdConfirm) {
      toast.error('Les mots de passe ne correspondent pas.');
      return;
    }
    if (!pwdNew.trim()) {
      toast.error('Saisissez un mot de passe.');
      return;
    }
    const res = hubUpdateAdministrateurPassword(actorId, pwdAdmin.id, pwdNew.trim());
    if (!res.success) {
      toast.error(res.error || 'Erreur');
      return;
    }
    toast.success('Mot de passe mis à jour.');
    setPwdAdmin(null);
    setPwdNew('');
    setPwdConfirm('');
    refresh();
  };

  const applyRole = (newRole) => {
    if (!roleAdmin || !actorId) return;
    const res = hubChangeAdministrateurRole(actorId, roleAdmin.id, newRole);
    if (!res.success) {
      toast.error(res.error || 'Erreur');
      return;
    }
    toast.success('Rôle mis à jour.');
    setRoleAdmin(null);
    refresh();
  };

  const confirmDelete = async (admin) => {
    if (!actorId) return;
    if (admin.id === actorId) {
      toast.error('Impossible de supprimer votre propre compte.');
      return;
    }
    const nom = adminDisplayName(admin);
    if (
      !(await hubConfirm({
        title: 'Supprimer le compte administrateur',
        body: `Supprimer définitivement le compte « ${nom} » ?\n\nCette action retire l’administrateur et ses données du stockage local (irréversible).`,
        danger: true,
        confirmLabel: 'Supprimer définitivement',
      }))
    ) {
      return;
    }
    const res = hubDeleteAdministrateur(actorId, admin.id);
    if (!res.success) {
      toast.error(res.error || 'Erreur');
      return;
    }
    toast.success('Compte supprimé.');
    refresh();
  };

  const onExport = (fmt) => {
    if (!filtered.length) {
      toast.error('Aucun compte à exporter avec les filtres actuels.');
      return;
    }
    if (fmt === 'json') exportAdministrateursJson(filtered);
    else exportAdministrateursCsv(filtered);
    toast.success(`${filtered.length} compte(s) exporté(s) (${fmt.toUpperCase()}).`);
  };

  const headerIcon = headerIconGradient('#6366f1', '#8b5cf6');

  if (!allowed) {
    return (
      <div className="native-view-modern gestion-comptes-hub-light" style={LIGHT.page}>
        <header style={LIGHT.header}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16 }}>
            <div style={headerIcon} aria-hidden>
              👥
            </div>
            <div>
              <h1 style={LIGHT.title}>Gestion des comptes</h1>
              <p style={LIGHT.sub}>Accès réservé aux administrateurs.</p>
            </div>
          </div>
        </header>
        <div className="card view-card-harmonized" style={{ padding: 24, ...LIGHT.card }}>
          Vous n&apos;avez pas les droits pour ouvrir ce module.
        </div>
      </div>
    );
  }

  const accessOpts = accessAdmin ? societeOptions(accessAdmin) : [];

  return (
    <div className="native-view-modern gestion-comptes-hub-light" style={LIGHT.page}>
      <header style={LIGHT.header}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap', width: '100%' }}>
          <div style={headerIcon} aria-hidden>
            👥
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={LIGHT.title}>Gestion de tous les comptes</h1>
            <p style={LIGHT.sub}>
              Fusion par e-mail, filtres, exports CSV/JSON et actions alignées sur l&apos;ancien panneau admin.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => onExport('csv')}>
              📥 CSV
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => onExport('json')}>
              📥 JSON
            </button>
            <Link to="/dashboard/administration" className="btn btn-outline btn-sm">
              ← Administration
            </Link>
          </div>
        </div>
      </header>

      <div
        className="card view-card-harmonized"
        style={{
          padding: 16,
          marginBottom: 14,
          display: 'flex',
          gap: 10,
          flexWrap: 'wrap',
          alignItems: 'center',
          ...LIGHT.card,
        }}
      >
        <input
          type="search"
          className="form-input"
          placeholder="🔍 Nom, e-mail, identifiant ou société…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ flex: '1 1 220px', minWidth: 180 }}
        />
        <select className="form-select" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} style={{ minWidth: 140 }}>
          <option value="all">Tous les rôles</option>
          <option value="super-admin">⭐ Super-Admin</option>
          <option value="admin">👑 Admin</option>
          <option value="user">👤 Utilisateurs</option>
        </select>
        <select className="form-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} style={{ minWidth: 160 }} aria-label="Filtrer par statut de connexion">
          <option value="all">Tous les statuts</option>
          <option value="active">✅ Actifs (connexion sous 7 j.)</option>
          <option value="inactive">⬜ Inactifs ou jamais connectés</option>
        </select>
        <button
          type="button"
          className="btn btn-outline btn-sm"
          onClick={() => {
            setSearch('');
            setRoleFilter('all');
            setStatusFilter('all');
          }}
        >
          ✕ Réinitialiser
        </button>
      </div>

      <div
        className="card view-card-harmonized"
        style={{
          padding: '12px 16px',
          marginBottom: 16,
          fontSize: 12,
          color: '#475569',
          border: '1px solid #e2e8f0',
          background: '#f1f5f9',
          boxShadow: 'none',
        }}
      >
        <strong style={{ color: '#0f172a' }}>{stats.total}</strong> compte{stats.total !== 1 ? 's' : ''} fusionné
        {stats.total !== 1 ? 's' : ''} · <span style={{ color: '#6d28d9' }}>⭐ {stats.superAdmins}</span> ·{' '}
        <span style={{ color: '#1d4ed8' }}>👑 {stats.admins}</span> · <span style={{ color: '#475569' }}>👤 {stats.users}</span>
        <span style={{ marginLeft: 12, opacity: 0.85 }}>
          ({filtered.length} ligne{filtered.length !== 1 ? 's' : ''} après filtres)
        </span>
      </div>

      <div className="card view-card-harmonized" style={{ padding: 0, overflow: 'hidden', ...LIGHT.card }}>
        <div style={{ overflowX: 'auto' }}>
          <table
            className="table"
            style={{
              margin: 0,
              minWidth: 980,
              background: '#ffffff',
              color: '#0f172a',
              borderCollapse: 'collapse',
            }}
          >
            <thead>
              <tr style={{ background: '#f1f5f9', borderBottom: '1px solid #e2e8f0' }}>
                <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>Nom</th>
                <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>Identifiant</th>
                <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>E-mail</th>
                <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>Rôle</th>
                <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>Société (aperçu)</th>
                <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}># Soc.</th>
                <th style={{ padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>Dernière connexion</th>
                <th style={{ minWidth: 220, padding: '12px 14px', textAlign: 'left', fontWeight: 700, color: '#334155' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ padding: 28, textAlign: 'center', color: '#64748b', background: '#ffffff' }}>
                    Aucun compte ne correspond aux critères.
                  </td>
                </tr>
              ) : (
                filtered.map((a) => {
                  const isSelf = a.id === actorId;
                  const isSuper = a.role === 'super-admin';
                  return (
                    <tr key={a.id} style={{ borderBottom: '1px solid #f1f5f9', background: '#ffffff' }}>
                      <td style={{ fontWeight: 600, padding: '12px 14px', color: '#0f172a' }}>{adminDisplayName(a)}</td>
                      <td style={{ padding: '12px 14px' }}>
                        <code style={{ fontSize: 12, color: '#334155' }}>{a.username || '—'}</code>
                      </td>
                      <td style={{ fontSize: 12, padding: '12px 14px', color: '#475569' }}>{a.dirigeant?.email || '—'}</td>
                      <td style={{ padding: '12px 14px', color: '#0f172a' }}>{roleLabel(a.role)}</td>
                      <td style={{ padding: '12px 14px', color: '#334155' }}>{adminPrimarySocieteLabel(a)}</td>
                      <td style={{ padding: '12px 14px', color: '#334155' }}>{societesCount(a)}</td>
                      <td style={{ fontSize: 12, padding: '12px 14px', color: '#64748b' }}>
                        {formatEffectiveLastConnection(a)}
                      </td>
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={isSelf}
                            title={isSelf ? 'Session actuelle' : 'Basculer sur ce compte'}
                            onClick={() => openAccessModal(a)}
                          >
                            🔓
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={isSuper}
                            title={isSuper ? 'Non modifiable' : 'Mot de passe'}
                            onClick={() => {
                              setPwdAdmin(a);
                              setPwdNew('');
                              setPwdConfirm('');
                            }}
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            className="btn btn-outline btn-sm"
                            disabled={isSuper}
                            title={isSuper ? 'Non modifiable' : 'Changer le rôle'}
                            onClick={() => setRoleAdmin(a)}
                          >
                            🔄
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            disabled={isSelf || isSuper}
                            title={isSuper ? 'Interdit' : isSelf ? 'Compte actuel' : 'Supprimer'}
                            onClick={() => confirmDelete(a)}
                          >
                            🗑️
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal accès compte */}
      {accessAdmin ? (
        <div style={modalOverlay} role="presentation" onMouseDown={() => setAccessAdmin(null)}>
          <div style={modalPanel} role="dialog" aria-labelledby="gc-access-title" onMouseDown={(e) => e.stopPropagation()}>
            <div style={{ padding: '20px 22px', borderBottom: '1px solid #e2e8f0' }}>
              <h2 id="gc-access-title" style={{ margin: 0, fontSize: 18 }}>
                Accéder au compte
              </h2>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: '#64748b' }}>{adminDisplayName(accessAdmin)}</p>
            </div>
            <div style={{ padding: 22 }}>
              {accessOpts.length === 0 ? (
                <p style={{ fontSize: 13, color: '#64748b' }}>Ce compte n&apos;a pas encore de société : la session s&apos;ouvrira sans société active.</p>
              ) : (
                <label style={{ display: 'block', marginBottom: 14 }}>
                  <span style={{ fontWeight: 600, fontSize: 13, display: 'block', marginBottom: 6 }}>Société à activer</span>
                  <select className="form-select" value={accessSocCode} onChange={(e) => setAccessSocCode(e.target.value)}>
                    {accessOpts.map((o) => (
                      <option key={o.code} value={o.code}>
                        {o.label} ({o.code})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAccessAdmin(null)}>
                  Annuler
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={confirmAccess}>
                  Confirmer
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal mot de passe */}
      {pwdAdmin ? (
        <div style={modalOverlay} role="presentation" onMouseDown={() => setPwdAdmin(null)}>
          <div style={modalPanel} role="dialog" aria-labelledby="gc-pwd-title" onMouseDown={(e) => e.stopPropagation()}>
            <div style={{ padding: '20px 22px', borderBottom: '1px solid #e2e8f0' }}>
              <h2 id="gc-pwd-title" style={{ margin: 0, fontSize: 18 }}>
                Modifier le mot de passe
              </h2>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: '#64748b' }}>{adminDisplayName(pwdAdmin)}</p>
            </div>
            <div style={{ padding: 22 }}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontWeight: 600, fontSize: 13, display: 'block', marginBottom: 6 }}>Nouveau mot de passe</label>
                <input
                  type="password"
                  className="form-input"
                  value={pwdNew}
                  onChange={(e) => setPwdNew(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontWeight: 600, fontSize: 13, display: 'block', marginBottom: 6 }}>Confirmation</label>
                <input
                  type="password"
                  className="form-input"
                  value={pwdConfirm}
                  onChange={(e) => setPwdConfirm(e.target.value)}
                  autoComplete="new-password"
                />
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ marginBottom: 16 }}
                onClick={() => {
                  const g = generatePassword();
                  setPwdNew(g);
                  setPwdConfirm(g);
                  toast.success('Mot de passe généré — pensez à le transmettre au collaborateur.');
                }}
              >
                ✨ Générer
              </button>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPwdAdmin(null)}>
                  Annuler
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={submitPassword}>
                  Enregistrer
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal rôle */}
      {roleAdmin ? (
        <div style={modalOverlay} role="presentation" onMouseDown={() => setRoleAdmin(null)}>
          <div style={modalPanel} role="dialog" aria-labelledby="gc-role-title" onMouseDown={(e) => e.stopPropagation()}>
            <div style={{ padding: '20px 22px', borderBottom: '1px solid #e2e8f0' }}>
              <h2 id="gc-role-title" style={{ margin: 0, fontSize: 18 }}>
                Changer le rôle
              </h2>
              <p style={{ margin: '8px 0 0', fontSize: 13, color: '#64748b' }}>{adminDisplayName(roleAdmin)}</p>
              <p style={{ margin: '10px 0 0', fontSize: 13 }}>
                Rôle actuel : <strong>{roleLabel(roleAdmin.role)}</strong>
              </p>
            </div>
            <div style={{ padding: 22 }}>
              <div style={{ display: 'grid', gap: 10 }}>
                <button
                  type="button"
                  className={`btn btn-sm ${roleAdmin.role === 'user' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ justifyContent: 'flex-start', padding: '12px 14px' }}
                  onClick={() => applyRole('user')}
                >
                  👤 Utilisateur — accès métier selon permissions
                </button>
                <button
                  type="button"
                  className={`btn btn-sm ${roleAdmin.role === 'admin' ? 'btn-primary' : 'btn-outline'}`}
                  style={{ justifyContent: 'flex-start', padding: '12px 14px' }}
                  onClick={() => applyRole('admin')}
                >
                  👑 Administrateur — gestion étendue du dossier
                </button>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 18 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRoleAdmin(null)}>
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
