/**
 * Sauvegarde & restauration — aligné sur js/managers/backup-manager.js (localStorage backupList + backup_*).
 */
import { useCallback, useMemo, useState } from 'react';
import { useAuth } from '../contexts/useAuth';
import { STORAGE_KEYS } from '../lib/storageKeys';
import { dispatchFinaxisDataSaved, refreshLegacyAdministratorSnapshot } from '../lib/societeHubSync';
import { toast } from '../lib/toastService';
import HubModal, { HubModalBtn } from '../components/HubModal';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';

const MAX_BACKUPS = 10;
const BACKUP_LIST_KEY = 'backupList';

function readRawAdminAccounts() {
  try {
    const s = localStorage.getItem(STORAGE_KEYS.ADMIN_ACCOUNTS);
    return s || null;
  } catch {
    return null;
  }
}

function loadBackupList() {
  try {
    const raw = localStorage.getItem(BACKUP_LIST_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveBackupList(list) {
  const sorted = [...list].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, MAX_BACKUPS);
  localStorage.setItem(BACKUP_LIST_KEY, JSON.stringify(sorted));
  return sorted;
}

function formatSize(bytes) {
  if (!bytes && bytes !== 0) return '—';
  const k = 1024;
  const sizes = ['o', 'Ko', 'Mo'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${Math.round((bytes / k ** i) * 100) / 100} ${sizes[i]}`;
}

export default function SauvegardeView() {
  const { user } = useAuth();
  const [tick, setTick] = useState(0);
  const [nameModal, setNameModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [confirmRestore, setConfirmRestore] = useState(null);

  const refresh = useCallback(() => setTick((t) => t + 1), []);

  const backups = useMemo(() => loadBackupList(), [tick]);

  const stats = useMemo(() => {
    const sum = backups.reduce((acc, b) => acc + (b.size || 0), 0);
    const last = backups.length ? backups.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0] : null;
    return { sum, last };
  }, [backups]);

  const createBackup = () => {
    const data = readRawAdminAccounts();
    if (!data) {
      toast.error('Aucune donnée adminAccounts à sauvegarder.');
      return;
    }
    const id = Date.now() + Math.random();
    const backup = {
      id,
      name:
        newName.trim()
        || `Sauvegarde ${new Date().toLocaleDateString('fr-FR')} ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
      description: newDesc.trim(),
      timestamp: new Date().toISOString(),
      size: new Blob([data]).size,
      data,
      version: 'react-native-1',
      username: user?.displayName || user?.id || '',
    };
    localStorage.setItem(`backup_${id}`, JSON.stringify(backup));
    const next = saveBackupList([backup, ...backups.filter((b) => b && b.id !== id)]);
    void next;
    setNameModal(false);
    setNewName('');
    setNewDesc('');
    toast.success('Sauvegarde créée.');
    refresh();
    dispatchFinaxisDataSaved();
  };

  const deleteBackup = (id) => {
    const next = backups.filter((b) => b.id !== id);
    saveBackupList(next);
    localStorage.removeItem(`backup_${id}`);
    toast.success('Sauvegarde supprimée.');
    refresh();
  };

  const exportBackup = (id) => {
    const raw = localStorage.getItem(`backup_${id}`);
    if (!raw) {
      toast.error('Fichier de sauvegarde introuvable.');
      return;
    }
    let backup;
    try {
      backup = JSON.parse(raw);
    } catch {
      toast.error('Sauvegarde corrompue.');
      return;
    }
    const blob = new Blob([backup.data || raw], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `backup_${String(backup.name || id).replace(/[^a-z0-9]+/gi, '_')}_${new Date(backup.timestamp || Date.now()).toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Export lancé.');
  };

  const runRestore = (id) => {
    const raw = localStorage.getItem(`backup_${id}`);
    if (!raw) {
      toast.error('Sauvegarde introuvable.');
      return;
    }
    let backup;
    try {
      backup = JSON.parse(raw);
    } catch {
      toast.error('JSON invalide.');
      return;
    }
    const payload = typeof backup.data === 'string' ? backup.data : JSON.stringify(backup.data ?? backup);
    createSafetyBackup();
    localStorage.setItem(STORAGE_KEYS.ADMIN_ACCOUNTS, payload);
    dispatchFinaxisDataSaved();
    refreshLegacyAdministratorSnapshot();
    toast.success('Données restaurées — rechargement…');
    window.setTimeout(() => window.location.reload(), 600);
  };

  const createSafetyBackup = () => {
    const data = readRawAdminAccounts();
    if (!data) return;
    const id = Date.now() + Math.random();
    const backup = {
      id,
      name: 'Sauvegarde avant restauration',
      description: 'Automatique (React)',
      timestamp: new Date().toISOString(),
      size: new Blob([data]).size,
      data,
      version: 'react-native-safety',
    };
    localStorage.setItem(`backup_${id}`, JSON.stringify(backup));
    saveBackupList([backup, ...loadBackupList()]);
  };

  const onImportFile = (file) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const content = reader.result;
        const parsed = JSON.parse(content);
        let dataStr;
        if (parsed && typeof parsed.data === 'string') dataStr = parsed.data;
        else if (typeof parsed === 'object' && parsed.administrateurs) dataStr = JSON.stringify(parsed);
        else if (typeof content === 'string' && content.trim().startsWith('{')) dataStr = content;
        else throw new Error('format');
        const id = Date.now() + Math.random();
        const backup = {
          id,
          name: parsed?.name || `Import ${new Date().toLocaleDateString('fr-FR')}`,
          description: parsed?.description || 'Import fichier',
          timestamp: new Date().toISOString(),
          size: new Blob([dataStr]).size,
          data: dataStr,
          imported: true,
          version: parsed?.version || 'import',
        };
        localStorage.setItem(`backup_${id}`, JSON.stringify(backup));
        saveBackupList([backup, ...loadBackupList()]);
        toast.success('Import enregistré dans la liste des sauvegardes.');
        refresh();
      } catch {
        toast.error('Fichier JSON invalide.');
      }
    };
    reader.readAsText(file);
  };

  const headerIcon = headerIconGradient('#6366f1', '#8b5cf6');

  return (
    <div style={NV.page}>
      <header style={{ ...NV.header, marginBottom: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
          <div style={headerIcon} aria-hidden>
            💾
          </div>
          <div style={{ flex: '1 1 260px' }}>
            <h1 style={NV.headerTitle}>Sauvegarde</h1>
            <p style={NV.headerSub}>
              Snapshots locaux du fichier <code style={{ fontSize: 12 }}>adminAccounts</code> (max. {MAX_BACKUPS}), comme le legacy{' '}
              <code style={{ fontSize: 12 }}>backupManager</code>.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setNameModal(true)}>
              Créer une sauvegarde
            </button>
            <label className="btn btn-outline btn-sm" style={{ margin: 0, cursor: 'pointer' }}>
              Importer JSON
              <input
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onImportFile(f);
                  e.target.value = '';
                }}
              />
            </label>
          </div>
        </div>
      </header>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(200px,1fr))', gap: 14, marginBottom: 18 }}>
        <div className="card view-card-harmonized" style={{ padding: 16, borderTop: '4px solid #6366f1' }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Total</div>
          <div style={{ fontSize: 28, fontWeight: 800 }}>{backups.length}</div>
        </div>
        <div className="card view-card-harmonized" style={{ padding: 16, borderTop: '4px solid #10b981' }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Dernière</div>
          <div style={{ fontSize: 14, fontWeight: 700 }}>
            {stats.last ? new Date(stats.last.timestamp).toLocaleString('fr-FR') : '—'}
          </div>
        </div>
        <div className="card view-card-harmonized" style={{ padding: 16, borderTop: '4px solid #f59e0b' }}>
          <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>Volume méta liste</div>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{formatSize(stats.sum)}</div>
        </div>
      </div>

      {!backups.length ? (
        <div className="card view-card-harmonized" style={{ padding: 48, textAlign: 'center' }}>
          <div style={{ fontSize: 48, marginBottom: 12 }}>💾</div>
          <p style={{ color: 'var(--text-secondary)' }}>Aucune sauvegarde pour l&apos;instant.</p>
        </div>
      ) : (
        <div className="card view-card-harmonized" style={{ padding: 0, overflow: 'hidden' }}>
          {[...backups]
            .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
            .map((b) => (
              <div
                key={b.id}
                style={{
                  padding: 16,
                  borderBottom: '1px solid var(--border-color)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                  alignItems: 'flex-start',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700 }}>{b.name}</div>
                  {b.description && (
                    <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 4 }}>{b.description}</div>
                  )}
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 8 }}>
                    {new Date(b.timestamp).toLocaleString('fr-FR')} · {formatSize(b.size)}
                    {b.imported ? ' · Importé' : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="btn btn-success btn-sm" onClick={() => setConfirmRestore(b)}>
                    Restaurer
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" onClick={() => exportBackup(b.id)}>
                    Exporter
                  </button>
                  <button type="button" className="btn btn-outline btn-sm" style={{ color: '#b91c1c' }} onClick={() => deleteBackup(b.id)}>
                    Supprimer
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      <HubModal
        open={nameModal}
        title="Nouvelle sauvegarde"
        icon="💾"
        onEscape={() => setNameModal(false)}
        body={
          <div style={{ display: 'grid', gap: 12 }}>
            <label style={{ fontWeight: 600 }}>
              Nom
              <input className="form-input" style={{ marginTop: 6, width: '100%' }} value={newName} onChange={(e) => setNewName(e.target.value)} />
            </label>
            <label style={{ fontWeight: 600 }}>
              Description
              <input className="form-input" style={{ marginTop: 6, width: '100%' }} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} />
            </label>
          </div>
        }
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={() => setNameModal(false)}>
              Annuler
            </HubModalBtn>
            <HubModalBtn variant="primary" onClick={createBackup}>
              Créer
            </HubModalBtn>
          </>
        }
      />

      <HubModal
        open={!!confirmRestore}
        title="Confirmer la restauration"
        icon="⚠️"
        onEscape={() => setConfirmRestore(null)}
        body={
          confirmRestore ? (
            <p style={{ margin: 0, lineHeight: 1.55 }}>
              Remplacer les données locales par « {confirmRestore.name} » ? Une sauvegarde de sécurité est créée avant
              remplacement, puis la page se recharge.
            </p>
          ) : null
        }
        footer={
          <>
            <HubModalBtn variant="ghost" onClick={() => setConfirmRestore(null)}>
              Annuler
            </HubModalBtn>
            <HubModalBtn
              variant="primary"
              onClick={() => {
                if (confirmRestore) runRestore(confirmRestore.id);
                setConfirmRestore(null);
              }}
            >
              Restaurer
            </HubModalBtn>
          </>
        }
      />
    </div>
  );
}
