/**
 * ============================================
 * 📑 TABS MANAGER
 * Gestion des onglets et formulaires associés
 * ============================================
 */

// ============================================
// CLASSE TABSMANAGER
// ============================================

class TabsManager {
    constructor() {
        this.currentTab = 'juridique';
        this.tabs = ['juridique', 'associes', 'social', 'fiscal'];
        this.associesData = [];
    }

    /**
     * Initialiser le gestionnaire d'onglets
     */
    init() {
        console.log('📑 Initialisation TabsManager...');

        this.initTabButtons();
        this.initNavigationButtons();
        this.initAssociesForm();

        console.log('✅ TabsManager initialisé');
    }

    /**
     * Initialiser les boutons d'onglets
     */
    initTabButtons() {
        const tabButtons = document.querySelectorAll('.tab-button');
        
        tabButtons.forEach(button => {
            button.onclick = () => {
                const tabName = button.getAttribute('data-tab');
                this.switchTab(tabName);
            };
        });
    }

    /**
     * Initialiser les boutons de navigation
     */
    initNavigationButtons() {
        const btnNext = document.getElementById('btnNextTab');
        const btnPrev = document.getElementById('btnPrevTab');

        if (btnNext) {
            btnNext.onclick = () => this.nextTab();
        }

        if (btnPrev) {
            btnPrev.onclick = () => this.prevTab();
        }

        this.updateNavigationButtons();
    }

    /**
     * Initialiser le formulaire des associés
     */
    initAssociesForm() {
        const btnGenerer = document.getElementById('btnGenererAssocies');
        const nombreInput = document.getElementById('nombreAssocies');

        if (btnGenerer) {
            btnGenerer.onclick = () => {
                const nombre = parseInt(nombreInput.value);
                if (nombre && nombre > 0 && nombre <= 50) {
                    this.genererFormulairesAssocies(nombre);
                } else {
                    // Validation silencieuse: ignorer sans alerte bloquante
                    console.warn('Nombre d\'associés invalide (attendu 1..50)');
                }
            };
        }
    }

    /**
     * Changer d'onglet
     */
    switchTab(tabName) {
        console.log('📑 Changement onglet:', tabName);

        // Désactiver tous les onglets
        document.querySelectorAll('.tab-button').forEach(btn => {
            btn.classList.remove('active');
        });

        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.remove('active');
        });

        // Activer l'onglet sélectionné
        const button = document.querySelector(`[data-tab="${tabName}"]`);
        const content = document.getElementById(`tab${tabName.charAt(0).toUpperCase() + tabName.slice(1)}`);

        if (button) button.classList.add('active');
        if (content) content.classList.add('active');

        this.currentTab = tabName;
        this.updateNavigationButtons();
    }

    /**
     * Onglet suivant
     */
    nextTab() {
        const currentIndex = this.tabs.indexOf(this.currentTab);
        if (currentIndex < this.tabs.length - 1) {
            this.switchTab(this.tabs[currentIndex + 1]);
        }
    }

    /**
     * Onglet précédent
     */
    prevTab() {
        const currentIndex = this.tabs.indexOf(this.currentTab);
        if (currentIndex > 0) {
            this.switchTab(this.tabs[currentIndex - 1]);
        }
    }

    /**
     * Mettre à jour les boutons de navigation
     */
    updateNavigationButtons() {
        const btnNext = document.getElementById('btnNextTab');
        const btnPrev = document.getElementById('btnPrevTab');

        const currentIndex = this.tabs.indexOf(this.currentTab);

        // Bouton précédent
        if (btnPrev) {
            btnPrev.disabled = currentIndex === 0;
        }

        // Bouton suivant
        if (btnNext) {
            if (currentIndex === this.tabs.length - 1) {
                btnNext.style.display = 'none';
            } else {
                btnNext.style.display = 'inline-flex';
            }
        }
    }

    /**
     * Convertit une valeur (chaîne, nombre série Excel, Date) en format yyyy-MM-dd pour <input type="date">.
     * Gère les numéros de série Excel (ex: 33005) issus d'imports.
     */
    toDateInputValue(val) {
        if (val === undefined || val === null || val === '') return '';
        const s = String(val).trim();
        if (!s) return '';
        const n = Number(s);
        if (!isNaN(n) && n > 0 && n < 1000000) {
            const excelEpoch = 25569;
            const d = new Date((n - excelEpoch) * 86400 * 1000);
            if (!isNaN(d.getTime())) {
                const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
                return `${y}-${m}-${day}`;
            }
        }
        const d = new Date(val);
        if (isNaN(d.getTime())) return '';
        const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
        return `${y}-${m}-${day}`;
    }

    /**
     * Générer les formulaires pour les associés
     */
    genererFormulairesAssocies(nombre) {
        console.log('👥 Génération formulaires pour', nombre, 'associé(s)');

        const container = document.getElementById('associesContainer');
        if (!container) return;

        // Sauvegarder les données existantes uniquement s'il y a déjà des cartes dans le DOM
        // (pour ne pas écraser un préchargement depuis le stockage)
        const hasExistingCards = container.querySelectorAll('.associe-card').length > 0;
        if (hasExistingCards) {
            this.sauvegarderAssociesData();
        }

        let html = '';

        for (let i = 0; i < nombre; i++) {
            const associe = this.associesData[i] || {};
            const num = i + 1;
            const dateNaissanceVal = this.toDateInputValue(associe.dateNaissance);
            const expirationPieceVal = this.toDateInputValue(associe.expirationPieceIdentite);
            const dateEntreeVal = this.toDateInputValue(associe.dateEntree);
            const dateSortieVal = this.toDateInputValue(associe.dateSortie);

            const liens = Array.isArray(associe.associeLiens) ? associe.associeLiens : [];
            const associeLie = liens.length > 0 || associe.associeLie === true || associe.associeLie === 'true';
            const firstLien = liens[0] || {};
            const denomAffichage = firstLien.denomination || associe.societeDenomination || '';
            let siretAffichage = firstLien.siret || associe.societeSIRET || '';
            // Lier au SIRET principal : personne morale sans SIRET → pré-remplir avec le SIRET des Informations Juridiques
            if (!siretAffichage && associe.typeAssocie === 'morale' && typeof window.currentAdmin !== 'undefined' && window.currentAdmin && window.currentAdmin.societe) {
                const ex = window.currentAdmin.societe.getExerciceActif && window.currentAdmin.societe.getExerciceActif();
                const siretPrincipal = (ex && ex.juridique && ex.juridique.siret) ? String(ex.juridique.siret).replace(/\D/g, '') : '';
                if (siretPrincipal.length === 14 && siretPrincipal !== '00000000000000') siretAffichage = siretPrincipal;
            }
            const nomTrim = (associe.nom || '').trim();
            const prenomTrim = (associe.prenom || '').trim();
            const associeTitreLabel = (nomTrim && prenomTrim) ? `Associé ${num} - ${prenomTrim} ${nomTrim}` : `Associé ${num}`;
            const completudeLier = (typeof calculerCompletudeAssocie === 'function') ? calculerCompletudeAssocie(associe) : 100;
            const peutLier = !associeLie && completudeLier === 100;
            html += `
                <div class="associe-card" data-index="${i}" data-associe-lie="${associeLie ? 'true' : 'false'}" style="border-left: 4px solid ${associe.typeAssocie === 'morale' ? '#10b981' : '#3b82f6'}; box-shadow: 0 2px 10px rgba(0,0,0,0.06); border-radius: 10px;">
                    <div class="associe-card-header" style="display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; border-bottom: 1px dashed var(--border-color); background: ${associe.typeAssocie === 'morale' ? 'linear-gradient(90deg,#ecfdf5,#ffffff)' : 'linear-gradient(90deg,#eff6ff,#ffffff)'}; border-top-left-radius: 10px; border-top-right-radius: 10px;">
                        <h4 style="margin: 0; display: flex; align-items: center; gap: 8px; color: ${associe.typeAssocie === 'morale' ? '#065f46' : '#1e40af'};">
                            <span class="associe-type-icon" data-index="${i}" style="font-size: 18px;">${associe.typeAssocie === 'morale' ? '🏢' : '👤'}</span>
                            <span class="associe-card-title" data-index="${i}">${associeTitreLabel}</span>
                        </h4>
                        <div style="display:flex; align-items:center; gap:8px;">
                            ${(associe.codeInterne || '') ? `<span class="associe-code-interne-badge" data-index="${i}" title="Code interne: ${associe.codeInterne}" style="font-size:10px; color:var(--text-secondary); font-family:monospace; max-width:80px; overflow:hidden; text-overflow:ellipsis;">🔑 ${String(associe.codeInterne).slice(0,8)}…</span>` : ''}
                            <input type="hidden" class="associe-code-interne" data-index="${i}" value="${associe.codeInterne || ''}">
                            <span class="associe-type-chip" data-index="${i}" style="font-size:12px; font-weight:700; padding:4px 10px; border-radius:999px; color:${associe.typeAssocie === 'morale' ? '#065f46' : '#1e3a8a'}; background:${associe.typeAssocie === 'morale' ? '#d1fae5' : '#dbeafe'}; border:1px solid ${associe.typeAssocie === 'morale' ? '#34d399' : '#60a5fa'}; letter-spacing:.2px;">
                                ${associe.typeAssocie === 'morale' ? 'Personne morale' : 'Personne physique'}
                            </span>
                            <div class="associe-number">${num}</div>
                        </div>
                    </div>
                    ${associeLie ? `<div class="associe-lie-banner" data-index="${i}" style="padding:10px 14px; margin:10px 12px; background:#fef3c7; border:1px solid #f59e0b; border-radius:8px; font-size:13px; color:#92400e;"><div style="margin-bottom:8px;">🔗 Associé lié à une ou plusieurs sociétés. Vous ne pouvez pas modifier la fiche.</div><div class="associe-liens-list" data-index="${i}">${liens.map((l, k) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid rgba(245,158,11,0.3);"><span>${(l.denomination || '').trim() || 'Sans dénomination'} — SIRET ${l.siret || ''}</span><button type="button" class="btn btn-outline btn-sm btn-delier-one" data-index="${i}" data-lien-index="${k}" style="flex-shrink:0;">Délier ce SIRET</button></div>`).join('')}</div><div style="margin-top:8px;"><button type="button" class="btn btn-outline btn-sm btn-lier-siret" data-index="${i}" title="Ajouter un autre SIRET lié.">🔗 Ajouter un autre SIRET</button></div></div>` : ''}
                    <!-- Type d'associé -->
                    <div class="form-row">
                        <div class="form-group">
                            <label>Type d'associé</label>
                            <select class="form-select associe-type" data-index="${i}">
                                <option value="physique" ${(!associe.typeAssocie || associe.typeAssocie === 'physique') ? 'selected' : ''}>Personne physique</option>
                                <option value="morale" ${associe.typeAssocie === 'morale' ? 'selected' : ''}>Personne morale</option>
                            </select>
                        </div>
                        <div class="form-group" style="align-self: flex-end;">
                            ${!associeLie ? `<button type="button" class="btn btn-outline btn-sm btn-lier-siret" data-index="${i}" ${!peutLier ? 'disabled' : ''} title="${peutLier ? 'Rechercher une société déjà présente dans la base et pré-remplir les champs société.' : 'Lier possible uniquement lorsque la fiche est complète à 100 %. Complétion actuelle : ' + completudeLier + ' %.'}">
                                🔗 Lier à une société existante
                            </button>` : ''}
                        </div>
                    </div>

                    <!-- Raison sociale, SIRET et SIREN : non modifiables à la main, remplis uniquement via "Lier à une société existante" -->
                    <div class="form-row">
                        <div class="form-group" style="flex: 2;">
                            <label>Raison sociale</label>
                            <input type="text" class="form-input associe-morale-denom" data-index="${i}" value="${denomAffichage}" placeholder="Dénomination (remplie via Lier à une société existante)" readonly style="background:#f1f5f9;color:#64748b;cursor:not-allowed;">
                        </div>
                        <div class="form-group">
                            <label>SIRET</label>
                            <input type="text" class="form-input associe-morale-siret" data-index="${i}" value="${siretAffichage}" maxlength="14" placeholder="14 chiffres (rempli via Lier)" readonly style="background:#f1f5f9;color:#64748b;cursor:not-allowed;">
                        </div>
                        <div class="form-group">
                            <label>SIREN <span style="font-weight:normal;color:var(--text-secondary);font-size:11px;">(9 premiers chiffres du SIRET)</span></label>
                            <input type="text" class="form-input associe-morale-siren" data-index="${i}" value="${siretAffichage ? String(siretAffichage).replace(/\D/g, '').slice(0, 9) : ''}" maxlength="9" placeholder="9 premiers chiffres du SIRET" readonly style="background:#f1f5f9;color:#64748b;cursor:not-allowed;">
                        </div>
                    </div>

                    <!-- Identité -->
                    <h5 style="color: var(--primary-color); margin: 16px 0 8px; font-size: 14px;">📋 Identité</h5>
                    <div class="form-row">
                        <div class="form-group">
                            <label>
                                Titre
                            </label>
                            <select 
                                class="form-select associe-titre" 
                                data-index="${i}"
                            >
                                <option value="">Sélectionnez...</option>
                                <option value="M." ${associe.titre === 'M.' ? 'selected' : ''}>Monsieur</option>
                                <option value="Mme" ${associe.titre === 'Mme' ? 'selected' : ''}>Madame</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label for="associe-nom-${i}">Nom</label>
                            <input 
                                type="text" 
                                id="associe-nom-${i}"
                                class="form-input associe-nom" 
                                data-index="${i}"
                                data-required="true"
                                value="${associe.nom || ''}"
                            >
                        </div>
                        <div class="form-group">
                            <label for="associe-prenom-${i}">Prénom</label>
                            <input 
                                type="text" 
                                id="associe-prenom-${i}"
                                class="form-input associe-prenom" 
                                data-index="${i}"
                                data-required="true"
                                value="${associe.prenom || ''}"
                            >
                        </div>
                    </div>

                    <!-- État Civil -->
                    <div class="form-row">
                        <div class="form-group">
                            <label>
                                État Civil
                            </label>
                            <select 
                                class="form-select associe-etatcivil" 
                                data-index="${i}"
                            >
                                <option value="">Sélectionnez...</option>
                                <option value="Célibataire" ${associe.etatCivil === 'Célibataire' ? 'selected' : ''}>Célibataire</option>
                                <option value="Marié(e)" ${associe.etatCivil === 'Marié(e)' ? 'selected' : ''}>Marié(e)</option>
                                <option value="Pacsé(e)" ${associe.etatCivil === 'Pacsé(e)' ? 'selected' : ''}>Pacsé(e)</option>
                                <option value="Divorcé(e)" ${associe.etatCivil === 'Divorcé(e)' ? 'selected' : ''}>Divorcé(e)</option>
                                <option value="Veuf(ve)" ${associe.etatCivil === 'Veuf(ve)' ? 'selected' : ''}>Veuf(ve)</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label for="associe-email-${i}">Email</label>
                            <input 
                                type="email" 
                                id="associe-email-${i}"
                                class="form-input associe-email" 
                                data-index="${i}"
                                data-required="true"
                                value="${associe.email || ''}"
                            >
                        </div>
                        <div class="form-group">
                            <label>Téléphone</label>
                            <input 
                                type="tel" 
                                class="form-input associe-telephone" 
                                data-index="${i}"
                                value="${associe.telephone || ''}"
                            >
                        </div>
                    </div>

                    <!-- Infos Personne Physique -->
                    <div class="form-row section-physique" data-index="${i}" style="background:#eff6ff; padding:12px; border-radius:8px; border-left:4px solid #3b82f6; ${associe.typeAssocie === 'morale' ? 'display:none;' : ''}">
                        <div class="form-group">
                            <label>Date de naissance</label>
                            <input type="date" class="form-input associe-naissance-date" data-index="${i}" value="${dateNaissanceVal}">
                        </div>
                        <div class="form-group">
                            <label>Lieu de naissance</label>
                            <input type="text" class="form-input associe-naissance-lieu" data-index="${i}" value="${associe.lieuNaissance || ''}">
                        </div>
                        <div class="form-group">
                            <label>Nationalité</label>
                            <input type="text" class="form-input associe-nationalite" data-index="${i}" value="${associe.nationalite || ''}">
                        </div>
                    </div>
                    <!-- Question : souhaitez-vous renseigner pièce d'identité, régime matrimonial et conjoint ? -->
                    <div class="form-row section-physique associe-optionnel-id-conjoint-question" data-index="${i}" style="margin-bottom: 8px; ${associe.typeAssocie === 'morale' ? 'display:none;' : ''}">
                        <div class="form-group" style="flex: 1;">
                            <label class="associe-toggle-id-conjoint-label" style="display: flex; align-items: center; gap: 10px; cursor: pointer; font-weight: 600; color: var(--text-primary); padding: 10px 14px; background: #f8fafc; border-radius: 10px; border: 1px solid var(--border-color);">
                                <input type="checkbox" class="associe-toggle-id-conjoint" data-index="${i}" ${(associe.renseignerIdConjoint === true || (associe.typePieceIdentite || associe.numeroPieceIdentite || associe.expirationPieceIdentite || associe.regimeMatrimonial || associe.conjointNom || associe.conjointPrenom)) ? 'checked' : ''} style="width: 18px; height: 18px;">
                                <span>Souhaitez-vous renseigner la pièce d'identité, le régime matrimonial et le conjoint ?</span>
                            </label>
                        </div>
                    </div>
                    <div class="associe-optionnel-id-conjoint-fields section-physique" data-index="${i}" style="${associe.typeAssocie === 'morale' ? 'display:none;' : ''} ${(associe.renseignerIdConjoint === true || (associe.typePieceIdentite || associe.numeroPieceIdentite || associe.expirationPieceIdentite || associe.regimeMatrimonial || associe.conjointNom || associe.conjointPrenom)) ? '' : 'display:none;'}">
                    <div class="form-row section-physique" data-index="${i}" style="background:#eff6ff; padding:12px; border-radius:8px; border-left:4px solid #3b82f6;">
                        <div class="form-group">
                            <label>Pièce d'identité</label>
                            <select class="form-select associe-id-type" data-index="${i}">
                                <option value="">Sélectionnez...</option>
                                <option value="CNI" ${associe.typePieceIdentite === 'CNI' ? 'selected' : ''}>CNI</option>
                                <option value="Passeport" ${associe.typePieceIdentite === 'Passeport' ? 'selected' : ''}>Passeport</option>
                                <option value="Titre de séjour" ${associe.typePieceIdentite === 'Titre de séjour' ? 'selected' : ''}>Titre de séjour</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label>N° de pièce</label>
                            <input type="text" class="form-input associe-id-numero" data-index="${i}" value="${associe.numeroPieceIdentite || ''}">
                        </div>
                        <div class="form-group">
                            <label>Expiration</label>
                            <input type="date" class="form-input associe-id-expiration" data-index="${i}" value="${expirationPieceVal}">
                        </div>
                    </div>
                    <div class="form-row section-physique" data-index="${i}" style="background:#eff6ff; padding:12px; border-radius:8px; border-left:4px solid #3b82f6;">
                        <div class="form-group">
                            <label>Régime matrimonial</label>
                            <input type="text" class="form-input associe-regime-matrimonial" data-index="${i}" value="${associe.regimeMatrimonial || ''}" placeholder="Séparation de biens, Communauté...">
                        </div>
                        <div class="form-group">
                            <label>Conjoint - Nom</label>
                            <input type="text" class="form-input associe-conjoint-nom" data-index="${i}" value="${associe.conjointNom || ''}">
                        </div>
                        <div class="form-group">
                            <label>Conjoint - Prénom</label>
                            <input type="text" class="form-input associe-conjoint-prenom" data-index="${i}" value="${associe.conjointPrenom || ''}">
                        </div>
                    </div>
                    </div>

                    <!-- Personne morale (forme juridique, adresse siège, représentant) - SIREN affiché au-dessus avec Raison sociale / SIRET -->
                    <div class="form-row section-morale" data-index="${i}" style="background:#ecfdf5; padding:12px; border-radius:8px; border-left:4px solid #10b981; ${associe.typeAssocie === 'morale' ? '' : 'display:none;'}">
                        <div class="form-group" style="flex: 1;">
                            <label>Forme juridique</label>
                            <input type="text" class="form-input associe-morale-forme" data-index="${i}" value="${associe.societeForme || ''}" placeholder="SARL, SAS, SA...">
                        </div>
                    </div>
                    <div class="form-row section-morale" data-index="${i}" style="background:#ecfdf5; padding:12px; border-radius:8px; border-left:4px solid #10b981; ${associe.typeAssocie === 'morale' ? '' : 'display:none;'}">
                        <div class="form-group" style="flex: 2;">
                            <label>Adresse du siège</label>
                            <input type="text" class="form-input associe-morale-adresse" data-index="${i}" value="${associe.societeAdresse || ''}">
                        </div>
                        <div class="form-group">
                            <label>Code postal</label>
                            <input type="text" class="form-input associe-morale-cp" data-index="${i}" value="${associe.societeCodePostal || ''}" maxlength="5">
                        </div>
                        <div class="form-group">
                            <label>Ville</label>
                            <input type="text" class="form-input associe-morale-ville" data-index="${i}" value="${associe.societeVille || ''}">
                        </div>
                    </div>
                    <div class="form-row section-morale" data-index="${i}" style="background:#ecfdf5; padding:12px; border-radius:8px; border-left:4px solid #10b981; ${associe.typeAssocie === 'morale' ? '' : 'display:none;'}">
                        <div class="form-group">
                            <label>Représentant - Nom</label>
                            <input type="text" class="form-input associe-morale-rep-nom" data-index="${i}" value="${associe.representantNom || ''}">
                        </div>
                        <div class="form-group">
                            <label>Représentant - Prénom</label>
                            <input type="text" class="form-input associe-morale-rep-prenom" data-index="${i}" value="${associe.representantPrenom || ''}">
                        </div>
                        <div class="form-group">
                            <label>Fonction</label>
                            <input type="text" class="form-input associe-morale-rep-fonction" data-index="${i}" value="${associe.representantFonction || ''}" placeholder="Gérant, Président...">
                        </div>
                    </div>

                    <!-- Adresse -->
                    <h5 style="color: var(--primary-color); margin: 16px 0 8px; font-size: 14px;">📍 Adresse</h5>
                    <div class="form-row">
                        <div class="form-group" style="flex: 2;">
                            <label>
                                Adresse
                            </label>
                            <input 
                                type="text" 
                                class="form-input associe-adresse" 
                                data-index="${i}"
                                value="${associe.adresse || ''}"
                                placeholder="Numéro et nom de rue"
                            >
                        </div>
                        <div class="form-group">
                            <label>
                                Code Postal
                            </label>
                            <input 
                                type="text" 
                                class="form-input associe-codepostal" 
                                data-index="${i}"
                                value="${associe.codePostal || ''}"
                                maxlength="5"
                                pattern="[0-9]{5}"
                            >
                        </div>
                        <div class="form-group">
                            <label>
                                Ville
                            </label>
                            <input 
                                type="text" 
                                class="form-input associe-ville" 
                                data-index="${i}"
                                value="${associe.ville || ''}"
                            >
                        </div>
                    </div>

                    <!-- Dates -->
                    <h5 style="color: var(--primary-color); margin: 16px 0 8px; font-size: 14px;">📅 Dates</h5>
                    <div class="form-row">
                        <div class="form-group">
                            <label for="associe-dateentree-${i}">Date d'Entrée</label>
                            <input 
                                type="date" 
                                id="associe-dateentree-${i}"
                                class="form-input associe-dateentree" 
                                data-index="${i}"
                                data-required="true"
                                value="${dateEntreeVal}"
                            >
                            <small class="associe-dateentree-error" data-index="${i}" style="display:none; color:#dc2626; font-size:12px; margin-top:4px;"></small>
                        </div>
                        <div class="form-group">
                            <label>Date de Sortie</label>
                            <input 
                                type="date" 
                                class="form-input associe-datesortie" 
                                data-index="${i}"
                                value="${dateSortieVal}"
                            >
                            <small style="color: var(--text-secondary); font-size: 11px;">Laisser vide si toujours associé</small>
                        </div>
                    </div>

                    <!-- Parts -->
                    <h5 style="color: var(--primary-color); margin: 16px 0 8px; font-size: 14px;">💰 Parts Sociales</h5>
                    <div class="form-row">
                        <div class="form-group">
                            <label for="associe-parts-${i}">Nombre de Parts</label>
                            <input 
                                type="number" 
                                id="associe-parts-${i}"
                                class="form-input associe-parts" 
                                data-index="${i}"
                                data-required="true"
                                value="${associe.nombreParts || ''}"
                                min="1"
                            >
                        </div>
                        <div class="form-group">
                            <label for="associe-montant-${i}">Valeur d’une Part (€)</label>
                            <input 
                                type="number" 
                                id="associe-montant-${i}"
                                class="form-input associe-montant" 
                                data-index="${i}"
                                data-required="true"
                                value="${associe.montantParts || ''}"
                                step="0.01"
                                min="0"
                                readonly
                            >
                            <small style="color: var(--text-secondary); font-size: 11px;">Calculé automatiquement: Capital / Total parts</small>
                        </div>
                        <div class="form-group">
                            <label>% Capital (auto)</label>
                            <input type="number" class="form-input associe-pct-capital" data-index="${i}" value="${associe.pourcentageCapital || ''}" step="0.01" min="0" max="100" readonly>
                        </div>
                        <div class="form-group">
                            <label>% Droits de vote (auto)</label>
                            <input type="number" class="form-input associe-pct-vote" data-index="${i}" value="${associe.pourcentageDroitsVote || ''}" step="0.01" min="0" max="100" readonly>
                        </div>
                        <div class="form-group">
                            <label>Valeur totale des parts (€)</label>
                            <input type="number" class="form-input associe-valeur-totale" data-index="${i}" value="${associe.valeurTotaleParts || ''}" step="0.01" min="0" readonly>
                        </div>
                    </div>

                    <!-- Véhicule (présence uniquement, détails dans l'onglet Véhicules) -->
                    <h5 style="color: var(--primary-color); margin: 16px 0 8px; font-size: 14px;">🚗 Véhicule</h5>
                    <div class="form-row">
                        <div class="form-group">
                            <label>Utilise un véhicule ?</label>
                            <select class="form-select associe-vehicule-utilise" data-index="${i}">
                                <option value="Non" ${associe.utiliseVehicule === 'Non' ? 'selected' : ''}>Non</option>
                                <option value="Oui" ${associe.utiliseVehicule === 'Oui' ? 'selected' : ''}>Oui</option>
                            </select>
                        </div>
                        <div class="form-group" style="align-self: end;">
                            <small style="color: var(--text-secondary);">Les détails sont à remplir dans l'onglet "Véhicules".</small>
                        </div>
                    </div>

                </div>
            `;
        }

        container.innerHTML = html;

        // Ajouter les événements pour calcul temps réel
        this.initCalculRepartition();
        // Calcul initial des montants à partir du capital
        this.computeMontantsFromCapital();
        // Écouter les changements du capital social pour recalcule auto
        this.initCapitalListeners();

        // Toggle affichage données véhicule
        container.querySelectorAll('.associe-vehicule-utilise').forEach(select => {
            select.addEventListener('change', (e) => {
                // Mettre à jour la visibilité du menu Véhicules en fonction de la présence
                if (typeof updateVehiculesMenuVisibility === 'function') {
                    updateVehiculesMenuVisibility();
                }
            });
        });

        // Toggle type d'associé (physique/morale)
        container.querySelectorAll('.associe-type').forEach(select => {
            select.addEventListener('change', (e) => {
                const index = e.currentTarget.getAttribute('data-index');
                const isMorale = e.currentTarget.value === 'morale';
                const sectionPhysiques = container.querySelectorAll(`.section-physique[data-index="${index}"]`);
                const sectionMorales = container.querySelectorAll(`.section-morale[data-index="${index}"]`);
                sectionPhysiques.forEach(s => s.style.display = isMorale ? 'none' : '');
                sectionMorales.forEach(s => s.style.display = isMorale ? '' : 'none');
                // Si personne physique : afficher le bloc optionnel (ID/conjoint) seulement si la case est cochée
                if (!isMorale) {
                    const toggleCb = container.querySelector(`.associe-toggle-id-conjoint[data-index="${index}"]`);
                    const optBlock = container.querySelector(`.associe-optionnel-id-conjoint-fields[data-index="${index}"]`);
                    if (optBlock) optBlock.style.display = (toggleCb && toggleCb.checked) ? '' : 'none';
                }

                // Mettre à jour le visuel de la carte (bordure, badge, icône, header)
                const card = container.querySelector(`.associe-card[data-index="${index}"]`);
                const chip = container.querySelector(`.associe-type-chip[data-index="${index}"]`);
                const icon = container.querySelector(`.associe-type-icon[data-index="${index}"]`);
                const header = card?.querySelector('.associe-card-header');
                if (card) {
                    card.style.borderLeftColor = isMorale ? '#10b981' : '#3b82f6';
                }
                if (chip) {
                    chip.textContent = isMorale ? 'Personne morale' : 'Personne physique';
                    chip.style.background = isMorale ? '#d1fae5' : '#dbeafe';
                    chip.style.borderColor = isMorale ? '#34d399' : '#60a5fa';
                    chip.style.color = isMorale ? '#065f46' : '#1e3a8a';
                }
                if (icon) {
                    icon.textContent = isMorale ? '🏢' : '👤';
                }
                if (header) {
                    header.style.background = isMorale ? 'linear-gradient(90deg,#ecfdf5,#ffffff)' : 'linear-gradient(90deg,#eff6ff,#ffffff)';
                    const title = header.querySelector('h4');
                    if (title) title.style.color = isMorale ? '#065f46' : '#1e40af';
                }

                // Mettre à jour le fond global de la vue Associés
                if (typeof updateAssociesViewBackground === 'function') {
                    updateAssociesViewBackground();
                }
                // Lier au SIRET principal : lorsqu'on passe en personne morale, pré-remplir le SIRET si vide
                if (isMorale) {
                    const siretInput = container.querySelector(`.associe-morale-siret[data-index="${index}"]`);
                    const sirenInput = container.querySelector(`.associe-morale-siren[data-index="${index}"]`);
                    const siretVal = (siretInput && siretInput.value) ? String(siretInput.value).replace(/\D/g, '') : '';
                    if (siretVal.length !== 14 && typeof window.currentAdmin !== 'undefined' && window.currentAdmin && window.currentAdmin.societe) {
                        const ex = window.currentAdmin.societe.getExerciceActif && window.currentAdmin.societe.getExerciceActif();
                        const siretPrincipal = (ex && ex.juridique && ex.juridique.siret) ? String(ex.juridique.siret).replace(/\D/g, '') : '';
                        if (siretPrincipal.length === 14 && siretPrincipal !== '00000000000000') {
                            if (siretInput) { siretInput.value = siretPrincipal; siretInput.style.background = '#ecfdf5'; siretInput.style.color = '#065f46'; }
                            if (sirenInput) { sirenInput.value = siretPrincipal.slice(0, 9); sirenInput.style.background = '#ecfdf5'; sirenInput.style.color = '#065f46'; }
                        }
                    }
                }
            });
        });

        // Toggle optionnel : pièce d'identité, régime matrimonial, conjoint
        container.querySelectorAll('.associe-toggle-id-conjoint').forEach(cb => {
            cb.addEventListener('change', (e) => {
                const index = e.currentTarget.getAttribute('data-index');
                const block = container.querySelector(`.associe-optionnel-id-conjoint-fields[data-index="${index}"]`);
                if (block) block.style.display = e.currentTarget.checked ? '' : 'none';
            });
        });

        const lierSiretButtons = container.querySelectorAll('.btn-lier-siret');
        lierSiretButtons.forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.currentTarget.getAttribute('data-index'));
                this.rechercherSocieteParSiret(index);
            });
        });

        container.querySelectorAll('.btn-delier-one').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const index = parseInt(e.currentTarget.getAttribute('data-index'));
                const lienIndex = parseInt(e.currentTarget.getAttribute('data-lien-index'), 10);
                this.ouvrirModalDelierAssocie(index, lienIndex);
            });
        });

        // Si associé lié : fiche entièrement non modifiable (sauf Délier / Ajouter SIRET)
        container.querySelectorAll('.associe-card[data-associe-lie="true"]').forEach(card => {
            card.querySelectorAll('input, select').forEach(el => { el.disabled = true; });
            card.querySelectorAll('button:not(.btn-delier-one):not(.btn-lier-siret)').forEach(el => { el.disabled = true; });
        });

        container.querySelectorAll('.associe-dateentree').forEach(input => {
            input.addEventListener('input', () => this.verifierDateEntreeDansExercice(input, false));
            input.addEventListener('blur', () => this.verifierDateEntreeDansExercice(input, true));
            this.verifierDateEntreeDansExercice(input, false);
        });

        container.querySelectorAll('.associe-nom, .associe-prenom').forEach(input => {
            const index = input.getAttribute('data-index');
            if (index == null) return;
            input.addEventListener('input', () => this.mettreAJourTitreCarteAssocie(index));
        });

        // Afficher le widget de répartition
        document.getElementById('capitalWidget').classList.remove('hidden');

        // Calculer immédiatement
        this.calculerRepartitionCapital();

        // Animation
        const cards = container.querySelectorAll('.associe-card');
        cards.forEach((card, index) => {
            card.style.opacity = '0';
            card.style.transform = 'translateY(20px)';
            setTimeout(() => {
                card.style.transition = 'all 0.4s ease-out';
                card.style.opacity = '1';
                card.style.transform = 'translateY(0)';
            }, index * 100);
        });

        // Suppression des toasts de validation intermédiaires

        // Champs obligatoires associés gérés par InputManager (Gestion des champs de saisie)
        if (window.InputManager && !container.dataset.associesValidationBound) {
            const fieldRules = {};
            for (let idx = 0; idx < 50; idx++) {
                TabsManager.ASSOCIES_REQUIRED_FIELDS.forEach(f => {
                    fieldRules[f.id + '-' + idx] = f.rules;
                });
            }
            InputManager.bindValidation(container, fieldRules);
            container.dataset.associesValidationBound = 'true';
        }

        // Appliquer la validation visuelle aux nouveaux champs
        setTimeout(() => {
            if (typeof visualValidation !== 'undefined') {
                visualValidation.appliquerValidationVisuelle();
            }
        }, 500);
    }

    /**
     * Réagit aux changements de capital social dans les vues Juridique
     */
    initCapitalListeners() {
        const inputIds = ['capitalSocial', 'viewCapitalSocial'];
        inputIds.forEach(id => {
            const el = document.getElementById(id);
            if (el && !el.__associesCapitalBound) {
                el.addEventListener('input', () => {
                    this.computeMontantsFromCapital();
                    this.calculerRepartitionCapital();
                });
                el.__associesCapitalBound = true;
            }
        });
    }

    /**
     * Met à jour le titre de la carte associé (header) avec nom et prénom si renseignés.
     */
    mettreAJourTitreCarteAssocie(index) {
        const container = document.getElementById('associesContainer');
        if (!container) return;
        const num = parseInt(index, 10) + 1;
        const nomEl = container.querySelector(`.associe-nom[data-index="${index}"]`);
        const prenomEl = container.querySelector(`.associe-prenom[data-index="${index}"]`);
        const titleEl = container.querySelector(`.associe-card-title[data-index="${index}"]`);
        if (!titleEl) return;
        const nomTrim = (nomEl?.value || '').trim();
        const prenomTrim = (prenomEl?.value || '').trim();
        titleEl.textContent = (nomTrim && prenomTrim) ? `Associé ${num} - ${prenomTrim} ${nomTrim}` : `Associé ${num}`;
    }

    /**
     * Construire la liste des sociétés présentes dans la base (SIRET connu)
     * Sources : société principale (juridique), associés personne morale, établissements, participations
     */
    getSocietesBySiret() {
        if (typeof currentAdmin === 'undefined' || !currentAdmin || !currentAdmin.societe) return [];
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice) return [];
        const j = exercice.juridique || {};
        const list = [];

        function norm(s) {
            if (!s || typeof s !== 'string') return '';
            return s.replace(/\D/g, '').slice(0, 14);
        }

        if (j.siret && norm(j.siret).length === 14) {
            list.push({
                type: 'societe',
                label: (j.raisonSociale || 'Société principale') + ' (SIRET: ' + j.siret + ')',
                siret: norm(j.siret),
                denomination: j.raisonSociale || '',
                forme: j.formeJuridique || '',
                adresse: j.adresse || '',
                codePostal: j.codePostal || '',
                ville: j.ville || '',
                siren: (j.siret && j.siret.replace(/\D/g, '').length >= 9) ? j.siret.replace(/\D/g, '').slice(0, 9) : ''
            });
        }

        (j.associes || []).forEach((a, idx) => {
            const raw = typeof a.toJSON === 'function' ? a.toJSON() : a;
            if (raw.typeAssocie !== 'morale') return;
            const siret = raw.societeSIRET ? norm(raw.societeSIRET) : '';
            if (siret.length !== 14) return;
            list.push({
                type: 'associe',
                label: (raw.societeDenomination || 'Associé #' + (idx + 1)) + ' (SIRET: ' + (raw.societeSIRET || '') + ')',
                siret,
                denomination: raw.societeDenomination || '',
                forme: raw.societeForme || '',
                adresse: raw.societeAdresse || '',
                codePostal: raw.societeCodePostal || '',
                ville: raw.societeVille || '',
                siren: raw.societeSIREN || (siret.slice(0, 9))
            });
        });

        (j.etablissementsSecondaires || []).forEach((e, idx) => {
            if (!e.siret || norm(e.siret).length !== 14) return;
            list.push({
                type: 'etablissement',
                label: (e.denomination || 'Établissement #' + (idx + 1)) + ' (SIRET: ' + e.siret + ')',
                siret: norm(e.siret),
                denomination: e.denomination || '',
                forme: '',
                adresse: e.adresse || '',
                codePostal: e.codePostal || '',
                ville: e.ville || '',
                siren: norm(e.siret).slice(0, 9)
            });
        });

        (j.participations || []).forEach((p, idx) => {
            if (!p.siret || norm(p.siret).length !== 14) return;
            const isFiliale = p.role && String(p.role).toLowerCase().includes('filiale');
            const libelle = p.societe || ((isFiliale ? 'Filiale #' : 'Participation #') + (idx + 1));
            list.push({
                type: isFiliale ? 'filiale' : 'participation',
                label: libelle + ' (SIRET: ' + p.siret + ')',
                siret: norm(p.siret),
                denomination: p.societe || '',
                forme: p.forme || '',
                adresse: p.adresse || '',
                codePostal: p.codePostal || '',
                ville: p.ville || '',
                siren: p.siren || norm(p.siret).slice(0, 9)
            });
        });

        return list;
    }

    /**
     * Ouvrir la recherche par SIRET et lier la fiche associé à une société existante.
     * Les SIRET déjà liés à cet associé sont désactivés dans la liste (empêche doublon).
     */
    rechercherSocieteParSiret(associeIndex) {
        const societes = this.getSocietesBySiret();
        if (societes.length === 0) {
            (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                ? alerteManager.afficherAvertissement('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base. Renseignez d\'abord la société principale (Juridique), un associé personne morale, un établissement ou une filiale/participation.')
                : alert('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base.');
            return;
        }

        const siretDejaLies = new Set();
        let associeForCompletude = null;
        if (typeof currentAdmin !== 'undefined' && currentAdmin.societe) {
            const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
            if (exercice && exercice.juridique && exercice.juridique.associes && exercice.juridique.associes[associeIndex]) {
                const associe = exercice.juridique.associes[associeIndex];
                associeForCompletude = associe && typeof associe.toJSON === 'function' ? associe.toJSON() : associe;
                let liens = Array.isArray(associe.associeLiens) ? associe.associeLiens : [];
                if (liens.length === 0 && (associe.societeSIRET || associe.societeDenomination)) {
                    liens = [{ siret: associe.societeSIRET || '', denomination: associe.societeDenomination || '' }];
                }
                liens.forEach(l => { const n = this._normSiret(l.siret); if (n) siretDejaLies.add(n); });
            }
        }

        // Lier uniquement si le taux de complétion de l'associé est à 100 %
        if (associeForCompletude && typeof calculerCompletudeAssocie === 'function') {
            const completude = calculerCompletudeAssocie(associeForCompletude);
            if (completude !== 100) {
                (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                    ? alerteManager.afficherAvertissement('Vous ne pouvez lier un associé que lorsque sa fiche est complète à 100 %. Complétion actuelle : ' + completude + ' %. Renseignez tous les champs obligatoires puis réessayez.')
                    : alert('Complétion requise : 100 %. Actuelle : ' + completude + ' %.');
                return;
            }
        }

        const typeLabels = { societe: { icon: '🏢', text: 'Société principale' }, associe: { icon: '👥', text: 'Associé' }, etablissement: { icon: '🏭', text: 'Établissement' }, filiale: { icon: '🏛️', text: 'Filiale' }, participation: { icon: '🤝', text: 'Participation' } };

        const modalId = 'modalLierSiret';
        let modal = document.getElementById(modalId);
        if (modal) modal.remove();
        modal = document.createElement('div');
        modal.id = modalId;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Choisir une société existante');
        modal.className = 'lier-siret-overlay';
        modal.style.cssText = 'position:fixed;inset:0;background:var(--bg-overlay,rgba(15,23,42,0.4));backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:10000;padding:20px;animation:fadeIn 0.2s ease;';

        const box = document.createElement('div');
        box.className = 'lier-siret-dialog';
        box.style.cssText = 'background:var(--bg-card,#fff);border-radius:16px;box-shadow:var(--shadow-2xl,0 30px 60px rgba(0,0,0,0.2));max-width:520px;width:100%;max-height:85vh;overflow:hidden;display:flex;flex-direction:column;border:1px solid var(--border-color,rgba(0,0,0,0.08));';

        const header = document.createElement('div');
        header.className = 'lier-siret-header';
        header.style.cssText = 'padding:20px 24px;border-bottom:1px solid var(--border-color,#e5e7eb);background:linear-gradient(135deg,var(--primary-50,#faf5ff) 0%, transparent 100%);';
        header.innerHTML = '<div style="display:flex;align-items:center;gap:12px;"><span style="font-size:24px;">🔗</span><div><h3 style="margin:0;font-size:18px;font-weight:700;color:var(--text-primary,#1e293b);">Lier à une société existante</h3><p style="margin:4px 0 0;font-size:13px;color:var(--text-secondary,#64748b);">Choisissez une entrée déjà enregistrée. Les SIRET déjà liés à cet associé sont désactivés (pas de doublon).</p></div></div>';

        const inputWrap = document.createElement('div');
        inputWrap.style.cssText = 'padding:16px 24px;';
        const searchLabel = document.createElement('label');
        searchLabel.setAttribute('for', 'lierSiretSearch');
        searchLabel.style.cssText = 'display:block;font-size:12px;font-weight:600;color:var(--text-secondary,#64748b);margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em;';
        searchLabel.textContent = 'Rechercher';
        const searchInput = document.createElement('input');
        searchInput.id = 'lierSiretSearch';
        searchInput.type = 'text';
        searchInput.placeholder = 'Nom, dénomination ou SIRET (14 chiffres)…';
        searchInput.setAttribute('autocomplete', 'off');
        searchInput.style.cssText = 'width:100%;padding:12px 14px;border:1px solid var(--border-color,#e2e8f0);border-radius:10px;font-size:14px;background:var(--bg-primary,#fff);transition:border-color 0.2s,box-shadow 0.2s;';
        searchInput.addEventListener('focus', function() { this.style.borderColor = 'var(--primary-color,#5b21b6)'; this.style.boxShadow = '0 0 0 3px rgba(91,33,182,0.15)'; });
        searchInput.addEventListener('blur', function() { this.style.borderColor = ''; this.style.boxShadow = ''; });
        inputWrap.appendChild(searchLabel);
        inputWrap.appendChild(searchInput);

        const countWrap = document.createElement('div');
        countWrap.style.cssText = 'padding:0 24px 8px;font-size:12px;color:var(--text-secondary,#64748b);';
        const listWrap = document.createElement('div');
        listWrap.setAttribute('role', 'list');
        listWrap.style.cssText = 'overflow-y:auto;padding:8px 24px 24px;flex:1;min-height:200px;';

        const footer = document.createElement('div');
        footer.style.cssText = 'padding:16px 24px;border-top:1px solid var(--border-color,#e5e7eb);background:var(--bg-light,#f8fafc);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;';
        const btnLierSelection = document.createElement('button');
        btnLierSelection.type = 'button';
        btnLierSelection.className = 'btn btn-primary btn-sm';
        btnLierSelection.textContent = 'Lier les sociétés sélectionnées';
        btnLierSelection.disabled = true;
        footer.appendChild(btnLierSelection);
        const btnAnnuler = document.createElement('button');
        btnAnnuler.type = 'button';
        btnAnnuler.className = 'btn btn-secondary btn-sm';
        btnAnnuler.textContent = 'Annuler';
        btnAnnuler.addEventListener('click', () => { modal.remove(); document.body.style.overflow = ''; });
        footer.appendChild(btnAnnuler);

        const selectedSiretNorms = new Set();
        const selectedSocietesList = [];
        const updateFooterBtn = () => {
            const n = selectedSocietesList.length;
            if (btnLierSelection) {
                btnLierSelection.textContent = n === 0 ? 'Lier les sociétés sélectionnées' : (n === 1 ? 'Lier 1 société sélectionnée' : 'Lier ' + n + ' sociétés sélectionnées');
                btnLierSelection.disabled = n === 0;
            }
        };

        btnLierSelection.addEventListener('click', () => {
            if (selectedSocietesList.length === 0) return;
            this.appliquerSocietesSurAssocie(associeIndex, selectedSocietesList);
            modal.remove();
            document.body.style.overflow = '';
            if (typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) alerteManager.afficherSucces(selectedSocietesList.length === 1 ? '1 SIRET lié.' : selectedSocietesList.length + ' SIRET liés.');
        });

        const renderList = (filter) => {
            const text = (filter || '').toLowerCase().trim();
            const filtered = text ? societes.filter(s => (s.label || '').toLowerCase().includes(text) || (s.siret || '').includes(text.replace(/\D/g, ''))) : societes;
            listWrap.innerHTML = '';
            const info = typeLabels;
            if (filtered.length === 0) {
                listWrap.innerHTML = '<div style="text-align:center;padding:32px 16px;color:var(--text-secondary,#64748b);"><p style="margin:0 0 8px;font-size:15px;">Aucun résultat</p><p style="margin:0;font-size:13px;">Modifiez le filtre ou vérifiez le SIRET.</p></div>';
                countWrap.textContent = '0 société affichée';
                updateFooterBtn();
                return;
            }
            countWrap.textContent = filtered.length === 1 ? '1 société trouvée' : filtered.length + ' sociétés trouvées';
            filtered.forEach(s => {
                const tl = info[s.type] || { icon: '🏢', text: 'Société' };
                const siretNorm = this._normSiret(s.siret);
                const dejaLie = siretNorm && siretDejaLies.has(siretNorm);
                const selected = selectedSiretNorms.has(siretNorm);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.setAttribute('role', 'listitem');
                btn.className = 'lier-siret-item';
                btn.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:14px 16px;margin-bottom:8px;border:2px solid ' + (selected ? 'var(--primary-color,#5b21b6)' : 'var(--border-color,#e2e8f0)') + ';border-radius:10px;background:' + (selected ? 'var(--primary-50,#faf5ff)' : 'var(--bg-primary,#fff)') + ';font-size:14px;transition:all 0.2s;box-sizing:border-box;' + (dejaLie ? 'cursor:not-allowed;opacity:0.7;' : 'cursor:pointer;');
                btn.disabled = dejaLie;
                btn.innerHTML = (dejaLie ? '' : '<span style="flex-shrink:0;font-size:18px;">' + (selected ? '☑' : '☐') + '</span>') + '<div style="flex:1;min-width:0;"><div style="display:flex;align-items:flex-start;gap:12px;"><span style="font-size:20px;flex-shrink:0;">' + tl.icon + '</span><div style="flex:1;min-width:0;"><div style="font-weight:600;color:var(--text-primary,#1e293b);margin-bottom:4px;">' + (s.denomination || 'Sans dénomination') + (dejaLie ? ' <span style="font-size:11px;color:#64748b;font-weight:normal;">(Déjà lié)</span>' : '') + '</div><div style="font-family:monospace;font-size:12px;color:var(--text-secondary,#64748b);margin-bottom:6px;">SIRET ' + (s.siret || '') + '</div><span style="display:inline-block;font-size:11px;padding:2px 8px;border-radius:6px;background:var(--primary-100,#f3e8ff);color:var(--primary-dark,#4c1d95);font-weight:600;">' + tl.icon + ' ' + tl.text + '</span></div></div></div>';
                if (!dejaLie) {
                    btn.addEventListener('mouseenter', () => { if (!selectedSiretNorms.has(siretNorm)) { btn.style.background = 'var(--primary-50,#faf5ff)'; btn.style.borderColor = 'var(--primary-200,#e9d5ff)'; } });
                    btn.addEventListener('mouseleave', () => { if (!selectedSiretNorms.has(siretNorm)) { btn.style.background = ''; btn.style.borderColor = ''; } });
                    btn.addEventListener('click', () => {
                        if (selectedSiretNorms.has(siretNorm)) {
                            selectedSiretNorms.delete(siretNorm);
                            const idx = selectedSocietesList.findIndex(sel => this._normSiret(sel.siret) === siretNorm);
                            if (idx >= 0) selectedSocietesList.splice(idx, 1);
                        } else {
                            selectedSiretNorms.add(siretNorm);
                            selectedSocietesList.push(s);
                        }
                        renderList(searchInput.value);
                        updateFooterBtn();
                    });
                } else {
                    btn.setAttribute('title', 'Ce SIRET est déjà lié à cet associé.');
                }
                listWrap.appendChild(btn);
            });
            updateFooterBtn();
        };
        renderList('');
        searchInput.addEventListener('input', () => renderList(searchInput.value));

        box.appendChild(header);
        box.appendChild(inputWrap);
        box.appendChild(countWrap);
        box.appendChild(listWrap);
        box.appendChild(footer);
        modal.appendChild(box);

        modal.addEventListener('click', (e) => { if (e.target === modal) { modal.remove(); document.body.style.overflow = ''; } });
        const closeModal = () => { modal.remove(); document.body.style.overflow = ''; };
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); closeModal(); } });
        document.body.style.overflow = 'hidden';
        document.body.appendChild(modal);
        setTimeout(() => searchInput.focus(), 50);
    }

    /**
     * Normaliser un SIRET pour comparaison (14 chiffres)
     */
    _normSiret(s) {
        return String(s || '').replace(/\D/g, '').slice(0, 14);
    }

    /**
     * Interdit de lier une fiche établissement au même SIRET qu’elle porte déjà (pas de liaison « à soi-même »).
     */
    isEtablissementSelfSiretLink(etabIndex, societe) {
        const siretNorm = this._normSiret(societe && societe.siret);
        if (!siretNorm || siretNorm.length !== 14) return false;
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return false;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.etablissementsSecondaires) return false;
        const etab = exercice.juridique.etablissementsSecondaires[etabIndex];
        if (!etab) return false;
        const own = this._normSiret(etab.siret || '');
        return own.length === 14 && own === siretNorm;
    }

    /**
     * Appliquer plusieurs sociétés sur un associé (ajouter chaque SIRET à la liste des liens).
     */
    appliquerSocietesSurAssocie(associeIndex, societes) {
        const list = Array.isArray(societes) ? societes : [societes];
        list.forEach(s => this.appliquerSocieteSurAssocie(associeIndex, s));
    }

    /**
     * Appliquer les données d'une société (issue de la base) : ajouter ce SIRET à la liste des liens de l'associé.
     * Vérification des doublons : si le SIRET est déjà lié (comparaison normalisée 14 chiffres), ne rien faire.
     */
    appliquerSocieteSurAssocie(associeIndex, societe) {
        const siretNorm = this._normSiret(societe.siret);
        if (!siretNorm || siretNorm.length < 14) return;
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.associes || !exercice.juridique.associes[associeIndex]) return;
        const associe = exercice.juridique.associes[associeIndex];
        if (!Array.isArray(associe.associeLiens)) associe.associeLiens = [];
        if (associe.associeLiens.length === 0 && (associe.societeSIRET || associe.societeDenomination)) {
            associe.associeLiens.push({ siret: associe.societeSIRET || '', denomination: associe.societeDenomination || '' });
        }
        const dejaPresent = associe.associeLiens.some(l => this._normSiret(l.siret) === siretNorm);
        if (dejaPresent) return;
        associe.associeLiens.push({ siret: societe.siret || '', denomination: societe.denomination || '' });
        associe.associeLie = true;
        const first = associe.associeLiens[0];
        associe.societeDenomination = first.denomination || '';
        associe.societeSIRET = first.siret || '';
        associe.societeSIREN = (first.siret || '').replace(/\D/g, '').slice(0, 9);
        if (typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        const n = exercice.juridique.nombreAssocies || exercice.juridique.associes.length;
        this.chargerAssociesData(exercice.juridique.associes);
        this.genererFormulairesAssocies(n);
        const denom = document.querySelector(`.associe-morale-denom[data-index="${associeIndex}"]`);
        const siret = document.querySelector(`.associe-morale-siret[data-index="${associeIndex}"]`);
        const siren = document.querySelector(`.associe-morale-siren[data-index="${associeIndex}"]`);
        if (denom) denom.value = societe.denomination || '';
        if (siret) siret.value = societe.siret || '';
        if (siren) siren.value = (societe.siret || '').replace(/\D/g, '').slice(0, 9);
        if (typeof visualValidation !== 'undefined') visualValidation.appliquerValidationVisuelle();
    }

    /**
     * Vérifier si une date (YYYY-MM-DD) est comprise dans au moins un exercice comptable de la société
     */
    dateEntreeDansUnExercice(dateStr) {
        if (!dateStr || typeof dateStr !== 'string') return true;
        const d = dateStr.trim();
        if (d.length === 0) return true;
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe || !currentAdmin.societe.exercices) return true;
        const exercices = currentAdmin.societe.exercices || [];
        if (exercices.length === 0) return false;
        const dateEntree = new Date(d);
        if (isNaN(dateEntree.getTime())) return false;
        for (let i = 0; i < exercices.length; i++) {
            const ex = exercices[i];
            const debut = ex.dateDebut ? new Date(ex.dateDebut) : null;
            const fin = ex.dateFin ? new Date(ex.dateFin) : null;
            if (debut && fin && !isNaN(debut.getTime()) && !isNaN(fin.getTime())) {
                if (dateEntree >= debut && dateEntree <= fin) return true;
            }
        }
        return false;
    }

    /**
     * Afficher ou masquer le message d'erreur sous le champ Date d'Entrée selon les EXERCICES.
     * Si showAvertissement est true et que la date est invalide, affiche aussi une notification d'avertissement.
     */
    verifierDateEntreeDansExercice(inputEl, showAvertissement) {
        if (!inputEl) return;
        const index = inputEl.getAttribute('data-index');
        const errorEl = document.querySelector(`.associe-dateentree-error[data-index="${index}"]`);
        if (!errorEl) return;
        const value = (inputEl.value || '').trim();
        if (value.length === 0) {
            errorEl.style.display = 'none';
            errorEl.textContent = '';
            return;
        }
        if (this.dateEntreeDansUnExercice(value)) {
            errorEl.style.display = 'none';
            errorEl.textContent = '';
        } else {
            errorEl.textContent = 'La date d\'entrée doit être comprise dans un exercice comptable existant.';
            errorEl.style.display = 'block';
            if (showAvertissement) {
                if (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement) {
                    alerteManager.afficherAvertissement('La date d\'entrée doit être comprise dans un exercice comptable existant. Vérifiez la vue EXERCICES.');
                }
            }
        }
    }

    /**
     * Ouvrir la modale de confirmation pour délier un SIRET lié (mot de passe administrateur requis).
     * lienIndex : index du lien à supprimer dans associeLiens ; si undefined, supprime tous les liens.
     */
    ouvrirModalDelierAssocie(associeIndex, lienIndex) {
        const modalId = 'modalDelierAssocie';
        let modal = document.getElementById(modalId);
        if (modal) modal.remove();
        modal = document.createElement('div');
        modal.id = modalId;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Délier le SIRET');
        modal.style.cssText = 'position:fixed;inset:0;background:var(--bg-overlay,rgba(15,23,42,0.4));display:flex;align-items:center;justify-content:center;z-index:10001;padding:20px;';
        const box = document.createElement('div');
        box.style.cssText = 'background:var(--bg-card,#fff);border-radius:16px;box-shadow:var(--shadow-2xl);max-width:400px;width:100%;padding:24px;border:1px solid var(--border-color);';
        const titre = typeof lienIndex === 'number' ? 'Délier ce SIRET' : 'Délier l\'associé';
        const desc = typeof lienIndex === 'number' ? 'Pour retirer ce SIRET de la liste des liens, saisissez le mot de passe de l\'administrateur.' : 'Pour délier cet associé et pouvoir le modifier, saisissez le mot de passe de l\'administrateur.';
        box.innerHTML = '<h3 style="margin:0 0 12px;font-size:18px;">' + titre + '</h3><p style="margin:0 0 16px;font-size:14px;color:var(--text-secondary);">' + desc + '</p><label style="display:block;font-size:12px;font-weight:600;margin-bottom:6px;">Mot de passe</label><input type="password" id="delierAssociePassword" placeholder="Mot de passe administrateur" style="width:100%;padding:12px;border:1px solid var(--border-color);border-radius:8px;font-size:14px;margin-bottom:8px;"><small id="delierAssociePasswordError" style="display:none;color:#dc2626;font-size:12px;"></small><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;">';
        const btnAnnuler = document.createElement('button');
        btnAnnuler.type = 'button';
        btnAnnuler.className = 'btn btn-secondary btn-sm';
        btnAnnuler.textContent = 'Annuler';
        const btnConfirmer = document.createElement('button');
        btnConfirmer.type = 'button';
        btnConfirmer.className = 'btn btn-primary btn-sm';
        btnConfirmer.textContent = 'Confirmer';
        box.querySelector('div').appendChild(btnAnnuler);
        box.querySelector('div').appendChild(btnConfirmer);
        modal.appendChild(box);
        document.body.appendChild(modal);
        const pwdInput = document.getElementById('delierAssociePassword');
        const errEl = document.getElementById('delierAssociePasswordError');
        const closeModal = () => { modal.remove(); };
        btnAnnuler.addEventListener('click', closeModal);
        btnConfirmer.addEventListener('click', () => {
            const saisi = (pwdInput.value || '').trim();
            const stored = typeof getCurrentUserPassword === 'function' ? getCurrentUserPassword() : (window.getCurrentUserPassword && window.getCurrentUserPassword());
            if (!saisi) {
                if (errEl) { errEl.textContent = 'Veuillez saisir le mot de passe.'; errEl.style.display = 'block'; }
                return;
            }
            if (stored === undefined || stored === null) {
                if (errEl) { errEl.textContent = 'Impossible de vérifier le mot de passe.'; errEl.style.display = 'block'; }
                return;
            }
            if (saisi !== stored) {
                if (errEl) { errEl.textContent = 'Mot de passe incorrect.'; errEl.style.display = 'block'; }
                return;
            }
            closeModal();
            this.delierAssocie(associeIndex, lienIndex);
        });
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
        setTimeout(() => pwdInput && pwdInput.focus(), 50);
    }

    /**
     * Délier un ou tous les SIRET(s) d'un associé (après confirmation mot de passe).
     * lienIndex : index dans associeLiens à supprimer ; si undefined, supprime tous les liens.
     */
    delierAssocie(associeIndex, lienIndex) {
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.associes || !exercice.juridique.associes[associeIndex]) return;
        const associe = exercice.juridique.associes[associeIndex];
        if (Array.isArray(associe.associeLiens)) {
            if (typeof lienIndex === 'number' && lienIndex >= 0 && lienIndex < associe.associeLiens.length) {
                associe.associeLiens.splice(lienIndex, 1);
            } else {
                associe.associeLiens.length = 0;
            }
        }
        if (!associe.associeLiens || associe.associeLiens.length === 0) {
            associe.associeLie = false;
            associe.societeDenomination = '';
            associe.societeSIRET = '';
            associe.societeSIREN = '';
        } else {
            const first = associe.associeLiens[0];
            associe.societeDenomination = first.denomination || '';
            associe.societeSIRET = first.siret || '';
            associe.societeSIREN = (first.siret || '').replace(/\D/g, '').slice(0, 9);
        }
        if (typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        const n = exercice.juridique.nombreAssocies || exercice.juridique.associes.length;
        this.chargerAssociesData(exercice.juridique.associes);
        this.genererFormulairesAssocies(n);
        if (typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) alerteManager.afficherSucces(associe.associeLiens && associe.associeLiens.length > 0 ? 'SIRET délié.' : 'Associé délié. Vous pouvez à présent le modifier.');
    }

    /**
     * Ajoute un SIRET à un établissement en mémoire (sans sauvegarde ni rafraîchissement).
     * @returns {boolean} true si un nouveau lien a été ajouté
     */
    _applySocieteToEtablissementCore(etabIndex, societe) {
        const siretNorm = this._normSiret(societe.siret);
        if (!siretNorm || siretNorm.length < 14) return false;
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return false;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.etablissementsSecondaires || !exercice.juridique.etablissementsSecondaires[etabIndex]) return false;
        const etab = exercice.juridique.etablissementsSecondaires[etabIndex];
        if (this.isEtablissementSelfSiretLink(etabIndex, societe)) return false;
        if (!Array.isArray(etab.etablissementLiens)) etab.etablissementLiens = [];
        if (etab.etablissementLiens.length === 0 && (etab.siret || etab.denomination)) {
            etab.etablissementLiens.push({ siret: etab.siret || '', denomination: etab.denomination || '' });
        }
        if (etab.etablissementLiens.some(l => this._normSiret(l.siret) === siretNorm)) return false;
        etab.etablissementLiens.push({ siret: societe.siret || '', denomination: societe.denomination || '' });
        etab.etablissementLie = true;
        const first = etab.etablissementLiens[0];
        etab.denomination = first.denomination || '';
        etab.siret = first.siret || '';
        return true;
    }

    _persistEtablissementsLiensAfterBatch() {
        if (typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        try {
            if (typeof window.SaveManager !== 'undefined' && SaveManager.scheduleSaveView) {
                SaveManager.scheduleSaveView('etablissements', { delayMs: 0 });
                if (typeof SaveManager.flushScheduledSaves === 'function') SaveManager.flushScheduledSaves();
            }
        } catch (e) {
            console.warn('_persistEtablissementsLiensAfterBatch SaveManager', e);
        }
        if (typeof window.refreshEtablissementsView === 'function') window.refreshEtablissementsView();
        if (typeof window.refreshLiensEtablissementsHubIfOpen === 'function') window.refreshLiensEtablissementsHubIfOpen();
    }

    /**
     * Appliquer une société (SIRET) sur un établissement : ajouter à etablissementLiens et mettre à jour siret/denomination.
     * @param {boolean} [skipPersist] — si true, pas de save / refresh (lot interne).
     */
    appliquerSocieteSurEtablissement(etabIndex, societe, silent, skipPersist) {
        const added = this._applySocieteToEtablissementCore(etabIndex, societe);
        if (!added) return;
        if (!skipPersist) {
            this._persistEtablissementsLiensAfterBatch();
            if (!silent && typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) alerteManager.afficherSucces('Établissement lié au SIRET.');
        }
    }

    /**
     * Appliquer plusieurs sociétés sur un établissement.
     */
    appliquerSocietesSurEtablissement(etabIndex, societes) {
        const list = Array.isArray(societes) ? societes : [societes];
        let n = 0;
        list.forEach(s => {
            if (this._applySocieteToEtablissementCore(etabIndex, s)) n++;
        });
        if (n > 0) {
            this._persistEtablissementsLiensAfterBatch();
            if (typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) {
                alerteManager.afficherSucces(n === 1 ? '1 SIRET lié.' : n + ' SIRET liés.');
            }
        }
        return n;
    }

    /**
     * Même jeu de SIRET sur plusieurs établissements (gain de temps : une validation, une sauvegarde).
     * @param {number[]} etabIndices
     * @param {object[]} societes
     * @returns {number} nombre de nouveaux liens créés
     */
    appliquerSocietesSurEtablissementsBulk(etabIndices, societes) {
        const idxs = Array.isArray(etabIndices) ? etabIndices.slice() : [etabIndices];
        const list = Array.isArray(societes) ? societes : [societes];
        let added = 0;
        idxs.forEach(ei => {
            list.forEach(s => {
                if (this._applySocieteToEtablissementCore(ei, s)) added++;
            });
        });
        if (added > 0) {
            this._persistEtablissementsLiensAfterBatch();
            if (typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) {
                const ne = idxs.length;
                const ns = list.length;
                const msg = ne > 1
                    ? added + ' lien(s) créé(s) sur ' + ne + ' établissement(s) (' + ns + ' SIRET sélectionné(s)).'
                    : (added === 1 ? '1 SIRET lié.' : added + ' SIRET liés.');
                alerteManager.afficherSucces(msg);
            }
        }
        return added;
    }

    /**
     * Contrôles avant ouverture de la vue « Lier l'établissement » ; enregistre l'index puis showView.
     */
    rechercherSocieteParSiretPourEtablissement(etabIndex) {
        const societes = this.getSocietesBySiret();
        if (societes.length === 0) {
            (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                ? alerteManager.afficherAvertissement('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base.')
                : alert('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base.');
            return;
        }
        let etabForCompletude = null;
        if (typeof currentAdmin !== 'undefined' && currentAdmin.societe) {
            const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
            if (exercice && exercice.juridique && exercice.juridique.etablissementsSecondaires && exercice.juridique.etablissementsSecondaires[etabIndex]) {
                etabForCompletude = exercice.juridique.etablissementsSecondaires[etabIndex];
            }
        }
        if (etabForCompletude && typeof calculerCompletudeEtablissement === 'function') {
            const completude = calculerCompletudeEtablissement(etabForCompletude);
            if (completude !== 100) {
                (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                    ? alerteManager.afficherAvertissement('Lier possible uniquement lorsque la fiche établissement est complète à 100 %. Complétion actuelle : ' + completude + ' %.')
                    : alert('Complétion requise : 100 %. Actuelle : ' + completude + ' %.');
                return;
            }
        }
        if (typeof window !== 'undefined') {
            window.__lierEtablissementIndex = etabIndex;
            window.__lierEtablissementIndices = [etabIndex];
        }
        if (typeof showView === 'function') {
            showView('lierEtablissementSociete');
        }
    }

    /**
     * Ouvre la vue de liaison pour plusieurs établissements autonomes à 100 % (mêmes SIRET appliqués à tous).
     * @param {number[]} etabIndices
     */
    rechercherSocieteParSiretPourEtablissements(etabIndices) {
        const raw = Array.isArray(etabIndices) ? etabIndices : [];
        const uniq = Array.from(new Set(raw.map(i => Number(i)).filter(i => Number.isFinite(i) && i >= 0)));
        if (uniq.length === 0) {
            (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                ? alerteManager.afficherAvertissement('Sélectionnez au moins une fiche établissement.')
                : alert('Sélectionnez au moins une fiche établissement.');
            return;
        }
        const societes = this.getSocietesBySiret();
        if (societes.length === 0) {
            (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                ? alerteManager.afficherAvertissement('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base.')
                : alert('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base.');
            return;
        }
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.etablissementsSecondaires) return;
        const etabs = exercice.juridique.etablissementsSecondaires;
        const invalid = [];
        for (let k = 0; k < uniq.length; k++) {
            const i = uniq[k];
            const etab = etabs[i];
            if (!etab) {
                invalid.push('Fiche n°' + (i + 1) + ' : introuvable');
                continue;
            }
            const liens = Array.isArray(etab.etablissementLiens) ? etab.etablissementLiens : [];
            const lie = liens.length > 0 || etab.etablissementLie === true || etab.etablissementLie === 'true';
            if (lie) invalid.push('Fiche n°' + (i + 1) + ' : déjà liée (déliez d’abord ou traitez-la seule)');
            else if (typeof calculerCompletudeEtablissement === 'function' && calculerCompletudeEtablissement(etab) !== 100) {
                invalid.push('Fiche n°' + (i + 1) + ' : complétion ≠ 100 %');
            }
        }
        if (invalid.length > 0) {
            (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                ? alerteManager.afficherAvertissement('Liaison en lot impossible :\n' + invalid.join('\n'))
                : alert(invalid.join('\n'));
            return;
        }
        if (typeof window !== 'undefined') {
            window.__lierEtablissementIndices = uniq;
            window.__lierEtablissementIndex = uniq[0];
        }
        if (typeof showView === 'function') {
            showView('lierEtablissementSociete');
        }
    }

    /**
     * Monte le panneau de recherche / sélection SIRET dans un conteneur (vue dashboard dédiée).
     * @param {HTMLElement} parentEl
     * @param {number|number[]} etabIndex — un index ou plusieurs (liaison en lot)
     * @param {{ onCancel?: function():void, onLinked?: function():void }} [callbacks]
     */
    mountLierSiretEtablissementPanel(parentEl, etabIndex, callbacks) {
        const onCancel = callbacks && typeof callbacks.onCancel === 'function' ? callbacks.onCancel : function() {};
        const onLinked = callbacks && typeof callbacks.onLinked === 'function' ? callbacks.onLinked : function() {};
        if (!parentEl) return;
        parentEl.innerHTML = '';

        const societes = this.getSocietesBySiret();
        const etabIndices = (Array.isArray(etabIndex) ? etabIndex : [etabIndex]).map(n => Number(n)).filter(n => Number.isFinite(n) && n >= 0);
        if (etabIndices.length === 0) return;
        const bulk = etabIndices.length > 1;
        const selfTm = this;

        const getExerciceEtabs = () => {
            if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return null;
            const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
            if (!exercice || !exercice.juridique || !exercice.juridique.etablissementsSecondaires) return null;
            return exercice.juridique.etablissementsSecondaires;
        };
        /** SIRET déjà présent sur chaque fiche cible → inutile de le proposer. */
        const siretLieSurToutesLesFiches = (siretNorm) => {
            if (!siretNorm) return true;
            const arr = getExerciceEtabs();
            if (!arr) return true;
            return etabIndices.every(ei => {
                const etab = arr[ei];
                if (!etab) return true;
                const liens = Array.isArray(etab.etablissementLiens) ? etab.etablissementLiens : [];
                return liens.some(l => selfTm._normSiret(l.siret) === siretNorm);
            });
        };
        const nbFichesAvecSiret = (siretNorm) => {
            const arr = getExerciceEtabs();
            if (!arr || !siretNorm) return 0;
            return etabIndices.filter(ei => {
                const etab = arr[ei];
                if (!etab) return false;
                const liens = Array.isArray(etab.etablissementLiens) ? etab.etablissementLiens : [];
                return liens.some(l => selfTm._normSiret(l.siret) === siretNorm);
            }).length;
        };
        /** SIRET identique à celui de la fiche (on ne lie pas une fiche à elle-même). */
        const siretEstPropreFiche = (ei, siretNorm) => {
            if (!siretNorm || siretNorm.length !== 14) return false;
            const arr = getExerciceEtabs();
            if (!arr || !arr[ei]) return false;
            const own = selfTm._normSiret(arr[ei].siret || '');
            return own.length === 14 && own === siretNorm;
        };
        const ligneSiretInterdite = (siretNorm) => {
            if (!siretNorm) return true;
            if (siretLieSurToutesLesFiches(siretNorm)) return true;
            return etabIndices.every(ei => siretEstPropreFiche(ei, siretNorm));
        };
        const nbFichesSelfPourSiret = (siretNorm) => etabIndices.filter(ei => siretEstPropreFiche(ei, siretNorm)).length;

        const typeLabels = { societe: { icon: '🏢', text: 'Société principale' }, associe: { icon: '👥', text: 'Associé' }, etablissement: { icon: '🏭', text: 'Établissement' }, filiale: { icon: '🏛️', text: 'Filiale' }, participation: { icon: '🤝', text: 'Participation' } };

        const numsStr = etabIndices.map(i => String(i + 1)).join(', ');
        const titre = bulk ? 'Lier plusieurs établissements aux sociétés (SIRET)' : 'Lier l\'établissement à une société existante';
        const sousTitre = bulk
            ? ('<strong>' + etabIndices.length + ' fiches</strong> (n° ' + numsStr + ') : les <strong>mêmes SIRET sélectionnés</strong> seront ajoutés sur chaque fiche en une seule validation. <strong>Impossible</strong> de lier une fiche à <strong>son propre SIRET</strong> (lignes grisées). Les autres lignes grisées : déjà liées partout.')
            : ('Établissement n° ' + (etabIndices[0] + 1) + '. Cochez une ou plusieurs sociétés puis validez. <strong>Le SIRET déjà affiché sur cette fiche</strong> ne peut pas être choisi comme lien externe (pas de liaison à soi-même).');

        const escHtml = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
        const buildFichesResumeHtml = () => {
            const arr = getExerciceEtabs();
            if (!arr) return '';
            const cards = etabIndices.map((ei) => {
                const et = arr[ei];
                const denRaw = et && (et.denomination || '').trim();
                const den = escHtml(denRaw || '—');
                const siretDisp = et && et.siret ? String(et.siret).trim() : '';
                const siretLbl = escHtml(siretDisp || '—');
                let compStr = '—';
                if (et && typeof calculerCompletudeEtablissement === 'function') {
                    const c = calculerCompletudeEtablissement(et);
                    compStr = (typeof c === 'number' && isFinite(c)) ? String(c) + ' %' : '—';
                }
                const nLiens = et && Array.isArray(et.etablissementLiens) ? et.etablissementLiens.length : 0;
                return (
                    '<div class="lier-siret-fiche-card" style="border:1px solid var(--border-color,#e2e8f0);border-radius:12px;padding:14px 16px;background:var(--bg-primary,#fff);box-shadow:0 1px 2px rgba(0,0,0,0.04);">' +
                    '<div style="font-size:11px;font-weight:700;letter-spacing:0.03em;color:var(--primary-color,#0d9488);margin-bottom:8px;">Fiche n° ' + (ei + 1) + '</div>' +
                    '<div style="font-size:14px;font-weight:600;color:var(--text-primary,#1e293b);line-height:1.35;margin-bottom:6px;">' + den + '</div>' +
                    '<div style="font-family:ui-monospace,monospace;font-size:12px;color:var(--text-secondary,#64748b);">SIRET affiché : ' + siretLbl + '</div>' +
                    '<div style="margin-top:10px;font-size:12px;color:var(--text-secondary,#64748b);display:flex;flex-wrap:wrap;gap:12px;">' +
                    '<span>Complétion : <strong style="color:var(--text-primary,#334155);">' + escHtml(compStr) + '</strong></span>' +
                    '<span>Liens SIRET actuels : <strong style="color:var(--text-primary,#334155);">' + nLiens + '</strong></span>' +
                    '</div></div>'
                );
            }).join('');
            return (
                '<div class="lier-siret-fiches-lot-inner">' +
                '<div style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:0.05em;color:var(--text-secondary,#64748b);margin-bottom:12px;">' + (bulk ? 'Fiches concernées par cette liaison' : 'Fiche concernée') + '</div>' +
                '<div class="lier-siret-fiches-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:12px;">' + cards + '</div></div>'
            );
        };

        const root = document.createElement('div');
        root.className = 'lier-siret-view-panel';
        root.setAttribute('role', 'region');
        root.setAttribute('aria-label', bulk ? 'Liaison SIRET en lot' : 'Lier l\'établissement à une société existante');
        const box = document.createElement('div');
        box.className = 'lier-siret-dialog lier-siret-dialog-fullpage card view-card-harmonized';
        box.style.cssText = 'background:var(--bg-card,#fff);border-radius:16px;box-shadow:var(--shadow-lg,0 10px 40px rgba(0,0,0,0.08));width:100%;flex:1 1 auto;min-height:min(78vh,calc(100dvh - 200px));max-height:none;overflow:hidden;display:flex;flex-direction:column;border:1px solid var(--border-color,rgba(0,0,0,0.08));';
        const header = document.createElement('div');
        header.className = 'lier-siret-fullpage-header';
        header.style.cssText = 'padding:22px 28px;border-bottom:1px solid var(--border-color,#e5e7eb);background:linear-gradient(135deg,var(--primary-50,#faf5ff) 0%, transparent 100%);';
        header.innerHTML = '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;"><div style="display:flex;align-items:center;gap:14px;flex:1;min-width:min(100%,280px);"><span style="font-size:clamp(28px,4vw,40px);">🔗</span><div><h3 style="margin:0;font-size:clamp(1.15rem,2.2vw,1.5rem);font-weight:700;color:var(--text-primary,#1e293b);">' + titre + '</h3><p style="margin:6px 0 0;font-size:14px;color:var(--text-secondary,#64748b);max-width:960px;line-height:1.55;">' + sousTitre + '</p></div></div></div>';
        const fichesResumeWrap = document.createElement('div');
        fichesResumeWrap.className = 'lier-siret-fiches-resume';
        fichesResumeWrap.style.cssText = 'padding:18px 28px 16px;border-bottom:1px solid var(--border-color,#e5e7eb);background:linear-gradient(180deg,var(--bg-light,#f8fafc) 0%,var(--bg-primary,#fff) 100%);flex-shrink:0;';
        fichesResumeWrap.innerHTML = buildFichesResumeHtml();
        const inputWrap = document.createElement('div');
        inputWrap.style.cssText = 'padding:18px 28px 8px;';
        const searchLabel = document.createElement('label');
        searchLabel.setAttribute('for', 'lierSiretSearchEtab');
        searchLabel.style.cssText = 'display:block;font-size:12px;font-weight:600;color:var(--text-secondary,#64748b);margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em;';
        searchLabel.textContent = 'Rechercher';
        const searchInput = document.createElement('input');
        searchInput.id = 'lierSiretSearchEtab';
        searchInput.type = 'text';
        searchInput.placeholder = 'Nom, dénomination ou SIRET (14 chiffres)…';
        searchInput.setAttribute('autocomplete', 'off');
        searchInput.style.cssText = 'width:100%;max-width:640px;padding:12px 14px;border:1px solid var(--border-color,#e2e8f0);border-radius:10px;font-size:14px;background:var(--bg-primary,#fff);';
        inputWrap.appendChild(searchLabel);
        inputWrap.appendChild(searchInput);

        const toolsWrap = document.createElement('div');
        toolsWrap.className = 'lier-siret-tools';
        toolsWrap.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:8px 28px 12px;border-bottom:1px solid var(--border-color,#e5e7eb);background:var(--bg-light,#f8fafc);';
        const mkToolBtn = (label, title) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'btn btn-outline btn-sm';
            b.textContent = label;
            if (title) b.title = title;
            return b;
        };
        const btnSelTout = mkToolBtn('Tout sélectionner (résultats)', 'Ajoute toutes les sociétés visibles (hors déjà liées partout)');
        const btnSelRien = mkToolBtn('Tout désélectionner', 'Vide la sélection');
        const btnInvert = mkToolBtn('Inverser la sélection', 'Sur les résultats filtrés uniquement');
        const summaryEl = document.createElement('div');
        summaryEl.id = 'lierSiretBulkSummary';
        summaryEl.style.cssText = 'font-size:13px;font-weight:600;color:var(--text-primary,#334155);margin-left:auto;min-width:200px;text-align:right;';
        toolsWrap.appendChild(btnSelTout);
        toolsWrap.appendChild(btnSelRien);
        toolsWrap.appendChild(btnInvert);
        toolsWrap.appendChild(summaryEl);

        const countWrap = document.createElement('div');
        countWrap.style.cssText = 'padding:10px 28px 6px;font-size:13px;color:var(--text-secondary,#64748b);';
        const listWrap = document.createElement('div');
        listWrap.setAttribute('role', 'list');
        listWrap.className = 'lier-siret-list-grid';
        listWrap.style.cssText = 'overflow-y:auto;padding:8px 28px 28px;flex:1;min-height:240px;';
        const footer = document.createElement('div');
        footer.style.cssText = 'padding:18px 28px;border-top:1px solid var(--border-color,#e5e7eb);background:var(--bg-light,#f8fafc);display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;';
        const footerHint = document.createElement('span');
        footerHint.style.cssText = 'font-size:12px;color:var(--text-secondary,#64748b);flex:1;min-width:180px;';
        footerHint.textContent = 'Astuce : Ctrl+Entrée valide la liaison.';
        const btnLierSelection = document.createElement('button');
        btnLierSelection.type = 'button';
        btnLierSelection.className = 'btn btn-primary';
        btnLierSelection.textContent = 'Lier les sociétés sélectionnées';
        btnLierSelection.disabled = true;
        const btnAnnuler = document.createElement('button');
        btnAnnuler.type = 'button';
        btnAnnuler.className = 'btn btn-secondary btn-sm';
        btnAnnuler.textContent = 'Retour';
        footer.appendChild(footerHint);
        footer.appendChild(btnLierSelection);
        footer.appendChild(btnAnnuler);
        const teardown = () => {
            document.removeEventListener('keydown', onKeydown);
        };
        const finishCancel = () => {
            teardown();
            parentEl.innerHTML = '';
            onCancel();
        };
        const finishLinked = () => {
            teardown();
            parentEl.innerHTML = '';
            onLinked();
        };
        btnAnnuler.addEventListener('click', finishCancel);
        const selectedSiretNorms = new Set();
        const selectedSocietesList = [];
        const getFiltered = (filter) => {
            const text = (filter || '').toLowerCase().trim();
            return text ? societes.filter(s => (s.label || '').toLowerCase().includes(text) || (s.siret || '').includes(text.replace(/\D/g, ''))) : societes;
        };
        const updateFooterBtn = () => {
            const n = selectedSocietesList.length;
            const ne = etabIndices.length;
            if (n === 0) {
                btnLierSelection.textContent = bulk ? ('Lier aux ' + ne + ' fiches…') : 'Lier les sociétés sélectionnées';
                summaryEl.textContent = 'Aucune société sélectionnée';
            } else if (bulk) {
                const maxNew = n * ne;
                btnLierSelection.textContent = 'Lier ' + n + ' SIRET × ' + ne + ' fiche(s) — valider';
                summaryEl.textContent = n + ' SIRET × ' + ne + ' fiche(s) (jusqu’à ' + maxNew + ' liens nouveaux)';
            } else {
                btnLierSelection.textContent = n === 1 ? 'Lier 1 société sélectionnée' : 'Lier ' + n + ' sociétés sélectionnées';
                summaryEl.textContent = n === 1 ? '1 société sélectionnée' : n + ' sociétés sélectionnées';
            }
            btnLierSelection.disabled = n === 0;
        };
        const runLier = () => {
            if (selectedSocietesList.length === 0) return;
            let added = 0;
            if (bulk) {
                added = this.appliquerSocietesSurEtablissementsBulk(etabIndices, selectedSocietesList);
            } else {
                added = this.appliquerSocietesSurEtablissement(etabIndices[0], selectedSocietesList);
            }
            if (added > 0) finishLinked();
            else if (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement) {
                alerteManager.afficherAvertissement('Aucun nouveau lien : SIRET déjà présents partout, ou identiques au SIRET propre des fiches (liaison à soi-même interdite).');
            }
        };
        btnLierSelection.addEventListener('click', runLier);
        btnSelTout.addEventListener('click', () => {
            getFiltered(searchInput.value).forEach(s => {
                const sn = selfTm._normSiret(s.siret);
                if (!sn || ligneSiretInterdite(sn)) return;
                if (!selectedSiretNorms.has(sn)) {
                    selectedSiretNorms.add(sn);
                    selectedSocietesList.push(s);
                }
            });
            renderList(searchInput.value);
            updateFooterBtn();
        });
        btnSelRien.addEventListener('click', () => {
            selectedSiretNorms.clear();
            selectedSocietesList.length = 0;
            renderList(searchInput.value);
            updateFooterBtn();
        });
        btnInvert.addEventListener('click', () => {
            getFiltered(searchInput.value).forEach(s => {
                const sn = selfTm._normSiret(s.siret);
                if (!sn || ligneSiretInterdite(sn)) return;
                if (selectedSiretNorms.has(sn)) {
                    selectedSiretNorms.delete(sn);
                    const ix = selectedSocietesList.findIndex(sel => selfTm._normSiret(sel.siret) === sn);
                    if (ix >= 0) selectedSocietesList.splice(ix, 1);
                } else {
                    selectedSiretNorms.add(sn);
                    selectedSocietesList.push(s);
                }
            });
            renderList(searchInput.value);
            updateFooterBtn();
        });
        const renderList = (filter) => {
            const filtered = getFiltered(filter);
            listWrap.innerHTML = '';
            if (filtered.length === 0) {
                listWrap.innerHTML = '<div class="lier-siret-list-empty" style="grid-column:1/-1;text-align:center;padding:48px 20px;color:var(--text-secondary,#64748b);"><p style="margin:0;font-size:16px;">Aucun résultat</p></div>';
                countWrap.textContent = '0 société affichée';
                updateFooterBtn();
                return;
            }
            countWrap.textContent = filtered.length === 1 ? '1 société affichée dans la grille' : filtered.length + ' sociétés affichées';
            filtered.forEach(s => {
                const tl = typeLabels[s.type] || { icon: '🏢', text: 'Société' };
                const siretNorm = this._normSiret(s.siret);
                const interdit = ligneSiretInterdite(siretNorm);
                const selfToutes = siretNorm && etabIndices.every(ei => siretEstPropreFiche(ei, siretNorm));
                const dejaPartout = siretNorm && siretLieSurToutesLesFiches(siretNorm);
                const nPresent = siretNorm ? nbFichesAvecSiret(siretNorm) : 0;
                const nSelf = siretNorm ? nbFichesSelfPourSiret(siretNorm) : 0;
                const selected = selectedSiretNorms.has(siretNorm);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.setAttribute('role', 'listitem');
                btn.className = 'lier-siret-item';
                let badgeExtra = '';
                if (selfToutes) {
                    badgeExtra = ' <span style="font-size:11px;color:#64748b;">(SIRET de la fiche — pas de lien à soi-même)</span>';
                } else if (dejaPartout) {
                    badgeExtra = ' <span style="font-size:11px;color:#64748b;">(Déjà sur toutes les fiches)</span>';
                } else if (bulk && nSelf > 0) {
                    badgeExtra += ' <span style="font-size:11px;color:#64748b;">(ignoré sur ' + nSelf + ' fiche(s) : SIRET propre)</span>';
                }
                if (bulk && !interdit && nPresent > 0 && !dejaPartout) {
                    badgeExtra += ' <span style="font-size:11px;color:#b45309;">(' + nPresent + '/' + etabIndices.length + ' fiche(s) déjà liées)</span>';
                }
                btn.style.cssText = 'display:flex;align-items:center;gap:10px;width:100%;text-align:left;padding:16px 18px;margin:0;border:2px solid ' + (selected ? 'var(--primary-color,#5b21b6)' : 'var(--border-color,#e2e8f0)') + ';border-radius:12px;background:' + (selected ? 'var(--primary-50,#faf5ff)' : 'var(--bg-primary,#fff)') + ';font-size:14px;min-height:88px;box-sizing:border-box;' + (interdit ? 'cursor:not-allowed;opacity:0.65;' : 'cursor:pointer;');
                btn.disabled = !!interdit;
                btn.innerHTML = (interdit ? '' : '<span style="flex-shrink:0;">' + (selected ? '☑' : '☐') + '</span>') + '<div style="flex:1;min-width:0;"><div style="font-weight:600;color:var(--text-primary,#1e293b);">' + (s.denomination || 'Sans dénomination') + badgeExtra + '</div><div style="font-family:monospace;font-size:12px;color:var(--text-secondary,#64748b);">SIRET ' + (s.siret || '') + '</div><span style="font-size:11px;padding:2px 8px;border-radius:6px;background:var(--primary-100,#f3e8ff);color:var(--primary-dark,#4c1d95);">' + tl.icon + ' ' + tl.text + '</span></div>';
                if (!interdit) {
                    btn.addEventListener('click', () => {
                        if (selectedSiretNorms.has(siretNorm)) {
                            selectedSiretNorms.delete(siretNorm);
                            const idxSel = selectedSocietesList.findIndex(sel => this._normSiret(sel.siret) === siretNorm);
                            if (idxSel >= 0) selectedSocietesList.splice(idxSel, 1);
                        } else {
                            selectedSiretNorms.add(siretNorm);
                            selectedSocietesList.push(s);
                        }
                        renderList(searchInput.value);
                        updateFooterBtn();
                    });
                }
                listWrap.appendChild(btn);
            });
            updateFooterBtn();
        };
        const onKeydown = (e) => {
            if (e.key === 'Escape') {
                e.preventDefault();
                finishCancel();
                return;
            }
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                if (!btnLierSelection.disabled) {
                    e.preventDefault();
                    runLier();
                }
            }
        };
        document.addEventListener('keydown', onKeydown);
        renderList('');
        searchInput.addEventListener('input', () => renderList(searchInput.value));
        box.appendChild(header);
        box.appendChild(fichesResumeWrap);
        box.appendChild(inputWrap);
        box.appendChild(toolsWrap);
        box.appendChild(countWrap);
        box.appendChild(listWrap);
        box.appendChild(footer);
        root.appendChild(box);
        parentEl.appendChild(root);
        setTimeout(() => searchInput.focus(), 50);
    }

    /**
     * Ouvrir la modale de confirmation pour délier un SIRET lié à un établissement (mot de passe administrateur requis).
     * lienIndex : index du lien à supprimer dans etablissementLiens ; si undefined, supprime tous les liens.
     */
    ouvrirModalDelierEtablissement(etabIndex, lienIndex) {
        const modalId = 'modalDelierEtablissement';
        let modal = document.getElementById(modalId);
        if (modal) modal.remove();
        modal = document.createElement('div');
        modal.id = modalId;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Délier le SIRET de l\'établissement');
        modal.style.cssText = 'position:fixed;inset:0;background:var(--bg-overlay,rgba(15,23,42,0.4));display:flex;align-items:center;justify-content:center;z-index:10001;padding:20px;';
        const box = document.createElement('div');
        box.style.cssText = 'background:var(--bg-card,#fff);border-radius:16px;box-shadow:var(--shadow-2xl);max-width:400px;width:100%;padding:24px;border:1px solid var(--border-color);';
        const titre = typeof lienIndex === 'number' ? 'Délier ce SIRET' : 'Délier l\'établissement';
        const desc = typeof lienIndex === 'number' ? 'Pour retirer ce SIRET de la liste des liens, saisissez le mot de passe administrateur.' : 'Pour délier cet établissement et pouvoir le modifier, saisissez le mot de passe administrateur.';
        box.innerHTML = '<h3 style="margin:0 0 12px;font-size:18px;">' + titre + '</h3><p style="margin:0 0 16px;font-size:14px;color:var(--text-secondary);">' + desc + '</p><label style="display:block;font-size:12px;font-weight:600;margin-bottom:6px;">Mot de passe</label><input type="password" id="delierEtablissementPassword" placeholder="Mot de passe administrateur" style="width:100%;padding:12px;border:1px solid var(--border-color);border-radius:8px;font-size:14px;margin-bottom:8px;"><small id="delierEtablissementPasswordError" style="display:none;color:#dc2626;font-size:12px;"></small><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;">';
        const btnAnnuler = document.createElement('button');
        btnAnnuler.type = 'button';
        btnAnnuler.className = 'btn btn-secondary btn-sm';
        btnAnnuler.textContent = 'Annuler';
        const btnConfirmer = document.createElement('button');
        btnConfirmer.type = 'button';
        btnConfirmer.className = 'btn btn-primary btn-sm';
        btnConfirmer.textContent = 'Confirmer';
        box.querySelector('div').appendChild(btnAnnuler);
        box.querySelector('div').appendChild(btnConfirmer);
        modal.appendChild(box);
        document.body.appendChild(modal);
        const pwdInput = document.getElementById('delierEtablissementPassword');
        const errEl = document.getElementById('delierEtablissementPasswordError');
        const closeModal = () => { modal.remove(); };
        btnAnnuler.addEventListener('click', closeModal);
        btnConfirmer.addEventListener('click', () => {
            const saisi = (pwdInput.value || '').trim();
            const stored = typeof getCurrentUserPassword === 'function' ? getCurrentUserPassword() : (window.getCurrentUserPassword && window.getCurrentUserPassword());
            if (!saisi) {
                if (errEl) { errEl.textContent = 'Veuillez saisir le mot de passe.'; errEl.style.display = 'block'; }
                return;
            }
            if (stored === undefined || stored === null) {
                if (errEl) { errEl.textContent = 'Impossible de vérifier le mot de passe.'; errEl.style.display = 'block'; }
                return;
            }
            if (saisi !== stored) {
                if (errEl) { errEl.textContent = 'Mot de passe incorrect.'; errEl.style.display = 'block'; }
                return;
            }
            closeModal();
            this.delierEtablissement(etabIndex, lienIndex);
        });
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
        setTimeout(() => pwdInput && pwdInput.focus(), 50);
    }

    /**
     * Délier un ou tous les SIRET(s) d'un établissement (après confirmation mot de passe).
     */
    delierEtablissement(etabIndex, lienIndex) {
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.etablissementsSecondaires || !exercice.juridique.etablissementsSecondaires[etabIndex]) return;
        const etab = exercice.juridique.etablissementsSecondaires[etabIndex];
        if (Array.isArray(etab.etablissementLiens)) {
            if (typeof lienIndex === 'number' && lienIndex >= 0 && lienIndex < etab.etablissementLiens.length) {
                etab.etablissementLiens.splice(lienIndex, 1);
            } else {
                etab.etablissementLiens.length = 0;
            }
        }
        if (!etab.etablissementLiens || etab.etablissementLiens.length === 0) {
            etab.etablissementLie = false;
            etab.denomination = '';
            etab.siret = '';
        } else {
            const first = etab.etablissementLiens[0];
            etab.denomination = first.denomination || '';
            etab.siret = first.siret || '';
        }
        if (typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        if (typeof window.refreshEtablissementsView === 'function') window.refreshEtablissementsView();
        if (typeof window.refreshLiensEtablissementsHubIfOpen === 'function') window.refreshLiensEtablissementsHubIfOpen();
        if (typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) alerteManager.afficherSucces(etab.etablissementLiens && etab.etablissementLiens.length > 0 ? 'SIRET délié.' : 'Établissement délié. Vous pouvez à présent le modifier.');
    }

    /**
     * Appliquer une société (SIRET) sur une participation/filiale : ajouter à participationLiens et mettre à jour siret/societe.
     */
    appliquerSocieteSurParticipation(partIndex, societe) {
        const siretNorm = this._normSiret(societe.siret);
        if (!siretNorm || siretNorm.length < 14) return;
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.participations || !exercice.juridique.participations[partIndex]) return;
        const part = exercice.juridique.participations[partIndex];
        if (!Array.isArray(part.participationLiens)) part.participationLiens = [];
        if (part.participationLiens.length === 0 && (part.siret || part.societe)) {
            part.participationLiens.push({ siret: part.siret || '', denomination: part.societe || '' });
        }
        const dejaPresent = part.participationLiens.some(l => this._normSiret(l.siret) === siretNorm);
        if (dejaPresent) return;
        part.participationLiens.push({ siret: societe.siret || '', denomination: societe.denomination || societe.raisonSociale || '' });
        part.participationLie = true;
        const first = part.participationLiens[0];
        part.societe = first.denomination || '';
        part.siret = first.siret || '';
        if (typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        if (typeof window.refreshParticipationsView === 'function') window.refreshParticipationsView();
        if (typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) alerteManager.afficherSucces('Participation / filiale liée au SIRET.');
    }

    /**
     * Ouvrir la modale de recherche SIRET pour lier une participation/filiale à une société existante.
     */
    rechercherSocieteParSiretPourParticipation(partIndex) {
        const societes = this.getSocietesBySiret();
        if (societes.length === 0) {
            (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                ? alerteManager.afficherAvertissement('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base.')
                : alert('Aucune société avec un SIRET valide (14 chiffres) n\'est présente dans la base.');
            return;
        }
        const siretDejaLies = new Set();
        let partForCompletude = null;
        if (typeof currentAdmin !== 'undefined' && currentAdmin.societe) {
            const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
            if (exercice && exercice.juridique && exercice.juridique.participations && exercice.juridique.participations[partIndex]) {
                const part = exercice.juridique.participations[partIndex];
                partForCompletude = part;
                const liens = Array.isArray(part.participationLiens) ? part.participationLiens : [];
                liens.forEach(l => { const n = this._normSiret(l.siret); if (n) siretDejaLies.add(n); });
            }
        }
        if (partForCompletude && typeof calculerCompletudeParticipation === 'function') {
            const completude = calculerCompletudeParticipation(partForCompletude);
            if (completude !== 100) {
                (typeof alerteManager !== 'undefined' && alerteManager.afficherAvertissement)
                    ? alerteManager.afficherAvertissement('Lier possible uniquement lorsque la fiche participation est complète à 100 %. Complétion actuelle : ' + completude + ' %.')
                    : alert('Complétion requise : 100 %. Actuelle : ' + completude + ' %.');
                return;
            }
        }
        const modalId = 'modalLierSiretParticipation';
        let modal = document.getElementById(modalId);
        if (modal) modal.remove();
        modal = document.createElement('div');
        modal.id = modalId;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Lier la participation à une société');
        modal.className = 'lier-siret-overlay';
        modal.style.cssText = 'position:fixed;inset:0;background:var(--bg-overlay,rgba(15,23,42,0.4));backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;z-index:10000;padding:20px;animation:fadeIn 0.2s ease;';
        const box = document.createElement('div');
        box.className = 'lier-siret-dialog';
        box.style.cssText = 'background:var(--bg-card,#fff);border-radius:16px;box-shadow:var(--shadow-2xl,0 30px 60px rgba(0,0,0,0.2));max-width:520px;width:100%;max-height:85vh;overflow:hidden;display:flex;flex-direction:column;border:1px solid var(--border-color,rgba(0,0,0,0.08));';
        const header = document.createElement('div');
        header.style.cssText = 'padding:20px 24px;border-bottom:1px solid var(--border-color,#e5e7eb);background:linear-gradient(135deg,#f5f3ff 0%, transparent 100%);';
        header.innerHTML = '<div style="display:flex;align-items:center;gap:12px;"><span style="font-size:24px;">🔗</span><div><h3 style="margin:0;font-size:18px;font-weight:700;color:var(--text-primary,#1e293b);">Lier la participation / filiale à une société existante</h3><p style="margin:4px 0 0;font-size:13px;color:var(--text-secondary,#64748b);">Choisissez une entrée déjà enregistrée. Les SIRET déjà liés sont désactivés.</p></div></div>';
        const inputWrap = document.createElement('div');
        inputWrap.style.cssText = 'padding:16px 24px;';
        const searchLabel = document.createElement('label');
        searchLabel.setAttribute('for', 'lierSiretSearchPart');
        searchLabel.style.cssText = 'display:block;font-size:12px;font-weight:600;color:var(--text-secondary,#64748b);margin-bottom:8px;text-transform:uppercase;letter-spacing:0.04em;';
        searchLabel.textContent = 'Rechercher';
        const searchInput = document.createElement('input');
        searchInput.id = 'lierSiretSearchPart';
        searchInput.type = 'text';
        searchInput.placeholder = 'Nom, dénomination ou SIRET (14 chiffres)…';
        searchInput.setAttribute('autocomplete', 'off');
        searchInput.style.cssText = 'width:100%;padding:12px 14px;border:1px solid var(--border-color,#e2e8f0);border-radius:10px;font-size:14px;background:var(--bg-primary,#fff);';
        inputWrap.appendChild(searchLabel);
        inputWrap.appendChild(searchInput);
        const listWrap = document.createElement('div');
        listWrap.setAttribute('role', 'list');
        listWrap.style.cssText = 'overflow-y:auto;padding:8px 24px 24px;flex:1;min-height:200px;';
        const footer = document.createElement('div');
        footer.style.cssText = 'padding:16px 24px;border-top:1px solid var(--border-color,#e5e7eb);background:var(--bg-light,#f8fafc);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;';
        const btnLierSelection = document.createElement('button');
        btnLierSelection.type = 'button';
        btnLierSelection.className = 'btn btn-primary btn-sm';
        btnLierSelection.textContent = 'Lier la société sélectionnée';
        btnLierSelection.disabled = true;
        footer.appendChild(btnLierSelection);
        const btnAnnuler = document.createElement('button');
        btnAnnuler.type = 'button';
        btnAnnuler.className = 'btn btn-secondary btn-sm';
        btnAnnuler.textContent = 'Annuler';
        btnAnnuler.addEventListener('click', () => { modal.remove(); document.body.style.overflow = ''; });
        footer.appendChild(btnAnnuler);
        box.appendChild(header);
        box.appendChild(inputWrap);
        box.appendChild(listWrap);
        box.appendChild(footer);
        modal.appendChild(box);
        let selectedSociete = null;
        const renderList = (filter) => {
            const term = (filter || '').toLowerCase();
            listWrap.innerHTML = '';
            societes.forEach(s => {
                const siretN = this._normSiret(s.siret);
                const disabled = siretN && siretDejaLies.has(siretN);
                const label = (s.denomination || s.raisonSociale || '').trim() || 'Sans dénomination';
                const siretLabel = (s.siret || '').replace(/\D/g, '').slice(0, 14);
                if (term && !label.toLowerCase().includes(term) && !siretLabel.includes(term.replace(/\D/g, ''))) return;
                const div = document.createElement('div');
                div.style.cssText = 'padding:12px 14px;border:1px solid var(--border-color,#e2e8f0);border-radius:10px;margin-bottom:8px;cursor:' + (disabled ? 'not-allowed' : 'pointer') + ';opacity:' + (disabled ? 0.6 : 1) + ';';
                div.innerHTML = '<div style="font-weight:600;">' + label + '</div><div style="font-size:12px;color:var(--text-secondary);font-family:monospace;">SIRET ' + (s.siret || '') + '</div>';
                if (!disabled) {
                    div.addEventListener('click', () => {
                        listWrap.querySelectorAll('[data-selected]').forEach(el => el.removeAttribute('data-selected'));
                        div.setAttribute('data-selected', 'true');
                        div.style.borderColor = '#8b5cf6';
                        div.style.background = 'rgba(139,92,246,0.08)';
                        selectedSociete = s;
                        btnLierSelection.disabled = false;
                    });
                }
                listWrap.appendChild(div);
            });
        };
        searchInput.addEventListener('input', () => renderList(searchInput.value));
        btnLierSelection.addEventListener('click', () => {
            if (selectedSociete) {
                this.appliquerSocieteSurParticipation(partIndex, selectedSociete);
                modal.remove();
                document.body.style.overflow = '';
            }
        });
        renderList('');
        modal.addEventListener('click', (e) => { if (e.target === modal) { modal.remove(); document.body.style.overflow = ''; } });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.preventDefault(); modal.remove(); document.body.style.overflow = ''; } });
        document.body.style.overflow = 'hidden';
        document.body.appendChild(modal);
        setTimeout(() => searchInput.focus(), 50);
    }

    /**
     * Ouvrir la modale de confirmation pour délier un SIRET lié à une participation (mot de passe administrateur requis).
     */
    ouvrirModalDelierParticipation(partIndex, lienIndex) {
        const modalId = 'modalDelierParticipation';
        let modal = document.getElementById(modalId);
        if (modal) modal.remove();
        modal = document.createElement('div');
        modal.id = modalId;
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        modal.setAttribute('aria-label', 'Délier le SIRET de la participation');
        modal.style.cssText = 'position:fixed;inset:0;background:var(--bg-overlay,rgba(15,23,42,0.4));display:flex;align-items:center;justify-content:center;z-index:10001;padding:20px;';
        const box = document.createElement('div');
        box.style.cssText = 'background:var(--bg-card,#fff);border-radius:16px;box-shadow:var(--shadow-2xl);max-width:400px;width:100%;padding:24px;border:1px solid var(--border-color);';
        const titre = typeof lienIndex === 'number' ? 'Délier ce SIRET' : 'Délier la participation';
        const desc = typeof lienIndex === 'number' ? 'Pour retirer ce SIRET de la liste des liens, saisissez le mot de passe administrateur.' : 'Pour délier cette participation et pouvoir la modifier, saisissez le mot de passe administrateur.';
        box.innerHTML = '<h3 style="margin:0 0 12px;font-size:18px;">' + titre + '</h3><p style="margin:0 0 16px;font-size:14px;color:var(--text-secondary);">' + desc + '</p><label style="display:block;font-size:12px;font-weight:600;margin-bottom:6px;">Mot de passe</label><input type="password" id="delierParticipationPassword" placeholder="Mot de passe administrateur" style="width:100%;padding:12px;border:1px solid var(--border-color);border-radius:8px;font-size:14px;margin-bottom:8px;"><small id="delierParticipationPasswordError" style="display:none;color:#dc2626;font-size:12px;"></small><div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px;">';
        const btnAnnuler = document.createElement('button');
        btnAnnuler.type = 'button';
        btnAnnuler.className = 'btn btn-secondary btn-sm';
        btnAnnuler.textContent = 'Annuler';
        const btnConfirmer = document.createElement('button');
        btnConfirmer.type = 'button';
        btnConfirmer.className = 'btn btn-primary btn-sm';
        btnConfirmer.textContent = 'Confirmer';
        box.querySelector('div').appendChild(btnAnnuler);
        box.querySelector('div').appendChild(btnConfirmer);
        modal.appendChild(box);
        document.body.appendChild(modal);
        const pwdInput = document.getElementById('delierParticipationPassword');
        const errEl = document.getElementById('delierParticipationPasswordError');
        const closeModal = () => { modal.remove(); };
        btnAnnuler.addEventListener('click', closeModal);
        btnConfirmer.addEventListener('click', () => {
            const saisi = (pwdInput.value || '').trim();
            const stored = typeof getCurrentUserPassword === 'function' ? getCurrentUserPassword() : (window.getCurrentUserPassword && window.getCurrentUserPassword());
            if (!saisi) {
                if (errEl) { errEl.textContent = 'Veuillez saisir le mot de passe.'; errEl.style.display = 'block'; }
                return;
            }
            if (stored === undefined || stored === null) {
                if (errEl) { errEl.textContent = 'Impossible de vérifier le mot de passe.'; errEl.style.display = 'block'; }
                return;
            }
            if (saisi !== stored) {
                if (errEl) { errEl.textContent = 'Mot de passe incorrect.'; errEl.style.display = 'block'; }
                return;
            }
            closeModal();
            this.delierParticipation(partIndex, lienIndex);
        });
        modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
        modal.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModal(); });
        setTimeout(() => pwdInput && pwdInput.focus(), 50);
    }

    /**
     * Délier un ou tous les SIRET(s) d'une participation (après confirmation mot de passe).
     */
    delierParticipation(partIndex, lienIndex) {
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique || !exercice.juridique.participations || !exercice.juridique.participations[partIndex]) return;
        const part = exercice.juridique.participations[partIndex];
        if (Array.isArray(part.participationLiens)) {
            if (typeof lienIndex === 'number' && lienIndex >= 0 && lienIndex < part.participationLiens.length) {
                part.participationLiens.splice(lienIndex, 1);
            } else {
                part.participationLiens.length = 0;
            }
        }
        if (!part.participationLiens || part.participationLiens.length === 0) {
            part.participationLie = false;
            part.societe = '';
            part.siret = '';
        } else {
            const first = part.participationLiens[0];
            part.societe = first.denomination || '';
            part.siret = first.siret || '';
        }
        if (typeof window.dataManager !== 'undefined' && window.dataManager.saveToLocalStorage) window.dataManager.saveToLocalStorage();
        if (typeof window.refreshParticipationsView === 'function') window.refreshParticipationsView();
        if (typeof alerteManager !== 'undefined' && alerteManager.afficherSucces) alerteManager.afficherSucces(part.participationLiens && part.participationLiens.length > 0 ? 'SIRET délié.' : 'Participation déliée. Vous pouvez à présent la modifier.');
    }

    /**
     * Initialiser le calcul de répartition en temps réel
     */
    initCalculRepartition() {
        const inputs = document.querySelectorAll('.associe-parts, .associe-montant');
        
        inputs.forEach(input => {
            input.addEventListener('input', () => {
                // Recalculer d'abord les montants en fonction du capital
                this.computeMontantsFromCapital();
                this.calculerRepartitionCapital();
            });
        });
    }

    /**
     * Calculer automatiquement la valeur d’une part et l’afficher dans chaque ligne
     * Formule: valeurPart = capitalSocial / totalParts
     */
    computeMontantsFromCapital() {
        try {
            if (typeof currentAdmin === 'undefined' || !currentAdmin || !currentAdmin.societe) return;
            const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
            if (!exercice || !exercice.juridique) return;

            const capitalSocial = parseFloat(exercice.juridique.capitalSocial) || 0;
            const partsInputs = document.querySelectorAll('.associe-parts');
            const montantInputs = document.querySelectorAll('.associe-montant');

            // Total des parts
            let totalParts = 0;
            partsInputs.forEach(input => {
                totalParts += parseInt(input.value) || 0;
            });

            if (capitalSocial <= 0 || totalParts <= 0) {
                // Effacer les montants auto si pas calculables
                montantInputs.forEach(mi => {
                    // On n'efface pas si une valeur existante a été chargée, mais readonly indique auto
                    // Laisser tel quel si déjà rempli
                    if (!mi.value) mi.value = '';
                });
                // Effacer les champs calculés
                document.querySelectorAll('.associe-pct-capital').forEach(el => { el.value = ''; });
                document.querySelectorAll('.associe-pct-vote').forEach(el => { el.value = ''; });
                document.querySelectorAll('.associe-valeur-totale').forEach(el => { el.value = ''; });
                return;
            }

            const prixUnitaire = capitalSocial / totalParts;

            // Appliquer la valeur unitaire à chaque associé
            partsInputs.forEach(input => {
                const index = input.getAttribute('data-index');
                const montantEl = document.querySelector(`.associe-montant[data-index="${index}"]`);
                if (montantEl) {
                    montantEl.value = prixUnitaire.toFixed(2);
                }

                const parts = parseInt(input.value) || 0;
                const valeurTotale = parts * prixUnitaire;
                const pct = totalParts > 0 ? (parts / totalParts * 100) : 0;

                const valEl = document.querySelector(`.associe-valeur-totale[data-index="${index}"]`);
                if (valEl) valEl.value = valeurTotale.toFixed(2);

                const pctCapEl = document.querySelector(`.associe-pct-capital[data-index="${index}"]`);
                if (pctCapEl) pctCapEl.value = pct.toFixed(2);

                const pctVoteEl = document.querySelector(`.associe-pct-vote[data-index="${index}"]`);
                if (pctVoteEl) pctVoteEl.value = pct.toFixed(2);
            });
        } catch (e) {
            console.error('Erreur computeMontantsFromCapital', e);
        }
    }

    /**
     * Calculer la répartition du capital
     */
    calculerRepartitionCapital() {
        // Récupérer toutes les données
        const partsInputs = document.querySelectorAll('.associe-parts');
        const montantInputs = document.querySelectorAll('.associe-montant');

        let totalParts = 0;
        let totalCapital = 0;

        partsInputs.forEach(input => {
            totalParts += parseInt(input.value) || 0;
        });

        // La valeur affichée est désormais la valeur unitaire d'une part (identique sur chaque ligne)
        // On calcule le capital total = valeur unitaire * totalParts
        if (montantInputs.length > 0) {
            const valeurUnitaire = parseFloat(montantInputs[0].value) || 0;
            totalCapital = valeurUnitaire * totalParts;
        }

        // Mettre à jour le widget
        document.getElementById('capitalTotal').textContent = totalCapital.toFixed(2) + ' €';
        document.getElementById('partsTotal').textContent = totalParts;

        // Calculer et afficher les pourcentages
        const statusElement = document.getElementById('capitalStatus');
        
        if (totalParts === 0) {
            statusElement.textContent = '⚠️ En attente de données';
            statusElement.className = 'capital-status unbalanced';
        } else {
            // Calculer le pourcentage de chaque associé
            let totalPourcentage = 0;
            partsInputs.forEach(input => {
                const parts = parseInt(input.value) || 0;
                const pourcentage = totalParts > 0 ? (parts / totalParts * 100) : 0;
                totalPourcentage += pourcentage;
            });

            // Vérifier si ça fait 100% (avec tolérance pour erreurs d'arrondi)
            const isBalanced = Math.abs(totalPourcentage - 100) < 0.01;

            if (isBalanced) {
                statusElement.textContent = '✅ Répartition équilibrée (100%)';
                statusElement.className = 'capital-status balanced';
            } else {
                statusElement.textContent = `⚠️ Total: ${totalPourcentage.toFixed(2)}% (devrait être 100%)`;
                statusElement.className = 'capital-status unbalanced';
            }
        }

        // Animation du widget
        const widget = document.getElementById('capitalWidget');
        if (widget) {
            widget.style.animation = 'pulse 0.5s';
            setTimeout(() => {
                widget.style.animation = '';
            }, 500);
        }
    }

    /**
     * Sauvegarder les données des associés avant régénération
     */
    sauvegarderAssociesData() {
        // Vérifier les données de base avant de sauvegarder
        if (typeof verifierEtBloquerSiDonneesBaseManquantes === 'function') {
            if (!verifierEtBloquerSiDonneesBaseManquantes()) {
                return;
            }
        }
        
        this.associesData = [];

        const cards = document.querySelectorAll('.associe-card');
        cards.forEach(card => {
            const index = card.getAttribute('data-index');
            const titre = document.querySelector(`.associe-titre[data-index="${index}"]`)?.value || '';
            const nom = document.querySelector(`.associe-nom[data-index="${index}"]`)?.value || '';
            const prenom = document.querySelector(`.associe-prenom[data-index="${index}"]`)?.value || '';
            const etatCivil = document.querySelector(`.associe-etatcivil[data-index="${index}"]`)?.value || '';
            const dateNaissance = document.querySelector(`.associe-naissance-date[data-index="${index}"]`)?.value || '';
            const lieuNaissance = document.querySelector(`.associe-naissance-lieu[data-index="${index}"]`)?.value || '';
            const nationalite = document.querySelector(`.associe-nationalite[data-index="${index}"]`)?.value || '';
            const typePieceIdentite = document.querySelector(`.associe-id-type[data-index="${index}"]`)?.value || '';
            const numeroPieceIdentite = document.querySelector(`.associe-id-numero[data-index="${index}"]`)?.value || '';
            const expirationPieceIdentite = document.querySelector(`.associe-id-expiration[data-index="${index}"]`)?.value || '';
            const regimeMatrimonial = document.querySelector(`.associe-regime-matrimonial[data-index="${index}"]`)?.value || '';
            const conjointNom = document.querySelector(`.associe-conjoint-nom[data-index="${index}"]`)?.value || '';
            const conjointPrenom = document.querySelector(`.associe-conjoint-prenom[data-index="${index}"]`)?.value || '';
            const renseignerIdConjoint = document.querySelector(`.associe-toggle-id-conjoint[data-index="${index}"]`)?.checked === true;
            const typeAssocie = document.querySelector(`.associe-type[data-index="${index}"]`)?.value || 'physique';
            // Personne morale
            const societeDenomination = document.querySelector(`.associe-morale-denom[data-index="${index}"]`)?.value || '';
            const societeForme = document.querySelector(`.associe-morale-forme[data-index="${index}"]`)?.value || '';
            const societeSIRET = document.querySelector(`.associe-morale-siret[data-index="${index}"]`)?.value || '';
            const societeSIREN = (societeSIRET || '').replace(/\D/g, '').slice(0, 9);
            const societeAdresse = document.querySelector(`.associe-morale-adresse[data-index="${index}"]`)?.value || '';
            const societeCodePostal = document.querySelector(`.associe-morale-cp[data-index="${index}"]`)?.value || '';
            const societeVille = document.querySelector(`.associe-morale-ville[data-index="${index}"]`)?.value || '';
            const representantNom = document.querySelector(`.associe-morale-rep-nom[data-index="${index}"]`)?.value || '';
            const representantPrenom = document.querySelector(`.associe-morale-rep-prenom[data-index="${index}"]`)?.value || '';
            const representantFonction = document.querySelector(`.associe-morale-rep-fonction[data-index="${index}"]`)?.value || '';
            const email = document.querySelector(`.associe-email[data-index="${index}"]`)?.value || '';
            const telephone = document.querySelector(`.associe-telephone[data-index="${index}"]`)?.value || '';
            const adresse = document.querySelector(`.associe-adresse[data-index="${index}"]`)?.value || '';
            const codePostal = document.querySelector(`.associe-codepostal[data-index="${index}"]`)?.value || '';
            const ville = document.querySelector(`.associe-ville[data-index="${index}"]`)?.value || '';
            const dateEntree = document.querySelector(`.associe-dateentree[data-index="${index}"]`)?.value || '';
            const dateSortie = document.querySelector(`.associe-datesortie[data-index="${index}"]`)?.value || '';
            const nombreParts = document.querySelector(`.associe-parts[data-index="${index}"]`)?.value || '';
            const montantParts = document.querySelector(`.associe-montant[data-index="${index}"]`)?.value || '';
            const pourcentageCapital = document.querySelector(`.associe-pct-capital[data-index="${index}"]`)?.value || '';
            const pourcentageDroitsVote = document.querySelector(`.associe-pct-vote[data-index="${index}"]`)?.value || '';
            const valeurTotaleParts = document.querySelector(`.associe-valeur-totale[data-index="${index}"]`)?.value || '';

            // Véhicule
            const utiliseVehicule = document.querySelector(`.associe-vehicule-utilise[data-index="${index}"]`)?.value || 'Non';
            const typeVehicule = document.querySelector(`.associe-vehicule-type[data-index="${index}"]`)?.value || '';
            const proprietaireVehicule = document.querySelector(`.associe-vehicule-proprietaire[data-index="${index}"]`)?.value || '';
            const usageProPourcent = document.querySelector(`.associe-vehicule-usage[data-index="${index}"]`)?.value || '';
            const marqueVehicule = document.querySelector(`.associe-vehicule-marque[data-index="${index}"]`)?.value || '';
            const modeleVehicule = document.querySelector(`.associe-vehicule-modele[data-index="${index}"]`)?.value || '';
            const immatriculationVehicule = document.querySelector(`.associe-vehicule-immat[data-index="${index}"]`)?.value || '';
            const energieVehicule = document.querySelector(`.associe-vehicule-energie[data-index="${index}"]`)?.value || '';
            const dateAchatVehicule = document.querySelector(`.associe-vehicule-dateachat[data-index="${index}"]`)?.value || '';
            const kilometrageVehicule = document.querySelector(`.associe-vehicule-km[data-index="${index}"]`)?.value || '';
            const puissanceFiscaleCV = document.querySelector(`.associe-vehicule-cv[data-index="${index}"]`)?.value || '';

            const idx = parseInt(index, 10);
            let associeLie = false;
            let associeLiens = [];
            if (typeof currentAdmin !== 'undefined' && currentAdmin.societe) {
                const ex = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
                if (ex && ex.juridique && ex.juridique.associes && ex.juridique.associes[idx]) {
                    const existing = ex.juridique.associes[idx];
                    associeLie = existing.associeLie === true || (typeof existing.toJSON === 'function' && existing.toJSON().associeLie === true);
                    if (Array.isArray(existing.associeLiens) && existing.associeLiens.length > 0) associeLiens = existing.associeLiens.slice();
                }
            }

            this.associesData.push({
                titre,
                nom,
                prenom,
                etatCivil,
                dateNaissance,
                lieuNaissance,
                nationalite,
                typePieceIdentite,
                numeroPieceIdentite,
                expirationPieceIdentite,
                regimeMatrimonial,
                conjointNom,
                conjointPrenom,
                renseignerIdConjoint,
                email,
                telephone,
                adresse,
                codePostal,
                ville,
                dateEntree,
                dateSortie,
                nombreParts,
                montantParts,
                associeLie,
                associeLiens,
                pourcentageCapital,
                pourcentageDroitsVote,
                valeurTotaleParts,
                typeAssocie,
                societeDenomination,
                societeForme,
                societeSIREN,
                societeSIRET,
                societeAdresse,
                societeCodePostal,
                societeVille,
                representantNom,
                representantPrenom,
                representantFonction,
                utiliseVehicule,
                typeVehicule,
                proprietaireVehicule,
                usageProPourcent,
                marqueVehicule,
                modeleVehicule,
                immatriculationVehicule,
                energieVehicule,
                dateAchatVehicule,
                kilometrageVehicule,
                puissanceFiscaleCV
            });
        });
    }

    /**
     * Récupérer les données des associés pour sauvegarde
     */
    getAssociesData() {
        const associes = [];
        const cards = document.querySelectorAll('.associe-card');

        cards.forEach(card => {
            const index = card.getAttribute('data-index');
            
            const titre = document.querySelector(`.associe-titre[data-index="${index}"]`)?.value || '';
            const nom = document.querySelector(`.associe-nom[data-index="${index}"]`)?.value || '';
            const prenom = document.querySelector(`.associe-prenom[data-index="${index}"]`)?.value || '';
            const etatCivil = document.querySelector(`.associe-etatcivil[data-index="${index}"]`)?.value || '';
            const dateNaissance = document.querySelector(`.associe-naissance-date[data-index="${index}"]`)?.value || '';
            const lieuNaissance = document.querySelector(`.associe-naissance-lieu[data-index="${index}"]`)?.value || '';
            const nationalite = document.querySelector(`.associe-nationalite[data-index="${index}"]`)?.value || '';
            const typePieceIdentite = document.querySelector(`.associe-id-type[data-index="${index}"]`)?.value || '';
            const numeroPieceIdentite = document.querySelector(`.associe-id-numero[data-index="${index}"]`)?.value || '';
            const expirationPieceIdentite = document.querySelector(`.associe-id-expiration[data-index="${index}"]`)?.value || '';
            const regimeMatrimonial = document.querySelector(`.associe-regime-matrimonial[data-index="${index}"]`)?.value || '';
            const conjointNom = document.querySelector(`.associe-conjoint-nom[data-index="${index}"]`)?.value || '';
            const conjointPrenom = document.querySelector(`.associe-conjoint-prenom[data-index="${index}"]`)?.value || '';
            const renseignerIdConjoint = document.querySelector(`.associe-toggle-id-conjoint[data-index="${index}"]`)?.checked === true;
            const email = document.querySelector(`.associe-email[data-index="${index}"]`)?.value || '';
            const telephone = document.querySelector(`.associe-telephone[data-index="${index}"]`)?.value || '';
            const adresse = document.querySelector(`.associe-adresse[data-index="${index}"]`)?.value || '';
            const codePostal = document.querySelector(`.associe-codepostal[data-index="${index}"]`)?.value || '';
            const ville = document.querySelector(`.associe-ville[data-index="${index}"]`)?.value || '';
            const dateEntree = document.querySelector(`.associe-dateentree[data-index="${index}"]`)?.value || '';
            const dateSortie = document.querySelector(`.associe-datesortie[data-index="${index}"]`)?.value || '';
            const nombreParts = parseInt(document.querySelector(`.associe-parts[data-index="${index}"]`)?.value) || 0;
            const montantParts = parseFloat(document.querySelector(`.associe-montant[data-index="${index}"]`)?.value) || 0;
            const pourcentageCapital = parseFloat(document.querySelector(`.associe-pct-capital[data-index="${index}"]`)?.value) || 0;
            const pourcentageDroitsVote = parseFloat(document.querySelector(`.associe-pct-vote[data-index="${index}"]`)?.value) || 0;
            const valeurTotaleParts = parseFloat(document.querySelector(`.associe-valeur-totale[data-index="${index}"]`)?.value) || 0;
            const typeAssocie = document.querySelector(`.associe-type[data-index="${index}"]`)?.value || 'physique';
            const societeDenomination = document.querySelector(`.associe-morale-denom[data-index="${index}"]`)?.value || '';
            const societeForme = document.querySelector(`.associe-morale-forme[data-index="${index}"]`)?.value || '';
            const societeSIRET = document.querySelector(`.associe-morale-siret[data-index="${index}"]`)?.value || '';
            const societeSIREN = (societeSIRET || '').replace(/\D/g, '').slice(0, 9);
            const societeAdresse = document.querySelector(`.associe-morale-adresse[data-index="${index}"]`)?.value || '';
            const societeCodePostal = document.querySelector(`.associe-morale-cp[data-index="${index}"]`)?.value || '';
            const societeVille = document.querySelector(`.associe-morale-ville[data-index="${index}"]`)?.value || '';
            const representantNom = document.querySelector(`.associe-morale-rep-nom[data-index="${index}"]`)?.value || '';
            const representantPrenom = document.querySelector(`.associe-morale-rep-prenom[data-index="${index}"]`)?.value || '';
            const representantFonction = document.querySelector(`.associe-morale-rep-fonction[data-index="${index}"]`)?.value || '';
            const codeInterne = document.querySelector(`.associe-code-interne[data-index="${index}"]`)?.value?.trim() || '';

            // Véhicule
            const utiliseVehicule = document.querySelector(`.associe-vehicule-utilise[data-index="${index}"]`)?.value || 'Non';
            const typeVehicule = document.querySelector(`.associe-vehicule-type[data-index="${index}"]`)?.value || '';
            const proprietaireVehicule = document.querySelector(`.associe-vehicule-proprietaire[data-index="${index}"]`)?.value || '';
            const usageProPourcent = parseInt(document.querySelector(`.associe-vehicule-usage[data-index="${index}"]`)?.value) || 0;
            const marqueVehicule = document.querySelector(`.associe-vehicule-marque[data-index="${index}"]`)?.value || '';
            const modeleVehicule = document.querySelector(`.associe-vehicule-modele[data-index="${index}"]`)?.value || '';
            const immatriculationVehicule = document.querySelector(`.associe-vehicule-immat[data-index="${index}"]`)?.value || '';
            const energieVehicule = document.querySelector(`.associe-vehicule-energie[data-index="${index}"]`)?.value || '';
            const dateAchatVehicule = document.querySelector(`.associe-vehicule-dateachat[data-index="${index}"]`)?.value || '';
            const kilometrageVehicule = parseInt(document.querySelector(`.associe-vehicule-km[data-index="${index}"]`)?.value) || 0;
            const puissanceFiscaleCV = parseInt(document.querySelector(`.associe-vehicule-cv[data-index="${index}"]`)?.value) || 0;

            // Ne garder que les associés avec au moins un nom
            if (nom || prenom) {
                associes.push({
                    titre,
                    nom,
                    prenom,
                    etatCivil,
                    dateNaissance,
                    lieuNaissance,
                    nationalite,
                    typePieceIdentite,
                    numeroPieceIdentite,
                    expirationPieceIdentite,
                    regimeMatrimonial,
                    conjointNom,
                    conjointPrenom,
                    renseignerIdConjoint,
                    email,
                    telephone,
                    adresse,
                    codePostal,
                    ville,
                    dateEntree,
                    dateSortie,
                    nombreParts,
                    montantParts,
                    pourcentageCapital,
                    pourcentageDroitsVote,
                    valeurTotaleParts,
                    typeAssocie,
                    societeDenomination,
                    societeForme,
                    societeSIREN,
                    societeSIRET,
                    societeAdresse,
                    societeCodePostal,
                    societeVille,
                    representantNom,
                    representantPrenom,
                    representantFonction,
                    codeInterne: codeInterne || undefined,
                    utiliseVehicule,
                    typeVehicule,
                    proprietaireVehicule,
                    usageProPourcent,
                    marqueVehicule,
                    modeleVehicule,
                    immatriculationVehicule,
                    energieVehicule,
                    dateAchatVehicule,
                    kilometrageVehicule,
                    puissanceFiscaleCV
                });
            }
        });

        return associes;
    }

    /**
     * Charger les données des associés dans le formulaire
     */
    chargerAssociesData(associes) {
        if (!associes || associes.length === 0) {
            console.log('ℹ️ Aucun associé à charger');
            return;
        }

        console.log('👥 Chargement', associes.length, 'associé(s)');
        console.log('📊 Données associés brutes (avant conversion):', associes);

        // Définir le nombre d'associés
        const nombreInput = document.getElementById('nombreAssocies');
        if (nombreInput) {
            nombreInput.value = associes.length;
        }

        // Convertir les instances Associe en objets simples si nécessaire
        // (les instances Associe ont une méthode toJSON() qui retourne un objet simple)
        this.associesData = associes.map((associe, index) => {
            // Si c'est une instance de la classe Associe, utiliser toJSON()
            if (associe && typeof associe.toJSON === 'function') {
                const converted = associe.toJSON();
                console.log(`   ✓ Associé ${index + 1} converti (instance → objet):`, converted);
                return converted;
            }
            // Sinon, c'est déjà un objet simple
            console.log(`   ✓ Associé ${index + 1} déjà en format objet:`, associe);
            return associe;
        });

        console.log('📊 Données associés converties (après conversion):', this.associesData);
        console.log('📊 Vérification des champs pour le premier associé:', {
            nom: this.associesData[0]?.nom,
            prenom: this.associesData[0]?.prenom,
            email: this.associesData[0]?.email,
            telephone: this.associesData[0]?.telephone,
            nombreParts: this.associesData[0]?.nombreParts,
            montantParts: this.associesData[0]?.montantParts,
            typeAssocie: this.associesData[0]?.typeAssocie
        });

        // Générer les formulaires avec les données converties
        this.genererFormulairesAssocies(associes.length);
        
        // Vérifier que les formulaires sont bien pré-remplis après génération
        setTimeout(() => {
            const firstNom = document.querySelector('.associe-nom[data-index="0"]');
            const firstPrenom = document.querySelector('.associe-prenom[data-index="0"]');
            if (firstNom && firstPrenom) {
                console.log('✅ Vérification post-génération:', {
                    nomValue: firstNom.value,
                    prenomValue: firstPrenom.value,
                    nomAttendu: this.associesData[0]?.nom,
                    prenomAttendu: this.associesData[0]?.prenom
                });
            }
        }, 100);
    }

    /**
     * Rafraîchit la vue Associés avec les données actuelles de l'exercice (formulaires détaillés).
     * À appeler après une modification des associés depuis une autre vue ou pour resynchroniser l'affichage.
     */
    rafraichirVueAssocies() {
        if (typeof currentAdmin === 'undefined' || !currentAdmin.societe) return;
        const exercice = currentAdmin.societe.getExerciceActif && currentAdmin.societe.getExerciceActif();
        if (!exercice || !exercice.juridique) return;
        const associes = exercice.juridique.associes;
        const n = (exercice.juridique.nombreAssocies || (associes && associes.length) || 0);
        if (n === 0) return;
        if (associes && associes.length > 0) {
            this.chargerAssociesData(associes);
        } else {
            this.genererFormulairesAssocies(n);
        }
    }

    /**
     * Valider les données des associés (via InputManager / Gestion des champs de saisie).
     * Utilise les mêmes champs et règles que la vue (ASSOCIES_REQUIRED_FIELDS).
     */
    validerAssocies() {
        const container = document.getElementById('associesContainer');
        if (!container) return { valid: true, associes: [] };

        const cards = container.querySelectorAll('.associe-card');
        if (cards.length === 0) {
            return { valid: true, associes: [] };
        }

        if (window.InputManager && TabsManager.ASSOCIES_REQUIRED_FIELDS) {
            for (let i = 0; i < cards.length; i++) {
                for (const field of TabsManager.ASSOCIES_REQUIRED_FIELDS) {
                    const el = InputManager.getElement(field.id + '-' + i);
                    if (!el) continue;
                    const result = InputManager.validate(el, field.rules);
                    if (!result.valid) {
                        InputManager.setValidityState(el, false, result.message);
                        return {
                            valid: false,
                            error: `Associé ${i + 1} : ${field.label}`,
                            associes: []
                        };
                    }
                    InputManager.setValidityState(el, true);
                }
            }
            const associesInput = this.getAssociesData();
            const duplicateError = this._detecterDoublonsNomPrenomAdresse(associesInput);
            if (duplicateError) {
                return { valid: false, error: duplicateError, associes: [] };
            }
            return { valid: true, associes: associesInput };
        }

        // Fallback si InputManager absent : validation sur les données collectées
        const associes = this.getAssociesData();
        for (let i = 0; i < associes.length; i++) {
            const a = associes[i];
            if (!a.nom || !a.prenom) {
                return { valid: false, error: `Associé ${i + 1} : Le nom et le prénom sont obligatoires`, associes: [] };
            }
            if (!a.dateEntree || String(a.dateEntree).trim() === '') {
                return { valid: false, error: `Associé ${i + 1} : La date d'entrée est obligatoire`, associes: [] };
            }
            if (!a.email || String(a.email).trim() === '') {
                return { valid: false, error: `Associé ${i + 1} : L'email est obligatoire`, associes: [] };
            }
            if (!a.nombreParts || a.nombreParts <= 0) {
                return { valid: false, error: `Associé ${i + 1} : Le nombre de parts est obligatoire`, associes: [] };
            }
            if (a.montantParts == null || a.montantParts < 0) {
                return { valid: false, error: `Associé ${i + 1} : Le montant des parts est obligatoire`, associes: [] };
            }
        }
        // Bloquer les doublons : même nom + prénom + adresse complète interdit
        const duplicateError = this._detecterDoublonsNomPrenomAdresse(associes);
        if (duplicateError) {
            return { valid: false, error: duplicateError, associes: [] };
        }
        return { valid: true, associes };
    }

    /**
     * Détecte si la liste contient deux associés avec le même nom, prénom et adresse complète.
     * @param {Array} associes - Liste des associés (objets avec nom, prenom, adresse, codePostal, ville)
     * @returns {string|null} Message d'erreur si doublon détecté, null sinon
     */
    _detecterDoublonsNomPrenomAdresse(associes) {
        if (!associes || associes.length < 2) return null;
        const n = (s) => (s || '').trim().toLowerCase();
        const seen = new Map();
        for (let i = 0; i < associes.length; i++) {
            const a = associes[i];
            const nom = n(a.nom);
            const prenom = n(a.prenom);
            if (!nom && !prenom) continue;
            const adresse = n(a.adresse);
            const codePostal = n(a.codePostal);
            const ville = n(a.ville);
            const cle = prenom + '|' + nom + '|' + [adresse, codePostal, ville].join('|');
            if (seen.has(cle)) {
                const firstIndex = seen.get(cle);
                return `Deux associés ont le même nom, prénom et adresse complète (associés ${firstIndex + 1} et ${i + 1}). Veuillez modifier l'un des deux ou supprimer le doublon.`;
            }
            seen.set(cle, i);
        }
        return null;
    }

    /**
     * Réinitialiser les formulaires d'associés
     */
    resetAssocies() {
        const container = document.getElementById('associesContainer');
        if (container) {
            container.innerHTML = '';
        }

        document.getElementById('capitalWidget').classList.add('hidden');
        
        const nombreInput = document.getElementById('nombreAssocies');
        if (nombreInput) {
            nombreInput.value = '';
        }

        this.associesData = [];
    }

    /**
     * Obtenir le nombre d'associés
     */
    getNombreAssocies() {
        return this.getAssociesData().length;
    }
}

/** Champs obligatoires associés (alignés sur la vue / InputManager) */
TabsManager.ASSOCIES_REQUIRED_FIELDS = [
    { id: 'associe-nom', rules: { required: true }, label: 'Le nom est obligatoire' },
    { id: 'associe-prenom', rules: { required: true }, label: 'Le prénom est obligatoire' },
    { id: 'associe-email', rules: { required: true }, label: "L'email est obligatoire" },
    { id: 'associe-dateentree', rules: { required: true }, label: "La date d'entrée est obligatoire" },
    { id: 'associe-parts', rules: { required: true }, label: 'Le nombre de parts est obligatoire' },
    { id: 'associe-montant', rules: { required: true, min: 0 }, label: 'Le montant des parts est obligatoire' }
];

// ============================================
// INSTANCE GLOBALE
// ============================================

const tabsManager = new TabsManager();
window.tabsManager = tabsManager;

console.log('✅ TabsManager chargé');

