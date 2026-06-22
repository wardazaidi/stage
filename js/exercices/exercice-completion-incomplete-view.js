/**
 * Vue « L'exercice n'est pas complet » — remplace l'ancienne modale completionIncompleteModal.
 * Données : sessionStorage finaxis_completion_incomplete_{taux,type,return_view} (posées par afficherMessageCompletionIncomplete).
 */
(function () {
    'use strict';

    window.initExerciceCompletionIncompleteView = function () {
        var root = document.getElementById('exerciceCompletionIncompleteView');
        if (!root) return;

        if (typeof ViewLayout !== 'undefined' && ViewLayout.injectViewLayout && !root.querySelector('.view-hero-system')) {
            ViewLayout.injectViewLayout(root, 'exerciceCompletionIncomplete', '<div id="exerciceCompletionIncompleteBody"></div>');
        }

        var body = document.getElementById('exerciceCompletionIncompleteBody');
        if (!body) {
            var cw = root.querySelector('.view-content-exerciceCompletionIncomplete');
            if (cw) {
                body = cw;
                if (!body.id) body.id = 'exerciceCompletionIncompleteBody';
            }
        }
        if (!body) return;

        if (typeof exerciceActionsManager === 'undefined') {
            body.innerHTML = '<p class="text-danger" style="padding:24px;">Module exercices non chargé.</p>';
            return;
        }

        exerciceActionsManager.syncCurrentAdmin();

        var typ = 'suivant';
        var taux = 0;
        try {
            var ts = sessionStorage.getItem('finaxis_completion_incomplete_type');
            if (ts === 'precedent' || ts === 'suivant') typ = ts;
        } catch (_) {}
        try {
            taux = parseInt(sessionStorage.getItem('finaxis_completion_incomplete_taux'), 10);
            if (isNaN(taux)) taux = 0;
        } catch (_) {}

        if (!sessionStorage.getItem('finaxis_completion_incomplete_type')) {
            body.innerHTML =
                '<div class="card" style="width:100%;max-width:none;margin:0;padding:28px;border-radius:16px;box-sizing:border-box;">' +
                '<p style="margin:0 0 16px 0;font-size:15px;line-height:1.6;">Cette vue s’affiche lorsque vous essayez de créer un <strong>exercice suivant</strong> ou un <strong>exercice précédent</strong> sans que l’exercice actuel soit complété à 100&nbsp;%.</p>' +
                '<p style="margin:0 0 20px 0;color:var(--text-secondary);font-size:14px;">Ouvrez <strong>Exercices</strong>, puis <strong>Actions</strong>, et lancez une des deux créations : vous serez guidé ici si la complétion est insuffisante.</p>' +
                '<button type="button" class="btn btn-primary" onclick="if(typeof showView===\'function\')showView(\'exercices\')">Aller aux exercices</button></div>';
            return;
        }

        body.innerHTML = exerciceActionsManager.buildCompletionIncompletePanelHTML(taux, typ);
    };
})();
