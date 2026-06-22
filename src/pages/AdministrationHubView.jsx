/**
 * Administration — hub super-admin / admin (admin-manager.js : hero, raccourcis, exports, zone sensible réservée super-admin).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  getAdminAccounts,
  logout,
  resetAllData,
} from '../lib/storageKeys';
import {
  mergeAdministrateursByEmail,
  countManagedAdministrateurs,
  downloadAdministrationSummary,
  downloadFullAppDataExport,
  canAccessAdministrationHub,
  getAdministrateurRecord,
} from '../lib/adminAccountsHub';
import { canAccessWorkspaceAssignmentHub } from '../lib/workspaceAssignmentHub';
import { toast } from '../lib/toastService';
import { NV } from '../theme/nativeViewStyles';
import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import { formatDenominationSociale } from '../lib/formatDenominationSociale.js';
import { hubAlert, hubConfirm, hubPrompt } from '../lib/hubDialog.js';

function readSocLabel(s) {
  if (!s || typeof s !== 'object') return '';
  return formatDenominationSociale(s.raisonSociale || s.raison_sociale || '');
}

export default function AdministrationHubView() {
  const { user, currentSociete } = useAuth();
  const navigate = useNavigate();
  const [tick, setTick] = useState(0);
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

  const { administrateurs } = useMemo(() => getAdminAccounts(), [tick]);
  const list = Array.isArray(administrateurs) ? administrateurs : [];

  const mergedCount = useMemo(() => mergeAdministrateursByEmail(list).length, [list]);
  const managedCount = useMemo(
    () => (user?.id ? countManagedAdministrateurs(user.id, list) : 0),
    [list, user?.id]
  );

  const allowed = canAccessAdministrationHub(user);
  const canWs = canAccessWorkspaceAssignmentHub(user);
  const isSuperAdmin = user?.role === 'super-admin';
  const rawAdmin = user?.id ? getAdministrateurRecord(user.id) : null;

  const openComptesEtablissement = () => {
    if (typeof window.openModalComptesEtablissement === 'function') {
      window.openModalComptesEtablissement();
      return;
    }
    toast.info(
      'Modale « Comptes établissement » indisponible ici : ouvrez le dossier en vue classique si besoin.'
    );
  };

  const exportHero = () => {
    downloadAdministrationSummary(list);
    toast.success('Liste d’administration exportée (JSON).');
  };

  const exportFull = async () => {
    try {
      await downloadFullAppDataExport();
      toast.success('Export des données locales lancé.');
    } catch (e) {
      toast.error(e?.message || 'Export impossible.');
    }
  };

  const showStorageLogs = async () => {
    const keys = ['adminAccounts', 'fieldsConfiguration', 'backupList', 'currentUserId', 'lastView'];
    const lines = ['📊 Stockage (aperçu)', ''];
    keys.forEach((k) => {
      try {
        const v = typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
        const size = v ? new Blob([v]).size : 0;
        lines.push(`  • ${k} : ${v ? `${(size / 1024).toFixed(1)} Ko` : '—'}`);
      } catch {
        lines.push(`  • ${k} : erreur`);
      }
    });
    lines.push('');
    lines.push('💡 Détail console : F12 → Console.');
    await hubAlert({
      icon: '📊',
      title: 'Stockage local (aperçu)',
      body: lines.join('\n'),
    });
  };

  const clearAllDangerous = async () => {
    if (!isSuperAdmin) {
      toast.error('Réservé au super-administrateur.');
      return;
    }
    const rec = getAdministrateurRecord(user.id);
    if (!rec) {
      toast.error('Session invalide.');
      return;
    }
    if (
      !(await hubConfirm({
        icon: '🚨',
        title: 'Effacement total',
        body: 'Toutes les données locales seront supprimées. Continuer ?',
        danger: true,
        confirmLabel: 'Continuer',
      }))
    ) {
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Deuxième confirmation',
        body: 'Cette action est irréversible.',
        danger: true,
      }))
    ) {
      return;
    }
    if (
      !(await hubConfirm({
        title: 'Dernière confirmation',
        body: 'Confirmer la suppression définitive ?',
        danger: true,
        confirmLabel: 'Supprimer définitivement',
      }))
    ) {
      return;
    }
    const pwd = await hubPrompt({
      title: 'Mot de passe super-administrateur',
      body: 'Saisissez votre mot de passe pour confirmer l’effacement total.',
      inputType: 'password',
      placeholder: 'Mot de passe',
      confirmLabel: 'Effacer toutes les données',
    });
    if (pwd == null) return;
    if (String(rec.password || '') !== String(pwd)) {
      toast.error('Mot de passe incorrect.');
      return;
    }
    resetAllData();
    logout();
    toast.success('Données effacées. Redirection…');
    window.setTimeout(() => {
      window.location.href = '/login';
    }, 400);
  };

  const socLine = readSocLabel(currentSociete);

  if (!allowed) {
    return (
      <div style={NV.page}>
        <header style={{ ...NV.header, marginBottom: 18 }}>
          <div style={{ display: 'flex', gap: 16 }}>
            <div style={{ fontSize: 40 }} aria-hidden>
              👑
            </div>
            <div>
              <h1 style={NV.headerTitle}>Administration</h1>
              <p style={NV.headerSub}>Réservé aux comptes administrateur.</p>
            </div>
          </div>
        </header>
        <div className="card view-card-harmonized" style={{ padding: 24 }}>
          Accès refusé — connectez-vous avec un profil administrateur ou super-administrateur.
        </div>
      </div>
    );
  }

  return (
    <div style={NV.page}>
      <div
        className="card view-card-harmonized"
        style={{
          marginBottom: 22,
          padding: 0,
          overflow: 'hidden',
          borderRadius: 20,
          boxShadow: '0 12px 40px rgba(13, 148, 136, 0.22)',
        }}
      >
        <div
          style={{
            position: 'relative',
            background: 'linear-gradient(135deg, #0d9488 0%, #0f766e 50%, #0891b2 100%)',
            color: '#fff',
            padding: '28px 32px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap' }}>
            <div style={{ fontSize: 56, lineHeight: 1, filter: 'drop-shadow(0 4px 8px rgba(0,0,0,.2))' }} aria-hidden>
              👑
            </div>
            <div style={{ flex: '1 1 240px' }}>
              <p style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, letterSpacing: '0.12em', opacity: 0.78 }}>
                GESTION ADMINISTRATIVE
              </p>
              <p style={{ margin: '0 0 4px', fontSize: 18, fontWeight: 700 }}>Bienvenue</p>
              <p style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, opacity: 0.95 }}>
                {isSuperAdmin ? 'Super-administrateur' : 'Administrateur'}
              </p>
              <h1 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 800 }}>
                {isSuperAdmin ? 'Super-administration' : 'Panneau administrateur'}
              </h1>
              <p style={{ margin: 0, fontSize: 14, opacity: 0.92, lineHeight: 1.45 }}>
                {socLine
                  ? `Société active : ${socLine}`
                  : 'Choisissez une société pour accéder au tableau de bord métier.'}
              </p>
            </div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                alignItems: 'center',
                justifyContent: 'flex-end',
              }}
            >
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => navigate('/select-company')}
                style={{
                  background: 'rgba(255,255,255,.95)',
                  color: '#0f766e',
                  border: 'none',
                  fontWeight: 700,
                }}
              >
                🏢 Choisir une société
              </button>
              <Link to="/dashboard/maSocieteModules" className="btn btn-outline btn-sm" style={{ borderColor: 'rgba(255,255,255,.65)', color: '#fff' }}>
                ← Modules
              </Link>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ borderColor: 'rgba(255,255,255,.65)', color: '#fff' }}
                onClick={exportHero}
              >
                📥 Exporter
              </button>
              <Link
                to="/dashboard/profile"
                className="btn btn-outline btn-sm"
                style={{ borderColor: 'rgba(255,255,255,.65)', color: '#fff' }}
              >
                👤 Mon profil
              </Link>
              <Link
                to="/dashboard/utilisateursMaSociete"
                className="btn btn-outline btn-sm"
                style={{ borderColor: 'rgba(255,255,255,.65)', color: '#fff' }}
              >
                👥 Utilisateurs Ma Société
              </Link>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ borderColor: 'rgba(255,255,255,.65)', color: '#fff' }}
                onClick={openComptesEtablissement}
              >
                🏢 Comptes établissement
              </button>
            </div>
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          marginBottom: 22,
          padding: '12px 0',
          borderBottom: '1px solid var(--border-color, #e2e8f0)',
        }}
      >
        <Link to="/dashboard/maSocieteModules" className="btn btn-ghost btn-sm">
          ← Modules
        </Link>
        <Link to="/dashboard/profile" className="btn btn-ghost btn-sm">
          👤 Mon profil
        </Link>
        <Link to="/dashboard/utilisateursMaSociete" className="btn btn-ghost btn-sm">
          👥 Utilisateurs Ma Société
        </Link>
        <button type="button" className="btn btn-ghost btn-sm" onClick={openComptesEtablissement}>
          🏢 Comptes établissement
        </button>
        <Link to="/dashboard/parametres" className="btn btn-ghost btn-sm">
          ⚙️ Paramètres
        </Link>
        <Link to="/dashboard/diagnostic" className="btn btn-ghost btn-sm">
          🔍 Diagnostic
        </Link>
      </div>

      <div style={{ display: 'grid', gap: 16, maxWidth: 960 }}>
        <div
          className="card view-card-harmonized"
          style={{
            padding: 20,
            background: isSuperAdmin
              ? 'linear-gradient(135deg,#0d9488 0%,#0f766e 100%)'
              : 'linear-gradient(135deg,#3b82f6 0%,#2563eb 100%)',
            color: '#fff',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
            <div>
              <h2 style={{ margin: '0 0 6px', fontSize: 17 }}>
                {isSuperAdmin ? '⭐ Super-administrateur' : '👑 Panneau administrateur'}
              </h2>
              <p style={{ margin: 0, opacity: 0.92, fontSize: 13 }}>
                {isSuperAdmin
                  ? 'Vue étendue — statistiques globales et opérations sensibles.'
                  : 'Gestion des utilisateurs et raccourcis vers les modules clés.'}
              </p>
            </div>
            <div style={{ textAlign: 'center', background: 'rgba(255,255,255,.18)', padding: '12px 16px', borderRadius: 12 }}>
              <div style={{ fontSize: 30, fontWeight: 800 }}>{isSuperAdmin ? mergedCount : managedCount}</div>
              <div style={{ fontSize: 12 }}>{isSuperAdmin ? 'comptes fusionnés' : 'utilisateurs suivis'}</div>
            </div>
          </div>
        </div>

        <div className="card view-card-harmonized" style={{ padding: 18 }}>
          <h3 style={{ margin: '0 0 12px', fontSize: 15 }}>Accès rapides</h3>
          <div style={{ display: 'grid', gap: 10, gridTemplateColumns: 'repeat(auto-fill,minmax(240px,1fr))' }}>
            <Link to="/dashboard/gestionComptes" className="btn btn-primary btn-sm" style={{ justifyContent: 'center' }}>
              👥 Gestion de tous les comptes
            </Link>
            {canWs ? (
              <Link
                to="/dashboard/workspaceAssignment"
                className="btn btn-outline btn-sm"
                style={{ justifyContent: 'center' }}
              >
                🗂️ Espaces société
              </Link>
            ) : null}
            <Link
              to="/dashboard/historiqueModifications"
              className="btn btn-outline btn-sm"
              style={{ justifyContent: 'center' }}
            >
              📜 Historique des modifications
            </Link>
            <Link to="/dashboard/sauvegarde" className="btn btn-outline btn-sm" style={{ justifyContent: 'center' }}>
              💾 Sauvegarde
            </Link>
          </div>
        </div>

        {isSuperAdmin ? (
          <div className="card view-card-harmonized" style={{ padding: 18, borderLeft: '4px solid #ef4444' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 15, color: '#b91c1c' }}>🔧 Données système</h3>
            <p style={{ margin: '0 0 14px', fontSize: 13, color: 'var(--text-secondary)' }}>
              Export brut du stockage local et actions destructrices — identiques à l&apos;esprit du panneau legacy.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button type="button" className="btn btn-outline btn-sm" onClick={exportFull}>
                📤 Exporter toutes les données (JSON)
              </button>
              <button type="button" className="btn btn-outline btn-sm" onClick={showStorageLogs}>
                📋 Infos stockage
              </button>
              <button type="button" className="btn btn-danger btn-sm" onClick={clearAllDangerous}>
                🗑️ Effacer toutes les données
              </button>
            </div>
          </div>
        ) : null}

        {!isSuperAdmin && rawAdmin?.permissions?.length ? (
          <p style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Permissions déclarées sur votre compte : {rawAdmin.permissions.join(', ')}
          </p>
        ) : null}
      </div>
    </div>
  );
}
