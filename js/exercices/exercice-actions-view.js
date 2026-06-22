/**
 * Vue « Actions sur l'exercice » — remplace l'ancienne modale dialog.
 * Navigation : exerciceActionsManager.afficherMenuExercice(id) ou showView('exerciceActions') + sessionStorage finaxis_exercice_actions_id
 */
(function () {
    'use strict';

    function getFallbackActiveExerciceId() {
        try {
            if (typeof dataManager !== 'undefined' && typeof dataManager.getCurrentAdministrateur === 'function') {
                var admin = dataManager.getCurrentAdministrateur();
                var soc = admin && admin.societe;
                if (soc) {
                    if (soc.exerciceActifId) return String(soc.exerciceActifId).trim();
                    if (typeof soc.getExerciceActif === 'function') {
                        var ex = soc.getExerciceActif();
                        if (ex && ex.id) return String(ex.id).trim();
                    }
                }
            }
        } catch (_) {}
        try {
            if (typeof currentAdmin !== 'undefined' && currentAdmin && currentAdmin.societe) {
                var soc2 = currentAdmin.societe;
                if (soc2.exerciceActifId) return String(soc2.exerciceActifId).trim();
                if (typeof soc2.getExerciceActif === 'function') {
                    var ex2 = soc2.getExerciceActif();
                    if (ex2 && ex2.id) return String(ex2.id).trim();
                }
            }
        } catch (_) {}
        return '';
    }

    function getTargetExerciceId() {
        try {
            var w = window.__finaxisExerciceActionsTargetId;
            if (w) return String(w).trim();
        } catch (_) {}
        try {
            var s = sessionStorage.getItem('finaxis_exercice_actions_id');
            if (s) return String(s).trim();
        } catch (_) {}
        var fb = getFallbackActiveExerciceId();
        return fb || '';
    }

    window.initExerciceActionsView = function () {
        var root = document.getElementById('exerciceActionsView');
        if (!root) return;

        if (typeof ViewLayout !== 'undefined' && ViewLayout.injectViewLayout && !root.querySelector('.view-hero-system')) {
            ViewLayout.injectViewLayout(root, 'exerciceActions', '<div id="exerciceActionsBody"></div>');
        }

        var body = document.getElementById('exerciceActionsBody');
        if (!body) {
            var cw = root.querySelector('.view-content-exerciceActions');
            if (cw) {
                body = cw;
                if (!body.id) body.id = 'exerciceActionsBody';
            }
        }
        if (!body) return;

        if (typeof exerciceActionsManager === 'undefined') {
            body.innerHTML = '<p class="text-danger" style="padding:24px;">Module exercices non chargé.</p>';
            return;
        }

        exerciceActionsManager.syncCurrentAdmin();
        var exId = getTargetExerciceId();
        if (!exId) {
            body.innerHTML =
                '<div class="card" style="max-width:560px;margin:0 auto;padding:28px;border-radius:16px;">' +
                '<p style="margin:0 0 16px 0;">Sélectionnez un exercice dans la liste, puis ouvrez les actions.</p>' +
                '<button type="button" class="btn btn-primary" onclick="if(typeof showView===\'function\')showView(\'exercices\')">Aller aux exercices</button></div>';
            return;
        }

        var html = exerciceActionsManager.buildActionsExercicePanelHTML(exId);
        if (!html) {
            body.innerHTML =
                '<div class="card" style="max-width:560px;margin:0 auto;padding:28px;border-radius:16px;">' +
                '<p style="margin:0 0 16px 0;">Exercice introuvable.</p>' +
                '<button type="button" class="btn btn-primary" onclick="if(typeof showView===\'function\')showView(\'exercices\')">Retour aux exercices</button></div>';
            return;
        }

        body.innerHTML = html;
    };
})();
