/**
 * ============================================
 * SYSTÈME DE LAYOUT UNIFIÉ POUR TOUTES LES VUES
 * Hero + toolbar + zone de contenu + footer optionnel
 * Classes communes : view-hero-system, view-toolbar-system, view-content-{viewId}, view-footer-system
 * ============================================
 */
(function(global) {
    'use strict';

    var VIEWS_NO_SOCIETE_SUFFIX = ['profile', 'utilisateursMaSociete'];

    /** Config par vue : title, icon, desc, toolbar, showFooter (optionnel), heroActions (optionnel) */
    var VIEW_LAYOUT_CONFIG = {
        profile: { title: 'Mon Profil', icon: '👤', desc: 'Votre profil et accès rapide aux modules.', toolbar: ['parametres', 'exercices', 'juridique', 'diagnostic', 'dashboardAnalytics'], heroActions: [{ label: '📥 Exporter', action: 'exportProfileData' }] },
        exercices: { title: 'EXERCICES', icon: '📊', desc: 'Gérez les exercices comptables de votre société.', toolbar: ['juridique', 'social', 'fiscal', 'diagnostic', 'dashboardAnalytics'], heroActions: [{ label: '📥 Exporter', action: 'exportExercicesData' }, { label: '➕ Nouvel exercice', action: 'openExerciceModal' }] },
        exerciceActions: { title: 'Actions sur l\'exercice', icon: '📊', desc: 'Modifier, clôturer, créer un exercice adjacent ou changer l\'exercice actif.', toolbar: ['exercices', 'juridique', 'social', 'fiscal', 'diagnostic'] },
        exerciceCompletionIncomplete: { title: 'L\'exercice n\'est pas complet', icon: '⚠️', desc: 'Exercice suivant ou exercice précédent : complétez l\'exercice actuel à 100 % avant de poursuivre.', toolbar: ['exercices', 'exerciceActions', 'maSocieteModules', 'juridique', 'social', 'fiscal'] },
        diagnostic: { title: "Diagnostic d'intégrité", icon: '⚡', desc: "Analyse complète de la cohérence des données.", toolbar: ['exercices', 'juridique', 'parametres', 'dashboardAnalytics'], heroActions: [{ label: '🔍 Lancer le Diagnostic', action: 'lancerDiagnosticComplet' }] },
        dashboardAnalytics: { title: 'Tableau de bord', icon: '📈', desc: 'Vue d\'ensemble et indicateurs.', toolbar: ['exercices', 'diagnostic', 'parametres'], heroActions: [{ label: '📥 Exporter', action: 'exportDashboardData' }] },
        documents: { title: 'Documents', icon: '📄', desc: 'Gérez et consultez vos documents.', toolbar: ['export', 'parametres', 'diagnostic'] },
        export: { title: 'Export', icon: '📤', desc: 'Exportez vos données (PDF, Excel, etc.).', toolbar: ['documents', 'parametres', 'diagnostic'] },
        calendrier: { title: 'Calendrier', icon: '📅', desc: 'Grille mensuelle et échéances.', toolbar: ['calendrierTaches', 'taxesImpots', 'fiscal', 'parametres'] },
        calendrierTaches: { title: 'Tâches & échéances', icon: '🔔', desc: 'À venir et en retard.', toolbar: ['calendrier', 'taxesImpots', 'fiscal', 'parametres'] },
        taxesImpots: { title: 'Taxes & Impôts', icon: '💰', desc: 'Échéances fiscales, sociales et juridiques.', toolbar: ['calendrier', 'calendrierTaches', 'fiscal', 'parametres'] },
        historique: { title: 'Historique', icon: '🕐', desc: 'Historique des actions et modifications.', toolbar: ['documents', 'parametres'] },
        calculatrice: { title: 'Calculatrice fiscale', icon: '🧮', desc: 'Outils de calcul fiscal.', toolbar: ['fiscal', 'taxesImpots', 'parametres'] },
        notifications: { title: 'Notifications', icon: '🔔', desc: 'Alertes et notifications.', toolbar: ['parametres', 'diagnostic'] },
        comparaison: { title: 'Comparaison d\'exercices', icon: '🔄', desc: 'Comparez les données entre exercices.', toolbar: ['exercices', 'diagnostic', 'dashboardAnalytics'] },
        sauvegarde: { title: 'Sauvegarde', icon: '💾', desc: 'Sauvegardez et restaurez vos données.', toolbar: ['parametres', 'diagnostic'] },
        importExcel: { title: 'Import Excel', icon: '📥', desc: 'Importez des données depuis Excel.', toolbar: ['importsEnAttente', 'parametres', 'diagnostic'] },
        importsEnAttente: { title: 'Imports en attente', icon: '⏳', desc: 'Confirmez ou supprimez les données importées.', toolbar: ['importExcel', 'parametres', 'diagnostic'] },
        documentsGen: { title: 'Génération de documents', icon: '📑', desc: 'Générez des documents types.', toolbar: ['documents', 'export', 'parametres'] },
        workflow: { title: 'Workflow', icon: '📋', desc: 'Gestion des workflows.', toolbar: ['parametres', 'diagnostic'] },
        parametres: { title: 'Paramètres', icon: '⚙️', desc: 'Configurez l\'application et votre société.', toolbar: ['delaisParametres', 'juridique', 'exercices', 'diagnostic', 'dashboardAnalytics'], heroActions: [{ label: '📥 Exporter', action: 'exportParametresData' }] },
        delaisParametres: { title: 'Délais & Jours', icon: '⏱️', desc: 'Paramétrage des délais et jours.', toolbar: ['parametres', 'juridique', 'exercices'] },
        juridique: { title: 'Juridique', icon: '⚖️', desc: 'Informations légales et administratives.', toolbar: ['associes', 'social', 'fiscal', 'exercices', 'diagnostic'] },
        associes: { title: 'Associés', icon: '👥', desc: 'Associés et mandataires.', toolbar: ['parametres', 'juridique', 'social', 'fiscal', 'etablissements', 'participations', 'filiales'] },
        social: { title: 'Informations Sociales', icon: '👷', desc: 'Données sociales, conventions collectives et effectifs.', toolbar: ['parametres', 'juridique', 'associes', 'vehicules'], heroActions: [{ label: '📥 Exporter', action: 'exportSocialData' }] },
        fiscal: { title: 'Informations Fiscales', icon: '💰', desc: 'Régimes TVA, impôts et options fiscales.', toolbar: ['parametres', 'juridique', 'associes', 'social', 'taxesImpots'], heroActions: [{ label: '📥 Exporter', action: 'exportFiscalData' }] },
        vehicules: { title: 'Véhicules', icon: '🚗', desc: 'Gestion des véhicules.', toolbar: ['associes', 'fraisKilometriques', 'social', 'fiscal'], heroActions: [{ label: '📥 Exporter', action: 'exportVehiculesData' }] },
        fraisKilometriques: { title: 'Frais kilométriques', icon: '🛣️', desc: 'Barème et frais km.', toolbar: ['vehicules', 'fiscal'] },
        etablissements: { title: 'Établissements', icon: '🏢', desc: 'Fiches établissements.', toolbar: ['parametres', 'juridique', 'associes', 'participations', 'filiales'] },
        liensEtablissements: { title: 'Liens des sociétés', icon: '🔗', desc: 'Réseau sociétés : colonne Liens SIRET (secondaires internes → siège auto), filtres, Entre fiches, lot.', toolbar: ['etablissements', 'juridique', 'participations'] },
        lierEtablissementSociete: { title: 'Lier à une société existante', icon: '🔗', desc: 'Recherche et sélection de SIRET.', toolbar: ['liensEtablissements', 'etablissements', 'juridique'] },
        participations: { title: 'Participations', icon: '🤝', desc: 'Participations hors filiales.', toolbar: ['parametres', 'juridique', 'associes', 'etablissements', 'filiales'] },
        filiales: { title: 'Filiales', icon: '🏛️', desc: 'Fiches dont le rôle indique une filiale.', toolbar: ['parametres', 'juridique', 'associes', 'etablissements', 'participations'] },
        customTitles: { title: 'Titres personnalisés', icon: '✏️', desc: 'Personnalisez les libellés des vues.', toolbar: ['parametres', 'fieldsConfiguration'] },
        fieldsConfiguration: { title: 'Configuration des champs', icon: '📋', desc: 'Configuration des champs par section.', toolbar: ['parametres', 'customTitles', 'gestionChamps'] },
        gestionChamps: { title: 'Gestion des champs', icon: '📝', desc: 'Gérez les champs disponibles.', toolbar: ['maSocieteModules', 'fieldsConfiguration'] },
        about: { title: 'À propos', icon: 'ℹ️', desc: 'Informations sur l\'application.', toolbar: ['parametres', 'diagnostic'] },
        utilisateursMaSociete: { title: 'Utilisateurs Ma Société', icon: '👥', desc: 'Gérez les utilisateurs de votre société.', toolbar: ['administration', 'parametres'] },
        maSocieteModules: { title: 'Modules', icon: '🧩', desc: 'Modules et options pour la société affichée', toolbar: ['parametres'] },
        administration: { title: 'Administration', icon: '🔧', desc: 'Administration et utilisateurs.', toolbar: ['profile', 'utilisateursMaSociete', 'parametres', 'diagnostic'] },
        gestionCommerciale: { title: 'Gestion commerciale', icon: '📊', desc: 'Module gestion commerciale.', toolbar: ['parametres', 'diagnostic'] }
    };

    /** Libellés des vues pour la toolbar (court) */
    var VIEW_LABELS = {
        profile: 'Profil', parametres: 'Paramètres', exercices: 'EXERCICES', exerciceActions: 'Actions', exerciceCompletionIncomplete: 'Incomplet', juridique: 'Juridique', diagnostic: 'Diagnostic',
        dashboardAnalytics: 'Tableau de bord', documents: 'Documents', export: 'Export',
        calendrier: 'Calendrier', calendrierTaches: 'Tâches', taxesImpots: 'Taxes', historique: 'Historique', calculatrice: 'Calculatrice',
        notifications: 'Notifications', comparaison: 'Comparaison', sauvegarde: 'Sauvegarde', importExcel: 'Import Excel',
        importsEnAttente: 'Imports', documentsGen: 'Gén. docs', workflow: 'Workflow', delaisParametres: 'Délais',
        associes: 'Associés', social: 'Social', fiscal: 'Fiscal', vehicules: 'Véhicules',
        fraisKilometriques: 'Frais km', etablissements: 'Établissements', liensEtablissements: 'Liens sociétés', lierEtablissementSociete: 'Lier SIRET', participations: 'Participations', filiales: 'Filiales',
        customTitles: 'Titres', fieldsConfiguration: 'Config champs', gestionChamps: 'Champs', about: 'À propos',
        utilisateursMaSociete: 'Utilisateurs',
        maSocieteModules: 'Modules', administration: 'Admin', gestionCommerciale: 'Commercial'
    };

    /**
     * Retourne le HTML du footer unifié (optionnel).
     * @returns {string} HTML
     */
    function getViewFooterHTML() {
        return (
            '<div class="view-footer view-footer-system">' +
                '<div class="view-footer-links">' +
                    '<a href="#" class="view-footer-link" data-view="parametres">Paramètres</a>' +
                    '<span class="view-footer-sep">·</span>' +
                    '<a href="#" class="view-footer-link" data-view="about">À propos</a>' +
                '</div>' +
            '</div>'
        );
    }

    /**
     * Retourne le HTML du layout (hero + toolbar + contenu + footer optionnel) pour une vue.
     * Classes unifiées : view-hero-system, view-toolbar-system, view-footer-system.
     * @param {string} viewId - Identifiant de la vue
     * @param {Object} [options] - Options { showFooter: boolean }
     * @returns {string} HTML
     */
    function getViewLayoutHTML(viewId, options) {
        var c = VIEW_LAYOUT_CONFIG[viewId];
        if (!c) return '';

        var title = (c.title || viewId).replace(/</g, '&lt;').replace(/>/g, '&gt;');
        var desc = (c.desc || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        var icon = c.icon || '📄';
        var toolbar = c.toolbar || [];
        var heroActions = c.heroActions || [];
        var globalHeroActions = [];
        var isHubShell = false;
        try {
            isHubShell = typeof document !== 'undefined' && document.documentElement
                && document.documentElement.classList.contains('hub-shell');
        } catch (_) {}
        if (viewId !== 'maSocieteModules' && !isHubShell) {
            globalHeroActions.push({ label: '← Modules', view: 'maSocieteModules' });
        }
        heroActions = globalHeroActions.concat(heroActions);

        var toolbarLinks = toolbar.map(function(v) {
            var label = (VIEW_LABELS[v] || v).replace(/</g, '&lt;').replace(/>/g, '&gt;');
            return '<a href="#" class="view-toolbar-link" data-view="' + v + '">' + label + '</a>';
        }).join('');

        var heroActionsHTML = heroActions.length ? heroActions.map(function(a) {
            var label = (a.label || a.view || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
            var view = a.view || '';
            var action = a.action || '';
            var attrs = (view ? ' data-view="' + view + '"' : '') + (action ? ' data-action="' + action + '"' : '');
            return '<a href="#" class="view-hero-action view-toolbar-link"' + attrs + '>' + label + '</a>';
        }).join('') : '';

        var societeSuffix = '';
        if (VIEWS_NO_SOCIETE_SUFFIX.indexOf(viewId) === -1) {
            try {
                var nomSociete = (typeof global.getSocieteCouranteDisplayNameForHeader === 'function')
                    ? global.getSocieteCouranteDisplayNameForHeader()
                    : '';
                if (nomSociete) {
                    societeSuffix = ' · ' + String(nomSociete).replace(/</g, '&lt;').replace(/>/g, '&gt;');
                }
            } catch (_) {}
        }

        var heroHTML =
            '<div class="view-hero view-hero-system">' +
                '<div class="view-hero-bg"></div>' +
                '<div class="view-hero-content">' +
                    '<div class="view-hero-icon">' + icon + '</div>' +
                    '<div class="view-hero-text">' +
                        '<h2 class="view-hero-title">' + title + societeSuffix + '</h2>' +
                        (desc ? '<p class="view-hero-desc">' + desc + '</p>' : '') +
                        (heroActionsHTML ? '<div class="view-hero-actions">' + heroActionsHTML + '</div>' : '') +
                    '</div>' +
                '</div>' +
            '</div>';

        var toolbarHTML = toolbarLinks
            ? '<div class="view-toolbar view-toolbar-system"><div class="view-toolbar-links">' + toolbarLinks + '</div></div>'
            : '';

        return heroHTML + toolbarHTML;
    }

    /**
     * Indique si la vue doit afficher le footer (pour usage dans injectViewLayout).
     * @param {string} viewId - Identifiant de la vue
     * @param {Object} [options] - Options passées à injectViewLayout
     * @returns {boolean}
     */
    function shouldShowFooter(viewId, options) {
        var c = VIEW_LAYOUT_CONFIG[viewId];
        if (!c) return false;
        if (options && typeof options.showFooter !== 'undefined') return options.showFooter;
        return c.showFooter !== false;
    }

    /**
     * Injecte le layout dans un conteneur et place le contenu dans la zone dédiée.
     * @param {HTMLElement} container - Élément conteneur de la vue
     * @param {string} viewId - Identifiant de la vue
     * @param {string} contentHTML - HTML du contenu spécifique à la vue
     * @returns {HTMLElement} La div.view-content (référence pour scripts)
     */
    function injectViewLayout(container, viewId, contentHTML, options) {
        if (!container) return null;
        // Supprimer tout en-tête moderne déjà inséré par addModernHeaderToView
        var existingMH = container.querySelector('.modern-view-header');
        if (existingMH) existingMH.remove();
        var layoutHTML = getViewLayoutHTML(viewId, options);
        var contentWrap = '<div class="view-content view-content-' + viewId + '">' + (contentHTML || '') + '</div>';
        container.innerHTML = layoutHTML + contentWrap;

        var contentEl = container.querySelector('.view-content');
        var showViewFn = typeof global.showView === 'function' ? global.showView : (typeof window !== 'undefined' && typeof window.showView === 'function' ? window.showView : null);
        if (showViewFn) {
            container.querySelectorAll('.view-toolbar-link, .view-hero-action, .view-footer-link').forEach(function(a) {
                a.addEventListener('click', function(e) {
                    e.preventDefault();
                    var action = this.getAttribute('data-action');
                    if (action && typeof global[action] === 'function') {
                        global[action]();
                        return;
                    }
                    if (action && typeof window !== 'undefined' && typeof window[action] === 'function') {
                        window[action]();
                        return;
                    }
                    var v = this.getAttribute('data-view');
                    if (v) showViewFn(v);
                });
            });
        }
        return contentEl;
    }

    /**
     * Retourne la config d'une vue (pour personnalisation).
     */
    function getViewConfig(viewId) {
        return VIEW_LAYOUT_CONFIG[viewId] || null;
    }

    /**
     * Met à jour le h2.view-hero-title selon la société courante (getSocieteCouranteDisplayNameForHeader),
     * comme au moment de injectViewLayout — à appeler après changement de société ou si le getter était désynchronisé.
     */
    function refreshHeroSocieteTitleForView(viewId) {
        if (!viewId) return;
        var c = VIEW_LAYOUT_CONFIG[viewId];
        if (!c) return;
        var hubId = typeof global.ViewNavigationHub !== 'undefined' && typeof global.ViewNavigationHub.domContainerId === 'function'
            ? global.ViewNavigationHub.domContainerId(viewId)
            : (viewId + 'View');
        var el = document.getElementById(hubId);
        if (!el) return;
        var ht = el.querySelector('.view-hero-system .view-hero-title') || el.querySelector('.view-hero-title');
        if (!ht) return;
        var base = c.title || viewId;
        if (VIEWS_NO_SOCIETE_SUFFIX.indexOf(viewId) !== -1) {
            ht.textContent = base;
        } else {
            var nom = (typeof global.getSocieteCouranteDisplayNameForHeader === 'function')
                ? global.getSocieteCouranteDisplayNameForHeader()
                : '';
            ht.textContent = nom ? (base + ' · ' + nom) : base;
        }
        var hd = el.querySelector('.view-hero-system .view-hero-desc') || el.querySelector('.view-hero-desc');
        if (hd && c.desc) {
            hd.textContent = c.desc;
        }
    }

    function refreshHeroSocieteTitleForVisibleView() {
        var viewId = '';
        try {
            if (typeof global.getVisibleDashboardViewName === 'function') {
                viewId = String(global.getVisibleDashboardViewName() || '').trim();
            }
            if (!viewId) {
                var visible = document.querySelector('.main-content > .view-container:not(.hidden)');
                if (visible && visible.id) {
                    var id = String(visible.id);
                    viewId = id.endsWith('View') ? id.slice(0, -4) : id;
                }
            }
        } catch (_) {}
        if (viewId) refreshHeroSocieteTitleForView(viewId);
    }

    /**
     * Liens de navigation dans le corps de la page : mêmes cibles que la toolbar du hero (VIEW_LAYOUT_CONFIG).
     * Les clics sont gérés par délégation dans le dashboard (classe .view-context-nav-link).
     */
    function getContextNavigationHTML(viewId) {
        var c = VIEW_LAYOUT_CONFIG[viewId];
        if (!c || !c.toolbar || !c.toolbar.length) return '';
        var links = c.toolbar.map(function(v) {
            var label = (VIEW_LABELS[v] || v).replace(/</g, '&lt;').replace(/>/g, '&gt;');
            var id = String(v).replace(/"/g, '&quot;');
            return '<a href="#" class="view-context-nav-link" data-view="' + id + '">' + label + '</a>';
        }).join('<span class="view-context-nav-sep" aria-hidden="true">·</span>');
        return '<nav class="view-context-navigation" aria-label="Navigation contextuelle">' +
            '<div class="view-context-navigation-inner">' + links + '</div></nav>';
    }

    global.ViewLayout = {
        getViewLayoutHTML: getViewLayoutHTML,
        getViewFooterHTML: getViewFooterHTML,
        shouldShowFooter: shouldShowFooter,
        injectViewLayout: injectViewLayout,
        getViewConfig: getViewConfig,
        getContextNavigationHTML: getContextNavigationHTML,
        refreshHeroSocieteTitleForView: refreshHeroSocieteTitleForView,
        refreshHeroSocieteTitleForVisibleView: refreshHeroSocieteTitleForVisibleView,
        VIEW_LAYOUT_CONFIG: VIEW_LAYOUT_CONFIG,
        VIEW_LABELS: VIEW_LABELS
    };
})(typeof window !== 'undefined' ? window : this);
