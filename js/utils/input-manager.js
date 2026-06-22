/**
 * ============================================
 * 📝 INPUT MANAGER - Gestion des champs de saisie
 * ============================================
 *
 * Module central pour lecture/écriture des champs formulaire :
 * - Résolution robuste (id, sélecteur, préfixe view)
 * - Normalisation (trim, number, float, date)
 * - Validation légère (required, pattern, min/max)
 * - Lecture/écriture en lot (getValues / setValues)
 *
 * Usage:
 *   InputManager.getValue('viewRaisonSociale')
 *   InputManager.setValue('viewRaisonSociale', 'Ma Société')
 *   InputManager.getValues({ raisonSociale: 'viewRaisonSociale', siret: 'viewSiret' })
 *   InputManager.setValues({ viewRaisonSociale: 'Ma Société', viewSiret: '12345678901234' })
 *   InputManager.validate(element, { required: true, pattern: /^\d{14}$/ })
 */

(function() {
    'use strict';

    var DEFAULT_OPTIONS = {
        trim: true,
        type: 'string',  // 'string' | 'number' | 'float' | 'date' | 'boolean'
        default: '',
        sanitize: true
    };

    /**
     * Résout un sélecteur en élément DOM.
     * - Chaîne sans . ou # → getElementById
     * - Sinon → querySelector (contexte document ou container)
     */
    function getElement(selector, context) {
        if (!selector || typeof selector !== 'string') return null;
        var doc = (context && context.querySelector) ? context : document;
        var s = selector.trim();
        if (s.indexOf('#') === 0) return doc.getElementById(s.slice(1)) || doc.querySelector(s);
        if (s.indexOf('.') === 0 || s.indexOf('[') === 0) return doc.querySelector(s);
        return doc.getElementById(s) || doc.querySelector(s);
    }

    /**
     * Normalise une valeur selon le type
     */
    function normalize(type, value) {
        if (value === null || value === undefined) return type === 'number' || type === 'float' ? 0 : '';
        if (type === 'string') return String(value).trim();
        if (type === 'number') {
            var n = parseInt(value, 10);
            return isNaN(n) ? 0 : n;
        }
        if (type === 'float') {
            var f = parseFloat(String(value).replace(/\s/g, '').replace(',', '.'));
            return isNaN(f) ? 0 : f;
        }
        if (type === 'date') {
            if (value instanceof Date) return value.toISOString().split('T')[0];
            var str = String(value).trim();
            if (!str) return '';
            var d = new Date(str);
            return isNaN(d.getTime()) ? str : d.toISOString().split('T')[0];
        }
        if (type === 'boolean') return value === true || value === 'true' || value === '1';
        return value;
    }

    /**
     * Lit la valeur d’un champ (input, select, textarea).
     */
    function getValue(selector, options) {
        options = options || {};
        var el = getElement(selector, options.context);
        if (!el) return options.default !== undefined ? options.default : '';
        var raw = (el.value != null ? el.value : el.textContent) || '';
        if (options.trim !== false && typeof raw === 'string') raw = raw.trim();
        var type = options.type || 'string';
        return normalize(type, raw);
    }

    /**
     * Écrit une valeur dans un champ de manière sûre.
     */
    function setValue(selector, value, options) {
        options = options || {};
        var el = getElement(selector, options.context);
        if (!el) return false;
        if (value === null || value === undefined && options.default !== undefined) value = options.default;
        var type = options.type || 'string';
        var normalized = normalize(type, value);
        if (el.type === 'number' || el.type === 'range') {
            el.value = normalized === '' ? '' : Number(normalized);
        } else if (el.type === 'checkbox' || el.type === 'radio') {
            el.checked = !!normalized;
        } else {
            el.value = normalized === null || normalized === undefined ? '' : String(normalized);
        }
        return true;
    }

    /**
     * Lecture en lot : map { clé: selector } → { clé: value }.
     */
    function getValues(selectorMap, options) {
        var out = {};
        for (var key in selectorMap) if (selectorMap.hasOwnProperty(key)) {
            out[key] = getValue(selectorMap[key], options);
        }
        return out;
    }

    /**
     * Écriture en lot : map { selector: value } ou { id: value }.
     * Si options.idPrefix est défini (ex: 'view'), les clés sans préfixe sont préfixées (raisonSociale → viewRaisonSociale).
     */
    function setValues(valueMap, options) {
        options = options || {};
        var prefix = options.idPrefix || '';
        var count = 0;
        for (var key in valueMap) if (valueMap.hasOwnProperty(key)) {
            var selector = (prefix && key.indexOf(prefix) !== 0) ? (prefix + key.charAt(0).toUpperCase() + key.slice(1)) : key;
            if (setValue(selector, valueMap[key], options)) count++;
        }
        return count;
    }

    /**
     * Validation simple d’un élément.
     * rules: { required?, pattern?, min?, max?, minLength?, maxLength? }
     * Retourne { valid: boolean, message?: string }
     */
    function validate(element, rules) {
        if (!element) return { valid: false, message: 'Champ introuvable' };
        rules = rules || {};
        var value = (element.value != null ? element.value : element.textContent) || '';
        var str = String(value).trim();

        if (rules.required && !str) {
            return { valid: false, message: 'Champ obligatoire' };
        }
        if (!str && !rules.required) return { valid: true };

        if (rules.pattern && !rules.pattern.test(str)) {
            return { valid: false, message: rules.messagePattern || 'Format invalide' };
        }
        if (rules.minLength != null && str.length < rules.minLength) {
            return { valid: false, message: 'Min. ' + rules.minLength + ' caractères' };
        }
        if (rules.maxLength != null && str.length > rules.maxLength) {
            return { valid: false, message: 'Max. ' + rules.maxLength + ' caractères' };
        }
        var num = parseFloat(str.replace(/\s/g, '').replace(',', '.'));
        if (!isNaN(num)) {
            if (rules.min != null && num < rules.min) return { valid: false, message: 'Min. ' + rules.min };
            if (rules.max != null && num > rules.max) return { valid: false, message: 'Max. ' + rules.max };
        }
        return { valid: true };
    }

    /**
     * Applique l’état visuel d’erreur/validité sur un champ (aria + classe).
     */
    function setValidityState(element, valid, message) {
        if (!element) return;
        element.setAttribute('aria-invalid', valid ? 'false' : 'true');
        element.setAttribute('aria-describedby', message ? (element.id + '-error') : '');
        element.classList.remove('input-error', 'input-valid');
        element.classList.add(valid ? 'input-valid' : 'input-error');
        var errEl = document.getElementById(element.id + '-error');
        if (errEl) errEl.textContent = message || '';
    }

    /**
     * Debounce : exécute fn après delay ms sans nouvel appel.
     */
    function debounce(fn, delay) {
        var t = null;
        return function() {
            var self = this, args = arguments;
            if (t) clearTimeout(t);
            t = setTimeout(function() { fn.apply(self, args); }, delay);
        };
    }

    /**
     * Attache la validation au blur sur les champs d’un conteneur.
     */
    function bindValidation(container, fieldRules) {
        container = typeof container === 'string' ? document.querySelector(container) : container;
        if (!container || !fieldRules) return;
        container.addEventListener('blur', function(e) {
            var el = e.target;
            var id = el.id || el.name;
            var rules = fieldRules[id] || fieldRules[el.name];
            if (!rules) return;
            var result = validate(el, rules);
            setValidityState(el, result.valid, result.message);
        }, true);
    }

    window.InputManager = {
        getElement: getElement,
        getValue: getValue,
        setValue: setValue,
        getValues: getValues,
        setValues: setValues,
        normalize: normalize,
        validate: validate,
        setValidityState: setValidityState,
        debounce: debounce,
        bindValidation: bindValidation
    };

    if (typeof console !== 'undefined') {
        console.log('✅ InputManager – gestion des champs de saisie');
    }
})();
