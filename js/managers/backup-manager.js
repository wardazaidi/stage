/**
 * ============================================
 * 💾 BACKUP MANAGER - VERSION 2.0.0
 * Système de sauvegarde et restauration avancé
 * ============================================
 */

class BackupManager {
    constructor() {
        this.version = '2.0.0';
        this.backups = this.loadBackups();
        this.maxBackups = 10; // Nombre maximum de sauvegardes conservées
        console.log('✅ BackupManager initialisé');
    }

    /**
     * Charger la liste des sauvegardes
     */
    loadBackups() {
        try {
            const stored = localStorage.getItem('backupList');
            return stored ? JSON.parse(stored) : [];
        } catch (error) {
            console.error('❌ Erreur chargement sauvegardes:', error);
            return [];
        }
    }

    /**
     * Sauvegarder la liste des sauvegardes
     */
    saveBackups() {
        try {
            // Limiter le nombre de sauvegardes
            if (this.backups.length > this.maxBackups) {
                // Supprimer les plus anciennes
                this.backups = this.backups
                    .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
                    .slice(0, this.maxBackups);
            }
            localStorage.setItem('backupList', JSON.stringify(this.backups));
        } catch (error) {
            console.error('❌ Erreur sauvegarde liste:', error);
        }
    }

    /**
     * Créer une sauvegarde
     */
    createBackup(name = null, description = '') {
        try {
            const currentAdmin = typeof currentAdmin !== 'undefined' ? currentAdmin : 
                                (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
            
            if (!currentAdmin) {
                console.error('❌ Aucun administrateur actif');
                return null;
            }

            // Récupérer toutes les données
            const allData = localStorage.getItem('adminAccounts');
            if (!allData) {
                console.error('❌ Aucune donnée à sauvegarder');
                return null;
            }

            const backup = {
                id: Date.now() + Math.random(),
                name: name || `Sauvegarde ${new Date().toLocaleDateString('fr-FR')} ${new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`,
                description: description,
                timestamp: new Date().toISOString(),
                size: new Blob([allData]).size,
                data: allData,
                version: this.version,
                exercicesCount: currentAdmin.societe ? (currentAdmin.societe.exercices || []).length : 0,
                username: currentAdmin.username
            };

            // Stocker la sauvegarde
            localStorage.setItem(`backup_${backup.id}`, JSON.stringify(backup));
            
            // Ajouter à la liste
            this.backups.unshift(backup);
            this.saveBackups();

            console.log('✅ Sauvegarde créée:', backup.name);
            return backup;
        } catch (error) {
            console.error('❌ Erreur création sauvegarde:', error);
            return null;
        }
    }

    /**
     * Restaurer une sauvegarde
     */
    restoreBackup(backupId) {
        try {
            const backupData = localStorage.getItem(`backup_${backupId}`);
            if (!backupData) {
                console.error('❌ Sauvegarde non trouvée');
                return false;
            }

            const backup = JSON.parse(backupData);
            
            // Créer une sauvegarde de sécurité avant restauration
            this.createBackup('Sauvegarde avant restauration', 'Créée automatiquement avant restauration');

            // Restaurer les données
            localStorage.setItem('adminAccounts', backup.data);

            // Recharger les données
            if (typeof dataManager !== 'undefined') {
                dataManager.loadFromLocalStorage();
            }

            console.log('✅ Sauvegarde restaurée:', backup.name);
            return true;
        } catch (error) {
            console.error('❌ Erreur restauration sauvegarde:', error);
            return false;
        }
    }

    /**
     * Supprimer une sauvegarde
     */
    deleteBackup(backupId) {
        try {
            // Retirer de la liste
            this.backups = this.backups.filter(b => b.id !== backupId);
            this.saveBackups();

            // Supprimer du localStorage
            localStorage.removeItem(`backup_${backupId}`);

            console.log('✅ Sauvegarde supprimée');
            return true;
        } catch (error) {
            console.error('❌ Erreur suppression sauvegarde:', error);
            return false;
        }
    }

    /**
     * Exporter une sauvegarde en fichier
     */
    exportBackup(backupId) {
        try {
            const backupData = localStorage.getItem(`backup_${backupId}`);
            if (!backupData) {
                console.error('❌ Sauvegarde non trouvée');
                return false;
            }

            const backup = JSON.parse(backupData);
            const blob = new Blob([backup.data], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `backup_${backup.name.replace(/[^a-z0-9]/gi, '_')}_${new Date(backup.timestamp).toISOString().split('T')[0]}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            console.log('✅ Sauvegarde exportée');
            return true;
        } catch (error) {
            console.error('❌ Erreur export sauvegarde:', error);
            return false;
        }
    }

    /**
     * Importer une sauvegarde depuis un fichier
     */
    importBackup(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            
            reader.onload = (e) => {
                try {
                    const content = e.target.result;
                    const data = JSON.parse(content);

                    // Vérifier que c'est bien un fichier de sauvegarde
                    if (!data || typeof data !== 'string') {
                        // Si c'est un objet backup complet
                        if (data.data) {
                            const backup = {
                                id: Date.now() + Math.random(),
                                name: data.name || `Import ${new Date().toLocaleDateString('fr-FR')}`,
                                description: data.description || 'Importé depuis fichier',
                                timestamp: new Date().toISOString(),
                                size: new Blob([data.data]).size,
                                data: data.data,
                                version: data.version || 'unknown',
                                imported: true
                            };

                            localStorage.setItem(`backup_${backup.id}`, JSON.stringify(backup));
                            this.backups.unshift(backup);
                            this.saveBackups();

                            resolve(backup);
                        } else {
                            reject(new Error('Format de fichier invalide'));
                        }
                    } else {
                        // Si c'est directement les données JSON
                        const backup = {
                            id: Date.now() + Math.random(),
                            name: `Import ${new Date().toLocaleDateString('fr-FR')}`,
                            description: 'Importé depuis fichier',
                            timestamp: new Date().toISOString(),
                            size: new Blob([content]).size,
                            data: content,
                            version: 'unknown',
                            imported: true
                        };

                        localStorage.setItem(`backup_${backup.id}`, JSON.stringify(backup));
                        this.backups.unshift(backup);
                        this.saveBackups();

                        resolve(backup);
                    }
                } catch (error) {
                    reject(error);
                }
            };

            reader.onerror = () => reject(new Error('Erreur de lecture du fichier'));
            reader.readAsText(file);
        });
    }

    /**
     * Formater la taille d'un fichier
     */
    formatFileSize(bytes) {
        if (bytes === 0) return '0 Bytes';
        const k = 1024;
        const sizes = ['Bytes', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
    }

    /**
     * Formater une date en français
     */
    formatDateFr(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    /**
     * Générer le HTML de la vue Sauvegarde
     */
    generateBackupViewHTML() {
        const backupsSorted = [...this.backups].sort((a, b) => 
            new Date(b.timestamp) - new Date(a.timestamp)
        );

        return `
            <!-- En-tête -->
            <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); padding: 24px; border-radius: 16px; margin-bottom: 32px; border: 2px solid rgba(99, 102, 241, 0.2);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h3 style="margin: 0 0 8px 0; font-size: 24px; font-weight: 700; color: var(--primary-color);">
                            💾 Sauvegarde & Restauration
                        </h3>
                        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">
                            Gérez vos sauvegardes et restaurez vos données en toute sécurité
                        </p>
                    </div>
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-primary" onclick="backupManager.showCreateBackupModal()" style="display: flex; align-items: center; gap: 8px;">
                            <span>💾</span>
                            <span>Créer une sauvegarde</span>
                        </button>
                        <button class="btn btn-outline" onclick="backupManager.showImportBackupModal()" style="display: flex; align-items: center; gap: 8px;">
                            <span>📥</span>
                            <span>Importer</span>
                        </button>
                    </div>
                </div>
            </div>

            <!-- Statistiques -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 32px;">
                <div class="card" style="border-top: 4px solid #6366f1;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Total</div>
                        <div style="font-size: 32px; font-weight: 700; color: var(--primary-color);">${this.backups.length}</div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">sauvegarde(s)</div>
                    </div>
                </div>
                <div class="card" style="border-top: 4px solid #10b981;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Dernière</div>
                        <div style="font-size: 14px; font-weight: 700; color: #10b981;">
                            ${backupsSorted.length > 0 ? this.formatDateFr(backupsSorted[0].timestamp) : 'Aucune'}
                        </div>
                    </div>
                </div>
                <div class="card" style="border-top: 4px solid #f59e0b;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Espace utilisé</div>
                        <div style="font-size: 20px; font-weight: 700; color: #f59e0b;">
                            ${this.formatFileSize(this.backups.reduce((sum, b) => sum + (b.size || 0), 0))}
                        </div>
                    </div>
                </div>
            </div>

            <!-- Liste des sauvegardes -->
            <div id="backupsListContainer">
                ${this.generateBackupsList(backupsSorted)}
            </div>
        `;
    }

    /**
     * Générer la liste des sauvegardes
     */
    generateBackupsList(backups) {
        if (backups.length === 0) {
            return `
                <div class="card">
                    <div class="card-body" style="text-align: center; padding: 60px 20px;">
                        <div style="font-size: 64px; margin-bottom: 20px;">💾</div>
                        <h3 style="color: var(--text-primary); margin-bottom: 12px;">Aucune sauvegarde</h3>
                        <p style="color: var(--text-secondary); margin-bottom: 20px;">
                            Créez votre première sauvegarde pour protéger vos données
                        </p>
                        <button class="btn btn-primary" onclick="backupManager.showCreateBackupModal()">
                            💾 Créer une sauvegarde
                        </button>
                    </div>
                </div>
            `;
        }

        return `
            <div class="card" style="border-top: 4px solid var(--primary-color);">
                <div class="card-body" style="padding: 0;">
                    <div style="max-height: 600px; overflow-y: auto;">
                        ${backups.map(backup => this.generateBackupEntry(backup)).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Générer une entrée de sauvegarde
     */
    generateBackupEntry(backup) {
        const isRecent = (new Date() - new Date(backup.timestamp)) < 86400000; // Moins de 24h

        return `
            <div style="padding: 20px; border-bottom: 1px solid var(--border-color); transition: background 0.2s ease;" onmouseover="this.style.background='var(--bg-light)'" onmouseout="this.style.background='transparent'">
                <div style="display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: 16px;">
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
                            <div style="width: 48px; height: 48px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 24px; border: 2px solid rgba(99, 102, 241, 0.2); flex-shrink: 0;">
                                💾
                            </div>
                            <div style="flex: 1; min-width: 0;">
                                <div style="font-weight: 700; color: var(--text-primary); font-size: 16px; margin-bottom: 4px;">
                                    ${this.escapeHtml(backup.name)}
                                    ${isRecent ? '<span style="display: inline-block; width: 8px; height: 8px; background: #10b981; border-radius: 50%; margin-left: 8px;" title="Récente"></span>' : ''}
                                </div>
                                ${backup.description ? `
                                    <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 4px;">
                                        ${this.escapeHtml(backup.description)}
                                    </div>
                                ` : ''}
                                <div style="display: flex; gap: 16px; flex-wrap: wrap; font-size: 12px; color: var(--text-secondary);">
                                    <span>📅 ${this.formatDateFr(backup.timestamp)}</span>
                                    <span>💾 ${this.formatFileSize(backup.size)}</span>
                                    ${backup.exercicesCount !== undefined ? `<span>📊 ${backup.exercicesCount} exercice(s)</span>` : ''}
                                    ${backup.imported ? '<span style="color: #f59e0b;">📥 Importé</span>' : ''}
                                </div>
                            </div>
                        </div>
                    </div>
                    <div style="display: flex; gap: 8px; flex-shrink: 0;">
                        <button class="btn btn-sm btn-success" onclick="backupManager.restoreBackupConfirm('${backup.id}')" title="Restaurer">
                            🔄 Restaurer
                        </button>
                        <button class="btn btn-sm btn-outline" onclick="backupManager.exportBackup('${backup.id}')" title="Exporter">
                            📥 Exporter
                        </button>
                        <button class="btn btn-sm btn-danger" onclick="backupManager.deleteBackupConfirm('${backup.id}')" title="Supprimer">
                            🗑️
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Confirmer la restauration
     */
    restoreBackupConfirm(backupId) {
        const backup = this.backups.find(b => b.id === backupId);
        if (!backup) return;

        if (confirm(`Êtes-vous sûr de vouloir restaurer la sauvegarde "${backup.name}" ?\n\nUne sauvegarde de sécurité sera créée automatiquement avant la restauration.`)) {
            if (this.restoreBackup(backupId)) {
                alert('✅ Sauvegarde restaurée avec succès !\n\nLa page va se recharger...');
                if (typeof refreshCurrentView === 'function') {
                    refreshCurrentView();
                } else {
                    location.reload();
                }
            } else {
                alert('❌ Erreur lors de la restauration');
            }
        }
    }

    /**
     * Confirmer la suppression
     */
    deleteBackupConfirm(backupId) {
        const backup = this.backups.find(b => b.id === backupId);
        if (!backup) return;

        if (confirm(`Êtes-vous sûr de vouloir supprimer la sauvegarde "${backup.name}" ?\n\nCette action est irréversible.`)) {
            if (this.deleteBackup(backupId)) {
                if (typeof refreshCurrentView === 'function') {
                    refreshCurrentView();
                } else {
                    location.reload();
                }
            }
        }
    }

    /**
     * Afficher le modal de création de sauvegarde
     */
    showCreateBackupModal() {
        const modalHtml = `
            <div class="modal-overlay" id="createBackupModal" onclick="closeModal('createBackupModal')">
                <div class="modal" style="max-width: 500px;" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>💾 Créer une Sauvegarde</h3>
                        <button class="modal-close" onclick="closeModal('createBackupModal')">×</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        <div style="display: grid; gap: 16px;">
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">
                                    Nom de la sauvegarde
                                </label>
                                <input type="text" id="backupName" class="form-input" placeholder="Ex: Sauvegarde avant modification importante" style="width: 100%;">
                            </div>
                            <div>
                                <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">
                                    Description (optionnel)
                                </label>
                                <textarea id="backupDescription" class="form-input" placeholder="Description de la sauvegarde..." rows="3" style="width: 100%;"></textarea>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer" style="padding: 20px 24px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 12px;">
                        <button class="btn btn-secondary" onclick="closeModal('createBackupModal')">
                            Annuler
                        </button>
                        <button class="btn btn-primary" onclick="backupManager.createBackupFromModal()">
                            💾 Créer la sauvegarde
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    /**
     * Créer une sauvegarde depuis le modal
     */
    createBackupFromModal() {
        const name = document.getElementById('backupName')?.value || null;
        const description = document.getElementById('backupDescription')?.value || '';

        const backup = this.createBackup(name, description);
        
        if (backup) {
            closeModal('createBackupModal');
            if (typeof refreshCurrentView === 'function') {
                refreshCurrentView();
            } else {
                location.reload();
            }
        } else {
            alert('❌ Erreur lors de la création de la sauvegarde');
        }
    }

    /**
     * Afficher le modal d'import
     */
    showImportBackupModal() {
        const modalHtml = `
            <div class="modal-overlay" id="importBackupModal" onclick="closeModal('importBackupModal')">
                <div class="modal" style="max-width: 500px;" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>📥 Importer une Sauvegarde</h3>
                        <button class="modal-close" onclick="closeModal('importBackupModal')">×</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        <div style="margin-bottom: 20px;">
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary);">
                                Fichier de sauvegarde (.json)
                            </label>
                            <input type="file" id="backupFileInput" accept=".json" class="form-input" style="width: 100%;">
                        </div>
                        <div style="background: #fef3c7; padding: 12px; border-radius: 8px; border-left: 4px solid #f59e0b;">
                            <div style="font-weight: 600; color: #d97706; margin-bottom: 4px;">⚠️ Attention</div>
                            <div style="font-size: 12px; color: #92400e;">
                                L'import d'une sauvegarde ne restaure pas automatiquement les données. 
                                Vous devrez ensuite restaurer manuellement la sauvegarde importée.
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer" style="padding: 20px 24px; border-top: 1px solid var(--border-color); display: flex; justify-content: flex-end; gap: 12px;">
                        <button class="btn btn-secondary" onclick="closeModal('importBackupModal')">
                            Annuler
                        </button>
                        <button class="btn btn-primary" onclick="backupManager.importBackupFromModal()">
                            📥 Importer
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    /**
     * Importer une sauvegarde depuis le modal
     */
    async importBackupFromModal() {
        const fileInput = document.getElementById('backupFileInput');
        if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
            alert('Veuillez sélectionner un fichier');
            return;
        }

        try {
            const backup = await this.importBackup(fileInput.files[0]);
            closeModal('importBackupModal');
            alert(`✅ Sauvegarde importée avec succès : ${backup.name}`);
            if (typeof refreshCurrentView === 'function') {
                refreshCurrentView();
            } else {
                location.reload();
            }
        } catch (error) {
            alert(`❌ Erreur lors de l'import : ${error.message}`);
        }
    }

    /**
     * Échapper le HTML
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Initialiser les événements de la vue
     */
    initBackupViewEvents() {
        // Les événements sont déjà dans le HTML via onclick
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const backupManager = new BackupManager();
window.backupManager = backupManager;

console.log('✅ BackupManager prêt');



