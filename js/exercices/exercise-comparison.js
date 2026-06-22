/**
 * ============================================
 * 📊 EXERCISE COMPARISON - VERSION 2.0.0
 * Comparaison d'exercices - Analyse comparative N vs N-1
 * ============================================
 */

class ExerciseComparison {
    constructor() {
        this.version = '2.0.0';
        console.log('✅ ExerciseComparison initialisé');
    }

    /**
     * Obtenir l'admin courant de façon sûre
     */
    getCurrentAdmin() {
        if (typeof window !== 'undefined' && window.currentAdmin) return window.currentAdmin;
        if (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) {
            return dataManager.getCurrentAdministrateur();
        }
        return null;
    }

    getOperationLogStorageKey() {
        const admin = this.getCurrentAdmin();
        const adminId = admin && admin.id ? admin.id : 'default';
        return `finaxis_comparison_ops_log_${adminId}`;
    }

    getOperationLogs() {
        try {
            const raw = localStorage.getItem(this.getOperationLogStorageKey());
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    saveOperationLogs(logs) {
        try {
            localStorage.setItem(this.getOperationLogStorageKey(), JSON.stringify(logs || []));
        } catch (e) {
            console.warn('saveOperationLogs', e);
        }
    }

    addOperationLogEntry(entry) {
        const logs = this.getOperationLogs();
        logs.unshift({
            date: new Date().toISOString(),
            action: entry.action || 'operation',
            sourceSociete: entry.sourceSociete || '',
            sourceExercice: entry.sourceExercice || '',
            targetSociete: entry.targetSociete || '',
            targetExercice: entry.targetExercice || '',
            details: entry.details || ''
        });
        // Conserver les 100 dernières opérations
        this.saveOperationLogs(logs.slice(0, 100));
        this.refreshOperationLogUI();
    }

    clearOperationLogs() {
        this.saveOperationLogs([]);
        this.refreshOperationLogUI();
    }

    renderOperationLogHTML() {
        const logs = this.getOperationLogs();
        if (!logs.length) {
            return `
                <div style="padding: 12px; border: 1px dashed var(--border-color); border-radius: 10px; color: var(--text-secondary); font-size: 13px;">
                    Aucune opération enregistrée pour le moment.
                </div>
            `;
        }
        return `
            <div style="display:grid; gap:8px; max-height:240px; overflow:auto; padding-right:4px;">
                ${logs.map(log => `
                    <div style="padding:10px 12px; border:1px solid var(--border-color); border-radius:10px; background:linear-gradient(135deg,#fff 0%,#f8fafc 100%);">
                        <div style="display:flex; justify-content:space-between; gap:10px; flex-wrap:wrap; margin-bottom:4px;">
                            <strong style="font-size:13px; color:var(--text-primary);">${log.action || 'Opération'}</strong>
                            <span style="font-size:11px; color:var(--text-secondary);">${new Date(log.date).toLocaleString('fr-FR')}</span>
                        </div>
                        <div style="font-size:12px; color:var(--text-secondary); line-height:1.45;">
                            ${log.sourceSociete ? `Source : <strong>${log.sourceSociete}</strong>${log.sourceExercice ? ` • ${log.sourceExercice}` : ''}` : ''}
                            ${log.targetSociete ? `<br>Cible : <strong>${log.targetSociete}</strong>${log.targetExercice ? ` • ${log.targetExercice}` : ''}` : ''}
                            ${log.details ? `<br>${log.details}` : ''}
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }

    refreshOperationLogUI() {
        const container = document.getElementById('cmpOperationLogContainer');
        if (!container) return;
        container.innerHTML = this.renderOperationLogHTML();
    }

    getRestaurationStatus() {
        const hasAppFs =
            typeof window !== 'undefined' &&
            window.storageManager &&
            typeof window.storageManager.getMode === 'function' &&
            window.storageManager.getMode() === 'filesystem' &&
            !!window.storageManager._dirHandle;
        const hasPickedRestauration = !!this._restaurationDirHandle;

        if (hasAppFs) {
            return {
                connected: true,
                label: 'OUI',
                details: 'Dossier de l’application connecté (sous-dossier RESTAURATION utilisé automatiquement).'
            };
        }
        if (hasPickedRestauration) {
            return {
                connected: true,
                label: 'OUI',
                details: `Dossier sélectionné : ${this._restaurationDirHandle.name || 'RESTAURATION'}`
            };
        }
        return {
            connected: false,
            label: 'NON',
            details: 'Aucun dossier RESTAURATION connecté pour les pré-sauvegardes.'
        };
    }

    refreshBackupStatusUI() {
        const el = document.getElementById('cmpBackupStatus');
        const detailsEl = document.getElementById('cmpBackupStatusDetails');
        if (!el || !detailsEl) return;
        const status = this.getRestaurationStatus();
        el.textContent = status.label;
        el.style.background = status.connected ? '#dcfce7' : '#fee2e2';
        el.style.color = status.connected ? '#166534' : '#991b1b';
        el.style.borderColor = status.connected ? '#86efac' : '#fecaca';
        detailsEl.textContent = status.details;
    }

    async reconnectRestaurationFolder() {
        if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
            alert('Votre navigateur ne supporte pas la sélection de dossier.');
            return;
        }
        try {
            const picked = await window.showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' });
            if (!picked || String(picked.name || '').toUpperCase() !== 'RESTAURATION') {
                alert('Veuillez sélectionner précisément le dossier "RESTAURATION".');
                return;
            }
            this._restaurationDirHandle = picked;
            this.refreshBackupStatusUI();
            if (typeof showNotification === 'function') {
                showNotification('Dossier RESTAURATION connecté.', 'success', 2500);
            }
        } catch (e) {
            if (e && e.name === 'AbortError') return;
            console.error('reconnectRestaurationFolder', e);
            alert('Impossible de connecter le dossier RESTAURATION.');
        }
    }

    sanitizeForFilename(text) {
        return String(text || 'operation')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^a-zA-Z0-9_-]+/g, '_')
            .replace(/_+/g, '_')
            .replace(/^_|_$/g, '')
            .toLowerCase();
    }

    getAdminAccountsRawJson() {
        try {
            if (typeof window !== 'undefined' && window.storageManager && typeof window.storageManager.getItem === 'function') {
                const v = window.storageManager.getItem('adminAccounts');
                if (v != null) return typeof v === 'string' ? v : JSON.stringify(v, null, 2);
            }
            const ls = localStorage.getItem('adminAccounts');
            return ls || null;
        } catch (e) {
            console.warn('getAdminAccountsRawJson', e);
            return null;
        }
    }

    async ensurePreOperationBackup(actionLabel) {
        const rawJson = this.getAdminAccountsRawJson();
        if (!rawJson) {
            alert('Sauvegarde préalable impossible : aucune donnée adminAccounts trouvée.');
            return false;
        }

        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const fileName = `backup_avant_${this.sanitizeForFilename(actionLabel)}_${ts}.json`;

        try {
            // 1) Priorité au dossier configuré de l'application, avec sous-dossier RESTAURATION
            if (
                typeof window !== 'undefined' &&
                window.storageManager &&
                typeof window.storageManager.getMode === 'function' &&
                window.storageManager.getMode() === 'filesystem' &&
                window.storageManager._dirHandle
            ) {
                const restorationDir = await window.storageManager._dirHandle.getDirectoryHandle('RESTAURATION', { create: true });
                const fileHandle = await restorationDir.getFileHandle(fileName, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(rawJson);
                await writable.close();
                this.refreshBackupStatusUI();
                if (typeof showNotification === 'function') {
                    showNotification(`Sauvegarde préalable créée dans RESTAURATION : ${fileName}`, 'success', 3500);
                }
                return true;
            }

            // 2) Sinon, demander explicitement le dossier RESTAURATION (obligatoire avant action)
            if (typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function') {
                if (!this._restaurationDirHandle) {
                    alert('Sélectionnez le dossier RESTAURATION avant de continuer.');
                    this._restaurationDirHandle = await window.showDirectoryPicker({ mode: 'readwrite', startIn: 'documents' });
                    if (!this._restaurationDirHandle || String(this._restaurationDirHandle.name || '').toUpperCase() !== 'RESTAURATION') {
                        alert('Veuillez sélectionner précisément le dossier "RESTAURATION". Action annulée.');
                        this._restaurationDirHandle = null;
                        return false;
                    }
                }
                const fileHandle = await this._restaurationDirHandle.getFileHandle(fileName, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(rawJson);
                await writable.close();
                this.refreshBackupStatusUI();
                if (typeof showNotification === 'function') {
                    showNotification(`Sauvegarde préalable créée : ${fileName}`, 'success', 3500);
                }
                return true;
            }
        } catch (e) {
            console.error('❌ Backup préalable impossible', e);
            alert('Sauvegarde préalable impossible. Action annulée.');
            return false;
        }

        alert('Sauvegarde préalable impossible : accès fichier non disponible. Action annulée.');
        return false;
    }

    /**
     * Obtenir la liste des sociétés accessibles
     */
    getSocietes() {
        const admin = this.getCurrentAdmin();
        if (!admin) return [];
        if (typeof admin.getSocietes === 'function') return admin.getSocietes() || [];
        return Array.isArray(admin.societes) ? admin.societes : (admin.societe ? [admin.societe] : []);
    }

    /**
     * Retrouver une société par code interne
     */
    findSocieteByCode(codeInterne) {
        if (!codeInterne) return null;
        const societes = this.getSocietes();
        return societes.find(s => s && s.codeInterne === codeInterne) || null;
    }

    /**
     * Obtenir les exercices d'une société
     */
    getExercicesForSociete(codeInterne) {
        const societe = this.findSocieteByCode(codeInterne);
        if (!societe) return [];
        const list = (typeof societe.getTousLesExercices === 'function') ? societe.getTousLesExercices() : (societe.exercices || []);
        return Array.isArray(list) ? list : [];
    }

    /**
     * Obtenir les exercices disponibles
     */
    getExercices() {
        const admin = this.getCurrentAdmin();
        if (!admin || !admin.societe) {
            return [];
        }

        return admin.societe.exercices || [];
    }

    /**
     * Formater un nombre avec séparateurs
     */
    formatNumber(num) {
        if (num === null || num === undefined || num === '') return '-';
        if (isNaN(num)) return '-';
        return new Intl.NumberFormat('fr-FR', {
            minimumFractionDigits: 0,
            maximumFractionDigits: 2
        }).format(num);
    }

    /**
     * Formater un montant en euros
     */
    formatCurrency(num) {
        if (num === null || num === undefined || num === '') return '-';
        if (isNaN(num)) return '-';
        return new Intl.NumberFormat('fr-FR', {
            style: 'currency',
            currency: 'EUR',
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(num);
    }

    /**
     * Calculer la variation en pourcentage
     */
    calculateVariation(oldValue, newValue) {
        if (oldValue === null || oldValue === undefined || oldValue === '' || oldValue === 0) {
            return newValue ? { value: 100, label: 'Nouveau', isNew: true } : null;
        }
        if (newValue === null || newValue === undefined || newValue === '') {
            return { value: -100, label: 'Supprimé', isDeleted: true };
        }

        const old = parseFloat(oldValue) || 0;
        const newVal = parseFloat(newValue) || 0;

        if (old === 0) {
            return { value: newVal > 0 ? 100 : 0, label: newVal > 0 ? 'Nouveau' : 'Identique', isNew: newVal > 0 };
        }

        const variation = ((newVal - old) / old) * 100;
        return {
            value: variation,
            label: variation > 0 ? `+${variation.toFixed(1)}%` : `${variation.toFixed(1)}%`,
            isIncrease: variation > 0,
            isDecrease: variation < 0,
            isStable: variation === 0
        };
    }

    /**
     * Comparer deux exercices
     */
    compareExercices(exercice1, exercice2) {
        if (!exercice1 || !exercice2) {
            return null;
        }

        const juridique1 = exercice1.juridique || {};
        const juridique2 = exercice2.juridique || {};
        const social1 = exercice1.social || {};
        const social2 = exercice2.social || {};
        const fiscal1 = exercice1.fiscal || {};
        const fiscal2 = exercice2.fiscal || {};

        const comparison = {
            exercice1: {
                id: exercice1.id,
                code: exercice1.codeExercice || 'N/A',
                dateDebut: exercice1.dateDebut,
                dateFin: exercice1.dateFin,
                statut: exercice1.statut
            },
            exercice2: {
                id: exercice2.id,
                code: exercice2.codeExercice || 'N/A',
                dateDebut: exercice2.dateDebut,
                dateFin: exercice2.dateFin,
                statut: exercice2.statut
            },
            juridique: this.compareJuridique(juridique1, juridique2),
            social: this.compareSocial(social1, social2),
            fiscal: this.compareFiscal(fiscal1, fiscal2),
            associes: this.compareAssocies(juridique1.associes || [], juridique2.associes || [])
        };

        return comparison;
    }

    /**
     * Comparer les données juridiques
     */
    compareJuridique(juridique1, juridique2) {
        const fields = [
            { key: 'capitalSocial', label: 'Capital Social', type: 'currency' },
            { key: 'nombreAssocies', label: 'Nombre d\'Associés', type: 'number' },
            { key: 'dateCreation', label: 'Date de Création', type: 'date' },
            { key: 'dureeSociete', label: 'Durée Société (années)', type: 'number' }
        ];

        const differences = [];

        fields.forEach(field => {
            const val1 = juridique1[field.key];
            const val2 = juridique2[field.key];

            if (val1 !== val2) {
                const variation = this.calculateVariation(val1, val2);
                differences.push({
                    field: field.label,
                    key: field.key,
                    type: field.type,
                    exercice1: val1,
                    exercice2: val2,
                    variation: variation
                });
            }
        });

        return {
            differences: differences,
            total: differences.length
        };
    }

    /**
     * Comparer les données sociales
     */
    compareSocial(social1, social2) {
        const fields = [
            { key: 'nombreSalaries', label: 'Nombre de Salariés', type: 'number' },
            { key: 'masseSalarialeAnnuelle', label: 'Masse Salariale Annuelle', type: 'currency' },
            { key: 'nombreCDI', label: 'Nombre de CDI', type: 'number' },
            { key: 'nombreCDD', label: 'Nombre de CDD', type: 'number' },
            { key: 'nombreTempsPlein', label: 'Temps Plein', type: 'number' },
            { key: 'nombreTempsPartiel', label: 'Temps Partiel', type: 'number' },
            { key: 'salaireMoyen', label: 'Salaire Moyen', type: 'currency' },
            { key: 'totalCotisationsPatronales', label: 'Cotisations Patronales', type: 'currency' },
            { key: 'totalCotisationsSalariales', label: 'Cotisations Salariales', type: 'currency' }
        ];

        const differences = [];

        fields.forEach(field => {
            const val1 = social1[field.key];
            const val2 = social2[field.key];

            if (val1 !== val2) {
                const variation = this.calculateVariation(val1, val2);
                differences.push({
                    field: field.label,
                    key: field.key,
                    type: field.type,
                    exercice1: val1,
                    exercice2: val2,
                    variation: variation
                });
            }
        });

        return {
            differences: differences,
            total: differences.length
        };
    }

    /**
     * Comparer les données fiscales
     */
    compareFiscal(fiscal1, fiscal2) {
        const fields = [
            { key: 'regimeFiscal', label: 'Régime Fiscal', type: 'text' },
            { key: 'typeImpot', label: 'Type d\'Impôt', type: 'text' },
            { key: 'categorieRevenu', label: 'Catégorie de Revenu', type: 'text' },
            { key: 'regimeTVA', label: 'Régime TVA', type: 'text' }
        ];

        const differences = [];

        fields.forEach(field => {
            const val1 = fiscal1[field.key];
            const val2 = fiscal2[field.key];

            if (val1 !== val2) {
                differences.push({
                    field: field.label,
                    key: field.key,
                    type: field.type,
                    exercice1: val1 || '-',
                    exercice2: val2 || '-',
                    variation: null
                });
            }
        });

        return {
            differences: differences,
            total: differences.length
        };
    }

    /**
     * Comparer les associés
     */
    compareAssocies(associes1, associes2) {
        const count1 = associes1.length;
        const count2 = associes2.length;

        const variation = this.calculateVariation(count1, count2);

        // Comparer les associés individuels (par nom/prénom)
        const associes1Map = new Map();
        associes1.forEach(a => {
            const key = `${a.nom || ''}_${a.prenom || ''}`.toLowerCase();
            if (key !== '_') {
                associes1Map.set(key, a);
            }
        });

        const associes2Map = new Map();
        associes2.forEach(a => {
            const key = `${a.nom || ''}_${a.prenom || ''}`.toLowerCase();
            if (key !== '_') {
                associes2Map.set(key, a);
            }
        });

        const added = [];
        const removed = [];
        const modified = [];

        // Trouver les ajoutés
        associes2Map.forEach((associe2, key) => {
            if (!associes1Map.has(key)) {
                added.push(associe2);
            } else {
                // Vérifier les modifications
                const associe1 = associes1Map.get(key);
                if (associe1.nombreParts !== associe2.nombreParts || 
                    associe1.montantParts !== associe2.montantParts) {
                    modified.push({
                        associe: associe2,
                        oldParts: associe1.nombreParts,
                        newParts: associe2.nombreParts,
                        oldMontant: associe1.montantParts,
                        newMontant: associe2.montantParts
                    });
                }
            }
        });

        // Trouver les supprimés
        associes1Map.forEach((associe1, key) => {
            if (!associes2Map.has(key)) {
                removed.push(associe1);
            }
        });

        return {
            count1: count1,
            count2: count2,
            variation: variation,
            added: added,
            removed: removed,
            modified: modified,
            total: added.length + removed.length + modified.length
        };
    }

    /**
     * Générer le HTML de la vue Comparaison
     */
    generateComparisonViewHTML() {
        const exercices = this.getExercices();
        const exercicesSorted = [...exercices].sort((a, b) => {
            const dateA = new Date(a.dateFin);
            const dateB = new Date(b.dateFin);
            return dateB - dateA; // Plus récent en premier
        });

        // Trouver l'exercice actif et son précédent
        const admin = this.getCurrentAdmin();
        const exerciceActif = admin && admin.societe ? admin.societe.getExerciceActif() : null;
        const exercicePrecedent = exerciceActif ? this.findPreviousExercice(exerciceActif.id, exercicesSorted) : null;

        return `
            <!-- En-tête -->
            <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); padding: 24px; border-radius: 16px; margin-bottom: 32px; border: 2px solid rgba(99, 102, 241, 0.2);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h3 style="margin: 0 0 8px 0; font-size: 24px; font-weight: 700; color: var(--primary-color);">
                            📊 Comparaison d'Exercices
                        </h3>
                        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">
                            Comparez deux exercices pour identifier les évolutions et différences
                        </p>
                    </div>
                </div>
            </div>

            <!-- Sélection des exercices -->
            <div class="card" style="margin-bottom: 32px; border-top: 4px solid var(--primary-color);">
                <div class="card-body" style="padding: 24px;">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 20px;">
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                📊 Exercice 1 (Référence)
                            </label>
                            <select id="exerciceN" class="form-input" onchange="exerciseComparison.updateComparison()" style="width: 100%;">
                                <option value="">Sélectionner un exercice</option>
                                ${exercicesSorted.map(ex => `
                                    <option value="${ex.id}" ${exercicePrecedent && ex.id === exercicePrecedent.id ? 'selected' : ''}>
                                        ${ex.codeExercice || 'N/A'} 
                                        (${new Date(ex.dateDebut).toLocaleDateString('fr-FR')} - ${new Date(ex.dateFin).toLocaleDateString('fr-FR')})
                                        ${ex.statut === 'cloture' ? ' [Clôturé]' : ' [Actif]'}
                                    </option>
                                `).join('')}
                            </select>
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                📊 Exercice 2 (Comparaison)
                            </label>
                            <select id="exerciceN1" class="form-input" onchange="exerciseComparison.updateComparison()" style="width: 100%;">
                                <option value="">Sélectionner un exercice</option>
                                ${exercicesSorted.map(ex => `
                                    <option value="${ex.id}" ${exerciceActif && ex.id === exerciceActif.id ? 'selected' : ''}>
                                        ${ex.codeExercice || 'N/A'} 
                                        (${new Date(ex.dateDebut).toLocaleDateString('fr-FR')} - ${new Date(ex.dateFin).toLocaleDateString('fr-FR')})
                                        ${ex.statut === 'cloture' ? ' [Clôturé]' : ' [Actif]'}
                                    </option>
                                `).join('')}
                            </select>
                        </div>
                    </div>
                    <div style="margin-top: 16px; display: flex; gap: 12px; flex-wrap: wrap;">
                        ${exercicePrecedent ? `
                            <button class="btn btn-primary" onclick="exerciseComparison.autoSelectN1()" style="display: flex; align-items: center; gap: 8px;">
                                <span>⚡</span>
                                <span>Sélectionner N-1 automatiquement</span>
                            </button>
                        ` : ''}
                        <button class="btn btn-outline" onclick="exerciseComparison.swapExercices()" style="display: flex; align-items: center; gap: 8px;">
                            <span>🔄</span>
                            <span>Inverser les exercices</span>
                        </button>
                        ${exerciceActif && exercicesSorted.length > 1 ? `
                            <button class="btn btn-outline" onclick="exerciseComparison.selectActiveAndPrevious()" style="display: flex; align-items: center; gap: 8px;">
                                <span>📊</span>
                                <span>Actif vs Précédent</span>
                            </button>
                        ` : ''}
                    </div>
                    ${!exercicePrecedent && exercicesSorted.length >= 2 ? `
                        <div style="margin-top: 16px; padding: 12px; background: linear-gradient(135deg, rgba(59, 130, 246, 0.05) 0%, rgba(99, 102, 246, 0.05) 100%); border-radius: 8px; border-left: 4px solid #3b82f6;">
                            <div style="display: flex; align-items: start; gap: 12px;">
                                <span style="font-size: 20px;">💡</span>
                                <div>
                                    <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 4px;">Astuce</div>
                                    <div style="font-size: 13px; color: var(--text-secondary); line-height: 1.5;">
                                        Vous pouvez comparer n'importe quels exercices, pas seulement N vs N-1. 
                                        Sélectionnez deux exercices dans les listes ci-dessus pour voir leurs différences.
                                    </div>
                                </div>
                            </div>
                        </div>
                    ` : ''}
                </div>
            </div>

            ${this.generateDataManagementPanelHTML()}

            <!-- Résultats de la comparaison -->
            <div id="comparisonResults" style="display: none;">
                <!-- Rempli dynamiquement -->
            </div>

            <!-- Message si aucun exercice -->
            ${exercices.length < 2 ? `
                <div class="card">
                    <div class="card-body" style="text-align: center; padding: 60px 20px;">
                        <div style="font-size: 64px; margin-bottom: 20px;">📊</div>
                        <h3 style="color: var(--text-primary); margin-bottom: 12px;">Pas assez d'exercices</h3>
                        <p style="color: var(--text-secondary); margin-bottom: 20px;">
                            Vous devez avoir au moins 2 exercices pour effectuer une comparaison.
                        </p>
                        <button class="btn btn-primary" onclick="showView('exercices')">
                            📊 Gérer les exercices
                        </button>
                    </div>
                </div>
            ` : exercices.length === 1 ? `
                <div class="card" style="border-top: 4px solid #f59e0b;">
                    <div class="card-body" style="text-align: center; padding: 40px 20px;">
                        <div style="font-size: 48px; margin-bottom: 16px;">⚠️</div>
                        <h3 style="color: var(--text-primary); margin-bottom: 12px;">Un seul exercice disponible</h3>
                        <p style="color: var(--text-secondary); margin-bottom: 20px;">
                            Vous avez actuellement ${exercices.length} exercice. Créez un deuxième exercice pour pouvoir effectuer des comparaisons.
                        </p>
                        <button class="btn btn-primary" onclick="showView('exercices')">
                            📊 Créer un exercice
                        </button>
                    </div>
                </div>
            ` : ''}
        `;
    }

    getSocieteLabel(societe) {
        if (!societe) return 'Société';
        if (societe.raisonSociale && String(societe.raisonSociale).trim()) return String(societe.raisonSociale).trim();
        if (societe.siret) return 'Société ' + String(societe.siret);
        return 'Société';
    }

    formatExerciceLabel(ex) {
        if (!ex) return 'Exercice';
        const code = ex.codeExercice || ex.id || 'N/A';
        const debut = ex.dateDebut ? new Date(ex.dateDebut).toLocaleDateString('fr-FR') : '-';
        const fin = ex.dateFin ? new Date(ex.dateFin).toLocaleDateString('fr-FR') : '-';
        return `${code} (${debut} - ${fin})`;
    }

    buildExerciceOptionsHtml(exercices, selectedId) {
        const sorted = [...(exercices || [])].sort((a, b) => new Date(b.dateFin) - new Date(a.dateFin));
        return sorted.map(ex => {
            const selected = selectedId && ex.id === selectedId ? 'selected' : '';
            return `<option value="${ex.id}" ${selected}>${this.formatExerciceLabel(ex)}</option>`;
        }).join('');
    }

    generateDataManagementPanelHTML() {
        const societes = this.getSocietes();
        const admin = this.getCurrentAdmin();
        const currentSocCode = admin && admin.societe ? admin.societe.codeInterne : (societes[0] && societes[0].codeInterne);
        const societeOptions = societes.map(s => {
            const selected = currentSocCode && s.codeInterne === currentSocCode ? 'selected' : '';
            return `<option value="${s.codeInterne}" ${selected}>${this.getSocieteLabel(s)}</option>`;
        }).join('');

        const sourceExercices = this.getExercicesForSociete(currentSocCode);
        const targetExercices = this.getExercicesForSociete(currentSocCode);
        const sourceOptions = this.buildExerciceOptionsHtml(sourceExercices, sourceExercices[0] && sourceExercices[0].id);
        const targetOptions = this.buildExerciceOptionsHtml(targetExercices, targetExercices[1] ? targetExercices[1].id : (targetExercices[0] && targetExercices[0].id));

        return `
            <div class="card" style="margin-bottom: 24px; border-top: 4px solid #8b5cf6;">
                <div class="card-header" style="background: linear-gradient(135deg, rgba(139, 92, 246, 0.07) 0%, rgba(99, 102, 241, 0.07) 100%);">
                    <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                        <span style="font-size: 30px;">🛠️</span>
                        <span>Gestion des données d'exercice</span>
                    </h4>
                    <p style="margin: 8px 0 0; font-size: 13px; color: var(--text-secondary);">
                        Copiez, dupliquez ou supprimez des données entre exercices et entre sociétés.
                    </p>
                </div>
                <div class="card-body" style="padding: 24px;">
                    <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; margin-bottom:14px; padding:10px 12px; border:1px solid var(--border-color); border-radius:10px; background:#f8fafc;">
                        <div>
                            <div style="font-size:12px; color:var(--text-secondary); margin-bottom:6px;">Sauvegarde préalable (dossier RESTAURATION)</div>
                            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                                <strong style="font-size:13px; color:var(--text-primary);">RESTAURATION connecté :</strong>
                                <span id="cmpBackupStatus" style="display:inline-flex; align-items:center; padding:2px 8px; border-radius:999px; border:1px solid #fecaca; background:#fee2e2; color:#991b1b; font-size:12px; font-weight:700;">NON</span>
                            </div>
                            <div id="cmpBackupStatusDetails" style="font-size:12px; color:var(--text-secondary); margin-top:6px;">Aucun dossier RESTAURATION connecté pour les pré-sauvegardes.</div>
                        </div>
                        <button type="button" class="btn btn-outline btn-sm" onclick="exerciseComparison.reconnectRestaurationFolder()">🔌 Reconnecter RESTAURATION</button>
                    </div>
                    <div style="display:grid; grid-template-columns: repeat(auto-fit,minmax(260px,1fr)); gap: 14px; margin-bottom: 16px;">
                        <div>
                            <label style="display:block; margin-bottom:6px; font-weight:600; font-size:12px; color:var(--text-secondary);">Société source</label>
                            <select id="cmpSourceSociete" class="form-input" onchange="exerciseComparison.refreshDataManagementExercices('source')">${societeOptions}</select>
                        </div>
                        <div>
                            <label style="display:block; margin-bottom:6px; font-weight:600; font-size:12px; color:var(--text-secondary);">Exercice source</label>
                            <select id="cmpSourceExercice" class="form-input">${sourceOptions}</select>
                        </div>
                        <div>
                            <label style="display:block; margin-bottom:6px; font-weight:600; font-size:12px; color:var(--text-secondary);">Société cible</label>
                            <select id="cmpTargetSociete" class="form-input" onchange="exerciseComparison.refreshDataManagementExercices('target')">${societeOptions}</select>
                        </div>
                        <div>
                            <label style="display:block; margin-bottom:6px; font-weight:600; font-size:12px; color:var(--text-secondary);">Exercice cible</label>
                            <select id="cmpTargetExercice" class="form-input">${targetOptions}</select>
                        </div>
                    </div>
                    <div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:16px;">
                        <button type="button" class="btn btn-primary" onclick="exerciseComparison.copyDataToTarget()">📋 Copier vers la cible</button>
                        <button type="button" class="btn btn-outline" onclick="exerciseComparison.duplicateExerciceToSociete()">📌 Dupliquer l'exercice source</button>
                        <button type="button" class="btn btn-outline" style="border-color:#ef4444;color:#ef4444;" onclick="exerciseComparison.clearTargetExerciceData()">🗑️ Vider les données de la cible</button>
                    </div>
                    <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:10px; flex-wrap:wrap;">
                        <strong style="font-size:14px; color:var(--text-primary);">🧾 Journal des opérations</strong>
                        <button type="button" class="btn btn-outline btn-sm" onclick="exerciseComparison.clearOperationLogs()">Vider l'historique</button>
                    </div>
                    <div id="cmpOperationLogContainer">
                        ${this.renderOperationLogHTML()}
                    </div>
                </div>
            </div>
        `;
    }

    refreshDataManagementExercices(which) {
        const socSelect = document.getElementById(which === 'source' ? 'cmpSourceSociete' : 'cmpTargetSociete');
        const exSelect = document.getElementById(which === 'source' ? 'cmpSourceExercice' : 'cmpTargetExercice');
        if (!socSelect || !exSelect) return;
        const exercices = this.getExercicesForSociete(socSelect.value);
        exSelect.innerHTML = this.buildExerciceOptionsHtml(exercices, exercices[0] && exercices[0].id);
    }

    copySectionsData(sourceExercice, targetExercice) {
        if (!sourceExercice || !targetExercice) return false;
        if (typeof Juridique !== 'undefined' && Juridique.fromJSON) {
            targetExercice.juridique = Juridique.fromJSON(sourceExercice.juridique && sourceExercice.juridique.toJSON ? sourceExercice.juridique.toJSON() : sourceExercice.juridique || {});
        } else {
            targetExercice.juridique = JSON.parse(JSON.stringify(sourceExercice.juridique || {}));
        }
        if (typeof Social !== 'undefined' && Social.fromJSON) {
            targetExercice.social = Social.fromJSON(sourceExercice.social && sourceExercice.social.toJSON ? sourceExercice.social.toJSON() : sourceExercice.social || {});
        } else {
            targetExercice.social = JSON.parse(JSON.stringify(sourceExercice.social || {}));
        }
        if (typeof Fiscal !== 'undefined' && Fiscal.fromJSON) {
            targetExercice.fiscal = Fiscal.fromJSON(sourceExercice.fiscal && sourceExercice.fiscal.toJSON ? sourceExercice.fiscal.toJSON() : sourceExercice.fiscal || {});
        } else {
            targetExercice.fiscal = JSON.parse(JSON.stringify(sourceExercice.fiscal || {}));
        }
        return true;
    }

    persistChanges() {
        if (typeof dataManager !== 'undefined' && dataManager.saveToLocalStorage) dataManager.saveToLocalStorage();
        if (typeof updateSocieteNavigatorBar === 'function') updateSocieteNavigatorBar();
        if (typeof updateExerciceNavigatorBar === 'function') {
            updateExerciceNavigatorBar(typeof getCurrentViewName === 'function' ? getCurrentViewName() : '');
        }
    }

    async copyDataToTarget() {
        const sourceSocCode = (document.getElementById('cmpSourceSociete') || {}).value;
        const sourceExId = (document.getElementById('cmpSourceExercice') || {}).value;
        const targetSocCode = (document.getElementById('cmpTargetSociete') || {}).value;
        const targetExId = (document.getElementById('cmpTargetExercice') || {}).value;

        const sourceSoc = this.findSocieteByCode(sourceSocCode);
        const targetSoc = this.findSocieteByCode(targetSocCode);
        if (!sourceSoc || !targetSoc || !sourceExId || !targetExId) {
            return alert('Sélectionnez une société et un exercice source/cible.');
        }

        const sourceEx = (sourceSoc.exercices || []).find(ex => ex.id === sourceExId);
        const targetEx = (targetSoc.exercices || []).find(ex => ex.id === targetExId);
        if (!sourceEx || !targetEx) return alert('Exercice source ou cible introuvable.');
        if (sourceSocCode === targetSocCode && sourceExId === targetExId) {
            return alert('Copie impossible : la source et la cible sont identiques.');
        }

        const backupOk = await this.ensurePreOperationBackup('copie_donnees');
        if (!backupOk) return;

        const ok = confirm(`Copier les données de "${this.formatExerciceLabel(sourceEx)}" vers "${this.formatExerciceLabel(targetEx)}" ?`);
        if (!ok) return;

        this.copySectionsData(sourceEx, targetEx);
        this.persistChanges();
        this.addOperationLogEntry({
            action: 'Copie de données',
            sourceSociete: this.getSocieteLabel(sourceSoc),
            sourceExercice: this.formatExerciceLabel(sourceEx),
            targetSociete: this.getSocieteLabel(targetSoc),
            targetExercice: this.formatExerciceLabel(targetEx),
            details: 'Sections copiées : Juridique, Social, Fiscal'
        });
        if (typeof showNotification === 'function') showNotification('Données copiées avec succès.', 'success');
        this.updateComparison();
    }

    generateUniqueExerciceCode(baseCode, targetSociete) {
        const existing = new Set((targetSociete && targetSociete.exercices || []).map(ex => ex && ex.codeExercice).filter(Boolean));
        let code = baseCode || 'EX';
        if (!existing.has(code)) return code;
        let i = 1;
        while (existing.has(`${code}_COPIE${i}`)) i++;
        return `${code}_COPIE${i}`;
    }

    async duplicateExerciceToSociete() {
        const sourceSocCode = (document.getElementById('cmpSourceSociete') || {}).value;
        const sourceExId = (document.getElementById('cmpSourceExercice') || {}).value;
        const targetSocCode = (document.getElementById('cmpTargetSociete') || {}).value;

        const sourceSoc = this.findSocieteByCode(sourceSocCode);
        const targetSoc = this.findSocieteByCode(targetSocCode);
        if (!sourceSoc || !targetSoc || !sourceExId) return alert('Sélectionnez une source et une société cible.');

        const sourceEx = (sourceSoc.exercices || []).find(ex => ex.id === sourceExId);
        if (!sourceEx) return alert('Exercice source introuvable.');
        if (typeof Exercice === 'undefined') return alert('Classe Exercice non disponible.');

        const backupOk = await this.ensurePreOperationBackup('duplication_exercice');
        if (!backupOk) return;

        const ok = confirm(`Dupliquer l'exercice "${this.formatExerciceLabel(sourceEx)}" vers la société "${this.getSocieteLabel(targetSoc)}" ?`);
        if (!ok) return;

        const clone = new Exercice(sourceEx.dateDebut, sourceEx.dateFin);
        clone.codeExercice = this.generateUniqueExerciceCode(sourceEx.codeExercice || clone.codeExercice, targetSoc);
        clone.statut = sourceEx.statut || 'ouvert';
        this.copySectionsData(sourceEx, clone);

        if (typeof targetSoc.ajouterExercice === 'function') targetSoc.ajouterExercice(clone);
        else {
            targetSoc.exercices = targetSoc.exercices || [];
            targetSoc.exercices.push(clone);
        }

        this.persistChanges();
        this.addOperationLogEntry({
            action: 'Duplication d’exercice',
            sourceSociete: this.getSocieteLabel(sourceSoc),
            sourceExercice: this.formatExerciceLabel(sourceEx),
            targetSociete: this.getSocieteLabel(targetSoc),
            targetExercice: this.formatExerciceLabel(clone),
            details: `Nouveau code exercice : ${clone.codeExercice}`
        });
        this.refreshDataManagementExercices('target');
        const targetExerciceSelect = document.getElementById('cmpTargetExercice');
        if (targetExerciceSelect) targetExerciceSelect.value = clone.id;
        if (typeof showNotification === 'function') showNotification(`Exercice dupliqué : ${clone.codeExercice}`, 'success');
    }

    async clearTargetExerciceData() {
        const targetSocCode = (document.getElementById('cmpTargetSociete') || {}).value;
        const targetExId = (document.getElementById('cmpTargetExercice') || {}).value;
        const targetSoc = this.findSocieteByCode(targetSocCode);
        if (!targetSoc || !targetExId) return alert('Sélectionnez un exercice cible.');
        const targetEx = (targetSoc.exercices || []).find(ex => ex.id === targetExId);
        if (!targetEx) return alert('Exercice cible introuvable.');

        const backupOk = await this.ensurePreOperationBackup('suppression_donnees_cible');
        if (!backupOk) return;

        const ok = confirm(`Supprimer les données juridique/social/fiscal de "${this.formatExerciceLabel(targetEx)}" ?`);
        if (!ok) return;

        if (typeof Exercice !== 'undefined') {
            const empty = new Exercice(targetEx.dateDebut, targetEx.dateFin);
            targetEx.juridique = empty.juridique;
            targetEx.social = empty.social;
            targetEx.fiscal = empty.fiscal;
        } else {
            targetEx.juridique = {};
            targetEx.social = {};
            targetEx.fiscal = {};
        }

        this.persistChanges();
        this.addOperationLogEntry({
            action: 'Suppression des données cible',
            targetSociete: this.getSocieteLabel(targetSoc),
            targetExercice: this.formatExerciceLabel(targetEx),
            details: 'Sections réinitialisées : Juridique, Social, Fiscal'
        });
        if (typeof showNotification === 'function') showNotification('Données de la cible supprimées.', 'success');
        this.updateComparison();
    }

    /**
     * Trouver l'exercice précédent
     */
    findPreviousExercice(exerciceId, exercicesSorted) {
        const exercice = exercicesSorted.find(e => e.id === exerciceId);
        if (!exercice) return null;

        const exerciceDate = new Date(exercice.dateFin);
        
        // Trouver l'exercice avec la date de fin la plus proche mais antérieure
        const previous = exercicesSorted
            .filter(e => e.id !== exerciceId)
            .filter(e => new Date(e.dateFin) < exerciceDate)
            .sort((a, b) => {
                const dateA = new Date(a.dateFin);
                const dateB = new Date(b.dateFin);
                return dateB - dateA; // Plus récent en premier
            })[0];

        return previous || null;
    }

    /**
     * Sélectionner automatiquement N-1
     */
    autoSelectN1() {
        const exerciceNSelect = document.getElementById('exerciceN');
        const exerciceN1Select = document.getElementById('exerciceN1');

        if (!exerciceNSelect || !exerciceN1Select) return;

        const selectedN = exerciceN1Select.value; // L'exercice 2 (plus récent)
        if (!selectedN) {
            // Si aucun exercice 2 sélectionné, utiliser l'exercice actif
            const admin = this.getCurrentAdmin();
            const exerciceActif = admin && admin.societe ? admin.societe.getExerciceActif() : null;
            
            if (exerciceActif) {
                exerciceN1Select.value = exerciceActif.id;
                const exercices = this.getExercices();
                const exercicesSorted = [...exercices].sort((a, b) => {
                    const dateA = new Date(a.dateFin);
                    const dateB = new Date(b.dateFin);
                    return dateB - dateA;
                });
                const previous = this.findPreviousExercice(exerciceActif.id, exercicesSorted);
                if (previous) {
                    exerciceNSelect.value = previous.id;
                }
            } else {
                alert('Veuillez d\'abord sélectionner l\'exercice 2 (Comparaison)');
                return;
            }
        } else {
            const exercices = this.getExercices();
            const exercicesSorted = [...exercices].sort((a, b) => {
                const dateA = new Date(a.dateFin);
                const dateB = new Date(b.dateFin);
                return dateB - dateA;
            });
            const previous = this.findPreviousExercice(selectedN, exercicesSorted);
            
            if (previous) {
                exerciceNSelect.value = previous.id;
            } else {
                alert('Aucun exercice précédent trouvé pour cet exercice');
                return;
            }
        }

        this.updateComparison();
    }

    /**
     * Inverser les exercices
     */
    swapExercices() {
        const exerciceNSelect = document.getElementById('exerciceN');
        const exerciceN1Select = document.getElementById('exerciceN1');

        if (!exerciceNSelect || !exerciceN1Select) return;

        const val1 = exerciceNSelect.value;
        const val2 = exerciceN1Select.value;

        exerciceNSelect.value = val2;
        exerciceN1Select.value = val1;

        this.updateComparison();
    }

    /**
     * Sélectionner l'exercice actif et son précédent
     */
    selectActiveAndPrevious() {
        const exerciceNSelect = document.getElementById('exerciceN');
        const exerciceN1Select = document.getElementById('exerciceN1');

        if (!exerciceNSelect || !exerciceN1Select) return;

        const admin = this.getCurrentAdmin();
        const exerciceActif = admin && admin.societe ? admin.societe.getExerciceActif() : null;

        if (!exerciceActif) {
            alert('Aucun exercice actif trouvé');
            return;
        }

        const exercices = this.getExercices();
        const exercicesSorted = [...exercices].sort((a, b) => {
            const dateA = new Date(a.dateFin);
            const dateB = new Date(b.dateFin);
            return dateB - dateA;
        });

        const previous = this.findPreviousExercice(exerciceActif.id, exercicesSorted);

        exerciceN1Select.value = exerciceActif.id;

        if (previous) {
            exerciceNSelect.value = previous.id;
        } else {
            exerciceNSelect.value = '';
            alert('Aucun exercice précédent trouvé pour l\'exercice actif');
        }

        this.updateComparison();
    }

    /**
     * Mettre à jour la comparaison
     */
    updateComparison() {
        const exerciceNSelect = document.getElementById('exerciceN');
        const exerciceN1Select = document.getElementById('exerciceN1');
        const resultsDiv = document.getElementById('comparisonResults');

        if (!exerciceNSelect || !exerciceN1Select || !resultsDiv) return;

        const exerciceNId = exerciceNSelect.value;
        const exerciceN1Id = exerciceN1Select.value;

        if (!exerciceNId || !exerciceN1Id) {
            resultsDiv.style.display = 'none';
            return;
        }

        const exercices = this.getExercices();
        const exerciceN = exercices.find(e => e.id === exerciceNId);
        const exerciceN1 = exercices.find(e => e.id === exerciceN1Id);

        if (!exerciceN || !exerciceN1) {
            resultsDiv.style.display = 'none';
            return;
        }

        const comparison = this.compareExercices(exerciceN1, exerciceN); // N-1 vs N

        if (!comparison) {
            resultsDiv.style.display = 'none';
            return;
        }

        resultsDiv.innerHTML = this.generateComparisonResults(comparison);
        resultsDiv.style.display = 'block';
    }

    /**
     * Générer les résultats de la comparaison
     */
    generateComparisonResults(comparison) {
        const totalDifferences = 
            comparison.juridique.total +
            comparison.social.total +
            comparison.fiscal.total +
            (comparison.associes.total > 0 ? 1 : 0);

        // Déterminer quel exercice est le plus récent
        const date1 = new Date(comparison.exercice1.dateFin);
        const date2 = new Date(comparison.exercice2.dateFin);
        const exercice1IsNewer = date1 > date2;

        return `
            <!-- Résumé -->
            <div class="card" style="margin-bottom: 24px; border-top: 4px solid #3b82f6;">
                <div class="card-body" style="padding: 24px;">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px;">
                        <div>
                            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
                                Exercice 1 ${exercice1IsNewer ? '(Plus récent)' : '(Plus ancien)'}
                            </div>
                            <div style="font-size: 20px; font-weight: 700; color: var(--text-primary);">${comparison.exercice1.code}</div>
                            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
                                ${new Date(comparison.exercice1.dateDebut).toLocaleDateString('fr-FR')} - ${new Date(comparison.exercice1.dateFin).toLocaleDateString('fr-FR')}
                            </div>
                            ${comparison.exercice1.statut === 'cloture' ? `
                                <div style="margin-top: 8px;">
                                    <span style="padding: 4px 8px; background: #fef3c7; color: #d97706; border-radius: 6px; font-size: 11px; font-weight: 600;">Clôturé</span>
                                </div>
                            ` : `
                                <div style="margin-top: 8px;">
                                    <span style="padding: 4px 8px; background: #d1fae5; color: #059669; border-radius: 6px; font-size: 11px; font-weight: 600;">Actif</span>
                                </div>
                            `}
                        </div>
                        <div style="text-align: center; display: flex; align-items: center; justify-content: center;">
                            <div style="font-size: 32px; color: var(--primary-color);">→</div>
                        </div>
                        <div>
                            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">
                                Exercice 2 ${!exercice1IsNewer ? '(Plus récent)' : '(Plus ancien)'}
                            </div>
                            <div style="font-size: 20px; font-weight: 700; color: var(--text-primary);">${comparison.exercice2.code}</div>
                            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
                                ${new Date(comparison.exercice2.dateDebut).toLocaleDateString('fr-FR')} - ${new Date(comparison.exercice2.dateFin).toLocaleDateString('fr-FR')}
                            </div>
                            ${comparison.exercice2.statut === 'cloture' ? `
                                <div style="margin-top: 8px;">
                                    <span style="padding: 4px 8px; background: #fef3c7; color: #d97706; border-radius: 6px; font-size: 11px; font-weight: 600;">Clôturé</span>
                                </div>
                            ` : `
                                <div style="margin-top: 8px;">
                                    <span style="padding: 4px 8px; background: #d1fae5; color: #059669; border-radius: 6px; font-size: 11px; font-weight: 600;">Actif</span>
                                </div>
                            `}
                        </div>
                        <div>
                            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Différences</div>
                            <div style="font-size: 32px; font-weight: 700; color: #f59e0b;">${totalDifferences}</div>
                            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">champ(s) modifié(s)</div>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Comparaison Juridique -->
            ${comparison.juridique.total > 0 ? `
                <div class="card" style="margin-bottom: 24px; border-top: 4px solid #6366f1;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.05) 0%, rgba(139, 92, 246, 0.05) 100%);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                            <span style="font-size: 32px;">⚖️</span>
                            <span>Informations Juridiques (${comparison.juridique.total} différence(s))</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        ${this.generateDifferencesTable(comparison.juridique.differences)}
                    </div>
                </div>
            ` : ''}

            <!-- Comparaison Social -->
            ${comparison.social.total > 0 ? `
                <div class="card" style="margin-bottom: 24px; border-top: 4px solid #10b981;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(5, 150, 105, 0.05) 100%);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                            <span style="font-size: 32px;">👷</span>
                            <span>Informations Sociales (${comparison.social.total} différence(s))</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        ${this.generateDifferencesTable(comparison.social.differences)}
                    </div>
                </div>
            ` : ''}

            <!-- Comparaison Fiscal -->
            ${comparison.fiscal.total > 0 ? `
                <div class="card" style="margin-bottom: 24px; border-top: 4px solid #f59e0b;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, rgba(217, 119, 6, 0.05) 100%);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                            <span style="font-size: 32px;">💰</span>
                            <span>Informations Fiscales (${comparison.fiscal.total} différence(s))</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        ${this.generateDifferencesTable(comparison.fiscal.differences)}
                    </div>
                </div>
            ` : ''}

            <!-- Comparaison Associés -->
            ${comparison.associes.total > 0 ? `
                <div class="card" style="margin-bottom: 24px; border-top: 4px solid #8b5cf6;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(139, 92, 246, 0.05) 0%, rgba(124, 58, 237, 0.05) 100%);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                            <span style="font-size: 32px;">👥</span>
                            <span>Associés</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 24px;">
                        ${this.generateAssociesComparison(comparison.associes)}
                    </div>
                </div>
            ` : ''}

            <!-- Message si aucune différence -->
            ${totalDifferences === 0 ? `
                <div class="card" style="border-top: 4px solid #10b981;">
                    <div class="card-body" style="text-align: center; padding: 40px 20px;">
                        <div style="font-size: 48px; margin-bottom: 16px;">✅</div>
                        <h3 style="color: var(--text-primary); margin-bottom: 8px;">Aucune différence</h3>
                        <p style="color: var(--text-secondary);">
                            Les deux exercices sont identiques sur les champs comparés.
                        </p>
                    </div>
                </div>
            ` : ''}
        `;
    }

    /**
     * Générer un tableau de différences
     */
    generateDifferencesTable(differences) {
        if (differences.length === 0) {
            return '<p style="color: var(--text-secondary);">Aucune différence</p>';
        }

        return `
            <div style="overflow-x: auto;">
                <table style="width: 100%; border-collapse: collapse; min-width: 600px;">
                    <thead>
                        <tr style="background: var(--bg-light); border-bottom: 2px solid var(--border-color);">
                            <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 13px; color: var(--text-primary);">Champ</th>
                            <th style="padding: 12px; text-align: right; font-weight: 600; font-size: 13px; color: var(--text-primary);">N-1</th>
                            <th style="padding: 12px; text-align: right; font-weight: 600; font-size: 13px; color: var(--text-primary);">N</th>
                            <th style="padding: 12px; text-align: center; font-weight: 600; font-size: 13px; color: var(--text-primary);">Variation</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${differences.map(diff => {
                            const val1 = diff.type === 'currency' ? this.formatCurrency(diff.exercice1) : 
                                        diff.type === 'number' ? this.formatNumber(diff.exercice1) : 
                                        diff.exercice1 || '-';
                            const val2 = diff.type === 'currency' ? this.formatCurrency(diff.exercice2) : 
                                        diff.type === 'number' ? this.formatNumber(diff.exercice2) : 
                                        diff.exercice2 || '-';
                            
                            let variationHtml = '-';
                            let variationColor = 'var(--text-secondary)';
                            
                            if (diff.variation) {
                                if (diff.variation.isNew) {
                                    variationHtml = '<span style="color: #10b981; font-weight: 600;">Nouveau</span>';
                                    variationColor = '#10b981';
                                } else if (diff.variation.isDeleted) {
                                    variationHtml = '<span style="color: #ef4444; font-weight: 600;">Supprimé</span>';
                                    variationColor = '#ef4444';
                                } else {
                                    variationColor = diff.variation.isIncrease ? '#10b981' : 
                                                    diff.variation.isDecrease ? '#ef4444' : 
                                                    'var(--text-secondary)';
                                    variationHtml = `<span style="color: ${variationColor}; font-weight: 600;">${diff.variation.label}</span>`;
                                }
                            }

                            return `
                                <tr style="border-bottom: 1px solid var(--border-color); transition: background 0.2s ease;" onmouseover="this.style.background='var(--bg-light)'" onmouseout="this.style.background='transparent'">
                                    <td style="padding: 12px; font-weight: 600; color: var(--text-primary);">${diff.field}</td>
                                    <td style="padding: 12px; text-align: right; color: var(--text-secondary);">${val1}</td>
                                    <td style="padding: 12px; text-align: right; color: var(--text-primary); font-weight: 600;">${val2}</td>
                                    <td style="padding: 12px; text-align: center;">${variationHtml}</td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    /**
     * Générer la comparaison des associés
     */
    generateAssociesComparison(associesComparison) {
        let html = `
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 24px;">
                <div style="padding: 16px; background: var(--bg-light); border-radius: 8px;">
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">N-1</div>
                    <div style="font-size: 24px; font-weight: 700; color: var(--text-primary);">${associesComparison.count1}</div>
                    <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">associé(s)</div>
                </div>
                <div style="padding: 16px; background: var(--bg-light); border-radius: 8px;">
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">N</div>
                    <div style="font-size: 24px; font-weight: 700; color: var(--text-primary);">${associesComparison.count2}</div>
                    <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">associé(s)</div>
                </div>
                <div style="padding: 16px; background: var(--bg-light); border-radius: 8px;">
                    <div style="font-size: 11px; color: var(--text-secondary); margin-bottom: 4px;">Variation</div>
                    <div style="font-size: 24px; font-weight: 700; color: ${associesComparison.variation?.isIncrease ? '#10b981' : associesComparison.variation?.isDecrease ? '#ef4444' : 'var(--text-primary)'};">
                        ${associesComparison.variation ? associesComparison.variation.label : '-'}
                    </div>
                </div>
            </div>
        `;

        if (associesComparison.added.length > 0) {
            html += `
                <div style="margin-bottom: 20px;">
                    <h5 style="font-size: 14px; font-weight: 700; color: #10b981; margin-bottom: 12px;">➕ Associés ajoutés (${associesComparison.added.length})</h5>
                    <div style="display: grid; gap: 8px;">
                        ${associesComparison.added.map(a => `
                            <div style="padding: 12px; background: linear-gradient(135deg, rgba(16, 185, 129, 0.05) 0%, rgba(5, 150, 105, 0.05) 100%); border-radius: 8px; border-left: 4px solid #10b981;">
                                <div style="font-weight: 600; color: var(--text-primary);">
                                    ${a.titre || ''} ${a.prenom || ''} ${a.nom || ''}
                                </div>
                                <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
                                    ${a.nombreParts || 0} part(s) • ${this.formatCurrency(a.montantParts || 0)}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        if (associesComparison.removed.length > 0) {
            html += `
                <div style="margin-bottom: 20px;">
                    <h5 style="font-size: 14px; font-weight: 700; color: #ef4444; margin-bottom: 12px;">➖ Associés supprimés (${associesComparison.removed.length})</h5>
                    <div style="display: grid; gap: 8px;">
                        ${associesComparison.removed.map(a => `
                            <div style="padding: 12px; background: linear-gradient(135deg, rgba(239, 68, 68, 0.05) 0%, rgba(220, 38, 38, 0.05) 100%); border-radius: 8px; border-left: 4px solid #ef4444;">
                                <div style="font-weight: 600; color: var(--text-primary);">
                                    ${a.titre || ''} ${a.prenom || ''} ${a.nom || ''}
                                </div>
                                <div style="font-size: 12px; color: var(--text-secondary); margin-top: 4px;">
                                    ${a.nombreParts || 0} part(s) • ${this.formatCurrency(a.montantParts || 0)}
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        if (associesComparison.modified.length > 0) {
            html += `
                <div style="margin-bottom: 20px;">
                    <h5 style="font-size: 14px; font-weight: 700; color: #f59e0b; margin-bottom: 12px;">✏️ Associés modifiés (${associesComparison.modified.length})</h5>
                    <div style="display: grid; gap: 8px;">
                        ${associesComparison.modified.map(m => `
                            <div style="padding: 12px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, rgba(217, 119, 6, 0.05) 100%); border-radius: 8px; border-left: 4px solid #f59e0b;">
                                <div style="font-weight: 600; color: var(--text-primary); margin-bottom: 8px;">
                                    ${m.associe.titre || ''} ${m.associe.prenom || ''} ${m.associe.nom || ''}
                                </div>
                                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 12px;">
                                    <div>
                                        <div style="color: var(--text-secondary);">Parts: ${m.oldParts || 0} → ${m.newParts || 0}</div>
                                        <div style="color: var(--text-secondary);">Montant: ${this.formatCurrency(m.oldMontant || 0)} → ${this.formatCurrency(m.newMontant || 0)}</div>
                                    </div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }

        return html;
    }

    /**
     * Initialiser les événements de la vue
     */
    initComparisonViewEvents() {
        // Événements principaux déjà branchés via onchange/onclick
        this.refreshDataManagementExercices('source');
        this.refreshDataManagementExercices('target');
        this.refreshBackupStatusUI();
        this.refreshOperationLogUI();
        this.updateComparison();
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const exerciseComparison = new ExerciseComparison();
window.exerciseComparison = exerciseComparison;

console.log('✅ ExerciseComparison prêt');

