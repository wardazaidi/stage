/**
 * ============================================
 * ⚠️ ALERTE MANAGER
 * Système de gestion des alertes et anomalies
 * ============================================
 */

// ============================================
// CLASSE ALERTEMANAGER
// ============================================

class AlerteManager {
    constructor() {
        this.anomalies = [];
        this.pourcentage = 0;
        this.autoRefreshInterval = null;
        this.refreshDebounceTimer = null;
        this.lastRefreshTime = 0;
        this.minRefreshInterval = typeof window.getDelaiParam === 'function'
            ? window.getDelaiParam('alerteMinRefreshIntervalMs', 5000)
            : 5000;
    }

    /**
     * Vérifie si la société est encore "Société à configurer" (raison sociale par défaut)
     */
    _isSocieteAConfigurer() {
        if (typeof dataManager === 'undefined') return false;
        const admin = dataManager.getCurrentAdministrateur();
        if (!admin || !admin.societe) return false;
        const rs = admin.societe.raisonSociale || (admin.societe.getExerciceActif?.()?.juridique?.raisonSociale) || '';
        return (rs || '').trim().toLowerCase() === 'société à configurer';
    }

    /**
     * Détecter toutes les anomalies du compte actif
     */
    detecterAnomalies() {
        console.log('🔍 Détection anomalies...');

        // Utiliser le validationManager pour détecter
        if (typeof validationManager === 'undefined') {
            console.error('❌ ValidationManager non disponible');
            return;
        }

        const result = validationManager.detecterAnomalies();
        
        this.anomalies = result.anomalies;
        this.pourcentage = result.pourcentage;

        console.log(`📊 ${this.anomalies.length} anomalie(s) détectée(s)`);
        console.log(`📊 Complétion: ${this.pourcentage}%`);

        return result;
    }

    /**
     * Afficher/masquer l'élément de menu "Données incomplètes"
     */
    afficherWidget(vueActive = null) {
        const menuItem = document.getElementById('donneesIncompletesMenuItem');
        const badge = document.getElementById('incompleteBadge');
        
        if (!menuItem || !badge) return;

        const result = this.detecterAnomalies();

        // Compter obligatoires ET recommandés
        const obligatoiresCount = this.anomalies.filter(a => a.type === 'obligatoire').length;
        const recommandesCount = this.anomalies.filter(a => a.type === 'recommande').length;
        const totalCount = obligatoiresCount + recommandesCount;
        const societeAConfigurer = this._isSocieteAConfigurer();

        // Si pas d'anomalies ET société déjà configurée, masquer le menu
        if (totalCount === 0 && !societeAConfigurer) {
            menuItem.style.display = 'none';
            return;
        }

        // Afficher le menu avec le badge (obligatoires + recommandés ou alerte Société à configurer)
        menuItem.style.display = 'block';
        
        // Mettre à jour le badge avec les détails
        const badgeDetails = document.getElementById('incompleteBadgeDetails');
        let badgeText = '';
        
        if (obligatoiresCount > 0) {
            badgeText += `${obligatoiresCount} champ${obligatoiresCount > 1 ? 's' : ''} obligatoire${obligatoiresCount > 1 ? 's' : ''} nécessitent votre attention`;
        }
        
        if (recommandesCount > 0) {
            if (badgeText) badgeText += ' • ';
            badgeText += `${recommandesCount} champ${recommandesCount > 1 ? 's' : ''} recommandé${recommandesCount > 1 ? 's' : ''}`;
        }
        
        if (badgeDetails) {
            badgeDetails.textContent = badgeText || (societeAConfigurer ? 'Société à configurer – renseignez la raison sociale' : badgeText);
        }
        
        badge.style.display = 'block';
    }


    /**
     * Afficher le badge de notification sur "Mon Profil"
     */
    afficherBadge() {
        const badge = document.getElementById('profileBadge');
        if (!badge) return;

        const result = this.detecterAnomalies();

        // Compter obligatoires ET recommandés
        const obligatoiresCount = this.anomalies.filter(a => a.type === 'obligatoire').length;
        const recommandesCount = this.anomalies.filter(a => a.type === 'recommande').length;
        const totalCount = obligatoiresCount + recommandesCount;
        const societeAConfigurer = this._isSocieteAConfigurer();

        if (totalCount === 0 && !societeAConfigurer) {
            badge.style.display = 'none';
            return;
        }

        badge.textContent = totalCount > 0 ? totalCount : '!';
        badge.style.display = 'inline-block';
    }

    /**
     * Masquer l'élément de menu
     */
    masquerWidget() {
        const menuItem = document.getElementById('donneesIncompletesMenuItem');
        if (menuItem) {
            menuItem.style.display = 'none';
        }
    }

    /**
     * Masquer temporairement l'élément de menu
     */
    masquerTemporairement(duree = 300000) {
        this.masquerWidget();
        setTimeout(() => {
            this.afficherWidget();
        }, duree);
    }

    /**
     * Rafraîchir toutes les alertes (avec debounce)
     * Widget affiché dans la sidebar
     */
    rafraichirAlertes(vueActive = null, force = false) {
        const now = Date.now();
        
        // Si pas assez de temps écoulé depuis le dernier rafraîchissement, annuler
        if (!force && (now - this.lastRefreshTime) < this.minRefreshInterval) {
            // Annuler le timer précédent et en créer un nouveau
            if (this.refreshDebounceTimer) {
                clearTimeout(this.refreshDebounceTimer);
            }
            
            // Programmer un rafraîchissement après le délai minimum
            this.refreshDebounceTimer = setTimeout(() => {
                this.rafraichirAlertes(vueActive, true);
            }, this.minRefreshInterval - (now - this.lastRefreshTime));
            
            return;
        }
        
        // Annuler tout timer en attente
        if (this.refreshDebounceTimer) {
            clearTimeout(this.refreshDebounceTimer);
            this.refreshDebounceTimer = null;
        }
        
        console.log('🔄 Rafraîchissement des alertes...');
        
        // Widget dans la sidebar
        this.afficherWidget(vueActive);
        
        // Badge sur Mon Profil
        this.afficherBadge();
        
        // Alerte rouge modale si société = "Société à configurer" (même si statut 100%)
        if (this._isSocieteAConfigurer()) {
            const sessionKey = 'societeAConfigurerAlerteShown';
            if (!sessionStorage.getItem(sessionKey)) {
                sessionStorage.setItem(sessionKey, '1');
                this.afficherModaleAlerte(
                    'Votre société n\'a pas encore été configurée.\n\nLa raison sociale "Société à configurer" est une valeur par défaut. Veuillez renseigner la raison sociale, le SIRET et les autres informations de votre société dans Informations juridiques.',
                    'error',
                    '⚠️ Société à configurer'
                );
            }
        } else {
            sessionStorage.removeItem('societeAConfigurerAlerteShown');
        }
        
        this.lastRefreshTime = Date.now();
    }

    /**
     * Aller à la vue des données incomplètes pour compléter les données
     */
    allerAValidation() {
        console.log('✅ Navigation vers les modules…');
        if (typeof showView === 'function') {
            showView('maSocieteModules');
        } else {
            document.querySelectorAll('.view-container').forEach(v => v.classList.add('hidden'));
            document.getElementById('maSocieteModulesView')?.classList.remove('hidden');
            document.querySelectorAll('.sidebar-menu a').forEach(a => a.classList.remove('active'));
            document.querySelector('[data-view="maSocieteModules"]')?.classList.add('active');
        }
        
        // Scroll en haut
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    /**
     * Démarrer le rafraîchissement automatique
     */
    demarrerAutoRefresh(intervalSeconds = 30) {
        console.log(`🔄 Auto-refresh activé (${intervalSeconds}s)`);
        
        // Arrêter l'ancien si existant
        this.arreterAutoRefresh();
        
        // Démarrer le nouveau
        this.autoRefreshInterval = setInterval(() => {
            this.rafraichirAlertes();
        }, intervalSeconds * 1000);
    }

    /**
     * Arrêter le rafraîchissement automatique
     */
    arreterAutoRefresh() {
        if (this.autoRefreshInterval) {
            clearInterval(this.autoRefreshInterval);
            this.autoRefreshInterval = null;
            console.log('⏹️ Auto-refresh arrêté');
        }
    }

    /**
     * Afficher une modale persistante avec bouton FERMER
     */
    afficherModaleAlerte(message, type = 'info', titre = null) {
        console.log(`${type === 'error' ? '❌' : type === 'success' ? '✅' : type === 'warning' ? '⚠️' : 'ℹ️'} ${type}:`, message);
        
        // Déterminer les couleurs et l'icône selon le type
        let bgColor, icon, borderColor;
        if (type === 'error' || type === 'danger') {
            bgColor = 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)';
            icon = '❌';
            borderColor = '#dc2626';
            titre = titre || 'Erreur';
        } else if (type === 'success') {
            bgColor = 'linear-gradient(135deg, #10b981 0%, #059669 100%)';
            icon = '✅';
            borderColor = '#059669';
            titre = titre || 'Succès';
        } else if (type === 'warning' || type === 'warn') {
            bgColor = 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)';
            icon = '⚠️';
            borderColor = '#d97706';
            titre = titre || 'Avertissement';
        } else {
            bgColor = 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)';
            icon = 'ℹ️';
            borderColor = '#2563eb';
            titre = titre || 'Information';
        }

        // Détecter si c'est un message "pas de société" pour fermeture automatique
        const messageLower = message.toLowerCase();
        const isSocieteManquante = messageLower.includes('pas de société') || 
                                   messageLower.includes('aucune société') || 
                                   messageLower.includes('société manquante') ||
                                   messageLower.includes('pas de societe') ||
                                   messageLower.includes('aucune societe') ||
                                   messageLower.includes('votre compte n\'a pas de société') ||
                                   messageLower.includes('votre compte n\'a pas de societe') ||
                                   messageLower.includes('n\'a pas de société associée') ||
                                   messageLower.includes('n\'a pas de societe associee');

        // Générer un ID unique pour la modale
        const modalId = 'alerteModal_' + Date.now();
        
        // Échapper le message pour la sécurité (éviter XSS)
        const escapeHtml = (text) => {
            const div = document.createElement('div');
            div.textContent = text;
            return div.innerHTML;
        };
        
        const messageEscaped = escapeHtml(message);
        const titreEscaped = escapeHtml(titre);
        
        // Créer la modale
        const modalHtml = `
            <div class="modal-overlay" id="${modalId}" onclick="if(typeof closeModal !== 'undefined') closeModal('${modalId}')" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0, 0, 0, 0.6); backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 10000;">
                <div class="modal" style="max-width: 600px; width: 100%; border-radius: 24px; overflow: hidden; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3); animation: scaleIn 0.3s ease-out;" onclick="event.stopPropagation()">
                    <!-- En-tête avec gradient -->
                    <div class="modal-header" style="background: ${bgColor}; padding: 28px; color: white; position: relative; overflow: hidden;">
                        <div style="position: absolute; top: -50px; right: -50px; width: 200px; height: 200px; background: rgba(255, 255, 255, 0.1); border-radius: 50%;"></div>
                        <div style="position: absolute; bottom: -30px; left: -30px; width: 150px; height: 150px; background: rgba(255, 255, 255, 0.1); border-radius: 50%;"></div>
                        <div style="display: flex; justify-content: space-between; align-items: center; position: relative; z-index: 1; flex-wrap: wrap; gap: 16px;">
                            <div style="display: flex; align-items: center; gap: 16px; flex: 1;">
                                <div style="font-size: 48px; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">${icon}</div>
                                <div>
                                    <h3 style="margin: 0 0 4px 0; font-size: 24px; font-weight: 700; text-shadow: 0 2px 4px rgba(0,0,0,0.2);">${titreEscaped}</h3>
                                </div>
                            </div>
                        </div>
                    </div>
                    <!-- Corps de la modale -->
                    <div class="modal-body" style="padding: 32px; background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);">
                        <div style="font-size: 16px; color: var(--text-primary); line-height: 1.6; white-space: pre-line;">
                            ${messageEscaped}
                        </div>
                    </div>
                    <!-- Pied de la modale avec bouton FERMER -->
                    <div class="modal-footer" style="padding: 24px 32px; background: #f8fafc; border-top: 1px solid #e5e7eb; display: flex; justify-content: flex-end; gap: 12px;">
                        <button onclick="if(typeof closeModal !== 'undefined') closeModal('${modalId}'); else document.getElementById('${modalId}')?.remove();" style="
                            background: ${bgColor};
                            color: white;
                            border: none;
                            padding: 12px 32px;
                            border-radius: 12px;
                            font-size: 16px;
                            font-weight: 700;
                            cursor: pointer;
                            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
                            transition: all 0.3s ease;
                        " onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(0, 0, 0, 0.2)';" onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(0, 0, 0, 0.15)';">
                            FERMER
                        </button>
                    </div>
                </div>
            </div>
        `;

        // Ajouter la modale au DOM
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = modalHtml;
        const modal = tempDiv.firstElementChild;
        document.body.appendChild(modal);

        // Animation d'entrée
        setTimeout(() => {
            modal.style.opacity = '1';
        }, 10);
        
        // Fermeture automatique pour les messages d'info et de rappel (après 20 secondes)
        // S'applique à tous les messages de type 'info' et 'warning' (avertissements/rappels)
        // Et aussi aux messages d'erreur concernant la société manquante
        const isInfoOuRappel = type === 'info' || type === 'warning' || type === 'warn';
        const isErreurSocieteManquante = isSocieteManquante && (type === 'error' || type === 'danger');
        
        if (isInfoOuRappel || isErreurSocieteManquante) {
            setTimeout(() => {
                const modalElement = document.getElementById(modalId);
                if (modalElement) {
                    // Animation de fermeture
                    modalElement.style.opacity = '0';
                    modalElement.style.transition = 'opacity 0.3s ease-out';
                    setTimeout(() => {
                        if (typeof closeModal !== 'undefined') {
                            closeModal(modalId);
                        } else {
                            modalElement.remove();
                        }
                    }, 300);
                }
            }, typeof window.getDelaiParam === 'function'
                ? window.getDelaiParam('alerteModaleFermetureAutoMs', 20000)
                : 20000);
        }
    }

    /**
     * Afficher une alerte de succès (modale persistante)
     */
    afficherSucces(message, duree = null) {
        this.afficherModaleAlerte(message, 'success');
    }

    /**
     * Afficher une alerte d'erreur (modale persistante)
     */
    afficherErreur(message, duree = null) {
        this.afficherModaleAlerte(message, 'error');
    }

    /**
     * Déterminer le type d'input selon le champ
     */
    getInputType(anomalie) {
        const champId = anomalie.fieldId || anomalie.champ.toLowerCase().replace(/\s+/g, '_');
        
        // Champs de type select
        if (champId.includes('forme') && champId.includes('juridique')) return 'select';
        if (champId.includes('regime') && champId.includes('fiscal')) return 'select';
        if (champId.includes('regime') && champId.includes('tva')) return 'select';
        
        // Champs de type textarea
        if (champId.includes('objet') && champId.includes('social')) return 'textarea';
        
        // Champs de type date
        if (champId.includes('date')) return 'date';
        
        // Champs de type number
        if (champId.includes('capital') || champId.includes('nombre') || champId.includes('siret') || champId.includes('postal')) return 'text';
        
        // Par défaut : text
        return 'text';
    }

    /**
     * Générer un select pour un champ
     */
    generateSelectInput(anomalie, champId) {
        const champIdLower = champId.toLowerCase();
        let html = `<select id="quick_${champId}" class="form-select anomalie-quick-input">`;
        html += '<option value="">Sélectionnez...</option>';
        
        // Forme juridique
        if (champIdLower.includes('forme') && champIdLower.includes('juridique')) {
            html += '<option value="SARL">SARL</option>';
            html += '<option value="SAS">SAS</option>';
            html += '<option value="SA">SA</option>';
            html += '<option value="SASU">SASU</option>';
            html += '<option value="EURL">EURL</option>';
            html += '<option value="SNC">SNC</option>';
            html += '<option value="EI">Entreprise Individuelle</option>';
        }
        // Régime fiscal
        else if (champIdLower.includes('regime') && champIdLower.includes('fiscal')) {
            html += '<option value="Auto-entrepreneur">Auto-entrepreneur</option>';
            html += '<option value="Déclaration Contrôlée">Déclaration Contrôlée</option>';
            html += '<option value="Micro BA">Micro BA (Bénéfices Agricoles)</option>';
            html += '<option value="Réel Normal">Réel Normal</option>';
            html += '<option value="Réel Simplifié">Réel Simplifié</option>';
        }
        // Type d'impôt
        else if (champIdLower.includes('type') && champIdLower.includes('impot')) {
            html += '<option value="IS">IS - Impôt sur les Sociétés</option>';
            html += '<option value="IR">IR - Impôt sur le Revenu</option>';
        }
        // Catégorie de revenu
        else if (champIdLower.includes('categorie') && champIdLower.includes('revenu')) {
            html += '<option value="Association">Association</option>';
            html += '<option value="BA">BA - Bénéfices Agricoles</option>';
            html += '<option value="BIC">BIC - Bénéfices Industriels et Commerciaux</option>';
            html += '<option value="BNC">BNC - Bénéfices Non Commerciaux</option>';
            html += '<option value="RFONC">RFONC - Revenus Fonciers</option>';
        }
        // Régime TVA
        else if (champIdLower.includes('regime') && champIdLower.includes('tva')) {
            html += '<option value="Réel Mensuel">Réel Mensuel</option>';
            html += '<option value="Réel Trimestriel">Réel Trimestriel</option>';
            html += '<option value="Réel par Exercice">Réel par Exercice (annuel)</option>';
            html += '<option value="Franchise">Franchise en Base (exonéré)</option>';
        }
        // Jour de dépôt TVA - Tous les jours du mois (1 à 31)
        else if (champIdLower.includes('jour') && champIdLower.includes('depot')) {
            for (let jour = 1; jour <= 31; jour++) {
                html += `<option value="${jour}">${jour} du mois</option>`;
            }
            html += '<option value="Fin de mois">Fin de mois</option>';
            html += '<option value="Variable">Variable selon échéance</option>';
        }
        
        html += '</select>';
        return html;
    }

    /**
     * Sauvegarder TOUS les champs en une seule fois
     */
    sauvegarderTousLesChamps() {
        console.log('💾 Sauvegarde de tous les champs...');
        
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe) {
            this.afficherErreur('Erreur : Société non trouvée', 2000);
            return;
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice) {
            this.afficherErreur('Erreur : Exercice non trouvé', 2000);
            return;
        }

        let champsRemplis = 0;
        let erreursValidation = [];
        const maxAffichees = 10;

        // Parcourir les anomalies et sauvegarder chaque champ rempli
        this.anomalies.slice(0, maxAffichees).forEach((anomalie, index) => {
            const champId = anomalie.fieldId || anomalie.champ.toLowerCase().replace(/\s+/g, '_');
            const inputElement = document.getElementById(`quick_${champId}`);
            
            if (!inputElement) return;
            
            const valeur = inputElement.value.trim();
            if (!valeur) {
                erreursValidation.push(anomalie.champ);
                return;
            }

            // Mapper et sauvegarder
            const realFieldId = this.mapQuickFieldToReal(champId);
            
            // Mettre à jour le champ réel
            const realField = document.getElementById(realFieldId);
            if (realField) {
                realField.value = valeur;
            }

            // Déterminer la catégorie
            let categorie = 'juridique';
            if (realFieldId.includes('URSSAF') || realFieldId.includes('salaries') || realFieldId.includes('convention') || realFieldId.includes('IDCC')) {
                categorie = 'social';
            } else if (realFieldId.includes('TVA') || realFieldId.includes('regime') || realFieldId.includes('impots')) {
                categorie = 'fiscal';
            }

            // Sauvegarder
            if (exercice[categorie]) {
                const fieldName = this.getRealFieldName(realFieldId);
                exercice[categorie][fieldName] = valeur;
                champsRemplis++;
                
                // Effet visuel
                inputElement.style.border = '2px solid var(--success-color)';
                inputElement.style.background = '#f0fdf4';
            }
        });

        // Sauvegarder une seule fois
        if (champsRemplis > 0) {
            dataManager.saveToLocalStorage();
            console.log(`✅ ${champsRemplis} champ(s) sauvegardé(s)`);
            
            // Afficher succès
            this.afficherSucces(`${champsRemplis} champ(s) enregistré(s) avec succès !`, 3000);
            
            // Rafraîchir après 1.5s
            setTimeout(() => {
                this.rafraichirAlertes();
            }, 1500);
        } else if (erreursValidation.length > 0) {
            this.afficherErreur(`Veuillez remplir au moins un champ (${erreursValidation.length} champ(s) vide(s))`, 3000);
        }
    }

    /**
     * Sauvegarder un champ rapidement depuis le widget
     */
    sauvegarderChampRapide(champId, onglet) {
        console.log('💾 Sauvegarde rapide champ:', champId);
        
        const inputElement = document.getElementById(`quick_${champId}`);
        if (!inputElement) {
            console.error('❌ Input non trouvé:', champId);
            return;
        }

        const valeur = inputElement.value.trim();
        if (!valeur) {
            this.afficherErreur('Veuillez entrer une valeur', 2000);
            return;
        }

        // Mapper le champId vers l'ID réel du formulaire
        const realFieldId = this.mapQuickFieldToReal(champId);
        
        // Mettre à jour le champ réel dans le formulaire principal
        const realField = document.getElementById(realFieldId);
        if (realField) {
            realField.value = valeur;
            
            // Déclencher l'événement change pour auto-save
            const event = new Event('input', { bubbles: true });
            realField.dispatchEvent(event);
        }

        // Sauvegarder dans dataManager
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe) {
            this.afficherErreur('Erreur : Société non trouvée', 2000);
            return;
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice) {
            this.afficherErreur('Erreur : Exercice non trouvé', 2000);
            return;
        }

        // Déterminer la catégorie (juridique, social, fiscal)
        let categorie = onglet || 'juridique';
        if (realFieldId.includes('URSSAF') || realFieldId.includes('salaries') || realFieldId.includes('convention') || realFieldId.includes('IDCC')) {
            categorie = 'social';
        } else if (realFieldId.includes('TVA') || realFieldId.includes('regime') || realFieldId.includes('impots')) {
            categorie = 'fiscal';
        }

        // Sauvegarder la valeur
        if (exercice[categorie]) {
            const fieldName = this.getRealFieldName(realFieldId);
            exercice[categorie][fieldName] = valeur;
            dataManager.saveToLocalStorage();
            
            console.log('✅ Champ sauvegardé:', fieldName, '=', valeur);
            
            // Afficher succès
            inputElement.style.border = '2px solid var(--success-color)';
            inputElement.style.background = '#f0fdf4';
            
            setTimeout(() => {
                inputElement.style.border = '';
                inputElement.style.background = '';
                
                // Rafraîchir les alertes
                this.rafraichirAlertes();
                
                // Afficher un message de succès si plus d'anomalies
                if (this.anomalies.length === 0) {
                    this.afficherSucces('Toutes les données obligatoires sont complètes !', 3000);
                }
            }, 1000);
        }
    }

    /**
     * Mapper un quick field ID vers un field ID réel
     */
    mapQuickFieldToReal(quickId) {
        const mapping = {
            'raison_sociale': 'raisonSociale',
            'forme_juridique': 'formeJuridique',
            'siret': 'siret',
            'adresse': 'adresse',
            'code_postal': 'codePostal',
            'ville': 'ville',
            'regime_fiscal': 'regimeFiscal',
            'type_d\'impôt': 'typeImpot',
            'type_impot': 'typeImpot',
            'categorie_de_revenu': 'categorieRevenu',
            'catégorie_de_revenu': 'categorieRevenu',
            'regime_tva': 'regimeTVA',
            'jour_de_dépôt_tva': 'jourDepotTVA',
            'jour_depot_tva': 'jourDepotTVA',
            'commentaire': 'commentaireFiscal',
            'observations': 'observationsFiscal',
            'capital_social': 'capitalSocial',
            'date_de_création': 'dateCreation',
            'numéro_rcs': 'numeroRCS',
            'objet_social': 'objetSocial',
            'numéro_urssaf': 'numeroURSSAF',
            'convention_collective': 'conventionCollective',
            'numéro_tva': 'numeroTVA',
            'centre_des_impôts': 'centreImpots'
        };
        
        return mapping[quickId] || quickId;
    }

    /**
     * Obtenir le nom du champ réel depuis l'ID
     */
    getRealFieldName(fieldId) {
        // Le nom du champ est généralement l'ID en camelCase
        return fieldId;
    }

    /**
     * Afficher une alerte d'information (modale persistante)
     */
    afficherInfo(message, duree = null) {
        this.afficherModaleAlerte(message, 'info');
    }

    /**
     * Remplacer alert() natif par des modales persistantes
     * Cette fonction peut être utilisée pour remplacer window.alert
     */
    static remplacerAlert() {
        // Sauvegarder l'original pour fallback
        if (!window._originalAlert) {
            window._originalAlert = window.alert;
        }
        
        window.alert = function(message) {
            if (typeof alerteManager !== 'undefined' && alerteManager) {
                // Déterminer le type selon le contenu du message
                let type = 'info';
                const msgLower = message.toLowerCase();
                if (message.includes('❌') || message.includes('Erreur') || msgLower.includes('error') || msgLower.includes('erreur')) {
                    type = 'error';
                } else if (message.includes('✅') || message.includes('Succès') || msgLower.includes('success') || msgLower.includes('succès')) {
                    type = 'success';
                } else if (message.includes('⚠️') || message.includes('Attention') || msgLower.includes('warning') || msgLower.includes('avertissement')) {
                    type = 'warning';
                }
                alerteManager.afficherModaleAlerte(message, type);
            } else {
                // Fallback vers alert() natif si alerteManager n'est pas disponible
                if (window._originalAlert) {
                    window._originalAlert(message);
                } else {
                    console.warn('alerteManager non disponible et alert() original non trouvé');
                }
            }
        };
        
        console.log('✅ window.alert() remplacé par des modales persistantes');
    }

    /**
     * Obtenir les statistiques globales
     */
    getStatistiques() {
        const admin = dataManager.getCurrentAdministrateur();
        if (!admin || !admin.societe) return null;

        const exercices = admin.societe.getTousLesExercices();
        const exercicesOuverts = admin.societe.getExercicesOuverts();

        return {
            totalExercices: exercices.length,
            exercicesOuverts: exercicesOuverts.length,
            anomaliesCount: this.anomalies.length,
            pourcentageCompletion: this.pourcentage,
            champsMissing: this.anomalies.filter(a => a.type === 'obligatoire').length,
            champsRecommandes: this.anomalies.filter(a => a.type === 'recommande').length
        };
    }

    /**
     * Vérifier la compatibilité des comptes (migration)
     */
    verifierCompatibiliteComptes() {
        console.log('🔍 Vérification compatibilité comptes...');

        const admins = dataManager.getAllAdministrateurs();
        const comptesIncompatibles = [];

        admins.forEach(admin => {
            if (admin.societe) {
                // Vérifier si la structure exercices existe
                if (!admin.societe.exercices || admin.societe.exercices.length === 0) {
                    comptesIncompatibles.push({
                        id: admin.id,
                        username: admin.username,
                        raison: 'Structure exercices manquante'
                    });
                }
            }
        });

        if (comptesIncompatibles.length > 0) {
            console.warn('⚠️ Comptes incompatibles détectés:', comptesIncompatibles);
            return {
                compatible: false,
                comptes: comptesIncompatibles
            };
        }

        console.log('✅ Tous les comptes sont compatibles');
        return {
            compatible: true,
            comptes: []
        };
    }

    /**
     * Afficher une alerte de compatibilité
     */
    afficherAlerteCompatibilite() {
        const result = this.verifierCompatibiliteComptes();
        
        if (!result.compatible) {
            console.warn('⚠️ Migration nécessaire pour', result.comptes.length, 'compte(s)');
            this.afficherInfo(
                `⚠️ ${result.comptes.length} compte(s) nécessite(nt) une mise à jour. La migration sera effectuée automatiquement lors de la prochaine sauvegarde.`,
                6000
            );
        }
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const alerteManager = new AlerteManager();
window.alerteManager = alerteManager;

if (typeof logger !== 'undefined') {
    logger.init('AlerteManager initialisé');
} else {
    console.log('✅ AlerteManager initialisé');
}

// Remplacer alert() natif par des modales persistantes
AlerteManager.remplacerAlert();

// Démarrer l'auto-refresh après initialisation complète du dashboard
document.addEventListener('DOMContentLoaded', function() {
    // Attendre que tout soit chargé
    setTimeout(() => {
        if (localStorage.getItem('isLoggedIn') === 'true') {
            // Vérifier compatibilité
            alerteManager.verifierCompatibiliteComptes();
            
            // Démarrer auto-refresh
            var intervalMs = typeof window.getDelaiParam === 'function' ? window.getDelaiParam('alerteAutoRefreshIntervalMs', 30000) : 30000;
            alerteManager.demarrerAutoRefresh(intervalMs / 1000);
        }
    }, 1000);
});

