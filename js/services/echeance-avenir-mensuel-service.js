/**
 * 📅 ÉCHÉANCES À VENIR – NOTIFICATION MENSUELLE
 * Le 1er de chaque mois, envoie à chaque utilisateur (selon affectation SIRET)
 * la liste des échéances à venir du mois.
 * Notifications affichées uniquement dans la vue Notifications (pas de push/toast).
 */
(function() {
    'use strict';

    const STORAGE_PREFIX = 'echeanceAvenirMensuel_';

    function getMoisStr() {
        const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    }

    function getMonthName(month) {
        const names = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
        return names[month - 1] || '';
    }

    function wasSentThisMonth(adminId) {
        try {
            const key = STORAGE_PREFIX + getMoisStr() + '_' + (adminId || '');
            return localStorage.getItem(key) === '1';
        } catch (e) {
            return false;
        }
    }

    function markSentThisMonth(adminId) {
        try {
            const key = STORAGE_PREFIX + getMoisStr() + '_' + (adminId || '');
            localStorage.setItem(key, '1');
        } catch (e) {}
    }

    function getDeadlinesForAdmin(admin, startDate, endDate) {
        if (typeof calendarManager === 'undefined' || !calendarManager.getDeadlines) return [];
        const prevId = typeof dataManager !== 'undefined' ? dataManager.currentAdminId : null;
        try {
            if (typeof dataManager !== 'undefined') dataManager.currentAdminId = admin.id;
            return calendarManager.getDeadlines(startDate, endDate);
        } finally {
            if (typeof dataManager !== 'undefined') dataManager.currentAdminId = prevId;
        }
    }

    function checkAndCreateEcheanceAvenirMensuelNotifications() {
        const now = new Date();
        if (now.getDate() !== 1) return;

        const nm = typeof window.notificationManager !== 'undefined' ? window.notificationManager : null;
        if (!nm || !nm.createNotification) return;

        if (typeof dataManager === 'undefined' || !dataManager.administrateurs) return;

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const year = today.getFullYear();
        const month = today.getMonth();
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const moisLabel = getMonthName(month + 1) + ' ' + year;

        const admins = (dataManager.administrateurs || []).filter(a => a && a.id && a.societe);
        if (admins.length === 0) return;

        admins.forEach(admin => {
            if (wasSentThisMonth(admin.id)) return;

            const deadlines = getDeadlinesForAdmin(admin, firstDay, lastDay);
            const upcoming = (deadlines || []).filter(d => new Date(d.date) >= today)
                .sort((a, b) => new Date(a.date) - new Date(b.date));

            const message = upcoming.length > 0
                ? upcoming.slice(0, 10).map(d => {
                    const dateFr = new Date(d.date).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
                    return `• ${d.label} – ${dateFr}`;
                }).join('\n') + (upcoming.length > 10 ? `\n… et ${upcoming.length - 10} autre(s)` : '')
                : 'Aucune échéance prévue pour ce mois.';

            nm.createNotification({
                type: 'echeance',
                priority: 'normal',
                title: `📅 Échéances à venir – ${moisLabel}`,
                message: message,
                action: { label: 'Voir le calendrier', view: 'calendrier' },
                metadata: {
                    userId: admin.id,
                    username: admin.username ? String(admin.username).trim().toLowerCase() : '',
                    echeanceAvenirMensuel: true,
                    mois: getMoisStr(),
                    noPush: true
                }
            });
            markSentThisMonth(admin.id);
        });
    }

    window.EcheanceAvenirMensuelService = {
        checkAndCreateNotifications: checkAndCreateEcheanceAvenirMensuelNotifications
    };

    if (typeof notificationManager !== 'undefined' && notificationManager.checkNotifications) {
        const origCheck = notificationManager.checkNotifications.bind(notificationManager);
        notificationManager.checkNotifications = function() {
            origCheck();
            checkAndCreateEcheanceAvenirMensuelNotifications();
        };
    }

    console.log('✅ EcheanceAvenirMensuelService chargé');
})();
