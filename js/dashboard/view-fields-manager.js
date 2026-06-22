/**
 * ============================================
 * 📋 VIEW FIELDS MANAGER - Gestion des champs (Super-admin)
 * ============================================
 *
 * Interface pour modifier la configuration des champs des vues (juridique, social, fiscal)
 * sans toucher au code. Réservé au super-administrateur.
 * La config est enregistrée dans localStorage et utilisée par SaveManager.getEffectiveViewFields().
 */

(function() {
    'use strict';

    var MODAL_ID = 'viewFieldsManagerModal';
    var VIEW_CONTAINER_ID = 'gestionChampsView';
    var VIEW_IDS = ['juridique', 'social', 'fiscal'];
    var DEFAULT_TITLES = { juridique: 'Juridique', social: 'Social', fiscal: 'Fiscal' };
    var AUTO_SAVE_DELAY_MS = 500;
    var autoSaveTimer = null;

    function deepClone(value) {
        if (typeof structuredClone === 'function') {
            return structuredClone(value);
        }
        return JSON.parse(JSON.stringify(value));
    }

    function isSuperAdmin() {
        var admin = typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null;
        return admin && typeof admin.isSuperAdmin === 'function' && admin.isSuperAdmin();
    }

    function getDefaultFields() {
        return window.SaveManager && window.SaveManager.VIEW_FIELDS ? window.SaveManager.VIEW_FIELDS : { juridique: {}, social: {}, fiscal: {} };
    }

    function getCurrentConfig() {
        var saved = window.SaveManager && window.SaveManager.getViewFieldsConfig ? window.SaveManager.getViewFieldsConfig() : null;
        var base = getDefaultFields();
        var out = { titles: {} };
        VIEW_IDS.forEach(function(viewId) {
            out[viewId] = (saved && saved[viewId] && Object.keys(saved[viewId]).length > 0)
                ? deepClone(saved[viewId])
                : (base[viewId] ? deepClone(base[viewId]) : {});
        });
        VIEW_IDS.forEach(function(viewId) {
            if (!out[viewId] && base[viewId]) out[viewId] = deepClone(base[viewId]);
        });
        if (saved && saved.titles && typeof saved.titles === 'object') {
            VIEW_IDS.forEach(function(vid) {
                out.titles[vid] = (saved.titles[vid] && String(saved.titles[vid]).trim()) || DEFAULT_TITLES[vid];
            });
        } else {
            out.titles = deepClone(DEFAULT_TITLES);
        }
        return out;
    }

    function fieldDescToRow(key, desc) {
        var id = typeof desc === 'string' ? desc : (desc && desc.id) || '';
        var type = (typeof desc === 'object' && desc && desc.type) ? desc.type : 'string';
        var def = (typeof desc === 'object' && desc && desc.default !== undefined) ? String(desc.default) : '';
        var placeholder = (typeof desc === 'object' && desc && typeof desc.placeholder === 'string') ? desc.placeholder : '';
        var hint = (typeof desc === 'object' && desc && typeof desc.hint === 'string') ? desc.hint : '';
        return { key: key, id: id, type: type, default: def, placeholder: placeholder, hint: hint };
    }

    function buildFieldsTable(viewId, fieldsObj) {
        var rows = [];
        Object.keys(fieldsObj || {}).forEach(function(key) {
            rows.push(fieldDescToRow(key, fieldsObj[key]));
        });
        return rows;
    }

    function esc(s) {
        return (typeof window.FieldsManager !== 'undefined' && window.FieldsManager.esc)
            ? window.FieldsManager.esc(s) : String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
    }

    function renderModalBody(config) {
        var viewId = document.getElementById('viewFieldsManagerViewSelect') && document.getElementById('viewFieldsManagerViewSelect').value ? document.getElementById('viewFieldsManagerViewSelect').value : 'juridique';
        var titles = (config && config.titles) ? config.titles : DEFAULT_TITLES;
        var titleInput = document.getElementById('viewFieldsManagerTitleInput');
        if (titleInput) titleInput.value = titles[viewId] || DEFAULT_TITLES[viewId] || viewId;
        var fields = (config[viewId] || {});
        var rows = buildFieldsTable(viewId, fields);
        var tbody = document.getElementById('viewFieldsManagerTbody');
        if (!tbody) return;
        tbody.innerHTML = rows.map(function(r, i) {
            return '<tr data-index="' + i + '">' +
                '<td><input type="text" class="form-input vfm-key" value="' + esc(r.key || '') + '" placeholder="Clé modèle"></td>' +
                '<td><input type="text" class="form-input vfm-id" value="' + esc(r.id || '') + '" placeholder="ID input HTML"></td>' +
                '<td><select class="form-select vfm-type"><option value="string"' + (r.type === 'string' ? ' selected' : '') + '>string</option><option value="number"' + (r.type === 'number' ? ' selected' : '') + '>number</option><option value="float"' + (r.type === 'float' ? ' selected' : '') + '>float</option></select></td>' +
                '<td><input type="text" class="form-input vfm-default" value="' + esc(r.default || '') + '" placeholder="Défaut"></td>' +
                '<td><input type="text" class="form-input vfm-placeholder" value="' + esc(r.placeholder || '') + '" placeholder="Placeholder"></td>' +
                '<td><input type="text" class="form-input vfm-hint" value="' + esc(r.hint || '') + '" placeholder="Indication / texte d\'aide"></td>' +
                '<td><button type="button" class="btn btn-outline btn-sm vfm-remove" title="Supprimer">✕</button></td></tr>';
        }).join('');
    }

    /** Retourne les titres des modules actuels (depuis SaveManager) pour les conserver à l'enregistrement. */
    function collectModuleTitles() {
        if (window.SaveManager && typeof window.SaveManager.getModuleTitles === 'function') {
            return window.SaveManager.getModuleTitles();
        }
        return {};
    }

    /** Affiche ou met à jour les titres modules dans la config (no-op si pas d'UI dédiée). */
    function renderModuleTitles(config) {
        if (!config) return;
        if (!config.moduleTitles && window.SaveManager && typeof window.SaveManager.getModuleTitles === 'function') {
            config.moduleTitles = window.SaveManager.getModuleTitles();
        }
    }

    function collectTableToConfig(viewId) {
        var tbody = document.getElementById('viewFieldsManagerTbody');
        if (!tbody) return {};
        var config = {};
        var validate = (typeof window.FieldsManager !== 'undefined' && window.FieldsManager.validateCustomField);
        tbody.querySelectorAll('tr').forEach(function(tr) {
            var keyEl = tr.querySelector('.vfm-key');
            var idEl = tr.querySelector('.vfm-id');
            var typeEl = tr.querySelector('.vfm-type');
            var defEl = tr.querySelector('.vfm-default');
            var phEl = tr.querySelector('.vfm-placeholder');
            var hintEl = tr.querySelector('.vfm-hint');
            var key = keyEl && keyEl.value ? keyEl.value.trim() : '';
            var id = idEl && idEl.value ? idEl.value.trim() : '';
            if (!key || !id) return;
            if (validate) {
                var desc = (typeEl && typeEl.value === 'number') ? { id: id, type: 'number' } : (typeEl && typeEl.value === 'float') ? { id: id, type: 'float' } : id;
                var v = window.FieldsManager.validateCustomField(key, desc);
                if (!v.valid) return;
            }
            var type = typeEl && typeEl.value ? typeEl.value : 'string';
            var def = defEl && defEl.value ? defEl.value.trim() : '';
            var placeholder = phEl && phEl.value ? phEl.value.trim() : '';
            var hint = hintEl && hintEl.value ? hintEl.value.trim() : '';
            var base = { id: id };
            if (type !== 'string') base.type = type;
            if (type === 'number' || type === 'float') {
                var num = type === 'number' ? parseInt(def, 10) : parseFloat(def);
                base.default = isNaN(num) ? 0 : num;
            } else if (def !== '') {
                base.default = def;
            }
            if (placeholder !== '') base.placeholder = placeholder.substring(0, 256);
            if (hint !== '') base.hint = hint.substring(0, 512);
            config[key] = (Object.keys(base).length === 1 && base.id) ? id : base;
        });
        return config;
    }

    function openModal() {
        if (!isSuperAdmin()) {
            if (typeof window.alerteManager !== 'undefined' && window.alerteManager.afficherErreur) {
                window.alerteManager.afficherErreur('Réservé au Super-Administrateur.');
            } else {
                alert('Réservé au Super-Administrateur.');
            }
            return;
        }
        if (!window.SaveManager || !window.SaveManager.getViewFieldsConfig) {
            if (typeof window.alerteManager !== 'undefined' && window.alerteManager.afficherErreur) {
                window.alerteManager.afficherErreur('SaveManager non disponible.');
            } else {
                alert('SaveManager non disponible.');
            }
            return;
        }
        var modal = document.getElementById(MODAL_ID);
        if (!modal) return;
        window._viewFieldsManagerConfig = getCurrentConfig();
        var select = document.getElementById('viewFieldsManagerViewSelect');
        if (select) {
            select.value = 'juridique';
            select.onchange = function() {
                var prevView = window._viewFieldsManagerCurrentView;
                if (prevView && window._viewFieldsManagerConfig) {
                    window._viewFieldsManagerConfig[prevView] = collectTableToConfig(prevView);
                    var titleEl = document.getElementById('viewFieldsManagerTitleInput');
                    if (titleEl && window._viewFieldsManagerConfig.titles) {
                        window._viewFieldsManagerConfig.titles[prevView] = titleEl.value.trim() || DEFAULT_TITLES[prevView];
                    }
                }
                window._viewFieldsManagerCurrentView = select.value;
                renderModalBody(window._viewFieldsManagerConfig);
            };
            window._viewFieldsManagerCurrentView = 'juridique';
        }
        if (!window._viewFieldsManagerConfig.titles) window._viewFieldsManagerConfig.titles = deepClone(DEFAULT_TITLES);
        renderModalBody(window._viewFieldsManagerConfig);
        modal.style.display = 'block';
        modal.setAttribute('aria-hidden', 'false');
    }

    function closeModal() {
        var modal = document.getElementById(MODAL_ID);
        if (modal) {
            modal.style.display = 'none';
            modal.setAttribute('aria-hidden', 'true');
        }
    }

    function saveConfig() {
        var select = document.getElementById('viewFieldsManagerViewSelect');
        var viewId = select && select.value ? select.value : 'juridique';
        if (!window._viewFieldsManagerConfig) window._viewFieldsManagerConfig = getCurrentConfig();
        window._viewFieldsManagerConfig[viewId] = collectTableToConfig(viewId);
        var titleEl = document.getElementById('viewFieldsManagerTitleInput');
        if (window._viewFieldsManagerConfig.titles && titleEl) {
            window._viewFieldsManagerConfig.titles[viewId] = titleEl.value.trim() || DEFAULT_TITLES[viewId];
        }
        var toSave = { titles: (window._viewFieldsManagerConfig.titles || DEFAULT_TITLES), moduleTitles: collectModuleTitles() };
        VIEW_IDS.forEach(function(vid) {
            var cfg = window._viewFieldsManagerConfig[vid];
            var def = getDefaultFields()[vid];
            toSave[vid] = (cfg && Object.keys(cfg).length > 0) ? cfg : (def || {});
        });
        if (window.SaveManager && window.SaveManager.setViewFieldsConfig) {
            window.SaveManager.setViewFieldsConfig(toSave);
        }
        applyViewTitlesToPage();
        if (typeof window.refreshChampsPersonnalisesInViews === 'function') window.refreshChampsPersonnalisesInViews();
        if (typeof window.alerteManager !== 'undefined' && window.alerteManager.afficherSucces) {
            window.alerteManager.afficherSucces('Configuration enregistrée. Les nouveaux champs apparaissent dans la vue concernée (Juridique, Social ou Fiscal) dans la section « Champs personnalisés ».');
        } else {
            alert('Configuration enregistrée. Les nouveaux champs apparaissent dans la vue concernée (Juridique, Social ou Fiscal) dans la section « Champs personnalisés ».');
        }
        closeModal();
    }

    /** Sauvegarde silencieuse (sans notification, pour auto-save comme Dossier Permanent). */
    function saveConfigSilent() {
        var select = document.getElementById('viewFieldsManagerViewSelect');
        var viewId = select && select.value ? select.value : 'juridique';
        if (!window._viewFieldsManagerConfig) window._viewFieldsManagerConfig = getCurrentConfig();
        window._viewFieldsManagerConfig[viewId] = collectTableToConfig(viewId);
        var titleEl = document.getElementById('viewFieldsManagerTitleInput');
        if (window._viewFieldsManagerConfig.titles && titleEl) {
            window._viewFieldsManagerConfig.titles[viewId] = titleEl.value.trim() || DEFAULT_TITLES[viewId];
        }
        var toSave = { titles: (window._viewFieldsManagerConfig.titles || DEFAULT_TITLES), moduleTitles: collectModuleTitles() };
        VIEW_IDS.forEach(function(vid) {
            var cfg = window._viewFieldsManagerConfig[vid];
            var def = getDefaultFields()[vid];
            toSave[vid] = (cfg && Object.keys(cfg).length > 0) ? cfg : (def || {});
        });
        if (window.SaveManager && window.SaveManager.setViewFieldsConfig) {
            window.SaveManager.setViewFieldsConfig(toSave);
        }
        applyViewTitlesToPage();
        if (typeof window.refreshChampsPersonnalisesInViews === 'function') window.refreshChampsPersonnalisesInViews();
    }

    function scheduleAutoSave() {
        if (autoSaveTimer) clearTimeout(autoSaveTimer);
        autoSaveTimer = setTimeout(function() {
            saveConfigSilent();
        }, AUTO_SAVE_DELAY_MS);
    }

    function resetToDefault() {
        (typeof showModalConfirm === 'function' ? showModalConfirm('Réinitialiser la configuration des champs et titres aux valeurs par défaut ?', 'Confirmation') : Promise.resolve(confirm('Réinitialiser ?'))).then(function(ok) {
        if (!ok) return;
        if (window.SaveManager && window.SaveManager.setViewFieldsConfig) {
            window.SaveManager.setViewFieldsConfig(null);
        }
        window._viewFieldsManagerConfig = getCurrentConfig();
        renderModalBody(window._viewFieldsManagerConfig);
        renderModuleTitles(window._viewFieldsManagerConfig);
        applyViewTitlesToPage();
        if (typeof window.refreshChampsPersonnalisesInViews === 'function') window.refreshChampsPersonnalisesInViews();
        if (typeof window.alerteManager !== 'undefined' && window.alerteManager.afficherSucces) {
            window.alerteManager.afficherSucces('Configuration réinitialisée.');
        } else {
            alert('Configuration réinitialisée.');
        }
        });
    }

    /** Met à jour les éléments [data-view-title="juridique"] (ou social/fiscal) avec le titre personnalisé. */
    function applyViewTitlesToPage() {
        if (!window.SaveManager || !window.SaveManager.getViewTitles) return;
        var titles = window.SaveManager.getViewTitles();
        VIEW_IDS.forEach(function(viewId) {
            var t = titles[viewId] || DEFAULT_TITLES[viewId];
            document.querySelectorAll('[data-view-title="' + viewId + '"]').forEach(function(el) {
                el.textContent = t;
            });
        });
    }

    function addRow() {
        var tbody = document.getElementById('viewFieldsManagerTbody');
        if (!tbody) return;
        var tr = document.createElement('tr');
        tr.innerHTML = '<td><input type="text" class="form-input vfm-key" placeholder="Clé modèle"></td>' +
            '<td><input type="text" class="form-input vfm-id" placeholder="ID input HTML"></td>' +
            '<td><select class="form-select vfm-type"><option value="string">string</option><option value="number">number</option><option value="float">float</option></select></td>' +
            '<td><input type="text" class="form-input vfm-default" placeholder="Défaut"></td>' +
            '<td><input type="text" class="form-input vfm-placeholder" placeholder="Placeholder"></td>' +
            '<td><input type="text" class="form-input vfm-hint" placeholder="Indication"></td>' +
            '<td><button type="button" class="btn btn-outline btn-sm vfm-remove" title="Supprimer">✕</button></td>';
        tbody.appendChild(tr);
    }

    function initModal() {
        var modal = document.getElementById(MODAL_ID);
        if (!modal) return;
        modal.querySelector('.vfm-close') && modal.querySelector('.vfm-close').addEventListener('click', closeModal);
        modal.querySelector('.vfm-reset') && modal.querySelector('.vfm-reset').addEventListener('click', resetToDefault);
        modal.querySelector('.vfm-add') && modal.querySelector('.vfm-add').addEventListener('click', addRow);
        modal.addEventListener('input', function(e) {
            var t = e.target;
            if (!t) return;
            if (t.classList && (t.classList.contains('vfm-key') || t.classList.contains('vfm-id') || t.classList.contains('vfm-type') || t.classList.contains('vfm-default') || t.classList.contains('vfm-placeholder') || t.classList.contains('vfm-hint')) ) {
                scheduleAutoSave();
            }
            if (t.id === 'viewFieldsManagerTitleInput') scheduleAutoSave();
        });
        modal.addEventListener('change', function(e) {
            var t = e.target;
            if (t && t.id === 'viewFieldsManagerViewSelect') scheduleAutoSave();
        });
        modal.addEventListener('click', function(e) {
            if (e.target === modal) closeModal();
            var t = e.target;
            if (t && t.classList && t.classList.contains('vfm-remove')) {
                var tr = t.closest('tr');
                if (tr) tr.remove();
                scheduleAutoSave();
            }
        });
    }

    function createModalIfMissing() {
        if (document.getElementById(MODAL_ID)) return;
        if (document.getElementById(VIEW_CONTAINER_ID)) return;
        var modal = document.createElement('div');
        modal.id = MODAL_ID;
        modal.className = 'modal-overlay';
        modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-labelledby', 'viewFieldsManagerTitle');
        modal.setAttribute('aria-hidden', 'true');
        modal.style.display = 'none';
        modal.innerHTML = '<div class="modal-box" style="max-width: 960px;">' +
            '<div class="modal-header" style="display: flex; justify-content: space-between; align-items: center;">' +
            '<h2 id="viewFieldsManagerTitle">📋 Gestion des champs (Super-admin)</h2>' +
            '<button type="button" class="btn btn-ghost vfm-close" aria-label="Fermer">✕</button></div>' +
            '<div class="modal-body">' +
            '<p style="color: var(--text-secondary); font-size: 13px; margin-bottom: 12px;">Modifier les champs collectés pour les vues Juridique, Social et Fiscal. Les changements sont enregistrés localement (sans toucher au code).</p>' +
            '<p style="color: var(--text-secondary); font-size: 12px; margin-bottom: 12px;"><strong>Défaut</strong> : valeur si champ vide. <strong>Placeholder</strong> : texte dans l\'input quand vide. <strong>Indication</strong> : texte d\'aide sous le champ (ex. comme pour Objet Social).</p>' +
            '<label style="display: block; font-weight: 600; margin-bottom: 6px;">Vue</label>' +
            '<select id="viewFieldsManagerViewSelect" class="form-select" style="margin-bottom: 12px;">' +
            '<option value="juridique">Juridique</option><option value="social">Social</option><option value="fiscal">Fiscal</option></select>' +
            '<label style="display: block; font-weight: 600; margin-bottom: 6px;">Titre d\'affichage</label>' +
            '<input type="text" id="viewFieldsManagerTitleInput" class="form-input" placeholder="Ex: Juridique" style="margin-bottom: 16px;" title="Titre affiché pour cette vue dans l\'interface">' +
            '<div style="overflow-x: auto;">' +
            '<table class="table" style="width: 100%; font-size: 13px;">' +
            '<thead><tr><th>Clé</th><th>ID input</th><th>Type</th><th>Défaut</th><th>Placeholder</th><th>Indication</th><th></th></tr></thead>' +
            '<tbody id="viewFieldsManagerTbody"></tbody></table></div>' +
            '<div style="display: flex; gap: 8px; margin-top: 16px; flex-wrap: wrap;">' +
            '<button type="button" class="btn btn-outline btn-sm vfm-add">+ Ajouter un champ</button>' +
            '<button type="button" class="btn btn-outline vfm-reset">Réinitialiser aux valeurs par défaut</button>' +
            '<button type="button" class="btn btn-ghost vfm-close">Fermer</button></div></div></div>';
        document.body.appendChild(modal);
        initModal();
    }

    function initButton() {
        var btn = document.getElementById('viewFieldsManagerBtn');
        if (!btn) return;
        btn.addEventListener('click', function(e) {
            e.preventDefault();
            e.stopPropagation();
            if (typeof window.showView === 'function') {
                window.showView('gestionChamps');
            } else {
                openModal();
            }
        });
        var applyHdr = (typeof window !== 'undefined' && typeof window.applyHeaderConfig === 'function')
            ? window.applyHeaderConfig
            : (typeof applyHeaderConfig === 'function' ? applyHeaderConfig : null);
        if (applyHdr) applyHdr();
        else btn.style.display = isSuperAdmin() ? 'inline-block' : 'none';
    }

    function initGestionChampsView() {
        if (!isSuperAdmin()) {
            if (typeof window.alerteManager !== 'undefined' && window.alerteManager.afficherErreur) {
                window.alerteManager.afficherErreur('Réservé au Super-Administrateur.');
            } else {
                alert('Réservé au Super-Administrateur.');
            }
            if (typeof window.showView === 'function') {
                window.showView('parametres');
            }
            return;
        }
        if (!window.SaveManager || !window.SaveManager.getViewFieldsConfig) return;
        var container = document.getElementById(VIEW_CONTAINER_ID);
        if (!container) return;
        window._viewFieldsManagerConfig = getCurrentConfig();
        if (!window._viewFieldsManagerConfig.titles) window._viewFieldsManagerConfig.titles = deepClone(DEFAULT_TITLES);
        window._viewFieldsManagerCurrentView = 'juridique';
        var select = document.getElementById('viewFieldsManagerViewSelect');
        if (select) {
            select.value = 'juridique';
            select.onchange = function() {
                var prevView = window._viewFieldsManagerCurrentView;
                if (prevView && window._viewFieldsManagerConfig) {
                    window._viewFieldsManagerConfig[prevView] = collectTableToConfig(prevView);
                    var titleEl = document.getElementById('viewFieldsManagerTitleInput');
                    if (titleEl && window._viewFieldsManagerConfig.titles) {
                        window._viewFieldsManagerConfig.titles[prevView] = titleEl.value.trim() || DEFAULT_TITLES[prevView];
                    }
                }
                window._viewFieldsManagerCurrentView = select.value;
                renderModalBody(window._viewFieldsManagerConfig);
            };
        }
        renderModalBody(window._viewFieldsManagerConfig);
        if (typeof window.initFieldsConfigurationView === 'function') window.initFieldsConfigurationView();
        container.querySelectorAll('.gestion-champs-tab').forEach(function(tab) {
            if (tab.dataset.tabBound === '1') return;
            tab.dataset.tabBound = '1';
            tab.addEventListener('click', function() {
                var t = this.getAttribute('data-tab');
                if (!t) return;
                container.querySelectorAll('.gestion-champs-tab').forEach(function(btn) {
                    var on = btn.getAttribute('data-tab') === t;
                    btn.classList.toggle('active', on);
                    btn.setAttribute('aria-selected', on ? 'true' : 'false');
                });
                container.querySelectorAll('.gestion-champs-panel').forEach(function(panel) {
                    var id = panel.id;
                    var on = (t === 'vues' && id === 'gestionChampsPanelVues') || (t === 'saisie' && id === 'gestionChampsPanelSaisie');
                    panel.classList.toggle('active', on);
                    panel.hidden = !on;
                });
            });
        });
        try {
            var prefTab = sessionStorage.getItem('gestionChampsOpenTab');
            if (prefTab === 'saisie' || prefTab === 'vues') {
                sessionStorage.removeItem('gestionChampsOpenTab');
                var tabBtn = container.querySelector('.gestion-champs-tab[data-tab="' + prefTab + '"]');
                if (tabBtn) tabBtn.click();
            }
        } catch (eTab) { /* ignore */ }

        if (!container.dataset.vfmBound) {
            container.dataset.vfmBound = '1';
            container.addEventListener('click', function(e) {
                var t = e.target;
                if (!t) return;
                if (t.classList && t.classList.contains('vfm-remove')) {
                    var tr = t.closest('tr');
                    if (tr) tr.remove();
                    return;
                }
                if (t.classList && t.classList.contains('vfm-add')) {
                    addRow();
                    scheduleAutoSave();
                    return;
                }
                if (t.classList && t.classList.contains('vfm-reset')) {
                    resetToDefault();
                    return;
                }
                var backOrLink = t.closest && (t.closest('.vfm-back') || t.closest('[data-view]'));
                if (backOrLink && (backOrLink.classList.contains('vfm-back') || backOrLink.getAttribute('data-view'))) {
                    e.preventDefault();
                    if (typeof window.showView === 'function') window.showView(backOrLink.getAttribute('data-view') || 'maSocieteModules');
                }
            });
        }
    }

    function onDomReady() {
        createModalIfMissing();
        initButton();
        document.addEventListener('viewFieldsManagerOpen', function() {
            if (typeof window.showView === 'function') window.showView('gestionChamps');
            else openModal();
        });
        setTimeout(applyViewTitlesToPage, 500);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', onDomReady);
    } else {
        onDomReady();
    }

    window.initGestionChampsView = initGestionChampsView;
    window.ViewFieldsManager = {
        open: openModal,
        close: closeModal,
        initGestionChampsView: initGestionChampsView,
        isSuperAdmin: isSuperAdmin,
        applyViewTitlesToPage: applyViewTitlesToPage,
        saveConfigSilent: saveConfigSilent
    };
    console.log('✅ ViewFieldsManager – gestion des champs (super-admin)');
})();
