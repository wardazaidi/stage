/**
 * ============================================
 * FIELDS MANAGER - Gestion des champs (Super-admin)
 * Système performant, robuste et sécurisé
 * ============================================
 *
 * - Validation stricte des clés (anti-injection)
 * - Échappement HTML (anti-XSS)
 * - Stockage centralisé via dataManager
 * - Debounce pour sauvegardes
 * - Event delegation
 */
(function() {
    'use strict';

    var VALID_KEY_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
    var VALID_TYPES = ['string', 'number', 'float'];
    var VALID_STATUSES = ['obligatoire', 'recommande', 'optionnel'];
    var SAVE_DEBOUNCE_MS = 300;

    /**
     * Échappe le HTML pour prévenir XSS
     */
    function esc(s) {
        if (s == null) return '';
        var t = String(s);
        return t
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    /**
     * Valide une clé de champ (alphanumerique + underscore)
     */
    function isValidFieldKey(key) {
        return typeof key === 'string' && key.length > 0 && key.length <= 64 && VALID_KEY_REGEX.test(key);
    }

    var MAX_PLACEHOLDER_LEN = 256;
    var MAX_HINT_LEN = 512;

    /**
     * Valide une config de champ personnalisé (id, type, default, placeholder, hint)
     */
    function validateCustomField(key, desc) {
        if (!isValidFieldKey(key)) return { valid: false, reason: 'Clé invalide' };
        var id = typeof desc === 'string' ? desc : (desc && desc.id);
        if (typeof id !== 'string' || id.length === 0 || id.length > 128) return { valid: false, reason: 'ID invalide' };
        if (!/^[a-zA-Z0-9_-]+$/.test(id)) return { valid: false, reason: 'ID contient des caractères non autorisés' };
        if (typeof desc === 'object' && desc.type && VALID_TYPES.indexOf(desc.type) === -1) {
            return { valid: false, reason: 'Type invalide' };
        }
        if (typeof desc === 'object' && desc.placeholder !== undefined && (typeof desc.placeholder !== 'string' || desc.placeholder.length > MAX_PLACEHOLDER_LEN)) {
            return { valid: false, reason: 'Placeholder invalide' };
        }
        if (typeof desc === 'object' && desc.hint !== undefined && (typeof desc.hint !== 'string' || desc.hint.length > MAX_HINT_LEN)) {
            return { valid: false, reason: 'Indication invalide' };
        }
        return { valid: true };
    }

    /**
     * Valide une config de statut (obligatoire/recommande/optionnel)
     */
    function isValidStatus(status) {
        return VALID_STATUSES.indexOf(status) >= 0;
    }

    /**
     * Filtre et valide une config importée (anti-injection)
     */
    function sanitizeConfig(config) {
        if (!config || typeof config !== 'object') return {};
        var out = {};
        Object.keys(config).forEach(function(k) {
            var v = config[k];
            if (isValidFieldKey(k) && isValidStatus(v)) out[k] = v;
        });
        return out;
    }

    /**
     * Debounce helper
     */
    function debounce(fn, ms) {
        var t = null;
        return function() {
            var self = this, args = arguments;
            if (t) clearTimeout(t);
            t = setTimeout(function() {
                t = null;
                fn.apply(self, args);
            }, ms);
        };
    }

    window.FieldsManager = {
        esc: esc,
        isValidFieldKey: isValidFieldKey,
        validateCustomField: validateCustomField,
        isValidStatus: isValidStatus,
        sanitizeConfig: sanitizeConfig,
        debounce: debounce,
        SAVE_DEBOUNCE_MS: SAVE_DEBOUNCE_MS
    };
    console.log('✅ FieldsManager chargé');
})();
