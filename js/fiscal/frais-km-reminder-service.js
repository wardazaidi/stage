/**
 * 🛣️ FRAIS KM - RAPPELS ET VERROUILLAGE
 * - 5 de chaque mois : rappel compléter les trajets
 * - 15 de chaque mois : demande de paiement du mois précédent
 * - Marquer payé → verrouille le mois
 * - Demande de déverrouillage → visible par l'administrateur
 */
(function() {
    'use strict';

    const STORAGE_DEMANDES = 'fraisKmDemandesDeverrouillage';

    function getMoisVerrouilles(exercice) {
        if (!exercice || !exercice.juridique) return [];
        const arr = exercice.juridique.fraisKmMoisVerrouilles;
        return Array.isArray(arr) ? arr.slice() : [];
    }

    function setMoisVerrouilles(exercice, moisList) {
        if (!exercice || !exercice.juridique) return;
        exercice.juridique.fraisKmMoisVerrouilles = Array.isArray(moisList) ? moisList.slice() : [];
    }

    function estMoisVerrouille(exercice, yyyyMm) {
        const list = getMoisVerrouilles(exercice);
        return list.indexOf(yyyyMm) >= 0;
    }

    function verrouillerMois(exercice, yyyyMm) {
        const list = getMoisVerrouilles(exercice);
        if (list.indexOf(yyyyMm) >= 0) return;
        list.push(yyyyMm);
        list.sort();
        setMoisVerrouilles(exercice, list);
    }

    function deverrouillerMois(exercice, yyyyMm) {
        const list = getMoisVerrouilles(exercice).filter(m => m !== yyyyMm);
        setMoisVerrouilles(exercice, list);
    }

    function getDemandesDeverrouillage() {
        try {
            const raw = localStorage.getItem(STORAGE_DEMANDES);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            return [];
        }
    }

    function saveDemandes(list) {
        try {
            localStorage.setItem(STORAGE_DEMANDES, JSON.stringify(list || []));
        } catch (e) {}
    }

    function existeDemandeEnAttente(mois, societeId, codeExercice) {
        const list = getDemandesDeverrouillage();
        var socNorm = societeId ? String(societeId).replace(/\D/g, '') : '';
        return list.some(function(d) {
            if (d.statut !== 'en_attente' || d.mois !== mois) return false;
            var dSoc = d.societeId ? String(d.societeId).replace(/\D/g, '') : '';
            var socMatch = !socNorm || !dSoc || socNorm === dSoc;
            var exMatch = !codeExercice || !d.codeExercice || String(d.codeExercice) === String(codeExercice);
            return socMatch && exMatch;
        });
    }

    function ajouterDemandeDeDeverrouillage(demande) {
        if (!demande || !demande.mois) return null;
        var socId = demande.societeId ? String(demande.societeId).replace(/\D/g, '') : '';
        if (existeDemandeEnAttente(demande.mois, socId || demande.societeId, demande.codeExercice)) return null;
        const list = getDemandesDeverrouillage();
        demande.id = 'dm' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
        demande.dateDemande = new Date().toISOString();
        demande.statut = 'en_attente';
        list.push(demande);
        saveDemandes(list);
        return demande;
    }

    function traiterDemande(demandeId, accepter) {
        const list = getDemandesDeverrouillage();
        const idx = list.findIndex(d => d.id === demandeId);
        if (idx < 0) return false;
        const d = list[idx];
        d.statut = accepter ? 'accepte' : 'refuse';
        d.traiteLe = new Date().toISOString();
        if (accepter) {
            appliquerDeverrouillage(d);
        }
        saveDemandes(list);
        return true;
    }

    function appliquerDeverrouillage(demande) {
        if (!demande || !demande.mois) return;
        if (typeof dataManager === 'undefined') return;
        dataManager.loadFromLocalStorage();
        const admins = dataManager.administrateurs || [];
        for (let i = 0; i < admins.length; i++) {
            const admin = admins[i];
            if (!admin || !admin.societe) continue;
            const soc = admin.societe;
            const match = (demande.societeId && (String(soc.id) === String(demande.societeId) || String(soc.siret || '').replace(/\D/g, '') === String(demande.societeId || '').replace(/\D/g, ''))) ||
                (demande.societeLabel && String(soc.raisonSociale || '').trim() === String(demande.societeLabel || '').trim());
            if (!match) continue;
            const exercices = soc.exercices || [];
            const ex = demande.codeExercice
                ? exercices.find(e => String(e.codeExercice || e.id || '') === String(demande.codeExercice))
                : (soc.getExerciceActif ? soc.getExerciceActif() : exercices[0]);
            if (ex) {
                deverrouillerMois(ex, demande.mois);
                if (typeof dataManager !== 'undefined' && dataManager.persist) dataManager.persist();
                return;
            }
        }
    }

    function getMoisPrecedentStr() {
        const d = new Date();
        d.setMonth(d.getMonth() - 1);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, '0');
        return y + '-' + m;
    }

    function formatMoisLabel(yyyyMm) {
        if (!yyyyMm || yyyyMm.length < 7) return yyyyMm;
        const [y, m] = yyyyMm.split('-');
        const date = new Date(parseInt(y, 10), parseInt(m, 10) - 1, 1);
        return date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
    }

    function calculerMontantMois(exercice, yyyyMm, admin) {
        const TR = typeof window.TrajetsRemboursements !== 'undefined' ? window.TrajetsRemboursements : null;
        if (!TR) return 0;
        const parDate = TR.getTrajetsParDate(exercice) || {};
        const users = TR.getUtilisateursConcernesVehicules(admin, exercice);
        let total = 0;
        Object.keys(parDate).forEach(dateStr => {
            const [y, m] = dateStr.split('-');
            if (y !== yyyyMm.split('-')[0] || m !== yyyyMm.split('-')[1]) return;
            const entries = parDate[dateStr] || [];
            entries.forEach(entry => {
                const u = users.find(x => x.refType === entry.refType && String(x.refIndex) === String(entry.refIndex));
                const cv = u?.puissanceFiscaleCV || 5;
                (entry.trajets || []).forEach(t => {
                    if ((t.type || 'pro') !== 'pro') return;
                    const km = parseFloat(t.distanceKm) || 0;
                    const kmEff = (t.typeTrajet === 'aller_retour') ? km * 2 : km;
                    total += TR.calculerRemboursementJour(kmEff, cv, yyyyMm).montantJour;
                });
            });
        });
        return Math.round(total * 100) / 100;
    }

    function checkAndCreateNotifications() {
        const now = new Date();
        const jour = now.getDate();
        if (jour !== 5 && jour !== 15) return;

        const admin = typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur ? dataManager.getCurrentAdministrateur() : null;
        if (!admin || !admin.societe) return;

        const exercice = admin.societe.getExerciceActif ? admin.societe.getExerciceActif() : null;
        if (!exercice) return;

        const nm = typeof window.notificationManager !== 'undefined' ? window.notificationManager : null;
        if (!nm || !nm.createNotification) return;

        const moisPrec = getMoisPrecedentStr();
        const moisPrecLabel = formatMoisLabel(moisPrec);
        const keyBase = 'fraisKm_' + moisPrec + '_';

        if (jour === 5) {
            const key = keyBase + 'rappel5';
            if (localStorage.getItem(key)) return;
            nm.createNotification({
                type: 'rappel',
                priority: 'normal',
                title: '🛣️ Rappel frais kilométriques',
                message: 'Pensez à compléter vos trajets effectués pour ' + moisPrecLabel + '.',
                action: { label: 'Voir les frais km', view: 'fraisKilometriques' },
                metadata: { fraisKmKey: key }
            });
            localStorage.setItem(key, new Date().toISOString());
        } else if (jour === 15) {
            const key = keyBase + 'paiement15';
            if (localStorage.getItem(key)) return;
            const montant = calculerMontantMois(exercice, moisPrec, admin);
            const msg = montant > 0
                ? 'Montant des frais km de ' + moisPrecLabel + ' : ' + montant.toFixed(2) + ' €. Marquez comme payé dans la vue Frais kilométriques pour verrouiller le mois.'
                : 'Vérifiez les frais kilométriques de ' + moisPrecLabel + '. Aucun montant à rembourser.';
            nm.createNotification({
                type: 'rappel',
                priority: montant > 0 ? 'high' : 'normal',
                title: '💰 Demande de paiement – frais km',
                message: msg,
                action: { label: 'Voir les frais km', view: 'fraisKilometriques' },
                metadata: { fraisKmKey: key, moisPrec }
            });
            localStorage.setItem(key, new Date().toISOString());
        }
    }

    function marquerMoisCommePaye(exercice, yyyyMm) {
        verrouillerMois(exercice, yyyyMm);
        if (typeof SaveManager !== 'undefined' && SaveManager.persist) {
            SaveManager.persist();
        }
    }

    window.FraisKmReminderService = {
        getMoisVerrouilles,
        setMoisVerrouilles,
        estMoisVerrouille,
        verrouillerMois,
        deverrouillerMois,
        getDemandesDeverrouillage,
        existeDemandeEnAttente,
        ajouterDemandeDeDeverrouillage,
        traiterDemande,
        getMoisPrecedentStr,
        formatMoisLabel,
        calculerMontantMois,
        checkAndCreateNotifications,
        marquerMoisCommePaye,
        getDemandesEnAttente: function() {
            return getDemandesDeverrouillage().filter(d => d.statut === 'en_attente');
        }
    };

    if (typeof notificationManager !== 'undefined' && notificationManager.startAutoCheck) {
        const origCheck = notificationManager.checkNotifications.bind(notificationManager);
        notificationManager.checkNotifications = function() {
            origCheck();
            checkAndCreateNotifications();
        };
    }

    console.log('✅ FraisKmReminderService chargé');
})();
