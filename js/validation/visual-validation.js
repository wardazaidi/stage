/**
 * ============================================
 * 🎨 VISUAL VALIDATION
 * Validation visuelle avec code couleur
 * 🟠 Orange = Obligatoire vide
 * 🟢 Vert = Complété
 * ============================================
 */

// ============================================
// CLASSE VISUALVALIDATION
// ============================================

class VisualValidation {
    constructor() {
        this.observedFields = new Set();
        this.updateInterval = null;
        this.debounceTimer = null;
        this.lastValidationTime = 0;
        this.minInterval = 2000; // Minimum 2 secondes entre validations
    }

    /**
     * Initialiser la validation visuelle globale
     */
    init() {
        if (typeof logger !== 'undefined') {
            logger.debug('Initialisation Visual Validation...', 'ui');
        } else {
            console.log('🎨 Initialisation Visual Validation...');
        }

        // Appliquer immédiatement
        this.appliquerValidationVisuelle();

        // Observer les changements
        this.demarrerObservation();

        // Écouter les événements input/change
        this.ecouterEvenements();

        if (typeof logger !== 'undefined') {
            logger.debug('Visual Validation initialisée', 'ui');
        } else {
            console.log('✅ Visual Validation initialisée');
        }
    }

    /**
     * Appliquer la validation visuelle à tous les champs (avec debounce)
     */
    appliquerValidationVisuelle(force = false) {
        const now = Date.now();
        
        // Si pas assez de temps écoulé depuis la dernière validation, annuler
        if (!force && (now - this.lastValidationTime) < this.minInterval) {
            // Annuler le timer précédent et en créer un nouveau
            if (this.debounceTimer) {
                clearTimeout(this.debounceTimer);
            }
            
            // Programmer une validation après le délai minimum
            this.debounceTimer = setTimeout(() => {
                this.appliquerValidationVisuelle(true);
            }, this.minInterval - (now - this.lastValidationTime));
            
            return;
        }
        
        // Annuler tout timer en attente
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = null;
        }
        
        // Tous les champs input et select
        const champs = document.querySelectorAll('.form-input, .form-select, textarea.form-input');
        
        champs.forEach(champ => {
            this.validerChamp(champ);
        });

        this.lastValidationTime = Date.now();
        if (typeof logger !== 'undefined' && logger.currentLevel >= logger.levels.VERBOSE) {
            console.log(`🎨 Validation appliquée à ${champs.length} champ(s)`);
        }
    }

    /**
     * Valider un champ individuellement
     */
    validerChamp(champ) {
        const isRequired = champ.hasAttribute('required');
        const isRecommended = champ.hasAttribute('data-recommande') || champ.hasAttribute('data-recommended') || champ.classList.contains('champ-recommande');
        const value = champ.value ? champ.value.trim() : '';
        const isEmpty = value === '';

        // Supprimer les anciennes classes
        champ.classList.remove('champ-obligatoire-vide', 'champ-recommande-vide', 'champ-complete', 'champ-vide');

        // Supprimer l'ancienne icône si existe
        const parent = champ.closest('.form-group');
        if (parent) {
            const oldIcon = parent.querySelector('.validation-icon');
            if (oldIcon) oldIcon.remove();
        }

        if (isRequired || isRecommended) {
            // Champ obligatoire ou recommandé
            if (isEmpty) {
                // OBLIGATOIRE/RECOMMANDÉ VIDE → TRAIT ROUGE 🔴
                if (isRequired) {
                    champ.classList.add('champ-obligatoire-vide');
                } else {
                    champ.classList.add('champ-recommande-vide');
                }
                champ.classList.add('champ-vide');
                this.ajouterIcone(champ, '⚠️', 'incomplete');
            } else {
                // OBLIGATOIRE/RECOMMANDÉ REMPLI → TRAIT VERT 🟢
                champ.classList.add('champ-complete');
                this.ajouterIcone(champ, '✅', 'complete');
            }
        } else {
            // Champ optionnel
            if (isEmpty) {
                // OPTIONNEL VIDE → FOND NORMAL (pas de classe spéciale)
                champ.classList.add('champ-vide');
            } else {
                // OPTIONNEL REMPLI → TRAIT VERT 🟢
                champ.classList.add('champ-complete');
                this.ajouterIcone(champ, '✅', 'complete');
            }
        }
    }

    /**
     * Ajouter une icône de validation
     */
    ajouterIcone(champ, icon, className) {
        const parent = champ.closest('.form-group');
        if (!parent) return;

        // Ne pas ajouter d'icône si le champ a déjà un élément à droite
        if (parent.querySelector('.input-icon')) return;
        if (parent.querySelector('.siret-counter')) return;

        const iconElement = document.createElement('span');
        iconElement.className = `validation-icon ${className}`;
        iconElement.textContent = icon;
        iconElement.style.position = 'absolute';
        iconElement.style.right = '12px';
        iconElement.style.top = '38px';
        iconElement.style.fontSize = '18px';
        iconElement.style.pointerEvents = 'none';

        parent.style.position = 'relative';
        parent.appendChild(iconElement);
    }

    /**
     * Écouter les événements sur tous les champs
     */
    ecouterEvenements() {
        // Délégation d'événements sur le document
        document.addEventListener('input', (e) => {
            if (e.target.matches('.form-input, .form-select, textarea.form-input')) {
                this.validerChamp(e.target);
            }
        });

        document.addEventListener('change', (e) => {
            if (e.target.matches('.form-input, .form-select, textarea.form-input')) {
                this.validerChamp(e.target);
            }
        });

        document.addEventListener('blur', (e) => {
            if (e.target.matches('.form-input, .form-select, textarea.form-input')) {
                this.validerChamp(e.target);
            }
        }, true);
    }

    /**
     * Démarrer l'observation des changements DOM
     */
    demarrerObservation() {
        // Observer les nouveaux champs ajoutés dynamiquement
        const observer = new MutationObserver((mutations) => {
            let needsUpdate = false;

            mutations.forEach(mutation => {
                mutation.addedNodes.forEach(node => {
                    if (node.nodeType === 1) { // Element node
                        // Vérifier si c'est un champ ou contient des champs
                        if (node.matches && node.matches('.form-input, .form-select, textarea.form-input')) {
                            needsUpdate = true;
                        } else if (node.querySelectorAll) {
                            const newFields = node.querySelectorAll('.form-input, .form-select, textarea.form-input');
                            if (newFields.length > 0) {
                                needsUpdate = true;
                            }
                        }
                    }
                });
            });

            if (needsUpdate) {
                // Attendre un peu pour que le DOM se stabilise
                setTimeout(() => {
                    this.appliquerValidationVisuelle();
                }, 100);
            }
        });

        observer.observe(document.body, {
            childList: true,
            subtree: true
        });

        console.log('👁️ Observation DOM active');
    }

    /**
     * Démarrer la mise à jour périodique
     */
    demarrerMiseAJourPeriodique(intervalMs = 10000) {
        console.log(`🔄 Mise à jour périodique activée (${intervalMs}ms)`);
        
        this.arreterMiseAJourPeriodique();
        
        this.updateInterval = setInterval(() => {
            this.appliquerValidationVisuelle(true); // Force la validation même si récente
        }, intervalMs);
    }

    /**
     * Arrêter la mise à jour périodique
     */
    arreterMiseAJourPeriodique() {
        if (this.updateInterval) {
            clearInterval(this.updateInterval);
            this.updateInterval = null;
        }
    }

    /**
     * Valider tous les champs d'un conteneur spécifique
     */
    validerConteneur(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return;

        const champs = container.querySelectorAll('.form-input, .form-select, textarea.form-input');
        champs.forEach(champ => this.validerChamp(champ));

        console.log(`🎨 Validation appliquée au conteneur ${containerId}`);
    }

    /**
     * Obtenir les statistiques de validation
     */
    getStatistiques() {
        const tousChamps = document.querySelectorAll('.form-input, .form-select, textarea.form-input');
        const champsObligatoires = document.querySelectorAll('.form-input[required], .form-select[required], textarea.form-input[required]');
        
        let obligatoiresVides = 0;
        let obligatoiresRemplis = 0;
        let optionnelsVides = 0;
        let optionnelsRemplis = 0;

        tousChamps.forEach(champ => {
            const isRequired = champ.hasAttribute('required');
            const isEmpty = !champ.value || champ.value.trim() === '';

            if (isRequired) {
                if (isEmpty) obligatoiresVides++;
                else obligatoiresRemplis++;
            } else {
                if (isEmpty) optionnelsVides++;
                else optionnelsRemplis++;
            }
        });

        return {
            total: tousChamps.length,
            obligatoires: {
                total: champsObligatoires.length,
                vides: obligatoiresVides,
                remplis: obligatoiresRemplis
            },
            optionnels: {
                total: tousChamps.length - champsObligatoires.length,
                vides: optionnelsVides,
                remplis: optionnelsRemplis
            },
            pourcentageCompletion: Math.round(
                ((obligatoiresRemplis + optionnelsRemplis) / tousChamps.length) * 100
            )
        };
    }

    /**
     * Afficher les statistiques en console
     */
    afficherStatistiques() {
        const stats = this.getStatistiques();
        
        console.log('');
        console.log('╔═══════════════════════════════════════════╗');
        console.log('║   🎨 STATISTIQUES VALIDATION VISUELLE    ║');
        console.log('╠═══════════════════════════════════════════╣');
        console.log(`║  Total champs : ${stats.total}`.padEnd(45) + '║');
        console.log('║                                           ║');
        console.log(`║  🟠 Obligatoires vides : ${stats.obligatoires.vides}`.padEnd(45) + '║');
        console.log(`║  🟢 Obligatoires remplis : ${stats.obligatoires.remplis}`.padEnd(45) + '║');
        console.log('║                                           ║');
        console.log(`║  ⚪ Optionnels vides : ${stats.optionnels.vides}`.padEnd(45) + '║');
        console.log(`║  🟢 Optionnels remplis : ${stats.optionnels.remplis}`.padEnd(45) + '║');
        console.log('║                                           ║');
        console.log(`║  📊 Complétion globale : ${stats.pourcentageCompletion}%`.padEnd(45) + '║');
        console.log('╚═══════════════════════════════════════════╝');
        console.log('');
    }

    /**
     * Forcer la validation de tous les champs
     */
    forcerValidation() {
        console.log('🎨 Forçage validation visuelle...');
        this.appliquerValidationVisuelle();
        this.afficherStatistiques();
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const visualValidation = new VisualValidation();
window.visualValidation = visualValidation;

// ============================================
// INITIALISATION AUTOMATIQUE
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    // Attendre que tous les autres scripts soient chargés
    setTimeout(() => {
        visualValidation.init();
        
        // Démarrer mise à jour périodique (toutes les 3 secondes)
        visualValidation.demarrerMiseAJourPeriodique(10000); // 10 secondes au lieu de 3
        
        if (typeof logger !== 'undefined' && logger.currentLevel >= logger.levels.DEBUG) {
            console.log('');
            console.log('🎨 ═══════════════════════════════════════');
            console.log('🎨 VALIDATION VISUELLE ACTIVÉE');
            console.log('🎨 ═══════════════════════════════════════');
            console.log('🟠 Orange = Champ obligatoire vide');
            console.log('🟢 Vert = Champ complété');
            console.log('⚪ Blanc = Champ optionnel vide');
            console.log('🎨 ═══════════════════════════════════════');
            console.log('');
        }
        
        // Afficher les stats après 1 seconde
        setTimeout(() => {
            visualValidation.afficherStatistiques();
        }, 1000);
    }, 500);
});

// ============================================
// COMMANDES DEBUG
// ============================================

// Forcer validation (Ctrl + Shift + V)
document.addEventListener('keydown', function(event) {
    if (event.ctrlKey && event.shiftKey && event.key === 'V') {
        console.log('🔧 Mode Debug : Validation Visuelle');
        visualValidation.forcerValidation();
    }
});

// Exposer commandes pour debug
window.visual = {
    valider: () => visualValidation.forcerValidation(),
    stats: () => visualValidation.afficherStatistiques(),
    refresh: () => visualValidation.appliquerValidationVisuelle()
};

console.log('✅ VisualValidation chargé');
console.log('💡 Commandes disponibles: window.visual.{valider, stats, refresh}');
console.log('💡 Raccourci clavier: Ctrl + Shift + V');

