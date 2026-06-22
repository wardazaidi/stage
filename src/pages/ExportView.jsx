/**
 * Export — vue React native (JSON / CSV hub + pont optionnel exportManager legacy pour PDF/Excel).
 */
import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/useAuth';
import {
  downloadFullAppDataExport,
  exportAdministrateursCsv,
  exportAdministrateursJson,
  getAdministrateurRecord,
} from '../lib/adminAccountsHub';
import { getAdminAccounts } from '../lib/storageKeys';
import { toast } from '../lib/toastService';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';

const PAGE = {
  ...NV.page,
  background: 'linear-gradient(168deg, #eef2ff 0%, #f5f3ff 40%, #ffffff 100%)',
  color: '#0f172a',
};
const CARD = {
  background: '#ffffff',
  border: '1px solid rgba(79, 70, 229, 0.12)',
  borderRadius: 16,
  padding: 22,
  boxShadow: '0 4px 18px rgba(15, 23, 42, 0.06)',
};

function downloadJsonUserScoped(user) {
  const rec = getAdministrateurRecord(user?.id);
  if (!rec) {
    toast.error('Profil administrateur introuvable.');
    return;
  }
  const { password: _pw, ...safe } = { ...rec };
  const payload = {
    exportedAt: new Date().toISOString(),
    source: 'FINAXIS-HUB',
    scope: 'currentAdministrateur',
    administrateur: safe,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `export-compte-${String(safe.username || safe.id || 'user').replace(/[^a-z0-9]+/gi, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast.success('Export JSON téléchargé.');
}

function tryLegacyExport(fnName, ...args) {
  const em = typeof window !== 'undefined' ? window.exportManager : null;
  if (!em || typeof em[fnName] !== 'function') {
    toast.error(
      'Module PDF/Excel non chargé dans cette session. Utilisez les exports JSON/CSV hub, ou rechargez avec le bundle legacy si disponible.'
    );
    return false;
  }
  try {
    em[fnName](...args);
    toast.success('Export lancé (moteur legacy).');
    return true;
  } catch (e) {
    toast.error(e?.message || 'Échec export legacy');
    return false;
  }
}

export default function ExportView() {
  const { user } = useAuth();
  const isSuper = user?.role === 'super-admin';
  const isAdmin = user?.type === 'administrateur' && (user?.role === 'admin' || user?.role === 'super-admin');

  const headerIcon = headerIconGradient('#4f46e5', '#a855f7');

  return (
    <div className="native-view-modern" style={PAGE}>
      <header
        style={{
          ...NV.header,
          marginBottom: 22,
          background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 55%, #a855f7 100%)',
          color: '#fff',
          border: 'none',
          boxShadow: '0 10px 36px rgba(79, 70, 229, 0.28)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ ...headerIcon, background: 'rgba(255,255,255,0.22)' }} aria-hidden>
            📤
          </div>
          <div style={{ flex: '1 1 280px' }}>
            <h1 style={{ ...NV.headerTitle, color: '#fff', margin: 0 }}>Exporter les données</h1>
            <p style={{ ...NV.headerSub, color: 'rgba(255,255,255,0.92)', margin: '8px 0 0' }}>
              JSON et CSV depuis le stockage HUB ; PDF / Excel multi-feuilles si le script legacy{' '}
              <code style={{ opacity: 0.9 }}>export-manager</code> est présent sur <code>window.exportManager</code>.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Link to="/dashboard/sauvegarde" className="btn btn-outline btn-sm" style={{ borderColor: 'rgba(255,255,255,0.5)', color: '#fff' }}>
              Sauvegardes
            </Link>
            <Link to="/dashboard/importExcel" className="btn btn-outline btn-sm" style={{ borderColor: 'rgba(255,255,255,0.5)', color: '#fff' }}>
              Import Excel
            </Link>
          </div>
        </div>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: 20 }}>
        <div style={{ ...CARD, borderTop: '4px solid #3b82f6' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 17, color: '#1e40af' }}>💾 JSON</h2>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
            <strong>Compte courant</strong> : export structuré (sans mot de passe).{' '}
            <strong>Super-admin</strong> : export complet <code>adminAccounts</code> + configuration champs.
          </p>
          <button type="button" className="btn btn-primary" style={{ width: '100%', marginBottom: 10 }} onClick={() => downloadJsonUserScoped(user)}>
            Télécharger JSON (mon compte)
          </button>
          {isSuper ? (
            <button
              type="button"
              className="btn btn-outline"
              style={{ width: '100%' }}
              onClick={async () => {
                try {
                  await downloadFullAppDataExport();
                  toast.success('Export global lancé.');
                } catch (e) {
                  toast.error(e?.message || 'Export impossible.');
                }
              }}
            >
              Télécharger JSON (tout le périmètre)
            </button>
          ) : null}
        </div>

        <div style={{ ...CARD, borderTop: '4px solid #10b981' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 17, color: '#065f46' }}>📊 CSV / JSON liste</h2>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
            Table des comptes (aperçu administration) : utile pour contrôle ou traitement externe.
          </p>
          <button
            type="button"
            className="btn btn-success"
            style={{ width: '100%', marginBottom: 10 }}
            disabled={!isAdmin}
            onClick={() => {
              exportAdministrateursCsv(administrateurs, 'comptes-export');
              toast.success('CSV téléchargé.');
            }}
          >
            CSV — tous les comptes visibles
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ width: '100%' }}
            disabled={!isAdmin}
            onClick={() => {
              const { administrateurs: list } = getAdminAccounts();
              exportAdministrateursJson(Array.isArray(list) ? list : [], 'comptes-export');
              toast.success('JSON liste téléchargé.');
            }}
          >
            JSON — liste synthétique
          </button>
          {!isAdmin ? <p style={{ margin: '10px 0 0', fontSize: 12, color: '#b45309' }}>Réservé aux administrateurs.</p> : null}
        </div>

        <div style={{ ...CARD, borderTop: '4px solid #ef4444' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 17, color: '#991b1b' }}>📄 PDF (legacy)</h2>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
            Rapports PDF via jsPDF — même logique que l&apos;ancienne vue si les scripts sont chargés.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => tryLegacyExport('exportPDF', null, 'complet')}>
              Rapport complet
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => tryLegacyExport('exportPDF', null, 'societe')}>
              Fiche société
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => tryLegacyExport('exportPDF', null, 'exercice')}>
              Rapport exercice
            </button>
          </div>
        </div>

        <div style={{ ...CARD, borderTop: '4px solid #059669' }}>
          <h2 style={{ margin: '0 0 10px', fontSize: 17, color: '#047857' }}>📗 Excel (legacy)</h2>
          <p style={{ margin: '0 0 16px', fontSize: 13, color: '#64748b', lineHeight: 1.55 }}>
            Export classeur multi-feuilles lorsque <code>exportManager.exportExcel</code> est disponible.
          </p>
          <button type="button" className="btn btn-success" style={{ width: '100%' }} onClick={() => tryLegacyExport('exportExcel', null, 'complet')}>
            Exporter en Excel
          </button>
        </div>
      </div>
    </div>
  );
}
