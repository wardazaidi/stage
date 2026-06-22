/**
 * 🛣️ FRAIS KILOMÉTRIQUES - Vue dédiée
 * Trajets et indemnités kilométriques (barème fiscal).
 * Dépend de : trajets-remboursements.js
 */
(function() {
    'use strict';

    const CONTAINER_ID = 'fraisKilometriquesContainer';
    const DATALIST_ID = 'fraisKmAdressesDatalist';
    const MODAL_ADD_TRAJET_ID = 'fraisKmAddTrajetModal';

    function init() {
        if (typeof getSharedViewData === 'undefined') return;
        const sharedData = getSharedViewData();
        if (!sharedData?.admin || !sharedData?.exercice) return;
        if (typeof checkViewDataRequirements === 'function' && !checkViewDataRequirements('fraisKilometriques', sharedData)) return;
        migrationTrajetsHorsPeriode(sharedData.admin);
        render(sharedData.admin, sharedData.exercice);
        const openDate = window._fraisKmOpenDate;
        if (openDate && typeof openDate === 'string') delete window._fraisKmOpenDate;
    }

    function openTrajetsDuJourFromCalendar(dateStr) {
        if (!dateStr || typeof dateStr !== 'string') return;
        window._fraisKmOpenDate = dateStr;
        if (typeof closeModal === 'function') closeModal('calendarModal');
        if (typeof showView === 'function') showView('fraisKilometriques');
    }

    function getSiretsUtilisateur() {
        return typeof window.getSiretsGeresParUtilisateur === 'function' ? window.getSiretsGeresParUtilisateur() : [];
    }

    function getToutesLesAdresses(admin, exercice, user) {
        const adresses = [];
        const j = exercice?.juridique || {};
        // Ne pas utiliser j.adresse s'il contient la raison sociale (pour afficher l'adresse postale, pas le nom de la société)
        const adresseRue = (j.adresse || '').trim();
        const raisonSociale = (j.raisonSociale || '').trim();
        const isSameAsRaisonSociale = raisonSociale && adresseRue === raisonSociale;
        const looksLikeLegalName = /(sarl|s\.a\.|sas|sasu|eurl|sci|société anonyme)/i.test(adresseRue);
        const partieAdresse = (!adresseRue || isSameAsRaisonSociale || looksLikeLegalName) ? [] : [adresseRue];
        const adrSociete = partieAdresse.concat([j.codePostal, j.ville].filter(Boolean)).join(', ');
        if (adrSociete) adresses.push({ type: 'Société', label: j.raisonSociale || 'Société principale', adresse: adrSociete, icon: '🏢' });
        (j.etablissementsSecondaires || []).forEach((e, i) => {
            const adr = [e.adresse, e.codePostal, e.ville].filter(Boolean).join(', ');
            if (adr) adresses.push({ type: 'Établissement', label: e.denomination || `Établissement ${i + 1}`, adresse: adr, icon: '🏪' });
        });
        (j.participations || []).forEach((p, i) => {
            const adr = [p.adresse, p.codePostal, p.ville].filter(Boolean).join(', ');
            if (adr) adresses.push({ type: 'Participation', label: p.societe || `Participation ${i + 1}`, adresse: adr, icon: '🏛️' });
        });
        (j.associes || []).filter(a => a.typePersonne === 'Personne morale').forEach((a, i) => {
            const adr = [a.adresse, a.codePostal, a.ville].filter(Boolean).join(', ');
            if (adr) adresses.push({ type: 'Associé PM', label: a.raisonSociale || a.nom || `Associé PM ${i + 1}`, adresse: adr, icon: '🏢' });
        });
        if (user?.adresseDomicile) adresses.push({ type: 'Domicile', label: 'Domicile ' + (user.nom || 'Utilisateur'), adresse: user.adresseDomicile, icon: '🏠' });
        return adresses;
    }

    function esc(s) {
        return (s || '').replace(/"/g, '&quot;').replace(/</g, '&lt;');
    }

    function buildAdressesDatalist(adressesList) {
        if (!adressesList?.length) return '<datalist id="' + DATALIST_ID + '"></datalist>';
        const seen = new Set();
        let opt = '';
        adressesList.forEach(a => {
            const label = (a.label || '').trim();
            if (!label || seen.has(label)) return;
            seen.add(label);
            // value = raison sociale (label) pour affichage dans la vue Frais km
            const adr = (a.adresse || '').trim();
            const textPart = adr ? label + ' — ' + adr : label;
            opt += '<option value="' + esc(label) + '">' + esc((a.icon || '') + ' ' + textPart) + '</option>';
        });
        return '<datalist id="' + DATALIST_ID + '">' + opt + '</datalist>';
    }

    function buildSiretDatalist(siretsList) {
        if (!siretsList?.length) return '';
        const opt = siretsList.map(s => '<option value="' + esc(s.siret) + '" data-label="' + esc(s.label) + '">' + (s.label ? s.siret + ' — ' + esc(s.label) : s.siret) + '</option>').join('');
        return '<datalist id="trajet-siret-datalist">' + opt + '</datalist>';
    }

    function getYyyyMmFromFilter(month, year) {
        if (!month || !year || month === 'all' || year === 'all') return null;
        const m = parseInt(month, 10);
        const y = parseInt(year, 10);
        if (isNaN(m) || isNaN(y) || m < 1 || m > 12) return null;
        return y + '-' + String(m).padStart(2, '0');
    }

    /** Retourne { min, max } (YYYY-MM-DD) pour la période de l'exercice, ou null si non définie. */
    function getPeriodeExercice(exercice) {
        if (!exercice || !exercice.dateDebut || !exercice.dateFin) return null;
        var d = String(exercice.dateDebut).trim();
        var f = String(exercice.dateFin).trim();
        if (!d || !f) return null;
        return { min: d, max: f };
    }

    /** Vérifie si dateStr (YYYY-MM-DD) est dans la période de l'exercice. */
    function dateDansPeriodeExercice(dateStr, exercice) {
        var p = getPeriodeExercice(exercice);
        if (!p || !dateStr) return false;
        return dateStr >= p.min && dateStr <= p.max;
    }

    /** Ramène dateStr dans la période (clamp). */
    function clamperDatePeriode(dateStr, exercice) {
        var p = getPeriodeExercice(exercice);
        if (!p || !dateStr) return dateStr;
        if (dateStr < p.min) return p.min;
        if (dateStr > p.max) return p.max;
        return dateStr;
    }

    /** Migration : supprime les trajets dont la date est en dehors de la période de l'exercice. */
    function migrationTrajetsHorsPeriode(admin) {
        if (!admin || !admin.societe) return;
        var exercices = admin.societe.exercices || [];
        var anyModified = false;
        exercices.forEach(function(ex) {
            if (!ex || !ex.juridique || !ex.juridique.trajetsParDate) return;
            var p = getPeriodeExercice(ex);
            if (!p) return;
            var parDate = ex.juridique.trajetsParDate;
            var keys = Object.keys(parDate);
            keys.forEach(function(dateStr) {
                if (dateStr < p.min || dateStr > p.max) {
                    delete parDate[dateStr];
                    anyModified = true;
                }
            });
        });
        if (anyModified && typeof SaveManager !== 'undefined' && SaveManager.persist) SaveManager.persist();
    }

    function getCurrentYyyyMm() {
        const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }

    function buildBaremeFiscalHTML(yyyyMm) {
        const TR = window.TrajetsRemboursements;
        if (!TR || !TR.BAREME_IK_VOITURE) return '';
        const yyyyMmEff = yyyyMm || getCurrentYyyyMm();
        const b = TR.getBaremeEffectif ? TR.getBaremeEffectif(yyyyMmEff) : TR.BAREME_IK_VOITURE;
        const rowKeys = ['3', '4', '5', '6', '7plus'];
        const rowLabels = ['3 CV et moins', '4 CV', '5 CV', '6 CV', '7 CV et plus'];
        const th = '<tr><th style="padding:8px 10px;text-align:left;">Puissance fiscale</th><th style="padding:8px 10px;">0 à 5 000 km (€/km)</th><th style="padding:8px 10px;">5 001 à 20 000 km (taux)</th><th style="padding:8px 10px;">5 001 à 20 000 km (fixe)</th><th style="padding:8px 10px;">20 001 km et plus (€/km)</th></tr>';
        let trs = '';
        rowKeys.forEach((key, i) => {
            const r = b[key] || {};
            const t1 = r.t1 != null ? r.t1 : '';
            const t2r = r.t2 && r.t2.rate != null ? r.t2.rate : '';
            const t2f = r.t2 && r.t2.fixed != null ? r.t2.fixed : '';
            const t3 = r.t3 != null ? r.t3 : '';
            trs += '<tr data-bareme-key="' + esc(key) + '"><td style="padding:8px 10px;font-weight:600;">' + esc(rowLabels[i]) + '</td>' +
                '<td style="padding:4px 8px;"><input type="number" class="frais-km-bareme-input" data-field="t1" data-key="' + esc(key) + '" value="' + (t1 !== '' ? Number(t1) : '') + '" step="0.001" min="0" style="width:80px;padding:6px 8px;font-size:12px;"></td>' +
                '<td style="padding:4px 8px;"><input type="number" class="frais-km-bareme-input" data-field="t2rate" data-key="' + esc(key) + '" value="' + (t2r !== '' ? Number(t2r) : '') + '" step="0.001" min="0" style="width:70px;padding:6px 8px;font-size:12px;"></td>' +
                '<td style="padding:4px 8px;"><input type="number" class="frais-km-bareme-input" data-field="t2fixed" data-key="' + esc(key) + '" value="' + (t2f !== '' ? Number(t2f) : '') + '" step="1" min="0" style="width:80px;padding:6px 8px;font-size:12px;"></td>' +
                '<td style="padding:4px 8px;"><input type="number" class="frais-km-bareme-input" data-field="t3" data-key="' + esc(key) + '" value="' + (t3 !== '' ? Number(t3) : '') + '" step="0.001" min="0" style="width:80px;padding:6px 8px;font-size:12px;"></td></tr>';
        });
        const anMin = TR.BAREME_ANNEE_MIN != null ? TR.BAREME_ANNEE_MIN : 2024;
        const anMax = TR.BAREME_ANNEE_MAX != null ? TR.BAREME_ANNEE_MAX : 2025;
        const baremeValidKey = 'fraisKmBaremeValide_' + yyyyMmEff;
        const isValid = typeof localStorage !== 'undefined' && localStorage.getItem(baremeValidKey) === '1';
        const hasPerso = TR.loadBaremePersonnalise && TR.loadBaremePersonnalise(yyyyMmEff);
        const moisLabel = yyyyMmEff ? new Date(yyyyMmEff + '-01').toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
        const nouveauMoisMsg = !hasPerso ? '<div class="frais-km-bareme-nouveau-mois" style="margin-bottom:12px;padding:10px 14px;background:rgba(245,158,11,0.15);border-radius:8px;border:1px solid rgba(245,158,11,0.4);font-size:12px;color:#92400e;"><strong>Nouveau mois :</strong> Vérifiez et mettez à jour le barème pour ' + moisLabel + ' si les bases ont changé.</div>' : '';
        return '<div class="frais-km-bareme" id="fraisKmBaremeBlock" data-yyyy-mm="' + esc(yyyyMmEff) + '" style="margin-bottom:20px;padding:14px 18px;background:linear-gradient(135deg,rgba(13,148,136,0.06),rgba(15,118,110,0.04));border-radius:12px;border:1px solid rgba(13,148,136,0.2);">' +
            nouveauMoisMsg +
            '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:10px;">' +
            '<h4 style="font-size:13px;font-weight:600;margin:0;color:var(--text-primary);">📋 Barème fiscal – ' + moisLabel + '</h4>' +
            '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
            '<span id="fraisKmBaremeStatut" style="font-size:12px;font-weight:600;' + (isValid ? 'color:var(--success-color,#059669);' : 'color:var(--warning-color,#f59e0b);') + '">' + (isValid ? '✓ Barème vérifié et validé' : '⚠ À vérifier et valider') + '</span>' +
            '<label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:12px;"><input type="checkbox" id="fraisKmBaremeValideCheck" ' + (isValid ? ' checked' : '') + ' style="width:16px;height:16px;accent-color:var(--primary-color);"> Valider</label>' +
            '<button type="button" class="btn btn-sm btn-outline" id="fraisKmBaremeReset" title="Réinitialiser aux valeurs officielles">Réinitialiser</button>' +
            '</div></div>' +
            '<p style="margin:0 0 10px;font-size:11px;color:var(--text-secondary);">Modifiable. Applicable pour ' + anMin + '-' + anMax + '. Tranches annuelles cumulées. Source : barème officiel DGFiP.</p>' +
            '<div style="overflow-x:auto;"><table style="font-size:12px;width:100%;min-width:480px;border-collapse:collapse;"><thead><tr style="background:rgba(13,148,136,0.1);">' + th + '</thead><tbody>' + trs + '</tbody></table></div>' +
            '</div>';
    }

    function refreshBaremeBlock(yyyyMm) {
        const wrap = document.getElementById('fraisKmBaremeWrapper');
        if (!wrap) return;
        wrap.innerHTML = buildBaremeFiscalHTML(yyyyMm || getCurrentYyyyMm());
        attachBaremeValidationHandler();
    }

    function attachBaremeValidationHandler() {
        const TR = window.TrajetsRemboursements;
        const block = document.getElementById('fraisKmBaremeBlock');
        const yyyyMm = block && block.getAttribute('data-yyyy-mm') ? block.getAttribute('data-yyyy-mm') : getCurrentYyyyMm();
        const check = document.getElementById('fraisKmBaremeValideCheck');
        const statut = document.getElementById('fraisKmBaremeStatut');
        const resetBtn = document.getElementById('fraisKmBaremeReset');
        const baremeValidKey = 'fraisKmBaremeValide_' + yyyyMm;

        function updateStatut() {
            if (!check || !statut) return;
            const valide = check.checked;
            try { localStorage.setItem(baremeValidKey, valide ? '1' : '0'); } catch (e) {}
            statut.textContent = valide ? '✓ Barème vérifié et validé' : '⚠ À vérifier et valider';
            statut.style.color = valide ? 'var(--success-color,#059669)' : 'var(--warning-color,#f59e0b)';
        }
        if (check) check.addEventListener('change', updateStatut);

        function collectAndSaveBareme() {
            if (!TR || !TR.saveBaremePersonnalise || !TR.BAREME_IK_VOITURE) return;
            const def = TR.BAREME_IK_VOITURE;
            const inputs = document.querySelectorAll('.frais-km-bareme-input');
            const data = {};
            inputs.forEach(inp => {
                const key = inp.getAttribute('data-key');
                const field = inp.getAttribute('data-field');
                if (!key || !field) return;
                const base = def[key] || { t1: 0, t2: { rate: 0, fixed: 0 }, t3: 0 };
                if (!data[key]) data[key] = { t1: base.t1, t2: { rate: base.t2?.rate || 0, fixed: base.t2?.fixed || 0 }, t3: base.t3 };
                const num = inp.value !== '' ? parseFloat(inp.value) : NaN;
                if (field === 't1') data[key].t1 = !isNaN(num) ? num : base.t1;
                else if (field === 't3') data[key].t3 = !isNaN(num) ? num : base.t3;
                else if (field === 't2rate') data[key].t2.rate = !isNaN(num) ? num : (base.t2?.rate || 0);
                else if (field === 't2fixed') data[key].t2.fixed = !isNaN(num) ? Math.round(num) : (base.t2?.fixed || 0);
            });
            TR.saveBaremePersonnalise(data, yyyyMm);
        }

        function refreshTableauFromBareme() {
            const tb = document.getElementById('fraisKmTableauTrajetsTbody');
            if (!tb) return;
            const shared = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
            const admin = shared?.admin;
            const exercice = shared?.exercice;
            if (!admin || !exercice) return;
            const f = getTableauFilterValues();
            tb.innerHTML = buildTableauTrajets(admin, exercice, f.month, f.year);
        }

        document.querySelectorAll('.frais-km-bareme-input').forEach(inp => {
            inp.addEventListener('change', function() {
                collectAndSaveBareme();
                refreshTableauFromBareme();
            });
            inp.addEventListener('blur', function() {
                collectAndSaveBareme();
                refreshTableauFromBareme();
            });
        });

        if (resetBtn) {
            resetBtn.addEventListener('click', function() {
                if (!TR || !TR.saveBaremePersonnalise) return;
                try { localStorage.removeItem('fraisKmBareme_' + yyyyMm); localStorage.setItem('fraisKmBaremeValide_' + yyyyMm, '0'); } catch (e) {}
                refreshBaremeBlock(yyyyMm);
                refreshTableauFromBareme();
            });
        }
    }

    function buildTableauTrajets(admin, exercice, filterMonth, filterYear) {
        const TR = window.TrajetsRemboursements;
        const users = TR.getUtilisateursConcernesVehicules(admin, exercice);
        const parDate = TR.getTrajetsParDate(exercice) || {};
        let dateStrs = Object.keys(parDate).sort();
        if (filterYear != null && filterYear !== '') {
            const y = parseInt(filterYear, 10);
            if (!isNaN(y)) dateStrs = dateStrs.filter(d => new Date(d + 'T12:00:00').getFullYear() === y);
        }
        if (filterMonth != null && filterMonth !== '' && filterMonth !== 'all') {
            const m = parseInt(filterMonth, 10);
            if (!isNaN(m) && m >= 1 && m <= 12) dateStrs = dateStrs.filter(d => new Date(d + 'T12:00:00').getMonth() + 1 === m);
        }
        const rows = [];
        let totalKmPro = 0, totalRemb = 0;
        let dateBandIndex = 0;
        dateStrs.forEach(dateStr => {
            const bgRow = dateBandIndex % 2 === 0 ? '' : ' background:rgba(0,0,0,0.04);';
            dateBandIndex++;
            const entries = parDate[dateStr] || [];
            const dateObj = new Date(dateStr + 'T12:00:00');
            const dateShort = dateObj.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
            entries.forEach(entry => {
                const u = users.find(x => x.refType === entry.refType && String(x.refIndex) === String(entry.refIndex));
                const cv = u?.puissanceFiscaleCV || 5;
                (entry.trajets || []).forEach((t, idx) => {
                    const kmEff = getEffectiveKm(t);
                    const pro = (t.type || 'pro') === 'pro';
                    const yyyyMm = getYyyyMmFromDateStr(dateStr);
                    const remb = pro ? TR.calculerRemboursementJour(kmEff, cv, yyyyMm).montantJour : 0;
                    if (pro) { totalKmPro += kmEff; totalRemb += remb; }
                    const distLabel = (t.distanceKm != null ? Number(t.distanceKm) : '') + (t.typeTrajet === 'aller_retour' ? ' (A/R)' : '') + ' km';
                    const rembCell = pro ? (remb.toFixed(2) + ' €') : '—';
                    const rowId = dateStr + '|' + (entry.refType || '') + '|' + String(entry.refIndex ?? '') + '|' + idx;
                    const moisValide = estMoisValide(exercice, yyyyMm, admin);
                    const rowValide = estRowValide(exercice, rowId, admin);
                    const rowClass = 'frais-km-row-trajet' + (moisValide ? ' frais-km-row-non-cliquable' : '');
                    const rowTitle = moisValide ? 'Mois validé - modification désactivée' : 'Cliquer pour modifier';
                    var vCell = moisValide ? '—' : '<button type="button" class="frais-km-btn-valider-row" data-row-id="' + esc(rowId) + '" title="' + (rowValide ? 'Dévalider la ligne' : 'Valider la ligne') + '" style="background:none;border:none;cursor:pointer;font-size:14px;font-weight:700;color:' + (rowValide ? 'var(--success-color)' : 'var(--text-secondary)') + ';">' + (rowValide ? '✓' : 'V') + '</button>';
                    rows.push(
                        '<tr class="' + rowClass + '" data-row-id="' + esc(rowId) + '" data-date="' + esc(dateStr) + '" data-ref-type="' + esc(entry.refType || '') + '" data-ref-index="' + esc(String(entry.refIndex ?? '')) + '" data-trajet-index="' + idx + '" title="' + esc(rowTitle) + '" style="' + bgRow + (moisValide ? ';cursor:default;' : '') + '">' +
                        '<td style="white-space:nowrap;">' + dateShort + '</td>' +
                        '<td>' + esc(t.heure || '') + '</td>' +
                        '<td>' + esc(t.adresseDepart || '') + '</td>' +
                        '<td>' + esc(t.adresseArrivee || '') + '</td>' +
                        '<td>' + distLabel + '</td>' +
                        '<td>' + (pro ? 'Pro' : 'Perso') + '</td>' +
                        '<td style="font-weight:600;color:var(--success-color);">' + rembCell + '</td>' +
                        '<td class="frais-km-col-valider" style="text-align:center;">' + vCell + '</td></tr>'
                    );
                });
            });
        });
        if (rows.length === 0) return '<tr><td colspan="8" style="text-align:center;color:var(--text-secondary);padding:24px;">Aucun trajet pour ce filtre. Ajoutez des trajets via le modal « Ajouter un trajet ».</td></tr>';
        const totalRow = '<tr style="font-weight:700;background:rgba(13,148,136,0.12);border-top:2px solid var(--border-color);"><td colspan="4" style="padding:10px 8px;">Total</td><td style="padding:10px 8px;">' + totalKmPro.toFixed(1) + ' km</td><td style="padding:10px 8px;">—</td><td style="padding:10px 8px;color:var(--success-color);">' + totalRemb.toFixed(2) + ' €</td><td style="padding:10px 8px;"></td></tr>';
        return rows.join('') + totalRow;
    }

    function getTableauFilterValues() {
        const moisEl = document.getElementById('fraisKmFilterMois');
        const anneeEl = document.getElementById('fraisKmFilterAnnee');
        return {
            month: moisEl && moisEl.value ? (moisEl.value === 'all' ? null : moisEl.value) : null,
            year: anneeEl && anneeEl.value ? (anneeEl.value === 'all' ? null : anneeEl.value) : null
        };
    }

    function getYyyyMmFromDateStr(dateStr) {
        if (!dateStr || dateStr.length < 7) return null;
        return dateStr.substring(0, 7);
    }

    function estMoisVerrouille(exercice, dateStr) {
        const yyyyMm = getYyyyMmFromDateStr(dateStr);
        if (!yyyyMm) return false;
        return typeof window.FraisKmReminderService !== 'undefined' && window.FraisKmReminderService.estMoisVerrouille(exercice, yyyyMm);
    }

    function estMoisValide(exercice, yyyyMm, admin) {
        if (!yyyyMm || !exercice) return false;
        try {
            var socId = (admin && admin.societe) ? (admin.societe.id || admin.societe.codeInterne || (admin.societe.siret || '').replace(/\D/g, '')) : '';
            var exCode = (exercice.codeExercice || exercice.id) ? String(exercice.codeExercice || exercice.id) : '';
            var key = 'fraisKmMontantValide_' + (socId || 'def') + '_' + (exCode || '') + '_' + yyyyMm;
            var stored = localStorage.getItem(key);
            if (!stored) return false;
            var d = JSON.parse(stored);
            return d && (d.montant != null);
        } catch (e) { return false; }
    }

    function estRowValide(exercice, rowId, admin) {
        if (!rowId || !exercice) return false;
        try {
            var socId = (admin && admin.societe) ? (admin.societe.id || admin.societe.codeInterne || (admin.societe.siret || '').replace(/\D/g, '')) : '';
            var exCode = (exercice.codeExercice || exercice.id) ? String(exercice.codeExercice || exercice.id) : '';
            var key = 'fraisKmRowValide_' + (socId || 'def') + '_' + (exCode || '') + '_' + String(rowId).replace(/\|/g, '_');
            return localStorage.getItem(key) === '1';
        } catch (e) { return false; }
    }

    function toggleRowValide(exercice, rowId, admin) {
        if (!rowId || !exercice) return;
        try {
            var socId = (admin && admin.societe) ? (admin.societe.id || admin.societe.codeInterne || (admin.societe.siret || '').replace(/\D/g, '')) : '';
            var exCode = (exercice.codeExercice || exercice.id) ? String(exercice.codeExercice || exercice.id) : '';
            var key = 'fraisKmRowValide_' + (socId || 'def') + '_' + (exCode || '') + '_' + String(rowId).replace(/\|/g, '_');
            var cur = localStorage.getItem(key) === '1';
            localStorage.setItem(key, cur ? '0' : '1');
        } catch (e) {}
    }

    /**
     * Supprime des trajets à partir de leurs identifiants de ligne (modifie l'exercice en place).
     * @param {Object} exercice - Exercice courant
     * @param {string[]} rowIds - Liste d'ids "dateStr|refType|refIndex|index"
     */
    function supprimerTrajetsParIds(exercice, rowIds) {
        if (!exercice) return;
        if (!exercice.juridique) exercice.juridique = {};
        if (!exercice.juridique.trajetsParDate) exercice.juridique.trajetsParDate = {};
        var TR = window.TrajetsRemboursements;
        if (!TR || !Array.isArray(rowIds) || rowIds.length === 0) return;

        var groupes = {};
        for (var i = 0; i < rowIds.length; i++) {
            var parts = (rowIds[i] || '').split('|');
            if (parts.length < 4) continue;
            var dateStr = parts[0];
            var refType = parts[1];
            var refIndex = parts[2];
            var index = parseInt(parts[3], 10);
            if (!dateStr || isNaN(index)) continue;
            var cle = dateStr + '|' + refType + '|' + refIndex;
            if (!groupes[cle]) groupes[cle] = { dateStr: dateStr, refType: refType, refIndex: refIndex, indices: [] };
            groupes[cle].indices.push(index);
        }

        var cles = Object.keys(groupes);
        for (var k = 0; k < cles.length; k++) {
            var g = groupes[cles[k]];
            var trajets = (TR.getTrajetsDuJour(exercice, g.dateStr, g.refType, g.refIndex) || []).slice();
            g.indices.sort(function(a, b) { return b - a; });
            for (var j = 0; j < g.indices.length; j++) {
                var idx = g.indices[j];
                if (idx >= 0 && idx < trajets.length) trajets.splice(idx, 1);
            }
            TR.setTrajetsDuJour(exercice, g.dateStr, g.refType, g.refIndex, trajets);
        }
    }

    function getTableauYears(exercice) {
        const parDate = typeof window.TrajetsRemboursements !== 'undefined' ? window.TrajetsRemboursements.getTrajetsParDate(exercice) || {} : {};
        const years = new Set();
        Object.keys(parDate).forEach(d => {
            const y = new Date(d + 'T12:00:00').getFullYear();
            years.add(y);
        });
        const current = new Date().getFullYear();
        years.add(current);
        return Array.from(years).sort((a, b) => b - a);
    }

    /** Retourne l’ensemble des numéros de mois (1–12) qui ont au moins un trajet pour l’année donnée (ou toutes si yearFilter null). */
    function getMonthsWithTrajets(exercice, yearFilter) {
        const parDate = typeof window.TrajetsRemboursements !== 'undefined' ? window.TrajetsRemboursements.getTrajetsParDate(exercice) || {} : {};
        const months = new Set();
        Object.keys(parDate).forEach(d => {
            const date = new Date(d + 'T12:00:00');
            if (yearFilter != null && yearFilter !== '' && date.getFullYear() !== parseInt(yearFilter, 10)) return;
            months.add(date.getMonth() + 1);
        });
        var now = new Date();
        if (yearFilter == null || yearFilter === '' || String(yearFilter) === String(now.getFullYear())) months.add(now.getMonth() + 1);
        return months;
    }

    /** Construit le HTML de la section « Suivi des paiements par mois ». */
    function buildSectionPaiementsHTML(admin, exercice) {
        var SVC = window.FraisKmReminderService;
        if (!SVC || !admin || !exercice) return '';
        var moisList = SVC.getMoisVerrouilles ? SVC.getMoisVerrouilles(exercice) : (exercice?.juridique?.fraisKmMoisVerrouilles || []).slice();
        if (!Array.isArray(moisList) || moisList.length === 0) {
            return '<div id="fraisKmSectionPaiements" style="margin-bottom:16px;padding:16px;background:linear-gradient(135deg,rgba(13,148,136,0.06),rgba(15,118,110,0.03));border-radius:12px;border:1px solid var(--border-color);">' +
                '<h4 style="font-size:14px;font-weight:600;margin:0 0 8px 0;">💰 Suivi des paiements par mois</h4>' +
                '<p style="font-size:13px;color:var(--text-secondary);margin:0;">Aucun paiement enregistré.</p></div>';
        }
        moisList.sort();
        var rows = [];
        var totalGen = 0;
        var TR = window.TrajetsRemboursements;
        var users = TR ? TR.getUtilisateursConcernesVehicules(admin, exercice) : [];
        var parDate = TR ? (TR.getTrajetsParDate(exercice) || {}) : {};
        moisList.forEach(function(yyyyMm) {
            var label = SVC.formatMoisLabel ? SVC.formatMoisLabel(yyyyMm) : yyyyMm;
            var parts = yyyyMm.split('-');
            var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10);
            var dernierJour = isNaN(y) || isNaN(m) ? '' : new Date(y, m, 0).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
            var montant = SVC.calculerMontantMois ? SVC.calculerMontantMois(exercice, yyyyMm, admin) : 0;
            totalGen += montant;
            var noms = [];
            Object.keys(parDate).forEach(function(dateStr) {
                var ds = dateStr.split('-');
                if (ds[0] !== String(y) || ds[1] !== String(m).padStart(2, '0')) return;
                (parDate[dateStr] || []).forEach(function(entry) {
                    var hasPro = (entry.trajets || []).some(function(t) { return (t.type || 'pro') === 'pro'; });
                    if (!hasPro) return;
                    var u = users.find(function(x) { return x.refType === entry.refType && String(x.refIndex) === String(entry.refIndex); });
                    var nom = u && u.nom ? u.nom.trim() : '';
                    if (nom && noms.indexOf(nom) < 0) noms.push(nom);
                });
            });
            var nomsStr = noms.length ? noms.join(', ') : '—';
            rows.push('<tr><td style="padding:8px 12px;">' + esc(label) + '</td><td style="padding:8px 12px;">' + esc(nomsStr) + '</td><td style="padding:8px 12px;color:var(--text-secondary);">' + esc(dernierJour) + '</td><td style="padding:8px 12px;font-weight:600;color:var(--success-color);text-align:right;">' + montant.toFixed(2) + ' €</td></tr>');
        });
        rows.push('<tr style="border-top:2px solid var(--border-color);background:rgba(13,148,136,0.08);"><td style="padding:10px 12px;font-weight:700;">Total</td><td style="padding:10px 12px;"></td><td style="padding:10px 12px;"></td><td style="padding:10px 12px;font-weight:700;color:var(--success-color);text-align:right;">' + totalGen.toFixed(2) + ' €</td></tr>');
        return '<div id="fraisKmSectionPaiements" style="margin-bottom:16px;padding:16px;background:linear-gradient(135deg,rgba(13,148,136,0.06),rgba(15,118,110,0.03));border-radius:12px;border:1px solid var(--border-color);">' +
            '<h4 style="font-size:14px;font-weight:600;margin:0 0 12px 0;">💰 Suivi des paiements par mois</h4>' +
            '<table class="table" style="font-size:13px;margin:0;max-width:520px;"><thead><tr style="background:rgba(13,148,136,0.1);"><th style="padding:8px 12px;text-align:left;">Mois</th><th style="padding:8px 12px;">Personne</th><th style="padding:8px 12px;">Dernier jour</th><th style="padding:8px 12px;text-align:right;">Montant payé</th></tr></thead><tbody>' + rows.join('') + '</tbody></table></div>';
    }

    /** Construit le HTML des options du select Mois. defaultMois (1-12) optionnel pour présélectionner. */
    function buildMoisOptionsHTML(exercice, selectedYear, defaultMois) {
        const monthsWithTrajets = getMonthsWithTrajets(exercice, selectedYear);
        const monthNames = [1,2,3,4,5,6,7,8,9,10,11,12].map(m => ({
            value: m,
            label: new Date(2000, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long' })
        }));
        let html = '<option value="all">Tous les mois</option>';
        monthNames.forEach(function(m) {
            const hasTrajets = monthsWithTrajets.has(m.value);
            const sel = (defaultMois != null && m.value === defaultMois) ? ' selected' : '';
            if (hasTrajets) {
                html += '<option value="' + m.value + '"' + sel + '>' + m.label + '</option>';
            } else {
                html += '<option value="' + m.value + '" disabled style="color:#9ca3af;font-style:italic;"' + sel + '>' + m.label + '</option>';
            }
        });
        return html;
    }

    function render(admin, exercice) {
        const container = document.getElementById(CONTAINER_ID);
        if (!container) return;
        if (typeof window.TrajetsRemboursements === 'undefined') {
            container.innerHTML = '<div class="alert alert-warning"><p>Module Trajets & Remboursements non chargé.</p></div>';
            return;
        }
        const TR = window.TrajetsRemboursements;
        const users = TR.getUtilisateursConcernesVehicules(admin, exercice);

        if (users.length === 0) {
            container.innerHTML = '<div class="frais-km-empty-state" style="text-align:center;padding:48px 24px;background:linear-gradient(135deg,rgba(13,148,136,0.06),rgba(15,118,110,0.04));border-radius:16px;border:1px dashed var(--border-color);"><div style="font-size:48px;margin-bottom:16px;opacity:0.7;">🚗</div><h3 style="font-size:18px;font-weight:600;color:var(--text-primary);margin-bottom:8px;">Aucun véhicule déclaré</h3><p style="font-size:14px;color:var(--text-secondary);max-width:420px;margin:0 auto;">Renseignez les véhicules dans la section <strong>Véhicules</strong> pour gérer les frais kilométriques.</p></div>';
            return;
        }

        const mergedAdresses = [];
        const seenAddr = new Set();
        users.forEach(u => {
            getToutesLesAdresses(admin, exercice, u).forEach(a => {
                const adr = (a.adresse || '').trim();
                if (adr && !seenAddr.has(adr)) { seenAddr.add(adr); mergedAdresses.push(a); }
            });
        });

        var now = new Date();
        var defaultMois = now.getMonth() + 1;
        var defaultAnnee = now.getFullYear();
        const moisOptions = buildMoisOptionsHTML(exercice, String(defaultAnnee), defaultMois);
        const years = getTableauYears(exercice);
        const anneeOptions = '<option value="all">Toutes les années</option>' + years.map(function(y) {
            return '<option value="' + y + '"' + (y === defaultAnnee ? ' selected' : '') + '>' + y + '</option>';
        }).join('');
        let html = buildSiretDatalist(getSiretsUtilisateur()) + buildAdressesDatalist(mergedAdresses);
        html += buildSectionPaiementsHTML(admin, exercice);
        html += '<div style="margin-bottom:20px;">';
        html += '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:12px;"><h4 style="font-size:14px;font-weight:600;margin:0;">Tableau des trajets</h4><div style="display:flex;gap:8px;align-items:center;"><button type="button" class="btn btn-primary btn-sm" id="fraisKmAddTrajetMain">➕ Ajouter un trajet</button></div></div>';
        html += '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:16px;margin-bottom:12px;padding:12px 16px;background:var(--bg-light,#f8fafc);border-radius:12px;border:1px solid var(--border-color);">';
        html += '<label style="display:flex;align-items:center;gap:8px;font-size:13px;"><span style="font-weight:600;">Mois</span><select id="fraisKmFilterMois" class="form-input form-select" style="padding:6px 10px;min-width:140px;">' + moisOptions + '</select></label>';
        html += '<label style="display:flex;align-items:center;gap:8px;font-size:13px;"><span style="font-weight:600;">Année</span><select id="fraisKmFilterAnnee" class="form-input form-select" style="padding:6px 10px;min-width:100px;">' + anneeOptions + '</select></label>';
        html += '<div id="fraisKmActionsMois" style="margin-left:auto;display:flex;align-items:center;gap:8px;"></div>';
        html += '</div>';
        html += '<div id="fraisKmBaremeWrapper">' + buildBaremeFiscalHTML(getCurrentYyyyMm()) + '</div>';
        html += '<div style="overflow-x:auto;border:1px solid var(--border-color);border-radius:12px;"><table class="table" style="font-size:13px;margin:0;width:100%;"><thead><tr style="background:rgba(13,148,136,0.08);"><th style="padding:10px 8px;">Date</th><th style="padding:10px 8px;">Heure</th><th style="padding:10px 8px;">Départ</th><th style="padding:10px 8px;">Arrivée</th><th style="padding:10px 8px;">Distance</th><th style="padding:10px 8px;">Type</th><th style="padding:10px 8px;">Remb.</th><th style="padding:10px 8px;width:36px;" title="Valider">V</th></tr></thead><tbody id="fraisKmTableauTrajetsTbody">' + buildTableauTrajets(admin, exercice, defaultMois, defaultAnnee) + '</tbody></table></div></div>';
        container.innerHTML = html;
        attachBaremeValidationHandler();
        attachCalendar(admin, exercice);
    }

    function handleFraisKmContainerClick(ev) {
        const td = ev.target?.closest?.('td');
        if (td) {
            const input = td.querySelector('input.trajet-jour-depart, input.trajet-jour-arrivee');
            if (input && typeof input.focus === 'function') { input.focus(); }
        }
    }

    function attachCalendar(admin, exercice) {
        const container = document.getElementById(CONTAINER_ID);
        if (!container) return;
        container.removeEventListener('click', handleFraisKmContainerClick);
        container.addEventListener('click', function(e) {
            var btnValider = e.target.closest && e.target.closest('.frais-km-btn-valider-row');
            if (btnValider) {
                var rowId = btnValider.getAttribute('data-row-id');
                if (rowId) {
                    var sharedData = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
                    var curAdmin = (sharedData && sharedData.admin) ? sharedData.admin : admin;
                    var curExercice = (sharedData && sharedData.exercice) ? sharedData.exercice : exercice;
                    toggleRowValide(curExercice, rowId, curAdmin);
                    if (typeof showNotification === 'function') showNotification(estRowValide(curExercice, rowId, curAdmin) ? 'Ligne validée.' : 'Validation de la ligne annulée.', 'success', 2500);
                    actualiserLignesTableau();
                }
                return;
            }
            var row = e.target.closest && e.target.closest('.frais-km-row-trajet');
            if (row) {
                if (row.classList && row.classList.contains('frais-km-row-non-cliquable')) {
                    if (typeof showNotification === 'function') showNotification('Mois validé : les trajets ne peuvent pas être modifiés. Dévalidez le montant pour réactiver.', 'warning', 5000);
                    return;
                }
                var rowId = row.getAttribute('data-row-id');
                if (rowId) ouvrirModalModifierTrajet(rowId);
                return;
            }
            handleFraisKmContainerClick(e);
        });
        function ouvrirModalModifierTrajet(rowId) {
            var parts = (rowId || '').split('|');
            if (parts.length < 4) return;
            var dateStr = parts[0], refType = parts[1], refIndex = parts[2];
            var trajetIndex = parseInt(parts[3], 10);
            if (!dateStr || isNaN(trajetIndex)) return;
            var sharedData = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
            var curExerciceForCheck = sharedData && sharedData.exercice ? sharedData.exercice : exercice;
            if (estMoisVerrouille(curExerciceForCheck, dateStr)) {
                if (typeof showNotification === 'function') showNotification('Ce mois est verrouillé (payé). Demandez un déverrouillage à l\'administrateur.', 'warning', 5000);
                return;
            }
            var curAdmin = sharedData && sharedData.admin ? sharedData.admin : admin;
            var curExercice = sharedData && sharedData.exercice ? sharedData.exercice : exercice;
            if (!curExercice || typeof window.TrajetsRemboursements === 'undefined') return;
            var TR = window.TrajetsRemboursements;
            var trajets = TR.getTrajetsDuJour(curExercice, dateStr, refType, refIndex) || [];
            var trajet = trajets[trajetIndex];
            if (!trajet) return;
            var users = TR.getUtilisateursConcernesVehicules(curAdmin, curExercice);
            var u = users.find(function(x) { return x.refType === refType && String(x.refIndex) === String(refIndex); });
            var cv = u ? (u.puissanceFiscaleCV || 5) : 5;
            var dateShort = new Date(dateStr + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
            function refreshTableau() {
                var tb = document.getElementById('fraisKmTableauTrajetsTbody');
                if (!tb) return;
                var data = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
                var a = data && data.admin ? data.admin : admin;
                var ex = data && data.exercice ? data.exercice : exercice;
                var f = getTableauFilterValues();
                tb.innerHTML = buildTableauTrajets(a, ex, f.month, f.year);
            }
            openAddTrajetModal(dateStr, dateShort, refType, refIndex, cv, null, function() {}, function() {}, curExercice, null, refreshTableau, { dateStr: dateStr, refType: refType, refIndex: refIndex, trajetIndex: trajetIndex, trajet: trajet });
        }

        /** Rafraîchit les lignes du tableau avec les données à jour (filtres conservés). Force le repaint. */
        function actualiserLignesTableau() {
            var tbody = document.getElementById('fraisKmTableauTrajetsTbody');
            if (!tbody) return;
            var sharedData = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
            var curAdmin = (sharedData && sharedData.admin) ? sharedData.admin : admin;
            var curExercice = (sharedData && sharedData.exercice) ? sharedData.exercice : exercice;
            var filtres = getTableauFilterValues();
            tbody.innerHTML = '';
            tbody.innerHTML = buildTableauTrajets(curAdmin, curExercice, filtres.month, filtres.year);
        }

        /** Rafraîchit la section « Suivi des paiements par mois ». */
        function refreshSectionPaiements() {
            var el = document.getElementById('fraisKmSectionPaiements');
            if (!el) return;
            var sharedData = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
            var curAdmin = (sharedData && sharedData.admin) ? sharedData.admin : admin;
            var curExercice = (sharedData && sharedData.exercice) ? sharedData.exercice : exercice;
            el.outerHTML = buildSectionPaiementsHTML(curAdmin, curExercice);
        }

        function refreshTableauFromFilter() {
            actualiserLignesTableau();
            updateActionsMoisPanel();
            const f = getTableauFilterValues();
            const yyyyMm = getYyyyMmFromFilter(f.month, f.year) || getCurrentYyyyMm();
            refreshBaremeBlock(yyyyMm);
        }

        function updateActionsMoisPanel() {
            var el = document.getElementById('fraisKmActionsMois');
            if (!el) return;
            var f = getTableauFilterValues();
            if (!f.month || !f.year || f.month === 'all' || f.year === 'all') {
                el.innerHTML = '';
                return;
            }
            var yyyyMm = f.year + '-' + String(f.month).padStart(2, '0');
            var sharedData = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
            var curAdmin = sharedData && sharedData.admin ? sharedData.admin : admin;
            var curExercice = sharedData && sharedData.exercice ? sharedData.exercice : exercice;
            var SVC = window.FraisKmReminderService;
            if (!SVC) { el.innerHTML = ''; return; }
            var verrouille = SVC.estMoisVerrouille(curExercice, yyyyMm);
            var label = SVC.formatMoisLabel ? SVC.formatMoisLabel(yyyyMm) : yyyyMm;
            var montant = SVC.calculerMontantMois ? SVC.calculerMontantMois(curExercice, yyyyMm, curAdmin) : 0;
            var montantStr = montant.toFixed(2) + ' €';
            if (verrouille) {
                var societeId = curAdmin && curAdmin.societe ? (curAdmin.societe.id || curAdmin.societe.codeInterne || (curAdmin.societe.siret || '').replace(/\D/g, '')) : '';
                var exCode = curExercice && (curExercice.codeExercice || curExercice.id) ? String(curExercice.codeExercice || curExercice.id) : '';
                var demandeEnAttente = SVC.existeDemandeEnAttente && SVC.existeDemandeEnAttente(yyyyMm, societeId, exCode);
                var btnHtml = demandeEnAttente
                    ? '<span style="font-size:13px;color:var(--text-secondary);">⏳ Demande en attente</span>'
                    : '<button type="button" class="btn btn-outline btn-sm" id="fraisKmDemanderDeverrouillage" title="Demander à l\'administrateur de déverrouiller">Déverrouiller</button>';
                el.innerHTML = '<span style="font-size:13px;font-weight:600;color:var(--text-primary);">Montant total : ' + montantStr + '</span>' +
                    '<span style="font-size:13px;color:var(--text-secondary);">🔒 ' + esc(label) + ' verrouillé (payé)</span>' + btnHtml;
                var btn = document.getElementById('fraisKmDemanderDeverrouillage');
                if (btn) btn.onclick = function() {
                    var societe = curAdmin && curAdmin.societe ? curAdmin.societe : null;
                    var result = SVC.ajouterDemandeDeDeverrouillage({
                        societeId: societe && (societe.id || societe.codeInterne) ? (societe.id || societe.codeInterne) : (societe && societe.siret ? societe.siret : ''),
                        societeLabel: societe && societe.raisonSociale ? societe.raisonSociale : 'Société',
                        codeExercice: curExercice && curExercice.codeExercice ? curExercice.codeExercice : '',
                        mois: yyyyMm,
                        userId: curAdmin && curAdmin.id ? curAdmin.id : '',
                        userLabel: curAdmin && curAdmin.dirigeant ? ((curAdmin.dirigeant.prenom || '') + ' ' + (curAdmin.dirigeant.nom || '')).trim() || curAdmin.username : 'Utilisateur'
                    });
                    if (result) {
                        if (typeof showNotification === 'function') showNotification('Demande de déverrouillage envoyée à l\'administrateur.', 'success', 4000);
                        updateActionsMoisPanel();
                    } else {
                        if (typeof showNotification === 'function') showNotification('Une demande est déjà en attente pour ce mois.', 'warning', 4000);
                        updateActionsMoisPanel();
                    }
                };
            } else {
                var socId = (curAdmin && curAdmin.societe) ? (curAdmin.societe.id || curAdmin.societe.codeInterne || (curAdmin.societe.siret || '').replace(/\D/g, '')) : '';
                var exCode = (curExercice && (curExercice.codeExercice || curExercice.id)) ? String(curExercice.codeExercice || curExercice.id) : '';
                var valideKey = 'fraisKmMontantValide_' + (socId || 'def') + '_' + (exCode || '') + '_' + yyyyMm;
                var dejaValide = false;
                try {
                    var stored = localStorage.getItem(valideKey);
                    if (stored) { var d = JSON.parse(stored); dejaValide = d && (d.montant != null); }
                } catch (e) {}
                var valideBadge = dejaValide ? '<span style="font-size:11px;color:var(--success-color);margin-left:6px;">✓ Validé</span>' : '';
                el.innerHTML = '<span style="font-size:13px;font-weight:600;color:var(--text-primary);">Montant total : ' + montantStr + valideBadge + '</span>' +
                    (dejaValide ? '<button type="button" class="btn btn-outline btn-sm" id="fraisKmDevaliderMontant" title="Annuler la validation du montant">✕ Dévalider</button>' : '') +
                    '<button type="button" class="btn btn-outline btn-sm" id="fraisKmValiderMontant" title="Valider le montant total pour ce mois">' + (dejaValide ? '✓ Revalider' : '✓ Valider le montant') + '</button>' +
                    '<button type="button" class="btn btn-success btn-sm" id="fraisKmPayerMontant" title="Payer le montant total et verrouiller le mois">💰 Payer le montant total</button>';
                var btnDevalider = document.getElementById('fraisKmDevaliderMontant');
                var btnValider = document.getElementById('fraisKmValiderMontant');
                var btnPayer = document.getElementById('fraisKmPayerMontant');
                if (btnDevalider) btnDevalider.onclick = function() {
                    try { localStorage.removeItem(valideKey); } catch (e) {}
                    if (typeof showNotification === 'function') showNotification('Validation annulée pour ' + label + '.', 'info', 3000);
                    updateActionsMoisPanel();
                    actualiserLignesTableau();
                };
                if (btnValider) btnValider.onclick = function() {
                    try {
                        var valideData = { montant: montant, date: new Date().toISOString(), mois: label };
                        localStorage.setItem(valideKey, JSON.stringify(valideData));
                    } catch (e) {}
                    if (typeof showNotification === 'function') showNotification('Montant validé : ' + montantStr + ' pour ' + label + '.', 'success', 4000);
                    updateActionsMoisPanel();
                    actualiserLignesTableau();
                };
                if (btnPayer) btnPayer.onclick = function() {
                    var msg = montant > 0
                        ? 'Confirmer le paiement de ' + montantStr + ' pour ' + label + ' ? Le mois sera verrouillé.'
                        : 'Confirmer le paiement pour ' + label + ' ? Le mois sera verrouillé.';
                    (typeof showModalConfirm === 'function' ? showModalConfirm(msg, 'Confirmation') : Promise.resolve(false)).then(function(ok) {
                    if (!ok) return;
                    SVC.marquerMoisCommePaye(curExercice, yyyyMm);
                    if (typeof showNotification === 'function') showNotification('Paiement enregistré. Mois verrouillé.', 'success', 4000);
                    updateActionsMoisPanel();
                    actualiserLignesTableau();
                    refreshSectionPaiements();
                    });
                };
            }
        }
        const selMois = document.getElementById('fraisKmFilterMois');
        const selAnnee = document.getElementById('fraisKmFilterAnnee');
        if (selMois) selMois.addEventListener('change', refreshTableauFromFilter);
        if (selAnnee) {
            selAnnee.addEventListener('change', function() {
                const yearVal = selAnnee.value;
                if (selMois) {
                    const currentMois = selMois.value;
                    selMois.innerHTML = buildMoisOptionsHTML(exercice, yearVal === 'all' ? null : yearVal);
                    const opt = selMois.querySelector('option[value="' + currentMois + '"]');
                    if (!opt || opt.disabled) selMois.value = 'all';
                    else selMois.value = currentMois;
                }
                refreshTableauFromFilter();
            });
        }

        const addBtn = document.getElementById('fraisKmAddTrajetMain');
        if (addBtn) {
            addBtn.onclick = function() {
                const TR = window.TrajetsRemboursements;
                if (!TR) return;
                const users = TR.getUtilisateursConcernesVehicules(admin, exercice);
                const first = users[0];
                if (!first) return;
                const sharedData = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
                const ex = sharedData?.exercice || exercice;
                const today = new Date();
                var dateStr = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');
                dateStr = clamperDatePeriode(dateStr, ex);
                const dateShort = new Date(dateStr + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                const refType = first.refType || 'dirigeant';
                const refIndex = first.refIndex ?? 0;
                const cv = first.puissanceFiscaleCV || 5;
                function refreshTableau() {
                    const tb = document.getElementById('fraisKmTableauTrajetsTbody');
                    if (!tb) return;
                    const data = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
                    const curAdmin = data && data.admin ? data.admin : admin;
                    const curExercice = data && data.exercice ? data.exercice : exercice;
                    const f = getTableauFilterValues();
                    tb.innerHTML = buildTableauTrajets(curAdmin, curExercice, f.month, f.year);
                }
                openAddTrajetModal(dateStr, dateShort, refType, refIndex, cv, null, function() {}, function() {}, ex, null, refreshTableau);
            };
        }
        updateActionsMoisPanel();
    }

    /** Km effectifs pour remboursement : aller simple = distance, aller retour = 2 × distance */
    function getEffectiveKm(t) {
        const km = parseFloat(t.distanceKm) || 0;
        return (t.typeTrajet === 'aller_retour') ? km * 2 : km;
    }

    /** Génère les dates d’occurrence selon la récurrence (dateDebut/dateFin au format YYYY-MM-DD). Max 400 dates. */
    function generateOccurrenceDates(recurrence, dateDebut, dateFin) {
        if (!dateDebut) return [];
        const out = [];
        const toDate = (s) => new Date(s + 'T12:00:00');
        const toStr = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
        let d = toDate(dateDebut);
        const fin = dateFin ? toDate(dateFin) : d;
        if (fin < d && recurrence !== 'ponctuel') return [];

        if (recurrence === 'ponctuel' || !recurrence) {
            out.push(toStr(d));
            return out;
        }
        const max = 400;
        if (recurrence === 'quotidien') {
            while (d <= fin && out.length < max) { out.push(toStr(d)); d.setDate(d.getDate() + 1); }
        } else if (recurrence === 'lundi_vendredi') {
            while (d <= fin && out.length < max) {
                const jour = d.getDay();
                if (jour >= 1 && jour <= 5) out.push(toStr(d));
                d.setDate(d.getDate() + 1);
            }
        } else if (recurrence === 'hebdomadaire') {
            while (d <= fin && out.length < max) { out.push(toStr(d)); d.setDate(d.getDate() + 7); }
        } else if (recurrence === 'mensuel') {
            while (d <= fin && out.length < max) { out.push(toStr(d)); d.setMonth(d.getMonth() + 1); }
        } else if (recurrence === 'trimestrielle') {
            while (d <= fin && out.length < max) { out.push(toStr(d)); d.setMonth(d.getMonth() + 3); }
        } else if (recurrence === 'annuel') {
            while (d <= fin && out.length < max) { out.push(toStr(d)); d.setFullYear(d.getFullYear() + 1); }
        } else {
            out.push(toStr(toDate(dateDebut)));
        }
        return out;
    }

    /** Clé pour détecter un doublon : même jour = même départ + même arrivée (heure non prise en compte) */
    function trajetKey(t) {
        const d = (t.adresseDepart || '').trim();
        const a = (t.adresseArrivee || '').trim();
        return d + '|' + a;
    }

    /** Supprime les doublons (conserve la première occurrence de chaque clé). */
    function deduplicateTrajetsDuJour(trajets) {
        if (!Array.isArray(trajets)) return [];
        const seen = new Set();
        return trajets.filter(t => {
            const key = trajetKey(t);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    function openAddTrajetModal(dateStr, dateShort, refType, refIndex, cv, tbody, refreshTotaux, collectAndSave, exercice, panelDateStr, onAdded, editContext) {
        const existing = document.getElementById(MODAL_ADD_TRAJET_ID);
        if (existing) existing.remove();
        var dateStrClamped = clamperDatePeriode(dateStr || '', exercice);
        var periode = getPeriodeExercice(exercice);
        const TR = window.TrajetsRemboursements;
        const isEdit = !!editContext;
        const modalTitle = isEdit ? '✏️ Modifier un trajet' : '➕ Ajouter un trajet';
        const modalHtml = '<div class="modal-overlay" id="' + MODAL_ADD_TRAJET_ID + '" style="position:fixed;inset:0;background:rgba(0,0,0,0.4);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px;overflow-y:auto;">' +
            '<div class="modal" style="background:var(--bg-primary);border-radius:16px;max-width:520px;width:100%;max-height:calc(100vh - 40px);box-shadow:0 20px 60px rgba(0,0,0,0.2);overflow:hidden;display:flex;flex-direction:column;">' +
            '<div style="padding:20px 24px;border-bottom:1px solid var(--border-color);display:flex;align-items:center;justify-content:space-between;flex-shrink:0;">' +
            '<h4 id="fraisKmModalTitle" style="margin:0;font-size:18px;">' + modalTitle + '</h4>' +
            '<button type="button" class="modal-close" onclick="(function(){ var m=document.getElementById(\'' + MODAL_ADD_TRAJET_ID + '\'); if(m)m.remove(); })();" style="background:none;border:none;font-size:24px;cursor:pointer;line-height:1;color:var(--text-secondary);" aria-label="Fermer">&times;</button>' +
            '</div>' +
            '<div style="padding:24px;overflow-y:auto;flex:1 1 auto;min-height:0;">' +
            '<div style="margin-bottom:18px;"><span style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-secondary);">Date et heure</span></div>' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:20px;">' +
            '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Date</label><input type="date" id="fraisKmModalDate" class="form-input" value="' + esc(dateStrClamped || dateStr || '') + '" style="width:100%;padding:10px 12px;"></div>' +
            '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Heure</label><input type="time" id="fraisKmModalHeure" class="form-input" style="width:100%;padding:10px 12px;"></div>' +
            '</div>' +
            '<div style="margin-bottom:18px;"><span style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-secondary);">Parcours</span></div>' +
            '<div style="display:grid;gap:12px;margin-bottom:20px;">' +
            '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Départ</label><input type="text" id="fraisKmModalDepart" class="form-input" list="' + DATALIST_ID + '" placeholder="Raison sociale ou adresse" style="width:100%;padding:10px 12px;"></div>' +
            '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Arrivée</label><input type="text" id="fraisKmModalArrivee" class="form-input" list="' + DATALIST_ID + '" placeholder="Raison sociale ou adresse" style="width:100%;padding:10px 12px;"></div>' +
            '<div><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Distance (km) — aller simple</label><input type="number" id="fraisKmModalDistance" class="form-input" min="0" step="0.1" value="" placeholder="Doublée automatiquement si aller retour" style="width:100%;padding:10px 12px;"></div>' +
            '</div>' +
            '<div style="margin-bottom:18px;"><span style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-secondary);">Type de trajet</span></div>' +
            '<div style="display:flex;gap:16px;margin-bottom:20px;flex-wrap:wrap;">' +
            '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="radio" name="fraisKmModalTypeTrajet" value="aller_simple" checked> <span>Aller simple</span></label>' +
            '<label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="radio" name="fraisKmModalTypeTrajet" value="aller_retour"> <span>Aller retour</span></label>' +
            '</div>' +
            '<div style="margin-bottom:18px;"><span style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-secondary);">Type</span></div>' +
            '<div style="margin-bottom:20px;"><select id="fraisKmModalType" class="form-input form-select" style="width:100%;padding:10px 12px;"><option value="pro" selected>Pro</option><option value="perso">Perso</option></select></div>' +
            '<div id="fraisKmModalRecurrenceWrap" style="margin-bottom:18px;"><span style="font-size:11px;font-weight:700;text-transform:uppercase;color:var(--text-secondary);">Récurrence</span></div>' +
            '<div id="fraisKmModalRecurrenceFields" style="display:grid;gap:12px;margin-bottom:20px;">' +
            '<div><select id="fraisKmModalRecurrence" class="form-input form-select" style="width:100%;padding:10px 12px;"><option value="ponctuel" selected>Ponctuel</option><option value="lundi_vendredi">Du lundi au vendredi</option><option value="quotidien">Quotidien</option><option value="hebdomadaire">Hebdomadaire</option><option value="mensuel">Mensuel</option><option value="trimestrielle">Trimestrielle</option><option value="annuel">Annuel</option></select></div>' +
            '<div id="fraisKmModalDateFinWrap" style="display:none;"><label style="display:block;font-size:12px;font-weight:600;margin-bottom:4px;">Date de fin</label><input type="date" id="fraisKmModalDateFin" class="form-input" style="width:100%;padding:10px 12px;"></div>' +
            '</div>' +
            '<div style="display:flex;gap:10px;margin-top:24px;justify-content:space-between;flex-wrap:wrap;">' +
            '<div style="display:flex;gap:8px;"><button type="button" class="btn btn-outline btn-danger" id="fraisKmModalSupprimer" style="display:none;" title="Supprimer ce trajet">🗑️ Supprimer</button></div>' +
            '<div style="display:flex;gap:8px;"><button type="button" class="btn btn-outline" id="fraisKmModalAnnuler">Annuler</button>' +
            '<button type="button" class="btn btn-primary" id="fraisKmModalAjouter">Ajouter (auto-save)</button></div>' +
            '</div></div></div></div>';
        document.body.insertAdjacentHTML('beforeend', modalHtml);
        const overlay = document.getElementById(MODAL_ADD_TRAJET_ID);

        if (periode) {
            var dateInput = document.getElementById('fraisKmModalDate');
            var dateFinInputEl = document.getElementById('fraisKmModalDateFin');
            if (dateInput) { dateInput.min = periode.min; dateInput.max = periode.max; }
            if (dateFinInputEl) { dateFinInputEl.min = periode.min; dateFinInputEl.max = periode.max; }
        }

        if (isEdit && editContext && editContext.trajet) {
            var t = editContext.trajet;
            var heureEl = document.getElementById('fraisKmModalHeure');
            var departEl = document.getElementById('fraisKmModalDepart');
            var arriveeEl = document.getElementById('fraisKmModalArrivee');
            var distEl = document.getElementById('fraisKmModalDistance');
            var typeEl = document.getElementById('fraisKmModalType');
            if (heureEl) heureEl.value = t.heure || '';
            if (departEl) departEl.value = t.adresseDepart || '';
            if (arriveeEl) arriveeEl.value = t.adresseArrivee || '';
            if (distEl) distEl.value = (t.distanceKm != null ? t.distanceKm : '') + '';
            if (typeEl) typeEl.value = t.type || 'pro';
            var typeTrajetVal = (t.typeTrajet === 'aller_retour') ? 'aller_retour' : 'aller_simple';
            var radio = overlay.querySelector('input[name="fraisKmModalTypeTrajet"][value="' + typeTrajetVal + '"]');
            if (radio) radio.checked = true;
            var recurWrap = document.getElementById('fraisKmModalRecurrenceWrap');
            var recurFields = document.getElementById('fraisKmModalRecurrenceFields');
            if (recurWrap) recurWrap.style.display = 'none';
            if (recurFields) recurFields.style.display = 'none';
            var btnAjouter = document.getElementById('fraisKmModalAjouter');
            if (btnAjouter) btnAjouter.style.display = 'none';
            var btnSupprimer = document.getElementById('fraisKmModalSupprimer');
            if (btnSupprimer) btnSupprimer.style.display = 'inline-block';
            if (btnAjouter) {
                btnAjouter.style.display = 'inline-block';
                btnAjouter.textContent = 'Appliquer (auto-save)';
            }
        }

        const recurSel = document.getElementById('fraisKmModalRecurrence');
        const dateFinWrap = document.getElementById('fraisKmModalDateFinWrap');
        const dateFinInput = document.getElementById('fraisKmModalDateFin');
        const dateDebutInput = document.getElementById('fraisKmModalDate');
        function toggleDateFin() {
            const v = recurSel && recurSel.value ? recurSel.value : 'ponctuel';
            if (dateFinWrap) dateFinWrap.style.display = (v !== 'ponctuel' && v !== '') ? 'block' : 'none';
            if (dateFinInput && dateDebutInput) {
                if (dateDebutInput.value) {
                    dateFinInput.min = dateDebutInput.value;
                    if (!dateFinInput.value || dateFinInput.value < dateDebutInput.value) dateFinInput.value = dateDebutInput.value;
                }
            }
        }
        if (recurSel) recurSel.addEventListener('change', toggleDateFin);
        if (dateDebutInput) dateDebutInput.addEventListener('change', toggleDateFin);
        toggleDateFin();

        document.getElementById('fraisKmModalAnnuler').onclick = function() { overlay.remove(); };

        var btnSupprimerModal = document.getElementById('fraisKmModalSupprimer');
        if (btnSupprimerModal && isEdit && editContext) {
            btnSupprimerModal.onclick = function() {
                var ec = editContext;
                if (estMoisVerrouille(exercice, ec.dateStr)) {
                    if (typeof showNotification === 'function') showNotification('Ce mois est verrouillé (payé). Demandez un déverrouillage à l\'administrateur.', 'warning', 5000);
                    return;
                }
                var msg = 'Voulez-vous vraiment supprimer ce trajet ?';
                (typeof showModalConfirm === 'function' ? showModalConfirm(msg, 'Confirmation') : Promise.resolve(false)).then(function(ok) {
                if (!ok) return;
                var rowId = ec.dateStr + '|' + (ec.refType || '') + '|' + String(ec.refIndex ?? '') + '|' + ec.trajetIndex;
                supprimerTrajetsParIds(exercice, [rowId]);
                if (typeof onAdded === 'function') onAdded();
                if (typeof showNotification === 'function') showNotification('Trajet supprimé.', 'success', 3000);
                overlay.remove();
                });
            };
        }

        async function doAddTrajet(andPersist) {
            const dateInput = document.getElementById('fraisKmModalDate');
            const dateChoisie = (dateInput && dateInput.value) ? dateInput.value.trim() : dateStr;
            const typeTrajetRadio = overlay.querySelector('input[name="fraisKmModalTypeTrajet"]:checked');
            const typeTrajet = (typeTrajetRadio && typeTrajetRadio.value) ? typeTrajetRadio.value : 'aller_simple';

            const heure = (document.getElementById('fraisKmModalHeure').value || '').trim();
            const adresseDepart = (document.getElementById('fraisKmModalDepart').value || '').trim();
            const adresseArrivee = (document.getElementById('fraisKmModalArrivee').value || '').trim();
            const distanceKm = parseFloat(document.getElementById('fraisKmModalDistance').value) || 0;
            const type = document.getElementById('fraisKmModalType').value || 'pro';
            const nouveau = { heure, adresseDepart, adresseArrivee, distanceKm, type, typeTrajet: typeTrajet === 'aller_retour' ? 'aller_retour' : 'aller_simple' };

            if (!exercice || !dateChoisie) { overlay.remove(); return; }
            if (periode && !dateDansPeriodeExercice(dateChoisie, exercice)) {
                if (typeof showNotification === 'function') showNotification('La date doit être dans la période de l\'exercice comptable (' + periode.min + ' à ' + periode.max + ').', 'warning', 5000);
                return;
            }
            if (estMoisVerrouille(exercice, dateChoisie)) {
                if (typeof showNotification === 'function') showNotification('Ce mois est verrouillé (payé). Demandez un déverrouillage à l\'administrateur.', 'warning', 5000);
                return;
            }

            if (isEdit && editContext) {
                var ec = editContext;
                var origDate = ec.dateStr;
                var trajetsOrig = (TR.getTrajetsDuJour(exercice, origDate, ec.refType, ec.refIndex) || []).slice();
                if (ec.trajetIndex >= 0 && ec.trajetIndex < trajetsOrig.length) {
                    if (dateChoisie === origDate) {
                        trajetsOrig[ec.trajetIndex] = nouveau;
                        TR.setTrajetsDuJour(exercice, origDate, ec.refType, ec.refIndex, trajetsOrig);
                    } else {
                        trajetsOrig.splice(ec.trajetIndex, 1);
                        TR.setTrajetsDuJour(exercice, origDate, ec.refType, ec.refIndex, trajetsOrig);
                        var trajetsNew = TR.getTrajetsDuJour(exercice, dateChoisie, ec.refType, ec.refIndex) || [];
                        TR.setTrajetsDuJour(exercice, dateChoisie, ec.refType, ec.refIndex, trajetsNew.concat([nouveau]));
                    }
                    if (typeof showNotification === 'function') showNotification('Trajet modifié.', 'success', 3000);
                }
            } else {
                const dateFinRaw = document.getElementById('fraisKmModalDateFin');
                const dateFin = (dateFinRaw && dateFinRaw.value) ? dateFinRaw.value.trim() : null;
                const recurrence = (document.getElementById('fraisKmModalRecurrence') && document.getElementById('fraisKmModalRecurrence').value) ? document.getElementById('fraisKmModalRecurrence').value : 'ponctuel';
                var occurrenceDates = generateOccurrenceDates(recurrence, dateChoisie, recurrence === 'ponctuel' ? null : dateFin);
                if (periode) {
                    occurrenceDates = occurrenceDates.filter(function(d) { return dateDansPeriodeExercice(d, exercice); });
                    if (occurrenceDates.length === 0) {
                        if (typeof showNotification === 'function') showNotification('Aucune date dans la période de l\'exercice (' + periode.min + ' à ' + periode.max + ').', 'warning', 5000);
                        return;
                    }
                }
                if (occurrenceDates.length === 0) {
                    if (typeof showNotification === 'function') showNotification('Vérifiez la date de début et la date de fin.', 'warning', 4000);
                    return;
                }
                if (recurrence !== 'ponctuel' && !dateFin) {
                    if (typeof showNotification === 'function') showNotification('Indiquez une date de fin pour cette récurrence.', 'warning', 4000);
                    return;
                }
                var addedCount = 0;
                for (var i = 0; i < occurrenceDates.length; i++) {
                    var d = occurrenceDates[i];
                    var trajetsExistants = TR.getTrajetsDuJour(exercice, d, refType, refIndex) || [];
                    var avecNouveau = trajetsExistants.concat([nouveau]);
                    var uniques = deduplicateTrajetsDuJour(avecNouveau);
                    if (uniques.length < avecNouveau.length) {
                        var msg = 'Un trajet identique existe déjà pour ce jour. L\'ajouter quand même ?';
                        var ok = await (typeof showModalConfirm === 'function' ? showModalConfirm(msg, 'Confirmation') : Promise.resolve(false));
                        if (!ok) continue;
                    }
                    TR.setTrajetsDuJour(exercice, d, refType, refIndex, avecNouveau);
                    addedCount++;
                }
                if (addedCount > 0) {
                    var dateShortChoisie = new Date(dateChoisie + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                    if (addedCount === 1) {
                        if (typeof showNotification === 'function') showNotification('Trajet ajouté pour le ' + dateShortChoisie + '.', 'success', 3000);
                    } else {
                        if (typeof showNotification === 'function') showNotification(addedCount + ' trajets ajoutés (récurrence).', 'success', 4000);
                    }
                }
            }

            if (!isEdit && dateChoisie === panelDateStr && tbody) {
                const dateShortChoisie = new Date(dateChoisie + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                const pro = type === 'pro';
                const kmEff = getEffectiveKm(nouveau);
                const yyyyMmModal = getYyyyMmFromDateStr(dateChoisie);
                const remb = pro ? TR.calculerRemboursementJour(kmEff, cv, yyyyMmModal).montantJour : 0;
                const tr = document.createElement('tr');
                tr.className = 'trajet-jour-row';
                const arSuffix = nouveau.typeTrajet === 'aller_retour' ? ' (A/R)' : '';
                tr.innerHTML = '<td style="white-space:nowrap;font-size:12px;color:var(--text-secondary);">' + esc(dateShortChoisie) + '</td><td><input type="time" class="trajet-jour-heure form-input" value="' + esc(heure) + '" style="width:80px;padding:6px;"></td><td><input type="text" class="trajet-jour-depart form-input" list="' + DATALIST_ID + '" value="' + esc(adresseDepart) + '" style="min-width:140px;padding:6px 8px;width:100%;position:relative;z-index:1;pointer-events:auto;"></td><td><input type="text" class="trajet-jour-arrivee form-input" list="' + DATALIST_ID + '" value="' + esc(adresseArrivee) + '" style="min-width:140px;padding:6px 8px;width:100%;position:relative;z-index:1;pointer-events:auto;"></td><td><input type="number" class="trajet-jour-distance form-input" min="0" step="0.1" value="' + (distanceKm || '') + '" style="width:70px;">' + arSuffix + ' km</td><td><select class="trajet-jour-type form-input" style="width:80px;"><option value="pro"' + (pro ? ' selected' : '') + '>Pro</option><option value="perso"' + (!pro ? ' selected' : '') + '>Perso</option></select></td><td class="trajet-jour-remb">' + (pro ? remb.toFixed(2) + ' €' : '—') + '</td><td><button type="button" class="btn btn-sm btn-outline trajet-jour-suppr" title="Supprimer">✕</button></td>';
                tbody.appendChild(tr);
                tr.querySelector('.trajet-jour-heure').addEventListener('change', collectAndSave);
                tr.querySelector('.trajet-jour-distance').addEventListener('input', refreshTotaux);
                tr.querySelector('.trajet-jour-type').addEventListener('change', function() { refreshTotaux(); collectAndSave(); });
                tr.querySelector('.trajet-jour-suppr').onclick = function() { tr.remove(); refreshTotaux(); collectAndSave(); };
                refreshTotaux();
                collectAndSave();
            }
            if (typeof onAdded === 'function') onAdded();
            if (andPersist) {
                if (typeof window.saveFraisKilometriques === 'function') window.saveFraisKilometriques();
                else if (typeof SaveManager !== 'undefined' && typeof SaveManager.scheduleSaveView === 'function') {
                    SaveManager.scheduleSaveView('fraisKilometriques', { delayMs: 0 });
                    if (typeof SaveManager.flushScheduledSaves === 'function') SaveManager.flushScheduledSaves();
                    if (typeof showNotification === 'function') showNotification('✅ Enregistré.', 'success', 3000);
                }
            }
            overlay.remove();
        }

        document.getElementById('fraisKmModalAjouter').onclick = function() { doAddTrajet(true); };
    }

    function computeTotauxJour(trajets, cv, dateStr) {
        const TR = window.TrajetsRemboursements;
        const yyyyMm = getYyyyMmFromDateStr(dateStr);
        let kmPro = 0, montantJour = 0;
        (trajets || []).forEach(t => {
            const km = getEffectiveKm(t);
            if ((t.type || 'pro') === 'pro') { kmPro += km; montantJour += TR?.calculerRemboursementJour(km, cv, yyyyMm)?.montantJour || 0; }
        });
        return { kmPro, montantJour };
    }

    function computeCumulSemaineMois(exercice, dateStr, refType, refIndex, trajetsDuJourEnCours, cv) {
        const TR = window.TrajetsRemboursements;
        const parDate = TR.getTrajetsParDate(exercice) || {};
        const date = new Date(dateStr + 'T12:00:00');
        const debSemaine = new Date(date);
        debSemaine.setDate(date.getDate() - date.getDay() + (date.getDay() === 0 ? -6 : 1));
        const finSemaine = new Date(debSemaine.getTime() + 7 * 86400000);
        const dernierJour = new Date(debSemaine.getTime() + 6 * 86400000);
        const debMois = new Date(date.getFullYear(), date.getMonth(), 1);
        const labelSemaine = debSemaine.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' - ' + dernierJour.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
        const labelMois = debMois.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
        let semaine = 0, mois = 0;
        function add(trajets, dStr) {
            const d = new Date(dStr + 'T12:00:00');
            const yyyyMm = getYyyyMmFromDateStr(dStr);
            (trajets || []).forEach(t => {
                if ((t.type || 'pro') !== 'pro') return;
                const m = TR.calculerRemboursementJour(getEffectiveKm(t), cv, yyyyMm).montantJour;
                if (d >= debSemaine && d < finSemaine) semaine += m;
                if (d.getMonth() === debMois.getMonth() && d.getFullYear() === debMois.getFullYear()) mois += m;
            });
        }
        Object.keys(parDate).forEach(dStr => {
            const entries = parDate[dStr] || [];
            const e = entries.find(x => x.refType === refType && String(x.refIndex) === String(refIndex));
            const trajets = (dStr === dateStr && Array.isArray(trajetsDuJourEnCours)) ? trajetsDuJourEnCours : (e?.trajets || []);
            add(trajets, dStr);
        });
        if (Array.isArray(trajetsDuJourEnCours) && !parDate[dateStr]) add(trajetsDuJourEnCours, dateStr);
        return { semaine, mois, labelSemaine, labelMois };
    }

    function flushTrajetsDuJourPanelIfOpen() {
        const panel = document.getElementById('fraisKmJourPanel');
        const tbody = document.getElementById('fraisKmJourTrajetsTbody');
        if (!panel || !tbody || panel.style.display === 'none' || typeof window.TrajetsRemboursements === 'undefined') return;
        const dateStr = panel.getAttribute('data-date');
        const refType = panel.getAttribute('data-ref-type');
        const refIndex = panel.getAttribute('data-ref-index');
        const sharedData = typeof getSharedViewData === 'function' ? getSharedViewData() : null;
        const exercice = sharedData?.exercice;
        if (!dateStr || refType == null || refIndex == null || !exercice) return;
        const rows = tbody.querySelectorAll('.trajet-jour-row');
        const trajets = Array.from(rows).map(row => ({
            heure: row.querySelector('.trajet-jour-heure')?.value || '',
            adresseDepart: row.querySelector('.trajet-jour-depart')?.value || '',
            adresseArrivee: row.querySelector('.trajet-jour-arrivee')?.value || '',
            distanceKm: parseFloat(row.querySelector('.trajet-jour-distance')?.value) || 0,
            type: row.querySelector('.trajet-jour-type')?.value || 'pro'
        }));
        const uniques = deduplicateTrajetsDuJour(trajets);
        window.TrajetsRemboursements.setTrajetsDuJour(exercice, dateStr, refType, refIndex, uniques);
    }

    function save() {
        flushTrajetsDuJourPanelIfOpen();
        if (typeof SaveManager === 'undefined' || !SaveManager.scheduleSaveView || !SaveManager.scheduleSaveView('fraisKilometriques', { delayMs: 0 })) {
            if (typeof showNotification === 'function') showNotification('Erreur lors de l\'enregistrement des frais kilométriques.', 'error', 4000);
            return false;
        }
        if (typeof SaveManager.flushScheduledSaves === 'function') SaveManager.flushScheduledSaves();
        if (typeof showNotification === 'function') showNotification('✅ Frais kilométriques enregistrés.', 'success', 4000);
        if (typeof window.currentAdmin !== 'undefined' && window.dataManager) window.currentAdmin = window.dataManager.getCurrentAdministrateur();
        init();
        return true;
    }

    window.FraisKilometriquesManager = { init, render, save, openTrajetsDuJourFromCalendar, CONTAINER_ID };
    window.openTrajetsDuJourFromCalendar = openTrajetsDuJourFromCalendar;
    window.initFraisKilometriquesView = function() { FraisKilometriquesManager.init(); };
    window.saveFraisKilometriques = function() { return FraisKilometriquesManager.save(); };
    console.log('✅ FraisKilometriquesManager chargé');
})();
