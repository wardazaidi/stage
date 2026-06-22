/**
 * ============================================
 * 🧩 VIEW HELPERS - Utilitaires partagés pour les vues
 * ============================================
 * Réduit la duplication : échappement HTML, notifications (vue Notifications),
 * cartes "état vide". showNotification et showSuccessToast passent par NotificationManager.
 */
(function() {
    'use strict';

    /**
     * Récupère le NotificationManager (instance ou classe avec createNotification).
     */
    function getNotificationManager() {
        if (typeof window === 'undefined') return null;
        if (window.notificationManager && typeof window.notificationManager.createNotification === 'function') {
            return window.notificationManager;
        }
        if (window.NotificationManager && typeof window.NotificationManager.createNotification === 'function') {
            return window.NotificationManager;
        }
        return null;
    }

    /**
     * Affiche une notification via la vue Notifications (NotificationManager).
     * Plus de toast ni modale : tout est enregistré dans la vue Notifications.
     * Si duree non fournie, utilise getDelaisParametres selon le type.
     * @param {string} message - Texte de la notification
     * @param {string} [type='info'] - 'info' | 'success' | 'warning' | 'error'
     * @param {number} [duree] - Durée ms (si absent, lu depuis Délais & Jours)
     */
    function showNotification(message, type, duree) {
        if (message == null || String(message).trim() === '') return;
        var msg = String(message).trim();
        var t = (type == null ? 'info' : String(type).toLowerCase());
        var priority = 'normal';
        var titleLabel = 'Notification';
        if (t === 'error') {
            priority = 'high';
            titleLabel = 'Erreur';
        } else if (t === 'warning') {
            priority = 'normal';
            titleLabel = 'Attention';
        } else if (t === 'success') {
            titleLabel = 'Succès';
        } else {
            titleLabel = 'Info';
        }
        try {
            var nm = getNotificationManager();
            if (nm && typeof nm.createNotification === 'function') {
                var meta = { noPush: true };
                if (duree != null && !isNaN(duree) && duree >= 0) meta.durationMs = Number(duree);
                nm.createNotification({
                    type: 'systeme',
                    category: 'systeme',
                    priority: priority,
                    title: titleLabel,
                    message: msg,
                    metadata: meta
                });
                return;
            }
        } catch (e) {
            console.warn('showNotification → NotificationManager indisponible:', e);
        }
        try {
            console.log('[' + titleLabel + ']', msg);
        } catch (_) {}
    }

    /**
     * Échappe les caractères HTML pour affichage sécurisé.
     * @param {string} str
     * @returns {string}
     */
    function escapeHtml(str) {
        if (str == null) return '';
        const s = String(str);
        return s
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    /**
     * Enregistre un succès dans le système de notifications (vue Notifications).
     * Ne crée plus de toast visuel direct : tout passe par NotificationManager.
     * @param {string} title - Titre (ex: "Établissements enregistrés !")
     * @param {string} [subtitle] - Sous-titre (ex: "3 établissement(s) sauvegardé(s) avec succès")
     * @param {number} [durationMs] - Conservé pour compatibilité, ignoré (durée gérée par NotificationManager)
     */
    function showSuccessToast(title, subtitle, durationMs) {
        try {
            const nm = (typeof window !== 'undefined' && window.notificationManager)
                ? window.notificationManager
                : (typeof window !== 'undefined' && window.NotificationManager && typeof window.NotificationManager.createNotification === 'function'
                    ? window.NotificationManager
                    : null);
            if (nm && typeof nm.createNotification === 'function') {
                nm.createNotification({
                    type: 'info',
                    category: 'systeme',
                    priority: 'normal',
                    title: title || 'Succès',
                    message: subtitle || '',
                    metadata: {
                        noPush: true
                    }
                });
                return;
            }
        } catch (e) {
            console.warn('showSuccessToast → NotificationManager indisponible:', e);
        }
        // Fallback minimal : plus de toast, simple log console
        if (title || subtitle) {
            try {
                console.log('✅', title || '', subtitle || '');
            } catch (_) {}
        }
    }

    /**
     * Retourne le HTML d'une carte "état vide" (style imports en attente / liste vide).
     * @param {Object} opts - { title, line1, line2?, icon? }
     * @returns {string}
     */
    function getEmptyStateCardHtml(opts) {
        const title = escapeHtml(opts.title || '');
        const line1 = escapeHtml(opts.line1 || 'Aucun élément.');
        const line2 = opts.line2 ? escapeHtml(opts.line2) : '';
        const icon = opts.icon != null ? opts.icon : '⏳';
        return '<div class="view-helpers-empty-card" style="padding: 20px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(217, 119, 6, 0.08) 100%); border-radius: 16px; border: 1px solid rgba(245, 158, 11, 0.25); margin-bottom: 24px;">' +
            '<div style="display: flex; align-items: center; gap: 10px; margin-bottom: 8px;">' +
            '<span style="font-size: 24px;">' + icon + '</span>' +
            '<h4 style="margin: 0; font-size: 16px; font-weight: 600; color: var(--text-primary);">' + title + '</h4></div>' +
            '<p style="margin: 0; font-size: 14px; color: var(--text-secondary);">' + line1 + '</p>' +
            (line2 ? '<p style="margin: 8px 0 0; font-size: 13px; color: var(--text-secondary);">' + line2 + '</p>' : '') +
            '</div>';
    }

    /**
     * Crée et retourne un élément DOM pour une carte état vide (sans innerHTML brut si on préfère le DOM).
     * @param {Object} opts - { title, line1, line2?, icon? }
     * @returns {HTMLElement}
     */
    function createEmptyStateCard(opts) {
        const wrap = document.createElement('div');
        wrap.className = 'view-helpers-empty-card';
        wrap.setAttribute('role', 'status');
        wrap.style.cssText = 'padding: 20px; background: linear-gradient(135deg, rgba(245, 158, 11, 0.08) 0%, rgba(217, 119, 6, 0.08) 100%); border-radius: 16px; border: 1px solid rgba(245, 158, 11, 0.25); margin-bottom: 24px;';
        const icon = opts.icon != null ? opts.icon : '⏳';
        const header = document.createElement('div');
        header.style.cssText = 'display: flex; align-items: center; gap: 10px; margin-bottom: 8px;';
        header.innerHTML = '<span style="font-size: 24px;">' + icon + '</span><h4 style="margin: 0; font-size: 16px; font-weight: 600; color: var(--text-primary);">' + escapeHtml(opts.title || '') + '</h4>';
        wrap.appendChild(header);
        const p1 = document.createElement('p');
        p1.style.cssText = 'margin: 0; font-size: 14px; color: var(--text-secondary);';
        p1.textContent = opts.line1 || 'Aucun élément.';
        wrap.appendChild(p1);
        if (opts.line2) {
            const p2 = document.createElement('p');
            p2.style.cssText = 'margin: 8px 0 0; font-size: 13px; color: var(--text-secondary);';
            p2.textContent = opts.line2;
            wrap.appendChild(p2);
        }
        return wrap;
    }

    /**
     * Tri global des tableaux : clic sur un <th> pour trier les lignes du <tbody>.
     * Désactivation possible via data-no-global-sort sur table/th.
     */
    function initGlobalTableSorting() {
        if (typeof document === 'undefined') return;
        if (document.body && document.body.dataset && document.body.dataset.globalTableSortBound === '1') return;
        if (document.body && document.body.dataset) document.body.dataset.globalTableSortBound = '1';

        var parseSortableValue = function (raw) {
            var txt = String(raw == null ? '' : raw).trim().replace(/\s+/g, ' ');
            if (!txt) return { type: 'text', value: '' };
            // Nombre FR/EN (ex: 1 234,56 ; 1234.56 ; -12)
            var compact = txt.replace(/\s/g, '');
            var normalized = compact.replace(/,/g, '.').replace(/[^0-9.\-]/g, '');
            if (/^-?\d+(\.\d+)?$/.test(normalized)) {
                var n = Number(normalized);
                if (!isNaN(n)) return { type: 'number', value: n };
            }
            // Date
            var t = Date.parse(txt);
            if (!isNaN(t)) return { type: 'date', value: t };
            return { type: 'text', value: txt.toLowerCase() };
        };

        document.addEventListener('click', function (ev) {
            var th = ev.target && ev.target.closest ? ev.target.closest('th') : null;
            if (!th) return;
            if (th.hasAttribute('data-no-global-sort')) return;
            if ((th.getAttribute('onclick') || '').trim()) return; // laisse les tris spécifiques
            var table = th.closest('table');
            if (!table || table.hasAttribute('data-no-global-sort')) return;
            var tbody = table.tBodies && table.tBodies[0];
            if (!tbody) return;

            var thRow = th.parentElement;
            if (!thRow) return;
            var headers = Array.prototype.slice.call(thRow.children || []);
            var colIdx = headers.indexOf(th);
            if (colIdx < 0) return;

            var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
            if (rows.length < 2) return;

            var prevIdx = Number(table.dataset.sortColIdx || '-1');
            var desc = (prevIdx === colIdx) ? (table.dataset.sortDir !== 'desc') : false;
            table.dataset.sortColIdx = String(colIdx);
            table.dataset.sortDir = desc ? 'desc' : 'asc';

            rows.sort(function (ra, rb) {
                var ca = ra.children[colIdx];
                var cb = rb.children[colIdx];
                var va = parseSortableValue(ca ? ca.textContent : '');
                var vb = parseSortableValue(cb ? cb.textContent : '');
                var cmp = 0;
                if (va.type === vb.type && (va.type === 'number' || va.type === 'date')) cmp = va.value - vb.value;
                else cmp = String(va.value).localeCompare(String(vb.value), 'fr', { numeric: true, sensitivity: 'base' });
                return desc ? -cmp : cmp;
            });

            rows.forEach(function (r) { tbody.appendChild(r); });
        }, true);
    }

    // Export global
    window.ViewHelpers = {
        escapeHtml: escapeHtml,
        showNotification: showNotification,
        showSuccessToast: showSuccessToast,
        getEmptyStateCardHtml: getEmptyStateCardHtml,
        createEmptyStateCard: createEmptyStateCard,
        initGlobalTableSorting: initGlobalTableSorting
    };
    window.escapeHtml = escapeHtml;
    window.showNotification = showNotification;
    window.showSuccessToast = showSuccessToast;
    window.initGlobalTableSorting = initGlobalTableSorting;
    initGlobalTableSorting();
})();
