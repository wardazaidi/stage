/**
 * ============================================
 * ☁️ STORAGE MANAGER - VERSION 1.0.0
 * Stockage cloud/dossier via fichier JSON ou localStorage
 * ============================================
 * 
 * Modes :
 * - localStorage : stockage navigateur (par défaut)
 * - filesystem  : fichier JSON unique dans un dossier (sync Dropbox/OneDrive/Google Drive)
 */

const FINAXIS_JSON_FILENAME = 'finaxis_data.json';
const STORAGE_CONFIG_KEY = 'finaxis_storage_config';
const IDB_NAME = 'finaxis_storage_db';
const IDB_STORE = 'config';

class StorageManager {
    constructor() {
        this.version = '1.0.0';
        this.mode = 'localStorage'; // 'localStorage' | 'filesystem'
        this._dirHandle = null;
        this._data = {}; // Cache en mode filesystem
        this._initialized = false;
        this._initPromise = null;
        this._pendingFolderRecovery = false; // true si accès refusé, l'utilisateur doit re-sélectionner
        console.log('✅ StorageManager initialisé');
    }

    /**
     * Initialiser (charger config depuis IndexedDB)
     */
    async init() {
        if (this._initPromise) return this._initPromise;
        this._initPromise = this._loadConfig();
        await this._initPromise;
        this._initialized = true;
    }

    async _loadConfig() {
        try {
            const config = await this._getFromIndexedDB(STORAGE_CONFIG_KEY);
            if (config && config.mode === 'filesystem' && config.dirHandle) {
                this.mode = 'filesystem';
                this._dirHandle = config.dirHandle;
                await this._loadFromFile();
            }
        } catch (e) {
            console.warn('StorageManager: config non trouvée, mode localStorage', e);
        }
    }

    _openIndexedDB() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(IDB_NAME, 1);
            req.onerror = () => reject(req.error);
            req.onsuccess = () => resolve(req.result);
            req.onupgradeneeded = (e) => {
                e.target.result.createObjectStore(IDB_STORE);
            };
        });
    }

    async _getFromIndexedDB(key) {
        const db = await this._openIndexedDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readonly');
            const req = tx.objectStore(IDB_STORE).get(key);
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    }

    async _setInIndexedDB(key, value) {
        const db = await this._openIndexedDB();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, 'readwrite');
            const req = tx.objectStore(IDB_STORE).put(value, key);
            req.onsuccess = () => resolve();
            req.onerror = () => reject(req.error);
        });
    }

    /**
     * Vérifier si l'API File System Access est disponible
     */
    isFileSystemSupported() {
        return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
    }

    /**
     * Sélectionner un répertoire de sauvegarde (pour sync cloud : Dropbox, OneDrive, Google Drive)
     */
    async selectBackupDirectory() {
        if (!this.isFileSystemSupported()) {
            return { success: false, error: 'Votre navigateur ne supporte pas la sélection de dossier. Utilisez Chrome ou Edge.' };
        }
        try {
            const dirHandle = await window.showDirectoryPicker({
                mode: 'readwrite',
                startIn: 'documents'
            });
            this._dirHandle = dirHandle;
            this.mode = 'filesystem';
            await this._setInIndexedDB(STORAGE_CONFIG_KEY, { mode: 'filesystem', dirHandle });
            // Migrer les données localStorage vers le fichier JSON
            await this._migrateLocalStorageToFile();
            return { success: true, path: dirHandle.name };
        } catch (e) {
            if (e.name === 'AbortError') {
                return { success: false, error: 'Sélection annulée' };
            }
            return { success: false, error: e.message || String(e) };
        }
    }

    /**
     * Revenir au stockage navigateur (localStorage)
     */
    async useLocalStorage() {
        const previousData = this._data;
        this.mode = 'localStorage';
        this._dirHandle = null;
        this._data = {};
        this._pendingFolderRecovery = false;
        await this._setInIndexedDB(STORAGE_CONFIG_KEY, { mode: 'localStorage' });
        // Si on avait des données en filesystem, les recopier dans localStorage
        if (Object.keys(previousData).length > 0) {
            for (const [k, v] of Object.entries(previousData)) {
                try {
                    localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
                } catch (_) {}
            }
        }
        return { success: true };
    }

    async _loadFromFile() {
        if (!this._dirHandle) return;
        try {
            const fileHandle = await this._dirHandle.getFileHandle(FINAXIS_JSON_FILENAME, { create: false });
            const file = await fileHandle.getFile();
            const text = await file.text();
            this._data = JSON.parse(text || '{}');
        } catch (e) {
            if (e.name === 'NotFoundError') {
                this._data = {};
            } else if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
                // Permission refusée → l'utilisateur devra re-sélectionner le dossier après connexion
                console.warn('StorageManager: accès dossier non autorisé, récupération dossier requise', e.name);
                this._pendingFolderRecovery = true;
                this._data = {};
            } else {
                console.warn('StorageManager: erreur chargement fichier', e);
                this._data = {};
            }
        }
    }

    /** Bascule vers localStorage quand l'accès au fichier échoue (permission, contexte...) */
    async _fallbackToLocalStorage() {
        this.mode = 'localStorage';
        this._dirHandle = null;
        this._data = {};
        try {
            await this._setInIndexedDB(STORAGE_CONFIG_KEY, { mode: 'localStorage' });
        } catch (_) {}
        if (typeof showNotification === 'function') {
            showNotification('L\'accès au dossier de sauvegarde n\'est pas autorisé dans ce contexte. Mode navigateur activé. Pour reprendre le mode fichier, re-sélectionnez le dossier dans Paramètres.', 'info', 6000);
        }
    }

    /** Bascule localStorage en conservant _data (ex: erreur lors de la sauvegarde) */
    async _fallbackToLocalStorageWithData() {
        const dataToKeep = { ...this._data };
        this.mode = 'localStorage';
        this._dirHandle = null;
        this._data = {};
        try {
            await this._setInIndexedDB(STORAGE_CONFIG_KEY, { mode: 'localStorage' });
            for (const [k, v] of Object.entries(dataToKeep)) {
                try {
                    localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
                } catch (_) {}
            }
        } catch (_) {}
        if (typeof showNotification === 'function') {
            showNotification('Accès au dossier refusé. Données sauvegardées en mode navigateur. Pour reprendre le mode fichier, re-sélectionnez le dossier dans Paramètres.', 'info', 5000);
        }
    }

    async _saveToFile() {
        if (!this._dirHandle) return;
        try {
            const fileHandle = await this._dirHandle.getFileHandle(FINAXIS_JSON_FILENAME, { create: true });
            const writable = await fileHandle.createWritable();
            await writable.write(JSON.stringify(this._data, null, 2));
            await writable.close();
        } catch (e) {
            if (e.name === 'NotAllowedError' || e.name === 'SecurityError') {
                console.warn('StorageManager: accès dossier refusé lors de la sauvegarde, bascule localStorage', e.name);
                await this._fallbackToLocalStorageWithData();
            } else {
                console.error('StorageManager: erreur sauvegarde fichier', e);
                throw e;
            }
        }
    }

    async _migrateLocalStorageToFile() {
        this._data = {};
        for (let i = 0; i < localStorage.length; i++) {
            const k = localStorage.key(i);
            if (k) {
                try {
                    const v = localStorage.getItem(k);
                    if (v !== null) {
                        try {
                            this._data[k] = JSON.parse(v);
                        } catch (_) {
                            this._data[k] = v;
                        }
                    }
                } catch (_) {}
            }
        }
        await this._saveToFile();
    }

    /**
     * Charger toutes les clés depuis le fichier (pour compatibilité complète)
     */
    getAllKeys() {
        return this.mode === 'filesystem' ? Object.keys(this._data) : Object.keys(localStorage);
    }

    /**
     * Interface compatible localStorage
     */
    getItem(key) {
        if (this.mode === 'filesystem') {
            const v = this._data[key];
            return v === undefined ? null : (typeof v === 'string' ? v : JSON.stringify(v));
        }
        return localStorage.getItem(key);
    }

    setItem(key, value) {
        if (this.mode === 'filesystem') {
            try {
                const parsed = typeof value === 'string' ? (() => { try { return JSON.parse(value); } catch (_) { return value; } })() : value;
                this._data[key] = parsed;
                this._saveToFile().catch(e => console.error('Erreur sauvegarde JSON cloud:', e));
            } catch (e) {
                console.error('StorageManager setItem:', e);
            }
        } else {
            try {
                localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
            } catch (e) {
                if (e && e.name === 'QuotaExceededError') {
                    try {
                        if (typeof dataManager !== 'undefined' && typeof dataManager.nettoyerLocalStorage === 'function') {
                            dataManager.nettoyerLocalStorage();
                        }
                    } catch (_) {}
                    localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
                    return;
                }
                throw e;
            }
        }
    }

    removeItem(key) {
        if (this.mode === 'filesystem') {
            delete this._data[key];
            this._saveToFile().catch(e => console.error('Erreur sauvegarde JSON cloud:', e));
        } else {
            localStorage.removeItem(key);
        }
    }

    /**
     * Sauvegarder une clé (utilisé par dataManager)
     */
    save(key, data) {
        try {
            const value = typeof data === 'string' ? data : JSON.stringify(data);
            this.setItem(key, value);
            return { success: true };
        } catch (e) {
            return { success: false, error: e.message };
        }
    }

    /**
     * Obtenir le mode actuel
     */
    getMode() {
        return this.mode;
    }

    /**
     * Alias pour getItem (compatibilité login.js et autres modules)
     */
    load(key) {
        const v = this.getItem(key);
        return (v && typeof v === 'string' && v.startsWith('"')) ? (() => { try { return JSON.parse(v); } catch (_) { return v; } })() : v;
    }

    /**
     * Obtenir le nom du dossier sélectionné (si mode filesystem)
     */
    getDirectoryName() {
        return this._dirHandle ? this._dirHandle.name : null;
    }

    /**
     * Vrai si l'accès au dossier a échoué et que l'utilisateur doit le re-sélectionner
     */
    requiresFolderRecovery() {
        return !!this._pendingFolderRecovery;
    }

    /**
     * Récupérer l'accès au dossier (à appeler après un clic utilisateur).
     * Charge les données depuis le fichier, ne fait pas de migration.
     */
    async recoverFolderAccess() {
        if (!this.isFileSystemSupported()) {
            return { success: false, error: 'Votre navigateur ne supporte pas la sélection de dossier.' };
        }
        try {
            const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' });
            this._dirHandle = dirHandle;
            this.mode = 'filesystem';
            this._pendingFolderRecovery = false;
            await this._setInIndexedDB(STORAGE_CONFIG_KEY, { mode: 'filesystem', dirHandle });
            await this._loadFromFile();
            return { success: true, path: dirHandle.name };
        } catch (e) {
            if (e.name === 'AbortError') return { success: false, error: 'Sélection annulée' };
            return { success: false, error: e.message || String(e) };
        }
    }
}

const storageManager = new StorageManager();
window.StorageManager = storageManager;
window.storageManager = storageManager;

/**
 * Retourne le stockage actif (StorageManager en mode filesystem, API PostgreSQL, ou localStorage).
 * Si window.__FINAXIS_API_CACHE__ est défini (mode PostgreSQL), utilise le cache + API.
 * @returns {{ getItem: function(string): string|null, setItem: function(string, string): void, removeItem: function(string): void, save: function(string, any): { success: boolean, error?: string } }}
 */
function getActiveStorage() {
    // Mode PostgreSQL : stockage via API (cache rempli au chargement par main.jsx)
    if (typeof window !== 'undefined' && window.__FINAXIS_API_CACHE__ && window.VITE_API_URL) {
        var baseUrl = (window.VITE_API_URL || '').replace(/\/$/, '');
        // Les clés de session doivent provenir de localStorage (par utilisateur/navigateur),
        // sinon elles peuvent être "polluées" par d'autres utilisateurs via kv_store partagée.
        var SESSION_KEYS = new Set([
            'isLoggedIn',
            'currentUserId',
            'currentUser',
            'currentUserType',
            'currentCompteEtablissementId',
            'lastLoginTime'
        ]);
        function apiCircuitOpen() {
            return typeof window.FinaxisApiCircuit !== 'undefined' && window.FinaxisApiCircuit.isOpen();
        }
        function pingStoragePost(bodyObj) {
            if (typeof window !== 'undefined' && window.__FINAXIS_DEMO_SEED_IN_PROGRESS__) return;
            if (typeof window !== 'undefined' && window.__FINAXIS_API_SYNC_PENDING__) return;
            if (apiCircuitOpen()) return;
            var userId = window.__FINAXIS_API_USER_ID__ || localStorage.getItem('currentUserId') || localStorage.getItem('currentCompteEtablissementId') || null;
            var userType = window.__FINAXIS_API_USER_TYPE__ || localStorage.getItem('currentUserType') || null;
            var headers = { 'Content-Type': 'application/json' };
            if (userId) headers['X-FINAXIS-User-Id'] = userId;
            if (userType) headers['X-FINAXIS-User-Type'] = userType;
            fetch(baseUrl + '/api/storage', { method: 'POST', headers: headers, body: JSON.stringify(bodyObj) })
                .then(function (res) {
                    if (!window.FinaxisApiCircuit) return;
                    if (res.ok) window.FinaxisApiCircuit.registerSuccess();
                    else window.FinaxisApiCircuit.registerFailure(new Error('storage API HTTP ' + res.status));
                })
                .catch(function (err) {
                    if (window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerFailure(err);
                });
        }
        return {
            getItem: function(k) {
                if (SESSION_KEYS.has(k)) {
                    return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null;
                }
                var v = window.__FINAXIS_API_CACHE__[k];
                if (v === undefined) return null;
                return typeof v === 'string' ? v : JSON.stringify(v);
            },
            setItem: function(k, v) {
                try {
                    var parsed = (typeof v === 'string') ? (function() { try { return JSON.parse(v); } catch (_) { return v; } })() : v;
                    window.__FINAXIS_API_CACHE__[k] = parsed;
                    pingStoragePost({ key: k, value: parsed });
                } catch (e) { console.warn('getActiveStorage (API) setItem:', e); }
            },
            removeItem: function(k) {
                delete window.__FINAXIS_API_CACHE__[k];
                if (SESSION_KEYS.has(k) && typeof localStorage !== 'undefined') {
                    try { localStorage.removeItem(k); } catch (_) {}
                }
                pingStoragePost({ key: k, value: null });
            },
            save: function(k, data) {
                try {
                    var value = typeof data === 'string' ? data : JSON.stringify(data);
                    var parsed = (typeof value === 'string') ? (function() { try { return JSON.parse(value); } catch (_) { return value; } })() : data;
                    window.__FINAXIS_API_CACHE__[k] = parsed;
                    pingStoragePost({ key: k, value: parsed });
                    return { success: true };
                } catch (e) { return { success: false, error: e.message }; }
            }
        };
    }
    if (typeof storageManager !== 'undefined' && storageManager.getMode && storageManager.getMode() === 'filesystem') {
        return {
            getItem: (k) => storageManager.getItem(k),
            setItem: (k, v) => storageManager.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)),
            removeItem: (k) => storageManager.removeItem(k),
            save: (k, data) => storageManager.save(k, data)
        };
    }
    return {
        getItem: (k) => (typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null),
        setItem: (k, v) => {
            if (typeof localStorage === 'undefined') return;
            const serialized = typeof v === 'string' ? v : JSON.stringify(v);
            try {
                localStorage.setItem(k, serialized);
            } catch (e) {
                if (!(e && e.name === 'QuotaExceededError')) throw e;
                try {
                    if (typeof dataManager !== 'undefined' && typeof dataManager.nettoyerLocalStorage === 'function') {
                        dataManager.nettoyerLocalStorage();
                    }
                } catch (_) {}
                localStorage.setItem(k, serialized);
            }
        },
        removeItem: (k) => { if (typeof localStorage !== 'undefined') localStorage.removeItem(k); },
        save: (k, data) => {
            try {
                if (typeof localStorage !== 'undefined') {
                    const serialized = typeof data === 'string' ? data : JSON.stringify(data);
                    try {
                        localStorage.setItem(k, serialized);
                    } catch (e) {
                        if (!(e && e.name === 'QuotaExceededError')) throw e;
                        try {
                            if (typeof dataManager !== 'undefined' && typeof dataManager.nettoyerLocalStorage === 'function') {
                                dataManager.nettoyerLocalStorage();
                            }
                        } catch (_) {}
                        localStorage.setItem(k, serialized);
                    }
                }
                return { success: true };
            } catch (e) { return { success: false, error: e.message }; }
        }
    };
}
window.getActiveStorage = getActiveStorage;

window.handleSelectStorageDir = async function() {
    if (typeof storageManager === 'undefined') return;
    const r = await storageManager.selectBackupDirectory();
    if (r.success) {
        if (typeof dataManager !== 'undefined' && dataManager.saveToLocalStorage) dataManager.saveToLocalStorage();
        if (typeof initParametresView === 'function') initParametresView();
        if (typeof showNotification === 'function') showNotification('Dossier configuré. Les données sont maintenant sauvegardées dans ' + FINAXIS_JSON_FILENAME, 'success', 4000);
    } else if (r.error) alert(r.error);
};

window.handleUseLocalStorage = async function() {
    if (typeof storageManager === 'undefined') return;
    await storageManager.useLocalStorage();
    if (typeof initParametresView === 'function') initParametresView();
    if (typeof showNotification === 'function') showNotification('Retour au stockage navigateur', 'info', 3000);
};

/**
 * Affiche une modal bloquante si l'utilisateur doit re-sélectionner le dossier JSON.
 * À appeler après la connexion (dashboard ou login).
 * @returns {Promise<boolean>} true si récupération effectuée ou pas nécessaire, false si annulé
 */
window.showFolderRecoveryModalIfNeeded = function() {
    if (typeof storageManager === 'undefined' || !storageManager.requiresFolderRecovery()) {
        return Promise.resolve(true);
    }
    return new Promise(function(resolve) {
        const overlay = document.createElement('div');
        overlay.id = 'folderRecoveryOverlay';
        overlay.setAttribute('role', 'presentation');
        overlay.style.cssText = [
            'position:fixed;top:0;left:0;right:0;bottom:0;',
            'background:rgba(0,0,0,0.82);',
            'z-index:99999;display:flex;align-items:center;justify-content:center;',
            'padding:20px;box-sizing:border-box;',
            'animation:folderRecoveryFadeIn 0.25s ease-out;'
        ].join('');
        const dialogId = 'folderRecoveryDialog';
        const titleId = 'folderRecoveryTitle';
        overlay.innerHTML = `
            <style>
                @keyframes folderRecoveryFadeIn { from { opacity:0; } to { opacity:1; } }
                @keyframes folderRecoverySlideIn { from { opacity:0; transform:scale(0.95) translateY(-10px); } to { opacity:1; transform:scale(1) translateY(0); } }
                #folderRecoveryOverlay .folder-recovery-dialog { animation:folderRecoverySlideIn 0.3s ease-out; }
                #folderRecoveryOverlay .folder-recovery-dialog:focus { outline:none; }
            </style>
            <div id="${dialogId}" class="folder-recovery-dialog" role="dialog" aria-modal="true" aria-labelledby="${titleId}" aria-describedby="folderRecoveryDesc" tabindex="-1"
                style="background:var(--bg-primary,#fff);border-radius:20px;padding:40px;max-width:480px;width:100%;
                box-shadow:0 32px 64px rgba(0,0,0,0.4),0 0 0 1px rgba(255,255,255,0.08);text-align:center;
                border:1px solid var(--border-color,rgba(0,0,0,0.08));">
                <div style="font-size:56px;margin-bottom:20px;line-height:1;" aria-hidden="true">📁</div>
                <h2 id="${titleId}" style="margin:0 0 16px;font-size:22px;font-weight:700;color:var(--text-primary,#1a1a1a);letter-spacing:-0.02em;">Accès au dossier de sauvegarde requis</h2>
                <p id="folderRecoveryDesc" style="margin:0 0 28px;color:var(--text-secondary,#555);font-size:15px;line-height:1.6;">Vos données sont stockées dans un fichier JSON. Veuillez re-sélectionner le dossier contenant ce fichier pour y accéder.</p>
                <div style="display:flex;flex-direction:column;gap:14px;">
                    <button type="button" id="btnRecoverFolder" style="padding:16px 28px;background:linear-gradient(135deg,#667eea 0%,#764ba2 100%);color:#fff;border:none;border-radius:12px;font-weight:600;cursor:pointer;font-size:16px;box-shadow:0 4px 14px rgba(102,126,234,0.4);transition:transform 0.15s,box-shadow 0.15s;">📂 Sélectionner le dossier</button>
                    <button type="button" id="btnUseLocalStorage" style="padding:14px 24px;background:var(--bg-secondary,#f5f5f5);color:var(--text-secondary,#555);border:1px solid var(--border-color,#ddd);border-radius:12px;cursor:pointer;font-size:14px;font-weight:500;">Utiliser le stockage navigateur</button>
                </div>
            </div>
        `;
        document.body.appendChild(overlay);

        const dialog = overlay.querySelector('#' + dialogId);
        const btnRecover = overlay.querySelector('#btnRecoverFolder');
        const btnLocal = overlay.querySelector('#btnUseLocalStorage');

        // Focus visible : donner le focus au dialogue puis au premier bouton
        dialog.focus();
        setTimeout(function() { btnRecover.focus(); }, 50);

        function handleKey(e) {
            if (e.key === 'Escape') {
                e.preventDefault();
                overlay.remove();
                document.removeEventListener('keydown', handleKey);
                resolve(true);
            }
        }
        document.addEventListener('keydown', handleKey);        async function done(success) {
            document.removeEventListener('keydown', handleKey);
            overlay.remove();
            resolve(success);
        }

        btnRecover.onclick = async function() {
            try {
                const r = await storageManager.recoverFolderAccess();
                if (r.success) {
                    if (typeof dataManager !== 'undefined' && dataManager.loadFromLocalStorage) {
                        dataManager.loadFromLocalStorage();
                    }
                    if (typeof showNotification === 'function') {
                        showNotification('Dossier récupéré. Données chargées.', 'success', 3000);
                    }
                    await done(true);
                    if (window.location.pathname.includes('dashboard.html')) {
                        if (typeof refreshCurrentView === 'function') refreshCurrentView();
                        else if (typeof loadCurrentUser === 'function') loadCurrentUser();
                    } else {
                        window.location.reload();
                    }
                } else if (r.error && r.error !== 'Sélection annulée') {
                    alert(r.error);
                }
            } catch (e) {
                console.error('Erreur récupération dossier:', e);
                alert('Erreur: ' + (e.message || String(e)));
            }
        };
        btnLocal.onclick = async function() {
            await storageManager.useLocalStorage();
            storageManager._pendingFolderRecovery = false;
            if (typeof showNotification === 'function') {
                showNotification('Mode navigateur activé. Les données du fichier ne sont pas accessibles.', 'info', 4000);
            }
            await done(true);
            window.location.reload();
        };

        // Effet hover léger sur le bouton principal
        btnRecover.addEventListener('mouseenter', function() {
            btnRecover.style.transform = 'translateY(-1px)';
            btnRecover.style.boxShadow = '0 6px 20px rgba(102,126,234,0.5)';
        });
        btnRecover.addEventListener('mouseleave', function() {
            btnRecover.style.transform = '';
            btnRecover.style.boxShadow = '0 4px 14px rgba(102,126,234,0.4)';
        });
    });
};