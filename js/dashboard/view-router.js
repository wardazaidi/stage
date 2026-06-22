/**
 * ============================================
 * 🧭 VIEW ROUTER - Registre de vues et dispatcheur config-driven
 * ============================================
 * - Registre centralisé des vues (VIEW_REGISTRY)
 * - Dispatcheur basé sur la config (pas de switch)
 * Pour ajouter une vue : ViewRouter.registerView(name, config)
 */
(function() {
    'use strict';

    /**
     * REGISTRE DES VUES - Objet configuré viewName -> { init, loadScripts?, beforeInit?, afterInit? }
     * - init: nom de la fonction d'initialisation (obligatoire)
     * - loadScripts: nom de la fonction de chargement (ex: 'loadDocumentScripts')
     * - beforeInit: nom de la fonction à appeler avant init
     * - afterInit: { fn: nom, delay?: ms } à appeler après init
     * - custom: si true, le routeur ne gère pas cette vue (fallback dans showView)
     */
    var VIEW_REGISTRY = {
        profile: { init: 'displayProfile', alwaysReinit: true },
        exercices: { init: 'initExercicesView', alwaysReinit: true },
        exerciceActions: { init: 'initExerciceActionsView', alwaysReinit: true },
        exerciceCompletionIncomplete: { init: 'initExerciceCompletionIncompleteView', alwaysReinit: true },
        diagnostic: { init: 'initDiagnosticView' },
        donneesIncompletes: { init: 'initDonneesIncompletesView', alwaysReinit: true },
        dashboardAnalytics: { init: 'initDashboardAnalyticsView', alwaysReinit: true },
        documents: { init: 'initDocumentsView', loadScripts: 'loadDocumentScripts' },
        importExport: { init: 'initImportExportView', loadScripts: 'loadExportScripts' },
        export: { init: 'initImportExportView', loadScripts: 'loadExportScripts' },
        calendrier: { init: 'initCalendrierView', useWindow: true },
        calendrierTaches: { init: 'initCalendrierTachesView', useWindow: true },
        taxesImpots: { init: 'initTaxesImpotsView' },
        historique: { init: 'initHistoriqueView', loadScripts: 'loadHistoryScripts' },
        calculatrice: { init: 'initCalculatriceView' },
        notifications: { init: 'initNotificationsView' },
        comparaison: { init: 'initComparaisonView', loadScripts: 'loadComparisonScripts' },
        gestionDonneesExercices: { init: 'initGestionDonneesExercicesView', loadScripts: 'loadComparisonScripts', alwaysReinit: true },
        connexionsHistorique: { init: 'initConnexionsHistoriqueView', alwaysReinit: true, useWindow: true },
        sauvegarde: { init: 'initSauvegardeView', loadScripts: 'loadBackupScripts' },
        importExcel: { init: 'initImportExportView', loadScripts: 'loadExportScripts' },
        importsEnAttente: { init: 'initImportExportView' },
        documentsGen: { init: 'initDocumentsGenView', loadScripts: 'loadDocumentScripts' },
        workflow: { init: 'initWorkflowView', loadScripts: 'loadWorkflowScripts' },
        parametres: { init: 'initParametresView', beforeInit: 'reloadCurrentAdminForParametres' },
        delaisParametres: { init: 'initDelaisParametresView' },
        administration: { init: 'initAdministrationViewRoute', alwaysReinit: true },
        gestionComptes: { init: 'initGestionComptesViewRoute', alwaysReinit: true },
        historiqueModifications: { init: 'initHistoriqueModificationsViewRoute', alwaysReinit: true },
        gestionCommerciale: { init: 'initGestionCommercialeViewRoute', loadScripts: 'loadGestionCommercialeScripts', alwaysReinit: true },
        juridique: { init: 'initJuridiqueView' },
        associes: { init: 'initAssociesView' },
        social: { init: 'initSocialView' },
        fiscal: { init: 'initFiscalView' },
        vehicules: { init: 'initVehiculesView' },
        fraisKilometriques: { init: 'initFraisKilometriquesView', useWindow: true },
        etablissements: { init: 'initDossierTiersView' },
        liensEtablissements: { init: 'initLiensEtablissementsView', alwaysReinit: true },
        lierEtablissementSociete: { init: 'initLierEtablissementSocieteView', alwaysReinit: true },
        participations: { init: 'initDossierTiersView' },
        filiales: { init: 'initDossierTiersView' },
        customTitles: { init: 'initCustomTitlesView' },
        fieldsConfiguration: { init: 'initGestionChampsView' },
        gestionChamps: { init: 'initGestionChampsView' },
        about: { init: 'initAboutView' },
        utilisateursMaSociete: { init: 'initUtilisateursMaSocieteView' },
        maSocieteModules: { init: 'initMaSocieteModulesView' }
    };

    var handlers = null;
    var scriptLoadState = Object.create(null);

    /**
     * Enregistre les handlers (fonctions d'init). À appeler au chargement du dashboard.
     * @param {Object} h - Objet { functionName: function }
     */
    function setHandlers(h) {
        handlers = h;
    }

    /**
     * Indique si une vue est gérée par le routeur (false = custom dans showView)
     */
    function isHandledByRouter(viewName) {
        return VIEW_REGISTRY.hasOwnProperty(viewName) && !VIEW_REGISTRY[viewName].custom;
    }

    /**
     * Charge une fois un pack de scripts référencé par config.loadScripts.
     * - Déduplique les appels concurrents
     * - Mémorise le succès pour éviter les rechargements
     * - Autorise une nouvelle tentative après échec
     */
    function ensureScriptsLoaded(config, viewName) {
        var loaderKey = config && config.loadScripts;
        if (!loaderKey) return Promise.resolve(true);

        var loadFn = typeof window[loaderKey] === 'function' ? window[loaderKey] : null;
        if (!loadFn) {
            console.warn('⚠️ ViewRouter: load function not found for', viewName, '(' + loaderKey + ')');
            return Promise.resolve(false);
        }

        var state = scriptLoadState[loaderKey];
        if (state && state.status === 'loaded') return Promise.resolve(true);
        if (state && state.status === 'loading' && state.promise) return state.promise;

        var promise = Promise.resolve()
            .then(function() { return loadFn(); })
            .then(function() {
                scriptLoadState[loaderKey] = { status: 'loaded', promise: null, loadedAt: Date.now() };
                return true;
            })
            .catch(function(err) {
                scriptLoadState[loaderKey] = { status: 'failed', promise: null, errorAt: Date.now(), error: err };
                throw err;
            });

        scriptLoadState[loaderKey] = { status: 'loading', promise: promise, startedAt: Date.now() };
        return promise;
    }

    /**
     * Dispatcheur : exécute l'initialisation de la vue selon le registre.
     * @param {string} viewName - Nom de la vue
     * @returns {Promise<boolean>} - true si la vue a été initialisée
     */
    function executeViewInit(viewName) {
        var config = VIEW_REGISTRY[viewName];
        if (!config || !handlers) return Promise.resolve(false);
        if (config._initialized && !config.alwaysReinit) return Promise.resolve(true);

        var initKey = config.init;
        var initFn = config.useWindow && typeof window[initKey] === 'function'
            ? window[initKey]
            : (handlers[initKey] || (typeof window[initKey] === 'function' ? window[initKey] : null));
        if (!initFn || typeof initFn !== 'function') {
            console.warn('⚠️ ViewRouter: init function not found:', initKey);
            return Promise.resolve(false);
        }

        function runInit() {
            if (config.beforeInit && handlers && typeof handlers[config.beforeInit] === 'function') {
                handlers[config.beforeInit]();
            }
            initFn();
            config._initialized = true;
            if (config.afterInit) {
                var aft = config.afterInit;
                var delay = aft.delay || 0;
                var fn = handlers && handlers[aft.fn] ? handlers[aft.fn] : (typeof window[aft.fn] === 'function' ? window[aft.fn] : null);
                if (fn && typeof fn === 'function') {
                    setTimeout(fn, delay);
                }
            }
        }

        if (config.loadScripts) {
            return ensureScriptsLoaded(config, viewName)
                .then(runInit)
                .catch(function(err) {
                    console.error('❌ Erreur chargement scripts pour', viewName, err);
                    runInit();
                });
        }
        runInit();
        return Promise.resolve(true);
    }

    /**
     * Enregistre une nouvelle vue dynamiquement (évolution).
     */
    function registerView(viewName, config) {
        VIEW_REGISTRY[viewName] = config;
    }

    function getRegistry() {
        return Object.assign({}, VIEW_REGISTRY);
    }

    function prefetchView(viewName) {
        var config = VIEW_REGISTRY[viewName];
        if (!config) return Promise.resolve(false);
        return ensureScriptsLoaded(config, viewName).catch(function() { return false; });
    }

    window.ViewRouter = {
        setHandlers: setHandlers,
        executeViewInit: executeViewInit,
        isHandledByRouter: isHandledByRouter,
        registerView: registerView,
        getRegistry: getRegistry,
        prefetchView: prefetchView,
        getConfig: function(name) { return VIEW_REGISTRY[name] ? Object.assign({}, VIEW_REGISTRY[name]) : null; }
    };
})();
