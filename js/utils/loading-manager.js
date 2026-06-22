/**
 * ============================================
 * ⏳ LOADING MANAGER - Gestion centralisée du chargement
 * ============================================
 *
 * - Affiche/masque l'indicateur global (barre + optionnel label)
 * - Timeout automatique pour éviter un loader bloqué
 * - Compteur d'ouvertures pour éviter de masquer trop tôt
 * - Optionnel : label contextuel ("Chargement Documents...")
 */
(function() {
    'use strict';

    var LOADER_ID = 'globalLoader';
    var LOADER_BAR_ID = 'globalLoaderBar';
    var LOADER_LABEL_ID = 'globalLoaderLabel';
    var DEFAULT_TIMEOUT_MS = 15000;
    var openCount = 0;
    var timeoutId = null;
    var currentLabel = null;

    function getLoader() {
        return document.getElementById(LOADER_ID);
    }

    function getLoaderBar() {
        return document.getElementById(LOADER_BAR_ID);
    }

    function getOrCreateLabelEl() {
        var loader = getLoader();
        if (!loader) return null;
        var label = document.getElementById(LOADER_LABEL_ID);
        if (!label) {
            label = document.createElement('div');
            label.id = LOADER_LABEL_ID;
            label.setAttribute('aria-live', 'polite');
            label.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);margin-top:6px;padding:6px 14px;font-size:12px;color:var(--text-secondary,#64748b);background:rgba(255,255,255,0.97);box-shadow:0 2px 8px rgba(0,0,0,0.08);border-radius:8px;text-align:center;z-index:10000;white-space:nowrap;';
            if (loader.parentNode) loader.parentNode.appendChild(label);
        }
        return label;
    }

    /**
     * Affiche le loader global.
     * @param {Object} [opts] - Options
     * @param {string} [opts.label] - Texte affiché sous la barre (ex: "Chargement Documents...")
     * @param {number} [opts.timeoutMs] - Masquer automatiquement après ce délai (défaut: 15000)
     * @returns {function} Fonction à appeler pour masquer (hide).
     */
    function show(opts) {
        opts = opts || {};
        var label = opts.label;
        var timeoutMs = typeof opts.timeoutMs === 'number' ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;

        openCount++;
        currentLabel = label || null;

        var loader = getLoader();
        var bar = getLoaderBar();
        if (loader) {
            loader.style.display = 'block';
            if (bar) bar.style.display = 'block';
        }

        var labelEl = getOrCreateLabelEl();
        if (labelEl) {
            labelEl.textContent = label || '';
            labelEl.style.display = label ? 'block' : 'none';
        }

        if (timeoutId) clearTimeout(timeoutId);
        timeoutId = setTimeout(function() {
            timeoutId = null;
            if (openCount > 0) {
                console.warn('⏳ LoadingManager: timeout, masquage automatique du loader');
                hide();
            }
        }, timeoutMs);

        return hide;

        function hide() {
            if (openCount > 0) openCount--;
            if (openCount > 0) return;
            if (timeoutId) {
                clearTimeout(timeoutId);
                timeoutId = null;
            }
            loader = getLoader();
            bar = getLoaderBar();
            labelEl = document.getElementById(LOADER_LABEL_ID);
            if (loader) loader.style.display = 'none';
            if (bar) bar.style.display = '';
            if (labelEl) {
                labelEl.textContent = '';
                labelEl.style.display = 'none';
            }
            currentLabel = null;
        }
    }

    /**
     * Masque le loader (décrémente le compteur et masque si 0).
     */
    function hide() {
        if (openCount > 0) openCount--;
        if (openCount < 0) openCount = 0;
        if (openCount > 0) return;
        if (timeoutId) {
            clearTimeout(timeoutId);
            timeoutId = null;
        }
        var loader = getLoader();
        var bar = getLoaderBar();
        var labelEl = document.getElementById(LOADER_LABEL_ID);
        if (loader) loader.style.display = 'none';
        if (bar) bar.style.display = '';
        if (labelEl) {
            labelEl.textContent = '';
            labelEl.style.display = 'none';
        }
        currentLabel = null;
    }

    /**
     * Retourne true si le loader est actuellement affiché.
     */
    function isVisible() {
        var loader = getLoader();
        return !!(loader && loader.style.display !== 'none');
    }

    /**
     * Exécute une promesse en affichant le loader pendant l'attente.
     * @param {Promise} promise
     * @param {Object} [opts] - Options pour show()
     * @returns {Promise} Résolution/rejet de la promesse
     */
    function whileLoading(promise, opts) {
        var hideFn = show(opts);
        return promise.finally(hideFn);
    }

    window.LoadingManager = {
        show: show,
        hide: hide,
        isVisible: isVisible,
        whileLoading: whileLoading
    };
})();
