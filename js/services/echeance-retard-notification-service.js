/**
 * 📅 ÉCHÉANCES EN RETARD – NOTIFICATIONS QUOTIDIENNES
 * Envoie une notification à l'utilisateur concerné et à l'administrateur
 * tous les jours jusqu'à ce que l'échéance soit marquée comme traitée (fait).
 */
(function() {
    'use strict';

    const STORAGE_PREFIX = 'echeanceRetardSent_';

    function getTodayStr() {
        const d = new Date();
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function getAdminsSociete() {
        if (typeof dataManager === 'undefined' || !dataManager.getCurrentAdministrateur) return [];
        const current = dataManager.getCurrentAdministrateur();
        if (!current || !current.societe) return [current].filter(Boolean);
        const socId = current.societe.id || current.societe.codeInterne;
        const siret = (current.societe.siret || '').replace(/\D/g, '');
        const admins = (dataManager.administrateurs || []).filter(a => {
            if (!a || !a.id) return false;
            if (!a.societe) return false;
            const aSocId = a.societe.id || a.societe.codeInterne;
            const sameId = socId && aSocId && String(aSocId) === String(socId);
            const sameSiret = siret && (a.societe.siret || '').replace(/\D/g, '') === siret;
            return sameId || sameSiret;
        });
        return admins.length > 0 ? admins : [current].filter(Boolean);
    }

    function wasSentToday(echeanceKey, adminId) {
        try {
            const key = STORAGE_PREFIX + (echeanceKey || '').replace(/\|/g, '_') + '_' + (adminId || '') + '_' + getTodayStr();
            return localStorage.getItem(key) === '1';
        } catch (e) {
            return false;
        }
    }

    function markSentToday(echeanceKey, adminId) {
        try {
            const key = STORAGE_PREFIX + (echeanceKey || '').replace(/\|/g, '_') + '_' + (adminId || '') + '_' + getTodayStr();
            localStorage.setItem(key, '1');
        } catch (e) {}
    }

    function checkAndCreateEcheanceRetardNotifications() {
        const nm = typeof window.notificationManager !== 'undefined' ? window.notificationManager : null;
        if (!nm || !nm.createNotification) return;

        if (typeof calendarManager === 'undefined' || !calendarManager.getOverdueDeadlines) return;
        const overdue = calendarManager.getOverdueDeadlines();
        if (!overdue || overdue.length === 0) return;

        const admins = getAdminsSociete();
        if (admins.length === 0) return;

        overdue.forEach(deadline => {
            const dateStr = deadline.date instanceof Date ? deadline.date.toISOString() : String(deadline.date || '').substring(0, 10);
            const stat = calendarManager.getEcheanceStatut(deadline.label, dateStr, deadline.type, deadline.category);
            if (stat && stat.statut === 'fait') return;

            const echeanceKey = calendarManager.getEcheanceKey(deadline.label, dateStr, deadline.type, deadline.category);
            const daysLate = Math.abs(deadline.daysUntil || 0);
            const dateFormatted = dateStr ? new Date(dateStr).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';

            admins.forEach(admin => {
                if (!admin || !admin.id) return;
                if (wasSentToday(echeanceKey, admin.id)) return;

                nm.createNotification({
                    type: 'echeance',
                    priority: 'urgent',
                    title: '⚠️ Échéance en retard à traiter',
                    message: `${deadline.label} – Date : ${dateFormatted} – En retard de ${daysLate} jour${daysLate > 1 ? 's' : ''}. Marquez comme fait dans le calendrier fiscal.`,
                    action: { label: 'Voir le calendrier', view: 'calendrier' },
                    metadata: {
                        userId: admin.id,
                        username: admin.username ? String(admin.username).trim().toLowerCase() : '',
                        echeanceRetard: true,
                        deadlineLabel: deadline.label,
                        deadlineDate: dateStr,
                        echeanceKey,
                        noPush: true
                    }
                });
                markSentToday(echeanceKey, admin.id);
            });
        });
    }

    window.EcheanceRetardNotificationService = {
        checkAndCreateNotifications: checkAndCreateEcheanceRetardNotifications
    };

    if (typeof notificationManager !== 'undefined' && notificationManager.checkNotifications) {
        const origCheck = notificationManager.checkNotifications.bind(notificationManager);
        notificationManager.checkNotifications = function() {
            origCheck();
            checkAndCreateEcheanceRetardNotifications();
        };
    }

    console.log('✅ EcheanceRetardNotificationService chargé');
})();
