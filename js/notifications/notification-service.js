/**
 * ============================================
 * 🔔 NOTIFICATION SERVICE - API unifiée et performante
 * Toasts, debounce, une seule source de vérité
 * ============================================
 */

(function() {
    'use strict';

    const TOAST_CONTAINER_ID = 'toast-container';
    const TOAST_MAX_VISIBLE = 4;
    const DEBOUNCE_DEFAULT_MS = 400;

    /** Conteneur unique pour tous les toasts */
    let toastContainer = null;

    /** File d'attente pour limiter les toasts visibles */
    const toastQueue = [];
    let activeToasts = 0;

    function ensureToastContainer() {
        if (toastContainer && document.body.contains(toastContainer)) return toastContainer;
        toastContainer = document.getElementById(TOAST_CONTAINER_ID);
        if (!toastContainer) {
            toastContainer = document.createElement('div');
            toastContainer.id = TOAST_CONTAINER_ID;
            toastContainer.className = 'toast-container';
            document.body.appendChild(toastContainer);
        }
        return toastContainer;
    }

    /** Mapping type → classe CSS et icône */
    const TOAST_CONFIG = {
        success: { class: 'toast--success', icon: '✅' },
        error: { class: 'toast--error', icon: '❌' },
        danger: { class: 'toast--error', icon: '❌' },
        warning: { class: 'toast--warning', icon: '⚠️' },
        warn: { class: 'toast--warning', icon: '⚠️' },
        info: { class: 'toast--info', icon: 'ℹ️' },
        echeance: { class: 'toast--info', icon: '📅' },
        anomalie: { class: 'toast--warning', icon: '⚠️' },
        rappel: { class: 'toast--info', icon: '🔔' },
        systeme: { class: 'toast--info', icon: '⚙️' }
    };

    function getToastConfig(type) {
        return TOAST_CONFIG[type] || TOAST_CONFIG.info;
    }

    function escapeHtml(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }

    /**
     * Afficher un toast (API simple : message + type + durée)
     * Si duration non fourni, utilise getDelaisParametres selon le type.
     */
    function showToast(message, type = 'info', duration) {
        if (duration == null || duration === undefined) {
            const delais = typeof window.getDelaisParametres === 'function' ? window.getDelaisParametres() : {};
            const t = (type || 'info').toLowerCase();
            duration = t === 'success' ? (delais.toastDurationSuccessMs ?? 4000)
                : t === 'error' || t === 'danger' ? (delais.toastDurationErrorMs ?? 5000)
                : t === 'warning' || t === 'warn' ? (delais.toastDurationWarningMs ?? 5000)
                : (delais.toastDurationDefaultMs ?? delais.toastDurationInfoMs ?? 4000);
        }
        return showToastOptions({ message, type, duration });
    }

    /**
     * Afficher un toast avec options (titre, message, type, durée, action)
     */
    function showToastOptions(options) {
        const opts = typeof options === 'string' ? { message: options, type: 'info' } : options;
        let { title = '', message = '', type = 'info', duration, actionLabel = null, onAction = null } = opts;
        if (duration == null || duration === undefined) {
            const delais = typeof window.getDelaisParametres === 'function' ? window.getDelaisParametres() : {};
            const t = (type || 'info').toLowerCase();
            duration = t === 'success' ? (delais.toastDurationSuccessMs ?? 4000)
                : t === 'error' || t === 'danger' ? (delais.toastDurationErrorMs ?? 5000)
                : t === 'warning' || t === 'warn' ? (delais.toastDurationWarningMs ?? 5000)
                : (delais.toastDurationDefaultMs ?? delais.toastDurationInfoMs ?? 4000);
        }

        const text = title ? `${title}\n${message}` : (message || '');
        if (!text.trim()) return null;

        const config = getToastConfig(type);
        const container = ensureToastContainer();

        const runShow = () => {
            const el = document.createElement('div');
            el.className = `toast ${config.class}`;
            el.setAttribute('role', 'alert');
            el.setAttribute('aria-live', 'polite');

            const content = document.createElement('div');
            content.className = 'toast__content';
            content.innerHTML = `
                <span class="toast__icon" aria-hidden="true">${config.icon}</span>
                <div class="toast__body">
                    <div class="toast__message">${escapeHtml(text).replace(/\n/g, '<br>')}</div>
                    ${actionLabel && onAction ? `<button type="button" class="toast__action">${escapeHtml(actionLabel)}</button>` : ''}
                </div>
                <button type="button" class="toast__close" aria-label="Fermer">×</button>
            `;

            el.appendChild(content);

            const close = () => {
                el.classList.add('toast--out');
                requestAnimationFrame(() => {
                    setTimeout(() => {
                        if (el.parentNode) el.parentNode.removeChild(el);
                        activeToasts--;
                        if (toastQueue.length > 0) {
                            const next = toastQueue.shift();
                            next();
                        }
                    }, 300);
                });
            };

            const closeBtn = el.querySelector('.toast__close');
            if (closeBtn) closeBtn.addEventListener('click', (e) => { e.stopPropagation(); close(); });

            const actionBtn = el.querySelector('.toast__action');
            if (actionBtn && typeof onAction === 'function') {
                actionBtn.addEventListener('click', (e) => { e.stopPropagation(); onAction(); close(); });
            }

            if (duration > 0) {
                const t = setTimeout(close, duration);
                el._toastTimer = t;
            }

            container.appendChild(el);
            activeToasts++;

            requestAnimationFrame(() => el.classList.add('toast--visible'));
            return el;
        };

        if (activeToasts >= TOAST_MAX_VISIBLE) {
            toastQueue.push(runShow);
        } else {
            runShow();
        }

        return { close: () => {} };
    }

    /**
     * Debounce : exécute fn après un délai sans nouvel appel
     */
    function debounce(fn, ms) {
        let timer = null;
        return function(...args) {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => {
                timer = null;
                fn.apply(this, args);
            }, ms);
        };
    }

    /**
     * requestIdleCallback avec fallback
     */
    function whenIdle(cb) {
        if (typeof requestIdleCallback !== 'undefined') {
            requestIdleCallback(cb, { timeout: 2000 });
        } else {
            setTimeout(cb, 0);
        }
    }

    // API globale
    window.NotificationService = {
        showToast,
        showToastOptions,
        debounce,
        whenIdle,
        TOAST_MAX_VISIBLE,
        DEBOUNCE_DEFAULT_MS
    };

    window.showToast = showToast;
    // showNotification est centralisé dans view-helpers.js (vue Notifications). Ne pas écraser.
    if (typeof window.showNotification !== 'function') {
        window.showNotification = function(message, type, duree) {
            return showToast(message, type, duree);
        };
    }

    console.log('✅ NotificationService prêt');
})();
