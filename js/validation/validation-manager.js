/**
 * ============================================
 * ✅ VALIDATION MANAGER
 * Système de validation intelligente
 * ============================================
 */

// ============================================
// DÉFINITION DES CHAMPS
// ============================================

const CHAMPS_OBLIGATOIRES = {
    juridique: [
        { id: 'raisonSociale', label: 'Raison Sociale', onglet: 'juridique' },
        { id: 'formeJuridique', label: 'Forme Juridique', onglet: 'juridique' },
        { id: 'capitalSocial', label: 'Capital Social', onglet: 'juridique' },
        { id: 'siret', label: 'SIRET', onglet: 'juridique' },
        { id: 'adresse', label: 'Adresse', onglet: 'juridique' },
        { id: 'codePostal', label: 'Code Postal', onglet: 'juridique' },
        { id: 'ville', label: 'Ville', onglet: 'juridique' },
        { id: 'dateCreation', label: 'Date de Création', onglet: 'juridique' },
        { id: 'numeroRCS', label: 'Numéro RCS', onglet: 'juridique' }
    ],
    fiscal: [
        { id: 'numeroTVA', label: 'Numéro TVA', onglet: 'fiscal' },
        { id: 'regimeFiscal', label: 'Régime Fiscal', onglet: 'fiscal' },
        { id: 'typeImpot', label: 'Type d\'Impôt', onglet: 'fiscal' },
        { id: 'categorieRevenu', label: 'Catégorie de Revenu', onglet: 'fiscal' },
        { id: 'regimeTVA', label: 'Régime TVA', onglet: 'fiscal' },
        { id: 'jourDepotTVA', label: 'Jour de Dépôt TVA', onglet: 'fiscal' }
    ]
};

const CHAMPS_RECOMMANDES = {
    juridique: [
        { id: 'objetSocial', label: 'Objet Social', onglet: 'juridique' }
    ],
    social: [
        { id: 'numeroURSSAF', label: 'Numéro URSSAF', onglet: 'social' },
        { id: 'conventionCollective', label: 'Convention Collective', onglet: 'social' }
    ],
    fiscal: [
        { id: 'centreImpots', label: 'Centre des Impôts', onglet: 'fiscal' },
        { id: 'commentaireFiscal', label: 'Commentaire', onglet: 'fiscal' },
        { id: 'observationsFiscal', label: 'Observations', onglet: 'fiscal' }
    ]
};

// ============================================
// CLASSE VALIDATIONMANAGER
// ============================================

class ValidationManager {
    constructor() {
        this.champsManquantsObligatoires = [];
        this.champsManquantsRecommandes = [];
        this.pourcentageCompletion = 0;
        this.vueSocialActive = true; // Section Social incluse dans le taux si true (gestionSalaries === 'Oui')
        this.detectionDebounceTimer = null;
        this.lastDetectionTime = 0;
        this.minDetectionInterval = typeof window.getDelaiParam === 'function'
            ? window.getDelaiParam('validationMinDetectionIntervalMs', 3000)
            : 3000;
        this.lastDetectionResult = null; // Cache du dernier résultat
    }

    /**
     * Valider le formulaire complet
     * @param {Object} data - Données du formulaire
     * @param {Object} options - Options (vueSocialActive: si true, la section Social compte dans le taux)
     * @returns {Object} - Résultat de la validation
     */
    validerFormulaire(data, options = {}) {
        console.log('✅ Validation du formulaire...');
        this.vueSocialActive = options.hasOwnProperty('vueSocialActive') ? options.vueSocialActive : true;

        this.champsManquantsObligatoires = [];
        this.champsManquantsRecommandes = [];

        // Vérifier champs obligatoires
        this.verifierChamps(CHAMPS_OBLIGATOIRES, data, true);

        // Vérifier champs recommandés (section Social exclue si vue Social non activée)
        this.verifierChamps(CHAMPS_RECOMMANDES, data, false);

        // Calculer pourcentage (Social exclu du total si non activée)
        this.calculerPourcentage();

        const estValide = this.champsManquantsObligatoires.length === 0;

        console.log('📊 Résultat validation:');
        console.log('  - Obligatoires manquants:', this.champsManquantsObligatoires.length);
        console.log('  - Recommandés manquants:', this.champsManquantsRecommandes.length);
        console.log('  - Complétion:', this.pourcentageCompletion + '%');
        console.log('  - Valide:', estValide);

        return {
            estValide,
            champsMissing: this.champsManquantsObligatoires,
            champsRecommandes: this.champsManquantsRecommandes,
            pourcentage: this.pourcentageCompletion
        };
    }

    /**
     * Vérifier un ensemble de champs
     */
    verifierChamps(champsDefinition, data, isObligatoire) {
        for (const categorie in champsDefinition) {
            if (categorie === 'social' && !this.vueSocialActive) continue;
            champsDefinition[categorie].forEach(champ => {
                // Essayer d'abord de récupérer depuis le DOM
                const element = document.getElementById(champ.id);
                let valeur = element ? element.value : null;
                
                // Si pas trouvé dans le DOM ou valeur vide, chercher dans les données fournies
                if ((!valeur || (typeof valeur === 'string' && valeur.trim() === '')) && data && data[categorie]) {
                    valeur = data[categorie][champ.id];
                }

                // Vérifier si la valeur est vide
                let estVide = false;
                
                if (valeur === null || valeur === undefined) {
                    estVide = true;
                } else if (typeof valeur === 'string') {
                    // Pour capitalSocial, considérer vide si string vide ou "0" ou "0.00"
                    if (champ.id === 'capitalSocial') {
                        estVide = valeur.trim() === '' || valeur.trim() === '0' || valeur.trim() === '0.00';
                    } else {
                        estVide = valeur.trim() === '';
                    }
                } else if (typeof valeur === 'number') {
                    // Pour capitalSocial, 0 est considéré comme vide
                    if (champ.id === 'capitalSocial') {
                        estVide = valeur === 0;
                    } else {
                        // Pour les autres, 0 peut être valide pour certains champs
                        const champsZeroValides = ['nombreSalaries', 'nombreAssocies'];
                        estVide = valeur === 0 && !champsZeroValides.includes(champ.id);
                    }
                } else {
                    estVide = false; // Autres types (booléen, objet, etc.)
                }
                
                if (estVide) {
                    if (isObligatoire) {
                        this.champsManquantsObligatoires.push(champ);
                        console.log(`   ⚠ Champ obligatoire manquant: ${champ.label} (${champ.id}) dans ${categorie}`);
                    } else {
                        this.champsManquantsRecommandes.push(champ);
                        console.log(`   💡 Champ recommandé manquant: ${champ.label} (${champ.id}) dans ${categorie}`);
                    }
                }
            });
        }
    }

    /**
     * Calculer le pourcentage de complétion
     */
    calculerPourcentage() {
        const totalChamps = this.getTotalChamps();
        const champsRemplis = totalChamps - this.champsManquantsObligatoires.length - this.champsManquantsRecommandes.length;
        this.pourcentageCompletion = Math.round((champsRemplis / totalChamps) * 100);
    }

    /**
     * Obtenir le nombre total de champs (section Social exclue si vue Social non activée)
     */
    getTotalChamps() {
        let total = 0;
        for (const categorie in CHAMPS_OBLIGATOIRES) {
            total += CHAMPS_OBLIGATOIRES[categorie].length;
        }
        for (const categorie in CHAMPS_RECOMMANDES) {
            if (categorie === 'social' && !this.vueSocialActive) continue;
            total += CHAMPS_RECOMMANDES[categorie].length;
        }
        return total;
    }

    /**
     * Afficher les indicateurs sur les champs manquants
     */
    afficherIndicateursChamps() {
        // Supprimer les anciens indicateurs
        document.querySelectorAll('.field-warning').forEach(el => el.remove());

        // Ajouter indicateurs pour champs obligatoires
        this.champsManquantsObligatoires.forEach(champ => {
            this.ajouterIndicateurChamp(champ.id, 'obligatoire');
        });

        // Ajouter indicateurs pour champs recommandés
        this.champsManquantsRecommandes.forEach(champ => {
            this.ajouterIndicateurChamp(champ.id, 'recommande');
        });
    }

    /**
     * Ajouter un indicateur visuel sur un champ
     */
    ajouterIndicateurChamp(champId, type) {
        const element = document.getElementById(champId);
        if (!element) return;

        const parent = element.parentElement;
        const label = parent.querySelector('label');

        if (label && !label.querySelector('.field-warning')) {
            const icon = document.createElement('span');
            icon.className = 'field-warning';
            icon.innerHTML = type === 'obligatoire' ? ' ⚠️' : ' ℹ️';
            icon.title = type === 'obligatoire' 
                ? 'Champ obligatoire manquant' 
                : 'Champ recommandé';
            icon.style.cursor = 'help';
            label.appendChild(icon);
        }

        // Ajouter classe CSS
        if (type === 'obligatoire') {
            element.style.borderColor = '#f59e0b';
        }
    }

    /**
     * Mettre à jour la barre de progression
     */
    updateProgressBar() {
        const progressFill = document.getElementById('progressFill');
        const progressPercentage = document.getElementById('progressPercentage');

        if (progressFill && progressPercentage) {
            progressFill.style.width = this.pourcentageCompletion + '%';
            progressPercentage.textContent = this.pourcentageCompletion + '%';

            // Changer la couleur selon le pourcentage
            progressFill.classList.remove('low', 'medium', 'high');
            if (this.pourcentageCompletion < 50) {
                progressFill.classList.add('low');
            } else if (this.pourcentageCompletion < 100) {
                progressFill.classList.add('medium');
            } else {
                progressFill.classList.add('high');
            }
        }
    }

    /**
     * Afficher le panneau de validation complet
     */
    afficherPanneauValidation() {
        const container = document.getElementById('validationContent');
        if (!container) return;

        let html = '';

        // Progress bar
        html += `
            <div class="progress-container" style="margin-bottom: 24px;">
                <div class="progress-header">
                    <label>Complétion globale</label>
                    <span class="progress-percentage">${this.pourcentageCompletion}%</span>
                </div>
                <div class="progress-bar">
                    <div class="progress-fill ${this.getProgressClass()}" style="width: ${this.pourcentageCompletion}%;"></div>
                </div>
            </div>
        `;

        // Statut global
        const statutIcon = this.pourcentageCompletion === 100 ? '✅' : '⚠️';
        const statutText = this.pourcentageCompletion === 100 
            ? 'Toutes les données sont complètes !' 
            : 'Certaines données sont manquantes';
        const statutClass = this.pourcentageCompletion === 100 ? 'success' : 'warning';

        html += `
            <div class="alert alert-${statutClass}" style="margin-bottom: 24px;">
                <span class="icon">${statutIcon}</span>
                <div class="alert-content">
                    <h4>${statutText}</h4>
                    <p>${this.champsManquantsObligatoires.length} champ(s) obligatoire(s) • ${this.champsManquantsRecommandes.length} champ(s) recommandé(s)</p>
                </div>
            </div>
        `;

        // Champs obligatoires manquants
        if (this.champsManquantsObligatoires.length > 0) {
            html += '<div class="validation-section">';
            html += '<h4>⚠️ Champs Obligatoires Manquants</h4>';
            html += '<ul class="validation-list">';
            this.champsManquantsObligatoires.forEach(champ => {
                html += `
                    <li>
                        <span>${champ.label}</span>
                        <button class="btn btn-sm btn-primary" onclick="validationManager.allerAuChamp('${champ.id}', '${champ.onglet}')">
                            Aller au champ
                        </button>
                    </li>
                `;
            });
            html += '</ul></div>';
        }

        // Champs recommandés manquants
        if (this.champsManquantsRecommandes.length > 0) {
            html += '<div class="validation-section">';
            html += '<h4>ℹ️ Champs Recommandés</h4>';
            html += '<ul class="validation-list">';
            this.champsManquantsRecommandes.forEach(champ => {
                html += `
                    <li>
                        <span>${champ.label}</span>
                        <button class="btn btn-sm btn-outline" onclick="validationManager.allerAuChamp('${champ.id}', '${champ.onglet}')">
                            Aller au champ
                        </button>
                    </li>
                `;
            });
            html += '</ul></div>';
        }

        // Si tout est complet
        if (this.pourcentageCompletion === 100) {
            html += `
                <div style="text-align: center; padding: 40px 20px;">
                    <div style="font-size: 64px; margin-bottom: 16px;">🎉</div>
                    <h3 style="color: var(--success-color); margin-bottom: 8px;">Félicitations !</h3>
                    <p style="color: var(--text-secondary);">Toutes vos données sont complètes et à jour.</p>
                </div>
            `;
        }

        container.innerHTML = html;
    }

    /**
     * Obtenir la classe CSS de la barre de progression
     */
    getProgressClass() {
        if (this.pourcentageCompletion < 50) return 'low';
        if (this.pourcentageCompletion < 100) return 'medium';
        return 'high';
    }

    /**
     * Naviguer vers un champ spécifique
     */
    allerAuChamp(champId, onglet) {
        console.log('🎯 Navigation vers:', champId, 'dans onglet', onglet);

        // Changer de vue si nécessaire
        const companyView = document.getElementById('companyView');
        if (companyView && companyView.classList.contains('hidden')) {
            // Activer la vue Ma Société
            document.querySelectorAll('.view-container').forEach(v => v.classList.add('hidden'));
            companyView.classList.remove('hidden');

            // Activer le menu
            document.querySelectorAll('.sidebar-menu a').forEach(a => a.classList.remove('active'));
            const companyLink = document.querySelector('[data-view="company"]');
            if (companyLink) companyLink.classList.add('active');

            // Mettre à jour le titre (nom de vue + société courante si disponible)
            if (typeof updatePageTitle === 'function') updatePageTitle('maSociete');
            else if (document.getElementById('pageTitle')) document.getElementById('pageTitle').textContent = 'Ma Société';
        }

        // Activer l'onglet correspondant
        const ongletButton = document.querySelector(`[data-tab="${onglet}"]`);
        if (ongletButton) {
            ongletButton.click();
        }

        // Attendre que l'onglet soit affiché
        setTimeout(() => {
            const element = document.getElementById(champId);
            if (element) {
                // Scroll vers l'élément
                element.scrollIntoView({ behavior: 'smooth', block: 'center' });

                // Focus
                setTimeout(() => {
                    element.focus();
                    // Animation flash
                    element.style.animation = 'pulse 1s';
                    setTimeout(() => {
                        element.style.animation = '';
                    }, 1000);
                }, 500);
            }
        }, 300);
    }

    /**
     * Détection des anomalies pour le compte actuel (avec debounce)
     */
    detecterAnomalies(force = false) {
        const now = Date.now();
        
        // Si pas assez de temps écoulé depuis la dernière détection, annuler
        if (!force && (now - this.lastDetectionTime) < this.minDetectionInterval) {
            // Annuler le timer précédent et en créer un nouveau
            if (this.detectionDebounceTimer) {
                clearTimeout(this.detectionDebounceTimer);
            }
            
            // Programmer une détection après le délai minimum
            this.detectionDebounceTimer = setTimeout(() => {
                this.detecterAnomalies(true);
            }, this.minDetectionInterval - (now - this.lastDetectionTime));
            
            // Retourner le dernier résultat en cache si disponible
            return this.lastDetectionResult || {
                hasAnomalies: false,
                anomalies: [],
                pourcentage: 0
            };
        }
        
        // Annuler tout timer en attente
        if (this.detectionDebounceTimer) {
            clearTimeout(this.detectionDebounceTimer);
            this.detectionDebounceTimer = null;
        }
        
        console.log('🔍 Détection des anomalies...');

        const admin = dataManager.getCurrentAdministrateur();
        if (!admin || !admin.societe) {
            const result = {
                hasAnomalies: false,
                anomalies: [],
                pourcentage: 0
            };
            this.lastDetectionResult = result;
            this.lastDetectionTime = Date.now();
            return result;
        }

        const exercice = admin.societe.getExerciceActif();
        if (!exercice) {
            const result = {
                hasAnomalies: true,
                anomalies: ['Aucun exercice actif'],
                pourcentage: 0
            };
            this.lastDetectionResult = result;
            this.lastDetectionTime = Date.now();
            return result;
        }

        // Récupérer les données pour validation
        const data = {
            juridique: exercice.juridique || {},
            social: exercice.social || {},
            fiscal: exercice.fiscal || {}
        };

        const vueSocialActive = !!(exercice.juridique && exercice.juridique.gestionSalaries === 'Oui');
        if (!vueSocialActive) {
            console.log('📋 Vue Social non activée : section Social exclue du calcul de complétion');
        }
        console.log('📋 Données pour validation:', {
            juridique: Object.keys(data.juridique).length + ' champs',
            social: vueSocialActive ? Object.keys(data.social).length + ' champs' : 'exclu (vue désactivée)',
            fiscal: Object.keys(data.fiscal).length + ' champs'
        });

        // Effectuer la validation (Social pris en compte seulement si vue activée)
        const validation = this.validerFormulaire(data, { vueSocialActive });

        const anomalies = [];

        // Ajouter les champs manquants obligatoires
        validation.champsMissing.forEach(champ => {
            anomalies.push({
                type: 'obligatoire',
                champ: champ.label,
                fieldId: champ.id,
                onglet: champ.onglet,
                section: this.getSectionName(champ.onglet)
            });
        });

        // Ajouter les champs manquants recommandés
        validation.champsRecommandes.forEach(champ => {
            anomalies.push({
                type: 'recommande',
                champ: champ.label,
                fieldId: champ.id,
                onglet: champ.onglet,
                section: this.getSectionName(champ.onglet)
            });
        });

        // Champs obligatoires et recommandés pour les associés (prendre en compte nombreAssocies pour afficher la section même si le tableau est vide)
        const associes = (exercice.juridique && exercice.juridique.associes) ? exercice.juridique.associes : [];
        let nombreAttendu = (exercice.juridique && exercice.juridique.nombreAssocies != null) ? Math.max(0, parseInt(exercice.juridique.nombreAssocies, 10) || 0) : 0;
        const paramInput = typeof document !== 'undefined' && document.getElementById('paramNombreAssocies');
        if (paramInput && paramInput.value !== '' && !isNaN(parseInt(paramInput.value, 10))) {
            nombreAttendu = Math.max(nombreAttendu, parseInt(paramInput.value, 10) || 0);
        }
        const count = Math.max(nombreAttendu, associes.length);
        for (let index = 0; index < count; index++) {
            const associe = associes[index];
            const raw = associe && typeof associe.toJSON === 'function' ? associe.toJSON() : (associe || {});
            const associeNum = index + 1;
            if (!raw.nom || String(raw.nom).trim() === '') {
                anomalies.push({ type: 'obligatoire', champ: `Associé ${associeNum} - Nom`, fieldId: `associe_${index}_nom`, onglet: 'associes', section: 'Associés', associeIndex: index, associeField: 'nom' });
            }
            if (!raw.prenom || String(raw.prenom).trim() === '') {
                anomalies.push({ type: 'obligatoire', champ: `Associé ${associeNum} - Prénom`, fieldId: `associe_${index}_prenom`, onglet: 'associes', section: 'Associés', associeIndex: index, associeField: 'prenom' });
            }
            if (!raw.dateEntree || String(raw.dateEntree).trim() === '') {
                anomalies.push({ type: 'obligatoire', champ: `Associé ${associeNum} - Date d'Entrée`, fieldId: `associe_${index}_dateEntree`, onglet: 'associes', section: 'Associés', associeIndex: index, associeField: 'dateEntree' });
            }
            if (!raw.email || String(raw.email).trim() === '') {
                anomalies.push({ type: 'obligatoire', champ: `Associé ${associeNum} - Email`, fieldId: `associe_${index}_email`, onglet: 'associes', section: 'Associés', associeIndex: index, associeField: 'email' });
            }
            if (!raw.nombreParts || Number(raw.nombreParts) <= 0) {
                anomalies.push({ type: 'obligatoire', champ: `Associé ${associeNum} - Nombre de parts`, fieldId: `associe_${index}_nombreParts`, onglet: 'associes', section: 'Associés', associeIndex: index, associeField: 'nombreParts' });
            }
            if (raw.montantParts == null || raw.montantParts === '' || Number(raw.montantParts) < 0) {
                anomalies.push({ type: 'obligatoire', champ: `Associé ${associeNum} - Montant des parts`, fieldId: `associe_${index}_montantParts`, onglet: 'associes', section: 'Associés', associeIndex: index, associeField: 'montantParts' });
            }
            if (!raw.telephone || String(raw.telephone).trim() === '') {
                anomalies.push({ type: 'recommande', champ: `Associé ${associeNum} - Téléphone`, fieldId: `associe_${index}_telephone`, onglet: 'associes', section: 'Associés', associeIndex: index, associeField: 'telephone' });
            }
        }

        const result = {
            hasAnomalies: anomalies.length > 0,
            anomalies,
            pourcentage: validation.pourcentage
        };
        
        // Mettre en cache le résultat
        this.lastDetectionResult = result;
        this.lastDetectionTime = Date.now();
        
        return result;
    }

    /**
     * Rafraîchir tous les indicateurs de validation
     */
    rafraichirValidation() {
        console.log('🔄 Rafraîchissement validation...');
        
        // Détecter anomalies
        const result = this.detecterAnomalies();
        
        // Mettre à jour progress bar
        this.pourcentageCompletion = result.pourcentage;
        this.updateProgressBar();
        
        // Mettre à jour indicateurs
        this.afficherIndicateursChamps();
        
        // Mettre à jour panneau validation
        this.afficherPanneauValidation();
        
        return result;
    }

    /**
     * Obtenir le nom de la section
     */
    getSectionName(onglet) {
        const sections = {
            'juridique': 'Informations Juridiques',
            'associes': 'Associés',
            'social': 'Informations Sociales',
            'fiscal': 'Informations Fiscales'
        };
        return sections[onglet] || 'Informations';
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const validationManager = new ValidationManager();
window.validationManager = validationManager;

console.log('✅ ValidationManager initialisé');

