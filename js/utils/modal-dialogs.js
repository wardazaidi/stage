/**
 * ============================================
 * MODAL DIALOGS - Fenêtres modales avec bouton Fermer
 * ============================================
 * Remplace alert(), confirm() et prompt() par des modales avec bouton fermer.
 */
(function() {
    'use strict';

    /** Au-dessus du header / loaders (souvent z-index ≤ 10002) — centrage viewport plein écran */
    var MODAL_OVERLAY_Z = '150000';

    function escapeHtml(text) {
        if (text == null) return '';
        const div = document.createElement('div');
        div.textContent = String(text);
        return div.innerHTML;
    }

    function createOverlay(modalId, onBackdropClick) {
        const overlay = document.createElement('div');
        /* Classe dédiée : évite le conflit avec styles.css .modal-overlay { z-index:10000 } */
        overlay.className = 'modal-dialog-overlay finaxis-modal-dialog-overlay';
        overlay.id = modalId;
        overlay.setAttribute('role', 'presentation');
        overlay.style.cssText =
            'position:fixed;inset:0;left:0;top:0;right:0;bottom:0;width:100%;min-height:100vh;min-height:100dvh;' +
            'box-sizing:border-box;margin:0;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) ' +
            'max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));' +
            'background:rgba(0,0,0,0.6);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);' +
            'display:flex;align-items:center;justify-content:center;flex-direction:column;' +
            'z-index:' + MODAL_OVERLAY_Z + ';overflow-y:auto;overflow-x:hidden;';
        overlay.onclick = function(e) {
            if (e.target === overlay) {
                if (typeof onBackdropClick === 'function') onBackdropClick();
                else {
                    const m = document.getElementById(modalId);
                    if (m) m.remove();
                }
            }
        };
        return overlay;
    }

    /**
     * Affiche une modale d'information (équivalent alert) avec bouton Fermer
     * @param {string} message
     * @param {string} [type]
     * @param {string} [title]
     * @param {{ cancelText?: string, onCancel?: function(): void, confirmText?: string }} [options] — ex. Annuler pour revenir en arrière, confirmText pour le bouton principal (défaut: Fermer)
     */
    function showModalAlert(message, type, title, options) {
        options = options && typeof options === 'object' ? options : {};
        type = type || 'info';
        const titles = { error: 'Erreur', success: 'Succès', warning: 'Avertissement', info: 'Information' };
        title = title || titles[type] || 'Information';
        const icons = { error: '❌', success: '✅', warning: '⚠️', info: 'ℹ️' };
        const icon = icons[type] || 'ℹ️';
        const colors = {
            error: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)',
            success: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            warning: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
            info: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)'
        };
        const bgColor = colors[type] || colors.info;
        const modalId = 'modalAlert_' + Date.now();
        const cancelText = options.cancelText;
        const onCancel = typeof options.onCancel === 'function' ? options.onCancel : null;
        const confirmText = options.confirmText || 'Fermer';
        const footerTwo = cancelText && onCancel
            ? `<button type="button" class="btn btn-outline modal-cancel-btn" style="padding:10px 24px;">${escapeHtml(cancelText)}</button>
                    <button type="button" class="btn btn-primary modal-close-btn" style="padding:10px 28px;">${escapeHtml(confirmText)}</button>`
            : `<button type="button" class="btn btn-primary modal-close-btn" style="padding:10px 28px;">${escapeHtml(confirmText)}</button>`;
        const overlay = createOverlay(modalId);
        overlay.innerHTML = `
            <div class="modal" style="max-width:520px;width:100%;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.3);background:#fff;" onclick="event.stopPropagation()">
                <div class="modal-header" style="background:${bgColor};padding:24px;color:white;display:flex;align-items:center;gap:16px;">
                    <span style="font-size:40px;">${icon}</span>
                    <h3 style="margin:0;font-size:20px;font-weight:700;">${escapeHtml(title)}</h3>
                </div>
                <div class="modal-body" style="padding:24px;font-size:15px;line-height:1.6;color:var(--text-primary);white-space:pre-line;max-height:60vh;overflow:auto;">${escapeHtml(message)}</div>
                <div class="modal-footer" style="padding:20px 24px;background:#f8fafc;border-top:1px solid #e5e7eb;display:flex;justify-content:flex-end;gap:12px;flex-wrap:wrap;flex-shrink:0;">
                    ${footerTwo}
                </div>
            </div>
        `;
        const btn = overlay.querySelector('.modal-close-btn');
        btn.onclick = function() {
            const m = document.getElementById(modalId);
            if (m) m.remove();
        };
        const cancelBtn = overlay.querySelector('.modal-cancel-btn');
        if (cancelBtn && onCancel) {
            cancelBtn.onclick = function() {
                try { onCancel(); } catch (_) {}
                const m = document.getElementById(modalId);
                if (m) m.remove();
            };
        }
        document.body.appendChild(overlay);
    }

    /**
     * Affiche une modale de confirmation (équivalent confirm) avec boutons Oui / Non / Fermer
     * @returns {Promise<boolean>} true si Oui, false si Non ou Fermer
     */
    function showModalConfirm(message, title, options) {
        options = options || {};
        title = title || 'Confirmation';
        const modalId = 'modalConfirm_' + Date.now();
        let resolve;
        const prom = new Promise(function(r) { resolve = r; });
        var resolved = false;
        const resolveWith = function(val) {
            if (resolved) return;
            resolved = true;
            const m = document.getElementById(modalId);
            if (m) m.remove();
            resolve(val);
        };
        const yesText = options.yesText || 'Oui';
        const noText = options.noText || 'Non';
        const closeText = options.closeText || 'Fermer';
        const icon = options.icon || '⚠️';
        const headerGradient = options.headerGradient || 'linear-gradient(135deg,#0d9488 0%,#0891b2 100%)';
        const dontAskKey = options.dontAskKey || null;
        const dontAskLabel = options.dontAskLabel || 'Ne plus demander';

        const overlay = createOverlay(modalId, function() { resolveWith(false); });
        const useHtmlBody = options.htmlBody && typeof options.htmlBody === 'string';
        const bodyWhiteSpace = useHtmlBody ? 'normal' : 'pre-line';
        const bodyContent = useHtmlBody ? options.htmlBody : escapeHtml(message);
        const panelMaxW = useHtmlBody ? 'min(640px,calc(100vw - 32px))' : 'min(520px,calc(100vw - 32px))';
        overlay.innerHTML = `
            <div class="modal modal-dialog-panel" style="position:relative;max-width:${panelMaxW};width:100%;flex:0 1 auto;margin:auto;align-self:center;max-height:min(85vh,720px);display:flex;flex-direction:column;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.35);background:#fff;" onclick="event.stopPropagation()">
                <div class="modal-header" style="background:${headerGradient};padding:24px;color:white;display:flex;align-items:center;gap:16px;flex-shrink:0;">
                    <span style="font-size:40px;">${escapeHtml(icon)}</span>
                    <h3 style="margin:0;font-size:20px;font-weight:700;">${escapeHtml(title)}</h3>
                </div>
                <div class="modal-body" style="padding:24px;font-size:15px;line-height:1.6;color:var(--text-primary);white-space:${bodyWhiteSpace};overflow-y:auto;overflow-x:hidden;flex:1 1 auto;min-height:0;">
                    ${bodyContent}
                    ${dontAskKey ? `
                      <label style="margin-top:14px;display:flex;align-items:center;gap:10px;font-size:13px;color:#475569;">
                        <input type="checkbox" class="modal-confirm-dont-ask" />
                        <span>${escapeHtml(dontAskLabel)}</span>
                      </label>
                    ` : ''}
                </div>
                <div class="modal-footer" style="padding:20px 24px;background:#f8fafc;border-top:1px solid #e5e7eb;display:flex;justify-content:flex-end;gap:12px;flex-wrap:wrap;flex-shrink:0;">
                    <button type="button" class="btn btn-primary modal-confirm-yes" style="padding:10px 24px;">${escapeHtml(yesText)}</button>
                    <button type="button" class="btn btn-outline modal-confirm-no" style="padding:10px 24px;">${escapeHtml(noText)}</button>
                    <button type="button" class="btn btn-secondary modal-confirm-close" style="padding:10px 24px;">${escapeHtml(closeText)}</button>
                </div>
            </div>
        `;
        function persistDontAsk() {
            if (!dontAskKey) return;
            try {
                const cb = overlay.querySelector('.modal-confirm-dont-ask');
                if (cb && cb.checked) {
                    localStorage.setItem(dontAskKey, 'true');
                }
            } catch (_) {}
        }
        overlay.querySelector('.modal-confirm-yes').onclick = function() { persistDontAsk(); resolveWith(true); };
        overlay.querySelector('.modal-confirm-no').onclick = function() { persistDontAsk(); resolveWith(false); };
        overlay.querySelector('.modal-confirm-close').onclick = function() { persistDontAsk(); resolveWith(false); };
        document.body.appendChild(overlay);
        return prom;
    }

    /**
     * Affiche une modale de saisie (équivalent prompt) avec champ texte et boutons Valider / Fermer
     * @returns {Promise<string|null>} la valeur saisie ou null si annulé
     */
    function showModalPrompt(message, defaultValue, title) {
        title = title || 'Saisie';
        defaultValue = defaultValue != null ? String(defaultValue) : '';
        const modalId = 'modalPrompt_' + Date.now();
        const overlay = createOverlay(modalId);
        let resolved = false;
        const resolveWith = function(val) {
            if (resolved) return;
            resolved = true;
            const m = document.getElementById(modalId);
            if (m) m.remove();
            resolve(val);
        };
        let resolve;
        const prom = new Promise(function(r) { resolve = r; });
        overlay.innerHTML = `
            <div class="modal modal-dialog-panel" style="position:relative;max-width:min(520px,calc(100vw - 32px));width:100%;flex:0 1 auto;margin:auto;align-self:center;max-height:min(85vh,720px);display:flex;flex-direction:column;border-radius:20px;overflow:hidden;box-shadow:0 20px 60px rgba(0,0,0,0.35);background:#fff;" onclick="event.stopPropagation()">
                <div class="modal-header" style="background:linear-gradient(135deg,#0d9488 0%,#0891b2 100%);padding:24px;color:white;flex-shrink:0;">
                    <h3 style="margin:0;font-size:20px;font-weight:700;">${escapeHtml(title)}</h3>
                </div>
                <div class="modal-body" style="padding:24px;overflow-y:auto;flex:1 1 auto;min-height:0;">
                    <p style="margin:0 0 16px;font-size:15px;line-height:1.6;white-space:pre-line;">${escapeHtml(message)}</p>
                    <input type="text" class="form-input modal-prompt-input" value="${escapeHtml(defaultValue)}" style="width:100%;padding:12px 14px;border:2px solid #e2e8f0;border-radius:10px;font-size:15px;box-sizing:border-box;" />
                </div>
                <div class="modal-footer" style="padding:20px 24px;background:#f8fafc;border-top:1px solid #e5e7eb;display:flex;justify-content:flex-end;gap:12px;flex-shrink:0;">
                    <button type="button" class="btn btn-primary modal-prompt-ok" style="padding:10px 24px;">Valider</button>
                    <button type="button" class="btn btn-secondary modal-prompt-close" style="padding:10px 24px;">Fermer</button>
                </div>
            </div>
        `;
        const input = overlay.querySelector('.modal-prompt-input');
        overlay.querySelector('.modal-prompt-ok').onclick = function() {
            resolveWith(input.value);
        };
        overlay.querySelector('.modal-prompt-close').onclick = function() {
            resolveWith(null);
        };
        input.onkeydown = function(e) {
            if (e.key === 'Enter') resolveWith(input.value);
        };
        document.body.appendChild(overlay);
        setTimeout(function() { input.focus(); }, 100);
        return prom;
    }

    window.showModalAlert = showModalAlert;
    window.showModalConfirm = showModalConfirm;
    window.showModalPrompt = showModalPrompt;
})();
