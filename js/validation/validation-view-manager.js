/**
 * ============================================
 * ✅ VALIDATION VIEW MANAGER
 * Gestion de la vue Validation avec onglets
 * ============================================
 */

// ============================================
// CLASSE VALIDATIONVIEWMANAGER
// ============================================

class ValidationViewManager {
    constructor() {
        this.currentTab = 'juridique';
        this.tabs = ['juridique', 'associes', 'social', 'fiscal'];
        this.associesData = [];
        this.isInitialized = false;
    }

    /**
     * Initialiser le gestionnaire de vue validation
     */
    init() {
        console.log('✅ Initialisation ValidationViewManager...');

        this.initTabButtons();
        this.initNavigationButtons();
        this.initSaveButtons();
        this.initAssociesForm();
        this.initAutoSave();

        this.isInitialized = true;
        console.log('✅ ValidationViewManager initialisé');
    }

    /**
     * Initialiser les boutons d'onglets
     */
    initTabButtons() {
        const tabButtons = document.querySelectorAll('[data-validation-tab]');
        
        tabButtons.forEach(button => {
            button.addEventListener('click', () => {
                const tabName = button.getAttribute('data-validation-tab');
                this.switchTab(tabName);
            });
        });
    }

    /**
     * Initialiser les boutons de navigation
     */
    initNavigationButtons() {
        const btnNext = document.getElementById('btnNextValidationTab');
        const btnPrev = document.getElementById('btnPrevValidationTab');

        if (btnNext) {
            btnNext.addEventListener('click', () => this.nextTab());
        }

        if (btnPrev) {
            btnPrev.addEventListener('click', () => this.prevTab());
        }

        this.updateNavigationButtons();
    }

    /**
     * Initialiser les boutons de sauvegarde
     */
    initSaveButtons() {
        const btnSave1 = document.getElementById('btnSaveValidation');
        const btnSave2 = document.getElementById('btnSaveValidation2');

        if (btnSave1) {
            btnSave1.addEventListener('click', () => this.sauvegarderTout());
        }

        if (btnSave2) {
            btnSave2.addEventListener('click', () => this.sauvegarderTout());
        }
    }

    /**
     * Initialiser le formulaire des associés
     */
    initAssociesForm() {
        const btnGenerer = document.getElementById('btnGenererAssociesValidation');
        const nombreInput = document.getElementById('valNombreAssocies');

        if (btnGenerer) {
            btnGenerer.addEventListener('click', () => {
                const nombre = parseInt(nombreInput.value);
                if (nombre && nombre > 0 && nombre <= 50) {
                    this.genererFormulairesAssocies(nombre);
                } else {
                    alerteManager.afficherErreur('Veuillez entrer un nombre valide entre 1 et 50');
                }
            });
        }
    }

    /**
     * Initialiser l'auto-save sur changement
     */
    initAutoSave() {
        // Auto-save après 2 secondes d'inactivité
        let saveTimeout;
        const inputs = document.querySelectorAll('#validationView .form-input, #validationView .form-select');
        
        inputs.forEach(input => {
            input.addEventListener('input', () => {
                clearTimeout(saveTimeout);
                saveTimeout = setTimeout(() => {
                    this.sauvegarderTout(true); // true = sauvegarde silencieuse
                }, 2000);
            });
        });
    }

    /**
     * Changer d'onglet
     */
    switchTab(tabName) {
        console.log('📑 Changement onglet validation:', tabName);

        // Désactiver tous les onglets
        document.querySelectorAll('[data-validation-tab]').forEach(btn => {
            btn.classList.remove('active');
        });

        // Désactiver tous les contenus
        const contents = ['validationTabJuridique', 'validationTabAssocies', 'validationTabSocial', 'validationTabFiscal'];
        contents.forEach(id => {
            const element = document.getElementById(id);
            if (element) element.classList.remove('active');
        });

        // Activer l'onglet sélectionné
        const button = document.querySelector(`[data-validation-tab="${tabName}"]`);
        const content = document.getElementById(`validationTab${tabName.charAt(0).toUpperCase() + tabName.slice(1)}`);

        if (button) button.classList.add('active');
        if (content) {
            content.classList.add('active');
            content.style.animation = 'fadeIn 0.3s ease-out';
        }

        this.currentTab = tabName;
        this.updateNavigationButtons();

        // Scroll en haut
        window.scrollTo({ top: 0, behavior: 'smooth' });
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
        const btnNext = document.getElementById('btnNextValidationTab');
        const btnPrev = document.getElementById('btnPrevValidationTab');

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
     * Charger les données dans la vue validation
     */
    chargerDonnees() {
        console.log('📊 Chargement données dans vue validation...');

        const admin = dataManager.getCurrentAdministrateur();
        if (!admin || !admin.societe) {
            console.log('ℹ️ Aucune société');
            return;
        }

        const exercice = admin.societe.getExerciceActif();
        if (!exercice) {
            console.log('ℹ️ Aucun exercice actif');
            return;
        }

        // Charger juridique
        this.chargerJuridique(exercice.juridique);

        // Charger social
        this.chargerSocial(exercice.social);

        // Charger fiscal
        this.chargerFiscal(exercice.fiscal);

        // Charger associés
        this.chargerAssocies(exercice.juridique.associes);

        // Mettre à jour progress bar
        this.updateProgressBar();

        // Mettre à jour les badges des onglets
        this.updateTabBadges();

        // Appliquer la validation visuelle
        setTimeout(() => {
            this.appliquerValidationVisuelle();
        }, 100);

        console.log('✅ Données chargées');
    }

    /**
     * Charger les données juridiques
     */
    chargerJuridique(juridique) {
        this.setValeur('valRaisonSociale', juridique.raisonSociale);
        this.setValeur('valFormeJuridique', juridique.formeJuridique);
        this.setValeur('valCapitalSocial', juridique.capitalSocial);
        this.setValeur('valSiret', juridique.siret);
        this.setValeur('valAdresse', juridique.adresse);
        this.setValeur('valCodePostal', juridique.codePostal);
        this.setValeur('valVille', juridique.ville);
        this.setValeur('valDateCreation', juridique.dateCreation);
        this.setValeur('valNumeroRCS', juridique.numeroRCS);
        this.setValeur('valObjetSocial', juridique.objetSocial);
        this.setValeur('valDureeSociete', juridique.dureeSociete);
        this.setValeur('valDateCloture', juridique.dateCloture);
    }

    /**
     * Charger les données sociales
     */
    chargerSocial(social) {
        this.setValeur('valNumeroURSSAF', social.numeroURSSAF);
        this.setValeur('valConventionCollective', social.conventionCollective);
        this.setValeur('valNombreSalaries', social.nombreSalaries);
        this.setValeur('valCodeIDCC', social.codeIDCC);
    }

    /**
     * Charger les données fiscales
     */
    chargerFiscal(fiscal) {
        this.setValeur('valNumeroTVA', fiscal.numeroTVA);
        this.setValeur('valRegimeFiscal', fiscal.regimeFiscal);
        this.setValeur('valRegimeTVA', fiscal.regimeTVA);
        this.setValeur('valCentreImpots', fiscal.centreImpots);
    }

    /**
     * Charger les associés
     */
    chargerAssocies(associes) {
        if (!associes || associes.length === 0) {
            console.log('ℹ️ Aucun associé à charger');
            return;
        }

        console.log('👥 Chargement', associes.length, 'associé(s) dans validation');

        const nombreInput = document.getElementById('valNombreAssocies');
        if (nombreInput) {
            nombreInput.value = associes.length;
        }

        this.associesData = associes;
        this.genererFormulairesAssocies(associes.length);
    }

    /**
     * Définir une valeur dans un champ
     */
    setValeur(id, valeur) {
        const element = document.getElementById(id);
        if (element && valeur !== null && valeur !== undefined && valeur !== '') {
            element.value = valeur;
        }
    }

    /**
     * Générer les formulaires pour les associés
     */
    genererFormulairesAssocies(nombre) {
        console.log('👥 Génération formulaires validation pour', nombre, 'associé(s)');

        const container = document.getElementById('valAssociesContainer');
        if (!container) return;

        let html = '';

        for (let i = 0; i < nombre; i++) {
            const associe = this.associesData[i] || {};
            const num = i + 1;

            html += `
                <div class="associe-card" data-val-index="${i}">
                    <div class="associe-card-header">
                        <h4>👤 Associé ${num}</h4>
                        <div class="associe-number">${num}</div>
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label>Nom <span class="required">*</span></label>
                            <input type="text" class="form-input val-associe-nom" data-val-index="${i}" value="${associe.nom || ''}" required>
                        </div>
                        <div class="form-group">
                            <label>Prénom <span class="required">*</span></label>
                            <input type="text" class="form-input val-associe-prenom" data-val-index="${i}" value="${associe.prenom || ''}" required>
                        </div>
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label>Email</label>
                            <input type="email" class="form-input val-associe-email" data-val-index="${i}" value="${associe.email || ''}">
                        </div>
                        <div class="form-group">
                            <label>Téléphone</label>
                            <input type="tel" class="form-input val-associe-telephone" data-val-index="${i}" value="${associe.telephone || ''}">
                        </div>
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label>Nombre de Parts <span class="required">*</span></label>
                            <input type="number" class="form-input val-associe-parts" data-val-index="${i}" value="${associe.nombreParts || ''}" min="1" required>
                        </div>
                        <div class="form-group">
                            <label>Montant des Parts (€) <span class="required">*</span></label>
                            <input type="number" class="form-input val-associe-montant" data-val-index="${i}" value="${associe.montantParts || ''}" step="0.01" min="0" required>
                        </div>
                    </div>
                </div>
            `;
        }

        container.innerHTML = html;

        // Initialiser calcul répartition
        this.initCalculRepartition();

        // Afficher le widget
        document.getElementById('valCapitalWidget').classList.remove('hidden');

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
        
        // Appliquer la validation visuelle aux nouveaux champs
        setTimeout(() => {
            if (typeof visualValidation !== 'undefined') {
                visualValidation.appliquerValidationVisuelle();
            }
        }, (cards.length * 100) + 200);
    }

    /**
     * Initialiser le calcul de répartition
     */
    initCalculRepartition() {
        const inputs = document.querySelectorAll('.val-associe-parts, .val-associe-montant');
        
        inputs.forEach(input => {
            input.addEventListener('input', () => {
                this.calculerRepartitionCapital();
            });
        });
    }

    /**
     * Calculer la répartition du capital
     */
    calculerRepartitionCapital() {
        const partsInputs = document.querySelectorAll('.val-associe-parts');
        const montantInputs = document.querySelectorAll('.val-associe-montant');

        let totalParts = 0;
        let totalCapital = 0;

        partsInputs.forEach(input => {
            totalParts += parseInt(input.value) || 0;
        });

        montantInputs.forEach(input => {
            totalCapital += parseFloat(input.value) || 0;
        });

        // Mettre à jour le widget
        document.getElementById('valCapitalTotal').textContent = totalCapital.toFixed(2) + ' €';
        document.getElementById('valPartsTotal').textContent = totalParts;

        const statusElement = document.getElementById('valCapitalStatus');
        
        if (totalParts === 0) {
            statusElement.textContent = '⚠️ En attente de données';
            statusElement.className = 'capital-status unbalanced';
        } else {
            let totalPourcentage = 0;
            partsInputs.forEach(input => {
                const parts = parseInt(input.value) || 0;
                const pourcentage = totalParts > 0 ? (parts / totalParts * 100) : 0;
                totalPourcentage += pourcentage;
            });

            const isBalanced = Math.abs(totalPourcentage - 100) < 0.01;

            if (isBalanced) {
                statusElement.textContent = '✅ Répartition équilibrée (100%)';
                statusElement.className = 'capital-status balanced';
            } else {
                statusElement.textContent = `⚠️ Total: ${totalPourcentage.toFixed(2)}% (devrait être 100%)`;
                statusElement.className = 'capital-status unbalanced';
            }
        }
    }

    /**
     * Récupérer les données des associés
     */
    getAssociesData() {
        const associes = [];
        const cards = document.querySelectorAll('[data-val-index]');

        cards.forEach(card => {
            const index = card.getAttribute('data-val-index');
            
            const nom = document.querySelector(`.val-associe-nom[data-val-index="${index}"]`)?.value || '';
            const prenom = document.querySelector(`.val-associe-prenom[data-val-index="${index}"]`)?.value || '';
            const email = document.querySelector(`.val-associe-email[data-val-index="${index}"]`)?.value || '';
            const telephone = document.querySelector(`.val-associe-telephone[data-val-index="${index}"]`)?.value || '';
            const nombreParts = parseInt(document.querySelector(`.val-associe-parts[data-val-index="${index}"]`)?.value) || 0;
            const montantParts = parseFloat(document.querySelector(`.val-associe-montant[data-val-index="${index}"]`)?.value) || 0;

            if (nom || prenom) {
                associes.push({
                    nom,
                    prenom,
                    email,
                    telephone,
                    nombreParts,
                    montantParts
                });
            }
        });

        return associes;
    }

    /**
     * Sauvegarder toutes les données
     */
    sauvegarderTout(silencieux = false) {
        console.log('💾 Sauvegarde complète depuis vue validation...');

        const admin = dataManager.getCurrentAdministrateur();
        if (!admin || !admin.societe) {
            if (!silencieux) {
                alerteManager.afficherErreur('Aucune société associée');
            }
            return;
        }

        const exercice = admin.societe.getExerciceActif();
        if (!exercice) {
            if (!silencieux) {
                alerteManager.afficherErreur('Aucun exercice actif');
            }
            return;
        }

        try {
            // Collecter juridique
            const juridiqueData = {
                raisonSociale: this.getValeur('valRaisonSociale'),
                formeJuridique: this.getValeur('valFormeJuridique'),
                capitalSocial: parseFloat(this.getValeur('valCapitalSocial')) || 0,
                siret: this.getValeur('valSiret'),
                adresse: this.getValeur('valAdresse'),
                codePostal: this.getValeur('valCodePostal'),
                ville: this.getValeur('valVille'),
                dateCreation: this.getValeur('valDateCreation'),
                numeroRCS: this.getValeur('valNumeroRCS'),
                objetSocial: this.getValeur('valObjetSocial'),
                dureeSociete: this.getValeur('valDureeSociete'),
                dateCloture: this.getValeur('valDateCloture')
            };

            // Collecter associés
            const associes = this.getAssociesData();
            juridiqueData.associes = associes;
            juridiqueData.nombreAssocies = associes.length;

            // Collecter social
            const socialData = {
                numeroURSSAF: this.getValeur('valNumeroURSSAF'),
                conventionCollective: this.getValeur('valConventionCollective'),
                nombreSalaries: parseInt(this.getValeur('valNombreSalaries')) || 0,
                codeIDCC: this.getValeur('valCodeIDCC')
            };

            // Collecter fiscal
            const fiscalData = {
                numeroTVA: this.getValeur('valNumeroTVA'),
                regimeFiscal: this.getValeur('valRegimeFiscal'),
                regimeTVA: this.getValeur('valRegimeTVA'),
                centreImpots: this.getValeur('valCentreImpots')
            };

            // Sauvegarder via SaveManager (point unique de persistance)
            const result = SaveManager.saveFromData({ juridique: juridiqueData, social: socialData, fiscal: fiscalData });

            if (result.success) {
                if (!silencieux) {
                    console.log('✅ Sauvegarde réussie');
                    alerteManager.afficherSucces('✅ Toutes vos données ont été enregistrées avec succès !');
                    
                    // Afficher le récap si 100%
                    this.afficherRecapSiComplet();
                }

                // Mettre à jour l'affichage
                this.updateProgressBar();
                this.updateTabBadges();

                // Rafraîchir la validation visuelle
                setTimeout(() => {
                    if (typeof visualValidation !== 'undefined') {
                        visualValidation.appliquerValidationVisuelle();
                    }
                }, 100);

                // Rafraîchir les autres vues
                if (typeof window.refreshCompanyData === 'function') {
                    window.refreshCompanyData();
                }

                // Rafraîchir les alertes
                if (typeof alerteManager !== 'undefined') {
                    alerteManager.rafraichirAlertes();
                }
            } else {
                if (!silencieux) {
                    alerteManager.afficherErreur(result.error || 'Erreur lors de la sauvegarde');
                }
            }

        } catch (error) {
            console.error('❌ Erreur sauvegarde:', error);
            if (!silencieux) {
                alerteManager.afficherErreur('Erreur lors de la sauvegarde');
            }
        }
    }

    /**
     * Obtenir une valeur
     */
    getValeur(id) {
        const element = document.getElementById(id);
        return element ? element.value : '';
    }

    /**
     * Mettre à jour la progress bar
     */
    updateProgressBar() {
        // Compter les champs remplis
        const tousLesChamps = document.querySelectorAll('#validationView .form-input, #validationView .form-select');
        const champsObligatoires = document.querySelectorAll('#validationView [required]');
        
        let totalRemplis = 0;
        let obligatoiresRemplis = 0;

        tousLesChamps.forEach(champ => {
            if (champ.value && champ.value.trim() !== '') {
                totalRemplis++;
            }
        });

        champsObligatoires.forEach(champ => {
            if (champ.value && champ.value.trim() !== '') {
                obligatoiresRemplis++;
            }
        });

        const pourcentage = Math.round((totalRemplis / tousLesChamps.length) * 100);

        // Mettre à jour la barre
        const progressFill = document.getElementById('validationProgressFill');
        const progressPercentage = document.getElementById('validationProgressPercentage');

        if (progressFill) {
            progressFill.style.width = pourcentage + '%';
            progressFill.classList.remove('low', 'medium', 'high');
            
            if (pourcentage < 50) {
                progressFill.classList.add('low');
            } else if (pourcentage < 100) {
                progressFill.classList.add('medium');
            } else {
                progressFill.classList.add('high');
            }
        }

        if (progressPercentage) {
            progressPercentage.textContent = pourcentage + '%';
        }

        return pourcentage;
    }

    /**
     * Mettre à jour les badges des onglets
     */
    updateTabBadges() {
        // Compteur par onglet
        const badges = {
            juridique: 0,
            associes: 0,
            social: 0,
            fiscal: 0
        };

        // Juridique - champs obligatoires
        const champsJuridique = ['valRaisonSociale', 'valFormeJuridique', 'valSiret', 'valAdresse', 'valCodePostal', 'valVille'];
        champsJuridique.forEach(id => {
            const element = document.getElementById(id);
            if (!element || !element.value || element.value.trim() === '') {
                badges.juridique++;
            }
        });

        // Social - aucun obligatoire mais compter les vides
        const champsSocial = ['valNumeroURSSAF', 'valConventionCollective', 'valNombreSalaries', 'valCodeIDCC'];
        champsSocial.forEach(id => {
            const element = document.getElementById(id);
            if (!element || !element.value || element.value.trim() === '') {
                badges.social++;
            }
        });

        // Fiscal - champs obligatoires
        const champsFiscal = ['valRegimeFiscal', 'valRegimeTVA'];
        champsFiscal.forEach(id => {
            const element = document.getElementById(id);
            if (!element || !element.value || element.value.trim() === '') {
                badges.fiscal++;
            }
        });

        // Associés - vérifier s'il y en a
        const nombreAssocies = document.getElementById('valNombreAssocies')?.value;
        if (!nombreAssocies || parseInt(nombreAssocies) === 0) {
            badges.associes = 1;
        }

        // Mettre à jour l'affichage
        this.updateBadge('badgeJuridique', badges.juridique);
        this.updateBadge('badgeAssocies', badges.associes);
        this.updateBadge('badgeSocial', badges.social);
        this.updateBadge('badgeFiscal', badges.fiscal);
    }

    /**
     * Mettre à jour un badge
     */
    updateBadge(badgeId, count) {
        const badge = document.getElementById(badgeId);
        if (!badge) return;

        if (count > 0) {
            badge.textContent = count;
            badge.style.display = 'inline-block';
        } else {
            badge.style.display = 'none';
        }
    }

    /**
     * Afficher le récap si données complètes
     */
    afficherRecapSiComplet() {
        const pourcentage = this.updateProgressBar();
        const recapCard = document.getElementById('validationRecap');

        if (pourcentage === 100 && recapCard) {
            recapCard.style.display = 'block';
            recapCard.style.animation = 'slideInUp 0.4s ease-out';
            
            // Scroll vers le récap
            setTimeout(() => {
                recapCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 300);
        } else if (recapCard) {
            recapCard.style.display = 'none';
        }
    }

    /**
     * Rafraîchir la vue complète
     */
    refresh() {
        console.log('🔄 Rafraîchissement vue validation...');
        this.chargerDonnees();
        this.updateProgressBar();
        this.updateTabBadges();
        
        // Déclencher la validation visuelle
        setTimeout(() => {
            if (typeof visualValidation !== 'undefined') {
                visualValidation.appliquerValidationVisuelle();
            }
        }, 200);
    }

    /**
     * Appliquer la validation visuelle après chargement
     */
    appliquerValidationVisuelle() {
        if (typeof visualValidation !== 'undefined') {
            visualValidation.appliquerValidationVisuelle();
        }
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const validationViewManager = new ValidationViewManager();
window.validationViewManager = validationViewManager;

console.log('✅ ValidationViewManager chargé');

