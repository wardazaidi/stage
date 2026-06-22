/**
 * ============================================
 * 👑 ADMIN MANAGER - GESTION ADMINISTRATION
 * ============================================
 * 
 * Module pour gérer l'interface d'administration
 * - Vue de tous les comptes
 * - Gestion des utilisateurs
 * - Statistiques globales
 * - Accès aux comptes utilisateurs
 */

// ============================================
// HELPER ANTI-XSS
// ============================================
/** Échappe le HTML pour prévenir XSS (utilise SecurityUtils.escapeHtml ou fallback). */
function esc(s) {
    if (typeof window.escapeHtml === 'function') return window.escapeHtml(s);
    if (typeof SecurityUtils !== 'undefined' && SecurityUtils.escapeHtml) return SecurityUtils.escapeHtml(String(s ?? ''));
    var t = String(s ?? '');
    return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

// ============================================
// VARIABLES GLOBALES
// ============================================

let adminManager = {
    currentAdmin: null,
    allAccounts: [],
    passwordsVisible: false // État d'affichage des mots de passe
};
let adminSocieteTempsCumuleInterval = null;

// --- Temps de connexion cumulé par société ---
function formatDurationMs(ms) {
    var totalSec = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
    var h = Math.floor(totalSec / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    function pad2(n) { return (n < 10 ? '0' : '') + n; }
    return h > 0 ? pad2(h) + ':' + pad2(m) + ':' + pad2(s) : pad2(m) + ':' + pad2(s);
}

function isLoggedInLocal() {
    try {
        var v = localStorage.getItem('isLoggedIn');
        return v === 'true' || v === true || v === '"true"';
    } catch (_) {
        return false;
    }
}

function readSessionSocieteCodeFromStorage() {
    function readKey(key) {
        try {
            var raw = localStorage.getItem(key);
            if (raw == null || raw === '') return '';
            try {
                var p = JSON.parse(raw);
                if (typeof p === 'string') return p.trim();
                if (p != null && typeof p !== 'object') return String(p).trim();
            } catch (_) {}
            return String(raw).trim();
        } catch (_) { return ''; }
    }
    try {
        var sk = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.CURRENT_SOCIETE_CODE)
            ? STORAGE_KEYS.CURRENT_SOCIETE_CODE
            : 'currentSocieteCode';
        var c1 = readKey(sk);
        if (c1) return c1;
        return readKey('currentSocieteSessionCode') || '';
    } catch (_) {}
    return '';
}

function getCurrentSocieteCodeForSession() {
    try {
        if (typeof window.getCurrentSocieteCodeForSessionFromHeader === 'function') {
            var fromHeader = String(window.getCurrentSocieteCodeForSessionFromHeader() || '').trim();
            if (fromHeader) return fromHeader;
        }
        if (typeof dataManager !== 'undefined'
            && dataManager.currentUserType === 'compteEtablissement'
            && typeof dataManager.getContexteCourant === 'function') {
            var ctx = dataManager.getContexteCourant();
            if (ctx && ctx.societe && ctx.societe.codeInterne) return String(ctx.societe.codeInterne).trim();
        }
        var adm = (typeof dataManager !== 'undefined' && typeof dataManager.getCurrentAdministrateur === 'function')
            ? dataManager.getCurrentAdministrateur()
            : adminManager.currentAdmin;
        var sessionSc = readSessionSocieteCodeFromStorage();
        if (sessionSc && adm && typeof adm.getSocietes === 'function') {
            var list = adm.getSocietes() || [];
            var want = sessionSc.toLowerCase();
            var found = list.find(function(s) {
                return s && String(s.codeInterne || '').trim().toLowerCase() === want;
            });
            if (found) return String(found.codeInterne || '').trim();
        }
        if (adm) {
            if (adm.societeCouranteCodeInterne) return String(adm.societeCouranteCodeInterne).trim();
            if (sessionSc) return sessionSc;
            return '';
        }
        if (sessionSc) return sessionSc;
    } catch (_) {}
    return '';
}

/** Même société active que le header / EspaceSessionBus (clé canonique). */
function getActiveEspaceBucketKey() {
    var c = getCurrentSocieteCodeForSession();
    return c ? c : '__HUB__';
}

function societeBucketsMatch(rowCode) {
    var a = getActiveEspaceBucketKey();
    var b = (rowCode != null && String(rowCode).trim() !== '') ? String(rowCode).trim() : '__HUB__';
    if (a === '__HUB__' && b === '__HUB__') return true;
    return String(a).toLowerCase() === String(b).toLowerCase();
}

/** Aligne la clé sur celle réellement présente dans EspaceSessionBus (cumul / session). */
function resolveCanonicalEsbKey(preferred) {
    var p = String(preferred || '').trim() || '__HUB__';
    try {
        if (typeof EspaceSessionBus !== 'undefined' && typeof EspaceSessionBus._dbg === 'function') {
            var dbg = EspaceSessionBus._dbg();
            var st = dbg && dbg.store;
            if (st && st.cumul && typeof st.cumul === 'object') {
                var k1 = Object.keys(st.cumul).find(function(x) { return String(x).toLowerCase() === p.toLowerCase(); });
                if (k1) return k1;
            }
            if (st && st.sess && typeof st.sess === 'object') {
                var k2 = Object.keys(st.sess).find(function(x) { return String(x).toLowerCase() === p.toLowerCase(); });
                if (k2) return k2;
            }
        }
    } catch (_) {}
    return p;
}

function getSocieteConnectionCumulativeMs(socCode) {
    try {
        var code = socCode != null ? String(socCode).trim() : '';
        var bucketKey = code || '__HUB__';

        /* Source primaire : EspaceSessionBus (in-memory, session en cours incluse, zéro I/O) */
        if (typeof EspaceSessionBus !== 'undefined') {
            /* Si non connecté : retourner uniquement le cumul stocké, sans temps live */
            if (!isLoggedInLocal()) {
                try {
                    var rawCumul = localStorage.getItem('esb_cumul');
                    var cumulMap = rawCumul ? JSON.parse(rawCumul) : {};
                    return Number(cumulMap[bucketKey] || 0);
                } catch (_) { return 0; }
            }
            /* N'ajouter le temps live que pour le bucket actuellement actif.
               Pour les autres sociétés / le HUB inactif, retourner uniquement
               le cumul persisté afin d'éviter que leurs compteurs continuent
               de s'incrémenter alors qu'ils ne sont pas en session active. */
            var activeBucket = getActiveEspaceBucketKey();
            /* Clé canonique ESB = même que le header (évite UBER vs uber / espaces). */
            if (!societeBucketsMatch(code)) {
                try {
                    var rawCumul2 = localStorage.getItem('esb_cumul');
                    var cumulMap2 = rawCumul2 ? JSON.parse(rawCumul2) : {};
                    return Number(cumulMap2[bucketKey] || 0);
                } catch (_) { return 0; }
            }
            return EspaceSessionBus.getCumulMs(resolveCanonicalEsbKey(activeBucket));
        }

        /* Fallback legacy ─────────────────────────────────────────────────── */
        var mapRaw = localStorage.getItem('totalConnectionTimeMsBySociete');
        var map = mapRaw ? JSON.parse(mapRaw) : {};
        if (!map || typeof map !== 'object') map = {};
        var totalMs = Number(map[bucketKey] || 0);
        if (!isFinite(totalMs) || totalMs < 0) totalMs = 0;

        var currentSocCode = getCurrentSocieteCodeForSession();
        var currentBucketKey = currentSocCode || '__HUB__';
        if (isLoggedInLocal() && societeBucketsMatch(code)) {
            var lastLoginIso = null;
            try {
                if (currentSocCode) {
                    var rawMap = localStorage.getItem('lastLoginTimeBySocieteSession');
                    var sessMap = rawMap ? JSON.parse(rawMap) : {};
                    if (sessMap && typeof sessMap === 'object' && sessMap[currentSocCode]) {
                        lastLoginIso = String(sessMap[currentSocCode]);
                    }
                }
            } catch (_) {}
            if (!lastLoginIso) lastLoginIso = localStorage.getItem('lastLoginTime');
            var startMs = lastLoginIso ? Date.parse(lastLoginIso) : NaN;
            if (!isNaN(startMs)) {
                var diffMs = Date.now() - startMs;
                if (diffMs > 0) totalMs += diffMs;
            }
        }
        return totalMs;
    } catch (_) {
        return 0;
    }
}

function stopAdminSocieteTempsCumuleUpdater() {
    if (adminSocieteTempsCumuleInterval) clearInterval(adminSocieteTempsCumuleInterval);
    adminSocieteTempsCumuleInterval = null;
}

function refreshAdminSocieteTempsCumuleCells() {
    try {
        /* Arrêter l'intervalle si l'utilisateur n'est plus connecté */
        if (!isLoggedInLocal()) { stopAdminSocieteTempsCumuleUpdater(); return; }
        var cells = document.querySelectorAll('#adminAccountsList td[data-societe-cumul-code]');
        if (!cells || cells.length === 0) return;
        var activeCode = getCurrentSocieteCodeForSession();
        var activeRows = document.querySelectorAll('#adminAccountsList [data-societe-row-code]');
        cells.forEach(function(cell) {
            var code = cell.getAttribute('data-societe-cumul-code') || '';
            cell.textContent = formatDurationMs(getSocieteConnectionCumulativeMs(code));
        });
        if (activeRows && activeRows.length) {
            activeRows.forEach(function(el) {
                var rowCode = String(el.getAttribute('data-societe-row-code') || '').trim();
                var badge = el.querySelector('.admin-active-session-badge');
                if (!badge) return;
                badge.style.display = (rowCode && activeCode && String(rowCode).toLowerCase() === String(activeCode).toLowerCase()) ? 'inline-flex' : 'none';
            });
        }
    } catch (_) {}
}

function startAdminSocieteTempsCumuleUpdater() {
    stopAdminSocieteTempsCumuleUpdater();
    refreshAdminSocieteTempsCumuleCells();
    adminSocieteTempsCumuleInterval = setInterval(refreshAdminSocieteTempsCumuleCells, 1000);
}

// ============================================
// INITIALISATION
// ============================================

/**
 * Liste HTML des sociétés du compte connecté (vue Administration).
 */
function renderAdministrationMesSocietesList() {
    var wrap = document.getElementById('adminMesSocietesList');
    var countEl = document.getElementById('adminMesSocietesCount');
    if (!wrap) return;
    var admin = (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) ? dataManager.getCurrentAdministrateur() : null;
    if (!admin || admin.createdBy) {
        wrap.innerHTML = '';
        if (countEl) countEl.textContent = '0';
        return;
    }
    var list = typeof admin.getSocietes === 'function' ? admin.getSocietes().filter(function(s) { return s; }) : (Array.isArray(admin.societes) ? admin.societes.filter(function(s) { return s; }) : []);
    if (countEl) countEl.textContent = String(list.length);
    var courant = String(admin.societeCouranteCodeInterne || '').trim();
    if (list.length === 0) {
        wrap.innerHTML = '<p style="margin:0;font-size:13px;color:var(--text-secondary);line-height:1.5;">Aucune société pour l’instant. Utilisez le formulaire ci-contre pour en créer une.</p>';
        return;
    }
    var rows = list.map(function(soc, i) {
        var code = String(soc.codeInterne || '').trim();
        var isCourant = courant && code && courant === code;
        var badge = isCourant
            ? '<span style="font-size:11px;font-weight:600;color:#0f766e;background:#d1fae5;padding:3px 8px;border-radius:6px;white-space:nowrap;">Société courante</span>'
            : '<span style="font-size:11px;color:var(--text-secondary);">—</span>';
        var fjAdm = (typeof window.getSocieteFormeJuridiquePourListe === 'function') ? window.getSocieteFormeJuridiquePourListe(soc) : '';
        var rsAdm = esc((soc.raisonSociale || '').trim() || '—');
        var ligneRsForme = rsAdm + (fjAdm ? ' <span style="font-weight:600;color:var(--text-secondary);">· ' + esc(fjAdm) + '</span>' : '');
        var actionBtn = code
            ? '<button type="button" class="btn btn-sm ' + (isCourant ? 'btn-outline' : 'btn-primary') + '" onclick="adminSelectSocieteAndOpenDashboard(\'' + esc(code) + '\')" title="' + (isCourant ? 'Ouvrir le tableau de bord de la société courante' : 'Sélectionner cette société et ouvrir son tableau de bord') + '">' + (isCourant ? 'Ouvrir le tableau de bord' : 'Sélectionner et ouvrir') + '</button>'
            : '<span style="font-size:11px;color:var(--text-secondary);">—</span>';
        return '<tr style="border-bottom:1px solid var(--border-color,#e5e7eb);">' +
            '<td style="padding:10px 8px;font-size:13px;color:var(--text-secondary);vertical-align:middle;">' + (i + 1) + '</td>' +
            '<td style="padding:10px 8px;font-size:13px;font-weight:600;vertical-align:top;line-height:1.35;">' + ligneRsForme + '</td>' +
            '<td style="padding:10px 8px;font-size:13px;font-family:ui-monospace,monospace;vertical-align:middle;">' + esc(String(soc.siret || '').replace(/\s/g, '') || '—') + '</td>' +
            '<td style="padding:10px 8px;text-align:right;vertical-align:middle;">' + badge + '</td>' +
            '<td style="padding:10px 8px;text-align:right;vertical-align:middle;white-space:nowrap;">' + actionBtn + '</td>' +
            '</tr>';
    }).join('');
    wrap.innerHTML =
        '<div style="overflow-x:auto;border:1px solid var(--border-color,#e5e7eb);border-radius:10px;">' +
        '<table style="width:100%;border-collapse:collapse;text-align:left;">' +
        '<thead><tr style="background:var(--bg-light,#f8fafc);font-size:12px;font-weight:600;color:var(--text-secondary);text-transform:uppercase;letter-spacing:0.02em;">' +
        '<th style="padding:10px 8px;width:40px;">#</th>' +
        '<th style="padding:10px 8px;">Raison sociale · forme</th>' +
        '<th style="padding:10px 8px;">SIRET</th>' +
        '<th style="padding:10px 8px;text-align:right;">Statut</th>' +
        '<th style="padding:10px 8px;text-align:right;">Accès</th>' +
        '</tr></thead><tbody>' + rows + '</tbody></table></div>';
}

function adminSelectSocieteAndOpenDashboard(codeInterne) {
    var code = String(codeInterne || '').trim();
    if (!code) return;
    try {
        if (typeof window.switchSocieteCourante === 'function') {
            var r = window.switchSocieteCourante(code, { notify: true, redirectView: 'maSocieteModules' });
            if (!r || r.success === false) {
                if (typeof showNotification === 'function') showNotification('Impossible de sélectionner cette société.', 'warning', 3200);
                return;
            }
            renderAdministrationMesSocietesList();
            return;
        }
        if (typeof showView === 'function') showView('maSocieteModules');
    } catch (_) {
        if (typeof showNotification === 'function') showNotification('Erreur lors de l\'ouverture du tableau de bord de la société.', 'error', 3600);
    }
}

/**
 * Carte « Sociétés » : ajout + liste (Espace Administration) — réservée aux comptes qui possèdent leurs propres sociétés.
 */
function getAdministrationAjouterSocieteCardHtml() {
    var adm = (typeof adminManager !== 'undefined' && adminManager.currentAdmin) ? adminManager.currentAdmin : null;
    if (!adm || adm.createdBy) return '';
    return `
        <div class="card" id="administrationAjouterSocieteCard" style="margin-bottom: 20px; border-left: 4px solid #059669;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #ecfdf5; border-bottom: 2px solid #10b981;">
                <h4 style="color: #059669; margin: 0;">🏢 Sociétés — ajout et liste</h4>
            </div>
            <div class="card-body" style="padding: 20px 24px;">
                <p style="margin: 0 0 18px; font-size: 13px; color: var(--text-secondary); line-height: 1.5;">
                    Vos sociétés rattachées à ce compte. Pour en ajouter une, le <strong>SIRET (14 chiffres)</strong> doit rester <strong>unique</strong> dans toute l’application.
                </p>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 28px; align-items: start;">
                    <div>
                        <h5 style="margin: 0 0 12px; font-size: 14px; font-weight: 700; color: var(--text-primary);">Ajouter une société</h5>
                        <div style="display: grid; gap: 12px;">
                            <label style="display: grid; gap: 6px; font-size: 13px; color: var(--text-primary);">Raison sociale <span class="required">*</span>
                                <input type="text" id="adminAddSocRaison" class="form-input" placeholder="Ex. : MA SOCIÉTÉ SAS" autocomplete="organization">
                            </label>
                            <label style="display: grid; gap: 6px; font-size: 13px; color: var(--text-primary);">SIRET (14 chiffres) <span class="required">*</span>
                                <input type="text" id="adminAddSocSiret" class="form-input" inputmode="numeric" maxlength="14" placeholder="12345678901234" autocomplete="off">
                            </label>
                            <div id="adminAddSocErr" style="display: none; color: #b91c1c; font-size: 12px; background: #fef2f2; border: 1px solid #fecaca; padding: 8px 10px; border-radius: 8px;"></div>
                            <div>
                                <button type="button" id="adminAddSocSubmit" class="btn btn-primary">Créer la société</button>
                            </div>
                        </div>
                    </div>
                    <div>
                        <h5 style="margin: 0 0 12px; font-size: 14px; font-weight: 700; color: var(--text-primary);">Vos sociétés (<span id="adminMesSocietesCount">0</span>)</h5>
                        <div id="adminMesSocietesList"></div>
                    </div>
                </div>
            </div>
        </div>
    `;
}

function initAdministrationAjouterSocieteBlock() {
    var card = document.getElementById('administrationAjouterSocieteCard');
    if (!card) return;
    try {
        if (typeof dataManager !== 'undefined' && dataManager.loadFromLocalStorage) dataManager.loadFromLocalStorage();
    } catch (_) {}
    var admin = (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) ? dataManager.getCurrentAdministrateur() : null;
    if (!admin || admin.createdBy || typeof admin.addSociete !== 'function') {
        card.style.display = 'none';
        return;
    }
    card.style.display = '';
    renderAdministrationMesSocietesList();
    var raisonEl = document.getElementById('adminAddSocRaison');
    var siretEl = document.getElementById('adminAddSocSiret');
    var errEl = document.getElementById('adminAddSocErr');
    var btn = document.getElementById('adminAddSocSubmit');
    function showErr(msg) {
        if (errEl) {
            errEl.textContent = msg;
            errEl.style.display = 'block';
        } else if (typeof showNotification === 'function') showNotification(msg, 'error', 5000);
    }
    function clearErr() {
        if (errEl) {
            errEl.textContent = '';
            errEl.style.display = 'none';
        }
    }
    if (siretEl && !siretEl._adminAddSocSiretBound) {
        siretEl._adminAddSocSiretBound = true;
        siretEl.addEventListener('input', function() {
            this.value = this.value.replace(/\D/g, '').slice(0, 14);
            clearErr();
        });
    }
    if (raisonEl && !raisonEl._adminAddSocRaisonBound) {
        raisonEl._adminAddSocRaisonBound = true;
        raisonEl.addEventListener('input', clearErr);
    }
    if (btn && !btn._adminAddSocSubmitBound) {
        btn._adminAddSocSubmitBound = true;
        btn.addEventListener('click', function() {
            clearErr();
            var currentAdmin = (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) ? dataManager.getCurrentAdministrateur() : null;
            if (typeof window !== 'undefined' && currentAdmin) window.currentAdmin = currentAdmin;
            if (!currentAdmin || currentAdmin.createdBy || typeof currentAdmin.addSociete !== 'function') {
                return showErr('Votre compte ne permet pas d\'ajouter une société.');
            }
            var raison = (raisonEl && raisonEl.value ? raisonEl.value : '').trim();
            var siret = (siretEl && siretEl.value ? siretEl.value : '').replace(/\D/g, '');
            if (!raison) return showErr('La raison sociale est obligatoire.');
            if (!/^\d{14}$/.test(siret) || siret === '00000000000000') return showErr('Le SIRET doit contenir 14 chiffres valides.');
            if (typeof dataManager !== 'undefined' && dataManager.getConflitSiretGlobal) {
                var conflit = dataManager.getConflitSiretGlobal(siret, null);
                if (conflit) {
                    return showErr('Ce SIRET est déjà enregistré pour « ' + conflit.raisonSociale + ' » (compte : ' + conflit.administrateurUsername + '). Chaque SIRET doit être unique.');
                }
            }
            var codeInterne = (typeof DataManager !== 'undefined' && DataManager.genererCodeInterneEntite)
                ? DataManager.genererCodeInterneEntite()
                : ((typeof Societe !== 'undefined') ? (new Societe('', '', null).genererCodeInterne()) : '');
            var nouvelleSociete = new Societe(raison, siret, codeInterne);
            nouvelleSociete.parametres = {};
            if (typeof Exercice !== 'undefined') {
                var year = new Date().getFullYear();
                var ex = new Exercice(year + '-01-01', year + '-12-31');
                if (nouvelleSociete.ajouterExercice) nouvelleSociete.ajouterExercice(ex);
            }
            if (currentAdmin.addSociete(nouvelleSociete)) {
                if (typeof dataManager !== 'undefined' && dataManager.addAuditEvent) {
                    dataManager.addAuditEvent(currentAdmin.id, 'SOCIETE', 'ajout_societe', null,
                        { codeInterne: nouvelleSociete.codeInterne, id: nouvelleSociete.id, raisonSociale: nouvelleSociete.raisonSociale, siret: siret },
                        { societeCodeInterne: nouvelleSociete.codeInterne, societeId: nouvelleSociete.id });
                }
                if (typeof dataManager !== 'undefined' && dataManager.saveToLocalStorage) dataManager.saveToLocalStorage();
                if (typeof updateSocieteNavigatorBar === 'function') updateSocieteNavigatorBar();
                if (typeof updateExerciceNavigatorBar === 'function') updateExerciceNavigatorBar(typeof currentView !== 'undefined' ? currentView : '');
                if (raisonEl) raisonEl.value = '';
                if (siretEl) siretEl.value = '';
                if (typeof displayGlobalStatistics === 'function') displayGlobalStatistics();
                if (typeof displayAccountsList === 'function') displayAccountsList();
                renderAdministrationMesSocietesList();
                if (typeof showNotification === 'function') {
                    showNotification('Société créée. Vous pouvez la sélectionner dans la barre de navigation ou compléter la fiche juridique.', 'success', 3500);
                }
            } else {
                var c2 = (typeof dataManager !== 'undefined' && dataManager.getConflitSiretGlobal) ? dataManager.getConflitSiretGlobal(siret, null) : null;
                if (c2) showErr('Ce SIRET est déjà enregistré pour « ' + c2.raisonSociale + ' » (compte : ' + c2.administrateurUsername + ').');
                else showErr('Impossible de créer la société (doublon interne ou erreur).');
            }
        });
    }
}

function getAdministrationBrandCardHtml() {
    return `
        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <h4 style="margin:0;">🏷️ Identite de l'application</h4>
                <span style="font-size:12px;color:var(--text-secondary);">Nom centralise (global)</span>
            </div>
            <div class="card-body">
                <form id="adminBrandForm" style="display:grid;gap:12px;">
                    <div class="form-row">
                        <div class="form-group">
                            <label for="adminBrandDisplayName">Nom affiche</label>
                            <input id="adminBrandDisplayName" class="form-input" type="text" placeholder="Ex: Gestion Administrative">
                        </div>
                        <div class="form-group">
                            <label for="adminBrandProductCode">Code produit</label>
                            <input id="adminBrandProductCode" class="form-input" type="text" placeholder="Ex: FINAXIS">
                        </div>
                    </div>
                    <div class="form-group">
                        <label for="adminBrandLongName">Nom long</label>
                        <input id="adminBrandLongName" class="form-input" type="text" placeholder="Ex: Application de Gestion Administrative & Comptable">
                    </div>
                    <div style="display:flex;gap:8px;flex-wrap:wrap;">
                        <button type="button" id="adminBrandSaveBtn" class="btn btn-primary">💾 Enregistrer</button>
                        <button type="button" id="adminBrandResetBtn" class="btn btn-outline">↺ Reinitialiser</button>
                        <span style="font-size:12px;color:var(--text-secondary);align-self:center;">
                            La modification est globale. Recharge automatique apres sauvegarde.
                        </span>
                    </div>
                </form>
            </div>
        </section>
    `;
}

function initAdministrationBrandSettingsBlock() {
    var form = document.getElementById('adminBrandForm');
    if (!form) return;
    var displayInput = document.getElementById('adminBrandDisplayName');
    var codeInput = document.getElementById('adminBrandProductCode');
    var longInput = document.getElementById('adminBrandLongName');
    var saveBtn = document.getElementById('adminBrandSaveBtn');
    var resetBtn = document.getElementById('adminBrandResetBtn');
    var brandApi = (typeof window !== 'undefined' && window.__APP_BRAND__) ? window.__APP_BRAND__ : null;
    if (!brandApi || typeof brandApi.getBrandConfig !== 'function') return;

    var cfg = brandApi.getBrandConfig();
    if (displayInput) displayInput.value = cfg.APP_DISPLAY_NAME || '';
    if (codeInput) codeInput.value = cfg.APP_PRODUCT_CODE || '';
    if (longInput) longInput.value = cfg.APP_LONG_NAME || '';

    if (saveBtn) saveBtn.onclick = function() {
        var next = {
            APP_DISPLAY_NAME: displayInput ? displayInput.value : '',
            APP_PRODUCT_CODE: codeInput ? codeInput.value : '',
            APP_LONG_NAME: longInput ? longInput.value : ''
        };
        if (typeof brandApi.setBrandConfig === 'function') {
            brandApi.setBrandConfig(next);
            if (typeof showNotification === 'function') showNotification('Nom de l application mis a jour. Rechargement...', 'success', 1800);
            setTimeout(function() { window.location.reload(); }, 400);
        }
    };

    if (resetBtn) resetBtn.onclick = function() {
        if (typeof brandApi.resetBrandConfig === 'function') {
            brandApi.resetBrandConfig();
            if (typeof showNotification === 'function') showNotification('Nom de l application reinitialise. Rechargement...', 'info', 1800);
            setTimeout(function() { window.location.reload(); }, 400);
        }
    };
}

function initAdminView() {
    console.log('👑 Initialisation vue Administration...');
    
    // Vérifier que l'utilisateur est connecté
    // Recharger depuis le stockage pour éviter des listes/sections "stales"
    // après un changement de société.
    try {
        if (typeof dataManager !== 'undefined' && typeof dataManager.loadFromLocalStorage === 'function') {
            dataManager.loadFromLocalStorage();
        }
    } catch (_) {}
    adminManager.currentAdmin = dataManager.getCurrentAdministrateur();
    if (typeof refreshAdministrationHeroWelcome === 'function') {
        refreshAdministrationHeroWelcome();
    }

    if (!adminManager.currentAdmin) {
        console.error('❌ Aucun utilisateur connecté');
        showAdminAccessDenied();
        return;
    }

    // Vérifier que l'utilisateur est au moins admin
    if (!adminManager.currentAdmin.isAdmin()) {
        console.warn('⚠️ Accès refusé : Rôle Administrateur requis');
        showAdminAccessDenied();
        return;
    }

    // Distinguer Super-Admin et Admin
    if (adminManager.currentAdmin.isSuperAdmin()) {
        // VUE COMPLÈTE SUPER-ADMIN avec sections
        console.log('⭐ Chargement vue Super-Administrateur (accès complet)');
        showAdminSuperView();
        console.log('✅ Vue Super-Admin complète initialisée');
        
    } else {
        // VUE LIMITÉE ADMINISTRATEUR avec sections
        console.log('👑 Chargement vue Administrateur (gestion d\'utilisateurs limitée)');
        showAdminView();
        console.log('✅ Vue Administrateur limitée initialisée');
    }
}

function buildAdminSuperViewMarkup(totalAccounts) {
    return `
        <section class="card" style="margin-bottom:20px;background:linear-gradient(135deg,#0d9488 0%,#0f766e 100%);color:#fff;">
            <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap;">
                <div>
                    <h3 style="margin:0 0 6px 0;color:#fff;">⭐ Super-Administrateur</h3>
                    <p style="margin:0;opacity:.9;">Accès complet - Gestion de tous les comptes et de l'application</p>
                </div>
                <div style="text-align:center;background:rgba(255,255,255,.18);padding:12px 14px;border-radius:10px;min-width:120px;">
                    <div id="adminComptesTotauxCount" style="font-size:30px;font-weight:700;">${totalAccounts}</div>
                    <div style="font-size:12px;">comptes totaux</div>
                </div>
            </div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-body" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <strong style="font-size:14px;">Actions rapides</strong>
                <button id="btnToutCocherAdmin" class="btn btn-primary">✅ Tout cocher</button>
                <button id="btnToutDecocherAdmin" class="btn btn-secondary">❌ Tout décocher</button>
                <button id="btnToggleAllPasswords" class="btn btn-warning" onclick="toggleAllPasswords()">🔐 Afficher tous les mots de passe</button>
                <span class="btn btn-outline" style="cursor:default;">Auto-save activé</span>
                <span id="sectionsAdminActivesCount" style="margin-left:auto;font-size:13px;color:var(--text-secondary);">0/4 sections activées</span>
            </div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header"><h4 style="margin:0;">📊 Statistiques Globales</h4></div>
            <div class="card-body admin-stats-always-visible"><div id="adminGlobalStats"></div></div>
        </section>

        ${getAdministrationBrandCardHtml()}

        <section class="card" style="margin-bottom:20px;">
            <div class="card-body" style="display:flex;align-items:center;gap:14px;justify-content:space-between;flex-wrap:wrap;">
                <div>
                    <div style="font-weight:700;">👥 Gestion de Tous les Comptes</div>
                    <div style="font-size:12px;color:var(--text-secondary);">Module dédié pour consulter, filtrer et gérer l'ensemble des comptes.</div>
                </div>
                <a href="#" class="btn btn-primary" onclick="event.preventDefault();if(typeof showView==='function')showView('gestionComptes');">Ouvrir →</a>
            </div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;gap:10px;">
                <h4 style="margin:0;">🧾 Audit / Historique des modifications</h4>
                <a href="#" class="btn btn-outline btn-sm" onclick="event.preventDefault();if(typeof showView==='function')showView('historiqueModifications');">Ouvrir le module</a>
            </div>
            <div class="card-body"><div id="administrationAuditContainer"></div></div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h4 style="margin:0;">🛣️ Demandes de déverrouillage - Frais kilométriques</h4>
                <label style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSectionFraisKm">
                    <span>Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSectionFraisKm-fields" style="display:none;"><div id="adminFraisKmDemandesList"></div></div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
                <h4 style="margin:0;">👥 Gestion de tous les comptes</h4>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                    <input id="adminSearchInput" class="form-input" type="search" placeholder="Rechercher un compte..." style="min-width:240px;">
                    <select id="adminRoleFilter" class="form-select">
                        <option value="all">Tous les rôles</option>
                        <option value="admin">Administrateurs</option>
                        <option value="user">Utilisateurs</option>
                    </select>
                    <select id="adminStatusFilter" class="form-select">
                        <option value="all">Tous statuts</option>
                        <option value="active">Actifs (7j)</option>
                        <option value="inactive">Inactifs</option>
                    </select>
                </div>
            </div>
            <div class="card-body"><div id="adminAccountsList"></div></div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h4 style="margin:0;">🔧 Données Système</h4>
                <label style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection4">
                    <span>Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection4-fields" style="display:none;">
                <div style="display:grid;gap:10px;">
                    <button class="btn btn-outline" onclick="exportAllData()">📤 Exporter toutes les données</button>
                    <button class="btn btn-outline" onclick="viewSystemLogs()">📋 Voir les logs système</button>
                    <button class="btn btn-danger" onclick="clearAllData()">🗑️ Effacer toutes les données</button>
                </div>
            </div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h4 style="margin:0;">⚠️ Zone de Réinitialisation</h4>
                <label style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection5">
                    <span>Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection5-fields" style="display:none;">
                <p style="font-size:13px;color:var(--text-secondary);">Actions irréversibles : utilisez avec prudence.</p>
                <div style="display:grid;gap:10px;">
                    <button onclick="resetAccounts()" class="btn btn-warning">🔄 Réinitialiser tous les comptes</button>
                    <button onclick="resetAll()" class="btn btn-danger">🗑️ Réinitialisation complète</button>
                </div>
            </div>
        </section>
    `;
}

/**
 * Afficher la vue Super-Admin avec sections à cocher
 */
function showAdminSuperView() {
    const mainContainer = document.getElementById('administrationView');
    if (!mainContainer) return;

    // Données déjà rechargées dans initAdminView() — évite un double parse localStorage coûteux
    loadAllAccounts();
    const myUsers = getMyManagedUsers();
    const contentTarget = mainContainer.querySelector('#administrationContentContainer');
    const injectTarget = contentTarget || mainContainer;
    injectTarget.innerHTML = buildAdminSuperViewMarkup(fusionnerComptesMemePersonne(adminManager.allAccounts).length);
    setupAdminSectionToggles();
    setTimeout(function() {
        displayGlobalStatistics({ skipDataReload: true });
        displayAccountsList();
        initAdminFilters();
        if (document.getElementById('adminFraisKmDemandesList')) displayFraisKmDemandes();
        initAdministrationAjouterSocieteBlock();
        initAdministrationBrandSettingsBlock();
    }, 0);
    return;
    
    injectTarget.innerHTML = `
        <!-- En-tête -->
        <div style="background: linear-gradient(135deg, #0d9488 0%, #0f766e 100%); padding: 20px; border-radius: 12px; margin-bottom: 24px; color: white;">
            <div style="display: flex; gap: 16px; align-items: center;">
                <span style="font-size: 48px;">⭐</span>
                <div style="flex: 1;">
                    <h3 style="color: white; margin: 0 0 8px 0; font-size: 20px;">Super-Administrateur</h3>
                    <div style="font-size: 15px; opacity: 0.9;">
                        <strong>Accès complet</strong> - Gestion de tous les comptes et de l'application
                    </div>
                </div>
                <div style="background: rgba(255,255,255,0.2); padding: 16px; border-radius: 8px; text-align: center;">
                    <div id="adminComptesTotauxCount" style="font-size: 32px; font-weight: 700;">${fusionnerComptesMemePersonne(adminManager.allAccounts).length}</div>
                    <div style="font-size: 12px; opacity: 0.9;">comptes totaux</div>
                </div>
            </div>
        </div>

        <!-- Boutons de contrôle global -->
        <div class="actions-card" style="padding: 20px; border-radius: var(--border-radius-lg); margin-bottom: 24px; background: linear-gradient(135deg, rgba(13, 148, 136, 0.1) 0%, rgba(8, 145, 178, 0.1) 100%); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 2px solid rgba(13, 148, 136, 0.25); box-shadow: var(--shadow-lg), 0 8px 20px rgba(13, 148, 136, 0.2); display: flex; gap: 16px; align-items: center; flex-wrap: wrap; position: relative; overflow: hidden; transition: var(--transition);">
            <div style="position: absolute; top: 0; left: 0; right: 0; height: 3px; background: linear-gradient(90deg, #0d9488 0%, #0891b2 100%); opacity: 0.8;"></div>
            <div style="display: flex; align-items: center; gap: 12px; position: relative; z-index: 1;">
                <span style="font-size: 22px; filter: drop-shadow(0 2px 6px rgba(13, 148, 136, 0.4));">⚡</span>
                <span style="font-size: 15px; font-weight: 700; color: #0d9488; letter-spacing: 0.3px;">Actions rapides</span>
            </div>
            <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap; position: relative; z-index: 1;">
                <button id="btnToutCocherAdmin" class="btn btn-primary" style="font-size: 14px; font-weight: 600; padding: 10px 18px; border-radius: var(--border-radius); box-shadow: var(--shadow), 0 4px 12px rgba(13, 148, 136, 0.3);">
                    ✅ Tout cocher
                </button>
                <button id="btnToutDecocherAdmin" class="btn btn-secondary" style="font-size: 14px; font-weight: 600; padding: 10px 18px; border-radius: var(--border-radius);">
                    ❌ Tout décocher
                </button>
                <button id="btnToggleAllPasswords" class="btn btn-warning" onclick="toggleAllPasswords()" style="font-size: 14px; font-weight: 600; padding: 10px 18px; border-radius: var(--border-radius);">
                    🔐 Afficher tous les mots de passe
                </button>
                <span class="btn btn-outline" style="font-size: 14px; font-weight: 600; padding: 10px 18px; border-radius: var(--border-radius); cursor: default;">Auto-save activé</span>
            </div>
            <span style="margin-left: auto; font-size: 13px; font-weight: 600; color: var(--text-secondary); background: rgba(255, 255, 255, 0.6); padding: 8px 14px; border-radius: var(--border-radius); border: 1px solid rgba(13, 148, 136, 0.2); position: relative; z-index: 1;" id="sectionsAdminActivesCount">
                0/4 sections activées
            </span>
        </div>

        <!-- SECTION : STATISTIQUES GLOBALES (toujours visible, pas de case à cocher) -->
        <div class="card" style="margin-bottom: 20px;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #ecfdf5; border-bottom: 2px solid #10b981;">
                <h4 style="color: #059669; margin: 0;">📊 Statistiques Globales</h4>
            </div>
            <div class="card-body admin-stats-always-visible" style="display: block;">
                <div id="adminGlobalStats">
                    <!-- Rempli dynamiquement -->
                </div>
            </div>
        </div>

        <!-- SECTION 3 : ACCÈS GESTION DE TOUS LES COMPTES (module séparé) -->
        <div class="card" style="margin-bottom: 20px; border-left: 4px solid #6366f1;">
            <div class="card-body" style="display:flex;align-items:center;gap:18px;padding:20px 24px;">
                <div style="width:48px;height:48px;border-radius:14px;background:linear-gradient(135deg,#6366f1,#8b5cf6);display:flex;align-items:center;justify-content:center;font-size:22px;flex-shrink:0;">👥</div>
                <div style="flex:1;min-width:0;">
                    <div style="font-weight:700;font-size:15px;color:var(--text-primary);">Gestion de Tous les Comptes</div>
                    <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">Consultez et gérez tous les comptes utilisateurs — module dédié réservé aux administrateurs.</div>
                </div>
                <a href="#" class="btn btn-primary" style="flex-shrink:0;white-space:nowrap;" onclick="event.preventDefault();if(typeof showView==='function')showView('gestionComptes');">Ouvrir →</a>
            </div>
        </div>

        <!-- SECTION : DEMANDES DÉVERROUILLAGE FRAIS KM -->
        <div class="card" style="margin-bottom: 20px;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #fef3c7; border-bottom: 2px solid #f59e0b;">
                <h4 style="color: #b45309; margin: 0;">🛣️ Demandes de déverrouillage – Frais kilométriques</h4>
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSectionFraisKm" style="width: 18px; height: 18px; cursor: pointer;">
                    <span style="font-size: 13px; color: #b45309; font-weight: 500;">Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSectionFraisKm-fields" style="display: none;">
                <div id="adminFraisKmDemandesList"></div>
            </div>
        </div>

        <!-- SECTION 5 : DONNÉES SYSTÈME -->
        <div class="card" style="margin-bottom: 20px;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #fef2f2; border-bottom: 2px solid #ef4444;">
                <h4 style="color: #dc2626; margin: 0;">🔧 Données Système</h4>
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection4" style="width: 18px; height: 18px; cursor: pointer;">
                    <span style="font-size: 13px; color: #dc2626; font-weight: 500;">Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection4-fields" style="display: none;">
                <div style="display: grid; gap: 12px;">
                    <button class="btn btn-outline" onclick="exportAllData()" style="justify-content: flex-start;">
                        📤 Exporter toutes les données
                    </button>
                    <button class="btn btn-outline" onclick="viewSystemLogs()" style="justify-content: flex-start;">
                        📋 Voir les logs système
                    </button>
                    <button class="btn btn-danger" onclick="clearAllData()" style="justify-content: flex-start;">
                        🗑️ Effacer toutes les données (DANGEREUX)
                    </button>
                </div>
            </div>
        </div>

        <!-- SECTION 6 : ZONE DE RÉINITIALISATION -->
        <div class="card" style="margin-bottom: 20px; border: 2px solid rgba(239, 68, 68, 0.3); background: linear-gradient(135deg, rgba(239, 68, 68, 0.08) 0%, rgba(220, 38, 38, 0.05) 100%);">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #fef2f2; border-bottom: 2px solid #ef4444;">
                <h4 style="color: #dc2626; margin: 0;">⚠️ Zone de Réinitialisation</h4>
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection5" style="width: 18px; height: 18px; cursor: pointer;">
                    <span style="font-size: 13px; color: #dc2626; font-weight: 500;">Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection5-fields" style="display: none;">
                <p style="margin: 0 0 20px; font-size: 14px; color: var(--text-secondary); line-height: 1.6;">
                    Cette section permet de réinitialiser l'application. <strong>Attention :</strong> Ces actions sont irréversibles et supprimeront toutes vos données.
                </p>
                <div style="display: grid; gap: 12px;">
                    <button onclick="resetAccounts()" class="btn btn-warning" style="padding: 14px 24px; border-radius: 12px; font-weight: 600; font-size: 15px; display: flex; align-items: center; justify-content: center; gap: 10px;">
                        <span>🔄</span>
                        <span>Réinitialiser tous les comptes</span>
                    </button>
                    <button onclick="resetAll()" class="btn btn-danger" style="padding: 16px 28px; border-radius: 12px; font-weight: 700; font-size: 16px; display: flex; align-items: center; justify-content: center; gap: 10px; background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); border: none; color: white;">
                        <span>🗑️</span>
                        <span>Réinitialisation complète (tout supprimer)</span>
                    </button>
                </div>
                <div style="margin-top: 16px; padding: 12px; background: rgba(239, 68, 68, 0.1); border-radius: 8px; border-left: 3px solid #ef4444;">
                    <p style="margin: 0; font-size: 12px; color: #991b1b; line-height: 1.5;">
                        <strong>⚠️ Avertissement :</strong> La réinitialisation complète supprimera définitivement tous les comptes, toutes les données de sociétés, tous les EXERCICES et toutes les configurations. Le compte Super-Administrateur sera recréé avec les identifiants par défaut (superadmin / SuperAdmin2024!).
                    </p>
                </div>
            </div>
        </div>
    `;
    
    // Configurer les cases à cocher
    setupAdminSectionToggles();
    
    setTimeout(function() {
        displayGlobalStatistics({ skipDataReload: true });
        displayAccountsList();
        initAdminFilters();
        if (document.getElementById('adminFraisKmDemandesList')) displayFraisKmDemandes();
        initAdministrationAjouterSocieteBlock();
    }, 0);
}

/**
 * Afficher les demandes de déverrouillage frais km
 */
function displayFraisKmDemandes() {
    const container = document.getElementById('adminFraisKmDemandesList');
    if (!container) return;
    const SVC = typeof window.FraisKmReminderService !== 'undefined' ? window.FraisKmReminderService : null;
    if (!SVC || !SVC.getDemandesEnAttente) {
        container.innerHTML = '<p style="color:var(--text-secondary);">Module frais km non chargé.</p>';
        return;
    }
    const demandes = SVC.getDemandesEnAttente();
    if (demandes.length === 0) {
        container.innerHTML = '<p style="color:var(--text-secondary);">Aucune demande de déverrouillage en attente.</p>';
        return;
    }
    const fmt = SVC.formatMoisLabel || function(m) { return m; };
    const esc = (s) => (s == null ? '' : String(s)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    container.innerHTML = demandes.map(d => `
        <div class="card" style="margin-bottom:12px;padding:16px;border:1px solid var(--border-color);border-radius:12px;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:12px;">
                <div>
                    <strong>${esc(d.societeLabel || 'Société')}</strong> – ${esc(fmt(d.mois))}<br>
                    <span style="font-size:13px;color:var(--text-secondary);">Demandé par ${esc(d.userLabel || 'Utilisateur')} le ${d.dateDemande ? new Date(d.dateDemande).toLocaleDateString('fr-FR') : ''}</span>
                </div>
                <div style="display:flex;gap:8px;">
                    <button type="button" class="btn btn-success btn-sm" onclick="traiterDemandeFraisKm('${d.id}', true)">✓ Accepter</button>
                    <button type="button" class="btn btn-outline btn-sm" style="border-color:#ef4444;color:#ef4444;" onclick="traiterDemandeFraisKm('${d.id}', false)">✗ Refuser</button>
                </div>
            </div>
        </div>
    `).join('');
}

function traiterDemandeFraisKm(demandeId, accepter) {
    const SVC = typeof window.FraisKmReminderService !== 'undefined' ? window.FraisKmReminderService : null;
    if (!SVC || !SVC.traiterDemande) return;
    SVC.traiterDemande(demandeId, accepter);
    if (typeof showNotification === 'function') {
        showNotification(accepter ? 'Déverrouillage accepté.' : 'Demande refusée.', accepter ? 'success' : 'info', 3000);
    }
    displayFraisKmDemandes();
}

/**
 * Afficher la vue Admin (non super-admin) avec sections
 */
function showAdminView() {
    const mainContainer = document.getElementById('administrationView');
    if (!mainContainer) return;
    
    const myUsers = getMyManagedUsers();
    const contentTarget = mainContainer.querySelector('#administrationContentContainer');
    const injectTarget = contentTarget || mainContainer;
    injectTarget.innerHTML = `
        <section class="card" style="margin-bottom:20px;background:linear-gradient(135deg,#3b82f6 0%,#2563eb 100%);color:#fff;">
            <div class="card-body" style="display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;">
                <div>
                    <h3 style="margin:0 0 6px 0;color:#fff;">👑 Panneau Administrateur</h3>
                    <p style="margin:0;opacity:.9;">Gestion de votre organisation - utilisateurs et configuration</p>
                </div>
                <div style="text-align:center;background:rgba(255,255,255,.18);padding:12px 14px;border-radius:10px;min-width:120px;">
                    <div style="font-size:30px;font-weight:700;">${myUsers.length}</div>
                    <div style="font-size:12px;">utilisateurs gérés</div>
                </div>
            </div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-body" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
                <strong style="font-size:14px;">Actions rapides</strong>
                <button id="btnToutCocherAdmin" class="btn btn-primary">✅ Tout cocher</button>
                <button id="btnToutDecocherAdmin" class="btn btn-secondary">❌ Tout décocher</button>
                <span class="btn btn-outline" style="cursor:default;">Auto-save activé</span>
                <span id="sectionsAdminActivesCount" style="margin-left:auto;font-size:13px;color:var(--text-secondary);">0/3 sections activées</span>
            </div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-body" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;">
                <div style="border:1px solid var(--border-color);border-radius:10px;padding:14px;">
                    <div style="font-weight:700;margin-bottom:6px;">👥 Gestion des comptes</div>
                    <div style="font-size:12px;color:var(--text-secondary);margin-bottom:10px;">Accéder au module complet de gestion des comptes.</div>
                    <a href="#" class="btn btn-primary btn-sm" onclick="event.preventDefault();if(typeof showView==='function')showView('gestionComptes');">Ouvrir</a>
                </div>
                <div style="border:1px solid var(--border-color);border-radius:10px;padding:14px;">
                    <div style="font-weight:700;margin-bottom:6px;">🧾 Historique des modifications</div>
                    <div style="font-size:12px;color:var(--text-secondary);margin-bottom:10px;">Consulter l’historique et la traçabilité des actions.</div>
                    <a href="#" class="btn btn-outline btn-sm" onclick="event.preventDefault();if(typeof showView==='function')showView('historiqueModifications');">Ouvrir</a>
                </div>
            </div>
        </section>

        ${getAdministrationBrandCardHtml()}

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h4 style="margin:0;">➕ Créer un Nouvel Utilisateur</h4>
                <label style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection1">
                    <span>Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection1-fields" style="display:none;">${generateCreateUserForm()}</div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h4 style="margin:0;">👥 Mes Utilisateurs (${myUsers.length})</h4>
                <label style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection3">
                    <span>Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection3-fields" style="display:none;">
                <div id="myUsersListContainer">${displayMyUsers(myUsers)}</div>
            </div>
        </section>

        <section class="card" style="margin-bottom:20px;">
            <div class="card-header" style="display:flex;justify-content:space-between;align-items:center;">
                <h4 style="margin:0;">🛣️ Demandes de déverrouillage - Frais kilométriques</h4>
                <label style="display:flex;align-items:center;gap:8px;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSectionFraisKm">
                    <span>Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSectionFraisKm-fields" style="display:none;"><div id="adminFraisKmDemandesList"></div></div>
        </section>
    `;
    setupAdminSectionToggles();
    setTimeout(function() {
        initAdminFilters();
        if (document.getElementById('adminFraisKmDemandesList')) displayFraisKmDemandes();
        initAdministrationAjouterSocieteBlock();
        initAdministrationBrandSettingsBlock();
    }, 0);
    return;
    
    injectTarget.innerHTML = `
        <!-- En-tête -->
        <div style="background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); padding: 20px; border-radius: 12px; margin-bottom: 24px; color: white;">
            <div style="display: flex; gap: 16px; align-items: center;">
                <span style="font-size: 48px;">👑</span>
                <div style="flex: 1;">
                    <h3 style="color: white; margin: 0 0 8px 0; font-size: 20px;">Panneau Administrateur</h3>
                    <div style="font-size: 15px; opacity: 0.9;">
                        <strong>Gestion de votre organisation</strong> - Utilisateurs et configuration
                    </div>
                </div>
                <div style="background: rgba(255,255,255,0.2); padding: 16px; border-radius: 8px; text-align: center;">
                    <div style="font-size: 32px; font-weight: 700;">${myUsers.length}</div>
                    <div style="font-size: 12px; opacity: 0.9;">utilisateurs gérés</div>
                </div>
            </div>
        </div>

        <!-- Boutons de contrôle global -->
        <div style="background: white; padding: 16px; border-radius: 8px; margin-bottom: 20px; border: 2px solid #e5e7eb; display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
            <span style="font-size: 14px; font-weight: 600; color: var(--text-primary);">Actions rapides :</span>
            <button id="btnToutCocherAdmin" class="btn btn-primary" style="font-size: 14px;">
                ✅ Tout cocher
            </button>
            <button id="btnToutDecocherAdmin" class="btn btn-secondary" style="font-size: 14px;">
                ❌ Tout décocher
            </button>
            <span class="btn btn-outline" style="font-size: 14px; font-weight: 600; padding: 10px 18px; border-radius: var(--border-radius); cursor: default;">Auto-save activé</span>
            <span style="margin-left: auto; font-size: 13px; color: var(--text-secondary);" id="sectionsAdminActivesCount">
                0/3 sections activées
            </span>
        </div>

        <!-- SECTION 1 : CRÉER UN UTILISATEUR -->
        <div class="card" style="margin-bottom: 20px;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #ecfdf5; border-bottom: 2px solid #10b981;">
                <h4 style="color: #059669; margin: 0;">➕ Créer un Nouvel Utilisateur</h4>
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection1" style="width: 18px; height: 18px; cursor: pointer;">
                    <span style="font-size: 13px; color: #059669; font-weight: 500;">Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection1-fields" style="display: none;">
                ${generateCreateUserForm()}
            </div>
        </div>

        <!-- SECTION 2 : MES UTILISATEURS -->
        <div class="card" style="margin-bottom: 20px;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #fef3c7; border-bottom: 2px solid #f59e0b;">
                <h4 style="color: #d97706; margin: 0;">👥 Mes Utilisateurs (${myUsers.length})</h4>
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSection3" style="width: 18px; height: 18px; cursor: pointer;">
                    <span style="font-size: 13px; color: #d97706; font-weight: 500;">Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSection3-fields" style="display: none;">
                <div id="myUsersListContainer">
                    ${displayMyUsers(myUsers)}
                </div>
            </div>
        </div>

        <!-- SECTION : DEMANDES DÉVERROUILLAGE FRAIS KM -->
        <div class="card" style="margin-bottom: 20px;">
            <div class="card-header" style="display: flex; justify-content: space-between; align-items: center; background: #fef3c7; border-bottom: 2px solid #f59e0b;">
                <h4 style="color: #b45309; margin: 0;">🛣️ Demandes de déverrouillage – Frais kilométriques</h4>
                <label style="display: flex; align-items: center; gap: 8px; cursor: pointer; user-select: none;">
                    <input type="checkbox" class="admin-section-toggle" data-section="adminSectionFraisKm" style="width: 18px; height: 18px; cursor: pointer;">
                    <span style="font-size: 13px; color: #b45309; font-weight: 500;">Afficher cette section</span>
                </label>
            </div>
            <div class="card-body adminSectionFraisKm-fields" style="display: none;">
                <div id="adminFraisKmDemandesList"></div>
            </div>
        </div>
    `;
    
    // Configurer les cases à cocher
    setupAdminSectionToggles();
    
    setTimeout(function() {
        initAdminFilters();
        if (document.getElementById('adminFraisKmDemandesList')) displayFraisKmDemandes();
        initAdministrationAjouterSocieteBlock();
    }, 0);
}

/**
 * Générer le formulaire de création d'utilisateur
 */
function generateCreateUserForm() {
    return `
        <form id="createUserForm" onsubmit="handleCreateUser(event)">
            <div class="form-row">
                <div class="form-group">
                    <label for="newUserTitre">Titre <span class="required">*</span></label>
                    <select id="newUserTitre" class="form-select" required>
                        <option value="">Sélectionnez...</option>
                        <option value="M.">Monsieur</option>
                        <option value="Mme">Madame</option>
                    </select>
                </div>
                <div class="form-group">
                    <label for="newUserNom">Nom <span class="required">*</span></label>
                    <input type="text" id="newUserNom" class="form-input" required placeholder="Nom de famille">
                </div>
                <div class="form-group">
                    <label for="newUserPrenom">Prénom <span class="required">*</span></label>
                    <input type="text" id="newUserPrenom" class="form-input" required placeholder="Prénom">
                </div>
            </div>
            
            <div class="form-row">
                <div class="form-group">
                    <label for="newUserEmail">Email</label>
                    <input type="email" id="newUserEmail" class="form-input" placeholder="email@exemple.com">
                </div>
                <div class="form-group">
                    <label for="newUserTelephone">Téléphone</label>
                    <input type="tel" id="newUserTelephone" class="form-input" placeholder="06 12 34 56 78">
                </div>
            </div>

            <div class="form-row">
                <div class="form-group" style="flex: 1;">
                    <label for="newUserAdresse">Adresse</label>
                    <input type="text" id="newUserAdresse" class="form-input" placeholder="Adresse postale">
                </div>
            </div>
            <div class="form-row">
                <div class="form-group">
                    <label for="newUserCodePostal">Code postal</label>
                    <input type="text" id="newUserCodePostal" class="form-input" placeholder="75001" maxlength="10">
                </div>
                <div class="form-group">
                    <label for="newUserVille">Ville</label>
                    <input type="text" id="newUserVille" class="form-input" placeholder="Paris">
                </div>
            </div>
            
            <div class="form-row">
                <div class="form-group">
                    <label for="newUserPassword">Mot de passe <span class="required">*</span></label>
                    <input type="password" id="newUserPassword" class="form-input" required placeholder="Minimum 4 caractères" minlength="4">
                </div>
            </div>
            <p style="font-size: 12px; color: var(--text-secondary); margin: -8px 0 12px;">La connexion se fait via l'adresse email renseignée ci-dessus.</p>
            
            <div class="form-group">
                <label style="font-weight: 600; margin-bottom: 12px; display: block;">
                    🔐 Droits d'accès pour cet utilisateur
                </label>
                <div style="display: grid; gap: 12px;">
                    ${generatePermissionsCheckboxes()}
                </div>
            </div>
            
            <button type="submit" class="btn btn-success btn-lg" style="margin-top: 20px;">
                ➕ Créer l'utilisateur
            </button>
        </form>
    `;
}

/**
 * Générer les checkboxes de permissions
 */
function generatePermissionsCheckboxes() {
    const permissions = [
        { value: 'juridique', icon: '⚖️', label: 'Informations Juridiques', desc: 'Gestion juridique de la société' },
        { value: 'social', icon: '👷', label: 'Informations Sociales', desc: 'Gestion RH et social' },
        { value: 'fiscal', icon: '💰', label: 'Informations Fiscales', desc: 'Gestion fiscale et TVA' },
        { value: 'associes', icon: '👥', label: 'Associés', desc: 'Gestion des associés' },
        { value: 'exercices', icon: '📊', label: 'EXERCICES', desc: 'Création et gestion d\'exercices' }
    ];
    
    return permissions.map(perm => `
        <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid transparent; transition: all 0.2s;">
            <input type="checkbox" name="userPermissions" value="${perm.value}" style="width: 18px; height: 18px; margin-top: 2px;">
            <div>
                <div style="font-weight: 600; color: var(--text-primary);">${perm.icon} ${perm.label}</div>
                <div style="font-size: 12px; color: var(--text-secondary);">${perm.desc}</div>
            </div>
        </label>
    `).join('');
}

/**
 * Générer la section de configuration des champs
 */
function generateFieldsConfigSection() {
    return `
        <!-- Actions rapides -->
        <div style="margin-bottom: 20px; display: flex; gap: 12px; justify-content: space-between; align-items: center; flex-wrap: wrap; padding: 12px; background: #f1f5f9; border-radius: 8px;">
            <div style="display: flex; gap: 8px; align-items: center;">
                <span style="font-weight: 600; color: var(--text-primary); font-size: 13px;">Actions :</span>
                <button class="btn btn-sm btn-outline" onclick="resetFieldsConfiguration()" style="font-size: 13px;">
                    🔄 Réinitialiser
                </button>
                <button class="btn btn-sm btn-outline" onclick="exportFieldsConfiguration()" style="font-size: 13px;">
                    📤 Exporter
                </button>
                <label class="btn btn-sm btn-outline" style="font-size: 13px; margin: 0; cursor: pointer;">
                    📥 Importer
                    <input type="file" accept=".json" onchange="importFieldsConfiguration(event)" style="display: none;">
                </label>
            </div>
        </div>

        <!-- Filtres par catégorie -->
        <div style="margin-bottom: 20px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
            <span style="font-weight: 600; color: var(--text-primary);">Filtrer :</span>
            <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('all')" id="filterAll">Tout</button>
            <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('juridique')" id="filterJuridique">⚖️ Juridique</button>
            <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('social')" id="filterSocial">👷 Social</button>
            <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('fiscal')" id="filterFiscal">💰 Fiscal</button>
            <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('associes')" id="filterAssocies">👥 Associés</button>
        </div>

        <!-- Légende -->
        <div style="background: #f8fafc; padding: 16px; border-radius: 8px; margin-bottom: 20px;">
            <div style="display: flex; gap: 24px; flex-wrap: wrap;">
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="width: 20px; height: 20px; background: #ef4444; border-radius: 4px;"></span>
                    <span style="font-size: 13px; font-weight: 600; color: #ef4444;">Obligatoire</span>
                </div>
                <div style="display: flex; align-items: center; gap: 8px;">
                    <span style="width: 20px; height: 20px; background: #f59e0b; border-radius: 4px;"></span>
                    <span style="font-size: 13px; font-weight: 600; color: #f59e0b;">Recommandé</span>
                </div>
            </div>
        </div>

        <!-- Liste des champs -->
        <div id="fieldsConfigurationList">
            <!-- Rempli par initFieldsConfiguration() -->
        </div>
    `;
}

const ADMIN_SECTIONS_STORAGE_KEY = 'finaxis_admin_sections_state';

function loadAdminSectionsState() {
    try {
        const v = localStorage.getItem(ADMIN_SECTIONS_STORAGE_KEY);
        if (!v) return null;
        if (v === 'all' || v === 'none') return v;
        // Nouveau format : JSON { [sectionName]: boolean }
        const parsed = JSON.parse(v);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
        return null;
    } catch (_) { return null; }
}

function saveAdminSectionsState(modeOrSections) {
    try {
        if (modeOrSections === 'all' || modeOrSections === 'none') {
            localStorage.setItem(ADMIN_SECTIONS_STORAGE_KEY, modeOrSections);
            return;
        }
        if (modeOrSections && typeof modeOrSections === 'object') {
            localStorage.setItem(ADMIN_SECTIONS_STORAGE_KEY, JSON.stringify(modeOrSections));
        }
    } catch (_) {}
}

/**
 * Enregistrer les données Administration (sauvegarde dans localStorage)
 */
function saveAdminData() {
    try {
        if (typeof dataManager === 'undefined' || !dataManager.saveToLocalStorage) {
            if (typeof showNotification === 'function') showNotification('Erreur : DataManager non disponible.', 'error', 3000);
            return;
        }
        const saved = dataManager.saveToLocalStorage();
        if (saved) {
            if (typeof showNotification === 'function') showNotification('✅ Données enregistrées avec succès.', 'success', 3000);
            else if (typeof alerteManager !== 'undefined') alerteManager.afficherSucces('Données enregistrées avec succès.');
            else alert('✅ Données enregistrées avec succès.');
        } else {
            if (typeof showNotification === 'function') showNotification('Erreur lors de l\'enregistrement.', 'error', 3000);
            else alert('Erreur lors de l\'enregistrement.');
        }
    } catch (e) {
        console.error('❌ Erreur saveAdminData:', e);
        if (typeof showNotification === 'function') showNotification('Erreur : ' + (e.message || e), 'error', 4000);
        else alert('Erreur : ' + (e.message || e));
    }
}

window.saveAdminData = saveAdminData;

/**
 * Configurer les cases à cocher pour les sections admin
 */
function setupAdminSectionToggles() {
    const checkboxes = document.querySelectorAll('.admin-section-toggle');
    
    // Fonction pour mettre à jour le compteur
    function updateSectionsCount() {
        const checkedCount = document.querySelectorAll('.admin-section-toggle:checked').length;
        const totalCount = checkboxes.length;
        const countElement = document.getElementById('sectionsAdminActivesCount');
        if (countElement) {
            countElement.textContent = `${checkedCount}/${totalCount} sections activées`;
        }
    }
    
    // Fonction pour basculer une section
    function toggleSection(checkbox, isChecked) {
        const sectionName = checkbox.dataset.section;
        const fieldsContainer = document.querySelector(`.${sectionName}-fields`);
        
        if (fieldsContainer) {
            checkbox.checked = isChecked;
            if (isChecked) {
                fieldsContainer.style.display = 'block';
            } else {
                fieldsContainer.style.display = 'none';
            }
        }
    }
    
    function saveCurrentSectionsState() {
        const state = {};
        checkboxes.forEach(cb => {
            state[cb.dataset.section] = !!cb.checked;
        });
        saveAdminSectionsState(state);
    }

    // Restaurer l'état sauvegardé ; par défaut toutes les sections sont ouvertes
    const savedState = loadAdminSectionsState();
    if (savedState === 'all' || savedState === 'none') {
        const expand = savedState === 'all';
        checkboxes.forEach(cb => toggleSection(cb, expand));
    } else if (savedState && typeof savedState === 'object') {
        checkboxes.forEach(cb => toggleSection(cb, !!savedState[cb.dataset.section]));
    } else {
        checkboxes.forEach(cb => toggleSection(cb, true));
    }
    updateSectionsCount();
    // Déclenchements si sections visibles
    const sectionFraisKm = document.querySelector('.admin-section-toggle[data-section="adminSectionFraisKm"]');
    if (sectionFraisKm && sectionFraisKm.checked && typeof displayFraisKmDemandes === 'function' && document.getElementById('adminFraisKmDemandesList')) displayFraisKmDemandes();
    
    // Gestionnaire pour chaque checkbox
    checkboxes.forEach(checkbox => {
        checkbox.addEventListener('change', function() {
            toggleSection(this, this.checked);
            updateSectionsCount();
            if (this.dataset.section === 'adminSectionFraisKm' && this.checked && typeof displayFraisKmDemandes === 'function') {
                displayFraisKmDemandes();
            }
            saveCurrentSectionsState();
        });
    });
    
    // Bouton "Tout cocher" : tout cocher puis sauvegarder la vue
    const btnToutCocher = document.getElementById('btnToutCocherAdmin');
    if (btnToutCocher) {
        btnToutCocher.addEventListener('click', function() {
            checkboxes.forEach(checkbox => {
                toggleSection(checkbox, true);
            });
            updateSectionsCount();
            saveAdminSectionsState('all');
        });
    }
    
    // Bouton "Tout décocher" : tout décocher puis sauvegarder la vue
    const btnToutDecocher = document.getElementById('btnToutDecocherAdmin');
    if (btnToutDecocher) {
        btnToutDecocher.addEventListener('click', function() {
            checkboxes.forEach(checkbox => {
                toggleSection(checkbox, false);
            });
            updateSectionsCount();
            saveAdminSectionsState('none');
        });
    }
    
    // Initialiser le compteur
    updateSectionsCount();
}

/**
 * Afficher la vue limitée pour les administrateurs (redirige vers showAdminView)
 */
function showAdminLimitedView() {
    // Rediriger vers la nouvelle vue avec sections (Admin non Super-Admin)
    showAdminView();
}

/**
 * Obtenir les utilisateurs gérés par l'admin actuel
 */
function getMyManagedUsers() {
    const allUsers = dataManager.getAllAdministrateurs();

    // Récupérer les utilisateurs créés par cet admin.
    // Correction: inclure aussi les comptes taggés seed (données de test),
    // même si leur createdBy n'est pas cet admin courant.
    const SEED_TAG = 'finaxis_test_seed';
    return allUsers.filter(user => {
        if (!user) return false;
        if (user.id === adminManager.currentAdmin.id) return false;
        var createdByMe = user.createdBy === adminManager.currentAdmin.id;
        var isSeed = user.__seedTag === SEED_TAG;
        return createdByMe || isSeed;
    });
}

// Supprimer le code mort ci-dessous (généré par erreur)
/*
        <!-- En-tête -->
        <div class="card">
            <div class="card-header" style="background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); color: white;">
                <div>
                    <h3 style="color: white; margin: 0;">👑 Panneau Administrateur</h3>
                    <p style="margin: 8px 0 0; opacity: 0.9;">Gestion des utilisateurs de votre organisation</p>
                </div>
            </div>
        </div>

        <!-- Informations sur les permissions -->
        <div class="card">
            <div class="card-body">
                <div style="background: #eff6ff; padding: 16px; border-radius: 8px; border-left: 4px solid #3b82f6;">
                    <div style="display: flex; gap: 16px; align-items: start;">
                        <span style="font-size: 32px;">👑</span>
                        <div style="flex: 1;">
                            <h4 style="margin: 0 0 8px 0; color: #2563eb; font-size: 16px;">Votre rôle : Administrateur</h4>
                            <div style="font-size: 13px; color: var(--text-primary); line-height: 1.6;">
                                ✅ Créer et gérer des utilisateurs de votre organisation<br>
                                ✅ Attribuer des droits d'accès aux utilisateurs<br>
                                ✅ Modifier et supprimer les comptes que vous avez créés<br>
                                ❌ Pas d'accès aux comptes créés par d'autres administrateurs
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>

        <!-- Créer un nouvel utilisateur -->
        <div class="card">
            <div class="card-header" style="background: #ecfdf5; border-bottom: 2px solid #10b981;">
                <h3 style="color: #059669;">➕ Créer un Nouvel Utilisateur</h3>
            </div>
            <div class="card-body">
                <form id="createUserForm" onsubmit="handleCreateUser(event)" style="max-width: 800px;">
                    <div class="form-row">
                        <div class="form-group">
                            <label for="newUserTitre">Titre <span class="required">*</span></label>
                            <select id="newUserTitre" class="form-select" required>
                                <option value="">Sélectionnez...</option>
                                <option value="M.">Monsieur</option>
                                <option value="Mme">Madame</option>
                            </select>
                        </div>
                        <div class="form-group">
                            <label for="newUserNom">Nom <span class="required">*</span></label>
                            <input type="text" id="newUserNom" class="form-input" required placeholder="Nom de famille">
                        </div>
                        <div class="form-group">
                            <label for="newUserPrenom">Prénom <span class="required">*</span></label>
                            <input type="text" id="newUserPrenom" class="form-input" required placeholder="Prénom">
                        </div>
                    </div>
                    
                    <div class="form-row">
                        <div class="form-group">
                            <label for="newUserEmail">Email</label>
                            <input type="email" id="newUserEmail" class="form-input" placeholder="email@exemple.com">
                        </div>
                        <div class="form-group">
                            <label for="newUserTelephone">Téléphone</label>
                            <input type="tel" id="newUserTelephone" class="form-input" placeholder="06 12 34 56 78">
                        </div>
                    </div>

                    <div class="form-row">
                        <div class="form-group" style="flex: 1;">
                            <label for="newUserAdresse">Adresse</label>
                            <input type="text" id="newUserAdresse" class="form-input" placeholder="Adresse postale">
                        </div>
                    </div>
                    <div class="form-row">
                        <div class="form-group">
                            <label for="newUserCodePostal">Code postal</label>
                            <input type="text" id="newUserCodePostal" class="form-input" placeholder="75001" maxlength="10">
                        </div>
                        <div class="form-group">
                            <label for="newUserVille">Ville</label>
                            <input type="text" id="newUserVille" class="form-input" placeholder="Paris">
                        </div>
                    </div>
                    
                    <div class="form-row">
                        <div class="form-group">
                            <label for="newUserPassword">Mot de passe <span class="required">*</span></label>
                            <input type="password" id="newUserPassword" class="form-input" required placeholder="Minimum 4 caractères" minlength="4">
                        </div>
                    </div>
                    <p style="font-size: 12px; color: var(--text-secondary); margin: -8px 0 12px;">La connexion se fait via l'adresse email renseignée ci-dessus.</p>
                    
                    <div class="form-group">
                        <label style="font-weight: 600; margin-bottom: 12px; display: block;">
                            🔐 Droits d'accès pour cet utilisateur
                        </label>
                        <div style="display: grid; gap: 12px;">
                            <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid transparent; transition: all 0.2s;" onmouseover="this.style.borderColor='#3b82f6'" onmouseout="if(!this.querySelector('input').checked) this.style.borderColor='transparent'">
                                <input type="checkbox" name="userPermissions" value="juridique" style="width: 18px; height: 18px; margin-top: 2px;">
                                <div>
                                    <div style="font-weight: 600; color: var(--text-primary);">⚖️ Informations Juridiques</div>
                                    <div style="font-size: 12px; color: var(--text-secondary);">Accès à la gestion des informations juridiques de sa société</div>
                                </div>
                            </label>
                            
                            <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid transparent; transition: all 0.2s;" onmouseover="this.style.borderColor='#10b981'" onmouseout="if(!this.querySelector('input').checked) this.style.borderColor='transparent'">
                                <input type="checkbox" name="userPermissions" value="social" style="width: 18px; height: 18px; margin-top: 2px;">
                                <div>
                                    <div style="font-weight: 600; color: var(--text-primary);">👷 Informations Sociales</div>
                                    <div style="font-size: 12px; color: var(--text-secondary);">Accès à la gestion des ressources humaines et informations sociales</div>
                                </div>
                            </label>
                            
                            <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid transparent; transition: all 0.2s;" onmouseover="this.style.borderColor='#f59e0b'" onmouseout="if(!this.querySelector('input').checked) this.style.borderColor='transparent'">
                                <input type="checkbox" name="userPermissions" value="fiscal" style="width: 18px; height: 18px; margin-top: 2px;">
                                <div>
                                    <div style="font-weight: 600; color: var(--text-primary);">💰 Informations Fiscales</div>
                                    <div style="font-size: 12px; color: var(--text-secondary);">Accès à la gestion fiscale et TVA</div>
                                </div>
                            </label>
                            
                            <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid transparent; transition: all 0.2s;" onmouseover="this.style.borderColor='#8b5cf6'" onmouseout="if(!this.querySelector('input').checked) this.style.borderColor='transparent'">
                                <input type="checkbox" name="userPermissions" value="associes" style="width: 18px; height: 18px; margin-top: 2px;">
                                <div>
                                    <div style="font-weight: 600; color: var(--text-primary);">👥 Associés</div>
                                    <div style="font-size: 12px; color: var(--text-secondary);">Accès à la gestion des associés</div>
                                </div>
                            </label>
                            
                            <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid transparent; transition: all 0.2s;" onmouseover="this.style.borderColor='#ec4899'" onmouseout="if(!this.querySelector('input').checked) this.style.borderColor='transparent'">
                                <input type="checkbox" name="userPermissions" value="exercices" style="width: 18px; height: 18px; margin-top: 2px;">
                                <div>
                                    <div style="font-weight: 600; color: var(--text-primary);">📊 EXERCICES</div>
                                    <div style="font-size: 12px; color: var(--text-secondary);">Accès à la gestion des EXERCICES</div>
                                </div>
                            </label>
                        </div>
                        
                        <div style="margin-top: 16px; padding: 12px; background: #fef3c7; border-radius: 8px; border-left: 3px solid #f59e0b;">
                            <div style="font-size: 12px; color: var(--text-primary);">
                                💡 <strong>Astuce :</strong> Si aucun droit n'est sélectionné, l'utilisateur aura accès à toutes les sections.
                            </div>
                        </div>
                    </div>
                    
                    <button type="submit" class="btn btn-success btn-lg" style="margin-top: 20px;">
                        ➕ Créer l'utilisateur
                    </button>
                </form>
            </div>
        </div>

        <!-- Gestion des Champs -->
        <div class="card">
            <div class="card-header" style="background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%); color: white;">
                <div>
                    <h3 style="color: white; margin: 0;">⚙️ Gestion des Champs de Saisie</h3>
                    <p style="margin: 8px 0 0; opacity: 0.9; font-size: 14px;">Configurez l'obligation des champs pour vos utilisateurs</p>
                </div>
            </div>
            <div class="card-body">
                <!-- Actions rapides -->
                <div style="margin-bottom: 20px; display: flex; gap: 12px; justify-content: space-between; align-items: center; flex-wrap: wrap; padding: 12px; background: #f1f5f9; border-radius: 8px;">
                    <div style="display: flex; gap: 8px; align-items: center;">
                        <span style="font-weight: 600; color: var(--text-primary); font-size: 13px;">Actions :</span>
                        <button class="btn btn-sm btn-outline" onclick="resetFieldsConfiguration()" style="font-size: 13px;">
                            🔄 Réinitialiser
                        </button>
                        <button class="btn btn-sm btn-outline" onclick="exportFieldsConfiguration()" style="font-size: 13px;">
                            📤 Exporter
                        </button>
                        <label class="btn btn-sm btn-outline" style="font-size: 13px; margin: 0; cursor: pointer;">
                            📥 Importer
                            <input type="file" accept=".json" onchange="importFieldsConfiguration(event)" style="display: none;">
                        </label>
                    </div>
                </div>

                <!-- Filtres par catégorie -->
                <div style="margin-bottom: 20px; display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
                    <span style="font-weight: 600; color: var(--text-primary);">Filtrer par catégorie :</span>
                    <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('all')" id="filterAll">Tout</button>
                    <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('juridique')" id="filterJuridique">⚖️ Juridique</button>
                    <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('social')" id="filterSocial">👷 Social</button>
                    <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('fiscal')" id="filterFiscal">💰 Fiscal</button>
                    <button class="btn btn-sm btn-outline" onclick="filterFieldsByCategory('associes')" id="filterAssocies">👥 Associés</button>
                </div>

                <!-- Légende -->
                <div style="background: #f8fafc; padding: 16px; border-radius: 8px; margin-bottom: 20px;">
                    <div style="display: flex; gap: 24px; flex-wrap: wrap;">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="width: 20px; height: 20px; background: #ef4444; border-radius: 4px; display: inline-block;"></span>
                            <span style="font-size: 13px; font-weight: 600; color: #ef4444;">Obligatoire</span>
                            <span style="font-size: 12px; color: var(--text-secondary);">(champ requis)</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="width: 20px; height: 20px; background: #f59e0b; border-radius: 4px; display: inline-block;"></span>
                            <span style="font-size: 13px; font-weight: 600; color: #f59e0b;">Recommandé</span>
                            <span style="font-size: 12px; color: var(--text-secondary);">(conseillé de remplir)</span>
                        </div>
                    </div>
                </div>

                <!-- Liste des champs configurables -->
                <div id="fieldsConfigurationList">
                    <!-- Rempli dynamiquement -->
                </div>
            </div>
        </div>

        <!-- Liste des utilisateurs gérés -->
        <div class="card">
            <div class="card-header">
                <h3>👥 Mes Utilisateurs (${myUsers.length})</h3>
            </div>
            <div class="card-body">
                <div id="myUsersListContainer">
                    ${displayMyUsers(myUsers)}
                </div>
            </div>
        </div>
    `;
    
    // Initialiser la gestion des champs après le rendu
    setTimeout(() => {
        initFieldsConfiguration();
    }, 100);
}

/**
 * Afficher la liste des utilisateurs gérés
 */
function displayMyUsers(users) {
    if (users.length === 0) {
        return `
            <div style="text-align: center; padding: 40px; color: var(--text-secondary);">
                <div style="font-size: 48px; margin-bottom: 16px;">👥</div>
                <h4 style="color: var(--text-primary); margin-bottom: 8px;">Aucun utilisateur créé</h4>
                <p style="margin: 0; font-size: 14px;">Créez votre premier utilisateur en utilisant le formulaire ci-dessus.</p>
            </div>
        `;
    }
    
    return users.map((user, index) => {
        const permissions = user.permissions || [];
        const hasAllPermissions = permissions.length === 0;
        const isCurrentAdmin = user.id === adminManager.currentAdmin.id;
        
        // Déterminer le badge de rôle
        let roleBadge = '';
        if (user.isSuperAdmin && user.isSuperAdmin()) {
            roleBadge = '<span style="background: linear-gradient(135deg, #0d9488 0%, #0f766e 100%); color: white; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600;">⭐ Super-Admin</span>';
        } else if (user.role === 'admin') {
            roleBadge = '<span style="background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); color: white; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600;">👑 Admin</span>';
        } else {
            roleBadge = '<span style="background: #f1f5f9; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; color: var(--text-primary);">👤 Utilisateur</span>';
        }
        
        return `
            <div class="account-card" style="margin-bottom: 16px; border: 2px solid ${isCurrentAdmin ? '#3b82f6' : 'var(--border-color)'}; border-radius: 12px; padding: 20px; ${isCurrentAdmin ? 'background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);' : ''}">
                <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 16px;">
                    <div style="flex: 1;">
                        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
                            <h4 style="margin: 0; color: var(--text-primary); font-size: 18px;">
                            ${user.dirigeant.getNomComplet()}
                        </h4>
                            ${isCurrentAdmin ? '<span style="background: #3b82f6; color: white; padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 600;">VOUS</span>' : ''}
                        </div>
                        <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 8px;">
                            @${user.username} • ${user.dirigeant.email || 'Pas d\'email'}
                        </div>
                        <div style="margin-top: 8px;">
                            ${roleBadge}
                        </div>
                    </div>
                    ${!isCurrentAdmin ? `
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-sm btn-primary" onclick="editUserPermissions('${user.id}')" title="Modifier les droits">
                            🔐 Droits
                        </button>
                        <button class="btn btn-sm btn-warning" onclick="editUserCredentials('${user.id}')" title="Modifier identifiants">
                            ✏️ Identifiants
                        </button>
                        <button class="btn btn-sm btn-danger" onclick="deleteMyUser('${user.id}')" title="Supprimer">
                            🗑️
                        </button>
                    </div>
                    ` : `
                    <div style="display: flex; gap: 8px;">
                        <button class="btn btn-sm btn-primary" onclick="showView('profile')" title="Voir mon profil">
                            👤 Mon Profil
                        </button>
                    </div>
                    `}
                </div>
                
                <div style="border-top: 1px solid var(--border-color); padding-top: 12px; margin-top: 12px;">
                    <div style="font-weight: 600; font-size: 13px; margin-bottom: 8px; color: var(--text-primary);">
                        🔐 Droits d'accès :
                    </div>
                    <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                        ${isCurrentAdmin 
                            ? '<span style="background: #10b981; color: white; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 600;">✅ Accès complet (Administrateur)</span>'
                            : hasAllPermissions 
                            ? '<span style="background: #10b981; color: white; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 600;">✅ Accès complet</span>'
                            : permissions.map(perm => {
                                const permLabels = {
                                    'juridique': '⚖️ Juridique',
                                    'social': '👷 Social',
                                    'fiscal': '💰 Fiscal',
                                    'associes': '👥 Associés',
                                    'exercices': '📊 EXERCICES'
                                };
                                return `<span style="background: #3b82f6; color: white; padding: 6px 12px; border-radius: 6px; font-size: 12px; font-weight: 600;">${permLabels[perm] || perm}</span>`;
                            }).join('')
                        }
                    </div>
                    ${isCurrentAdmin ? `
                    <div style="margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--border-color);">
                        <div style="font-weight: 600; font-size: 13px; margin-bottom: 8px; color: var(--text-primary);">
                            📧 Informations :
                        </div>
                        <div style="font-size: 13px; color: var(--text-secondary); line-height: 1.8;">
                            <div><strong>Email :</strong> ${user.dirigeant.email || 'Non renseigné'}</div>
                            <div><strong>Téléphone :</strong> ${user.dirigeant.telephone || 'Non renseigné'}</div>
                            <div><strong>Date de création :</strong> ${user.dateCreation ? formatDate(user.dateCreation) : '—'}</div>
                            ${user.derniereConnexion ? `<div><strong>Dernière connexion :</strong> ${formatDate(user.derniereConnexion)}</div>` : ''}
                        </div>
                    </div>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');
}

/**
 * Gérer la création d'un utilisateur par un admin
 */
window.handleCreateUser = function(event) {
    event.preventDefault();
    
    console.log('➕ Création d\'un utilisateur par admin...');
    
    // Récupérer les données du formulaire
    const formData = {
        titre: document.getElementById('newUserTitre').value,
        nom: document.getElementById('newUserNom').value.trim(),
        prenom: document.getElementById('newUserPrenom').value.trim(),
        email: document.getElementById('newUserEmail').value.trim(),
        telephone: document.getElementById('newUserTelephone').value.trim(),
        adresse: document.getElementById('newUserAdresse')?.value?.trim() || '',
        codePostal: document.getElementById('newUserCodePostal')?.value?.trim() || '',
        ville: document.getElementById('newUserVille')?.value?.trim() || '',
        password: document.getElementById('newUserPassword').value
    };
    
    // Récupérer les permissions sélectionnées
    const permissionCheckboxes = document.querySelectorAll('input[name="userPermissions"]:checked');
    const permissions = Array.from(permissionCheckboxes).map(cb => cb.value);

    // Ne pas créer de société avec un nom généré automatiquement : l'utilisateur pourra en créer une plus tard (Ma société)
    const societeData = {};

    // Créer l'utilisateur (email = identifiant de connexion)
    const result = dataManager.createAdministrateur(
        formData.email,
        formData.password,
        {
            titre: formData.titre,
            nom: formData.nom,
            prenom: formData.prenom,
            email: formData.email,
            telephone: formData.telephone,
            adresse: formData.adresse,
            codePostal: formData.codePostal,
            ville: formData.ville
        },
        societeData,
        'user' // Toujours créer en tant qu'utilisateur
    );
    
    if (result.success) {
        // Marquer cet utilisateur comme créé par cet admin
        result.admin.createdBy = adminManager.currentAdmin.id;
        result.admin.permissions = permissions;
        dataManager.saveToLocalStorage();
        
        console.log('✅ Utilisateur créé avec succès');
        console.log('   Permissions:', permissions.length > 0 ? permissions : 'Toutes');
        
        // Réinitialiser le formulaire
        document.getElementById('createUserForm').reset();
        
        // Recharger la vue
        showAdminLimitedView();
    }
}

/**
 * Modifier les permissions d'un utilisateur
 */
window.editUserPermissions = function(userId) {
    const user = dataManager.findAdministrateurById(userId);
    if (!user) return;
    
    const currentPermissions = user.permissions || [];
    const hasAllPermissions = currentPermissions.length === 0;
    
    const modal = document.createElement('div');
    modal.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 10000; display: flex; align-items: center; justify-content: center; padding: 20px;';
    modal.innerHTML = `
        <div style="background: white; padding: 32px; border-radius: 16px; max-width: 600px; width: 100%; max-height: 90vh; overflow-y: auto; box-shadow: 0 20px 60px rgba(0,0,0,0.3);">
            <h3 style="margin: 0 0 8px 0; color: var(--text-primary); font-size: 20px;">
                🔐 Modifier les droits d'accès
            </h3>
            <p style="margin: 0 0 20px 0; color: var(--text-secondary); font-size: 14px;">
                ${user.dirigeant.getNomComplet()} (@${user.username})
            </p>
            
            <div style="display: grid; gap: 12px; margin-bottom: 24px;">
                <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid ${currentPermissions.includes('juridique') ? '#3b82f6' : 'transparent'};">
                    <input type="checkbox" id="perm_juridique" value="juridique" ${currentPermissions.includes('juridique') ? 'checked' : ''} style="width: 18px; height: 18px; margin-top: 2px;">
                    <div>
                        <div style="font-weight: 600;">⚖️ Informations Juridiques</div>
                        <div style="font-size: 12px; color: var(--text-secondary);">Gestion juridique de la société</div>
                    </div>
                </label>
                
                <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid ${currentPermissions.includes('social') ? '#10b981' : 'transparent'};">
                    <input type="checkbox" id="perm_social" value="social" ${currentPermissions.includes('social') ? 'checked' : ''} style="width: 18px; height: 18px; margin-top: 2px;">
                    <div>
                        <div style="font-weight: 600;">👷 Informations Sociales</div>
                        <div style="font-size: 12px; color: var(--text-secondary);">Gestion RH et social</div>
                    </div>
                </label>
                
                <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid ${currentPermissions.includes('fiscal') ? '#f59e0b' : 'transparent'};">
                    <input type="checkbox" id="perm_fiscal" value="fiscal" ${currentPermissions.includes('fiscal') ? 'checked' : ''} style="width: 18px; height: 18px; margin-top: 2px;">
                    <div>
                        <div style="font-weight: 600;">💰 Informations Fiscales</div>
                        <div style="font-size: 12px; color: var(--text-secondary);">Gestion fiscale et TVA</div>
                    </div>
                </label>
                
                <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid ${currentPermissions.includes('associes') ? '#8b5cf6' : 'transparent'};">
                    <input type="checkbox" id="perm_associes" value="associes" ${currentPermissions.includes('associes') ? 'checked' : ''} style="width: 18px; height: 18px; margin-top: 2px;">
                    <div>
                        <div style="font-weight: 600;">👥 Associés</div>
                        <div style="font-size: 12px; color: var(--text-secondary);">Gestion des associés</div>
                    </div>
                </label>
                
                <label style="display: flex; align-items: start; gap: 12px; padding: 12px; background: #f8fafc; border-radius: 8px; cursor: pointer; border: 2px solid ${currentPermissions.includes('exercices') ? '#ec4899' : 'transparent'};">
                    <input type="checkbox" id="perm_exercices" value="exercices" ${currentPermissions.includes('exercices') ? 'checked' : ''} style="width: 18px; height: 18px; margin-top: 2px;">
                    <div>
                        <div style="font-weight: 600;">📊 EXERCICES</div>
                        <div style="font-size: 12px; color: var(--text-secondary);">Création et gestion d'exercices</div>
                    </div>
                </label>
            </div>
            
                <div style="background: #e0f2fe; padding: 12px; border-radius: 8px; margin-bottom: 20px;">
                <div style="font-size: 12px; color: #0284c7;">
                    💡 Si aucune case n'est cochée, l'utilisateur n'aura aucun accès aux sections (sauf super-admin/admin).
                </div>
            </div>
            
            <div style="display: flex; gap: 12px;">
                <span class="btn btn-outline btn-full" style="cursor: default;">Auto-save activé</span>
                <button onclick="closePermissionsModal()" class="btn btn-secondary btn-full">
                    Annuler
                </button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    window.currentPermissionsModal = modal;
}

/**
 * Sauvegarder les permissions d'un utilisateur
 */
window.saveUserPermissions = function(userId) {
    const user = dataManager.findAdministrateurById(userId);
    if (!user) return;
    
    // Récupérer les permissions sélectionnées
    const permissions = [];
    ['juridique', 'social', 'fiscal', 'associes', 'exercices'].forEach(perm => {
        const checkbox = document.getElementById(`perm_${perm}`);
        if (checkbox && checkbox.checked) {
            permissions.push(perm);
        }
    });
    
    // Mettre à jour les permissions
    user.permissions = permissions;

    // Mettre à jour les paramètres de l'espace personnel si l'utilisateur a sa propre société
    if (user.societe && typeof user.societe.parametres === 'object') {
        user.societe.parametres.gestionSalaries = permissions.includes('social') ? 'Oui' : 'Non';
        user.societe.parametres.filialesParticipations = permissions.includes('associes') ? 'Oui' : 'Non';
    }

    dataManager.saveToLocalStorage();
    
    console.log('✅ Permissions mises à jour:', permissions.length > 0 ? permissions : 'Toutes');
    
    // Fermer le modal
    closePermissionsModal();
    
    // Recharger la vue
    showAdminLimitedView();
}

window.closePermissionsModal = function() {
    if (window.currentPermissionsModal) {
        window.currentPermissionsModal.remove();
        window.currentPermissionsModal = null;
    }
}

/**
 * Modifier les identifiants d'un utilisateur
 */
window.editUserCredentials = function(userId) {
    const user = dataManager.findAdministrateurById(userId);
    if (!user) return;
    
    const modal = document.createElement('div');
    modal.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 10000; display: flex; align-items: center; justify-content: center;';
    modal.innerHTML = `
        <div style="background: white; padding: 32px; border-radius: 16px; max-width: 500px; box-shadow: 0 20px 60px rgba(0,0,0,0.3);">
            <h3 style="margin: 0 0 8px 0; color: var(--text-primary);">✏️ Modifier les identifiants</h3>
            <p style="margin: 0 0 20px 0; color: var(--text-secondary); font-size: 14px;">
                ${user.dirigeant.getNomComplet()}
            </p>
            
            <div class="form-group">
                <label>Email (identifiant de connexion)</label>
                <input type="text" id="editUserEmail" class="form-input" value="${(user.dirigeant?.email || user.username || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}" readonly style="background: #f1f5f9; cursor: not-allowed;">
                <small style="color: var(--text-secondary); font-size: 12px;">La connexion se fait par email</small>
            </div>
            
            <div class="form-group">
                <label>Nouveau mot de passe (laisser vide pour ne pas changer)</label>
                <input type="password" id="editPassword" class="form-input" placeholder="Nouveau mot de passe">
            </div>
            
            <div style="display: flex; gap: 12px; margin-top: 24px;">
                <span class="btn btn-outline btn-full" style="cursor: default;">Auto-save activé</span>
                <button onclick="closeCredentialsModal()" class="btn btn-secondary btn-full">FERMER</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    window.currentCredentialsModal = modal;
}

window.saveUserCredentials = function(userId) {
    const user = dataManager.findAdministrateurById(userId);
    if (!user) return;
    
    const newPassword = document.getElementById('editPassword')?.value;
    if (newPassword) {
        user.password = newPassword;
    }
    
    dataManager.saveToLocalStorage();
    console.log('✅ Identifiants mis à jour');
    
    closeCredentialsModal();
    showAdminLimitedView();
}

window.closeCredentialsModal = function() {
    if (window.currentCredentialsModal) {
        window.currentCredentialsModal.remove();
        window.currentCredentialsModal = null;
    }
}

/**
 * Supprimer un utilisateur géré
 */
window.deleteMyUser = function(userId) {
    const user = dataManager.findAdministrateurById(userId);
    if (!user) return;
    
    (typeof showModalConfirm === 'function' ? showModalConfirm('⚠️ Supprimer l\'utilisateur ' + user.dirigeant.getNomComplet() + ' ?\n\nCette action est irréversible.', 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
    if (ok) {
        const result = dataManager.deleteAdministrateur(userId);
        
        if (result.success) {
            console.log('✅ Utilisateur supprimé');
            showAdminLimitedView();
        }
    }
    });
}

/**
 * Afficher le message d'accès refusé pour les utilisateurs non-admin
 */
function showAdminAccessDenied() {
    const mainContainer = document.getElementById('administrationView');
    const contentTarget = mainContainer && mainContainer.querySelector('#administrationContentContainer');
    const container = contentTarget || document.getElementById('adminGlobalStats');
    if (!container) return;
    
    // Déterminer le rôle de l'utilisateur
    const userRole = adminManager.currentAdmin.role;
    const isAdmin = adminManager.currentAdmin.isAdmin();
    
    let roleDisplay = 'Utilisateur standard';
    let roleColor = '#64748b';
    let roleIcon = '👤';
    
    if (userRole === 'admin') {
        roleDisplay = 'Administrateur';
        roleColor = '#3b82f6';
        roleIcon = '👑';
    }
    
    const target = contentTarget || (container.closest && container.closest('.view-container'));
    if (target) {
        target.innerHTML = `
            <div style="min-height: 60vh; display: flex; align-items: center; justify-content: center;">
                <div style="text-align: center; max-width: 700px; padding: 40px;">
                    <div style="background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%); width: 120px; height: 120px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin: 0 auto 24px; box-shadow: 0 10px 30px rgba(239, 68, 68, 0.3);">
                        <span style="font-size: 64px;">🔒</span>
                    </div>
                    
                    <h2 style="color: var(--text-primary); font-size: 28px; margin-bottom: 16px; font-weight: 700;">
                        Accès Super-Administrateur Requis
                    </h2>
                    
                    <p style="color: var(--text-secondary); font-size: 16px; line-height: 1.6; margin-bottom: 24px;">
                        Cette section est exclusivement réservée au <strong style="color: #0d9488;">Super-Administrateur</strong> (premier compte créé sur l'application).
                    </p>
                    
                    <div style="background: #fef3c7; padding: 20px; border-radius: 12px; border-left: 4px solid #f59e0b; margin-bottom: 24px; text-align: left;">
                        <div style="font-weight: 600; color: #d97706; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 20px;">ℹ️</span>
                            <span>Informations sur votre compte :</span>
                        </div>
                        <ul style="margin: 0; padding-left: 20px; color: var(--text-primary); line-height: 1.8;">
                            <li><strong>Nom d'utilisateur :</strong> ${adminManager.currentAdmin.username}</li>
                            <li><strong>Rôle actuel :</strong> <span style="color: ${roleColor}; font-weight: 600;">${roleIcon} ${roleDisplay}</span></li>
                            <li><strong>Votre accès :</strong> Gestion de votre espace personnel et de votre société uniquement</li>
                        </ul>
                    </div>
                    
                    <div style="background: #f0fdfa; padding: 20px; border-radius: 12px; border-left: 4px solid #0d9488; text-align: left;">
                        <div style="font-weight: 600; color: #0f766e; margin-bottom: 12px; display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 20px;">👑</span>
                            <span>Accès Super-Administrateur :</span>
                        </div>
                        <ul style="margin: 0; padding-left: 20px; color: var(--text-primary); line-height: 1.8;">
                            <li>✅ Voir et gérer <strong>tous les comptes utilisateurs</strong></li>
                            <li>✅ Promouvoir/Rétrograder des utilisateurs</li>
                            <li>✅ Supprimer des comptes</li>
                            <li>✅ Configurer les champs (obligatoire / recommandé)</li>
                            <li>✅ Accéder aux statistiques globales</li>
                            <li>✅ Exporter/Importer toutes les données</li>
                        </ul>
                    </div>
                    
                    <div style="background: #e0f2fe; padding: 20px; border-radius: 12px; border-left: 4px solid #0ea5e9; text-align: left; margin-top: 20px;">
                        <div style="font-weight: 600; color: #0284c7; margin-bottom: 8px; display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 20px;">💡</span>
                            <span>Information importante :</span>
                        </div>
                        <p style="margin: 0; color: var(--text-primary); line-height: 1.6;">
                            Seul le <strong>premier compte créé</strong> sur cette application a le rôle de Super-Administrateur. 
                            Les autres comptes (y compris les administrateurs) ne peuvent gérer que leur propre espace.
                        </p>
                    </div>
                    
                    <div style="margin-top: 32px;">
                        <button class="btn btn-primary btn-lg" onclick="showView('profile')" style="font-size: 16px; padding: 14px 32px;">
                            👤 Retour à Mon Profil
                        </button>
                    </div>
                </div>
            </div>
        `;
    }
}

// ============================================
// CHARGEMENT DES COMPTES
// ============================================

function loadAllAccounts() {
    console.log('📊 Chargement de tous les comptes...');
    adminManager.allAccounts = dataManager.getAllAdministrateurs();
    console.log('✅ Comptes chargés:', adminManager.allAccounts.length);
}

/**
 * Rafraîchir la section « Gestion de Tous les Comptes » (données à jour)
 */
function refreshGestionComptesSection() {
    if (window.gestionComptesManager && typeof window.gestionComptesManager.refresh === 'function') {
        return window.gestionComptesManager.refresh();
    }
    console.warn('⚠️ gestionComptesManager non disponible (refreshGestionComptesSection)');
}

// Vue Administration : recalcul centralisé des statistiques + listes.
function refreshAdministrationStatistics() {
    if (typeof refreshGestionComptesSection === 'function') refreshGestionComptesSection();
}

/** Mise à jour légère du bandeau (compteur) sans relire le stockage — après initAdminView les données sont déjà en mémoire. */
function refreshAdministrationToolbarCounts() {
    try {
        var mergedCount = fusionnerComptesMemePersonne(adminManager.allAccounts || []).length;
        var elCount = document.getElementById('adminComptesTotauxCount');
        if (elCount) elCount.textContent = String(mergedCount);
        if (typeof updateAdministrationScoreBlock === 'function') updateAdministrationScoreBlock(mergedCount);
    } catch (_) {}
}

// ============================================
// MODULE GESTION DE TOUS LES COMPTES (vue séparée)
// ============================================

/** Injecte le contenu dans gestionComptesView et initialise les filtres. */
function loadGestionComptesView() {
    if (window.gestionComptesManager && typeof window.gestionComptesManager.loadView === 'function') {
        return window.gestionComptesManager.loadView();
    }
    console.warn('⚠️ gestionComptesManager non disponible (loadGestionComptesView)');
}

/** Met à jour la barre de stats du module. */
function _updateGestionComptesStats() {
    var bar = document.getElementById('gestionComptesStatsBar');
    if (!bar || !adminManager.allAccounts) return;
    var all = fusionnerComptesMemePersonne(adminManager.allAccounts);
    var superAdmins = all.filter(function (a) { return a.isSuperAdmin && a.isSuperAdmin(); }).length;
    var admins = all.filter(function (a) { return !(a.isSuperAdmin && a.isSuperAdmin()) && a.isAdmin && a.isAdmin(); }).length;
    var users = all.length - superAdmins - admins;
    bar.innerHTML =
        '<span style="font-weight:700;color:var(--text-primary);">' + all.length + '</span> compte' + (all.length !== 1 ? 's' : '') +
        ' &nbsp;·&nbsp; <span style="color:#6d28d9;">⭐ ' + superAdmins + '</span>' +
        ' &nbsp;·&nbsp; <span style="color:#1d4ed8;">👑 ' + admins + '</span>' +
        ' &nbsp;·&nbsp; <span style="color:#475569;">👤 ' + users + '</span>';
}

/** Exporte la liste des comptes (filtrée selon les sélecteurs actifs) en CSV ou JSON. */
function exportGestionComptes(format) {
    var accounts = fusionnerComptesMemePersonne(adminManager.allAccounts || []);
    var search  = ((document.getElementById('adminSearchInput') || {}).value || '').trim().toLowerCase();
    var roleF   = ((document.getElementById('adminRoleFilter') || {}).value || 'all');
    var statusF = ((document.getElementById('adminStatusFilter') || {}).value || 'all');
    var sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

    var filtered = accounts.filter(function (a) {
        if (roleF === 'super-admin' && !(a.isSuperAdmin && a.isSuperAdmin())) return false;
        if (roleF === 'admin' && ((a.isSuperAdmin && a.isSuperAdmin()) || !(a.isAdmin && a.isAdmin()))) return false;
        if (roleF === 'user' && (a.isAdmin && a.isAdmin())) return false;
        if (statusF !== 'all') {
            var conn = getEffectiveDerniereConnexion(a);
            var active = conn && new Date(conn) >= sevenDaysAgo;
            if (statusF === 'active' && !active) return false;
            if (statusF === 'inactive' && active) return false;
        }
        if (search) {
            var nom = (a.dirigeant ? ((a.dirigeant.prenom || '') + ' ' + (a.dirigeant.nom || '')).trim() : '').toLowerCase();
            var email = ((a.dirigeant && a.dirigeant.email) ? a.dirigeant.email : a.username || '').toLowerCase();
            var socs = (typeof a.getSocietes === 'function' ? a.getSocietes() : (a.societes || []));
            var socStr = socs.map(function (s) { return getSocieteLabelFromSociete(s); }).join(' ').toLowerCase();
            if (!nom.includes(search) && !email.includes(search) && !socStr.includes(search)) return false;
        }
        return true;
    });

    var date = new Date().toISOString().slice(0, 10);

    if (format === 'json') {
        var payload = filtered.map(function (a) {
            var socs = typeof a.getSocietes === 'function' ? a.getSocietes() : (a.societes || []);
            return {
                id: a.id,
                nom: a.dirigeant ? ((a.dirigeant.prenom || '') + ' ' + (a.dirigeant.nom || '')).trim() : '',
                email: (a.dirigeant && a.dirigeant.email) ? a.dirigeant.email : (a.username || ''),
                role: a.role || 'user',
                societes: socs.map(function (s) { return getSocieteLabelFromSociete(s); }),
                dateCreation: a.dateCreation || '',
                derniereConnexion: getEffectiveDerniereConnexion(a) || ''
            };
        });
        var jBlob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        var jA = document.createElement('a'); jA.href = URL.createObjectURL(jBlob);
        jA.download = 'comptes-' + date + '.json'; jA.click(); URL.revokeObjectURL(jA.href);
        if (typeof showNotification === 'function') showNotification(filtered.length + ' comptes exportés (JSON).', 'success', 2500);
        return;
    }

    // CSV
    var rows = [['Nom', 'Email', 'Rôle', 'Sociétés', 'Création', 'Dernière connexion'].join(';')];
    filtered.forEach(function (a) {
        var socs = typeof a.getSocietes === 'function' ? a.getSocietes() : (a.societes || []);
        var conn = getEffectiveDerniereConnexion(a);
        var cols = [
            a.dirigeant ? ((a.dirigeant.prenom || '') + ' ' + (a.dirigeant.nom || '')).trim() : '',
            (a.dirigeant && a.dirigeant.email) ? a.dirigeant.email : (a.username || ''),
            a.role || 'user',
            socs.map(function (s) { return getSocieteLabelFromSociete(s); }).join(', '),
            a.dateCreation ? new Date(a.dateCreation).toLocaleDateString('fr-FR') : '',
            conn ? new Date(conn).toLocaleString('fr-FR') : ''
        ];
        rows.push(cols.map(function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; }).join(';'));
    });
    var cBlob = new Blob(['\uFEFF' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    var cA = document.createElement('a'); cA.href = URL.createObjectURL(cBlob);
    cA.download = 'comptes-' + date + '.csv'; cA.click(); URL.revokeObjectURL(cA.href);
    if (typeof showNotification === 'function') showNotification(filtered.length + ' comptes exportés (CSV).', 'success', 2500);
}

/** Navigue vers le module Gestion de Tous les Comptes. */
window.openGestionComptesSection = function() {
    if (window.gestionComptesManager && typeof window.gestionComptesManager.openView === 'function') {
        return window.gestionComptesManager.openView();
    }
    if (typeof showView === 'function') showView('gestionComptes');
};

// ============================================
// STATISTIQUES GLOBALES
// ============================================

function displayGlobalStatistics(opts) {
    const statsContainer = document.getElementById('adminGlobalStats');
    if (!statsContainer) return;

    const skipReload = opts && opts.skipDataReload === true;
    const stats = calculateGlobalStatistics(skipReload);

    statsContainer.innerHTML = `
        <div class="stats-grid admin-stats-clickable">
            <!-- Total Comptes -->
            <div class="stat-card stat-primary admin-stat-card-clickable" role="button" tabindex="0" title="Cliquer pour ouvrir Gestion de Tous les Comptes" data-open-section="comptes">
                <div class="stat-icon">👥</div>
                <div class="stat-content">
                    <div class="stat-label">Comptes Totaux</div>
                    <div class="stat-value">${stats.totalComptes}</div>
                </div>
            </div>

            <!-- Comptes Actifs -->
            <div class="stat-card stat-success admin-stat-card-clickable" role="button" tabindex="0" title="Cliquer pour ouvrir Gestion de Tous les Comptes" data-open-section="comptes">
                <div class="stat-icon">✅</div>
                <div class="stat-content">
                    <div class="stat-label">Comptes Actifs (7j)</div>
                    <div class="stat-value">${stats.comptesActifs}</div>
                </div>
            </div>

            <!-- Total Sociétés -->
            <div class="stat-card stat-info admin-stat-card-clickable" role="button" tabindex="0" title="Cliquer pour ouvrir Gestion de Tous les Comptes" data-open-section="comptes">
                <div class="stat-icon">🏢</div>
                <div class="stat-content">
                    <div class="stat-label">Sociétés Créées</div>
                    <div class="stat-value">${stats.totalSocietes}</div>
                </div>
            </div>

            <!-- Total Exercices -->
            <div class="stat-card stat-warning admin-stat-card-clickable" role="button" tabindex="0" title="Cliquer pour ouvrir Gestion de Tous les Comptes" data-open-section="comptes">
                <div class="stat-icon">📊</div>
                <div class="stat-content">
                    <div class="stat-label">EXERCICES totaux</div>
                    <div class="stat-value">${stats.totalExercices}</div>
                </div>
            </div>

            <!-- Administrateurs -->
            <div class="stat-card stat-danger admin-stat-card-clickable" role="button" tabindex="0" title="Cliquer pour ouvrir Gestion de Tous les Comptes" data-open-section="comptes">
                <div class="stat-icon">👑</div>
                <div class="stat-content">
                    <div class="stat-label">Administrateurs</div>
                    <div class="stat-value">${stats.totalAdmins}</div>
                </div>
            </div>

            <!-- Taux Complétion -->
            <div class="stat-card stat-secondary admin-stat-card-clickable" role="button" tabindex="0" title="Cliquer pour ouvrir Gestion de Tous les Comptes" data-open-section="comptes">
                <div class="stat-icon">📈</div>
                <div class="stat-content">
                    <div class="stat-label">Taux Complétion</div>
                    <div class="stat-value">${stats.tauxCompletion}%</div>
                </div>
            </div>
        </div>
    `;
    statsContainer.querySelectorAll('.admin-stat-card-clickable').forEach(function (el) {
        el.addEventListener('click', function () { if (typeof window.openGestionComptesSection === 'function') window.openGestionComptesSection(); });
        el.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (typeof window.openGestionComptesSection === 'function') window.openGestionComptesSection(); } });
    });
}

function calculateGlobalStatistics(skipDataReload) {
    if (!skipDataReload) {
        dataManager.loadFromLocalStorage();
        loadAllAccounts();
    } else if (!adminManager.allAccounts || adminManager.allAccounts.length === 0) {
        dataManager.loadFromLocalStorage();
        loadAllAccounts();
    }
    const accounts = fusionnerComptesMemePersonne(adminManager.allAccounts);
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    
    const stats = {
        totalComptes: accounts.length,
        comptesActifs: 0,
        totalSocietes: 0,
        totalExercices: 0,
        totalAdmins: 0,
        tauxCompletion: 0
    };

    let comptesAvecDonnees = 0;

    // Multi-sociétés : compter TOUTES les sociétés gérées par les comptes (pas seulement `account.societe` = société courante)
    // On utilise un Map pour conserver un objet Societe representative.
    const societesByKey = new Map();
    accounts.forEach(account => {
        // Comptes actifs (connectés dans les 7 derniers jours — connexion réelle uniquement)
        const effConn = getEffectiveDerniereConnexion(account);
        if (effConn) {
            const lastConnection = new Date(effConn);
            if (lastConnection > sevenDaysAgo) {
                stats.comptesActifs++;
            }
        }

        // Sociétés (uniques) + complétion (si au moins une société a des données)
        const societes = Array.isArray(account.societes) && account.societes.length > 0
            ? account.societes
            : (account.societe ? [account.societe] : []);

        let hasDonnees = false;
        societes.forEach(s => {
            if (!s) return;
            const key = (s.codeInterne || s.id || s.siret || '').toString().trim();
            if (!key) return;
            societesByKey.set(key, s);

            // Vérifier si des données ont été remplies (au moins une société du compte)
            const exercice = (typeof s.getExerciceActif === 'function') ? s.getExerciceActif() : null;
            if (exercice && exercice.juridique && exercice.juridique.raisonSociale) {
                hasDonnees = true;
            }
        });

        if (hasDonnees) comptesAvecDonnees++;

        // Administrateurs
        if (account.isAdmin && account.isAdmin()) {
            stats.totalAdmins++;
        }
    });

    stats.totalSocietes = societesByKey.size;
    societesByKey.forEach(s => {
        if (!s) return;
        const exercices = (typeof s.getTousLesExercices === 'function') ? s.getTousLesExercices() : s.exercices;
        stats.totalExercices += (exercices && Array.isArray(exercices)) ? exercices.length : 0;
    });

    // Taux de complétion
    stats.tauxCompletion = stats.totalComptes > 0 
        ? Math.round((comptesAvecDonnees / stats.totalComptes) * 100) 
        : 0;

    return stats;
}

// ============================================
// LISTE DES COMPTES (groupée par société)
// ============================================

function renderAccountCard(account) {
    const exercice = account.societe && account.societe.getExerciceActif ? account.societe.getExerciceActif() : null;
    const raisonSociale = exercice && exercice.juridique && exercice.juridique.raisonSociale ? exercice.juridique.raisonSociale : 'Non renseignée';
    const effConn = getEffectiveDerniereConnexion(account);
    const lastConnection = effConn ? formatDate(effConn) : 'Jamais';
    let roleBadge, roleBadgeStyle;
    if (account.isSuperAdmin && account.isSuperAdmin()) {
        roleBadge = '⭐ Super-Admin';
        roleBadgeStyle = 'background: linear-gradient(135deg, #0d9488 0%, #0f766e 100%); color: white;';
    } else if (account.role === 'admin') {
        roleBadge = '👑 Admin';
        roleBadgeStyle = 'background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%); color: white;';
    } else {
        roleBadge = '👤 User';
        roleBadgeStyle = 'background: #94a3b8; color: white;';
    }
    const isSuperAdmin = account.isSuperAdmin && account.isSuperAdmin();
    const isCurrentUser = account.id === adminManager.currentAdmin.id;
    const accountIdAttr = esc(account.id);
    const socCodeCard = getDefaultSocieteCodeForAccess(account);
    const socAttrCard = socCodeCard ? ` data-societe-code="${esc(socCodeCard)}"` : '';
    const nomComplet = account.dirigeant.getNomComplet ? account.dirigeant.getNomComplet() : (account.dirigeant.prenom + ' ' + account.dirigeant.nom);
    const passwordEsc = account.password ? esc(account.password) : '';
    const safeId = 'account-' + (String(account.id).replace(/[^a-zA-Z0-9\-_]/g, '') || 'id');
    return `
        <div class="account-card ${isCurrentUser ? 'account-current' : ''}" style="margin-bottom: 10px;">
            <div class="account-header" style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
                <div class="account-avatar" style="width: 40px; height: 40px; border-radius: 10px; background: linear-gradient(135deg, #0d9488 0%, #0891b2 100%); color: white; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 14px;">${esc(getInitials(account.dirigeant))}</div>
                <div class="account-info" style="flex: 1; min-width: 120px;">
                    <div class="account-name" style="font-weight: 600; font-size: 14px;">${esc(nomComplet)}${isCurrentUser ? ' <span class="badge badge-primary" style="font-size: 10px;">Vous</span>' : ''}</div>
                    <div class="account-username" style="font-size: 12px; color: var(--text-secondary);">@${esc(account.username)}</div>
                    <span style="${roleBadgeStyle} padding: 4px 10px; border-radius: 6px; font-size: 11px; font-weight: 600; display: inline-block; margin-top: 4px;">${esc(roleBadge)}</span>
                </div>
                <div class="account-actions" style="display: flex; gap: 6px; flex-wrap: wrap;">
                    <button class="btn btn-sm btn-primary" data-account-id="${accountIdAttr}" onclick="accessAccount(this.getAttribute('data-account-id'))" title="Accéder">🔓</button>
                    <button class="btn btn-sm btn-secondary" data-account-id="${accountIdAttr}" onclick="viewAccountDetails(this.getAttribute('data-account-id'))" title="Détails">👁️</button>
                    ${!isSuperAdmin ? `<button class="btn btn-sm btn-warning" data-account-id="${accountIdAttr}" onclick="editCredentials(this.getAttribute('data-account-id'))" title="Identifiants">✏️</button><button class="btn btn-sm btn-info" data-account-id="${accountIdAttr}" onclick="changeAccountRole(this.getAttribute('data-account-id'))" title="Rôle">🔄</button><button class="btn btn-sm btn-danger" data-account-id="${accountIdAttr}" onclick="deleteAccount(this.getAttribute('data-account-id'))" title="Supprimer">🗑️</button>` : ''}
                </div>
            </div>
            <div class="account-details" style="display: flex; flex-wrap: wrap; gap: 12px 20px; margin-top: 10px; padding-top: 10px; border-top: 1px solid var(--border-color); font-size: 12px;">
                <span title="Mot de passe"><span style="color: var(--text-secondary);">🔐</span> <span id="password-display-${safeId}" data-password="${passwordEsc}" style="font-family: monospace;">${adminManager.passwordsVisible ? esc(account.password || '') : '••••••••'}</span> <button class="btn btn-xs btn-secondary" data-safe-id="${safeId}" onclick="toggleSinglePassword(this.getAttribute('data-safe-id'))" style="padding: 2px 6px; font-size: 10px;">${adminManager.passwordsVisible ? '🙈' : '👁️'}</button></span>
                <span><span style="color: var(--text-secondary);">🕐</span> ${esc(lastConnection)}</span>
                <span><span style="color: var(--text-secondary);">📅</span> ${esc(formatDate(account.dateCreation))}</span>
            </div>
        </div>
    `;
}

/** Fusionne les comptes super-admin et admin lorsqu'ils correspondent à la même personne (même email). Garde le compte avec le rôle le plus élevé. */
function fusionnerComptesMemePersonne(accounts) {
    const roleOrder = (acc) => (acc.isSuperAdmin && acc.isSuperAdmin()) ? 3 : (acc.isAdmin && acc.isAdmin()) ? 2 : 1;
    const byEmail = new Map();
    accounts.forEach(acc => {
        const email = (acc.dirigeant?.email || '').trim().toLowerCase();
        const key = email || acc.id;
        if (!byEmail.has(key)) {
            byEmail.set(key, acc);
        } else {
            const existing = byEmail.get(key);
            if (roleOrder(acc) > roleOrder(existing)) byEmail.set(key, acc);
        }
    });
    return Array.from(byEmail.values());
}

function getSocieteLabelFromSociete(societe) {
    if (!societe) return 'Sans société';
    const exo = (typeof societe.getExerciceActif === 'function') ? societe.getExerciceActif() : null;
    let label;
    if (exo && exo.juridique && exo.juridique.raisonSociale) label = exo.juridique.raisonSociale;
    else label = (societe.raisonSociale || societe.siret || 'Société sans nom');
    return (typeof label === 'string' ? label : String(label || '')).toUpperCase();
}

function getSocieteLabel(account) {
    // Backward compatible : renvoie la société courante si besoin.
    if (!account || !account.societe) return 'Sans société';
    return getSocieteLabelFromSociete(account.societe);
}

/** Code interne de la société dont le libellé correspond à la colonne du tableau (pour ouvrir l'espace de cette société à l'accès). */
function getCodeInterneForAccountSocieteLabel(account, societeLabel) {
    if (!account || !societeLabel || societeLabel === 'Sans société') return '';
    var societes = typeof account.getSocietes === 'function'
        ? account.getSocietes()
        : (Array.isArray(account.societes) && account.societes.length
            ? account.societes
            : (account.societe ? [account.societe] : []));
    for (var i = 0; i < societes.length; i++) {
        var s = societes[i];
        if (!s) continue;
        if (getSocieteLabelFromSociete(s) === societeLabel) return (s.codeInterne || '');
    }
    return '';
}

/** Société à utiliser pour « Accéder » depuis une carte compte (courante si valide, sinon première). */
function getDefaultSocieteCodeForAccess(account) {
    if (!account || typeof account.getSocietes !== 'function') return '';
    var list = account.getSocietes();
    if (!list.length) return '';
    var cur = account.societeCouranteCodeInterne;
    if (cur && list.some(function(s) { return s && s.codeInterne === cur; })) return cur;
    return list[0].codeInterne || '';
}

function displayAccountsList(filteredAccounts = null) {
    stopAdminSocieteTempsCumuleUpdater();
    var accounts = filteredAccounts || adminManager.allAccounts;
    accounts = fusionnerComptesMemePersonne(accounts);
    var listContainer = document.getElementById('adminAccountsList');
    if (!listContainer) return;

    if (accounts.length === 0) {
        listContainer.innerHTML = '<div class="empty-state" style="text-align:center;padding:48px 24px;color:var(--text-secondary);"><span style="font-size:64px;">👥</span><h3 style="margin:16px 0 8px;">Aucun compte trouvé</h3><p>Aucun compte ne correspond à vos critères de recherche.</p></div>';
        return;
    }

    // Trier : super-admin en premier, puis admin, puis utilisateurs ; par nom ensuite
    var roleOrder = function(acc) {
        return (acc.isSuperAdmin && acc.isSuperAdmin()) ? 0 : (acc.isAdmin && acc.isAdmin()) ? 1 : 2;
    };
    accounts = accounts.slice().sort(function(a, b) {
        var ro = roleOrder(a) - roleOrder(b);
        if (ro !== 0) return ro;
        var na = (a.dirigeant ? ((a.dirigeant.prenom || '') + ' ' + (a.dirigeant.nom || '')).trim() : a.username || '').toLowerCase();
        var nb = (b.dirigeant ? ((b.dirigeant.prenom || '') + ' ' + (b.dirigeant.nom || '')).trim() : b.username || '').toLowerCase();
        return na.localeCompare(nb);
    });

    // Obtenir les sociétés uniques d'un compte
    function getSocietesUniques(account) {
        var societes = typeof account.getSocietes === 'function'
            ? account.getSocietes()
            : (Array.isArray(account.societes) && account.societes.length ? account.societes
               : (account.societe ? [account.societe] : []));
        var seen = new Set();
        return societes.filter(function(s) {
            if (!s) return false;
            var key = String(s.codeInterne || s.id || s.siret || s.raisonSociale || '').trim().toLowerCase();
            if (!key || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    // Ligne société dans la mini-table
    function renderSocRow(account, socCode, societeLabel) {
        var lastConn  = formatDateTime(getEffectiveDerniereConnexion(account, socCode));
        var lastDeco  = formatDateTime(getEffectiveDerniereDeconnexion(account, socCode));
        var cumul     = formatDurationMs(getSocieteConnectionCumulativeMs(socCode));
        var creationDate  = account.dateCreation;
        var creationTitle = 'Création du compte';
        if (socCode && Array.isArray(account.droitsAccesSociete)) {
            var droit = account.droitsAccesSociete.find(function(d) { return d && d.societeCodeInterne === socCode; });
            if (droit && droit.dateAttribution) { creationDate = droit.dateAttribution; creationTitle = 'Ajout de la société'; }
        }
        var socAttr = socCode ? ' data-societe-code="' + esc(socCode) + '"' : '';
        var accBtn = '<button type="button" class="btn btn-xs btn-primary" data-account-id="' + esc(account.id) + '"' + socAttr +
            ' onclick="accessAccount(this.getAttribute(\'data-account-id\'),this.getAttribute(\'data-societe-code\'))" title="Accéder à cet espace">🔓</button>';
        var activeBadge = '<span class="admin-active-session-badge" data-societe-row-code="' + esc(socCode) + '" style="display:none;margin-left:6px;padding:2px 7px;border-radius:999px;background:rgba(16,185,129,0.14);color:#047857;font-size:10px;font-weight:700;">🟢 Actif</span>';
        var socLabel = societeLabel
            ? ('<span style="font-weight:600;">' + esc(societeLabel) + '</span>' + activeBadge)
            : ('<span style="color:var(--text-secondary);font-style:italic;">—</span>');
        return '<tr>' +
            '<td style="padding:9px 12px;border-bottom:1px solid #e2e8f0;vertical-align:middle;">' + socLabel + '</td>' +
            '<td style="padding:9px 12px;border-bottom:1px solid #e2e8f0;text-align:center;white-space:nowrap;color:var(--text-secondary);font-size:12px;">' + esc(lastConn) + '</td>' +
            '<td style="padding:9px 12px;border-bottom:1px solid #e2e8f0;text-align:center;white-space:nowrap;color:var(--text-secondary);font-size:12px;">' + esc(lastDeco) + '</td>' +
            '<td data-societe-cumul-code="' + esc(socCode) + '" style="padding:9px 12px;border-bottom:1px solid #e2e8f0;text-align:center;white-space:nowrap;font-family:monospace;font-weight:600;font-size:12px;">' + esc(cumul) + '</td>' +
            '<td style="padding:9px 12px;border-bottom:1px solid #e2e8f0;text-align:center;white-space:nowrap;color:var(--text-secondary);font-size:12px;" title="' + esc(creationTitle) + '">' + esc(formatDate(creationDate)) + '</td>' +
            '<td style="padding:9px 12px;border-bottom:1px solid #e2e8f0;text-align:center;">' + accBtn + '</td>' +
            '</tr>';
    }

    var html = '<div style="display:flex;flex-direction:column;gap:16px;">';

    accounts.forEach(function(account) {
        var isCurrent  = account.id === adminManager.currentAdmin.id;
        var isSuperAdm = account.isSuperAdmin && account.isSuperAdmin();
        var isAdm      = !isSuperAdm && (account.isAdmin && account.isAdmin());
        var societes   = getSocietesUniques(account);
        var accountIdAttr = esc(account.id);

        // Couleur bordure gauche par rôle
        var accentColor = isSuperAdm ? '#7c3aed' : isAdm ? '#2563eb' : '#475569';
        var headerBg    = isSuperAdm ? 'linear-gradient(90deg,#ede9fe 0%,#f5f3ff 100%)' :
                          isAdm      ? 'linear-gradient(90deg,#dbeafe 0%,#eff6ff 100%)' :
                                       'linear-gradient(90deg,#f1f5f9 0%,#f8fafc 100%)';

        // Rôle badge
        var roleBadge = isSuperAdm
            ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;background:#ede9fe;color:#6d28d9;">⭐ Super-Admin</span>'
            : isAdm
                ? '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;background:#dbeafe;color:#1d4ed8;">👑 Admin</span>'
                : '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;background:#f1f5f9;color:#475569;">👤 Utilisateur</span>';

        // Nom complet + email
        var nomComplet = (account.dirigeant && typeof account.dirigeant.getNomComplet === 'function')
            ? account.dirigeant.getNomComplet()
            : ((account.dirigeant ? ((account.dirigeant.prenom || '') + ' ' + (account.dirigeant.nom || '')).trim() : '') || account.username || '—');
        var email = (account.dirigeant && account.dirigeant.email) ? account.dirigeant.email : (account.username || '');

        // Avatar
        var parts = nomComplet.trim().split(/\s+/).filter(Boolean);
        var initials = parts.length >= 2 ? (parts[0][0] + parts[parts.length - 1][0]).toUpperCase() : (nomComplet || '?').slice(0, 2).toUpperCase();
        var avatarColors = ['#6366f1','#0d9488','#f59e0b','#8b5cf6','#e11d48','#0ea5e9','#10b981'];
        var hc = 0; for (var ci = 0; ci < nomComplet.length; ci++) hc = (hc * 31 + nomComplet.charCodeAt(ci)) | 0;
        var avatarBg = avatarColors[Math.abs(hc) % avatarColors.length];

        // Actions
        var userActions = '<div style="display:flex;gap:6px;align-items:center;">' +
            '<button type="button" class="btn btn-xs btn-secondary" data-account-id="' + accountIdAttr + '" onclick="viewAccountDetails(this.getAttribute(\'data-account-id\'))" title="Détails">👁️</button>' +
            (!isSuperAdm
                ? '<button type="button" class="btn btn-xs btn-warning" data-account-id="' + accountIdAttr + '" onclick="editCredentials(this.getAttribute(\'data-account-id\'))" title="Modifier identifiants">✏️</button>' +
                  '<button type="button" class="btn btn-xs btn-info" data-account-id="' + accountIdAttr + '" onclick="changeAccountRole(this.getAttribute(\'data-account-id\'))" title="Changer le rôle">🔄</button>' +
                  '<button type="button" class="btn btn-xs btn-danger" data-account-id="' + accountIdAttr + '" onclick="deleteAccount(this.getAttribute(\'data-account-id\'))" title="Supprimer">🗑️</button>'
                : '') +
            '</div>';

        // Encart utilisateur (header de la carte)
        var cardHeader =
            '<div style="display:flex;align-items:center;gap:14px;padding:14px 18px;background:' + headerBg + ';border-bottom:1px solid #e2e8f0;">' +
                '<input type="checkbox" class="admin-societe-checkbox" data-account-id="' + accountIdAttr + '" style="width:16px;height:16px;margin:0;flex-shrink:0;" title="Sélectionner">' +
                '<div style="width:42px;height:42px;border-radius:12px;background:' + avatarBg + ';display:flex;align-items:center;justify-content:center;font-size:15px;font-weight:700;color:#fff;flex-shrink:0;">' + esc(initials) + '</div>' +
                '<div style="flex:1;min-width:0;">' +
                    '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
                        '<span style="font-weight:700;font-size:14px;color:var(--text-primary);">' + esc(nomComplet) + (isCurrent ? ' <span style="font-size:11px;color:#6366f1;font-weight:600;">(vous)</span>' : '') + '</span>' +
                        roleBadge +
                    '</div>' +
                    (email ? '<div style="font-size:11px;color:var(--text-secondary);margin-top:2px;font-family:monospace;">' + esc(email) + '</div>' : '') +
                '</div>' +
                userActions +
            '</div>';

        // Mini-tableau sociétés
        var socTableHead =
            '<thead><tr style="background:#f8fafc;">' +
            '<th style="padding:8px 12px;font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.04em;border-bottom:2px solid #e2e8f0;white-space:nowrap;">Société</th>' +
            '<th style="padding:8px 12px;font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.04em;border-bottom:2px solid #e2e8f0;white-space:nowrap;text-align:center;">Dernière connexion</th>' +
            '<th style="padding:8px 12px;font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.04em;border-bottom:2px solid #e2e8f0;white-space:nowrap;text-align:center;">Dernière déconnexion</th>' +
            '<th style="padding:8px 12px;font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.04em;border-bottom:2px solid #e2e8f0;white-space:nowrap;text-align:center;">Temps cumulé</th>' +
            '<th style="padding:8px 12px;font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.04em;border-bottom:2px solid #e2e8f0;white-space:nowrap;text-align:center;">Création</th>' +
            '<th style="padding:8px 12px;font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.04em;border-bottom:2px solid #e2e8f0;white-space:nowrap;text-align:center;">Accès</th>' +
            '</tr></thead>';

        var socRows = '';
        if (societes.length === 0) {
            socRows = '<tr><td colspan="6" style="padding:12px;text-align:center;color:var(--text-secondary);font-style:italic;font-size:12px;">Aucune société associée</td></tr>';
        } else {
            societes.forEach(function(s) {
                var socCode  = s && s.codeInterne ? String(s.codeInterne).trim() : '';
                var socLabel = getSocieteLabelFromSociete(s);
                socRows += renderSocRow(account, socCode, socLabel);
            });
        }

        var cardBody = '<div style="overflow-x:auto;">' +
            '<table style="width:100%;border-collapse:collapse;font-size:13px;">' + socTableHead + '<tbody>' + socRows + '</tbody></table>' +
            '</div>';

        // Carte complète
        var cardStyle = 'border-radius:10px;overflow:hidden;border:1.5px solid ' + (isCurrent ? '#a5b4fc' : '#e2e8f0') + ';border-left:4px solid ' + accentColor + ';background:#fff;box-shadow:0 1px 4px rgba(0,0,0,0.06);';
        if (isCurrent) cardStyle += 'box-shadow:0 0 0 2px rgba(99,102,241,0.15),0 2px 8px rgba(99,102,241,0.08);';

        html += '<div class="admin-user-card" style="' + cardStyle + '">' + cardHeader + cardBody + '</div>';
    });

    html += '</div>';
    listContainer.innerHTML = html;
    startAdminSocieteTempsCumuleUpdater();
}

/**
 * Mettre à jour le compteur + l'état du bouton "Supprimer les sociétés sélectionnées".
 */
function updateAdminSocietesSelectionneesUI() {
    const btn = document.getElementById('btnSupprimerSocietesSelectionnees');
    const countEl = document.getElementById('adminSocietesSelectionneesCount');
    if (!btn || !countEl) return;

    const checkedCount = document.querySelectorAll('#adminAccountsList .admin-societe-checkbox:checked').length;
    countEl.textContent = checkedCount + ' société(s) sélectionnée(s)';
    btn.disabled = checkedCount === 0;

    // Mettre à jour les boutons tout cocher / tout décocher
    const btnAll = document.getElementById('btnToutCocherSocietesSelectionnees');
    const btnNone = document.getElementById('btnToutDecocherSocietesSelectionnees');
    const total = document.querySelectorAll('#adminAccountsList .admin-societe-checkbox').length;
    if (btnAll) btnAll.disabled = checkedCount === total && total > 0;
    if (btnNone) btnNone.disabled = checkedCount === 0;
}

/**
 * Supprimer toutes les sociétés sélectionnées dans "Gestion de Tous les Comptes".
 * - Supprime les sociétés de l'admin "propriétaire" (en tenant compte de `createdBy`).
 */
window.supprimerSocietesSelectionnees = function() {
    const currentAdmin = adminManager.currentAdmin;
    const isSuperAdmin = currentAdmin && (
        (typeof currentAdmin.isSuperAdmin === 'function' && currentAdmin.isSuperAdmin()) ||
        currentAdmin.role === 'super-admin'
    );
    if (!isSuperAdmin) {
        if (typeof showNotification === 'function') showNotification('Action réservée au Super-Administrateur.', 'warning');
        return;
    }

    const checked = Array.from(document.querySelectorAll('#adminAccountsList .admin-societe-checkbox:checked'));
    const selectedLabels = checked.map(cb => cb && cb.dataset ? cb.dataset.societeLabel : '').filter(Boolean);

    if (selectedLabels.length === 0) {
        if (typeof showNotification === 'function') showNotification('Aucune société sélectionnée.', 'info');
        return;
    }

    const labelsText = selectedLabels.slice(0, 5).join(', ') + (selectedLabels.length > 5 ? '...' : '');

    (typeof showModalConfirm === 'function'
        ? showModalConfirm(`⚠️ Supprimer ${selectedLabels.length} société(s) ?\n\nCette action va supprimer les données des sociétés sélectionnées (et donc impacter les comptes qui les partagent).\n\nSociétés (aperçu) : ${labelsText}`, 'Confirmation')
        : Promise.resolve(confirm('Supprimer les sociétés sélectionnées ?'))
    ).then(function(ok) {
        if (!ok) return;

        const labelsSet = new Set(selectedLabels.map(s => String(s).trim()));

        // Pour éviter les oublis, on supprime toujours sur l'admin "propriétaire" (celui qui stocke réellement `societes`).
        (adminManager.allAccounts || []).forEach(function(account) {
            if (!account) return;
            const owner = account.createdBy && typeof dataManager !== 'undefined'
                ? dataManager.findAdministrateurById(account.createdBy)
                : account;
            if (!owner || !Array.isArray(owner.societes) || owner.societes.length === 0) return;

            const toRemove = owner.societes.filter(s => {
                try {
                    const lbl = getSocieteLabelFromSociete(s);
                    return labelsSet.has(lbl);
                } catch (_) {
                    return false;
                }
            });
            if (toRemove.length === 0) return;

            const removedCodes = new Set(toRemove.map(s => s && s.codeInterne).filter(Boolean));

            owner.societes = owner.societes.filter(s => !(s && removedCodes.has(s.codeInterne)));

            if (owner.societeCouranteCodeInterne && removedCodes.has(owner.societeCouranteCodeInterne)) {
                owner.societeCouranteCodeInterne = owner.societes.length > 0 ? owner.societes[0].codeInterne : null;
            }

            if (Array.isArray(owner.droitsAccesSociete)) {
                owner.droitsAccesSociete = owner.droitsAccesSociete.filter(d => d && !removedCodes.has(d.societeCodeInterne));
            }
        });

        if (dataManager.saveToLocalStorage) dataManager.saveToLocalStorage();
        if (typeof refreshGestionComptesSection === 'function') refreshGestionComptesSection();
        // Rafraîchir aussi l'UI courante (pas seulement l'écran Administration)
        try {
            if (typeof window.refreshCurrentView === 'function') window.refreshCurrentView();
        } catch (_) {}
    });
};

window.toutCocherSocietesSelectionnees = function() {
    document.querySelectorAll('#adminAccountsList .admin-societe-checkbox').forEach(cb => {
        cb.checked = true;
    });
    updateAdminSocietesSelectionneesUI();
};

window.toutDecocherSocietesSelectionnees = function() {
    document.querySelectorAll('#adminAccountsList .admin-societe-checkbox').forEach(cb => {
        cb.checked = false;
    });
    updateAdminSocietesSelectionneesUI();
};

window.reinitialiserHorodatagesParSocieteSelectionnees = function() {
    const currentAdmin = adminManager.currentAdmin;
    const isSuperAdmin = currentAdmin && (
        (typeof currentAdmin.isSuperAdmin === 'function' && currentAdmin.isSuperAdmin()) ||
        currentAdmin.role === 'super-admin'
    );
    if (!isSuperAdmin) {
        if (typeof showNotification === 'function') showNotification('Action réservée au Super-Administrateur.', 'warning');
        return;
    }

    const checked = Array.from(document.querySelectorAll('#adminAccountsList .admin-societe-checkbox:checked'));
    const selectedLabels = checked.map(cb => cb && cb.dataset ? cb.dataset.societeLabel : '').filter(Boolean);
    if (selectedLabels.length === 0) {
        if (typeof showNotification === 'function') showNotification('Sélectionnez au moins une société à réinitialiser.', 'info');
        return;
    }

    const labelsText = selectedLabels.slice(0, 5).join(', ') + (selectedLabels.length > 5 ? '...' : '');
    (typeof showModalConfirm === 'function'
        ? showModalConfirm(`🕒 Réinitialiser les horodatages (connexion/déconnexion) pour ${selectedLabels.length} société(s) ?\n\nCette action remettra les dates à "Jamais" dans la gestion des comptes pour les sociétés sélectionnées.\n\nSociétés (aperçu) : ${labelsText}`, 'Confirmation')
        : Promise.resolve(confirm('Réinitialiser les horodatages des sociétés sélectionnées ?'))
    ).then(function(ok) {
        if (!ok) return;

        const labelsSet = new Set(selectedLabels.map(s => String(s).trim()));
        let resetCount = 0;

        (adminManager.allAccounts || []).forEach(function(account) {
            if (!account) return;
            const owner = account.createdBy && typeof dataManager !== 'undefined'
                ? dataManager.findAdministrateurById(account.createdBy)
                : account;
            if (!owner || !Array.isArray(owner.societes) || owner.societes.length === 0) return;

            const codes = owner.societes
                .filter(function(s) {
                    try {
                        return labelsSet.has(getSocieteLabelFromSociete(s));
                    } catch (_) {
                        return false;
                    }
                })
                .map(function(s) { return s && s.codeInterne ? String(s.codeInterne).trim() : ''; })
                .filter(Boolean);

            if (codes.length === 0) return;
            if (!owner.derniereConnexionParSociete || typeof owner.derniereConnexionParSociete !== 'object') owner.derniereConnexionParSociete = {};
            if (!owner.derniereDeconnexionParSociete || typeof owner.derniereDeconnexionParSociete !== 'object') owner.derniereDeconnexionParSociete = {};

            codes.forEach(function(code) {
                delete owner.derniereConnexionParSociete[code];
                delete owner.derniereDeconnexionParSociete[code];
                if (account.id !== owner.id) {
                    if (account.derniereConnexionParSociete && typeof account.derniereConnexionParSociete === 'object') {
                        delete account.derniereConnexionParSociete[code];
                    }
                    if (account.derniereDeconnexionParSociete && typeof account.derniereDeconnexionParSociete === 'object') {
                        delete account.derniereDeconnexionParSociete[code];
                    }
                }
                resetCount += 1;
            });
        });

        if (typeof dataManager !== 'undefined' && dataManager.saveToLocalStorage) dataManager.saveToLocalStorage();
        if (typeof refreshGestionComptesSection === 'function') refreshGestionComptesSection();
        if (typeof showNotification === 'function') showNotification(`Horodatages réinitialisés pour ${selectedLabels.length} société(s).`, 'success');
        try {
            if (typeof window.refreshCurrentView === 'function') window.refreshCurrentView();
        } catch (_) {}
        return resetCount;
    });
};

// ============================================
// ACTIONS SUR LES COMPTES
// ============================================

/**
 * Supprimer tous les associés d'un compte (réservé admin/super-admin).
 * Ignore le taux de complétion — suppression possible quel que soit l'état des fiches.
 */
window.supprimerTousAssociesCompte = function(accountId) {
    const isAdmin = adminManager.currentAdmin && ((adminManager.currentAdmin.isAdmin && adminManager.currentAdmin.isAdmin()) || (adminManager.currentAdmin.isSuperAdmin && adminManager.currentAdmin.isSuperAdmin()));
    if (!isAdmin) {
        if (typeof showNotification === 'function') showNotification('Action réservée aux administrateurs.', 'warning');
        return;
    }
    const account = dataManager.findAdministrateurById(accountId);
    if (!account) {
        if (typeof showNotification === 'function') showNotification('Compte non trouvé.', 'error');
        return;
    }
    if (!account.societe) {
        if (typeof showNotification === 'function') showNotification('Ce compte n\'a pas de société.', 'info');
        return;
    }
    const exercice = account.societe.getExerciceActif ? account.societe.getExerciceActif() : null;
    if (!exercice || !exercice.juridique) {
        if (typeof showNotification === 'function') showNotification('Aucun exercice actif pour ce compte.', 'info');
        return;
    }
    const nb = (exercice.juridique.associes || []).length;
    if (nb === 0) {
        if (typeof showNotification === 'function') showNotification('Aucun associé à supprimer.', 'info');
        return;
    }
    (typeof showModalConfirm === 'function' ? showModalConfirm(`Supprimer les ${nb} associé(s) du compte de ${account.dirigeant ? account.dirigeant.getNomComplet() : account.username} ?\n\nCette action est irréversible et ignore le taux de complétion.`, 'Confirmation') : Promise.resolve(confirm('Supprimer ?'))).then(function(ok) {
    if (!ok) return;
    exercice.juridique.associes = [];
    exercice.juridique.nombreAssocies = 0;
    exercice.juridique.enableAssocies = false;
    if (dataManager.saveToLocalStorage) dataManager.saveToLocalStorage();
    if (typeof showNotification === 'function') showNotification(`${nb} associé(s) supprimé(s).`, 'success');
    loadAllAccounts();
    displayAccountsList();
    });
};

function accessAccount(accountId, societeCodeInterne) {
    console.log('🔓 Accès au compte:', accountId, societeCodeInterne || null);
    var codeSoc = societeCodeInterne && String(societeCodeInterne).trim();
    var msg = 'Voulez-vous accéder à ce compte ? Vous serez déconnecté de votre session actuelle.';
    if (codeSoc) msg += '\n\nLa société courante sera celle de la ligne (espace « Ma société » correspondant).';
    (typeof showModalConfirm === 'function' ? showModalConfirm(msg, 'Confirmation') : Promise.resolve(confirm('Accéder ?'))).then(function(ok) {
    if (!ok) return;
        const result = dataManager.switchToUser(accountId, codeSoc ? { societeCodeInterne: codeSoc } : {});
        
        if (result.success) {
            console.log('✅ Accès au compte réussi');
            showSuccessNotification('Accès au compte réussi ! Redirection...');

            // Synchroniser session dashboard + barres société / exercice (le dataManager est à jour, pas l'UI)
            // switchSocieteCourante avec forceUiRefresh gère la totalité de la mise à jour UI en une seule passe
            // → le setTimeout(refreshCurrentView, 400) précédent a été supprimé (double refresh inutile)
            try {
                var adm = typeof dataManager.getCurrentAdministrateur === 'function' ? dataManager.getCurrentAdministrateur() : null;
                var actualCode = adm && adm.societeCouranteCodeInterne ? String(adm.societeCouranteCodeInterne).trim() : '';
                if (actualCode && typeof window.switchSocieteCourante === 'function') {
                    window.switchSocieteCourante(actualCode, {
                        forceUiRefresh: true,
                        notify: false,
                        warnModal: false,
                        updateNav: true,
                        skipConfirm: true
                    });
                } else if (typeof window.updateAllUIAfterSocieteSwitch === 'function') {
                    window.updateAllUIAfterSocieteSwitch({ updateNav: true, refreshView: true });
                } else if (typeof window.applySessionUiFromCurrentAdmin === 'function') {
                    window.applySessionUiFromCurrentAdmin();
                } else if (typeof window.requestUIRefresh === 'function') {
                    window.requestUIRefresh();
                }
            } catch (e) {
                console.warn('Sync UI après accès compte:', e);
            }
        } else {
            console.error('❌ Erreur accès compte:', result.error);
            showErrorNotification(result.error);
        }
    });
}

function viewAccountDetails(accountId) {
    console.log('👁️ Affichage détails compte:', accountId);
    
    const account = dataManager.findAdministrateurById(accountId);
    if (!account) {
        showErrorNotification('Compte non trouvé');
        return;
    }

    // Créer le modal de détails (fenêtre opaque pour l'accès société)
    const modalHtml = `
        <div class="modal-overlay admin-modal-opaque" id="accountDetailsModal" onclick="closeModal('accountDetailsModal')">
            <div class="modal" style="max-width: 800px; background: #fff; box-shadow: 0 25px 80px rgba(0,0,0,0.5);" onclick="event.stopPropagation()">
                <div class="modal-header">
                    <h3>👤 Détails du Compte</h3>
                    <button class="modal-close" onclick="closeModal('accountDetailsModal')">×</button>
                </div>
                <div class="modal-body" style="max-height: 70vh; overflow-y: auto;">
                    ${generateAccountDetailsHTML(account)}
                </div>
                <div class="modal-footer">
                    <button class="btn btn-secondary" onclick="closeModal('accountDetailsModal')">Fermer</button>
                    <button class="btn btn-primary" onclick="exportAccountData('${accountId}')">📥 Exporter JSON</button>
                </div>
            </div>
        </div>
    `;

    // Ajouter le modal au DOM
    document.body.insertAdjacentHTML('beforeend', modalHtml);
}

function generateAccountDetailsHTML(account) {
    const exercice = account.societe ? account.societe.getExerciceActif() : null;
    
    return `
        <div class="account-details-full">
            <!-- Informations du compte -->
            <div class="details-section">
                <h4>🔐 Informations du Compte</h4>
                <div class="info-grid">
                    <div class="info-item">
                        <label>Username:</label>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <strong>${account.username}</strong>
                        </div>
                    </div>
                    <div class="info-item">
                        <label>Mot de passe:</label>
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span id="password-${account.id}" style="font-family: monospace;">••••••••</span>
                            <button class="btn btn-sm btn-secondary" onclick="togglePassword('${account.id}', '${account.password}')" style="padding: 2px 8px;">
                                👁️ Voir
                            </button>
                        </div>
                    </div>
                    <div class="info-item">
                        <label>Rôle:</label>
                        <div>${account.isAdmin() ? '👑 Administrateur' : '👤 Utilisateur'}</div>
                    </div>
                    <div class="info-item">
                        <label>ID:</label>
                        <div style="font-family: monospace; font-size: 12px;">${account.id}</div>
                    </div>
                    <div class="info-item">
                        <label>Date de création:</label>
                        <div>${formatDate(account.dateCreation)}</div>
                    </div>
                    <div class="info-item">
                        <label>Dernière connexion:</label>
                        <div>${formatDateTime(getEffectiveDerniereConnexion(account, account && account.societeCouranteCodeInterne))}</div>
                    </div>
                    <div class="info-item">
                        <label>Dernière déconnexion:</label>
                        <div>${formatDateTime(getEffectiveDerniereDeconnexion(account, account && account.societeCouranteCodeInterne))}</div>
                    </div>
                </div>
                
                <!-- Bouton de modification des identifiants -->
                ${!account.isSuperAdmin() ? `
                    <div style="margin-top: 16px;">
                        <button class="btn btn-warning" onclick="editCredentials('${account.id}')">
                            ✏️ Modifier les Identifiants
                        </button>
                    </div>
                ` : `
                    <div style="margin-top: 16px; padding: 12px; background: #fef2f2; border-radius: 6px; border-left: 4px solid #ef4444;">
                        <strong style="color: #ef4444;">⚠️ Super-Admin</strong>
                        <p style="margin: 4px 0 0; font-size: 13px; color: var(--text-secondary);">
                            Les identifiants du super-admin ne peuvent pas être modifiés via cette interface pour des raisons de sécurité.
                        </p>
                    </div>
                `}
            </div>

            <!-- Informations du dirigeant -->
            <div class="details-section">
                <h4>👤 Informations Dirigeant</h4>
                <div class="info-grid">
                    <div class="info-item">
                        <label>Nom complet:</label>
                        <div>${account.dirigeant.getNomComplet()}</div>
                    </div>
                    <div class="info-item">
                        <label>Email:</label>
                        <div>${account.dirigeant.email || 'N/A'}</div>
                    </div>
                    <div class="info-item">
                        <label>Téléphone:</label>
                        <div>${account.dirigeant.telephone || 'N/A'}</div>
                    </div>
                </div>
            </div>

            <!-- Informations société = données de « Ma société » (exercice actif = établissement ou société du compte) -->
            ${account.societe ? `
                <div class="details-section">
                    <h4>🏢 Informations Société</h4>
                    <div class="info-grid">
                        <div class="info-item">
                            <label>Raison sociale:</label>
                            <div>${(((exercice && exercice.juridique && exercice.juridique.raisonSociale) || account.societe.raisonSociale || '').trim() || 'Non renseignée').toUpperCase()}</div>
                        </div>
                        <div class="info-item">
                            <label>SIRET:</label>
                            <div>${((exercice && exercice.juridique && exercice.juridique.siret) || account.societe.siret || '').trim() || 'N/A'}</div>
                        </div>
                        <div class="info-item">
                            <label>Nombre d'exercices:</label>
                            <div>${(account.societe.exercices && account.societe.exercices.length) || 0}</div>
                        </div>
                        <div class="info-item">
                            <label>Exercice actif:</label>
                            <div>${exercice ? (exercice.codeExercice || exercice.id || 'N/A') : 'N/A'}</div>
                        </div>
                        ${(function() {
                            const associes = (exercice && exercice.juridique && exercice.juridique.associes) ? exercice.juridique.associes : [];
                            if (associes.length === 0) return '';
                            return `
                        <div class="info-item" style="grid-column: 1 / -1;">
                            <label>👥 Associés (code interne):</label>
                            <div style="margin-top: 8px; display: flex; flex-direction: column; gap: 6px;">
                                ${associes.map((a, i) => {
                                    const nom = (a.nom || '').trim();
                                    const prenom = (a.prenom || '').trim();
                                    const code = (typeof a.toJSON === 'function' ? a.toJSON().codeInterne : a.codeInterne) || '—';
                                    const label = (prenom || nom) ? (prenom + ' ' + nom).trim() : ('Associé ' + (i + 1));
                                    return `<div style="display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: #f9fafb; border-radius: 6px; font-size: 13px;">
                                        <span>${label}</span>
                                        <code style="font-size: 11px; color: var(--text-secondary); font-family: monospace; max-width: 140px; overflow: hidden; text-overflow: ellipsis;" title="${code}">🔑 ${String(code).slice(0, 12)}…</code>
                                    </div>`;
                                }).join('')}
                            </div>
                        </div>
                            `;
                        })()}
                        ${(function() {
                            const etabs = (exercice && exercice.juridique && exercice.juridique.etablissementsSecondaires) ? exercice.juridique.etablissementsSecondaires : [];
                            if (etabs.length === 0) return '';
                            return `
                        <div class="info-item" style="grid-column: 1 / -1;">
                            <label>🏢 Établissements (code interne):</label>
                            <div style="margin-top: 8px; display: flex; flex-direction: column; gap: 6px;">
                                ${etabs.map((e, i) => {
                                    const code = (e && e.codeInterne) || '—';
                                    const label = (e && (e.denomination || '').trim()) || ('Établissement ' + (i + 1));
                                    return `<div style="display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: #f9fafb; border-radius: 6px; font-size: 13px;">
                                        <span>${label}</span>
                                        <code style="font-size: 11px; color: var(--text-secondary); font-family: monospace; max-width: 140px; overflow: hidden; text-overflow: ellipsis;" title="${code}">🔑 ${String(code).slice(0, 12)}…</code>
                                    </div>`;
                                }).join('')}
                            </div>
                        </div>
                            `;
                        })()}
                        ${(function() {
                            const parts = (exercice && exercice.juridique && exercice.juridique.participations) ? exercice.juridique.participations : [];
                            if (parts.length === 0) return '';
                            return `
                        <div class="info-item" style="grid-column: 1 / -1;">
                            <label>🤝 Participations / Filiales (code interne):</label>
                            <div style="margin-top: 8px; display: flex; flex-direction: column; gap: 6px;">
                                ${parts.map((p, i) => {
                                    const code = (p && p.codeInterne) || '—';
                                    const label = (p && (p.societe || '').trim()) || ('Participation ' + (i + 1));
                                    return `<div style="display: flex; align-items: center; justify-content: space-between; padding: 6px 10px; background: #f9fafb; border-radius: 6px; font-size: 13px;">
                                        <span>${label}</span>
                                        <code style="font-size: 11px; color: var(--text-secondary); font-family: monospace; max-width: 140px; overflow: hidden; text-overflow: ellipsis;" title="${code}">🔑 ${String(code).slice(0, 12)}…</code>
                                    </div>`;
                                }).join('')}
                            </div>
                        </div>
                            `;
                        })()}
                    </div>
                    
                    ${(account.societe.exercices && account.societe.exercices.length > 0) ? `
                        <h5 style="margin-top: 16px;">📊 Liste des exercices</h5>
                        <div style="max-height: 200px; overflow-y: auto;">
                            ${(account.societe.exercices || []).map(ex => `
                                <div style="padding: 8px; background: #f9fafb; margin-bottom: 8px; border-radius: 4px;">
                                    <strong>${ex.codeExercice}</strong> - 
                                    ${formatDate(ex.dateDebut)} au ${formatDate(ex.dateFin)}
                                    <span class="badge ${ex.statut === 'ouvert' ? 'badge-success' : 'badge-secondary'}">${ex.statut}</span>
                                    ${ex.id === account.societe.exerciceActifId ? '<span class="badge badge-primary">Actif</span>' : ''}
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
            ` : '<div class="alert alert-info">Aucune société associée à ce compte</div>'}
        </div>
    `;
}

function changeAccountRole(accountId) {
    console.log('🔄 Changement de rôle:', accountId);
    
    const account = dataManager.findAdministrateurById(accountId);
    if (!account) {
        return;
    }

    // Déterminer le rôle actuel et proposer les options
    let currentRoleText = 'Utilisateur';
    if (account.role === 'admin') {
        currentRoleText = 'Administrateur';
    } else if (account.role === 'super-admin') {
        currentRoleText = 'Super-Administrateur';
    }
    
    // Créer un modal de sélection de rôle
    const modal = document.createElement('div');
    modal.style.cssText = 'position: fixed; top: 0; left: 0; right: 0; bottom: 0; background: rgba(0,0,0,0.5); z-index: 10000; display: flex; align-items: center; justify-content: center;';
    modal.innerHTML = `
        <div style="background: white; padding: 32px; border-radius: 16px; max-width: 500px; box-shadow: 0 20px 60px rgba(0,0,0,0.3);">
            <h3 style="margin: 0 0 8px 0; color: var(--text-primary); font-size: 20px;">
                🔄 Changer le rôle
            </h3>
            <p style="margin: 0 0 20px 0; color: var(--text-secondary); font-size: 14px;">
                ${account.dirigeant.getNomComplet()}
            </p>
            
            <div style="margin-bottom: 20px;">
                <div style="font-size: 13px; color: var(--text-secondary); margin-bottom: 12px;">
                    Rôle actuel : <strong style="color: var(--text-primary);">${currentRoleText}</strong>
                </div>
                
                <div style="display: grid; gap: 12px;">
                    <button onclick="applyRoleChange('${accountId}', 'user')" class="btn ${account.role === 'user' ? 'btn-primary' : 'btn-outline'}" style="justify-content: flex-start; padding: 12px 16px;">
                        <span style="font-size: 18px; margin-right: 8px;">👤</span>
                        <div style="text-align: left;">
                            <div style="font-weight: 600;">Utilisateur</div>
                            <div style="font-size: 11px; opacity: 0.8;">Accès à son espace personnel uniquement</div>
                        </div>
                    </button>
                    
                    <button onclick="applyRoleChange('${accountId}', 'admin')" class="btn ${account.role === 'admin' ? 'btn-primary' : 'btn-outline'}" style="justify-content: flex-start; padding: 12px 16px;">
                        <span style="font-size: 18px; margin-right: 8px;">👑</span>
                        <div style="text-align: left;">
                            <div style="font-weight: 600;">Administrateur</div>
                            <div style="font-size: 11px; opacity: 0.8;">Gestion avancée de son espace (pas d'accès aux autres comptes)</div>
                        </div>
                    </button>
                    
                    ${account.role === 'super-admin' ? `
                        <div style="padding: 12px; background: #f0fdfa; border-radius: 8px; border: 2px solid #0d9488;">
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <span style="font-size: 18px;">⭐</span>
                                <div>
                                    <div style="font-weight: 600; color: #0f766e;">Super-Administrateur</div>
                                    <div style="font-size: 11px; color: #0d9488;">Ce rôle ne peut pas être modifié</div>
                                </div>
                            </div>
                        </div>
                    ` : ''}
                </div>
            </div>
            
            <div style="display: flex; gap: 12px; margin-top: 24px;">
                <button onclick="closeRoleModal()" class="btn btn-secondary btn-full">Annuler</button>
            </div>
        </div>
    `;
    
    document.body.appendChild(modal);
    window.currentRoleModal = modal;
}

window.applyRoleChange = function(accountId, newRole) {
    const account = dataManager.findAdministrateurById(accountId);
    if (!account) return;
    
    const roleText = newRole === 'admin' ? 'Administrateur' : 'Utilisateur';
    
        const result = dataManager.changeUserRole(accountId, newRole);
        
        if (result.success) {
            console.log('✅ Rôle changé avec succès');
        
        // Fermer le modal
        closeRoleModal();
            
            // Recharger la liste
            loadAllAccounts();
            displayAccountsList();
            displayGlobalStatistics({ skipDataReload: true });
    }
}

window.closeRoleModal = function() {
    if (window.currentRoleModal) {
        window.currentRoleModal.remove();
        window.currentRoleModal = null;
    }
}

function deleteAccount(accountId) {
    console.log('🗑️ Suppression compte:', accountId);
    
    const account = dataManager.findAdministrateurById(accountId);
    if (!account) {
        showErrorNotification('Compte non trouvé');
        return;
    }

    (typeof showModalConfirm === 'function' ? showModalConfirm(`⚠️ ATTENTION !\n\nÊtes-vous sûr de vouloir supprimer le compte de ${account.dirigeant.getNomComplet()} ?\n\nCette action est IRRÉVERSIBLE et supprimera:\n- Le compte utilisateur\n- Toutes les données de société\n- Tous les exercices associés`, 'Confirmation') : Promise.resolve(confirm('Supprimer le compte ?'))).then(function(ok) {
    if (!ok) return;
        const result = dataManager.deleteAdministrateur(accountId);
        
        if (result.success) {
            console.log('✅ Compte supprimé avec succès');
            showSuccessNotification('Compte supprimé avec succès');
            
            // Recharger la liste
            loadAllAccounts();
            displayAccountsList();
            displayGlobalStatistics({ skipDataReload: true });
        } else {
            console.error('❌ Erreur suppression:', result.error);
            showErrorNotification(result.error);
        }
    });
}

function exportAccountData(accountId) {
    const data = dataManager.exportData(accountId);
    if (!data) {
        showErrorNotification('Impossible d\'exporter les données');
        return;
    }

    // Créer un blob et télécharger
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `compte_${data.username}_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    showSuccessNotification('Export réussi !');
}

// ============================================
// FILTRES ET RECHERCHE
// ============================================

function initAdminFilters() {
    // Recherche
    const searchInput = document.getElementById('adminSearchInput');
    if (searchInput) {
        searchInput.addEventListener('input', handleAdminSearch);
    }

    // Filtres
    const roleFilter = document.getElementById('adminRoleFilter');
    if (roleFilter) {
        roleFilter.addEventListener('change', handleAdminFilter);
    }

    const statusFilter = document.getElementById('adminStatusFilter');
    if (statusFilter) {
        statusFilter.addEventListener('change', handleAdminFilter);
    }
}

function handleAdminSearch(event) {
    const searchTerm = event.target.value.toLowerCase().trim();
    
    const filtered = adminManager.allAccounts.filter(account => {
        const name = account.dirigeant.getNomComplet().toLowerCase();
        const username = account.username.toLowerCase();
        const email = (account.dirigeant && account.dirigeant.email) ? String(account.dirigeant.email).toLowerCase() : '';
        const societes = Array.isArray(account.societes) && account.societes.length > 0
            ? account.societes
            : (account.societe ? [account.societe] : []);
        const societe = societes
            .map(s => getSocieteLabelFromSociete(s))
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
        
        return name.includes(searchTerm) || 
               username.includes(searchTerm) || 
               email.includes(searchTerm) ||
               societe.includes(searchTerm);
    });

    displayAccountsList(filtered);
}

function handleAdminFilter() {
    const roleFilter = document.getElementById('adminRoleFilter').value;
    const statusFilter = document.getElementById('adminStatusFilter').value;
    
    let filtered = [...adminManager.allAccounts];

    // Filtre par rôle
    if (roleFilter !== 'all') {
        filtered = filtered.filter(account => {
            if (roleFilter === 'admin') return account.isAdmin();
            if (roleFilter === 'user') return !account.isAdmin();
            return true;
        });
    }

    // Filtre par statut
    if (statusFilter !== 'all') {
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        filtered = filtered.filter(account => {
            const effConn = getEffectiveDerniereConnexion(account);
            if (statusFilter === 'active') {
                if (!effConn) return false;
                const last = parseDateFlexible(effConn);
                return last ? last > sevenDaysAgo : false;
            }
            if (statusFilter === 'inactive') {
                if (!effConn) return true;
                const last = parseDateFlexible(effConn);
                return last ? last <= sevenDaysAgo : true;
            }
            return true;
        });
    }

    displayAccountsList(filtered);
}

// ============================================
// UTILITAIRES
// ============================================

function getInitials(dirigeant) {
    return (dirigeant.prenom.charAt(0) + dirigeant.nom.charAt(0)).toUpperCase();
}

/**
 * Cartes connexion/déconnexion par société : fusion compte + créateur (comptes « Ma société »
 * stockent les horodatages sur l'enfant alors que les sociétés viennent du propriétaire).
 */
function getMergedHorodatagesParSociete(account) {
    var conn = {};
    var deco = {};
    if (account && account.createdBy && typeof dataManager !== 'undefined' && typeof dataManager.findAdministrateurById === 'function') {
        var owner = dataManager.findAdministrateurById(account.createdBy);
        if (owner) {
            if (owner.derniereConnexionParSociete && typeof owner.derniereConnexionParSociete === 'object') {
                conn = Object.assign({}, owner.derniereConnexionParSociete);
            }
            if (owner.derniereDeconnexionParSociete && typeof owner.derniereDeconnexionParSociete === 'object') {
                deco = Object.assign({}, owner.derniereDeconnexionParSociete);
            }
        }
    }
    if (account && account.derniereConnexionParSociete && typeof account.derniereConnexionParSociete === 'object') {
        conn = Object.assign(conn, account.derniereConnexionParSociete);
    }
    if (account && account.derniereDeconnexionParSociete && typeof account.derniereDeconnexionParSociete === 'object') {
        deco = Object.assign(deco, account.derniereDeconnexionParSociete);
    }
    return { conn: conn, deco: deco };
}

function getLegacyDerniereConnexionGlobale(account) {
    if (!account || !account.derniereConnexion) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(account.derniereConnexion)
            && account.derniereConnexion === account.dateCreation) return null;
    return account.derniereConnexion;
}

function getLegacyDerniereDeconnexionGlobale(account) {
    if (!account) return null;
    if (account.derniereDeconnexion) return account.derniereDeconnexion;
    if (account.createdBy && typeof dataManager !== 'undefined' && typeof dataManager.findAdministrateurById === 'function') {
        var owner = dataManager.findAdministrateurById(account.createdBy);
        if (owner && owner.derniereDeconnexion) return owner.derniereDeconnexion;
    }
    return null;
}

/**
 * Retourne la date de dernière connexion réelle, ou null si le compte n'a jamais été connecté.
 * Heuristique : derniereConnexion est initialisée à dateCreation (format YYYY-MM-DD, sans heure).
 * Dès qu'une vraie connexion a lieu, updateDerniereConnexion() la passe en ISO avec heure.
 * Donc si le format est YYYY-MM-DD et correspond à dateCreation → jamais connecté.
 */
function getEffectiveDerniereConnexion(account, societeCodeInterne) {
    if (!account) return null;
    var code = societeCodeInterne != null ? String(societeCodeInterne).trim() : '';
    /* Bus : source in-memory la plus récente (zéro I/O) */
    if (code && typeof EspaceSessionBus !== 'undefined') {
        var busVal = EspaceSessionBus.getDerniereConnexion(code);
        if (busVal) return busVal;
    }
    /* Fallback : objets admin en mémoire */
    var maps = getMergedHorodatagesParSociete(account);
    if (code) {
        if (maps.conn[code]) return maps.conn[code];
        var hasAnyPerSoc = Object.keys(maps.conn).length > 0;
        if (!hasAnyPerSoc) return getLegacyDerniereConnexionGlobale(account);
        return null;
    }
    return getLegacyDerniereConnexionGlobale(account);
}

function getEffectiveDerniereDeconnexion(account, societeCodeInterne) {
    if (!account) return null;
    var code = societeCodeInterne != null ? String(societeCodeInterne).trim() : '';
    /* Bus : source in-memory la plus récente (zéro I/O) */
    if (code && typeof EspaceSessionBus !== 'undefined') {
        var busVal = EspaceSessionBus.getDerniereDeconnexion(code);
        if (busVal) return busVal;
    }
    /* Fallback : objets admin en mémoire */
    var maps = getMergedHorodatagesParSociete(account);
    if (code) {
        if (maps.deco[code]) return maps.deco[code];
        var hasAnyDecoPerSoc = Object.keys(maps.deco).length > 0;
        if (!hasAnyDecoPerSoc) return getLegacyDerniereDeconnexionGlobale(account);
        return null;
    }
    return getLegacyDerniereDeconnexionGlobale(account);
}

function parseDateFlexible(dateString) {
    if (!dateString) return null;
    if (dateString instanceof Date) return isNaN(dateString.getTime()) ? null : dateString;

    const s = String(dateString).trim();
    if (!s) return null;

    // YYYY-MM-DD ou ISO 8601 (YYYY-MM-DDTHH:mm:ss...) — parser en date locale pour éviter décalage fuseau
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
        const y = Number(m[1]);
        const mm = Number(m[2]) - 1;
        const d = Number(m[3]);
        const dt = new Date(y, mm, d);
        return isNaN(dt.getTime()) ? null : dt;
    }

    // DD/MM/YYYY
    m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) {
        const dd = Number(m[1]);
        const mm = Number(m[2]) - 1;
        const y = Number(m[3]);
        const dt = new Date(y, mm, dd);
        return isNaN(dt.getTime()) ? null : dt;
    }

    // Fall back : parsing natif
    const t = Date.parse(s);
    if (isNaN(t)) return null;
    return new Date(t);
}

function formatDate(dateString) {
    if (!dateString) return 'N/A';
    const date = parseDateFlexible(dateString);
    if (!date) return 'N/A';
    return date.toLocaleDateString('fr-FR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
    });
}

function formatDateTime(dateString) {
    if (!dateString) return 'Jamais';
    const s = typeof dateString === 'string' ? dateString.trim() : String(dateString);
    const hasTime = s.includes('T');
    // Pour les ISO avec heure, utiliser new Date() natif qui préserve l'heure et le fuseau
    // Pour les dates seules (YYYY-MM-DD), utiliser parseDateFlexible pour éviter le décalage fuseau
    const date = hasTime ? new Date(s) : parseDateFlexible(s);
    if (!date || isNaN(date.getTime())) return 'Jamais';
    if (hasTime) {
        return date.toLocaleString('fr-FR', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    }
    return date.toLocaleDateString('fr-FR', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    });
}

function formatRelativeDate(dateString) {
    if (!dateString) return 'Jamais';
    const date = parseDateFlexible(dateString);
    if (!date) return 'Jamais';
    const now = new Date();
    const diffMs = now - date;
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    
    if (diffDays === 0) return 'Aujourd\'hui';
    if (diffDays === 1) return 'Hier';
    if (diffDays < 7) return `Il y a ${diffDays} jours`;
    if (diffDays < 30) return `Il y a ${Math.floor(diffDays / 7)} semaines`;
    if (diffDays < 365) return `Il y a ${Math.floor(diffDays / 30)} mois`;
    return `Il y a ${Math.floor(diffDays / 365)} ans`;
}

function closeModal(modalId) {
    function removeOne(el) {
        if (!el) return;
        try {
            if (el.tagName === 'DIALOG' && el.open) el.close();
        } catch (_) {}
        el.remove();
    }
    removeOne(document.getElementById(modalId));
    try {
        if (window.parent && window.parent !== window && window.parent.document) {
            removeOne(window.parent.document.getElementById(modalId));
        }
    } catch (_) {}
    if (modalId === 'confirmCreationModal' && typeof window.finaxisTryResumeExerciceActionsAfterConfirmClose === 'function') {
        try {
            window.finaxisTryResumeExerciceActionsAfterConfirmClose();
        } catch (_) {}
    }
}

function showAdminError(message) {
    const container = document.getElementById('adminContent');
    if (container) {
        container.innerHTML = `
            <div class="alert alert-danger">
                <span class="icon">⛔</span>
                <div class="alert-content">
                    <h4>Accès Refusé</h4>
                    <p>${message}</p>
                </div>
            </div>
        `;
    }
}

function showSuccessNotification(message) {
    (window.showNotification || window.showToast)(message, 'success', 4000);
}

function showErrorNotification(message) {
    (window.showNotification || window.showToast)(message, 'error', 5000);
}

// ============================================
// GESTION DES IDENTIFIANTS
// ============================================

function togglePassword(accountId, password) {
    const passwordElement = document.getElementById(`password-${accountId}`);
    const button = event.target;
    
    if (passwordElement.textContent === '••••••••') {
        passwordElement.textContent = password;
        button.textContent = '🙈 Masquer';
    } else {
        passwordElement.textContent = '••••••••';
        button.textContent = '👁️ Voir';
    }
}

/**
 * Afficher/masquer tous les mots de passe dans la liste
 */
function toggleAllPasswords() {
    adminManager.passwordsVisible = !adminManager.passwordsVisible;
    const btn = document.getElementById('btnToggleAllPasswords');
    
    if (!btn) return;
    
    if (adminManager.passwordsVisible) {
        btn.textContent = '🔒 Masquer tous les mots de passe';
        btn.classList.remove('btn-warning');
        btn.classList.add('btn-danger');
    } else {
        btn.textContent = '🔐 Afficher tous les mots de passe';
        btn.classList.remove('btn-danger');
        btn.classList.add('btn-warning');
    }
    
    // Mettre à jour tous les mots de passe dans la liste
    adminManager.allAccounts.forEach(account => {
        const passwordElement = document.getElementById(`password-display-${account.id}`);
        if (passwordElement) {
            const password = passwordElement.dataset.password || account.password || '';
            if (adminManager.passwordsVisible) {
                passwordElement.textContent = password;
                passwordElement.style.color = '#10b981';
            } else {
                passwordElement.textContent = '••••••••';
                passwordElement.style.color = 'var(--text-secondary)';
            }
            
            // Mettre à jour le bouton individuel (chercher le bouton dans le même detail-item)
            const detailItem = passwordElement.closest('.detail-item');
            if (detailItem) {
                const toggleBtn = detailItem.querySelector('button');
                if (toggleBtn) {
                    toggleBtn.textContent = adminManager.passwordsVisible ? '🙈' : '👁️';
                }
            }
        }
    });
    
    console.log(adminManager.passwordsVisible ? '✅ Tous les mots de passe affichés' : '🔒 Tous les mots de passe masqués');
}

/**
 * Afficher/masquer le mot de passe d'un compte spécifique
 */
function toggleSinglePassword(accountId) {
    const passwordElement = document.getElementById(`password-display-${accountId}`);
    const button = event.target;
    
    if (!passwordElement) return;
    
    const password = passwordElement.dataset.password || '';
    const isHidden = passwordElement.textContent === '••••••••' || passwordElement.textContent.includes('•');
    
    if (isHidden) {
        passwordElement.textContent = password;
        passwordElement.style.color = '#10b981';
        button.textContent = '🙈';
    } else {
        passwordElement.textContent = '••••••••';
        passwordElement.style.color = 'var(--text-secondary)';
        button.textContent = '👁️';
    }
}

function editCredentials(accountId) {
    console.log('✏️ Modification identifiants:', accountId);
    
    const account = dataManager.findAdministrateurById(accountId);
    if (!account) {
        showErrorNotification('Compte non trouvé');
        return;
    }

    if (account.isSuperAdmin()) {
        showErrorNotification('Impossible de modifier le super-admin');
        return;
    }

    const loginEmail = (account.dirigeant?.email || account.username || '').trim();
    const escapedEmail = loginEmail.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const escapedPassword = (account.password || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const nomComplet = account.dirigeant ? (account.dirigeant.getNomComplet ? account.dirigeant.getNomComplet() : ((account.dirigeant.prenom || '') + ' ' + (account.dirigeant.nom || '')).trim()) : 'Utilisateur';

    const modalHtml = `
        <div class="modal-overlay" id="editCredentialsModal" style="position: fixed; top: 0; left: 0; right: 0; bottom: 0; z-index: 99999; display: flex; align-items: center; justify-content: center; padding: 20px; overflow-y: auto; background: rgba(15,23,42,0.6); backdrop-filter: blur(8px);" onclick="closeModal('editCredentialsModal')">
            <div class="modal" id="editCredentialsModalInner" style="max-width: 560px; width: 100%; max-height: calc(100vh - 40px); overflow-y: auto; border-radius: 20px; box-shadow: 0 25px 80px rgba(0,0,0,0.2); margin: auto; background: #fff; flex-shrink: 0;" onclick="event.stopPropagation()">
                <div class="modal-header" style="background: linear-gradient(135deg, #0d9488 0%, #0891b2 100%); color: white; padding: 24px; border-radius: 20px 20px 0 0; display: flex; justify-content: space-between; align-items: flex-start;">
                    <div style="display: flex; align-items: center; gap: 14px; flex: 1; min-width: 0;">
                        <div style="width: 48px; height: 48px; background: rgba(255,255,255,0.2); border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 24px; flex-shrink: 0;">🔐</div>
                        <div style="min-width: 0;">
                            <h3 style="margin: 0 0 4px 0; font-size: 20px; font-weight: 700;">Modifier les Identifiants</h3>
                            <p style="margin: 0; font-size: 14px; opacity: 0.95; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${nomComplet}</p>
                        </div>
                    </div>
                    <button class="modal-close" onclick="closeModal('editCredentialsModal')" style="background: rgba(255,255,255,0.2); color: white; border: none; width: 36px; height: 36px; border-radius: 10px; font-size: 20px; cursor: pointer; display: flex; align-items: center; justify-content: center; flex-shrink: 0; margin-left: 12px;" onmouseover="this.style.background='rgba(255,255,255,0.3)'" onmouseout="this.style.background='rgba(255,255,255,0.2)'">×</button>
                </div>
                <div class="modal-body" style="padding: 24px;">
                    <form id="editCredentialsForm">
                        <!-- Email (identifiant de connexion) -->
                        <div class="form-group" style="margin-bottom: 20px;">
                            <label for="displayLoginEmail" style="font-weight: 600; margin-bottom: 8px; display: block;">📧 Email (identifiant de connexion)</label>
                            <div style="display: flex; gap: 8px; align-items: center;">
                                <input type="text" id="displayLoginEmail" class="form-input" value="${escapedEmail}" readonly style="flex: 1; background: #f1f5f9; cursor: not-allowed;">
                            </div>
                            <small style="color: var(--text-secondary); font-size: 12px; display: block; margin-top: 6px;">La connexion se fait par email. Pour modifier l'email, éditez les coordonnées du profil.</small>
                        </div>

                        <!-- Mot de passe actuel -->
                        <div class="form-group" style="margin-bottom: 20px;">
                            <label style="font-weight: 600; margin-bottom: 8px; display: block;">🔑 Mot de passe actuel</label>
                            <div style="display: flex; align-items: center; gap: 8px; padding: 12px 14px; background: var(--bg-light, #f8fafc); border-radius: 12px; border: 1px solid var(--border-color);">
                                <span id="currentPassword" style="font-family: monospace; flex: 1; color: var(--text-secondary); font-size: 14px;">••••••••</span>
                                <button type="button" id="btnToggleCurrentPassword" class="btn btn-sm btn-outline" style="padding: 6px 12px;">👁️ Voir</button>
                            </div>
                        </div>

                        <!-- Nouveau mot de passe -->
                        <div class="form-group" style="margin-bottom: 20px;">
                            <label for="newPassword" style="font-weight: 600; margin-bottom: 8px; display: block;">✨ Nouveau mot de passe</label>
                            <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap;">
                                <div style="position: relative; flex: 1; min-width: 200px;">
                                    <input type="password" id="newPassword" class="form-input" placeholder="Laisser vide pour ne pas modifier" style="padding-right: 90px;">
                                    <button type="button" id="btnToggleNewPassword" onclick="toggleNewPasswordVisibility()" style="position: absolute; right: 8px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; padding: 4px; font-size: 16px;" title="Afficher/Masquer">👁️</button>
                                </div>
                                <button type="button" class="btn btn-outline btn-sm" onclick="generateAndFillPassword()" style="padding: 10px 16px; white-space: nowrap;">✨ Générer</button>
                            </div>
                            <small style="color: var(--text-secondary); font-size: 12px; display: block; margin-top: 6px;">Optionnel — génère un mot de passe sécurisé</small>
                        </div>

                        <!-- Confirmation mot de passe -->
                        <div class="form-group" id="confirmPasswordGroup" style="margin-bottom: 20px;">
                            <label for="confirmPassword" style="font-weight: 600; margin-bottom: 8px; display: block;">✓ Confirmer le mot de passe</label>
                            <input type="password" id="confirmPassword" class="form-input" placeholder="À renseigner si vous modifiez le mot de passe">
                            <div id="passwordMatchError" class="hidden" style="margin-top: 8px;">
                                <div class="alert alert-danger" style="padding: 10px 14px; border-radius: 8px;">
                                    <span class="icon">⚠️</span>
                                    <span>Les mots de passe ne correspondent pas</span>
                                </div>
                            </div>
                        </div>

                        <div style="background: linear-gradient(135deg, rgba(251, 191, 36, 0.1) 0%, rgba(245, 158, 11, 0.05) 100%); padding: 16px; border-radius: 12px; border: 1px solid rgba(245, 158, 11, 0.2);">
                            <strong style="color: #d97706; font-size: 13px;">⚠️ Information</strong>
                            <p style="margin: 6px 0 0; font-size: 12px; color: var(--text-secondary); line-height: 1.5;">
                                Si l'utilisateur est connecté, il sera déconnecté et devra se reconnecter avec les nouveaux identifiants.
                            </p>
                        </div>
                    </form>
                </div>
                <div class="modal-footer" style="padding: 20px 24px; border-top: 1px solid var(--border-color); display: flex; gap: 12px; justify-content: flex-end; background: #f8fafc;">
                    <button class="btn btn-secondary" onclick="closeModal('editCredentialsModal')">FERMER</button>
                    <span class="btn btn-outline" style="padding: 12px 24px; font-weight: 600; cursor: default;">Auto-save activé</span>
                </div>
            </div>
        </div>
    `;

    // Ajouter le modal au DOM
    document.body.insertAdjacentHTML('beforeend', modalHtml);

    // Bouton afficher/masquer mot de passe actuel (closure sur account.password)
    const btnToggle = document.getElementById('btnToggleCurrentPassword');
    if (btnToggle) {
        const pwd = account.password || '';
        btnToggle.onclick = function() {
            const el = document.getElementById('currentPassword');
            const btn = document.getElementById('btnToggleCurrentPassword');
            if (!el || !btn) return;
            if (el.textContent === '••••••••' || el.textContent.includes('•')) {
                el.textContent = pwd;
                el.style.color = '#059669';
                btn.textContent = '🙈 Masquer';
            } else {
                el.textContent = '••••••••';
                el.style.color = '';
                btn.textContent = '👁️ Voir';
            }
        };
    }

    // Focus sur le champ mot de passe
    setTimeout(() => document.getElementById('newPassword')?.focus(), 100);
}

function toggleCurrentPassword(password) {
    const passwordElement = document.getElementById('currentPassword');
    const button = event.target;
    
    if (passwordElement.textContent === '••••••••') {
        passwordElement.textContent = password;
        button.textContent = '🙈 Masquer';
    } else {
        passwordElement.textContent = '••••••••';
        button.textContent = '👁️ Voir';
    }
}

function toggleNewPasswordVisibility() {
    const newPwd = document.getElementById('newPassword');
    const confirmPwd = document.getElementById('confirmPassword');
    const btn = document.getElementById('btnToggleNewPassword');
    if (!newPwd) return;
    const isHidden = newPwd.type === 'password';
    newPwd.type = isHidden ? 'text' : 'password';
    if (confirmPwd) confirmPwd.type = newPwd.type;
    if (btn) btn.textContent = isHidden ? '🙈' : '👁️';
}

function generateAndFillPassword() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
    let pwd = '';
    for (let i = 0; i < 10; i++) pwd += chars.charAt(Math.floor(Math.random() * chars.length));
    const newPwd = document.getElementById('newPassword');
    const confirmPwd = document.getElementById('confirmPassword');
    const btn = document.getElementById('btnToggleNewPassword');
    if (newPwd) { newPwd.value = pwd; newPwd.type = 'text'; }
    if (confirmPwd) { confirmPwd.value = pwd; confirmPwd.type = 'text'; }
    if (btn) btn.textContent = '🙈';
    if (typeof showNotification === 'function') showNotification('Mot de passe généré. Pensez à le communiquer à l\'utilisateur.', 'success', 3000);
}

function saveCredentials(accountId) {
    console.log('💾 Sauvegarde identifiants:', accountId);
    
    const account = dataManager.findAdministrateurById(accountId);
    if (!account) {
        showErrorNotification('Compte non trouvé');
        return;
    }

    // Récupérer le mot de passe (la connexion se fait par email, non modifiable ici)
    const newPassword = document.getElementById('newPassword')?.value;
    const confirmPassword = document.getElementById('confirmPassword')?.value;

    // Vérifier le mot de passe si fourni
    if (newPassword) {
        if (newPassword.length < 1) {
            showErrorNotification('Le mot de passe ne peut pas être vide');
            return;
        }

        if (newPassword !== confirmPassword) {
            const errEl = document.getElementById('passwordMatchError');
            if (errEl) errEl.classList.remove('hidden');
            return;
        }
    }

    // Appliquer les modifications (uniquement le mot de passe)
    const changes = [];
    if (newPassword && newPassword !== account.password) {
        account.password = newPassword;
        changes.push('mot de passe');
    }

    if (changes.length === 0) {
        showErrorNotification('Aucune modification détectée');
        return;
    }

    // Sauvegarder
    dataManager.saveToLocalStorage();

    console.log('✅ Identifiants modifiés:', changes.join(', '));
    showSuccessNotification(`Identifiants modifiés : ${changes.join(', ')}`);

    // Fermer le modal
    closeModal('editCredentialsModal');

    // Recharger la liste et les détails
    loadAllAccounts();
    displayAccountsList();
    
    // Rouvrir le modal de détails si on veut
    // viewAccountDetails(accountId);
}

// ============================================
// DIAGNOSTIC – Vérifier les dates dans localStorage
// Appel: inspectDatesLocalStorage() dans la console (F12)
// ============================================
function inspectDatesLocalStorage() {
    const key = (typeof STORAGE_KEYS !== 'undefined' && STORAGE_KEYS.ADMIN_ACCOUNTS) ? STORAGE_KEYS.ADMIN_ACCOUNTS : 'adminAccounts';
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    if (!raw) {
        console.warn('Aucune donnée dans localStorage pour la clé:', key);
        return null;
    }
    let data;
    try {
        data = JSON.parse(raw);
    } catch (e) {
        console.error('Erreur parse JSON localStorage:', e);
        return null;
    }
    const admins = Array.isArray(data) ? data : (data.administrateurs || []);
    const comptes = Array.isArray(data.comptesEtablissement) ? data.comptesEtablissement : [];
    const today = new Date().toISOString().slice(0, 10);
    const out = { dateDuJour: today, administrateurs: [], comptesEtablissement: [] };
    admins.forEach(function (a, i) {
        out.administrateurs.push({
            index: i,
            id: a.id,
            username: a.username || a.email,
            dateCreation: a.dateCreation || null,
            derniereConnexion: a.derniereConnexion || null
        });
    });
    comptes.forEach(function (c, i) {
        out.comptesEtablissement.push({
            index: i,
            id: c.id,
            username: c.username || c.email,
            dateCreation: c.dateCreation || null,
            derniereConnexion: c.derniereConnexion || null
        });
    });
    console.table(out.administrateurs);
    if (out.comptesEtablissement.length) console.table(out.comptesEtablissement);
    console.log('Date du jour (YYYY-MM-DD):', out.dateDuJour);
    return out;
}
window.inspectDatesLocalStorage = inspectDatesLocalStorage;

// ============================================
// EXPORT GLOBAL
// ============================================

window.adminManager = adminManager;
window.initAdminView = initAdminView;
window.accessAccount = accessAccount;
window.viewAccountDetails = viewAccountDetails;
window.changeAccountRole = changeAccountRole;
window.deleteAccount = deleteAccount;
window.exportAccountData = exportAccountData;
window.editCredentials = editCredentials;
window.togglePassword = togglePassword;
window.toggleAllPasswords = toggleAllPasswords;
window.toggleSinglePassword = toggleSinglePassword;
window.toggleCurrentPassword = toggleCurrentPassword;
window.toggleNewPasswordVisibility = toggleNewPasswordVisibility;
window.generateAndFillPassword = generateAndFillPassword;
window.saveCredentials = saveCredentials;
window.closeModal = closeModal;
window.refreshGestionComptesSection = refreshGestionComptesSection;
window.fusionnerComptesMemePersonne = fusionnerComptesMemePersonne;
window.refreshAdministrationStatistics = refreshAdministrationStatistics;
window.refreshAdministrationToolbarCounts = refreshAdministrationToolbarCounts;

/**
 * Ouvre la section « Gestion de Tous les Comptes » (coche la case, affiche le contenu, scroll).
 * Appelée au clic sur le badge « Comptes » (administrationScoreBlock).
 */
function openGestionComptesSection() {
    if (window.gestionComptesManager && typeof window.gestionComptesManager.openView === 'function') {
        return window.gestionComptesManager.openView();
    }
    if (typeof showView === 'function') showView('gestionComptes');
    if (typeof refreshGestionComptesSection === 'function') refreshGestionComptesSection();
}
window.openGestionComptesSection = openGestionComptesSection;

console.log('✅ Admin Manager chargé');

// ============================================
// GESTION DES CHAMPS - CONFIGURATION
// ============================================

/**
 * Définition de tous les champs de l'application (alignés sur les modèles Juridique, Social, Fiscal, Associe)
 */
const ALL_FIELDS = {
    juridique: [
        { id: 'raisonSociale', label: 'Raison Sociale', defaultStatus: 'obligatoire' },
        { id: 'formeJuridique', label: 'Forme Juridique', defaultStatus: 'obligatoire' },
        { id: 'capitalSocial', label: 'Capital Social', defaultStatus: 'obligatoire' },
        { id: 'siret', label: 'SIRET', defaultStatus: 'obligatoire' },
        { id: 'adresse', label: 'Adresse du Siège Social', defaultStatus: 'obligatoire' },
        { id: 'codePostal', label: 'Code Postal', defaultStatus: 'obligatoire' },
        { id: 'ville', label: 'Ville', defaultStatus: 'obligatoire' },
        { id: 'dateCreation', label: 'Date de Création', defaultStatus: 'obligatoire' },
        { id: 'numeroRCS', label: 'Numéro RCS', defaultStatus: 'obligatoire' },
        { id: 'objetSocial', label: 'Objet Social', defaultStatus: 'recommande' },
        { id: 'dureeSociete', label: 'Durée de la Société', defaultStatus: 'optionnel' },
        { id: 'dateCloture', label: 'Date de Clôture', defaultStatus: 'optionnel' },
        { id: 'gestionSalaries', label: 'Gestion des Salariés', defaultStatus: 'obligatoire' }
    ],
    social: [
        { id: 'numeroURSSAF', label: 'Numéro URSSAF', defaultStatus: 'recommande' },
        { id: 'numeroSIRET', label: 'Numéro SIRET', defaultStatus: 'recommande' },
        { id: 'codeNAF', label: 'Code NAF / APE', defaultStatus: 'recommande' },
        { id: 'libelleNAF', label: 'Libellé NAF', defaultStatus: 'optionnel' },
        { id: 'conventionCollective', label: 'Convention Collective', defaultStatus: 'recommande' },
        { id: 'codeIDCC', label: 'Code IDCC', defaultStatus: 'recommande' },
        { id: 'dateApplicationConvention', label: 'Date d\'Application Convention', defaultStatus: 'optionnel' },
        { id: 'nombreSalaries', label: 'Nombre de Salariés', defaultStatus: 'recommande' },
        { id: 'nombreCDI', label: 'Nombre CDI', defaultStatus: 'optionnel' },
        { id: 'nombreCDD', label: 'Nombre CDD', defaultStatus: 'optionnel' },
        { id: 'nombreTempsPlein', label: 'Nombre Temps Plein', defaultStatus: 'optionnel' },
        { id: 'nombreTempsPartiel', label: 'Nombre Temps Partiel', defaultStatus: 'optionnel' },
        { id: 'nombreApprentis', label: 'Nombre Apprentis', defaultStatus: 'optionnel' },
        { id: 'nombreStagiaires', label: 'Nombre Stagiaires', defaultStatus: 'optionnel' },
        { id: 'effectifMoyen', label: 'Effectif Moyen', defaultStatus: 'optionnel' },
        { id: 'masseSalarialeAnnuelle', label: 'Masse Salariale Annuelle', defaultStatus: 'recommande' },
        { id: 'salaireMoyenBrut', label: 'Salaire Moyen Brut', defaultStatus: 'optionnel' },
        { id: 'chargesSociales', label: 'Charges Sociales', defaultStatus: 'optionnel' },
        { id: 'tauxCharges', label: 'Taux Charges', defaultStatus: 'optionnel' },
        { id: 'caisseRetraite', label: 'Caisse de Retraite', defaultStatus: 'optionnel' },
        { id: 'numeroCaisseRetraite', label: 'Numéro Caisse Retraite', defaultStatus: 'optionnel' },
        { id: 'caissePrevoyance', label: 'Caisse Prévoyance', defaultStatus: 'optionnel' },
        { id: 'numeroPrevoyance', label: 'Numéro Prévoyance', defaultStatus: 'optionnel' },
        { id: 'mutuelleSante', label: 'Mutuelle Santé', defaultStatus: 'optionnel' },
        { id: 'numeroMutuelle', label: 'Numéro Mutuelle', defaultStatus: 'optionnel' },
        { id: 'medecineduTravail', label: 'Médecine du Travail', defaultStatus: 'optionnel' },
        { id: 'numeroMedecineTravail', label: 'Numéro Médecine Travail', defaultStatus: 'optionnel' },
        { id: 'comiteEntreprise', label: 'Comité d\'Entreprise', defaultStatus: 'optionnel' },
        { id: 'deleguesSyndicaux', label: 'Délégués Syndicaux', defaultStatus: 'optionnel' },
        { id: 'comiteSocieteEconomique', label: 'Comité Société Économique', defaultStatus: 'optionnel' },
        { id: 'nombreRepresentants', label: 'Nombre de Représentants', defaultStatus: 'optionnel' },
        { id: 'budgetFormation', label: 'Budget Formation', defaultStatus: 'optionnel' },
        { id: 'nombreHeuresFormation', label: 'Nombre Heures Formation', defaultStatus: 'optionnel' },
        { id: 'OPCO', label: 'OPCO', defaultStatus: 'optionnel' },
        { id: 'numeroOPCO', label: 'Numéro OPCO', defaultStatus: 'optionnel' },
        { id: 'documentUniqueEvaluation', label: 'Document Unique Évaluation Risques', defaultStatus: 'optionnel' },
        { id: 'dateDerniereDUER', label: 'Date Dernière DUER', defaultStatus: 'optionnel' },
        { id: 'tauxAccidentTravail', label: 'Taux Accident Travail', defaultStatus: 'optionnel' },
        { id: 'nombreAccidentsTravail', label: 'Nombre Accidents Travail', defaultStatus: 'optionnel' },
        { id: 'numeroRisqueProfessionnel', label: 'Numéro Risque Professionnel', defaultStatus: 'optionnel' },
        { id: 'contratsAides', label: 'Contrats Aidés', defaultStatus: 'optionnel' },
        { id: 'typeContratsAides', label: 'Type Contrats Aidés', defaultStatus: 'optionnel' },
        { id: 'aidesEmploi', label: 'Aides à l\'Emploi', defaultStatus: 'optionnel' },
        { id: 'creditImpotApprentissage', label: 'Crédit d\'Impôt Apprentissage', defaultStatus: 'optionnel' },
        { id: 'dureeTravailHebdo', label: 'Durée Travail Hebdo', defaultStatus: 'optionnel' },
        { id: 'heuresSupplementaires', label: 'Heures Supplémentaires', defaultStatus: 'optionnel' },
        { id: 'joursFeries', label: 'Jours Fériés', defaultStatus: 'optionnel' },
        { id: 'joursCongesPayes', label: 'Jours Congés Payés', defaultStatus: 'optionnel' },
        { id: 'joursRTT', label: 'Jours RTT', defaultStatus: 'optionnel' },
        { id: 'inspectionTravail', label: 'Inspection du Travail', defaultStatus: 'optionnel' },
        { id: 'adresseInspection', label: 'Adresse Inspection', defaultStatus: 'optionnel' },
        { id: 'dateDernierControle', label: 'Date Dernier Contrôle', defaultStatus: 'optionnel' },
        { id: 'observationsControle', label: 'Observations Contrôle', defaultStatus: 'optionnel' },
        { id: 'totalCotisationsPatronales', label: 'Total Cotisations Patronales', defaultStatus: 'optionnel' },
        { id: 'totalCotisationsSalariales', label: 'Total Cotisations Salariales', defaultStatus: 'optionnel' },
        { id: 'dateDeclarationDSN', label: 'Date Déclaration DSN', defaultStatus: 'optionnel' },
        { id: 'periodiciteDeclaration', label: 'Périodicité Déclaration', defaultStatus: 'optionnel' },
        { id: 'commentairesSocial', label: 'Commentaires Social', defaultStatus: 'optionnel' },
        { id: 'observationsSocial', label: 'Observations Social', defaultStatus: 'optionnel' },
        { id: 'particularites', label: 'Particularités', defaultStatus: 'optionnel' }
    ],
    fiscal: [
        { id: 'numeroTVA', label: 'Numéro TVA', defaultStatus: 'recommande' },
        { id: 'regimeFiscal', label: 'Régime Fiscal', defaultStatus: 'obligatoire' },
        { id: 'typeImpot', label: 'Type d\'Impôt', defaultStatus: 'obligatoire' },
        { id: 'categorieRevenu', label: 'Catégorie de Revenu', defaultStatus: 'obligatoire' },
        { id: 'regimeTVA', label: 'Régime TVA', defaultStatus: 'recommande' },
        { id: 'jourDepotTVA', label: 'Jour de Dépôt TVA', defaultStatus: 'optionnel' },
        { id: 'centreImpots', label: 'Centre des Impôts', defaultStatus: 'optionnel' },
        { id: 'commentaireFiscal', label: 'Commentaire Fiscal', defaultStatus: 'optionnel' },
        { id: 'observationsFiscal', label: 'Observations Fiscal', defaultStatus: 'optionnel' }
    ],
    associes: [
        { id: 'titre', label: 'Titre (Associé)', defaultStatus: 'obligatoire' },
        { id: 'nom', label: 'Nom (Associé)', defaultStatus: 'obligatoire' },
        { id: 'prenom', label: 'Prénom (Associé)', defaultStatus: 'obligatoire' },
        { id: 'etatCivil', label: 'État Civil (Associé)', defaultStatus: 'obligatoire' },
        { id: 'adresseAssocie', label: 'Adresse (Associé)', defaultStatus: 'obligatoire' },
        { id: 'codePostalAssocie', label: 'Code Postal (Associé)', defaultStatus: 'obligatoire' },
        { id: 'villeAssocie', label: 'Ville (Associé)', defaultStatus: 'obligatoire' },
        { id: 'dateEntree', label: 'Date d\'Entrée', defaultStatus: 'obligatoire' },
        { id: 'nombreParts', label: 'Nombre de Parts', defaultStatus: 'obligatoire' },
        { id: 'montantParts', label: 'Montant des Parts', defaultStatus: 'obligatoire' },
        { id: 'emailAssocie', label: 'Email (Associé)', defaultStatus: 'optionnel' },
        { id: 'telephoneAssocie', label: 'Téléphone (Associé)', defaultStatus: 'optionnel' },
        { id: 'dateSortie', label: 'Date de Sortie', defaultStatus: 'optionnel' },
        { id: 'dateNaissance', label: 'Date de Naissance (Associé)', defaultStatus: 'optionnel' },
        { id: 'lieuNaissance', label: 'Lieu de Naissance (Associé)', defaultStatus: 'optionnel' },
        { id: 'nationalite', label: 'Nationalité (Associé)', defaultStatus: 'optionnel' },
        { id: 'typePieceIdentite', label: 'Type Pièce d\'Identité (Associé)', defaultStatus: 'optionnel' },
        { id: 'numeroPieceIdentite', label: 'Numéro Pièce d\'Identité (Associé)', defaultStatus: 'optionnel' },
        { id: 'expirationPieceIdentite', label: 'Expiration Pièce d\'Identité (Associé)', defaultStatus: 'optionnel' },
        { id: 'regimeMatrimonial', label: 'Régime Matrimonial (Associé)', defaultStatus: 'optionnel' },
        { id: 'conjointNom', label: 'Conjoint Nom (Associé)', defaultStatus: 'optionnel' },
        { id: 'conjointPrenom', label: 'Conjoint Prénom (Associé)', defaultStatus: 'optionnel' },
        { id: 'pourcentageCapital', label: 'Pourcentage Capital (Associé)', defaultStatus: 'optionnel' },
        { id: 'pourcentageDroitsVote', label: 'Pourcentage Droits de Vote (Associé)', defaultStatus: 'optionnel' },
        { id: 'valeurTotaleParts', label: 'Valeur Totale Parts (Associé)', defaultStatus: 'optionnel' },
        { id: 'typeAssocie', label: 'Type Associé (Physique/Morale)', defaultStatus: 'obligatoire' },
        { id: 'societeDenomination', label: 'Dénomination Société (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'societeForme', label: 'Forme Société (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'societeSIREN', label: 'SIREN Société (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'societeSIRET', label: 'SIRET Société (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'societeAdresse', label: 'Adresse Société (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'societeCodePostal', label: 'Code Postal Société (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'societeVille', label: 'Ville Société (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'representantNom', label: 'Représentant Nom (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'representantPrenom', label: 'Représentant Prénom (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'representantFonction', label: 'Représentant Fonction (Associé morale)', defaultStatus: 'optionnel' },
        { id: 'utiliseVehicule', label: 'Utilise Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'typeVehicule', label: 'Type Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'marqueVehicule', label: 'Marque Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'modeleVehicule', label: 'Modèle Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'immatriculationVehicule', label: 'Immatriculation Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'energieVehicule', label: 'Énergie Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'dateAchatVehicule', label: 'Date Achat Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'kilometrageVehicule', label: 'Kilométrage Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'proprietaireVehicule', label: 'Propriétaire Véhicule (Associé)', defaultStatus: 'optionnel' },
        { id: 'usageProPourcent', label: 'Usage Pro % (Associé)', defaultStatus: 'optionnel' },
        { id: 'puissanceFiscaleCV', label: 'Puissance Fiscale CV (Associé)', defaultStatus: 'optionnel' }
    ]
};

/**
 * Exercice actif (société courante) pour la config des champs de saisie.
 */
function getActiveExerciceForFieldsConfig() {
    if (typeof window.getCurrentContextSnapshot === 'function') {
        var ctx = window.getCurrentContextSnapshot();
        return ctx && ctx.exercice ? ctx.exercice : null;
    }
    return null;
}

function buildDefaultFieldsConfiguration() {
    const defaultConfig = {};
    Object.keys(ALL_FIELDS).forEach(category => {
        ALL_FIELDS[category].forEach(field => {
            defaultConfig[`${category}_${field.id}`] = field.defaultStatus;
        });
    });
    return defaultConfig;
}

/**
 * Initialiser la gestion des champs
 */
function initFieldsConfiguration() {
    console.log('⚙️ Initialisation de la gestion des champs...');
    
    // Charger la configuration existante ou utiliser les valeurs par défaut
    const config = loadFieldsConfiguration();
    
    // Afficher la liste des champs
    displayFieldsConfiguration(config);
    
    // Activer le filtre "Tout" par défaut
    filterFieldsByCategory('all');
}

/**
 * Charger la configuration : par exercice actif (fieldsInputConfiguration), sinon repli localStorage (ancien global).
 * Les clés sont stables (`juridique_raisonSociale`, etc.) ; les valeurs affichées dans les formulaires restent sur l'exercice.
 */
function loadFieldsConfiguration() {
    const defaults = buildDefaultFieldsConfiguration();
    const ex = getActiveExerciceForFieldsConfig();
    let overlay = null;
    if (ex && ex.fieldsInputConfiguration && typeof ex.fieldsInputConfiguration === 'object' && !Array.isArray(ex.fieldsInputConfiguration)) {
        const keys = Object.keys(ex.fieldsInputConfiguration);
        if (keys.length > 0) overlay = ex.fieldsInputConfiguration;
    }
    if (!overlay && typeof localStorage !== 'undefined') {
        const savedConfig = localStorage.getItem('fieldsConfiguration');
        if (savedConfig) {
            try {
                const parsed = JSON.parse(savedConfig);
                if (parsed && typeof parsed === 'object') overlay = parsed;
            } catch (error) {
                console.error('❌ Erreur de chargement de la configuration:', error);
            }
        }
    }
    if (!overlay) return defaults;
    return Object.assign({}, defaults, overlay);
}

/**
 * Enregistrer la configuration sur l'exercice actif (ou localStorage si pas de contexte).
 */
function persistFieldsConfiguration(config) {
    var finalConfig = (typeof window.FieldsManager !== 'undefined' && window.FieldsManager.sanitizeConfig)
        ? window.FieldsManager.sanitizeConfig(config)
        : config;
    const ex = getActiveExerciceForFieldsConfig();
    if (ex) {
        ex.fieldsInputConfiguration = finalConfig;
        if (typeof dataManager !== 'undefined' && typeof dataManager.saveToLocalStorage === 'function') {
            dataManager.saveToLocalStorage();
        }
    } else if (typeof localStorage !== 'undefined') {
        localStorage.setItem('fieldsConfiguration', JSON.stringify(finalConfig));
    }
}

/**
 * Afficher la liste des champs configurables
 */
function displayFieldsConfiguration(config) {
    const container = document.getElementById('fieldsConfigurationList');
    if (!container) return;
    const esc = (typeof window.FieldsManager !== 'undefined' && window.FieldsManager.esc)
        ? window.FieldsManager.esc
        : function(s) { var t = String(s ?? ''); return t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;'); };
    let html = '';
    
    // Parcourir toutes les catégories
    Object.keys(ALL_FIELDS).forEach(category => {
        const categoryLabel = {
            'juridique': '⚖️ Informations Juridiques',
            'social': '👷 Informations Sociales',
            'fiscal': '💰 Informations Fiscales',
            'associes': '👥 Associés'
        };
        
        html += `
            <div class="field-category" data-category="${category}" style="margin-bottom: 24px;">
                <h4 style="font-size: 16px; font-weight: 600; margin-bottom: 16px; color: var(--primary-color); border-bottom: 2px solid var(--border-color); padding-bottom: 8px;">
                    ${categoryLabel[category]}
                </h4>
                <div style="display: grid; gap: 12px;">
        `;
        
        // Afficher chaque champ de la catégorie
        ALL_FIELDS[category].forEach(field => {
            const fieldKey = `${category}_${field.id}`;
            const currentStatus = config[fieldKey] || field.defaultStatus;
            
            html += `
                <div class="field-config-row" style="background: white; padding: 16px; border-radius: 8px; border: 1px solid var(--border-color); display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <span style="font-weight: 500; color: var(--text-primary);">${esc(field.label)}</span>
                        <span style="font-size: 11px; color: var(--text-secondary); margin-left: 8px;">(${esc(field.id)})</span>
                    </div>
                    <div style="display: flex; gap: 8px;">
                        <button 
                            class="field-status-btn ${currentStatus === 'obligatoire' ? 'active' : ''}" 
                            data-field="${fieldKey}" 
                            data-status="obligatoire"
                            onclick="setFieldStatus('${fieldKey}', 'obligatoire')"
                            style="padding: 8px 16px; border: 2px solid #ef4444; border-radius: 6px; background: ${currentStatus === 'obligatoire' ? '#ef4444' : 'white'}; color: ${currentStatus === 'obligatoire' ? 'white' : '#ef4444'}; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                            🔴 Obligatoire
                        </button>
                        <button 
                            class="field-status-btn ${currentStatus === 'recommande' ? 'active' : ''}" 
                            data-field="${fieldKey}" 
                            data-status="recommande"
                            onclick="setFieldStatus('${fieldKey}', 'recommande')"
                            style="padding: 8px 16px; border: 2px solid #f59e0b; border-radius: 6px; background: ${currentStatus === 'recommande' ? '#f59e0b' : 'white'}; color: ${currentStatus === 'recommande' ? 'white' : '#f59e0b'}; font-weight: 600; cursor: pointer; transition: all 0.2s;">
                            🟡 Recommandé
                        </button>
                    </div>
                </div>
            `;
        });
        
        html += `
                </div>
            </div>
        `;
    });
    
    container.innerHTML = html;
}

/**
 * Configuration temporaire en mémoire
 */
let tempFieldsConfig = {};

/**
 * Définir le statut d'un champ
 */
window.setFieldStatus = function(fieldKey, status) {
    if (!fieldKey || typeof fieldKey !== 'string') return;
    var isValid = (typeof window.FieldsManager !== 'undefined' && window.FieldsManager.isValidStatus) ? window.FieldsManager.isValidStatus(status) : ['obligatoire', 'recommande', 'optionnel'].indexOf(status) >= 0;
    if (!isValid) return;
    console.log('⚙️ Champ ' + fieldKey + ' → ' + status);
    tempFieldsConfig[fieldKey] = status;
    
    // Mettre à jour visuellement les boutons
    const buttons = document.querySelectorAll(`[data-field="${fieldKey}"]`);
    buttons.forEach(btn => {
        const btnStatus = btn.dataset.status;
        
        if (btnStatus === status) {
            // Activer ce bouton
            btn.classList.add('active');
            if (status === 'obligatoire') {
                btn.style.background = '#ef4444';
                btn.style.color = 'white';
            } else if (status === 'recommande') {
                btn.style.background = '#f59e0b';
                btn.style.color = 'white';
            } else {
                btn.style.background = '#94a3b8';
                btn.style.color = 'white';
            }
        } else {
            // Désactiver les autres boutons
            btn.classList.remove('active');
            if (btnStatus === 'obligatoire') {
                btn.style.background = 'white';
                btn.style.color = '#ef4444';
            } else if (btnStatus === 'recommande') {
                btn.style.background = 'white';
                btn.style.color = '#f59e0b';
            } else {
                btn.style.background = 'white';
                btn.style.color = '#94a3b8';
            }
        }
    });
}

/**
 * Filtrer les champs par catégorie
 */
window.filterFieldsByCategory = function(category) {
    console.log('🔍 Filtrage par catégorie:', category);
    
    // Mettre à jour les boutons de filtre
    document.querySelectorAll('[id^="filter"]').forEach(btn => {
        btn.classList.remove('btn-primary');
        btn.classList.add('btn-outline');
    });
    
    const activeBtn = document.getElementById(`filter${category.charAt(0).toUpperCase() + category.slice(1)}`);
    if (activeBtn) {
        activeBtn.classList.remove('btn-outline');
        activeBtn.classList.add('btn-primary');
    }
    
    // Filtrer les catégories
    const categories = document.querySelectorAll('.field-category');
    categories.forEach(cat => {
        if (category === 'all' || cat.dataset.category === category) {
            cat.style.display = 'block';
        } else {
            cat.style.display = 'none';
        }
    });
}

/**
 * Sauvegarder la configuration des champs
 */
window.saveFieldsConfiguration = function() {
    console.log('💾 Sauvegarde de la configuration des champs...');
    const currentConfig = loadFieldsConfiguration();
    var merged = Object.assign({}, currentConfig, tempFieldsConfig);
    tempFieldsConfig = {};
    persistFieldsConfiguration(merged);
    console.log('✅ Configuration des champs sauvegardée (exercice actif ou stockage global)');
    initFieldsConfiguration();
}

/**
 * Obtenir le statut d'un champ
 */
window.getFieldStatus = function(category, fieldId) {
    const config = loadFieldsConfiguration();
    const fieldKey = `${category}_${fieldId}`;
    if (config[fieldKey]) return config[fieldKey];
    const cat = ALL_FIELDS[category];
    if (cat) {
        const f = cat.find(function(x) { return x.id === fieldId; });
        if (f && f.defaultStatus) return f.defaultStatus;
    }
    return 'optionnel';
}

/**
 * Vérifier si un champ est obligatoire
 */
window.isFieldRequired = function(category, fieldId) {
    return getFieldStatus(category, fieldId) === 'obligatoire';
}

/**
 * Vérifier si un champ est recommandé
 */
window.isFieldRecommended = function(category, fieldId) {
    return getFieldStatus(category, fieldId) === 'recommande';
}

/**
 * Exporter la configuration des champs
 */
window.exportFieldsConfiguration = function() {
    const config = loadFieldsConfiguration();
    const dataStr = JSON.stringify(config, null, 2);
    const dataBlob = new Blob([dataStr], { type: 'application/json' });
    const url = URL.createObjectURL(dataBlob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'fields-configuration.json';
    link.click();
    console.log('✅ Configuration exportée');
}

/**
 * Importer une configuration des champs
 */
window.importFieldsConfiguration = function(event) {
    const file = event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function(e) {
        try {
            const raw = JSON.parse(e.target.result);
            const config = (typeof window.FieldsManager !== 'undefined' && window.FieldsManager.sanitizeConfig)
                ? window.FieldsManager.sanitizeConfig(raw)
                : (raw && typeof raw === 'object' ? raw : {});
            persistFieldsConfiguration(config);
            console.log('✅ Configuration importée (validée, exercice actif)');
            initFieldsConfiguration();
        } catch (error) {
            console.error('❌ Erreur d\'importation:', error);
        }
    };
    reader.readAsText(file);
}

/**
 * Réinitialiser la configuration aux valeurs par défaut
 */
window.resetFieldsConfiguration = function() {
    (typeof showModalConfirm === 'function' ? showModalConfirm('⚠️ Voulez-vous réinitialiser tous les champs aux valeurs par défaut ?', 'Confirmation') : Promise.resolve(confirm('Réinitialiser ?'))).then(function(ok) {
    if (!ok) return;
        tempFieldsConfig = {};
        const ex = getActiveExerciceForFieldsConfig();
        if (ex) {
            ex.fieldsInputConfiguration = null;
            if (typeof dataManager !== 'undefined' && typeof dataManager.saveToLocalStorage === 'function') {
                dataManager.saveToLocalStorage();
            }
        }
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('fieldsConfiguration');
        }
        console.log('✅ Configuration réinitialisée');
        initFieldsConfiguration();
    });
}

// ============================================
// DONNÉES SYSTÈME – EXPORT, LOGS, EFFACEMENT
// ============================================

/**
 * Exporter toutes les données (adminAccounts + config) en JSON.
 */
window.exportAllData = function() {
    try {
        const adminAccounts = (typeof dataManager !== 'undefined' && dataManager.administrateurs)
            ? dataManager.administrateurs.map(a => (a && typeof a.toJSON === 'function') ? a.toJSON() : null).filter(Boolean)
            : [];
        const payload = {
            exportedAt: new Date().toISOString(),
            source: 'FINAXIS',
            adminAccounts
        };
        const raw = localStorage.getItem('fieldsConfiguration');
        if (raw) {
            try {
                payload.fieldsConfiguration = JSON.parse(raw);
            } catch (_) {}
        }
        const json = JSON.stringify(payload, null, 2);
        const blob = new Blob([json], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `export-donnees-${new Date().toISOString().slice(0, 19).replace(/[-:T]/g, '')}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        if (typeof showSuccessNotification === 'function') {
            showSuccessNotification('Export réussi !');
        } else {
            alert('✅ Export réussi.');
        }
    } catch (e) {
        console.error('Export échoué:', e);
        if (typeof showErrorNotification === 'function') {
            showErrorNotification('Erreur lors de l\'export.');
        } else {
            alert('❌ Erreur lors de l\'export.');
        }
    }
};

/**
 * Afficher les logs / infos système dans un modal.
 */
window.viewSystemLogs = function() {
    const keys = ['adminAccounts', 'fieldsConfiguration', 'backupList', 'currentUserId', 'lastView', 'finaxis_admin_sections_state'];
    const lines = [];
    const stats = typeof dataManager !== 'undefined' && typeof dataManager.getStats === 'function'
        ? dataManager.getStats()
        : { totalComptes: 0, totalExercices: 0 };

    lines.push('📊 Statistiques');
    lines.push(`  • Comptes : ${stats.totalComptes || 0}`);
    lines.push(`  • EXERCICES : ${stats.totalExercices || 0}`);
    lines.push('');
    lines.push('💾 Stockage (localStorage)');
    for (const k of keys) {
        try {
            const v = localStorage.getItem(k);
            const size = v ? new Blob([v]).size : 0;
            const label = v ? `${(size / 1024).toFixed(1)} Ko` : '—';
            lines.push(`  • ${k} : ${label}`);
        } catch (_) {
            lines.push(`  • ${k} : erreur`);
        }
    }
    lines.push('');
    lines.push('💡 Pour les logs détaillés, ouvrez la console du navigateur (F12 → Console).');

    const existing = document.getElementById('systemLogsModal');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'systemLogsModal';
    overlay.className = 'modal-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);z-index:10000;display:flex;align-items:center;justify-content:center;padding:20px;';
    overlay.onclick = () => closeModal('systemLogsModal');
    overlay.innerHTML = `
        <div class="modal" style="background:var(--bg-white,#fff);padding:24px;border-radius:12px;max-width:560px;width:100%;max-height:80vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,0.2);" onclick="event.stopPropagation()">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;">
                <h3 style="margin:0;font-size:1.25rem;">📋 Logs système</h3>
                <button type="button" class="btn btn-secondary" onclick="closeModal('systemLogsModal')" style="padding:6px 12px;">Fermer</button>
            </div>
            <pre style="margin:0;font-size:13px;line-height:1.5;white-space:pre-wrap;word-break:break-word;color:var(--text-primary,#111);background:var(--bg-secondary,#f1f5f9);padding:16px;border-radius:8px;">${lines.join('\n').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</pre>
        </div>
    `;
    document.body.appendChild(overlay);
};

// ============================================
// DONNÉES SYSTÈME – EFFACER TOUTES LES DONNÉES
// ============================================

/**
 * Effacer toutes les données (triple confirmation).
 */
window.clearAllData = function() {
    const msg1 =
        '🚨 ATTENTION – EFFACEMENT TOTAL 🚨\n\n' +
        'Vous allez SUPPRIMER TOUTES LES DONNÉES de l\'application.\n\n' +
        '❌ Seront effacés :\n' +
        '• Tous les comptes utilisateurs\n' +
        '• Toutes les sociétés et exercices\n' +
        '• Toutes les configurations\n\n' +
        '⚠️ Cette action est IRRÉVERSIBLE.\n\n' +
        'Voulez-vous vraiment continuer ?';

    (typeof showModalConfirm === 'function' ? showModalConfirm(msg1, 'Confirmation') : Promise.resolve(confirm(msg1))).then(function(ok1) {
    if (!ok1) { console.log('ℹ️ Effacement annulé (1/3)'); return; }

    const msg2 =
        '⚠️ DEUXIÈME CONFIRMATION ⚠️\n\n' +
        'Toutes les données seront DÉFINITIVEMENT perdues.\n\n' +
        'Êtes-vous ABSOLUMENT SÛR ?';

    return (typeof showModalConfirm === 'function' ? showModalConfirm(msg2, 'Confirmation') : Promise.resolve(confirm(msg2)));
    }).then(function(ok2) {
    if (!ok2) { console.log('ℹ️ Effacement annulé (2/3)'); return; }

    const msg3 =
        '⚠️ DERNIÈRE CONFIRMATION ⚠️\n\n' +
        'Dernier avertissement : cette action ne peut pas être annulée.\n\n' +
        'Confirmer l\'effacement de TOUTES les données ?';

    return (typeof showModalConfirm === 'function' ? showModalConfirm(msg3, 'Confirmation') : Promise.resolve(confirm(msg3)));
    }).then(function(ok3) {
    if (!ok3) { console.log('ℹ️ Effacement annulé (3/3)'); return; }

    const superAdmin = dataManager.getCurrentAdministrateur();
    if (!superAdmin || !superAdmin.isSuperAdmin()) {
        alert('❌ Réservé au Super-Administrateur.');
        return;
    }

    return (typeof showModalPrompt === 'function' ? showModalPrompt('Saisissez le mot de passe du Super-Administrateur pour confirmer l\'effacement :', '', 'Confirmation') : Promise.resolve(prompt('Saisissez le mot de passe :')));
    }).then(function(pwd1) {
    if (pwd1 === null) { console.log('ℹ️ Effacement annulé (saisie mot de passe)'); return; }
    return (typeof showModalPrompt === 'function' ? showModalPrompt('Confirmez le mot de passe (saisie à l\'identique) :', '', 'Confirmation') : Promise.resolve(prompt('Confirmer :')));
    }).then(function(pwd2) {
    if (pwd2 === null) { console.log('ℹ️ Effacement annulé (2e saisie)'); return; }
    var superAdmin = dataManager.getCurrentAdministrateur();
    if (!superAdmin || !superAdmin.isSuperAdmin()) {
        alert('❌ Réservé au Super-Administrateur.');
        return;
    }
    var pwd1 = null;
    return (typeof showModalPrompt === 'function' ? showModalPrompt('Saisissez le mot de passe :', '', 'Mot de passe') : Promise.resolve(prompt('Mot de passe :'))).then(function(p1) {
        pwd1 = p1;
        if (pwd1 === null) return null;
        return (typeof showModalPrompt === 'function' ? showModalPrompt('Confirmez le mot de passe :', '', 'Confirmation') : Promise.resolve(prompt('Confirmer :')));
    }).then(function(pwd2b) {
        if (pwd2b === null) return;
        if (pwd1 !== pwd2b) {
        alert('❌ Les deux saisies ne correspondent pas. Effacement annulé.');
        return;
    }
    if (!superAdmin.authenticate(pwd1)) {
        alert('❌ Mot de passe incorrect. Effacement annulé.');
        return;
    }

    const ok = dataManager.clearAll(true);
    if (ok) {
        console.log('🗑️ Toutes les données ont été effacées.');
        if (typeof localStorage !== 'undefined') {
            localStorage.removeItem('lastView');
            sessionStorage.removeItem('lastView');
        }
        window.location.href = '/login';
        } else {
            alert('❌ L\'effacement des données a échoué.');
        }
    });
    });
};

// ============================================
// GESTION DU PROFIL SUPER-ADMIN
// ============================================

/**
 * Mettre à jour les identifiants du super administrateur
 */
window.updateSuperAdminCredentials = function(event) {
    event.preventDefault();
    
    console.log('🔐 Mise à jour des identifiants du Super-Admin...');
    
    const newUsername = document.getElementById('superAdminUsername').value.trim();
    const newPassword = document.getElementById('superAdminPassword').value.trim();
    
    // Validation
    if (!newUsername) {
        alert('❌ Le username ne peut pas être vide');
        return;
    }
    
    const currentAdmin = dataManager.getCurrentAdministrateur();
    if (!currentAdmin || !currentAdmin.isSuperAdmin()) {
        alert('❌ Erreur : Vous devez être Super-Administrateur pour effectuer cette action');
        return;
    }
    
    // Vérifier si le nouveau username existe déjà (pour un autre compte)
    const existingUser = dataManager.findAdministrateurByUsername(newUsername);
    if (existingUser && existingUser.id !== currentAdmin.id) {
        alert('❌ Ce username est déjà utilisé par un autre compte');
        return;
    }
    
    // Confirmation
    const confirmMessage = newPassword 
        ? '⚠️ Vous allez modifier votre username ET votre mot de passe. Vous serez déconnecté et devrez vous reconnecter avec vos nouveaux identifiants. Continuer ?'
        : '⚠️ Vous allez modifier votre username. Vous serez déconnecté et devrez vous reconnecter. Continuer ?';
        
    (typeof showModalConfirm === 'function' ? showModalConfirm(confirmMessage, 'Confirmation') : Promise.resolve(confirm('Confirmer ?'))).then(function(ok) {
    if (!ok) return;
    
    try {
        // Mettre à jour les identifiants
        currentAdmin.username = newUsername;
        if (newPassword) {
            currentAdmin.password = newPassword;
        }
        
        // Sauvegarder dans localStorage
        const saved = dataManager.saveToLocalStorage();
        if (!saved) {
            alert('❌ Échec de la sauvegarde. Vos identifiants n\'ont pas été enregistrés.');
            return;
        }
        
        // Recharger depuis le stockage pour garantir la synchronisation
        dataManager.loadFromLocalStorage();
        
        // Synchroniser les références (profil, liste des comptes, dashboard)
        const updated = dataManager.getCurrentAdministrateur();
        if (updated) {
            adminManager.currentAdmin = updated;
            loadAllAccounts();
            if (typeof window !== 'undefined' && window.currentAdmin) {
                window.currentAdmin = updated;
            }
        }
        
        console.log('✅ Identifiants mis à jour et synchronisés avec succès');
        
        // Message de succès
        alert('✅ Vos identifiants ont été mis à jour avec succès !\n\nVous allez être déconnecté. Reconnectez-vous avec vos nouveaux identifiants.');
        
        // Déconnexion
        setTimeout(() => {
            localStorage.removeItem('isLoggedIn');
            localStorage.removeItem('currentUserId');
            localStorage.removeItem('currentUser');
            localStorage.removeItem('lastView');
            sessionStorage.removeItem('lastView');
            window.location.href = '/login';
        }, 1000);
        
    } catch (error) {
        console.error('❌ Erreur lors de la mise à jour:', error);
        alert('❌ Une erreur est survenue lors de la mise à jour de vos identifiants');
    }
    });
}

