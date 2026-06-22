/**
 * ============================================
 * 🔒 PAGE STABILITY MANAGER
 * Système de stabilisation des pages
 * ============================================
 * 
 * Ce module empêche les rechargements inutiles et stabilise la navigation
 */

// ============================================
// VARIABLES GLOBALES
// ============================================

window.pageStability = {
    isInitialized: false,
    isInitializing: false,
    reloadBlocked: false,
    pendingReloads: [],
    viewChangeLock: false,
    viewChangeLockTime: null,
    lastViewChange: 0,
    get MIN_VIEW_CHANGE_INTERVAL() {
        return typeof window.getDelaiParam === 'function' ? window.getDelaiParam('pageStabilityMinViewChangeIntervalMs', 300) : 300;
    }
};

function _psDelai(key, fallback) {
    return typeof window.getDelaiParam === 'function' ? window.getDelaiParam(key, fallback) : fallback;
}

// ============================================
// INITIALISATION
// ============================================

function initPageStability() {
    if (window.pageStability.isInitialized) {
        return;
    }
    
    console.log('🔒 Initialisation du système de stabilisation des pages...');
    
    // Intercepter les rechargements de page
    interceptPageReloads();
    
    // Protéger les formulaires
    protectForms();
    
    // Stabiliser la navigation
    stabilizeNavigation();
    
    // Empêcher les doubles clics
    preventDoubleActions();
    
    window.pageStability.isInitialized = true;
    console.log('✅ Système de stabilisation activé');
}

// ============================================
// INTERCEPTION DES RECHARGEMENTS
// ============================================

function interceptPageReloads() {
    // Sauvegarder la fonction originale
    const originalReload = window.location.reload.bind(window.location);
    
    // Fonction de remplacement sécurisée
    const safeReloadFunction = function(forceReload = false) {
        console.log('🔄 Tentative de rechargement interceptée', forceReload ? '(forcé)' : '');
        
        // Si le rechargement est bloqué et qu'on ne force pas
        if (window.pageStability.reloadBlocked && !forceReload) {
            console.log('⏸️ Rechargement bloqué - Rafraîchissement de la vue à la place');
            
            // Rafraîchir la vue actuelle au lieu de recharger
            if (typeof window.refreshCurrentView === 'function') {
                window.refreshCurrentView();
            } else if (typeof window.showView === 'function' && window.currentView) {
                const currentView = window.currentView;
                window.currentView = null;
                setTimeout(() => {
                    window.showView(currentView);
                }, _psDelai('headerAddDelayMs', 100));
            } else {
                // Fallback : recharger seulement si vraiment nécessaire
                console.log('⚠️ Aucune fonction de rafraîchissement disponible, rechargement autorisé');
                originalReload();
            }
            
            return;
        }
        
        // Autoriser le rechargement si nécessaire
        console.log('✅ Rechargement autorisé');
        originalReload();
    };
    
    // Remplacer location.reload() par une version sécurisée
    let reloadIntercepted = false;
    let interceptionMethod = '';
    
    try {
        // Essayer d'abord avec Object.defineProperty
        Object.defineProperty(window.location, 'reload', {
            value: safeReloadFunction,
            writable: true,
            configurable: true
        });
        // Vérifier que la redéfinition a fonctionné
        if (window.location.reload === safeReloadFunction) {
            reloadIntercepted = true;
            interceptionMethod = 'Object.defineProperty';
        }
    } catch (error) {
        // Si la définition échoue, essayer une assignation directe
        try {
            window.location.reload = safeReloadFunction;
            // Vérifier si l'assignation a fonctionné
            if (window.location.reload === safeReloadFunction) {
                reloadIntercepted = true;
                interceptionMethod = 'assignation directe';
            }
        } catch (assignError) {
            // L'assignation directe a aussi échoué
        }
    }
    
    // Si aucune méthode directe n'a fonctionné, c'est normal dans certains navigateurs
    // Le système fonctionnera quand même car les appels à location.reload() dans le code
    // seront interceptés par notre fonction si elle est appelée directement
    if (reloadIntercepted) {
        console.log(`✅ Interception de location.reload activée (méthode: ${interceptionMethod})`);
    } else {
        // Ce n'est pas une erreur critique - certains navigateurs protègent location.reload
        // Le système fonctionnera quand même pour les appels directs dans notre code
        console.log('ℹ️ location.reload protégé par le navigateur (comportement normal)');
    }
}

// ============================================
// PROTECTION DES FORMULAIRES
// ============================================

function protectForms() {
    // Intercepter tous les formulaires
    document.addEventListener('submit', function(event) {
        const form = event.target;
        
        // Vérifier si c'est un formulaire
        if (form.tagName !== 'FORM') {
            return;
        }
        
        console.log('📝 Formulaire intercepté:', form.id || 'sans ID');
        
        // Empêcher le rechargement par défaut
        event.preventDefault();
        event.stopPropagation();
        
        // Vérifier si le formulaire a un gestionnaire personnalisé
        const formId = form.id;
        const onSubmit = form.getAttribute('onsubmit');
        
        // Si le formulaire a un gestionnaire onsubmit, l'exécuter
        if (onSubmit) {
            try {
                // Extraire le nom de la fonction
                const match = onSubmit.match(/(\w+)\(/);
                if (match && typeof window[match[1]] === 'function') {
                    console.log(`🔐 Appel du gestionnaire onsubmit: ${match[1]}`);
                    window[match[1]](event);
                    return false;
                }
            } catch (error) {
                console.error('❌ Erreur lors de l\'exécution du gestionnaire de formulaire:', error);
            }
        }
        
        // Si le formulaire a un id avec un gestionnaire connu
        const handlerMap = {
            'roleElevationForm': 'handleRoleElevation'
        };
        
        if (formId && handlerMap[formId]) {
            const handlerName = handlerMap[formId];
            console.log(`🔍 Recherche du gestionnaire ${handlerName} pour le formulaire ${formId}...`);
            console.log(`   Type de window[${handlerName}]:`, typeof window[handlerName]);
            
            if (typeof window[handlerName] === 'function') {
                try {
                    console.log(`🔐 Appel du gestionnaire ${handlerName} pour le formulaire ${formId}`);
                    window[handlerName](event);
                    return false;
                } catch (error) {
                    console.error(`❌ Erreur lors de l'exécution de ${handlerName}:`, error);
                    console.error('   Stack:', error.stack);
                }
            } else {
                console.warn(`⚠️ Gestionnaire ${handlerName} non disponible pour le formulaire ${formId}`);
                console.warn(`   Fonctions disponibles sur window:`, Object.keys(window).filter(k => k.includes('Login') || k.includes('login')));
            }
        }
        
        // Si le formulaire a un gestionnaire onsubmit assigné programmatiquement (ex: umsModifierForm, etc.)
        if (typeof form.onsubmit === 'function') {
            try {
                form.onsubmit.call(form, event);
                return false;
            } catch (error) {
                console.error('❌ Erreur lors de l\'exécution du gestionnaire de formulaire:', error);
            }
        }
        
        // Si aucun gestionnaire n'a été trouvé
        if (!formId || !handlerMap[formId]) {
            console.warn('⚠️ Aucun gestionnaire trouvé pour le formulaire:', formId || 'sans ID');
        }
        
        return false;
    }, true); // Utiliser capture pour intercepter tôt
}

// ============================================
// STABILISATION DE LA NAVIGATION
// ============================================

function stabilizeNavigation() {
    // Protéger la fonction showView
    // Ne pas intercepter si showView n'existe pas encore ou si on est en cours d'initialisation
    // S'assurer que currentView existe dans le contexte global
    if (typeof window.currentView === 'undefined') {
        window.currentView = 'profile';
    }
    if (typeof window.showView === 'function' && !window.pageStability.isInitializing) {
        const originalShowView = window.showView;
        let showViewTimeout = null;
        window.showView = function(viewName) {
            const now = Date.now();
            const timeSinceLastChange = now - window.pageStability.lastViewChange;

            // Permettre le changement si le verrou est bloqué depuis trop longtemps (plus de 2 secondes)
            const lockTime = window.pageStability.viewChangeLockTime || 0;
            const timeSinceLock = now - lockTime;
            const isLockStuck = window.pageStability.viewChangeLock && timeSinceLock > 2000;

            // Ne bloquer que si le changement est vraiment trop rapide ET que le verrou n'est pas bloqué
            if (!isLockStuck && timeSinceLastChange < window.pageStability.MIN_VIEW_CHANGE_INTERVAL && window.pageStability.viewChangeLock) {
                console.log('⏸️ Changement de vue ignoré (trop rapide ou verrou)');
                return;
            }

            // Si le verrou était bloqué, le libérer
            if (isLockStuck) {
                console.warn('⚠️ Libération du verrou de changement de vue bloqué');
                window.pageStability.viewChangeLock = false;
            }

            window.pageStability.viewChangeLock = true;
            window.pageStability.viewChangeLockTime = now;
            window.pageStability.lastViewChange = now;

            // S'assurer que currentView existe toujours
            if (typeof window.currentView === 'undefined') {
                window.currentView = 'profile';
            }

            try {
                originalShowView.call(this, viewName);
            } catch (error) {
                console.error('❌ Erreur lors du changement de vue:', error);
                // Libérer le verrou en cas d'erreur
                window.pageStability.viewChangeLock = false;
                window.pageStability.viewChangeLockTime = null;
            } finally {
                clearTimeout(showViewTimeout);
                showViewTimeout = setTimeout(() => {
                    window.pageStability.viewChangeLock = false;
                    window.pageStability.viewChangeLockTime = null;
                }, window.pageStability.MIN_VIEW_CHANGE_INTERVAL);
            }
        };
    } else {
        // Si showView n'existe pas encore, attendre qu'il soit défini
        const checkShowView = setInterval(() => {
            if (typeof window.showView === 'function' && !window.pageStability.isInitializing) {
                clearInterval(checkShowView);
                stabilizeNavigation();
            }
        }, _psDelai('pageStabilityPollMs', 100));
        
        setTimeout(() => {
            clearInterval(checkShowView);
        }, _psDelai('pageStabilityVerrouTimeoutMs', 10000));
    }
}

// ============================================
// PRÉVENTION DES ACTIONS MULTIPLES
// ============================================

function preventDoubleActions() {
    // Intercepter les clics sur les boutons
    document.addEventListener('click', function(event) {
        const target = event.target;
        
        // Vérifier si c'est un bouton
        if (target.tagName === 'BUTTON' || target.closest('button')) {
            const button = target.tagName === 'BUTTON' ? target : target.closest('button');
            
            // Ne pas bloquer les boutons de type submit - ils doivent pouvoir soumettre le formulaire
            if (button.type === 'submit') {
                // Pour les boutons submit, on vérifie seulement le verrou sans désactiver immédiatement
                if (button.dataset.processing === 'true') {
                    event.preventDefault();
                    event.stopPropagation();
                    console.log('⏸️ Soumission déjà en cours, ignorée');
                    return false;
                }
                // Marquer comme en traitement mais ne pas désactiver avant la soumission
                button.dataset.processing = 'true';
                // Désactiver après un court délai pour permettre la soumission
                setTimeout(() => {
                    if (button.dataset.processing === 'true') {
                        button.disabled = true;
                    }
                }, 100);
                // Libérer après 2 secondes
                setTimeout(() => {
                    button.dataset.processing = 'false';
                    button.disabled = false;
                }, 2000);
                return; // Laisser le formulaire se soumettre normalement
            }
            
            // Pour les autres boutons, comportement normal
            // Vérifier si le bouton est déjà en cours de traitement
            if (button.dataset.processing === 'true') {
                event.preventDefault();
                event.stopPropagation();
                console.log('⏸️ Action déjà en cours, ignorée');
                return false;
            }
            
            // Marquer le bouton comme en cours de traitement
            button.dataset.processing = 'true';
            button.disabled = true;
            
            // Libérer après 2 secondes
            setTimeout(() => {
                button.dataset.processing = 'false';
                button.disabled = false;
            }, 2000);
        }
    }, true);
}

// ============================================
// FONCTION DE RECHARGEMENT SÉCURISÉ
// ============================================

let refreshCurrentViewTimeout = null;
window.safeReload = function(forceReload = false) {
    if (forceReload) {
        console.log('🔄 Rechargement forcé de la page');
        window.location.reload(true);
    } else {
        console.log('🔄 Rafraîchissement de la vue');
        if (typeof window.refreshCurrentView === 'function') {
            if (window.pageStability.viewChangeLock) {
                console.log('⏸️ Rafraîchissement ignoré (verrou actif)');
                return;
            }
            window.pageStability.viewChangeLock = true;
            clearTimeout(refreshCurrentViewTimeout);
            refreshCurrentViewTimeout = setTimeout(() => {
                window.pageStability.viewChangeLock = false;
            }, window.pageStability.MIN_VIEW_CHANGE_INTERVAL);
            window.refreshCurrentView();
        } else {
            // Fallback : recharger seulement si nécessaire
            const currentView = window.currentView || 'profile';
            if (typeof window.showView === 'function') {
                window.currentView = null;
                setTimeout(() => {
                    window.showView(currentView);
                }, 100);
            }
        }
    }
};

// ============================================
// FONCTION POUR BLOQUER/DÉBLOQUER LES RECHARGEMENTS
// ============================================

window.blockReloads = function(block = true) {
    window.pageStability.reloadBlocked = block;
    console.log(block ? '🔒 Rechargements bloqués' : '🔓 Rechargements autorisés');
};

// ============================================
// INITIALISATION AUTOMATIQUE
// ============================================

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPageStability);
} else {
    initPageStability();
}

// Exposer globalement
window.initPageStability = initPageStability;
