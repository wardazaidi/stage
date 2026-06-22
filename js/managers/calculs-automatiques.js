/**
 * ============================================
 * 🧮 CALCULS AUTOMATIQUES
 * Gestion des calculs automatiques pour Date Fin Société et Date Clôture
 * ============================================
 */

// ============================================
// CLASSE CALCULSAUTOMATIQUES
// ============================================

class CalculsAutomatiques {
    constructor() {
        this.listeners = [];
    }

    /**
     * Initialiser les calculs automatiques
     */
    init() {
        console.log('🧮 Initialisation CalculsAutomatiques...');
        
        // Vue "Ma Société"
        this.initCompanyView();
        
        // Vue "Validation"
        this.initValidationView();

        console.log('✅ CalculsAutomatiques initialisé');
    }

    /**
     * Initialiser la vue "Ma Société"
     */
    initCompanyView() {
        const dateCreationInput = document.getElementById('dateCreation');
        const dureeSocieteInput = document.getElementById('dureeSociete');
        const dateFinSocieteInput = document.getElementById('dateFinSociete');

        if (dateCreationInput && dureeSocieteInput && dateFinSocieteInput) {
            // Écouter les changements
            dateCreationInput.addEventListener('change', () => {
                this.calculerDateFinSociete('dateCreation', 'dureeSociete', 'dateFinSociete');
            });

            dureeSocieteInput.addEventListener('input', () => {
                this.calculerDateFinSociete('dateCreation', 'dureeSociete', 'dateFinSociete');
            });

            // Calcul initial
            setTimeout(() => {
                this.calculerDateFinSociete('dateCreation', 'dureeSociete', 'dateFinSociete');
            }, 500);
        }
    }

    /**
     * Initialiser la vue "Validation"
     */
    initValidationView() {
        const dateCreationInput = document.getElementById('valDateCreation');
        const dureeSocieteInput = document.getElementById('valDureeSociete');
        const dateFinSocieteInput = document.getElementById('valDateFinSociete');

        if (dateCreationInput && dureeSocieteInput && dateFinSocieteInput) {
            // Écouter les changements
            dateCreationInput.addEventListener('change', () => {
                this.calculerDateFinSociete('valDateCreation', 'valDureeSociete', 'valDateFinSociete');
            });

            dureeSocieteInput.addEventListener('input', () => {
                this.calculerDateFinSociete('valDateCreation', 'valDureeSociete', 'valDateFinSociete');
            });

            // Calcul initial
            setTimeout(() => {
                this.calculerDateFinSociete('valDateCreation', 'valDureeSociete', 'valDateFinSociete');
            }, 500);
        }
    }

    /**
     * Calculer la date de fin de la société
     * Date de Création + Durée (années) = Date de Fin
     */
    calculerDateFinSociete(dateCreationId, dureeSocieteId, dateFinSocieteId) {
        const dateCreationInput = document.getElementById(dateCreationId);
        const dureeSocieteInput = document.getElementById(dureeSocieteId);
        const dateFinSocieteInput = document.getElementById(dateFinSocieteId);

        if (!dateCreationInput || !dureeSocieteInput || !dateFinSocieteInput) return;

        const dateCreation = dateCreationInput.value;
        const duree = parseInt(dureeSocieteInput.value);

        if (!dateCreation || !duree) {
            dateFinSocieteInput.value = '';
            return;
        }

        // Calculer date fin
        const dateDebut = new Date(dateCreation);
        const dateFin = new Date(dateDebut);
        dateFin.setFullYear(dateFin.getFullYear() + duree);

        // Formater en YYYY-MM-DD
        const dateFinFormatted = dateFin.toISOString().split('T')[0];
        dateFinSocieteInput.value = dateFinFormatted;

        console.log(`📅 Date Fin Société calculée: ${dateFinFormatted} (${dateCreation} + ${duree} ans)`);

        // Animer le champ
        this.animerChamp(dateFinSocieteInput);
    }

    /**
     * Auto-remplir la date de clôture (JJ/MM) depuis l'exercice actif
     */
    autoRemplirDateCloture() {
        try {
            const currentAdmin = dataManager.getCurrentAdmin();
            if (!currentAdmin || !currentAdmin.societe) return;

            const societe = currentAdmin.societe;
            const exerciceActif = societe.getExerciceActif();
            
            if (!exerciceActif || !exerciceActif.dateFin) return;

            // Extraire jour et mois
            const dateFin = new Date(exerciceActif.dateFin);
            const jour = dateFin.getDate().toString().padStart(2, '0');
            const mois = (dateFin.getMonth() + 1).toString().padStart(2, '0');
            const dateCloture = `${jour}/${mois}`;

            // Remplir les champs
            const dateClotureInput = document.getElementById('dateCloture');
            const valDateClotureInput = document.getElementById('valDateCloture');

            if (dateClotureInput) dateClotureInput.value = dateCloture;
            if (valDateClotureInput) valDateClotureInput.value = dateCloture;

            console.log(`📅 Date de clôture auto-remplie: ${dateCloture}`);

        } catch (error) {
            console.error('❌ Erreur auto-remplissage date clôture:', error);
        }
    }

    /**
     * Animer un champ pour indiquer un changement
     */
    animerChamp(element) {
        element.style.transition = 'all 0.3s ease';
        element.style.backgroundColor = '#dbeafe';
        element.style.transform = 'scale(1.02)';

        setTimeout(() => {
            element.style.backgroundColor = '#f9fafb';
            element.style.transform = 'scale(1)';
        }, 500);
    }

    /**
     * Recalculer tous les champs dépendants
     */
    recalculerTout() {
        console.log('🔄 Recalcul de tous les champs automatiques...');
        
        // Date fin société
        this.calculerDateFinSociete('dateCreation', 'dureeSociete', 'dateFinSociete');
        this.calculerDateFinSociete('valDateCreation', 'valDureeSociete', 'valDateFinSociete');
        
        // Date clôture
        this.autoRemplirDateCloture();
    }
}

// ============================================
// EXPORT ET INITIALISATION
// ============================================

const calculsAutomatiques = new CalculsAutomatiques();

// Export global
window.calculsAutomatiques = calculsAutomatiques;

console.log('✅ Module calculs-automatiques.js chargé');

