import { NavLink } from 'react-router-dom';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { S } from './dashboardLayoutStyles';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { formatViewCountBadge } from '../lib/hubViewContentCounts.js';

function hoverSolidBg(defaultBg, hoverBg) {
  return {
    onMouseEnter: (e) => {
      Object.assign(e.currentTarget.style, { background: hoverBg });
    },
    onMouseLeave: (e) => {
      Object.assign(e.currentTarget.style, { background: defaultBg });
    },
  };
}

/**
 * Barre HUB : marque, société active, raccourcis navigation, session utilisateur.
 * Props inchangées pour rester compatible avec `DashboardLayout`.
 */
export default function DashboardLayoutHeader({
  meta,
  session,
  exercices,
  ui,
  actions,
  utils,
}) {
  const { appVersion, headerQuick, notifBadge } = meta;
  const { user, currentSociete, canOpenAdministration, hubCompletionPct } = session;
  /** Toujours défini (évite ReferenceError si un second bloc JSX réutilise le flag sans destructurer `session`). */
  const canOpenUtilisateursMaSociete = Boolean(session?.canOpenUtilisateursMaSociete);
  const { hubExSnap, activeExercice } = exercices;
  const {
    openInformationsJuridiques,
    setExerciceModalOpen,
    setChangeSocieteConfirmOpen,
    setLogoutConfirmOpen,
    navigate,
  } = actions;
  const {
    getInitials,
    formatRoleLabel,
    formatExerciceRange,
    formatExerciceShortCodeForHub,
    hubCompletionPctColor,
  } = utils;

  const raison =
    formatDenominationSociale(
      currentSociete?.raisonSociale ?? currentSociete?.raison_sociale ?? ''
    ) || '';
  const userPairs = user
    ? [
        { lbl: 'Prénom', val: (user.prenom && String(user.prenom).trim()) || '—' },
        { lbl: 'Nom', val: (user.nom && String(user.nom).trim()) || '—' },
        { lbl: 'Rôle', val: formatRoleLabel(user.role, user.type) },
        { lbl: 'Identité', val: user.displayName || '—' },
      ]
    : [];

  const userTooltip = userPairs.map((p) => `${p.lbl} : ${p.val}`).join(' — ');

  return (
    <header className="dashboard-topbar-modern" style={S.bar} role="banner">
      {/* ── Bloc gauche : HUB + société ── */}
      <div style={S.leftRow}>
        <div style={S.hubPill} aria-label={`Application HUB version ${appVersion}`}>
          <span style={S.hubDot} aria-hidden />
          <span style={S.hubLabel}>HUB</span>
          <span style={S.hubVersion}>{`v${appVersion}`}</span>
        </div>
        <div style={S.hubSocSep} aria-hidden />

        <div style={{ ...S.socInfo, display: 'flex', alignItems: 'center', gap: 12 }}>
          {currentSociete ? (
            <div style={S.socAvatar} aria-hidden>
              <span style={{ color: '#0f766e', fontWeight: 800, fontSize: 15, letterSpacing: 0.5 }}>
                {getInitials(currentSociete.raisonSociale)}
              </span>
            </div>
          ) : null}

          <div style={{ ...S.socInfo, flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, minWidth: 0 }}>
              {currentSociete ? (
                <button
                  type="button"
                  style={S.socNameBtn}
                  id="hubHeaderRaisonSociale"
                  data-finaxis-header="raison-sociale"
                  onClick={openInformationsJuridiques}
                  title={`${raison || '—'} — Ouvrir les informations juridiques`}
                >
                  {raison || '—'}
                </button>
              ) : (
                <span style={S.socName} id="hubHeaderRaisonSociale" data-finaxis-header="raison-sociale">
                  —
                </span>
              )}
              {currentSociete?.formeJuridique ? (
                <span style={S.socBadge}>{currentSociete.formeJuridique}</span>
              ) : null}
              {currentSociete?.secteurActivite ? (
                <span
                  style={{
                    ...S.socBadge,
                    background: 'rgba(13,148,136,.12)',
                    color: '#115e59',
                    border: '1px solid rgba(13,148,136,.28)',
                  }}
                >
                  {currentSociete.secteurActivite}
                </span>
              ) : null}
            </div>
            {!currentSociete ? (
              <span style={{ fontSize: 12, fontWeight: 600, color: '#78716c' }}>
                Aucune société sélectionnée
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {/* ── Bloc droit : utilisateur + actions ── */}
      <div style={S.right}>
        {user ? (
          <div style={S.userHeaderPairsWrap} title={userTooltip}>
            {userPairs.map((row, i) => (
              <div
                key={row.lbl}
                style={{
                  ...S.userHeaderPair,
                  ...(i > 0 ? S.userHeaderPairSep : {}),
                }}
              >
                <span style={S.userHeaderLbl}>{row.lbl}</span>
                <span style={S.userHeaderVal}>{row.val}</span>
              </div>
            ))}
          </div>
        ) : null}

        <nav style={S.rightActionsRow} aria-label="Actions du tableau de bord">
          {hubExSnap.exercices.length > 0 ? (
            <button
              type="button"
              style={S.exerciceHubBtn}
              onClick={() => setExerciceModalOpen(true)}
              title="Changer d’exercice comptable"
              aria-label="Changer d'exercice comptable"
            >
              <span style={S.exerciceHubIcon} aria-hidden>📊</span>
              <span style={S.exerciceHubTextCol}>
                <span style={S.exerciceHubCode}>{formatExerciceShortCodeForHub(activeExercice)}</span>
                <span style={S.exerciceHubDates}>{formatExerciceRange(activeExercice)}</span>
              </span>
              <span style={S.exerciceHubChevron} aria-hidden>▼</span>
            </button>
          ) : (
            <button
              type="button"
              style={{ ...S.exerciceHubBtn, opacity: 0.55, cursor: 'default' }}
              disabled
              title="Aucun exercice"
              aria-disabled
            >
              <span style={S.exerciceHubIcon} aria-hidden>📊</span>
              <span style={S.exerciceHubTextCol}>
                <span style={S.exerciceHubCode}>Exercice</span>
                <span style={S.exerciceHubDates}>—</span>
              </span>
            </button>
          )}

          {currentSociete && headerQuick.statut !== false ? (
            <button
              type="button"
              style={{ ...S.hubLegacyQuickBtn, gap: 4, ...ui.hubLegacyQuickBtn }}
              onClick={() => navigate(getDashboardModuleHref('dashboardAnalytics'))}
              title="Ouvrir le tableau de bord — synthèse du dossier. Le pourcentage affiche la complétion globale (juridique, fiscal, social selon le dossier)."
              aria-label="Ouvrir le tableau de bord (vue synthèse et indicateurs)"
            >
              <span aria-hidden>📊</span>
              <span>Global</span>
              <span
                style={{
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  color: hubCompletionPctColor(hubCompletionPct),
                }}
              >
                {hubCompletionPct != null ? hubCompletionPct : '—'}
              </span>
              <span>%</span>
            </button>
          ) : null}

          <NavLink
            to="/dashboard/maSocieteModules"
            end
            style={({ isActive }) => ({ ...S.navBtn, ...(isActive ? S.navBtnActive : {}) })}
            title="Vue grille des modules"
            aria-label="Ouvrir la grille des modules"
          >
            <span aria-hidden>⊞</span>
            <span>Grille</span>
          </NavLink>

          <NavLink
            to="/dashboard/messagerie?tab=inbox"
            style={({ isActive }) => ({ ...S.navBtn, ...(isActive ? S.navBtnActive : {}) })}
            title="Messagerie et notifications"
            aria-label="Ouvrir la messagerie"
          >
            <span aria-hidden>🔔</span>
            <span>Notifs</span>
            {notifBadge > 0 ? (
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: 18,
                  height: 18,
                  padding: '0 5px',
                  borderRadius: 99,
                  background: '#ef4444',
                  color: '#fff',
                  fontSize: 11,
                  fontWeight: 800,
                  lineHeight: 1,
                  marginLeft: 2,
                  boxShadow: '0 0 0 2px rgba(250,246,239,.98)',
                }}
              >
                {formatViewCountBadge(notifBadge)}
              </span>
            ) : null}
          </NavLink>

          {currentSociete && canOpenUtilisateursMaSociete ? (
            <NavLink
              to={getDashboardModuleHref('utilisateursMaSociete')}
              style={({ isActive }) => ({ ...S.navBtn, ...(isActive ? S.navBtnActive : {}) })}
              title="Utilisateurs Ma Société — collaborateurs et droits modules"
              aria-label="Ouvrir Utilisateurs Ma Société"
            >
              <span aria-hidden>👥</span>
              <span>Utilisateurs</span>
            </NavLink>
          ) : null}

          {canOpenAdministration ? (
            <NavLink
              to="/dashboard/administration"
              style={({ isActive }) => ({
                ...S.navBtn,
                ...S.navBtnAdmin,
                ...(isActive ? S.navBtnAdminActive : {}),
              })}
              title="Administration"
              aria-label="Ouvrir l'administration"
            >
              <span aria-hidden>🔧</span>
              <span>Administration</span>
            </NavLink>
          ) : null}

          <button
            type="button"
            style={S.btnChange}
            onClick={() => setChangeSocieteConfirmOpen(true)}
            title="Changer de société"
            aria-label="Changer de société"
            {...hoverSolidBg(S.btnChange.background, 'rgba(13,148,136,.14)')}
          >
            <span aria-hidden>🔄</span>
            <span>Changer</span>
          </button>

          <button
            type="button"
            style={S.btnLogout}
            onClick={() => setLogoutConfirmOpen(true)}
            title="Se déconnecter"
            aria-label="Se déconnecter"
            {...hoverSolidBg(S.btnLogout.background, 'rgba(239,68,68,.42)')}
          >
            <span aria-hidden>⏏</span>
            <span>Déconnexion</span>
          </button>
        </nav>
      </div>
    </header>
  );
}
