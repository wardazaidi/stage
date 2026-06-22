/**
 * ============================================
 * ⏱️ DÉLAIS ET JOURS - Configuration centralisée
 * Tous les délais et jours de l'application, modifiables depuis la vue Paramètres
 * ============================================
 */

(function() {
    'use strict';

    const STORAGE_KEY = 'appDelaisParametres';

    const DEFAULTS = {
        // Notifications
        notificationCheckIntervalMs: 300000,        // Vérification auto des notifications (5 min)
        notificationPageSize: 25,                    // Nombre de notifications par page
        notificationSaveDebounceMs: 400,             // Debounce sauvegarde notifications (ms)
        toastDurationDefaultMs: 4000,               // Durée par défaut des toasts (ms)
        toastDurationSuccessMs: 4000,               // Durée toasts succès
        toastDurationErrorMs: 5000,                 // Durée toasts erreur
        toastDurationWarningMs: 5000,               // Durée toasts avertissement
        toastDurationUrgentMs: 8000,                // Durée toasts urgents
        toastDurationInfoMs: 4000,                  // Durée toasts info
        toastDurationShortMs: 2000,                 // Durée toasts courts (copié, etc.)

        // Sauvegarde automatique
        autoSaveDelayMs: 1500,                      // Délai auto-save formulaires standards (ms)
        autoSaveDelayDossierPermanentMs: 5000,      // Délai auto-save Dossier permanent (ms)
        autoSaveDelayGestionChampsMs: 1500,         // Délai auto-save Gestion des champs (ms)

        // Chargement / données
        dataReadyMaxMs: 5000,                       // Timeout attente données prêtes (ms)
        loadingTimeoutMs: 20000,                    // Timeout loader global (ms)
        redirectAfterErrorMs: 2000,                 // Délai avant redirection après erreur (ms)

        // Init / démarrage
        initBandeauInfoDelayMs: 1200,               // Délai affichage bandeau info (ms)
        initFolderRecoveryDelayMs: 400,             // Délai modale récupération dossier (ms)
        collabOnboardingDelayMs: 800,               // Délai modale onboarding collaboration (ms)
        removeEntityTypeDelayMs: 2000,              // Délai suppression entityType localStorage (ms)

        // Vue Données incomplètes
        donneesIncompletesRefreshMs: 30000,         // Rafraîchissement auto (30 s)
        donneesIncompletesInputDebounceMs: 1000,    // Debounce après saisie (ms)

        // Interface / UX
        redirectAfterLoginMs: 1000,                 // Délai avant redirection après connexion
        verrouBlocageMs: 5000,                      // Libération verrou changement de vue (ms)
        messageSuccessDisplayMs: 3000,              // Affichage message succès (ms)
        messageErrorDisplayMs: 8000,                // Affichage message erreur (ms)
        sidebarHoverDelayMs: 200,                   // Délai avant expansion sidebar (ms)
        headerAddDelayMs: 100,                      // Délai avant ajout header vue (ms)
        messageDisplayErrorLongMs: 15000,           // Affichage message erreur longue (DataManager)
        autoResizeDebounceMs: 100,                  // Debounce redimensionnement textarea/input (ms)
        initNavigationDelayMs: 50,                  // Délai init navigation (ms)
        refreshViewDebounceMs: 100,                 // Debounce rafraîchissement vue (ms)
        refreshUIDebounceMs: 150,                   // Debounce rafraîchissement UI (ms)
        umsRefreshDebounceMs: 280,                  // Debounce liste Utilisateurs Ma Société (ms)
        searchDebounceMs: 160,                      // Debounce recherche (picker société, etc.)
        maSocietePickerDebounceMs: 160,             // Debounce rendu picker Ma Société (ms)
        switchSocieteLockMs: 450,                   // Verrou changement société (ms)
        scrollToViewDelayMs: 300,                   // Délai scroll vers vue/cible (ms)
        visualValidationDelayMs: 50,                // Délai application validation visuelle (ms)
        tryHighlightInitialMs: 500,                 // Délai initial highlight champ (ms)
        tryHighlightRetryMs: 150,                   // Délai retry highlight (ms)
        isRefreshingViewResetMs: 2000,              // Reset flag isRefreshingView après (ms)

        // Jours (valeurs par défaut pour affichage / référence)
        joursCongesPayesDefaut: 25,                 // Jours congés payés (défaut)
        joursRTTDefaut: 0,                          // Jours RTT (défaut)
        joursFeriesDefaut: 0,                       // Jours fériés (défaut)
        rappelEcheancesJours: 30,                   // Rappel échéances (nombre de jours à venir)
        notificationMoisConserves: 3,               // Mois de conservation des notifications (nettoyage)
        notificationMaxCount: 200,                  // Nombre max de notifications conservées

        // Alertes (alerte-manager)
        alerteMinRefreshIntervalMs: 5000,           // Minimum entre 2 rafraîchissements alertes (5 s)
        alerteAutoRefreshIntervalMs: 30000,         // Rafraîchissement auto des alertes (30 s)
        alerteMasquerTemporairementMs: 300000,      // Durée masquage temporaire widget (5 min)
        alerteModaleFermetureAutoMs: 20000,         // Fermeture auto modale info/rappel (20 s)

        // Validation (validation-manager, visual-validation)
        validationMinDetectionIntervalMs: 3000,    // Minimum entre 2 détections anomalies (3 s)
        visualValidationMinIntervalMs: 2000,       // Minimum entre 2 validations visuelles (2 s)
        visualValidationMiseAJourPeriodiqueMs: 10000, // Mise à jour périodique validation visuelle (10 s)

        // Stabilité / navigation (page-stability)
        pageStabilityVerrouTimeoutMs: 10000,        // Arrêt vérification showView après (10 s)
        pageStabilityVerrouLiberationMs: 2000,      // Libération verrou après inactivité (2 s)
        pageStabilityPollMs: 100,                   // Intervalle de vérification showView (ms)
        pageStabilityMinViewChangeIntervalMs: 300,  // Intervalle minimum entre changements de vue (ms)

        // Connexion / sécurité (login, security-utils)
        autoLogoutInactivityMs: 1800000,            // Déconnexion automatique après inactivité (30 min)
        autoLogoutWarningMs: 1500000,               // Affichage avertissement avant déconnexion (25 min)
        loginVerrouCheckIntervalMs: 5000,           // Vérification compte verrouillé toutes les (5 s)
        loginLockoutDurationMs: 60000,              // Durée verrouillage compte après échecs (1 min)

        // Données incomplètes / validation juridique
        validationJuridiqueIncompleteDelayMs: 800,  // Délai affichage alerte données incomplètes (ms)
        validationMessageFadeMs: 300,               // Durée animation fade message (ms)

        // Délais liés à l’UX connexion (SPA React /login)
        loginErrorAutoHideMs: 10000,               // Masquage auto du message d’erreur (ms)
        loginShakeResetMs: 500,                     // Réinitialisation animation shake du cadre (ms)
        loginSubmitLockMs: 1000,                    // Verrou anti double soumission (ms)
        loginPreAuthDelayMs: 500,                   // Pause avant authentification (ms)
        loginRedirectAfterSuccessMs: 800,           // Délai avant redirection dashboard après succès (ms)
        loginEmailAutoFillDebounceMs: 300,          // Debounce auto-remplissage mot de passe (ms)
        loginSessionPollIntervalMs: 50,             // Intervalle polling session avant redirection (ms)
        loginSessionPollMaxAttempts: 10,            // Nombre max de tentatives polling session
        loginUnifiedReloadDelayMs: 2000,            // Rechargement après réinit. données (login SPA)
        loginUnifiedHideErrorMs: 2000,              // Masquage erreur à la frappe (champs login SPA)

        // Mise en évidence champ (ex. Paramètres → Gestion des salariés)
        tryHighlightRetrySlowMs: 300,               // Retry highlight après 5e tentative (ms)
        highlightFieldInnerDelayMs: 100,          // Délai avant scroll/surbrillance (ms)
        highlightFieldFocusDelayMs: 600,            // Délai avant focus / ouverture select (ms)
        highlightFieldResetMs: 6000,                // Durée surbrillance avant retour normal (ms)
        navSalariesHighlightMaxAttempts: 15,        // Nombre max de tentatives pour trouver le champ
    };

    function loadStored() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                return { ...DEFAULTS, ...parsed };
            }
        } catch (e) {
            console.warn('⚠️ Erreur lecture délais paramètres:', e);
        }
        return { ...DEFAULTS };
    }

    function saveStored(obj) {
        try {
            const toSave = { ...DEFAULTS, ...obj };
            localStorage.setItem(STORAGE_KEY, JSON.stringify(toSave));
            if (typeof window.onDelaisParametresChanged === 'function') {
                window.onDelaisParametresChanged(toSave);
            }
            return toSave;
        } catch (e) {
            console.warn('⚠️ Erreur sauvegarde délais paramètres:', e);
            return loadStored();
        }
    }

    window.getDelaisParametres = function() {
        return loadStored();
    };

    window.getDelaiParam = function(key, fallback) {
        const p = loadStored();
        const v = p[key];
        return (v !== undefined && v !== null && !isNaN(v)) ? Number(v) : (fallback != null ? fallback : 0);
    };

    window.setDelaisParametres = function(obj) {
        return saveStored(obj);
    };

    window.getDelaisParametresDefaults = function() {
        return { ...DEFAULTS };
    };

    window.resetDelaisParametres = function() {
        localStorage.removeItem(STORAGE_KEY);
        if (typeof window.onDelaisParametresChanged === 'function') {
            window.onDelaisParametresChanged(DEFAULTS);
        }
        return loadStored();
    };

    console.log('✅ Délais et jours (delais-parametres.js) prêt');
})();
