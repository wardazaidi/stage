(function () {
    'use strict';

    var actionLabels = {
        creation: 'Création',
        modification: 'Modification',
        suppression: 'Suppression',
        cloture: 'Clôture',
        modification_role: 'Changement de rôle',
        ajout_societe: 'Ajout société',
        retrait_societe: 'Retrait société',
        login: 'Connexion',
        logout: 'Déconnexion',
        switch_societe: 'Changement société',
        switch_exercice: 'Changement exercice',
        view_open: 'Ouverture de vue'
    };
    var entityLabels = {
        ADMINISTRATEUR: 'Compte',
        SOCIETE: 'Société',
        EXERCICE: 'Exercice',
        ASSOCIE: 'Associé',
        SESSION: 'Session',
        CONNEXION: 'Contexte',
        ACCES: 'Accès'
    };
    var state = {
        page: 1,
        pageSize: 50,
        sortDesc: true,
        sortKey: 'date'
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function getAdmins() {
        return (typeof dataManager !== 'undefined' && typeof dataManager.getAllAdministrateurs === 'function')
            ? dataManager.getAllAdministrateurs()
            : [];
    }

    function getAdminLabel(adminId, admins) {
        if (!adminId) return '—';
        var a = (admins || []).find(function (x) { return x.id === adminId; });
        return a ? (a.dirigeant && a.dirigeant.getNomComplet ? a.dirigeant.getNomComplet() : a.username || adminId) : adminId;
    }

    function buildDetail(e) {
        var detail = '';
        if (e && e.nouvelle_valeur && typeof e.nouvelle_valeur === 'object') {
            if (e.nouvelle_valeur.username) detail = e.nouvelle_valeur.username;
            else if (e.nouvelle_valeur.viewName) detail = e.nouvelle_valeur.viewName;
            else if (e.nouvelle_valeur.codeExercice) detail = e.nouvelle_valeur.codeExercice;
            else if (e.nouvelle_valeur.societeCodeInterne) detail = e.nouvelle_valeur.societeCodeInterne;
            else if (e.nouvelle_valeur.codeInterne) detail = e.nouvelle_valeur.codeInterne;
            else detail = JSON.stringify(e.nouvelle_valeur);
        } else if (e && e.nouvelle_valeur) {
            detail = String(e.nouvelle_valeur);
        }
        if (e && e.ancienne_valeur && typeof e.ancienne_valeur === 'object' && e.ancienne_valeur.role) {
            detail = (e.ancienne_valeur.role || '') + ' → ' + (e.nouvelle_valeur && e.nouvelle_valeur.role ? e.nouvelle_valeur.role : '');
        }
        return detail;
    }

    function getFilters() {
        return {
            search: ((document.getElementById('auditSearchInput') || {}).value || '').trim().toLowerCase(),
            par: ((document.getElementById('auditParFilter') || {}).value || ''),
            entity: ((document.getElementById('auditEntityFilter') || {}).value || ''),
            action: ((document.getElementById('auditActionFilter') || {}).value || ''),
            dateStart: ((document.getElementById('auditDateStart') || {}).value || ''),
            dateEnd: ((document.getElementById('auditDateEnd') || {}).value || '')
        };
    }

    function matchesDateRange(e, start, end) {
        if (!start && !end) return true;
        var d = e && e.date ? new Date(e.date) : null;
        if (!d || isNaN(d.getTime())) return false;
        if (start) {
            var ds = new Date(start + 'T00:00:00');
            if (d < ds) return false;
        }
        if (end) {
            var de = new Date(end + 'T23:59:59');
            if (d > de) return false;
        }
        return true;
    }

    function filterEvents(events, admins, filters) {
        return events.filter(function (e) {
            if (filters.par && e.adminId !== filters.par) return false;
            if (filters.entity && e.entity !== filters.entity) return false;
            if (filters.action && e.action !== filters.action) return false;
            if (!matchesDateRange(e, filters.dateStart, filters.dateEnd)) return false;
            if (!filters.search) return true;
            var who = getAdminLabel(e.adminId, admins).toLowerCase();
            var action = (actionLabels[e.action] || e.action || '').toLowerCase();
            var ent = (entityLabels[e.entity] || e.entity || '').toLowerCase();
            var detail = buildDetail(e).toLowerCase();
            return who.indexOf(filters.search) >= 0 ||
                action.indexOf(filters.search) >= 0 ||
                ent.indexOf(filters.search) >= 0 ||
                detail.indexOf(filters.search) >= 0;
        });
    }

    function exportHistory(format) {
        if (typeof dataManager === 'undefined' || !dataManager.getAuditEvents) return;
        var events = dataManager.getAuditEvents({ limit: 10000 });
        var admins = getAdmins();
        var filtered = filterEvents(events, admins, getFilters());
        var date = new Date().toISOString().slice(0, 10);
        if (format === 'json') {
            var blob = new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' });
            var a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = 'historique-modifications-' + date + '.json';
            a.click();
            URL.revokeObjectURL(a.href);
            if (typeof showNotification === 'function') showNotification(filtered.length + ' événements exportés (JSON).', 'success', 2500);
            return;
        }
        var rows = [['Date', 'Entité', 'Action', 'Détail', 'Par'].join(';')];
        filtered.forEach(function (e) {
            var dateStr = e.date ? new Date(e.date).toLocaleString('fr-FR') : '';
            rows.push([
                dateStr,
                entityLabels[e.entity] || e.entity || '',
                actionLabels[e.action] || e.action || '',
                buildDetail(e),
                getAdminLabel(e.adminId, admins)
            ].map(function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; }).join(';'));
        });
        var csvBlob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
        var csvA = document.createElement('a');
        csvA.href = URL.createObjectURL(csvBlob);
        csvA.download = 'historique-modifications-' + date + '.csv';
        csvA.click();
        URL.revokeObjectURL(csvA.href);
        if (typeof showNotification === 'function') showNotification(filtered.length + ' événements exportés (CSV).', 'success', 2500);
    }

    function setPreset(days) {
        var start = document.getElementById('auditDateStart');
        var end = document.getElementById('auditDateEnd');
        var now = new Date();
        var endStr = now.toISOString().slice(0, 10);
        if (days === 0) {
            if (start) start.value = endStr;
            if (end) end.value = endStr;
        } else {
            var s = new Date(now.getTime() - (days * 24 * 60 * 60 * 1000));
            if (start) start.value = s.toISOString().slice(0, 10);
            if (end) end.value = endStr;
        }
        state.page = 1;
        refresh();
    }

    function renderStatsBar(filtered, total) {
        var statsBar = document.getElementById('auditStatsBar');
        if (!statsBar) return;
        var creates = filtered.filter(function (e) { return e.action === 'creation'; }).length;
        var edits = filtered.filter(function (e) { return e.action === 'modification' || e.action === 'modification_role'; }).length;
        var deletes = filtered.filter(function (e) { return e.action === 'suppression'; }).length;
        statsBar.innerHTML =
            '<span style="font-weight:700;color:var(--text-primary);">' + filtered.length + '</span> événement' + (filtered.length > 1 ? 's' : '') +
            ' <span style="color:var(--text-secondary);">sur ' + total + '</span>' +
            ' &nbsp;·&nbsp; <span style="color:#15803d;">Créations: ' + creates + '</span>' +
            ' &nbsp;·&nbsp; <span style="color:#1d4ed8;">Modifications: ' + edits + '</span>' +
            ' &nbsp;·&nbsp; <span style="color:#dc2626;">Suppressions: ' + deletes + '</span>';
    }

    function renderPagination(total) {
        var host = document.getElementById('auditPagination');
        if (!host) return;
        var pages = Math.max(1, Math.ceil(total / state.pageSize));
        if (state.page > pages) state.page = pages;
        host.innerHTML =
            '<button class="btn btn-outline btn-sm" ' + (state.page <= 1 ? 'disabled' : '') + ' onclick="historiqueModificationsManager.prevPage()">←</button>' +
            '<span style="font-size:12px;color:var(--text-secondary);">Page ' + state.page + ' / ' + pages + '</span>' +
            '<button class="btn btn-outline btn-sm" ' + (state.page >= pages ? 'disabled' : '') + ' onclick="historiqueModificationsManager.nextPage()">→</button>';
    }

    function getSortValue(e, admins, key) {
        if (key === 'entity') return String(entityLabels[e && e.entity] || (e && e.entity) || '').toLowerCase();
        if (key === 'action') return String(actionLabels[e && e.action] || (e && e.action) || '').toLowerCase();
        if (key === 'detail') return String(buildDetail(e) || '').toLowerCase();
        if (key === 'who') return String(getAdminLabel(e && e.adminId, admins) || '').toLowerCase();
        var d = e && e.date ? new Date(e.date).getTime() : 0;
        return isNaN(d) ? 0 : d;
    }

    function sortIndicator(key) {
        if (state.sortKey !== key) return '';
        return state.sortDesc ? ' ▼' : ' ▲';
    }

    function refresh(containerId) {
        var id = (containerId && String(containerId).trim()) || 'administrationAuditContainer';
        var container = document.getElementById(id);
        if (!container) return;
        if (typeof dataManager === 'undefined' || !dataManager.getAuditEvents) {
            container.innerHTML = '<p style="color:var(--text-secondary);padding:16px;">Module d\'audit non disponible.</p>';
            return;
        }

        var admins = getAdmins();
        var events = dataManager.getAuditEvents({ limit: 5000 });
        var parSelect = document.getElementById('auditParFilter');
        if (parSelect) {
            var cur = parSelect.value;
            var seen = {};
            var options = [{ id: '', label: 'Tous les utilisateurs' }];
            events.forEach(function (e) {
                if (e.adminId && !seen[e.adminId]) {
                    seen[e.adminId] = true;
                    options.push({ id: e.adminId, label: getAdminLabel(e.adminId, admins) });
                }
            });
            options.sort(function (a, b) { return a.label.localeCompare(b.label, 'fr'); });
            parSelect.innerHTML = options.map(function (o) {
                return '<option value="' + esc(o.id) + '"' + (o.id === cur ? ' selected' : '') + '>' + esc(o.label) + '</option>';
            }).join('');
        }

        var filtered = filterEvents(events, admins, getFilters());
        filtered.sort(function (a, b) {
            var va = getSortValue(a, admins, state.sortKey);
            var vb = getSortValue(b, admins, state.sortKey);
            if (va < vb) return state.sortDesc ? 1 : -1;
            if (va > vb) return state.sortDesc ? -1 : 1;
            return 0;
        });
        renderStatsBar(filtered, events.length);
        renderPagination(filtered.length);

        if (filtered.length === 0) {
            container.innerHTML = '<div style="text-align:center;padding:48px 24px;color:var(--text-secondary);">Aucun événement trouvé.</div>';
            return;
        }

        var startIdx = (state.page - 1) * state.pageSize;
        var pageItems = filtered.slice(startIdx, startIdx + state.pageSize);
        var rows = pageItems.map(function (e) {
            var dateStr = e.date ? new Date(e.date).toLocaleString('fr-FR') : '—';
            return '<tr>' +
                '<td style="padding:8px 10px;border:1px solid #94a3b8;white-space:nowrap;">' + esc(dateStr) + '</td>' +
                '<td style="padding:8px 10px;border:1px solid #94a3b8;">' + esc(entityLabels[e.entity] || e.entity || '—') + '</td>' +
                '<td style="padding:8px 10px;border:1px solid #94a3b8;">' + esc(actionLabels[e.action] || e.action || '—') + '</td>' +
                '<td style="padding:8px 10px;border:1px solid #94a3b8;max-width:380px;word-break:break-word;">' + esc(buildDetail(e) || '—') + '</td>' +
                '<td style="padding:8px 10px;border:1px solid #94a3b8;">' + esc(getAdminLabel(e.adminId, admins)) + '</td>' +
            '</tr>';
        }).join('');
        container.innerHTML = '<div style="overflow-x:auto;"><table style="width:100%;border-collapse:collapse;font-size:12px;"><thead><tr>' +
            '<th style="padding:8px 10px;border:1px solid #94a3b8;background:#e2e8f0;cursor:pointer;user-select:none;" onclick="historiqueModificationsManager.toggleSort(\'date\')">Date' + sortIndicator('date') + '</th>' +
            '<th style="padding:8px 10px;border:1px solid #94a3b8;background:#e2e8f0;cursor:pointer;user-select:none;" onclick="historiqueModificationsManager.toggleSort(\'entity\')">Entité' + sortIndicator('entity') + '</th>' +
            '<th style="padding:8px 10px;border:1px solid #94a3b8;background:#e2e8f0;cursor:pointer;user-select:none;" onclick="historiqueModificationsManager.toggleSort(\'action\')">Action' + sortIndicator('action') + '</th>' +
            '<th style="padding:8px 10px;border:1px solid #94a3b8;background:#e2e8f0;cursor:pointer;user-select:none;" onclick="historiqueModificationsManager.toggleSort(\'detail\')">Détail' + sortIndicator('detail') + '</th>' +
            '<th style="padding:8px 10px;border:1px solid #94a3b8;background:#e2e8f0;cursor:pointer;user-select:none;" onclick="historiqueModificationsManager.toggleSort(\'who\')">Par' + sortIndicator('who') + '</th>' +
            '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    }

    function resetFilters() {
        ['auditSearchInput', 'auditParFilter', 'auditEntityFilter', 'auditActionFilter', 'auditDateStart', 'auditDateEnd'].forEach(function (id) {
            var el = document.getElementById(id);
            if (el) el.value = '';
        });
        state.page = 1;
        refresh();
    }

    function loadView() {
        var container = document.getElementById('historiqueModificationsView');
        if (!container) return;
        if (!container.dataset.initialized) {
            container.dataset.initialized = '1';
            container.innerHTML =
                '<div style="max-width:1200px;margin:0 auto;padding:24px 16px;">' +
                '<div style="display:flex;align-items:center;gap:16px;margin-bottom:20px;flex-wrap:wrap;">' +
                    '<div style="width:52px;height:52px;border-radius:16px;background:linear-gradient(135deg,#0d9488,#0891b2);display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;">📜</div>' +
                    '<div style="flex:1;min-width:0;">' +
                        '<h2 style="margin:0;font-size:22px;font-weight:700;color:var(--text-primary);">Historique des modifications</h2>' +
                        '<p style="margin:4px 0 0;font-size:13px;color:var(--text-secondary);">Filtrer, trier et exporter les actions importantes.</p>' +
                    '</div>' +
                    '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
                        '<button id="btnExportAuditCSV" class="btn btn-outline btn-sm" style="border-color:#10b981;color:#059669;">📥 CSV</button>' +
                        '<button id="btnExportAuditJSON" class="btn btn-outline btn-sm" style="border-color:#6366f1;color:#4f46e5;">📥 JSON</button>' +
                        '<a href="#" id="btnRetourAdminDepuisHistorique" class="btn btn-outline btn-sm">← Administration</a>' +
                    '</div>' +
                '</div>' +
                '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px;align-items:center;">' +
                    '<input type="text" id="auditSearchInput" class="form-input" placeholder="🔍 Rechercher (action, entité, détail...)" style="flex:1;min-width:180px;" oninput="historiqueModificationsManager.onFilterChange()">' +
                    '<select id="auditParFilter" class="form-select" style="min-width:160px;" onchange="historiqueModificationsManager.onFilterChange()"><option value="">Tous les utilisateurs</option></select>' +
                    '<select id="auditEntityFilter" class="form-select" style="min-width:130px;" onchange="historiqueModificationsManager.onFilterChange()"><option value="">Toutes les entités</option><option value="ADMINISTRATEUR">Compte</option><option value="SOCIETE">Société</option><option value="EXERCICE">Exercice</option><option value="ASSOCIE">Associé</option><option value="SESSION">Session</option><option value="ACCES">Accès</option></select>' +
                    '<select id="auditActionFilter" class="form-select" style="min-width:160px;" onchange="historiqueModificationsManager.onFilterChange()"><option value="">Toutes les actions</option><option value="creation">Création</option><option value="modification">Modification</option><option value="suppression">Suppression</option><option value="cloture">Clôture</option><option value="modification_role">Changement de rôle</option><option value="ajout_societe">Ajout société</option><option value="retrait_societe">Retrait société</option><option value="login">Connexion</option><option value="logout">Déconnexion</option><option value="switch_societe">Changement société</option><option value="switch_exercice">Changement exercice</option><option value="view_open">Ouverture de vue</option></select>' +
                '</div>' +
                '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:14px;">' +
                    '<input type="date" id="auditDateStart" class="form-input" style="max-width:170px;" onchange="historiqueModificationsManager.onFilterChange()">' +
                    '<input type="date" id="auditDateEnd" class="form-input" style="max-width:170px;" onchange="historiqueModificationsManager.onFilterChange()">' +
                    '<button class="btn btn-outline btn-sm" onclick="historiqueModificationsManager.setPreset(0)">Aujourd\'hui</button>' +
                    '<button class="btn btn-outline btn-sm" onclick="historiqueModificationsManager.setPreset(7)">7 jours</button>' +
                    '<button class="btn btn-outline btn-sm" onclick="historiqueModificationsManager.setPreset(30)">30 jours</button>' +
                    '<button class="btn btn-outline btn-sm" onclick="historiqueModificationsManager.resetFilters()">✕ Réinitialiser</button>' +
                    '<span style="margin-left:auto;"></span><div id="auditPagination" style="display:flex;align-items:center;gap:8px;"></div>' +
                '</div>' +
                '<div style="border:1px solid #e2e8f0;border-radius:10px;padding:10px 16px;background:#f8fafc;margin-bottom:16px;"><div id="auditStatsBar" style="font-size:12px;color:var(--text-secondary);"></div></div>' +
                '<div id="administrationAuditContainer"></div>' +
                '</div>';

            container.querySelector('#btnRetourAdminDepuisHistorique').addEventListener('click', function (e) { e.preventDefault(); if (typeof showView === 'function') showView('administration'); });
            container.querySelector('#btnExportAuditCSV').addEventListener('click', function () { exportHistory('csv'); });
            container.querySelector('#btnExportAuditJSON').addEventListener('click', function () { exportHistory('json'); });
        }
        refresh();
    }

    function onFilterChange() {
        state.page = 1;
        refresh();
    }
    function nextPage() { state.page += 1; refresh(); }
    function prevPage() { state.page = Math.max(1, state.page - 1); refresh(); }
    function toggleSort(key) {
        var wanted = key || 'date';
        if (state.sortKey === wanted) state.sortDesc = !state.sortDesc;
        else {
            state.sortKey = wanted;
            state.sortDesc = wanted === 'date';
        }
        state.page = 1;
        refresh();
    }
    function openView() { if (typeof showView === 'function') showView('historiqueModifications'); refresh(); }

    window.historiqueModificationsManager = {
        loadView: loadView,
        refresh: refresh,
        exportHistory: exportHistory,
        openView: openView,
        setPreset: setPreset,
        resetFilters: resetFilters,
        onFilterChange: onFilterChange,
        nextPage: nextPage,
        prevPage: prevPage,
        toggleSort: toggleSort
    };
})();
