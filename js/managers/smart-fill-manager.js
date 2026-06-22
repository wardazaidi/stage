/**
 * ============================================
 * ⚡ SMART FILL MANAGER
 * Remplissage intelligent et ultra-rapide
 * ============================================
 */

class SmartFillManager {
    constructor() {
        this.templates = this.getTemplates();
        this.smartDefaults = this.getSmartDefaults();
    }

    /**
     * Templates prédéfinis par secteur d'activité
     */
    getTemplates() {
        return {
            'commerce': {
                nom: 'Commerce',
                formeJuridique: 'SARL',
                regimeFiscal: 'Réel Simplifié',
                typeImpot: 'IS',
                categorieRevenu: 'BIC',
                regimeTVA: 'Réel Trimestriel',
                jourDepotTVA: '19',
                objetSocial: 'Commerce de détail et vente de marchandises'
            },
            'service': {
                nom: 'Services',
                formeJuridique: 'SAS',
                regimeFiscal: 'Réel Normal',
                typeImpot: 'IS',
                categorieRevenu: 'BIC',
                regimeTVA: 'Réel Mensuel',
                jourDepotTVA: '19',
                objetSocial: 'Prestations de services aux entreprises'
            },
            'artisan': {
                nom: 'Artisanat',
                formeJuridique: 'EURL',
                regimeFiscal: 'Réel Simplifié',
                typeImpot: 'IR',
                categorieRevenu: 'BIC',
                regimeTVA: 'Réel Trimestriel',
                jourDepotTVA: '24',
                objetSocial: 'Activité artisanale et travaux manuels'
            },
            'liberal': {
                nom: 'Profession Libérale',
                formeJuridique: 'SASU',
                regimeFiscal: 'Déclaration Contrôlée',
                typeImpot: 'IR',
                categorieRevenu: 'BNC',
                regimeTVA: 'Franchise',
                jourDepotTVA: '',
                objetSocial: 'Activité libérale réglementée'
            },
            'startup': {
                nom: 'Startup / Tech',
                formeJuridique: 'SAS',
                regimeFiscal: 'Réel Normal',
                typeImpot: 'IS',
                categorieRevenu: 'BIC',
                regimeTVA: 'Réel Mensuel',
                jourDepotTVA: '19',
                objetSocial: 'Développement et commercialisation de solutions technologiques'
            },
            'conseil': {
                nom: 'Conseil',
                formeJuridique: 'SASU',
                regimeFiscal: 'Réel Simplifié',
                typeImpot: 'IS',
                categorieRevenu: 'BNC',
                regimeTVA: 'Réel Trimestriel',
                jourDepotTVA: '19',
                objetSocial: 'Conseil et accompagnement aux entreprises'
            }
        };
    }

    /**
     * Valeurs par défaut intelligentes
     */
    getSmartDefaults() {
        return {
            dureeSociete: 99,
            capitalSocial: 1000,
            nombreSalaries: 0,
            formeJuridique: 'SARL',
            regimeFiscal: 'Réel Simplifié',
            typeImpot: 'IS',
            categorieRevenu: 'BIC',
            regimeTVA: 'Réel Trimestriel',
            jourDepotTVA: '19'
        };
    }

    /**
     * Remplissage automatique COMPLET en 1 clic
     */
    remplissageExpressComplet(template = 'commerce') {
        console.log('⚡ REMPLISSAGE EXPRESS COMPLET...');
        
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice) {
            return { success: false, error: 'Exercice non trouvé' };
        }

        // Appliquer le template
        const templateData = this.templates[template] || this.templates['commerce'];
        
        // Juridique
        if (!exercice.juridique.raisonSociale) {
            exercice.juridique.raisonSociale = 'Ma Société ' + templateData.nom;
        }
        if (!exercice.juridique.formeJuridique) {
            exercice.juridique.formeJuridique = templateData.formeJuridique;
        }
        if (!exercice.juridique.capitalSocial) {
            exercice.juridique.capitalSocial = this.smartDefaults.capitalSocial;
        }
        if (!exercice.juridique.objetSocial) {
            exercice.juridique.objetSocial = templateData.objetSocial;
        }
        if (!exercice.juridique.dureeSociete) {
            exercice.juridique.dureeSociete = this.smartDefaults.dureeSociete;
        }

        // Fiscal
        if (!exercice.fiscal.regimeFiscal) {
            exercice.fiscal.regimeFiscal = templateData.regimeFiscal;
        }
        if (!exercice.fiscal.typeImpot) {
            exercice.fiscal.typeImpot = templateData.typeImpot;
        }
        if (!exercice.fiscal.categorieRevenu) {
            exercice.fiscal.categorieRevenu = templateData.categorieRevenu;
        }
        if (!exercice.fiscal.regimeTVA) {
            exercice.fiscal.regimeTVA = templateData.regimeTVA;
        }
        if (!exercice.fiscal.jourDepotTVA && templateData.jourDepotTVA) {
            exercice.fiscal.jourDepotTVA = templateData.jourDepotTVA;
        }

        // Sauvegarder
        // Sauvegarde automatique globale

        console.log('✅ REMPLISSAGE EXPRESS TERMINÉ');
        
        return {
            success: true,
            champsRemplis: 10,
            template: templateData.nom
        };
    }

    /**
     * Pré-remplir avec valeurs par défaut intelligentes
     */
    preremplirDefauts() {
        console.log('⚡ Pré-remplissage valeurs par défaut...');
        
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice) {
            return { success: false, error: 'Exercice non trouvé' };
        }

        let champsRemplis = 0;

        // Appliquer les défauts uniquement si les champs sont vides
        for (const [champ, valeur] of Object.entries(this.smartDefaults)) {
            if (exercice.juridique.hasOwnProperty(champ) && !exercice.juridique[champ]) {
                exercice.juridique[champ] = valeur;
                champsRemplis++;
            }
            if (exercice.fiscal.hasOwnProperty(champ) && !exercice.fiscal[champ]) {
                exercice.fiscal[champ] = valeur;
                champsRemplis++;
            }
        }

        if (champsRemplis > 0) {
            // Sauvegarde automatique globale
        }

        console.log(`✅ ${champsRemplis} champ(s) pré-rempli(s)`);
        
        return {
            success: true,
            champsRemplis
        };
    }

    /**
     * Copier les données d'un autre exercice
     */
    copierDepuisExercice(exerciceSourceId) {
        console.log('📋 Copie depuis exercice:', exerciceSourceId);
        
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const exerciceActif = currentAdmin.societe.getExerciceActif();
        if (!exerciceActif) {
            return { success: false, error: 'Exercice actif non trouvé' };
        }

        const exerciceSource = currentAdmin.societe.exercices.find(ex => ex.id === exerciceSourceId);
        if (!exerciceSource) {
            return { success: false, error: 'Exercice source non trouvé' };
        }

        // Copier juridique (sauf certains champs)
        const champsAIgnorer = ['associes', 'nombreAssocies', 'dateFinSociete'];
        for (const champ in exerciceSource.juridique) {
            if (!champsAIgnorer.includes(champ)) {
                exerciceActif.juridique[champ] = exerciceSource.juridique[champ];
            }
        }

        // Copier social
        for (const champ in exerciceSource.social) {
            exerciceActif.social[champ] = exerciceSource.social[champ];
        }

        // Copier fiscal
        for (const champ in exerciceSource.fiscal) {
            exerciceActif.fiscal[champ] = exerciceSource.fiscal[champ];
        }

        // Sauvegarde automatique globale

        console.log('✅ Données copiées avec succès');
        
        return {
            success: true,
            source: exerciceSource.codeExercice,
            destination: exerciceActif.codeExercice
        };
    }

    /**
     * Remplissage intelligent basé sur SIRET (simulation)
     */
    remplirDepuisSIRET(siret) {
        console.log('🔍 Recherche informations SIRET:', siret);
        
        // Dans une vraie implémentation, on appellerait une API
        // Ici on simule avec des données fictives intelligentes
        
        if (siret.length !== 14) {
            return { success: false, error: 'SIRET invalide (14 chiffres requis)' };
        }

        // Simulation de données récupérées
        const infos = {
            raisonSociale: 'Société Auto-Détectée SARL',
            formeJuridique: 'SARL',
            adresse: '123 Rue de la République',
            codePostal: '75001',
            ville: 'Paris',
            dateCreation: '2020-01-01'
        };

        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe) {
            return { success: false, error: 'Société non trouvée' };
        }

        const exercice = currentAdmin.societe.getExerciceActif();
        if (!exercice) {
            return { success: false, error: 'Exercice non trouvé' };
        }

        // Appliquer les infos
        Object.assign(exercice.juridique, infos);
        exercice.juridique.siret = siret;

        // Sauvegarde automatique globale

        console.log('✅ Informations SIRET appliquées');
        
        return {
            success: true,
            champsRemplis: Object.keys(infos).length + 1
        };
    }

    /**
     * Afficher le modal de remplissage express
     */
    afficherModalExpress() {
        const modalHtml = `
            <div class="modal-overlay" id="smartFillModal" onclick="closeModal('smartFillModal')">
                <div class="modal" style="max-width: 700px;" onclick="event.stopPropagation()">
                    <div class="modal-header" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: white;">
                        <h3 style="color: white; margin: 0;">⚡ Remplissage Express Ultra-Rapide</h3>
                        <button class="modal-close" onclick="closeModal('smartFillModal')" style="color: white;">×</button>
                    </div>
                    <div class="modal-body">
                        <div style="background: #ecfdf5; padding: 16px; border-radius: 8px; margin-bottom: 20px; border-left: 4px solid #10b981;">
                            <div style="display: flex; gap: 12px; align-items: flex-start;">
                                <span style="font-size: 32px;">⚡</span>
                                <div style="flex: 1;">
                                    <strong style="color: #10b981; font-size: 18px; display: block; margin-bottom: 8px;">
                                        Gagnez 95% de temps !
                                    </strong>
                                    <p style="font-size: 14px; color: var(--text-secondary); margin: 0;">
                                        Remplissez <strong>TOUS les champs obligatoires</strong> en <strong>1 seul clic</strong> avec des valeurs intelligentes adaptées à votre secteur d'activité.
                                    </p>
                                </div>
                            </div>
                        </div>

                        <h4 style="margin: 20px 0 12px; color: var(--text-primary);">🎯 Choisissez votre profil :</h4>
                        
                        <div class="template-grid">
                            ${this.generateTemplateCards()}
                        </div>

                        <div style="margin-top: 24px; padding: 16px; background: #fffbeb; border-radius: 8px; border-left: 4px solid var(--warning-color);">
                            <strong style="color: var(--warning-color); display: block; margin-bottom: 8px;">💡 Comment ça marche ?</strong>
                            <ul style="margin: 0; padding-left: 20px; font-size: 13px; color: var(--text-secondary); line-height: 1.8;">
                                <li>Sélectionnez votre secteur d'activité</li>
                                <li>Nous pré-remplissons <strong>tous les champs obligatoires</strong></li>
                                <li>Vous pouvez modifier après si besoin</li>
                                <li>Gain de temps : <strong>2-3 min → 30 secondes</strong></li>
                            </ul>
                        </div>

                        <div style="margin-top: 20px;">
                            <h4 style="margin: 0 0 12px; color: var(--text-primary);">🔧 Autres options :</h4>
                            <div style="display: grid; gap: 12px;">
                                <button class="btn btn-outline" onclick="smartFillManager.preremplirDefauts(); closeModal('smartFillModal'); if(typeof window.refreshCurrentView === 'function') { window.refreshCurrentView(); } else { location.reload(); }">
                                    📝 Valeurs par défaut uniquement
                                </button>
                                ${this.generateCopyFromExerciseButton()}
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-secondary" onclick="closeModal('smartFillModal')">
                            Fermer
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    /**
     * Générer les cartes de templates
     */
    generateTemplateCards() {
        const icons = {
            'commerce': '🏪',
            'service': '💼',
            'artisan': '🔨',
            'liberal': '⚕️',
            'startup': '🚀',
            'conseil': '📊'
        };

        return Object.entries(this.templates).map(([key, template]) => `
            <div class="template-card" onclick="smartFillManager.appliquerTemplate('${key}')">
                <div class="template-icon">${icons[key]}</div>
                <div class="template-name">${template.nom}</div>
                <div class="template-details">
                    <small>${template.formeJuridique} • ${template.regimeFiscal}</small>
                </div>
            </div>
        `).join('');
    }

    /**
     * Générer le bouton de copie depuis exercice
     */
    generateCopyFromExerciseButton() {
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin || !currentAdmin.societe || currentAdmin.societe.exercices.length <= 1) {
            return '';
        }

        const autresExercices = currentAdmin.societe.exercices.filter(ex => 
            ex.id !== currentAdmin.societe.exerciceActifId
        );

        if (autresExercices.length === 0) return '';

        return `
            <button class="btn btn-outline" onclick="smartFillManager.afficherModalCopie()">
                📋 Copier depuis un autre exercice
            </button>
        `;
    }

    /**
     * Appliquer un template
     */
    appliquerTemplate(templateKey) {
        const result = this.remplissageExpressComplet(templateKey);
        
        if (result.success) {
            // Fermer le modal
            closeModal('smartFillModal');
            
            // Afficher succès
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherSucces(
                    `✅ Remplissage express terminé ! ${result.champsRemplis} champs remplis avec le profil "${result.template}"`,
                    4000
                );
            }
            
            // Recharger la page
            setTimeout(() => {
                if (typeof window.refreshCurrentView === 'function') {
                    window.refreshCurrentView();
                } else {
                    location.reload();
                }
            }, 1500);
        } else {
            if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                NotificationManager.createNotification({
                    message: 'Erreur : ' + result.error,
                    type: 'error',
                    duration: 5000
                });
            }
        }
    }

    /**
     * Afficher modal de copie depuis exercice
     */
    afficherModalCopie() {
        closeModal('smartFillModal');
        
        const currentAdmin = dataManager.getCurrentAdministrateur();
        const autresExercices = currentAdmin.societe.exercices.filter(ex => 
            ex.id !== currentAdmin.societe.exerciceActifId
        );

        const modalHtml = `
            <div class="modal-overlay" id="copyExerciseModal" onclick="closeModal('copyExerciseModal')">
                <div class="modal" style="max-width: 600px;" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>📋 Copier depuis un exercice</h3>
                        <button class="modal-close" onclick="closeModal('copyExerciseModal')">×</button>
                    </div>
                    <div class="modal-body">
                        <p style="margin-bottom: 16px; color: var(--text-secondary);">
                            Sélectionnez l'exercice depuis lequel copier toutes les données :
                        </p>
                        <div style="display: flex; flex-direction: column; gap: 12px;">
                            ${autresExercices.map(ex => `
                                <button class="btn btn-outline" style="text-align: left; justify-content: flex-start;" 
                                        onclick="smartFillManager.copierEtFermer('${ex.id}')">
                                    📊 ${ex.codeExercice} - Du ${ex.dateDebut} au ${ex.dateFin}
                                </button>
                            `).join('')}
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn btn-secondary" onclick="closeModal('copyExerciseModal')">
                            Fermer
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    /**
     * Copier et fermer
     */
    copierEtFermer(exerciceId) {
        const result = this.copierDepuisExercice(exerciceId);
        
        if (result.success) {
            closeModal('copyExerciseModal');
            
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherSucces(
                    `✅ Données copiées de ${result.source} vers ${result.destination}`,
                    3000
                );
            }
            
            setTimeout(() => {
                if (typeof window.refreshCurrentView === 'function') {
                    window.refreshCurrentView();
                } else {
                    location.reload();
                }
            }, 1500);
        } else {
            if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                NotificationManager.createNotification({
                    message: 'Erreur : ' + result.error,
                    type: 'error',
                    duration: 5000
                });
            }
        }
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const smartFillManager = new SmartFillManager();
window.smartFillManager = smartFillManager;

console.log('✅ Smart Fill Manager chargé');

