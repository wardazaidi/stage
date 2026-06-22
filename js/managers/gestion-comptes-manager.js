(function () {
    'use strict';

    function updateStatsBar() {
        var bar = document.getElementById('gestionComptesStatsBar');
        if (!bar || !window.adminManager || !window.adminManager.allAccounts || typeof window.fusionnerComptesMemePersonne !== 'function') return;
        var all = window.fusionnerComptesMemePersonne(window.adminManager.allAccounts);
        var superAdmins = all.filter(function (a) { return a.isSuperAdmin && a.isSuperAdmin(); }).length;
        var admins = all.filter(function (a) { return !(a.isSuperAdmin && a.isSuperAdmin()) && a.isAdmin && a.isAdmin(); }).length;
        var users = all.length - superAdmins - admins;
        bar.innerHTML =
            '<span style="font-weight:700;color:var(--text-primary);">' + all.length + '</span> compte' + (all.length !== 1 ? 's' : '') +
            ' &nbsp;·&nbsp; <span style="color:#6d28d9;">⭐ ' + superAdmins + '</span>' +
            ' &nbsp;·&nbsp; <span style="color:#1d4ed8;">👑 ' + admins + '</span>' +
            ' &nbsp;·&nbsp; <span style="color:#475569;">👤 ' + users + '</span>';
    }

    function exportFiltered(format) {
        if (typeof window.fusionnerComptesMemePersonne !== 'function') return;
        var accounts = window.fusionnerComptesMemePersonne((window.adminManager && window.adminManager.allAccounts) || []);
        var search = ((document.getElementById('adminSearchInput') || {}).value || '').trim().toLowerCase();
        var roleF = ((document.getElementById('adminRoleFilter') || {}).value || 'all');
        var statusF = ((document.getElementById('adminStatusFilter') || {}).value || 'all');
        var sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        var filtered = accounts.filter(function (a) {
            var fullName = (a.dirigeant && a.dirigeant.getNomComplet ? a.dirigeant.getNomComplet() : '').toLowerCase();
            var email = ((a.dirigeant && a.dirigeant.email) || '').toLowerCase();
            var username = (a.username || '').toLowerCase();
            var sName = ((a.societe && a.societe.raisonSociale) || '').toLowerCase();
            var textOk = !search || fullName.indexOf(search) >= 0 || email.indexOf(search) >= 0 || username.indexOf(search) >= 0 || sName.indexOf(search) >= 0;
            var role = a.isSuperAdmin && a.isSuperAdmin() ? 'super-admin' : (a.isAdmin && a.isAdmin() ? 'admin' : 'user');
            var roleOk = roleF === 'all' || role === roleF;
            var last = a.derniereConnexion ? new Date(a.derniereConnexion) : null;
            var isActive = !!(last && !isNaN(last.getTime()) && last > sevenDaysAgo);
            var statusOk = statusF === 'all' || (statusF === 'active' ? isActive : !isActive);
            return textOk && roleOk && statusOk;
        });
        var date = new Date().toISOString().slice(0, 10);
        if (format === 'json') {
            var payload = filtered.map(function (a) {
                return {
                    id: a.id,
                    username: a.username || '',
                    nom: a.dirigeant && a.dirigeant.nom ? a.dirigeant.nom : '',
                    prenom: a.dirigeant && a.dirigeant.prenom ? a.dirigeant.prenom : '',
                    email: a.dirigeant && a.dirigeant.email ? a.dirigeant.email : '',
                    role: a.role || '',
                    societe: a.societe && a.societe.raisonSociale ? a.societe.raisonSociale : '',
                    dateCreation: a.dateCreation || '',
                    derniereConnexion: a.derniereConnexion || ''
                };
            });
            var jBlob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
            var jA = document.createElement('a');
            jA.href = URL.createObjectURL(jBlob);
            jA.download = 'comptes-' + date + '.json';
            jA.click();
            URL.revokeObjectURL(jA.href);
            if (typeof showNotification === 'function') showNotification(filtered.length + ' comptes exportés (JSON).', 'success', 2500);
            return;
        }
        var headers = ['id', 'username', 'nom', 'prenom', 'email', 'role', 'societe', 'dateCreation', 'derniereConnexion'];
        var rows = filtered.map(function (a) {
            return [
                a.id || '',
                a.username || '',
                (a.dirigeant && a.dirigeant.nom) || '',
                (a.dirigeant && a.dirigeant.prenom) || '',
                (a.dirigeant && a.dirigeant.email) || '',
                a.role || '',
                (a.societe && a.societe.raisonSociale) || '',
                a.dateCreation || '',
                a.derniereConnexion || ''
            ].map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(',');
        });
        var csv = [headers.join(',')].concat(rows).join('\n');
        var cBlob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        var cA = document.createElement('a');
        cA.href = URL.createObjectURL(cBlob);
        cA.download = 'comptes-' + date + '.csv';
        cA.click();
        URL.revokeObjectURL(cA.href);
        if (typeof showNotification === 'function') showNotification(filtered.length + ' comptes exportés (CSV).', 'success', 2500);
    }

    function refresh() {
        if (typeof dataManager !== 'undefined' && typeof dataManager.loadFromLocalStorage === 'function') dataManager.loadFromLocalStorage();
        if (typeof window.loadAllAccounts === 'function') window.loadAllAccounts();
        var elCount = document.getElementById('adminComptesTotauxCount');
        var mergedCount = (window.fusionnerComptesMemePersonne && window.adminManager) ? window.fusionnerComptesMemePersonne(window.adminManager.allAccounts).length : 0;
        if (elCount) elCount.textContent = mergedCount;
        try {
            if (typeof updateAdministrationScoreBlock === 'function') updateAdministrationScoreBlock(mergedCount);
        } catch (_) {}
        var searchInput = document.getElementById('adminSearchInput');
        if (searchInput) searchInput.value = '';
        if (typeof displayGlobalStatistics === 'function') displayGlobalStatistics({ skipDataReload: true });
        if (document.getElementById('adminRoleFilter') && document.getElementById('adminStatusFilter')) {
            if (typeof handleAdminFilter === 'function') handleAdminFilter();
        } else if (typeof displayAccountsList === 'function') {
            displayAccountsList();
        }
        var listContainer = document.getElementById('adminAccountsList');
        if (listContainer && !listContainer._societeSelectionBound) {
            listContainer._societeSelectionBound = true;
            listContainer.addEventListener('change', function (e) {
                if (e && e.target && e.target.classList && e.target.classList.contains('admin-societe-checkbox')) {
                    if (typeof updateAdminSocietesSelectionneesUI === 'function') updateAdminSocietesSelectionneesUI();
                }
            });
        }
        if (typeof updateAdminSocietesSelectionneesUI === 'function') updateAdminSocietesSelectionneesUI();
        updateStatsBar();
    }

    function loadView() {
        var container = document.getElementById('gestionComptesView');
        if (!container) return;
        if (!container.dataset.initialized) {
            container.dataset.initialized = '1';
            container.innerHTML =
                '<div style="max-width:1200px;margin:0 auto;padding:24px 16px;">' +
                '<div style="display:flex;align-items:center;gap:16px;margin-bottom:20px;flex-wrap:wrap;">' +
                    '<div style="width:52px;height:52px;border-radius:16px;background:linear-gradient(135deg,#6366f1,#8b5cf6);display:flex;align-items:center;justify-content:center;font-size:24px;flex-shrink:0;">👥</div>' +
                    '<div style="flex:1;min-width:0;">' +
                        '<h2 style="margin:0;font-size:22px;font-weight:700;color:var(--text-primary);">Gestion de Tous les Comptes</h2>' +
                        '<p style="margin:4px 0 0;font-size:13px;color:var(--text-secondary);">Consultez et gérez tous les comptes utilisateurs — réservé aux administrateurs.</p>' +
                    '</div>' +
                    '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
                        '<button id="btnExportComptesCSV" class="btn btn-outline btn-sm" style="border-color:#10b981;color:#059669;" title="Exporter en CSV">📥 CSV</button>' +
                        '<button id="btnExportComptesJSON" class="btn btn-outline btn-sm" style="border-color:#6366f1;color:#4f46e5;" title="Exporter en JSON">📥 JSON</button>' +
                        '<a href="#" id="btnRetourAdminDepuisComptes" class="btn btn-outline btn-sm">← Administration</a>' +
                    '</div>' +
                '</div>' +
                '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px;align-items:center;">' +
                    '<input type="text" id="adminSearchInput" class="form-input" placeholder="🔍 Rechercher par nom, email, identifiant ou société..." style="flex:1;min-width:200px;">' +
                    '<select id="adminRoleFilter" class="form-select" style="min-width:140px;">' +
                        '<option value="all">Tous les rôles</option>' +
                        '<option value="super-admin">⭐ Super-Admin</option>' +
                        '<option value="admin">👑 Admin</option>' +
                        '<option value="user">👤 Utilisateurs</option>' +
                    '</select>' +
                    '<select id="adminStatusFilter" class="form-select" style="min-width:140px;">' +
                        '<option value="all">Tous les statuts</option>' +
                        '<option value="active">✅ Actifs (7j)</option>' +
                        '<option value="inactive">⬜ Inactifs</option>' +
                    '</select>' +
                    '<button id="btnResetFiltresComptes" class="btn btn-outline btn-sm" style="white-space:nowrap;">✕ Réinitialiser</button>' +
                '</div>' +
                '<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px;flex-wrap:wrap;border:1px solid #e2e8f0;border-radius:10px;padding:10px 14px;background:#f8fafc;">' +
                    '<div id="gestionComptesStatsBar" style="font-size:12px;color:var(--text-secondary);"></div>' +
                    '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
                        '<button type="button" id="btnToutCocherSocietesSelectionnees" class="btn btn-outline btn-sm" onclick="toutCocherSocietesSelectionnees()" style="border-color:#10b981;color:#059669;">✅ Tout cocher</button>' +
                        '<button type="button" id="btnToutDecocherSocietesSelectionnees" class="btn btn-outline btn-sm" onclick="toutDecocherSocietesSelectionnees()" style="border-color:#64748b;color:#64748b;">❌ Tout décocher</button>' +
                        '<button type="button" id="btnResetHorodatagesParSociete" class="btn btn-outline btn-sm" onclick="reinitialiserHorodatagesParSocieteSelectionnees()" style="border-color:#f59e0b;color:#b45309;" title="Réinitialiser les horodatages des éléments sélectionnés">🕒 Horodatages</button>' +
                        '<span style="color:#e2e8f0;">|</span>' +
                        '<span style="font-size:12px;font-weight:600;color:var(--text-secondary);" id="adminSocietesSelectionneesCount">0 sélectionné(s)</span>' +
                        '<button id="btnSupprimerSocietesSelectionnees" class="btn btn-danger btn-sm" onclick="supprimerSocietesSelectionnees()" disabled>🗑️ Supprimer</button>' +
                    '</div>' +
                '</div>' +
                '<div id="adminAccountsList" class="admin-comptes-list"></div>' +
                '</div>';
            container.querySelector('#btnRetourAdminDepuisComptes').addEventListener('click', function (e) { e.preventDefault(); if (typeof showView === 'function') showView('administration'); });
            container.querySelector('#btnExportComptesCSV').addEventListener('click', function () { exportFiltered('csv'); });
            container.querySelector('#btnExportComptesJSON').addEventListener('click', function () { exportFiltered('json'); });
            container.querySelector('#btnResetFiltresComptes').addEventListener('click', function () {
                var s = document.getElementById('adminSearchInput');
                var r = document.getElementById('adminRoleFilter');
                var st = document.getElementById('adminStatusFilter');
                if (s) s.value = '';
                if (r) r.value = 'all';
                if (st) st.value = 'all';
                if (typeof handleAdminFilter === 'function') handleAdminFilter();
            });
        }
        if (typeof initAdminFilters === 'function') initAdminFilters();
        refresh();
    }

    function openView() {
        if (typeof showView === 'function') showView('gestionComptes');
        refresh();
    }

    window.gestionComptesManager = {
        loadView: loadView,
        refresh: refresh,
        openView: openView
    };

    window.loadGestionComptesView = loadView;
    window.refreshGestionComptesSection = refresh;
    window.openGestionComptesSection = openView;
})();
