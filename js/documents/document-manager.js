/**
 * ============================================
 * 📂 DOCUMENT MANAGER - VERSION 2.0.0
 * Gestion complète des documents administratifs
 * ============================================
 */

class DocumentManager {
    constructor() {
        this.version = '2.0.0';
        this.dbName = 'DocumentManagerDB';
        this.dbVersion = 1;
        this.db = null;
        this.init();
        console.log('✅ DocumentManager initialisé');
    }

    /**
     * Initialisation
     */
    async init() {
        await this.initDatabase();
    }

    /**
     * Initialiser IndexedDB
     */
    initDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);

            request.onerror = () => {
                console.error('❌ Erreur ouverture IndexedDB:', request.error);
                reject(request.error);
            };

            request.onsuccess = () => {
                this.db = request.result;
                console.log('✅ IndexedDB initialisé');
                resolve(this.db);
            };

            request.onupgradeneeded = (event) => {
                const db = event.target.result;

                // Store pour les métadonnées des documents
                if (!db.objectStoreNames.contains('documents')) {
                    const objectStore = db.createObjectStore('documents', { keyPath: 'id', autoIncrement: true });
                    objectStore.createIndex('exerciceId', 'exerciceId', { unique: false });
                    objectStore.createIndex('categorie', 'categorie', { unique: false });
                    objectStore.createIndex('dateUpload', 'dateUpload', { unique: false });
                    objectStore.createIndex('tags', 'tags', { unique: false, multiEntry: true });
                }

                // Store pour les fichiers (blobs)
                if (!db.objectStoreNames.contains('files')) {
                    db.createObjectStore('files', { keyPath: 'documentId' });
                }
            };
        });
    }

    /**
     * Obtenir l'ID de l'exercice actif
     */
    getCurrentExerciceId() {
        if (typeof currentAdmin === 'undefined' || !currentAdmin || !currentAdmin.societe) {
            return null;
        }
        const exercice = currentAdmin.societe.getExerciceActif();
        return exercice ? exercice.id : null;
    }

    /**
     * Obtenir tous les exercices
     */
    getExercices() {
        if (typeof currentAdmin === 'undefined' || !currentAdmin || !currentAdmin.societe) {
            return [];
        }
        return currentAdmin.societe.exercices || [];
    }

    /**
     * Catégories de documents disponibles
     */
    getCategories() {
        return [
            { value: 'kbis', label: '📄 Kbis / Extrait RCS', icon: '📄' },
            { value: 'statuts', label: '📋 Statuts de société', icon: '📋' },
            { value: 'pv', label: '📝 PV d\'assemblée', icon: '📝' },
            { value: 'facture', label: '🧾 Factures importantes', icon: '🧾' },
            { value: 'fiscal', label: '💰 Documents fiscaux', icon: '💰' },
            { value: 'social', label: '👷 Documents sociaux', icon: '👷' },
            { value: 'juridique', label: '⚖️ Documents juridiques', icon: '⚖️' },
            { value: 'autre', label: '📁 Autres documents', icon: '📁' }
        ];
    }

    /**
     * Types de fichiers acceptés
     */
    getAcceptedFileTypes() {
        return {
            'image/*': ['.jpg', '.jpeg', '.png', '.gif', '.webp'],
            'application/pdf': ['.pdf'],
            'application/msword': ['.doc', '.docx'],
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx'],
            'application/vnd.ms-excel': ['.xls', '.xlsx'],
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': ['.xlsx']
        };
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
     * Afficher le modal de gestion des documents (pour compatibilité)
     */
    showDocumentModal() {
        // Si on est dans la vue documents, ne rien faire
        const documentsView = document.getElementById('documentsView');
        if (documentsView && !documentsView.classList.contains('hidden')) {
            return;
        }

        const modal = document.getElementById('documentManagerModal');
        if (modal) {
            modal.style.display = 'flex';
            this.loadDocuments();
            return;
        }

        // Créer le modal
        const modalHTML = `
            <div id="documentManagerModal" class="modal" style="display: flex; position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 99998; align-items: center; justify-content: center; padding: 20px; overflow-y: auto;">
                <div class="modal-content" style="max-width: 1200px; width: 95%; max-height: 90vh; overflow-y: auto; margin: auto; background: var(--bg-primary, #fff); border-radius: 12px; box-shadow: 0 24px 48px rgba(0,0,0,0.2);">
                    <div class="modal-header">
                        <h2 style="display: flex; align-items: center; gap: 12px; margin: 0;">
                            <span style="font-size: 28px;">📂</span>
                            <span>Gestionnaire de Documents</span>
                        </h2>
                        <button class="modal-close" onclick="documentManager.closeModal()" style="font-size: 24px; background: none; border: none; cursor: pointer; color: var(--text-primary); padding: 8px;">&times;</button>
                                            <button class="btn btn-secondary" onclick="documentManager.closeModal()" style="margin-left: 12px;">Fermer</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        ${this.generateDocumentManagerHTML()}
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHTML);
        this.initDocumentManagerEvents();
        this.loadDocuments();
    }

    /**
     * Générer le HTML du gestionnaire de documents
     */
    generateDocumentManagerHTML() {
        const exercices = this.getExercices();
        const categories = this.getCategories();

        return `
            <!-- En-tête avec actions principales -->
            <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); padding: 20px; border-radius: 16px; margin-bottom: 24px; border: 2px solid rgba(99, 102, 241, 0.2);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h3 style="margin: 0 0 8px 0; font-size: 20px; font-weight: 700; color: var(--primary-color);">
                            📂 Gestionnaire de Documents
                        </h3>
                        <p style="margin: 0; font-size: 13px; color: var(--text-secondary);">
                            Centralisez et organisez tous vos documents administratifs
                        </p>
                    </div>
                    <button type="button" class="btn btn-primary" data-document-action="show-upload" style="display: flex; align-items: center; gap: 8px; font-weight: 600;">
                        <span>📤</span>
                        <span>Ajouter un document</span>
                    </button>
                </div>
            </div>

            <!-- Statistiques -->
            <div id="documentStats" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 20px; margin-bottom: 32px;">
                <!-- Rempli dynamiquement -->
            </div>

            <!-- Barre de filtres et recherche -->
            <div class="card" style="margin-bottom: 24px; border-top: 4px solid var(--primary-color);">
                <div class="card-body" style="padding: 20px;">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; align-items: end;">
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                🔍 Recherche
                            </label>
                            <input type="text" id="searchDocuments" class="form-input" placeholder="Nom, description, tags..." oninput="documentManager.applyFilters()" style="width: 100%;">
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                📁 Catégorie
                            </label>
                            <select id="filterCategorie" class="form-input" onchange="documentManager.applyFilters()" style="width: 100%;">
                                <option value="">Toutes les catégories</option>
                                ${categories.map(cat => `<option value="${cat.value}">${cat.label}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                📊 Exercice
                            </label>
                            <select id="filterExercice" class="form-input" onchange="documentManager.applyFilters()" style="width: 100%;">
                                <option value="">Tous les exercices</option>
                                ${exercices.map(ex => `<option value="${ex.id}">${ex.codeExercice || 'N/A'}</option>`).join('')}
                            </select>
                        </div>
                        <div style="display: flex; gap: 8px;">
                            <button class="btn btn-outline" id="toggleViewBtn" onclick="documentManager.toggleView()" style="display: flex; align-items: center; gap: 8px; flex: 1;">
                                <span id="viewIcon">🖼️</span>
                                <span id="viewText">Vue liste</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Vue galerie -->
            <div id="documentGalleryView" style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 24px;">
                <!-- Rempli dynamiquement -->
            </div>

            <!-- Vue liste -->
            <div id="documentListView" style="display: none;">
                <div class="card" style="border-top: 4px solid var(--primary-color);">
                    <div class="card-body" style="padding: 0; overflow-x: auto;">
                        <table style="width: 100%; border-collapse: collapse; min-width: 800px;">
                            <thead>
                                <tr style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.05) 0%, rgba(139, 92, 246, 0.05) 100%); border-bottom: 2px solid var(--border-color);">
                                    <th style="padding: 16px; text-align: left; font-weight: 600; color: var(--text-primary); font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">Document</th>
                                    <th style="padding: 16px; text-align: left; font-weight: 600; color: var(--text-primary); font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">Catégorie</th>
                                    <th style="padding: 16px; text-align: left; font-weight: 600; color: var(--text-primary); font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">Exercice</th>
                                    <th style="padding: 16px; text-align: left; font-weight: 600; color: var(--text-primary); font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">Taille</th>
                                    <th style="padding: 16px; text-align: left; font-weight: 600; color: var(--text-primary); font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">Date</th>
                                    <th style="padding: 16px; text-align: center; font-weight: 600; color: var(--text-primary); font-size: 13px; text-transform: uppercase; letter-spacing: 0.5px;">Actions</th>
                                </tr>
                            </thead>
                            <tbody id="documentListBody">
                                <!-- Rempli dynamiquement -->
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>

            <!-- Message si aucun document -->
            <div id="noDocumentsMessage" style="display: none; text-align: center; padding: 80px 20px;">
                <div style="font-size: 80px; margin-bottom: 24px;">📂</div>
                <h3 style="color: var(--text-primary); margin-bottom: 12px; font-size: 24px; font-weight: 700;">Aucun document</h3>
                <p style="color: var(--text-secondary); margin-bottom: 32px; font-size: 15px; max-width: 500px; margin-left: auto; margin-right: auto;">
                    Commencez par ajouter votre premier document pour centraliser tous vos fichiers administratifs
                </p>
                <button type="button" class="btn btn-primary" data-document-action="show-upload" style="display: inline-flex; align-items: center; gap: 8px; font-weight: 600; padding: 12px 24px;">
                    <span>📤</span>
                    <span>Ajouter un document</span>
                </button>
            </div>
        `;
    }

    /**
     * Initialiser les événements du gestionnaire
     */
    initDocumentManagerEvents() {
        // Fermer le modal en cliquant à l'extérieur
        const modal = document.getElementById('documentManagerModal');
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.closeModal();
                }
            });
        }
        // Délégation : bouton "Ajouter un document" (évite les problèmes avec onclick inline)
        if (!this._uploadClickBound) {
            this._uploadClickBound = true;
            document.body.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-document-action="show-upload"]');
                if (btn && typeof this.showUploadModal === 'function') {
                    e.preventDefault();
                    this.showUploadModal();
                }
            });
        }
    }

    /**
     * Fermer le modal
     */
    closeModal() {
        const modal = document.getElementById('documentManagerModal');
        if (modal) {
            modal.style.display = 'none';
        }
    }

    /**
     * Basculer entre vue galerie et liste
     */
    toggleView() {
        const galleryView = document.getElementById('documentGalleryView');
        const listView = document.getElementById('documentListView');
        const viewIcon = document.getElementById('viewIcon');
        const viewText = document.getElementById('viewText');

        if (galleryView && listView) {
            const isGallery = galleryView.style.display !== 'none';
            
            if (isGallery) {
                galleryView.style.display = 'none';
                listView.style.display = 'block';
                viewIcon.textContent = '🖼️';
                viewText.textContent = 'Vue galerie';
            } else {
                galleryView.style.display = 'grid';
                listView.style.display = 'none';
                viewIcon.textContent = '📋';
                viewText.textContent = 'Vue liste';
            }
        }
    }

    /**
     * Afficher le modal d'upload
     */
    showUploadModal() {
        const uploadModal = document.getElementById('documentUploadModal');
        if (uploadModal) {
            uploadModal.style.display = 'flex';
            return;
        }

        const exercices = this.getExercices();
        const categories = this.getCategories();
        const exerciceActifId = this.getCurrentExerciceId();

        const uploadHTML = `
            <div id="documentUploadModal" role="dialog" aria-modal="true" aria-labelledby="documentUploadModalTitle" style="position: fixed; inset: 0; background: rgba(0,0,0,0.5); z-index: 99999; display: flex; align-items: center; justify-content: center; padding: 20px; overflow-y: auto;">
                <div class="modal-content" style="max-width: 600px; width: 100%; max-height: 90vh; overflow-y: auto; background: var(--bg-primary, #fff); border-radius: 12px; box-shadow: 0 24px 48px rgba(0,0,0,0.2); margin: auto;">
                    <div class="modal-header" style="padding: 20px 24px; border-bottom: 1px solid var(--border-color, #e2e8f0); display: flex; justify-content: space-between; align-items: center;">
                        <h2 id="documentUploadModalTitle" style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 20px;">
                            <span style="font-size: 28px;">📤</span>
                            <span>Ajouter un document</span>
                        </h2>
                        <button type="button" class="modal-close" onclick="documentManager.closeUploadModal()" style="font-size: 24px; background: none; border: none; cursor: pointer; color: var(--text-primary); padding: 8px;">&times;</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        <form id="documentUploadForm" onsubmit="documentManager.handleUpload(event)">
                            <div class="form-group" style="margin-bottom: 20px;">
                                <label for="uploadFile" style="display: block; margin-bottom: 8px; font-weight: 600;">
                                    Fichier <span style="color: var(--danger-color);">*</span>
                                </label>
                                <input type="file" id="uploadFile" class="form-input" required 
                                       accept=".pdf,.jpg,.jpeg,.png,.gif,.doc,.docx,.xls,.xlsx"
                                       onchange="documentManager.handleFileSelect(event)">
                                <div id="fileInfo" style="margin-top: 8px; font-size: 12px; color: var(--text-secondary);"></div>
                            </div>

                            <div class="form-group" style="margin-bottom: 20px;">
                                <label for="uploadName" style="display: block; margin-bottom: 8px; font-weight: 600;">
                                    Nom du document <span style="color: var(--danger-color);">*</span>
                                </label>
                                <input type="text" id="uploadName" class="form-input" required 
                                       placeholder="Ex: Kbis 2024">
                            </div>

                            <div class="form-group" style="margin-bottom: 20px;">
                                <label for="uploadCategorie" style="display: block; margin-bottom: 8px; font-weight: 600;">
                                    Catégorie <span style="color: var(--danger-color);">*</span>
                                </label>
                                <select id="uploadCategorie" class="form-input" required>
                                    <option value="">Sélectionner une catégorie</option>
                                    ${categories.map(cat => `<option value="${cat.value}">${cat.label}</option>`).join('')}
                                </select>
                            </div>

                            <div class="form-group" style="margin-bottom: 20px;">
                                <label for="uploadExercice" style="display: block; margin-bottom: 8px; font-weight: 600;">
                                    Exercice associé
                                </label>
                                <select id="uploadExercice" class="form-input">
                                    <option value="">Aucun exercice spécifique</option>
                                    ${exercices.map(ex => 
                                        `<option value="${ex.id}" ${ex.id === exerciceActifId ? 'selected' : ''}>${ex.codeExercice || 'N/A'}</option>`
                                    ).join('')}
                                </select>
                            </div>

                            <div class="form-group" style="margin-bottom: 20px;">
                                <label for="uploadTags" style="display: block; margin-bottom: 8px; font-weight: 600;">
                                    Tags (séparés par des virgules)
                                </label>
                                <input type="text" id="uploadTags" class="form-input" 
                                       placeholder="Ex: important, fiscal, 2024">
                            </div>

                            <div class="form-group" style="margin-bottom: 20px;">
                                <label for="uploadDescription" style="display: block; margin-bottom: 8px; font-weight: 600;">
                                    Description
                                </label>
                                <textarea id="uploadDescription" class="form-input" rows="3" 
                                          placeholder="Description optionnelle du document"></textarea>
                            </div>

                            <div style="display: flex; gap: 12px; justify-content: flex-end; margin-top: 24px;">
                                <button type="button" class="btn btn-secondary" onclick="documentManager.closeUploadModal()">
                                    Annuler
                                </button>
                                <button type="submit" class="btn btn-primary" id="uploadSubmitBtn">
                                    📤 Uploader
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', uploadHTML);

        // Fermer en cliquant à l'extérieur (sur l'overlay)
        const modal = document.getElementById('documentUploadModal');
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) {
                    this.closeUploadModal();
                }
            });
            // Empêcher la fermeture en cliquant sur le contenu
            const content = modal.querySelector('.modal-content');
            if (content) {
                content.addEventListener('click', (e) => e.stopPropagation());
            }
        }
    }

    /**
     * Gérer la sélection de fichier
     */
    handleFileSelect(event) {
        const file = event.target.files[0];
        const fileInfo = document.getElementById('fileInfo');
        const uploadName = document.getElementById('uploadName');

        if (file && fileInfo) {
            fileInfo.innerHTML = `
                <div style="padding: 12px; background: var(--bg-light); border-radius: 8px; border: 1px solid var(--border-color);">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px;">
                        <strong>${file.name}</strong>
                        <span style="color: var(--text-secondary);">${this.formatFileSize(file.size)}</span>
                    </div>
                    <div style="font-size: 11px; color: var(--text-secondary);">
                        Type: ${file.type || 'Non spécifié'}
                    </div>
                </div>
            `;

            // Suggérer un nom si le champ est vide
            if (uploadName && !uploadName.value) {
                const nameWithoutExt = file.name.replace(/\.[^/.]+$/, '');
                uploadName.value = nameWithoutExt;
            }
        }
    }

    /**
     * Fermer le modal d'upload
     */
    closeUploadModal() {
        const modal = document.getElementById('documentUploadModal');
        if (modal) {
            modal.remove();
        }
    }

    /**
     * Gérer l'upload d'un document
     */
    async handleUpload(event) {
        event.preventDefault();

        const fileInput = document.getElementById('uploadFile');
        const nameInput = document.getElementById('uploadName');
        const categorieInput = document.getElementById('uploadCategorie');
        const exerciceInput = document.getElementById('uploadExercice');
        const tagsInput = document.getElementById('uploadTags');
        const descriptionInput = document.getElementById('uploadDescription');
        const submitBtn = document.getElementById('uploadSubmitBtn');

        if (!fileInput || !fileInput.files[0]) {
            alert('Veuillez sélectionner un fichier');
            return;
        }

        const file = fileInput.files[0];
        const maxSize = 50 * 1024 * 1024; // 50 MB

        if (file.size > maxSize) {
            alert('Le fichier est trop volumineux (maximum 50 MB)');
            return;
        }

        // Désactiver le bouton
        if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = '⏳ Upload en cours...';
        }

        try {
            // Lire le fichier
            const fileData = await this.readFileAsArrayBuffer(file);

            // Créer le document
            const document = {
                name: nameInput.value.trim(),
                categorie: categorieInput.value,
                exerciceId: exerciceInput.value || null,
                tags: tagsInput.value ? tagsInput.value.split(',').map(t => t.trim()).filter(t => t) : [],
                description: descriptionInput.value.trim() || null,
                fileName: file.name,
                fileType: file.type,
                fileSize: file.size,
                dateUpload: new Date().toISOString()
            };

            // Sauvegarder dans IndexedDB
            const documentId = await this.saveDocument(document, fileData);

            console.log('✅ Document uploadé avec succès:', documentId);

            // Fermer le modal et recharger
            this.closeUploadModal();
            await this.loadDocuments();

            // Afficher un message de succès
            this.showNotification('Document uploadé avec succès !', 'success');

        } catch (error) {
            console.error('❌ Erreur lors de l\'upload:', error);
            alert('Erreur lors de l\'upload: ' + error.message);
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.textContent = '📤 Uploader';
            }
        }
    }

    /**
     * Lire un fichier comme ArrayBuffer
     */
    readFileAsArrayBuffer(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = reject;
            reader.readAsArrayBuffer(file);
        });
    }

    /**
     * Sauvegarder un document dans IndexedDB
     */
    async saveDocument(document, fileData) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Base de données non initialisée'));
                return;
            }

            const transaction = this.db.transaction(['documents', 'files'], 'readwrite');
            const documentStore = transaction.objectStore('documents');
            const fileStore = transaction.objectStore('files');

            // Sauvegarder les métadonnées
            const request = documentStore.add(document);

            request.onsuccess = () => {
                const documentId = request.result;

                // Sauvegarder le fichier
                const fileRequest = fileStore.add({
                    documentId: documentId,
                    data: fileData
                });

                fileRequest.onsuccess = () => {
                    resolve(documentId);
                };

                fileRequest.onerror = () => {
                    reject(fileRequest.error);
                };
            };

            request.onerror = () => {
                reject(request.error);
            };
        });
    }

    /**
     * Charger tous les documents
     */
    async loadDocuments() {
        if (!this.db) {
            await this.initDatabase();
        }

        const transaction = this.db.transaction(['documents'], 'readonly');
        const store = transaction.objectStore('documents');
        const request = store.getAll();

        request.onsuccess = () => {
            const documents = request.result;
            this.displayDocuments(documents);
            this.updateStats(documents);
        };

        request.onerror = () => {
            console.error('❌ Erreur lors du chargement des documents:', request.error);
        };
    }

    /**
     * Afficher les documents
     */
    displayDocuments(documents) {
        const galleryView = document.getElementById('documentGalleryView');
        const listView = document.getElementById('documentListView');
        const listBody = document.getElementById('documentListBody');
        const noDocumentsMessage = document.getElementById('noDocumentsMessage');

        if (!galleryView || !listView || !listBody) return;

        if (documents.length === 0) {
            galleryView.style.display = 'none';
            listView.style.display = 'none';
            if (noDocumentsMessage) noDocumentsMessage.style.display = 'block';
            return;
        }

        if (noDocumentsMessage) noDocumentsMessage.style.display = 'none';

        // Afficher la vue active
        const isGallery = galleryView.style.display !== 'none';
        if (isGallery) {
            galleryView.style.display = 'grid';
            listView.style.display = 'none';
        } else {
            galleryView.style.display = 'none';
            listView.style.display = 'block';
        }

        // Générer la vue galerie
        galleryView.innerHTML = documents.map(doc => this.generateDocumentCard(doc)).join('');

        // Générer la vue liste
        listBody.innerHTML = documents.map(doc => this.generateDocumentRow(doc)).join('');

        // Attacher les événements
        this.attachDocumentEvents();
    }

    /**
     * Générer une carte de document (vue galerie)
     */
    generateDocumentCard(document) {
        const categories = this.getCategories();
        const category = categories.find(c => c.value === document.categorie) || categories[categories.length - 1];
        const exercices = this.getExercices();
        const exercice = exercices.find(e => e.id === document.exerciceId);
        const date = new Date(document.dateUpload).toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        });

        return `
            <div class="card" style="border-top: 4px solid var(--primary-color); position: relative; overflow: hidden; transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);" onmouseover="this.style.transform='translateY(-4px)'; this.style.boxShadow='0 8px 24px rgba(0,0,0,0.12)'" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow=''">
                <div style="position: absolute; top: 0; right: 0; width: 80px; height: 80px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); border-radius: 50%; transform: translate(30px, -30px);"></div>
                <div class="card-body" style="position: relative; z-index: 1; padding: 20px;">
                    <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 16px;">
                        <div style="width: 56px; height: 56px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 28px; border: 2px solid rgba(99, 102, 241, 0.2);">
                            ${category.icon}
                        </div>
                        <div style="display: flex; gap: 6px;">
                            <button class="btn btn-sm btn-outline" onclick="documentManager.previewDocument(${document.id})" title="Prévisualiser" style="padding: 6px 10px; min-width: auto;">
                                👁️
                            </button>
                            <button class="btn btn-sm btn-outline" onclick="documentManager.downloadDocument(${document.id})" title="Télécharger" style="padding: 6px 10px; min-width: auto;">
                                ⬇️
                            </button>
                            <button class="btn btn-sm btn-danger" onclick="documentManager.deleteDocument(${document.id})" title="Supprimer" style="padding: 6px 10px; min-width: auto;">
                                🗑️
                            </button>
                        </div>
                    </div>
                    <h4 style="font-size: 16px; font-weight: 700; margin-bottom: 12px; color: var(--text-primary); line-height: 1.4; min-height: 44px;">
                        ${this.escapeHtml(document.name)}
                    </h4>
                    ${document.description ? `
                        <p style="font-size: 12px; color: var(--text-secondary); margin-bottom: 12px; line-height: 1.5; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;">
                            ${this.escapeHtml(document.description)}
                        </p>
                    ` : ''}
                    <div style="padding: 10px; background: var(--bg-light); border-radius: 8px; margin-bottom: 12px;">
                        <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 6px; display: flex; align-items: center; gap: 6px;">
                            <span>📁</span>
                            <span>${category.label}</span>
                        </div>
                        ${exercice ? `
                            <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 6px; display: flex; align-items: center; gap: 6px;">
                                <span>📊</span>
                                <span>${exercice.codeExercice || 'N/A'}</span>
                            </div>
                        ` : ''}
                        <div style="font-size: 11px; color: var(--text-secondary); display: flex; align-items: center; gap: 6px;">
                            <span>💾</span>
                            <span>${this.formatFileSize(document.fileSize)}</span>
                        </div>
                    </div>
                    <div style="display: flex; justify-content: space-between; align-items: center; padding-top: 12px; border-top: 1px solid var(--border-color);">
                        <div style="font-size: 11px; color: var(--text-secondary);">
                            📅 ${date}
                        </div>
                        ${document.tags && document.tags.length > 0 ? `
                            <div style="display: flex; flex-wrap: wrap; gap: 4px; max-width: 60%;">
                                ${document.tags.slice(0, 2).map(tag => `
                                    <span style="padding: 3px 8px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); border-radius: 12px; font-size: 10px; color: var(--primary-color); font-weight: 600; border: 1px solid rgba(99, 102, 241, 0.2);">
                                        ${this.escapeHtml(tag)}
                                    </span>
                                `).join('')}
                                ${document.tags.length > 2 ? `<span style="font-size: 10px; color: var(--text-secondary);">+${document.tags.length - 2}</span>` : ''}
                            </div>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Générer une ligne de document (vue liste)
     */
    generateDocumentRow(document) {
        const categories = this.getCategories();
        const category = categories.find(c => c.value === document.categorie) || categories[categories.length - 1];
        const exercices = this.getExercices();
        const exercice = exercices.find(e => e.id === document.exerciceId);
        const date = new Date(document.dateUpload).toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        });

        return `
            <tr style="border-bottom: 1px solid var(--border-color); transition: background 0.2s ease;" onmouseover="this.style.background='var(--bg-light)'" onmouseout="this.style.background='transparent'">
                <td style="padding: 16px;">
                    <div style="display: flex; align-items: center; gap: 16px;">
                        <div style="width: 48px; height: 48px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 24px; border: 2px solid rgba(99, 102, 241, 0.2); flex-shrink: 0;">
                            ${category.icon}
                        </div>
                        <div style="flex: 1; min-width: 0;">
                            <div style="font-weight: 700; color: var(--text-primary); font-size: 15px; margin-bottom: 4px;">${this.escapeHtml(document.name)}</div>
                            ${document.description ? `
                                <div style="font-size: 12px; color: var(--text-secondary); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 1; -webkit-box-orient: vertical; overflow: hidden;">
                                    ${this.escapeHtml(document.description)}
                                </div>
                            ` : ''}
                            ${document.tags && document.tags.length > 0 ? `
                                <div style="display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px;">
                                    ${document.tags.slice(0, 3).map(tag => `
                                        <span style="padding: 2px 8px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); border-radius: 10px; font-size: 10px; color: var(--primary-color); font-weight: 600;">
                                            ${this.escapeHtml(tag)}
                                        </span>
                                    `).join('')}
                                </div>
                            ` : ''}
                        </div>
                    </div>
                </td>
                <td style="padding: 16px;">
                    <span style="padding: 6px 12px; background: var(--bg-light); border-radius: 8px; font-size: 12px; color: var(--text-secondary); font-weight: 600;">
                        ${category.label}
                    </span>
                </td>
                <td style="padding: 16px; color: var(--text-secondary); font-size: 13px;">
                    ${exercice ? `<span style="font-weight: 600;">${exercice.codeExercice || 'N/A'}</span>` : '<span style="opacity: 0.5;">-</span>'}
                </td>
                <td style="padding: 16px; color: var(--text-secondary); font-size: 13px; font-weight: 600;">
                    ${this.formatFileSize(document.fileSize)}
                </td>
                <td style="padding: 16px; color: var(--text-secondary); font-size: 13px;">
                    ${date}
                </td>
                <td style="padding: 16px; text-align: center;">
                    <div style="display: flex; gap: 6px; justify-content: center;">
                        <button class="btn btn-sm btn-outline" onclick="documentManager.previewDocument(${document.id})" title="Prévisualiser" style="padding: 8px 12px;">
                            👁️
                        </button>
                        <button class="btn btn-sm btn-outline" onclick="documentManager.downloadDocument(${document.id})" title="Télécharger" style="padding: 8px 12px;">
                            ⬇️
                        </button>
                        <button class="btn btn-sm btn-danger" onclick="documentManager.deleteDocument(${document.id})" title="Supprimer" style="padding: 8px 12px;">
                            🗑️
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }

    /**
     * Mettre à jour les statistiques
     */
    updateStats(documents) {
        const statsContainer = document.getElementById('documentStats');
        if (!statsContainer) return;

        const total = documents.length;
        const categories = this.getCategories();
        const byCategory = {};
        categories.forEach(cat => byCategory[cat.value] = 0);
        documents.forEach(doc => {
            if (byCategory[doc.categorie] !== undefined) {
                byCategory[doc.categorie]++;
            }
        });

        const totalSize = documents.reduce((sum, doc) => sum + (doc.fileSize || 0), 0);
        const categoriesCount = Object.keys(byCategory).filter(k => byCategory[k] > 0).length;
        const exercicesCount = new Set(documents.filter(d => d.exerciceId).map(d => d.exerciceId)).size;

        statsContainer.innerHTML = `
            <div class="card" style="border-top: 4px solid #6366f1; position: relative; overflow: hidden;">
                <div style="position: absolute; top: 0; right: 0; width: 80px; height: 80px; background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); border-radius: 50%; transform: translate(25px, -25px);"></div>
                <div class="card-body" style="padding: 20px; position: relative; z-index: 1;">
                    <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
                        <div>
                            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Total Documents</div>
                            <div style="font-size: 32px; font-weight: 700; color: var(--primary-color);">${total}</div>
                        </div>
                        <div style="width: 50px; height: 50px; background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 24px; box-shadow: 0 4px 12px rgba(99, 102, 241, 0.3);">
                            📄
                        </div>
                    </div>
                </div>
            </div>
            <div class="card" style="border-top: 4px solid #10b981; position: relative; overflow: hidden;">
                <div style="position: absolute; top: 0; right: 0; width: 80px; height: 80px; background: linear-gradient(135deg, rgba(16, 185, 129, 0.1) 0%, rgba(5, 150, 105, 0.1) 100%); border-radius: 50%; transform: translate(25px, -25px);"></div>
                <div class="card-body" style="padding: 20px; position: relative; z-index: 1;">
                    <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
                        <div>
                            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Taille Totale</div>
                            <div style="font-size: 24px; font-weight: 700; color: #10b981;">${this.formatFileSize(totalSize)}</div>
                        </div>
                        <div style="width: 50px; height: 50px; background: linear-gradient(135deg, #10b981 0%, #059669 100%); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 24px; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);">
                            💾
                        </div>
                    </div>
                </div>
            </div>
            <div class="card" style="border-top: 4px solid #f59e0b; position: relative; overflow: hidden;">
                <div style="position: absolute; top: 0; right: 0; width: 80px; height: 80px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(217, 119, 6, 0.1) 100%); border-radius: 50%; transform: translate(25px, -25px);"></div>
                <div class="card-body" style="padding: 20px; position: relative; z-index: 1;">
                    <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
                        <div>
                            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Catégories</div>
                            <div style="font-size: 32px; font-weight: 700; color: #f59e0b;">${categoriesCount}</div>
                        </div>
                        <div style="width: 50px; height: 50px; background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 24px; box-shadow: 0 4px 12px rgba(245, 158, 11, 0.3);">
                            📁
                        </div>
                    </div>
                </div>
            </div>
            <div class="card" style="border-top: 4px solid #3b82f6; position: relative; overflow: hidden;">
                <div style="position: absolute; top: 0; right: 0; width: 80px; height: 80px; background: linear-gradient(135deg, rgba(59, 130, 246, 0.1) 0%, rgba(37, 99, 235, 0.1) 100%); border-radius: 50%; transform: translate(25px, -25px);"></div>
                <div class="card-body" style="padding: 20px; position: relative; z-index: 1;">
                    <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 12px;">
                        <div>
                            <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Exercices</div>
                            <div style="font-size: 32px; font-weight: 700; color: #3b82f6;">${exercicesCount}</div>
                        </div>
                        <div style="width: 50px; height: 50px; background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); border-radius: 12px; display: flex; align-items: center; justify-content: center; font-size: 24px; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.3);">
                            📊
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Appliquer les filtres
     */
    async applyFilters() {
        if (!this.db) {
            await this.initDatabase();
        }

        const categorieFilter = document.getElementById('filterCategorie')?.value || '';
        const exerciceFilter = document.getElementById('filterExercice')?.value || '';
        const searchTerm = document.getElementById('searchDocuments')?.value.toLowerCase() || '';

        const transaction = this.db.transaction(['documents'], 'readonly');
        const store = transaction.objectStore('documents');
        const request = store.getAll();

        request.onsuccess = () => {
            let documents = request.result;

            // Filtrer par catégorie
            if (categorieFilter) {
                documents = documents.filter(doc => doc.categorie === categorieFilter);
            }

            // Filtrer par exercice
            if (exerciceFilter) {
                documents = documents.filter(doc => doc.exerciceId === exerciceFilter);
            }

            // Filtrer par recherche
            if (searchTerm) {
                documents = documents.filter(doc => {
                    const name = (doc.name || '').toLowerCase();
                    const description = (doc.description || '').toLowerCase();
                    const tags = (doc.tags || []).join(' ').toLowerCase();
                    return name.includes(searchTerm) || description.includes(searchTerm) || tags.includes(searchTerm);
                });
            }

            this.displayDocuments(documents);
            this.updateStats(documents);
        };
    }

    /**
     * Attacher les événements aux documents
     */
    attachDocumentEvents() {
        // Les événements sont déjà dans le HTML généré via onclick
    }

    /**
     * Prévisualiser un document
     */
    async previewDocument(documentId) {
        try {
            const document = await this.getDocument(documentId);
            const fileData = await this.getFileData(documentId);

            if (!document || !fileData) {
                alert('Document non trouvé');
                return;
            }

            // Créer un blob et une URL
            const blob = new Blob([fileData], { type: document.fileType });
            const url = URL.createObjectURL(blob);

            // Ouvrir dans une nouvelle fenêtre ou modal
            if (document.fileType === 'application/pdf' || document.fileType.startsWith('image/')) {
                window.open(url, '_blank');
            } else {
                // Pour les autres types, proposer le télécharger
                this.downloadDocument(documentId);
            }

            // Nettoyer l'URL après un délai
            setTimeout(() => URL.revokeObjectURL(url), 1000);

        } catch (error) {
            console.error('❌ Erreur lors de la prévisualisation:', error);
            alert('Erreur lors de la prévisualisation: ' + error.message);
        }
    }

    /**
     * Télécharger un document
     */
    async downloadDocument(documentId) {
        try {
            const document = await this.getDocument(documentId);
            const fileData = await this.getFileData(documentId);

            if (!document || !fileData) {
                alert('Document non trouvé');
                return;
            }

            // Créer un blob et télécharger
            const blob = new Blob([fileData], { type: document.fileType });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = document.fileName || document.name;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);

            this.showNotification('Document téléchargé avec succès !', 'success');

        } catch (error) {
            console.error('❌ Erreur lors du téléchargement:', error);
            alert('Erreur lors du téléchargement: ' + error.message);
        }
    }

    /**
     * Supprimer un document
     */
    async deleteDocument(documentId) {
        if (!confirm('Êtes-vous sûr de vouloir supprimer ce document ?')) {
            return;
        }

        try {
            await this.removeDocument(documentId);
            await this.loadDocuments();
            this.showNotification('Document supprimé avec succès !', 'success');
        } catch (error) {
            console.error('❌ Erreur lors de la suppression:', error);
            alert('Erreur lors de la suppression: ' + error.message);
        }
    }

    /**
     * Obtenir un document par ID
     */
    async getDocument(documentId) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Base de données non initialisée'));
                return;
            }

            const transaction = this.db.transaction(['documents'], 'readonly');
            const store = transaction.objectStore('documents');
            const request = store.get(documentId);

            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Obtenir les données d'un fichier
     */
    async getFileData(documentId) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Base de données non initialisée'));
                return;
            }

            const transaction = this.db.transaction(['files'], 'readonly');
            const store = transaction.objectStore('files');
            const request = store.get(documentId);

            request.onsuccess = () => {
                const result = request.result;
                resolve(result ? result.data : null);
            };
            request.onerror = () => reject(request.error);
        });
    }

    /**
     * Supprimer un document
     */
    async removeDocument(documentId) {
        return new Promise((resolve, reject) => {
            if (!this.db) {
                reject(new Error('Base de données non initialisée'));
                return;
            }

            const transaction = this.db.transaction(['documents', 'files'], 'readwrite');
            const documentStore = transaction.objectStore('documents');
            const fileStore = transaction.objectStore('files');

            // Supprimer le fichier
            fileStore.delete(documentId);

            // Supprimer les métadonnées
            const request = documentStore.delete(documentId);

            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error);
        });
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
     * Afficher une notification
     */
    showNotification(message, type = 'info') {
        // Créer une notification simple
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 16px 24px;
            background: ${type === 'success' ? '#10b981' : type === 'error' ? '#ef4444' : '#3b82f6'};
            color: white;
            border-radius: 8px;
            box-shadow: 0 4px 12px rgba(0,0,0,0.15);
            z-index: 10000;
            animation: slideIn 0.3s ease;
        `;
        notification.textContent = message;

        document.body.appendChild(notification);

        setTimeout(() => {
            notification.style.animation = 'slideOut 0.3s ease';
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const documentManager = new DocumentManager();
window.documentManager = documentManager;

console.log('✅ DocumentManager prêt');

