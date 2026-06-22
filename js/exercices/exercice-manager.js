/**
 * ============================================
 * 📊 EXERCICE MANAGER - VERSION ENRICHIE
 * Gestion avancée des EXERCICES
 * ============================================
 */

// ============================================
// MODÈLES D'EXERCICES PRÉDÉFINIS
// ============================================

const TEMPLATES_EXERCICES = {
    'annee-civile': {
        titre: 'Année Civile',
        description: 'Exercice du 1er janvier au 31 décembre (12 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-01-01`,
                fin: `${annee}-12-31`
            };
        }
    },
    '12-mois': {
        titre: '12 Mois à partir d\'aujourd\'hui',
        description: 'Exercice de 12 mois complets démarrant aujourd\'hui',
        getDates: () => {
            const debut = new Date();
            const fin = new Date();
            fin.setFullYear(fin.getFullYear() + 1);
            fin.setDate(fin.getDate() - 1);
            return {
                debut: debut.toISOString().split('T')[0],
                fin: fin.toISOString().split('T')[0]
            };
        }
    },
    'annee-decalee-1': {
        titre: 'Année Décalée (+1 mois)',
        description: 'Exercice du 1er février au 31 janvier (12 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-02-01`,
                fin: `${annee + 1}-01-31`
            };
        }
    },
    'annee-decalee-3': {
        titre: 'Année Décalée (+3 mois)',
        description: 'Exercice du 1er avril au 31 mars (12 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-04-01`,
                fin: `${annee + 1}-03-31`
            };
        }
    },
    'annee-decalee-6': {
        titre: 'Année Décalée (+6 mois)',
        description: 'Exercice du 1er juillet au 30 juin (12 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-07-01`,
                fin: `${annee + 1}-06-30`
            };
        }
    },
    'annee-scolaire': {
        titre: 'Année Scolaire',
        description: 'Exercice du 1er septembre au 31 août (12 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-09-01`,
                fin: `${annee + 1}-08-31`
            };
        }
    },
    'trimestre-1': {
        titre: 'Trimestre 1',
        description: 'Janvier à mars (3 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-01-01`,
                fin: `${annee}-03-31`
            };
        }
    },
    'trimestre-2': {
        titre: 'Trimestre 2',
        description: 'Avril à juin (3 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-04-01`,
                fin: `${annee}-06-30`
            };
        }
    },
    'trimestre-3': {
        titre: 'Trimestre 3',
        description: 'Juillet à septembre (3 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-07-01`,
                fin: `${annee}-09-30`
            };
        }
    },
    'trimestre-4': {
        titre: 'Trimestre 4',
        description: 'Octobre à décembre (3 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-10-01`,
                fin: `${annee}-12-31`
            };
        }
    },
    'semestre-1': {
        titre: 'Semestre 1',
        description: 'Janvier à juin (6 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-01-01`,
                fin: `${annee}-06-30`
            };
        }
    },
    'semestre-2': {
        titre: 'Semestre 2',
        description: 'Juillet à décembre (6 mois)',
        getDates: () => {
            const annee = new Date().getFullYear();
            return {
                debut: `${annee}-07-01`,
                fin: `${annee}-12-31`
            };
        }
    }
};

// ============================================
// CLASSE EXERCICEMANAGER
// ============================================

class ExerciceManager {
    constructor() {
        this.modalOpen = false;
        this.currentAdmin = null;
        this.currentMode = 'manuel';
        this.exercicesExistants = [];
    }

    syncCurrentAdmin() {
        try {
            const fresh = (typeof dataManager !== 'undefined' && typeof dataManager.getCurrentAdministrateur === 'function')
                ? dataManager.getCurrentAdministrateur()
                : null;
            if (fresh) this.currentAdmin = fresh;
        } catch (_) {}
        return this.currentAdmin;
    }

    getCurrentSociete() {
        const admin = this.syncCurrentAdmin();
        if (!admin) return null;
        try {
            if (typeof admin.getSocieteCourante === 'function') return admin.getSocieteCourante();
        } catch (_) {}
        return admin.societe || null;
    }

    /**
     * Initialiser le gestionnaire d'exercices
     */
    init() {
        console.log('📊 Initialisation ExerciceManager enrichi...');

        this.currentAdmin = dataManager.getCurrentAdministrateur();
        
        if (!this.currentAdmin) {
            console.error('❌ Aucun administrateur connecté');
            return;
        }

        // Charger les exercices existants
        const societe = this.getCurrentSociete();
        if (societe) {
            this.exercicesExistants = societe.getTousLesExercices();
        }

        // Initialiser les événements
        this.initModalEvents();
        this.initModeButtons();
        this.initTemplateSelector();
        this.initDateInputs();
        this.initSelecteurExercice();
        this.chargerExercices();

        console.log('✅ ExerciceManager enrichi initialisé');
    }

    /**
     * Initialiser les boutons de mode
     */
    initModeButtons() {
        const btnManuel = document.getElementById('btnModeManuel');
        const btnTemplate = document.getElementById('btnModeTemplate');

        if (btnManuel) {
            btnManuel.addEventListener('click', () => this.switchMode('manuel'));
        }
        if (btnTemplate) {
            btnTemplate.addEventListener('click', () => this.switchMode('template'));
        }
    }

    /**
     * Changer le mode de création
     */
    switchMode(mode) {
        console.log('🔄 Changement de mode:', mode);

        this.currentMode = mode;

        // Mettre à jour les boutons
        document.querySelectorAll('.mode-button').forEach(btn => {
            btn.classList.remove('active');
        });
        document.querySelector(`[data-mode="${mode}"]`).classList.add('active');

        // Mettre à jour le contenu
        document.querySelectorAll('.mode-content').forEach(content => {
            content.classList.remove('active');
        });
        document.getElementById(`mode${mode.charAt(0).toUpperCase() + mode.slice(1)}`).classList.add('active');

        // Réinitialiser l'aperçu
        this.resetApercu();
    }

    /**
     * Initialiser le sélecteur de template
     */
    initTemplateSelector() {
        const select = document.getElementById('templateSelect');
        if (!select) return;

        select.addEventListener('change', (e) => {
            this.appliquerTemplate(e.target.value);
        });
    }

    /**
     * Appliquer un template
     */
    appliquerTemplate(templateId) {
        console.log('📋 Application du template:', templateId);

        if (!templateId || !TEMPLATES_EXERCICES[templateId]) {
            document.getElementById('templateInfo').classList.add('hidden');
            this.resetApercu();
            return;
        }

        const template = TEMPLATES_EXERCICES[templateId];
        const dates = template.getDates();

        // Afficher les infos du template
        document.getElementById('templateTitle').textContent = template.titre;
        document.getElementById('templateDescription').textContent = template.description;
        document.getElementById('templateInfo').classList.remove('hidden');

        // Mettre à jour l'aperçu
        this.updateApercuDetaille(dates.debut, dates.fin);
    }

    /**
     * Initialiser les inputs de date
     */
    initDateInputs() {
        const dateDebutInput = document.getElementById('modalDateDebut');
        const dateFinInput = document.getElementById('modalDateFin');

        if (dateDebutInput) {
            dateDebutInput.addEventListener('change', () => this.validateDates());
        }
        if (dateFinInput) {
            dateFinInput.addEventListener('change', () => this.validateDates());
        }
    }

    /**
     * Valider les dates saisies
     */
    validateDates() {
        const dateDebut = document.getElementById('modalDateDebut').value;
        const dateFin = document.getElementById('modalDateFin').value;
        const validationDiv = document.getElementById('dateValidation');
        const confirmBtn = document.getElementById('confirmModalExercice');

        // Reset
        validationDiv.classList.add('hidden');
        document.getElementById('modalDateDebut').classList.remove('error', 'success');
        document.getElementById('modalDateFin').classList.remove('error', 'success');

        if (!dateDebut || !dateFin) {
            confirmBtn.disabled = true;
            return;
        }

        const debut = new Date(dateDebut);
        const fin = new Date(dateFin);

        if (Number.isNaN(debut.getTime()) || Number.isNaN(fin.getTime())) {
            document.getElementById('modalDateDebut').classList.add('error');
            document.getElementById('modalDateFin').classList.add('error');
            this.showValidationError('❌ Une ou plusieurs dates sont invalides.');
            confirmBtn.disabled = true;
            return;
        }

        // Validation 1: Date fin après date début
        if (fin <= debut) {
            document.getElementById('modalDateDebut').classList.add('error');
            document.getElementById('modalDateFin').classList.add('error');
            this.showValidationError('❌ La date de fin doit être après la date de début');
            confirmBtn.disabled = true;
            return;
        }

        // Validation 2: Durée minimale (1 mois)
        const diffTime = fin - debut;
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        if (diffDays < 28) {
            this.showValidationError('⚠️ La durée minimale recommandée est de 1 mois (28 jours)');
        }

        // Validation 3: Durée maximale (24 mois)
        if (diffDays > 730) {
            this.showValidationError('⚠️ La durée dépasse 24 mois, vérifiez les dates');
        }

        // Validation 4: Chevauchement avec exercices existants — INTERDIT
        const chevauchement = this.verifierChevauchement(dateDebut, dateFin);
        if (chevauchement) {
            document.getElementById('modalDateDebut').classList.add('error');
            document.getElementById('modalDateFin').classList.add('error');
            this.showValidationError(
                `❌ Chevauchement interdit : cette période chevauche l'exercice ${chevauchement.codeExercice}. Choisissez des dates qui ne chevauchent aucun exercice existant.`,
                'danger'
            );
            confirmBtn.disabled = true;
            this.updateApercuDetaille(dateDebut, dateFin);
            return;
        }

        // Dates valides (aucun chevauchement)
        document.getElementById('modalDateDebut').classList.add('success');
        document.getElementById('modalDateFin').classList.add('success');
        confirmBtn.disabled = false;

        // Mettre à jour l'aperçu
        this.updateApercuDetaille(dateDebut, dateFin);
    }

    /**
     * Vérifier chevauchement avec exercices existants
     */
    verifierChevauchement(dateDebut, dateFin) {
        const debut = new Date(dateDebut);
        const fin = new Date(dateFin);

        return this.exercicesExistants.find(ex => {
            const exDebut = new Date(ex.dateDebut);
            const exFin = new Date(ex.dateFin);

            return (debut <= exFin && fin >= exDebut);
        });
    }

    /**
     * Afficher une erreur de validation
     */
    showValidationError(message, type = 'danger') {
        const validationDiv = document.getElementById('dateValidation');
        validationDiv.className = `alert alert-${type}`;
        validationDiv.innerHTML = `
            <span class="icon">${type === 'danger' ? '❌' : '⚠️'}</span>
            <div class="alert-content">
                <p>${message}</p>
            </div>
        `;
        validationDiv.classList.remove('hidden');
    }

    /**
     * Mettre à jour l'aperçu détaillé
     */
    updateApercuDetaille(dateDebut, dateFin) {
        if (!dateDebut || !dateFin) {
            document.getElementById('modalExercicePreview').classList.add('hidden');
            return;
        }

        const debut = new Date(dateDebut);
        const fin = new Date(dateFin);

        // Calculer la durée
        const diffTime = Math.abs(fin - debut);
        const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
        const mois = Math.floor(diffDays / 30);
        const jours = diffDays % 30;

        // Générer le code basé sur la DATE DE CLÔTURE (dateFin)
        const year = fin.getFullYear();
        const month = (fin.getMonth() + 1).toString().padStart(2, '0');
        const code = `EX${year}${month}`;

        // Calculer durée en mois uniquement (arrondi)
        const moisArrondi = jours >= 15 ? mois + 1 : mois;
        const dureeText = moisArrondi === 12 ? '12 mois (1 an)' : 
                          moisArrondi === 24 ? '24 mois (2 ans)' :
                          moisArrondi % 12 === 0 ? `${moisArrondi} mois (${moisArrondi/12} ans)` :
                          `${moisArrondi} mois`;
        
        // Mettre à jour l'affichage
        document.getElementById('modalPreviewDateDebut').textContent = this.formatDate(dateDebut);
        document.getElementById('modalPreviewDateFin').textContent = this.formatDate(dateFin);
        document.getElementById('modalPreviewDuree').textContent = dureeText;
        document.getElementById('modalPreviewJours').textContent = `Soit ${diffDays} jour(s) au total`;
        document.getElementById('modalPreviewCode').textContent = code;

        // Vérifier statut
        const chevauchement = this.verifierChevauchement(dateDebut, dateFin);
        const statusBadge = document.getElementById('previewStatus');
        const compatibilityDiv = document.getElementById('compatibilityInfo');

        if (chevauchement) {
            statusBadge.textContent = 'Chevauchement interdit';
            statusBadge.className = 'badge badge-danger';
            compatibilityDiv.classList.remove('hidden');
            document.getElementById('compatibilityMessage').textContent = 
                `Cette période chevauche l'exercice ${chevauchement.codeExercice}. La création est interdite : choisissez des dates sans chevauchement.`;
        } else if (diffDays < 28 || diffDays > 730) {
            statusBadge.textContent = 'Inhabituel';
            statusBadge.className = 'badge badge-warning';
            compatibilityDiv.classList.remove('hidden');
            document.getElementById('compatibilityMessage').textContent = 
                'La durée est inhabituelle. Les exercices font généralement entre 3 et 12 mois.';
        } else {
            statusBadge.textContent = 'Valide';
            statusBadge.className = 'badge badge-success';
            compatibilityDiv.classList.add('hidden');
        }

        // Afficher l'aperçu
        document.getElementById('modalExercicePreview').classList.remove('hidden');
    }

    /**
     * Réinitialiser l'aperçu
     */
    resetApercu() {
        document.getElementById('modalExercicePreview').classList.add('hidden');
        document.getElementById('confirmModalExercice').disabled = true;
    }

    /**
     * Initialiser les événements de la modal
     */
    initModalEvents() {
        // Boutons pour ouvrir la modal
        const btnNouvelExercice = document.getElementById('btnNouvelExercice');

        if (btnNouvelExercice) {
            btnNouvelExercice.addEventListener('click', () => this.ouvrirModal());
        }

        // Boutons pour fermer la modal
        const closeBtn = document.getElementById('closeModalExercice');
        const cancelBtn = document.getElementById('cancelModalExercice');

        if (closeBtn) {
            closeBtn.addEventListener('click', () => this.fermerModal());
        }
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => this.fermerModal());
        }

        // Bouton de confirmation
        const confirmBtn = document.getElementById('confirmModalExercice');
        if (confirmBtn) {
            confirmBtn.addEventListener('click', () => this.creerExercice());
        }

        // Fermer en cliquant sur l'overlay
        const overlay = document.getElementById('modalExercice');
        if (overlay) {
            overlay.addEventListener('click', (e) => {
                if (e.target === overlay) {
                    this.fermerModal();
                }
            });
        }
    }

    /**
     * Initialiser le sélecteur d'exercice
     */
    initSelecteurExercice() {
        const select = document.getElementById('exerciceSelect');
        if (!select) return;

        select.addEventListener('change', (e) => {
            this.changerExerciceActif(e.target.value);
        });
    }

    /**
     * Ouvrir la modal de création d'exercice
     */
    ouvrirModal() {
        console.log('📊 Ouverture modal exercice enrichie...');
        this.syncCurrentAdmin();
        
        // Vérifier si une société existe
        if (!this.currentAdmin || !this.getCurrentSociete()) {
            console.error('❌ Aucune société associée');
            alerteManager.afficherErreur('❌ Pas de création d\'exercice si pas de société. Veuillez d\'abord créer une société.');
            return;
        }
        
        const modal = document.getElementById('modalExercice');
        if (!modal) return;

        // Réinitialiser
        this.currentMode = 'manuel';
        document.getElementById('modalDateDebut').value = '';
        document.getElementById('modalDateFin').value = '';
        document.getElementById('templateSelect').value = '';
        document.getElementById('dateValidation').classList.add('hidden');
        document.getElementById('templateInfo').classList.add('hidden');
        this.resetApercu();

        // Activer mode manuel par défaut
        this.switchMode('manuel');

        // Afficher la modal
        modal.classList.remove('hidden');
        this.modalOpen = true;

        // Animation
        const modalContent = modal.querySelector('.modal');
        modalContent.style.animation = 'scaleIn 0.3s ease-out';
    }

    /**
     * Fermer la modal
     */
    fermerModal() {
        console.log('📊 Fermeture modal exercice...');
        
        const modal = document.getElementById('modalExercice');
        if (!modal) return;

        modal.classList.add('hidden');
        this.modalOpen = false;
    }

    /**
     * Créer un nouvel exercice
     */
    creerExercice() {
        console.log('📊 Création nouvel exercice...');
        this.syncCurrentAdmin();
        
        // Vérifier les données de base avant de créer un exercice
        if (typeof verifierEtBloquerSiDonneesBaseManquantes === 'function') {
            if (!verifierEtBloquerSiDonneesBaseManquantes()) {
                return;
            }
        }

        // Vérifier si c'est le premier exercice
        const societe = this.getCurrentSociete();
        const exercicesExistants = societe ? societe.getTousLesExercices() : [];
        const estPremierExercice = exercicesExistants.length === 0;

        let dateDebut, dateFin;

        // Si c'est le premier exercice, forcer l'année civile
        if (estPremierExercice) {
            const anneeCourante = new Date().getFullYear();
            dateDebut = `${anneeCourante}-01-01`;
            dateFin = `${anneeCourante}-12-31`;
            console.log(`📅 Premier exercice - Forçage année civile: ${dateDebut} → ${dateFin}`);
            
            // Afficher un message informatif
            if (typeof alerteManager !== 'undefined') {
                alerteManager.afficherInfo(`Le premier exercice correspond toujours à l'année civile (${dateDebut} → ${dateFin})`);
            }
        } else {
            // Récupérer les dates selon le mode pour les exercices suivants
            if (this.currentMode === 'manuel') {
                dateDebut = document.getElementById('modalDateDebut').value;
                dateFin = document.getElementById('modalDateFin').value;
            } else {
                const templateId = document.getElementById('templateSelect').value;
                if (!templateId) {
                    alerteManager.afficherErreur('Veuillez sélectionner un modèle');
                    return;
                }
                const dates = TEMPLATES_EXERCICES[templateId].getDates();
                dateDebut = dates.debut;
                dateFin = dates.fin;
            }
        }

        // Validation
        if (!dateDebut || !dateFin) {
            alerteManager.afficherErreur('Veuillez remplir les deux dates');
            return;
        }

        if (new Date(dateDebut) >= new Date(dateFin)) {
            alerteManager.afficherErreur('La date de début doit être avant la date de fin');
            return;
        }

        // Vérifier l'absence de chevauchement (interdit)
        if (!estPremierExercice) {
            const chevauchement = this.verifierChevauchement(dateDebut, dateFin);
            if (chevauchement) {
                alerteManager.afficherErreur(
                    `Création interdite : cette période chevauche l'exercice ${chevauchement.codeExercice}. Choisissez des dates qui ne chevauchent aucun exercice existant.`
                );
                return;
            }
        }

        // Créer l'exercice via dataManager
        const result = dataManager.creerExercice(
            this.currentAdmin.id,
            dateDebut,
            dateFin
        );

        if (result.success) {
            console.log('✅ Exercice créé:', result.exercice.codeExercice);
            
            // Fermer la modal
            this.fermerModal();
            
            // Recharger la liste
            this.chargerExercices();
            
            // Afficher succès
            alerteManager.afficherSucces(
                `✅ Exercice ${result.exercice.codeExercice} créé avec succès !`
            );

            // Rafraîchir l'affichage
            if (typeof window.refreshCompanyData === 'function') {
                window.refreshCompanyData();
            }
        } else {
            alerteManager.afficherErreur(result.error || 'Erreur lors de la création');
        }
    }

    /**
     * Charger la liste des exercices
     */
    chargerExercices() {
        console.log('📊 Chargement exercices...');
        this.syncCurrentAdmin();

        // Fallback : si le flag hubMaSocieteSansSocieteCourante bloque getSocieteCourante()
        // mais que le HUB React a sélectionné une société, forcer la synchronisation.
        if (this.currentAdmin && this.currentAdmin.hubMaSocieteSansSocieteCourante) {
            var scFallback = (localStorage.getItem('currentSocieteSessionCode') || '').trim();
            if (scFallback) {
                this.currentAdmin.hubMaSocieteSansSocieteCourante = false;
                if (typeof this.currentAdmin.setSocieteCourante === 'function') {
                    this.currentAdmin.setSocieteCourante(scFallback);
                } else if (!this.currentAdmin.societeCouranteCodeInterne) {
                    this.currentAdmin.societeCouranteCodeInterne = scFallback;
                }
            }
        }

        const societe = this.getCurrentSociete();

        if (!this.currentAdmin || !societe) {
            console.log('ℹ️ Aucune société associée');
            // Afficher un message dans toutes les vues
            this.afficherMessagePasDeSociete();
            return;
        }

        const rawExercices = societe.getTousLesExercices();
        const exerciceActifId = societe.exerciceActifId;
        // Dédupliquer par id puis par codeExercice pour éviter les cartes en double
        const seenIds = new Set();
        const byId = (Array.isArray(rawExercices) ? rawExercices : []).filter(ex => {
            const id = ex && ex.id;
            if (!id || seenIds.has(id)) return false;
            seenIds.add(id);
            return true;
        });
        // Mettre l'exercice actif en premier pour qu'en cas de même code on garde l'actif
        byId.sort((a, b) => (a.id === exerciceActifId ? -1 : b.id === exerciceActifId ? 1 : 0));
        const seenCodes = new Set();
        const exercices = byId.filter(ex => {
            const code = (ex && ex.codeExercice) || (ex && ex.id) || '';
            if (seenCodes.has(code)) return false;
            seenCodes.add(code);
            return true;
        });
        // Trier : année la plus récente en haut, la plus ancienne en bas (par date de clôture)
        exercices.sort((a, b) => {
            const dateFinA = (a.dateFin && a.dateFin.split('T')[0]) ? new Date(a.dateFin + (a.dateFin.includes('T') ? '' : 'T12:00:00')) : new Date(0);
            const dateFinB = (b.dateFin && b.dateFin.split('T')[0]) ? new Date(b.dateFin + (b.dateFin.includes('T') ? '' : 'T12:00:00')) : new Date(0);
            return dateFinB.getTime() - dateFinA.getTime();
        });
        this.exercicesExistants = exercices;

        // Mettre à jour le sélecteur
        this.updateSelecteur(exercices, exerciceActifId);

        // Mettre à jour la liste complète
        this.updateListe(exercices, exerciceActifId);

        // Mettre à jour l'info exercice actif
        this.updateInfoExerciceActif();

        console.log('✅ Exercices chargés:', exercices.length);
    }

    /**
     * Afficher un message indiquant qu'aucune société n'existe (même style que Informations sociales)
     */
    afficherMessagePasDeSociete() {
        // Utiliser la fonction générique pour le visuel
        const visuelHTML = typeof genererVisuelSocieteManquante !== 'undefined' 
            ? genererVisuelSocieteManquante()
            : `
                <div style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); padding: 40px; border-radius: 12px; text-align: center; color: white; margin: 40px 0; box-shadow: 0 10px 30px rgba(239, 68, 68, 0.3);">
                    <div style="font-size: 80px; margin-bottom: 20px; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">🏢</div>
                    <h3 style="color: white; font-size: 28px; margin-bottom: 16px; font-weight: 700;">Aucune société</h3>
                    <p style="font-size: 18px; opacity: 0.95; margin-bottom: 24px; line-height: 1.7; max-width: 700px; margin-left: auto; margin-right: auto; white-space: pre-line;">
                        ❌ Pas de création d'exercice si pas de société. Veuillez d'abord créer une société pour pouvoir gérer vos EXERCICES.
                    </p>
                    <div style="background: rgba(255,255,255,0.2); padding: 24px; border-radius: 10px; margin: 24px auto; max-width: 600px; backdrop-filter: blur(10px);">
                        <p style="font-size: 16px; margin: 0; line-height: 1.6;">
                            <strong>Votre compte n'a pas de société associée.</strong>
                        </p>
                    </div>
                </div>
                <div style="text-align: center; margin-top: 32px;">
                    <button class="btn btn-primary btn-lg" onclick="showView('maSociete')" style="font-size: 18px; padding: 16px 40px; border-radius: 10px; font-weight: 600; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4); transition: all 0.3s ease; background: white; color: #ef4444; border: none;" 
                            onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(59, 130, 246, 0.5)';"
                            onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(59, 130, 246, 0.4)';">
                        ➕ Créer une société
                    </button>
                </div>
            `;

        // Message dans la liste des exercices
        const container = document.getElementById('exercicesList');
        if (container) {
            container.innerHTML = visuelHTML;
        }

        // Message dans le sélecteur d'exercice
        const select = document.getElementById('exerciceSelect');
        if (select) {
            select.innerHTML = '<option value="">Aucune société - Créez d\'abord une société</option>';
        }

        // Message dans l'info exercice actif
        const infoContainer = document.getElementById('exerciceInfo');
        if (infoContainer) {
            infoContainer.innerHTML = visuelHTML;
        }
    }

    /**
     * Mettre à jour le sélecteur d'exercice
     */
    updateSelecteur(exercices, exerciceActifId) {
        const select = document.getElementById('exerciceSelect');
        if (!select) return;

        // Vérifier si une société existe
        if (!this.currentAdmin || !this.currentAdmin.societe) {
            select.innerHTML = '<option value="">Aucune société - Créez d\'abord une société</option>';
            return;
        }

        let html = '';

        if (exercices.length === 0) {
            html = '<option value="">Aucun exercice</option>';
        } else {
            exercices.forEach(ex => {
                const selected = ex.id === exerciceActifId ? 'selected' : '';
                const statut = ex.statut === 'cloture' ? '🔒' : '📊';
                html += `<option value="${ex.id}" ${selected}>
                    ${statut} ${ex.codeExercice} (${this.formatDate(ex.dateDebut)} → ${this.formatDate(ex.dateFin)})
                </option>`;
            });
        }

        select.innerHTML = html;
    }

    /**
     * Mettre à jour la liste complète des exercices
     */
    updateListe(exercices, exerciceActifId) {
        const container = document.getElementById('exercicesList');
        if (!container) return;

        // Vérifier si une société existe
        if (!this.currentAdmin || !this.currentAdmin.societe) {
            const visuelHTML = typeof genererVisuelSocieteManquante !== 'undefined' 
                ? genererVisuelSocieteManquante()
                : `
                    <div style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); padding: 40px; border-radius: 12px; text-align: center; color: white; margin: 40px 0; box-shadow: 0 10px 30px rgba(239, 68, 68, 0.3);">
                        <div style="font-size: 80px; margin-bottom: 20px; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">🏢</div>
                        <h3 style="color: white; font-size: 28px; margin-bottom: 16px; font-weight: 700;">Aucune société</h3>
                        <p style="font-size: 18px; opacity: 0.95; margin-bottom: 24px; line-height: 1.7; max-width: 700px; margin-left: auto; margin-right: auto; white-space: pre-line;">
                            ❌ Pas de création d'exercice si pas de société. Veuillez d'abord créer une société pour pouvoir gérer vos EXERCICES.
                        </p>
                        <div style="background: rgba(255,255,255,0.2); padding: 24px; border-radius: 10px; margin: 24px auto; max-width: 600px; backdrop-filter: blur(10px);">
                            <p style="font-size: 16px; margin: 0; line-height: 1.6;">
                                <strong>Votre compte n'a pas de société associée.</strong>
                            </p>
                        </div>
                    </div>
                    <div style="text-align: center; margin-top: 32px;">
                        <button class="btn btn-primary btn-lg" onclick="showView('maSociete')" style="font-size: 18px; padding: 16px 40px; border-radius: 10px; font-weight: 600; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4); transition: all 0.3s ease; background: white; color: #ef4444; border: none;" 
                                onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(59, 130, 246, 0.5)';"
                                onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(59, 130, 246, 0.4)';">
                            ➕ Créer une société
                        </button>
                    </div>
                `;
            container.innerHTML = visuelHTML;
            return;
        }

        if (exercices.length === 0) {
            container.innerHTML = `
                <div class="exercice-empty-state">
                    <div class="exercice-empty-icon">📊</div>
                    <h3 class="exercice-empty-title">Aucun exercice</h3>
                    <p class="exercice-empty-desc">Créez votre premier exercice comptable pour commencer à enregistrer vos données.</p>
                    <button type="button" class="btn btn-primary exercice-empty-btn" onclick="exerciceManager.ouvrirModal()">
                        <span>➕</span> Créer un exercice
                    </button>
                </div>
            `;
            return;
        }

        const formatDate = (d) => this.formatDate ? this.formatDate(d) : (d || '');

        let html = `
            <div class="exercices-table-wrap">
                <table class="exercices-table" role="grid" aria-label="Liste des exercices comptables">
                    <colgroup>
                        <col class="exercices-col-code" aria-label="Code exercice">
                        <col class="exercices-col-statut" aria-label="Statut">
                        <col class="exercices-col-date-debut" aria-label="Date début">
                        <col class="exercices-col-date-fin" aria-label="Date fin">
                        <col class="exercices-col-duree" aria-label="Durée">
                        <col class="exercices-col-actions" aria-label="Actions">
                    </colgroup>
                    <thead>
                        <tr>
                            <th scope="col" id="exercices-th-code" class="exercices-th-code">Code exercice</th>
                            <th scope="col" id="exercices-th-statut" class="exercices-th-statut">Statut</th>
                            <th scope="col" id="exercices-th-date-debut" class="exercices-th-date">Date début</th>
                            <th scope="col" id="exercices-th-date-fin" class="exercices-th-date">Date fin</th>
                            <th scope="col" id="exercices-th-duree" class="exercices-th-duree">Durée</th>
                            <th scope="col" id="exercices-th-actions" class="exercices-th-actions">Actions</th>
                        </tr>
                    </thead>
                    <tbody>
        `;

        exercices.forEach(ex => {
            const isActif = ex.id === exerciceActifId;
            const duree = ex.calculerDuree();
            const moisArrondi = duree.jours >= 15 ? duree.mois + 1 : duree.mois;
            const dureeText = moisArrondi === 12 ? '12 mois' :
                              moisArrondi === 24 ? '24 mois' :
                              moisArrondi % 12 === 0 ? moisArrondi + ' mois' : moisArrondi + ' mois';
            const rowClass = isActif ? 'exercices-table-row-actif' : '';
            const code = (ex.codeExercice || ex.id || '—').toString().trim();
            const statutBadges = isActif
                ? '<span class="exercice-badge exercice-badge-actif">Actif</span>'
                : (ex.statut === 'cloture'
                    ? '<span class="exercice-badge exercice-badge-cloture">Clôturé</span>'
                    : (ex.statut === 'ouvert' && !isActif
                        ? '<span class="exercice-badge exercice-badge-ouvert">Ouvert</span>'
                        : '<span class="exercices-cell-empty">—</span>'));
            const dateDebutStr = formatDate(ex.dateDebut);
            const dateFinStr = formatDate(ex.dateFin);
            const btnsActiver = !isActif && ex.statut === 'ouvert'
                ? `<button type="button" class="btn btn-sm btn-primary exercice-btn-activer" onclick="event.stopPropagation(); exerciceManager.changerExerciceActif('${ex.id}')" title="Définir comme exercice actif">Activer</button>`
                : '';

            html += `
                <tr class="exercices-table-row ${rowClass} exercice-item exercice-clickable"
                    data-exercice-id="${ex.id}"
                    data-exercice-card="${ex.id}"
                    onclick="if(typeof exerciceActionsManager !== 'undefined') exerciceActionsManager.afficherMenuExercice('${ex.id}', event)"
                    title="Cliquez pour les actions">
                    <td headers="exercices-th-code" class="exercices-td-code"><span class="exercices-cell-code">${code}</span></td>
                    <td headers="exercices-th-statut" class="exercices-td-statut"><span class="exercices-cell-statut">${statutBadges}</span></td>
                    <td headers="exercices-th-date-debut" class="exercices-td-date"><span class="exercices-cell-date">${dateDebutStr}</span></td>
                    <td headers="exercices-th-date-fin" class="exercices-td-date"><span class="exercices-cell-date">${dateFinStr}</span></td>
                    <td headers="exercices-th-duree" class="exercices-td-duree"><span class="exercices-cell-duree">${dureeText}</span></td>
                    <td headers="exercices-th-actions" class="exercices-td-actions text-end">
                        ${btnsActiver}
                        <button type="button" class="btn btn-sm btn-outline exercice-btn-actions" onclick="event.stopPropagation(); if(typeof exerciceActionsManager !== 'undefined') exerciceActionsManager.afficherMenuExercice('${ex.id}', event)" title="Actions">Actions</button>
                    </td>
                </tr>
            `;
        });

        html += '</tbody></table></div>';
        container.innerHTML = html;
    }

    /**
     * Mettre à jour l'info de l'exercice actif
     */
    updateInfoExerciceActif() {
        this.syncCurrentAdmin();
        const container = document.getElementById('exerciceInfo');
        if (!container) return;
        const societe = this.getCurrentSociete();

        // Vérifier si une société existe
        if (!this.currentAdmin || !societe) {
            const visuelHTML = typeof genererVisuelSocieteManquante !== 'undefined' 
                ? genererVisuelSocieteManquante()
                : `
                    <div style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); padding: 40px; border-radius: 12px; text-align: center; color: white; margin: 40px 0; box-shadow: 0 10px 30px rgba(239, 68, 68, 0.3);">
                        <div style="font-size: 80px; margin-bottom: 20px; filter: drop-shadow(0 4px 8px rgba(0,0,0,0.2));">🏢</div>
                        <h3 style="color: white; font-size: 28px; margin-bottom: 16px; font-weight: 700;">Aucune société</h3>
                        <p style="font-size: 18px; opacity: 0.95; margin-bottom: 24px; line-height: 1.7; max-width: 700px; margin-left: auto; margin-right: auto; white-space: pre-line;">
                            ❌ Pas de création d'exercice si pas de société. Veuillez d'abord créer une société.
                        </p>
                        <div style="background: rgba(255,255,255,0.2); padding: 24px; border-radius: 10px; margin: 24px auto; max-width: 600px; backdrop-filter: blur(10px);">
                            <p style="font-size: 16px; margin: 0; line-height: 1.6;">
                                <strong>Votre compte n'a pas de société associée.</strong>
                            </p>
                        </div>
                    </div>
                    <div style="text-align: center; margin-top: 32px;">
                        <button class="btn btn-primary btn-lg" onclick="showView('maSociete')" style="font-size: 18px; padding: 16px 40px; border-radius: 10px; font-weight: 600; box-shadow: 0 4px 12px rgba(59, 130, 246, 0.4); transition: all 0.3s ease; background: white; color: #ef4444; border: none;" 
                                onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 6px 16px rgba(59, 130, 246, 0.5)';"
                                onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 4px 12px rgba(59, 130, 246, 0.4)';">
                            ➕ Créer une société
                        </button>
                    </div>
                `;
            container.innerHTML = visuelHTML;
            return;
        }

        const exercice = societe.getExerciceActif();
        
        if (!exercice) {
            container.innerHTML = `
                <div class="alert alert-warning">
                    <span class="icon">⚠️</span>
                    <div class="alert-content">
                        <p>Aucun exercice actif. Veuillez créer un exercice.</p>
                    </div>
                </div>
            `;
            return;
        }

        const duree = exercice.calculerDuree();
        const statut = exercice.statut === 'ouvert' ? '✅ Ouvert' : '🔒 Clôturé';
        
        // Calculer durée en mois uniquement (arrondi)
        const moisArrondi = duree.jours >= 15 ? duree.mois + 1 : duree.mois;
        const dureeText = moisArrondi === 12 ? '12 mois (1 an)' : 
                          moisArrondi === 24 ? '24 mois (2 ans)' :
                          moisArrondi % 12 === 0 ? `${moisArrondi} mois (${moisArrondi/12} ans)` :
                          `${moisArrondi} mois`;

        container.innerHTML = `
            <div class="info-grid">
                <div class="info-item">
                    <label>Code</label>
                    <div class="value">
                        <span class="exercice-code">${exercice.codeExercice}</span>
                    </div>
                </div>
                <div class="info-item">
                    <label>Statut</label>
                    <div class="value">${statut}</div>
                </div>
                <div class="info-item">
                    <label>Période</label>
                    <div class="value">${this.formatDate(exercice.dateDebut)} → ${this.formatDate(exercice.dateFin)}</div>
                </div>
                <div class="info-item">
                    <label>Durée</label>
                    <div class="value">${dureeText}</div>
                </div>
                <div class="info-item">
                    <label>Actions</label>
                    <div class="value">
                        <button class="btn btn-sm btn-info" onclick="if(typeof exerciceActionsManager !== 'undefined') exerciceActionsManager.afficherMenuExercice('${exercice.id}', event)" style="padding: 4px 12px;">
                            ⚙️ Actions Avancées
                        </button>
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Changer l'exercice actif
     */
    changerExerciceActif(exerciceId) {
        console.log('🔄 Changement exercice actif:', exerciceId);
        this.syncCurrentAdmin();

        const result = dataManager.changerExerciceActif(
            this.currentAdmin.id,
            exerciceId
        );

        if (result.success) {
            console.log('✅ Exercice actif changé');
            
            // Recharger les données
            this.chargerExercices();
            
            // Rafraîchir l'affichage de la société
            if (typeof window.refreshCompanyData === 'function') {
                window.refreshCompanyData();
            }
            
            // Afficher succès
            alerteManager.afficherSucces('Exercice actif changé !');
            
            // Rafraîchir les alertes
            if (typeof alerteManager !== 'undefined') {
                alerteManager.rafraichirAlertes();
            }
        } else {
            alerteManager.afficherErreur(result.error || 'Erreur lors du changement');
        }
    }

    /**
     * Clôturer un exercice
     */
    cloturerExercice(exerciceId) {
        var self = this;
        (typeof showModalConfirm === 'function' ? showModalConfirm('⚠️ Voulez-vous vraiment clôturer cet exercice ?\n\nUne fois clôturé, il ne pourra plus être modifié.', 'Confirmation') : Promise.resolve(confirm('Clôturer ?'))).then(function(ok) {
        if (!ok) return;
        console.log('🔒 Clôture exercice:', exerciceId);
        self.syncCurrentAdmin();

        const result = dataManager.cloturerExercice(
            self.currentAdmin.id,
            exerciceId
        );

        if (result.success) {
            console.log('✅ Exercice clôturé');
            
            // Recharger les données
            self.chargerExercices();
            
            // Afficher succès
            alerteManager.afficherSucces('Exercice clôturé avec succès !');
        } else {
            alerteManager.afficherErreur(result.error || 'Erreur lors de la clôture');
        }
        });
    }

    /**
     * Formater une date
     */
    formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    }

    /**
     * Obtenir l'exercice actif
     */
    getExerciceActif() {
        const societe = this.getCurrentSociete();
        if (!societe) return null;
        return societe.getExerciceActif();
    }

    /**
     * Rafraîchir les données (appelé après changement d'exercice)
     */
    refresh() {
        this.currentAdmin = dataManager.getCurrentAdministrateur();
        this.chargerExercices();
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const exerciceManager = new ExerciceManager();
window.exerciceManager = exerciceManager;

console.log('✅ ExerciceManager enrichi chargé');
console.log('📋', Object.keys(TEMPLATES_EXERCICES).length, 'modèles disponibles');
