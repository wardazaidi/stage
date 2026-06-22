/**
 * ============================================
 * 🔔 NOTIFICATION MANAGER - VERSION 3.0.0
 * Système performant : debounce, toasts unifiés, pagination
 * ============================================
 */

const NOTIF_PAGE_SIZE = 25;
const NOTIF_SAVE_DEBOUNCE_MS = 400;

class NotificationManager {
    constructor() {
        this.version = '3.0.0';
        this.notifications = this.loadNotifications();
        this.settings = this.loadSettings();
        this.checkInterval = null;
        this._notifPage = 0;
        this._notifFilters = {};
        this._saveScheduled = null;
        this._debouncedSave = this._debounce(this._saveNotificationsImmediate.bind(this), NOTIF_SAVE_DEBOUNCE_MS);
        console.log('✅ NotificationManager initialisé');
    }

    _debounce(fn, ms) {
        let timer = null;
        return () => {
            if (timer) clearTimeout(timer);
            timer = setTimeout(() => { timer = null; fn(); }, ms);
        };
    }

    /**
     * Charger les notifications depuis localStorage
     */
    loadNotifications() {
        try {
            const stored = localStorage.getItem('notifications');
            const list = stored ? JSON.parse(stored) : [];
            this._migrateExistingNotifications(list);
            return list;
        } catch (error) {
            console.error('❌ Erreur chargement notifications:', error);
            return [];
        }
    }

    /**
     * Migrer les notifications existantes sans userId : leur attribuer l'utilisateur courant.
     * À appeler à l'ouverture de la vue (utilisateur connecté). Exécuté une seule fois.
     */
    _migrateExistingNotifications(list) {
        if (!Array.isArray(list) || list.length === 0) return;
        if (localStorage.getItem('notificationsUserIdMigrated') === 'true') return;
        let defaultUserId = null;
        try {
            if (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) {
                const admin = dataManager.getCurrentAdministrateur();
                if (admin && admin.id) defaultUserId = admin.id;
            }
            if (!defaultUserId) {
                defaultUserId = localStorage.getItem('currentUserId');
            }
            if (!defaultUserId && typeof dataManager !== 'undefined' && dataManager.administrateurs && dataManager.administrateurs.length > 0) {
                defaultUserId = dataManager.administrateurs[0].id;
            }
            if (!defaultUserId) return;
            let defaultUsername = null;
            if (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) {
                const admin = dataManager.getCurrentAdministrateur();
                if (admin && admin.username) defaultUsername = String(admin.username).trim().toLowerCase();
            }
            let modified = false;
            list.forEach(n => {
                const hasUserId = n.metadata && (n.metadata.userId != null && n.metadata.userId !== '');
                const hasUsername = n.metadata && (n.metadata.username != null && n.metadata.username !== '');
                if (!hasUserId || !hasUsername) {
                    if (!n.metadata) n.metadata = {};
                    if (!hasUserId) { n.metadata.userId = defaultUserId; modified = true; }
                    if (!hasUsername && defaultUsername) { n.metadata.username = defaultUsername; modified = true; }
                }
            });
            if (modified) {
                try {
                    localStorage.setItem('notifications', JSON.stringify(list));
                } catch (e) {}
            }
            localStorage.setItem('notificationsUserIdMigrated', 'true');
        } catch (e) {
            console.warn('⚠️ Migration notifications:', e);
        }
    }

    /**
     * Mettre à jour les notifications existantes (attribuer userId aux anciennes).
     * Appelé à l'ouverture de la vue Notifications.
     */
    migrateExistingNotificationsIfNeeded() {
        this._migrateExistingNotifications(this.notifications);
    }

    /**
     * Sauvegarder (immédiat) - appelé par debounce
     */
    _saveNotificationsImmediate() {
        try {
            if (this.notifications.length > 200) {
                this.notifications = this.notifications
                    .sort((a, b) => new Date(b.timestamp || b.date || 0) - new Date(a.timestamp || a.date || 0))
                    .slice(0, 200);
            }
            const threeMonthsAgo = new Date();
            threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
            this.notifications = this.notifications.filter(notif => {
                const notifDate = new Date(notif.timestamp || notif.date || 0);
                return notifDate >= threeMonthsAgo;
            });
            localStorage.setItem('notifications', JSON.stringify(this.notifications));
        } catch (error) {
            if (error.name === 'QuotaExceededError') {
                this.notifications = this.notifications
                    .sort((a, b) => new Date(b.timestamp || b.date || 0) - new Date(a.timestamp || a.date || 0))
                    .slice(0, 50);
                try {
                    localStorage.setItem('notifications', JSON.stringify(this.notifications));
                } catch (e) {
                    this.notifications = [];
                    try { localStorage.removeItem('notifications'); } catch (_) {}
                }
            } else {
                console.error('❌ Erreur sauvegarde notifications:', error);
            }
        }
    }

    /**
     * Sauvegarder les notifications (debounced pour performance)
     */
    saveNotifications() {
        this._debouncedSave();
    }

    /**
     * Charger les paramètres de notifications
     */
    loadSettings() {
        try {
            const stored = localStorage.getItem('notificationSettings');
            return stored ? JSON.parse(stored) : {
                enabled: true,
                sound: false,
                desktop: false,
                email: false,
                viewOnlyNoPush: true,
                categories: {
                    'echeance': true,
                    'anomalie': true,
                    'rappel': true,
                    'systeme': true,
                    'info': true
                },
                autoCheck: true,
                checkInterval: 300000 // 5 minutes
            };
        } catch (error) {
            console.error('❌ Erreur chargement paramètres:', error);
            return this.getDefaultSettings();
        }
    }

    /**
     * Obtenir les paramètres par défaut
     */
    getDefaultSettings() {
        return {
            enabled: true,
            sound: false,
            desktop: false,
            email: false,
            viewOnlyNoPush: true,
            categories: {
                'echeance': true,
                'anomalie': true,
                'rappel': true,
                'systeme': true,
                'info': true
            },
            autoCheck: true,
            checkInterval: 300000
        };
    }

    /**
     * Sauvegarder les paramètres
     */
    saveSettings() {
        try {
            localStorage.setItem('notificationSettings', JSON.stringify(this.settings));
        } catch (error) {
            console.error('❌ Erreur sauvegarde paramètres:', error);
        }
    }

    /**
     * Vérifier si l'utilisateur connecté est Admin ou Super-Administrateur
     */
    _isAdminOrSuperAdmin() {
        try {
            if (typeof dataManager === 'undefined' || !dataManager.getCurrentAdministrateur) return false;
            const admin = dataManager.getCurrentAdministrateur();
            return admin && (admin.isAdmin?.() || admin.isSuperAdmin?.());
        } catch (e) {
            return false;
        }
    }

    /**
     * Obtenir l'ID de l'utilisateur connecté (pour filtrer les notifications)
     */
    _getCurrentUserId() {
        try {
            if (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) {
                const admin = dataManager.getCurrentAdministrateur();
                return admin ? admin.id : null;
            }
            const id = localStorage.getItem('currentUserId');
            return id || null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Obtenir l'identifiant (username) de l'utilisateur connecté (pour filtrer les notifications)
     */
    _getCurrentUsername() {
        try {
            if (typeof dataManager !== 'undefined' && dataManager.getCurrentAdministrateur) {
                const admin = dataManager.getCurrentAdministrateur();
                return admin && admin.username ? String(admin.username).trim().toLowerCase() : null;
            }
            return null;
        } catch (e) {
            return null;
        }
    }

    /**
     * Vérifier si une notification concerne l'utilisateur connecté (filtrée par userId et identifiant/username)
     */
    _notificationConcernsCurrentUser(notif) {
        const myId = this._getCurrentUserId();
        const myUsername = this._getCurrentUsername();
        const meta = notif.metadata || {};
        const notifUserId = (meta.userId != null && meta.userId !== '') ? meta.userId : null;
        const notifUsername = (meta.username != null && meta.username !== '') ? String(meta.username).trim().toLowerCase() : null;
        // Si aucun critère de ciblage : ne pas afficher (sécurité)
        if (notifUserId == null && notifUsername == null) return false;
        if (myId && notifUserId != null && String(notifUserId) === String(myId)) return true;
        if (myUsername && notifUsername != null && notifUsername === myUsername) return true;
        return false;
    }

    /**
     * Créer une notification
     * metadata.userId : destinataire (si absent = utilisateur courant)
     */
    createNotification(notification) {
        const metadata = notification.metadata || {};
        if (metadata.userId == null && notification.userId != null) {
            metadata.userId = notification.userId;
        }
        if (metadata.userId == null) {
            metadata.userId = this._getCurrentUserId();
        }
        const notif = {
            id: Date.now() + Math.random(),
            timestamp: new Date().toISOString(),
            type: notification.type || 'info', // 'echeance', 'anomalie', 'rappel', 'systeme', 'info'
            category: notification.category || 'general',
            priority: notification.priority || 'normal', // 'low', 'normal', 'high', 'urgent'
            title: notification.title || 'Notification',
            message: notification.message || '',
            action: notification.action || null, // { label: 'Voir', view: 'calendrier', data: {} }
            read: false,
            dismissed: false,
            metadata
        };

        // Vérifier si la catégorie est activée
        if (!this.settings.categories[notif.type]) {
            return null;
        }

        this.notifications.unshift(notif);
        this.saveNotifications();

        // Afficher la notification (toast/push) si activée, sauf si noPush ou paramètre viewOnlyNoPush (défaut: true)
        const skipPush = metadata.noPush === true || this.settings.viewOnlyNoPush !== false;
        if (this.settings.enabled && !skipPush) {
            this.showNotification(notif);
        }

        // Mettre à jour le badge
        this.updateBadge();

        console.log('🔔 Notification créée:', notif.title);
        return notif;
    }

    /**
     * Afficher une notification toast (via NotificationService)
     */
    showNotification(notification) {
        const type = notification.priority === 'urgent' ? 'error' : notification.priority === 'high' ? 'warning' : 'info';
        const meta = notification.metadata || {};
        let duration = meta.durationMs;
        if (duration == null || isNaN(duration) || duration < 0) {
            const delais = typeof window.getDelaisParametres === 'function' ? window.getDelaisParametres() : {};
            duration = notification.priority === 'urgent'
                ? (delais.toastDurationUrgentMs ?? 8000)
                : (delais.toastDurationDefaultMs ?? delais.toastDurationInfoMs ?? 5000);
        }
        const action = notification.action;
        if (typeof window.NotificationService !== 'undefined') {
            window.NotificationService.showToastOptions({
                title: notification.title,
                message: notification.message,
                type,
                duration,
                actionLabel: action ? (action.label || 'Voir') : null,
                onAction: action && action.view && typeof window.showView === 'function'
                    ? () => { this.markAsReadIfAppropriate(notification.id); window.showView(action.view); }
                    : null
            });
        }
    }

    /**
     * Indique si les anomalies obligatoires sont corrigées (plus aucune)
     */
    _isAnomalieCorrigee() {
        if (typeof alerteManager === 'undefined') return true;
        try {
            const result = alerteManager.detecterAnomalies();
            const obligatoires = (result && result.anomalies) ? result.anomalies.filter(a => a.type === 'obligatoire') : [];
            return obligatoires.length === 0;
        } catch (e) {
            return true;
        }
    }

    /**
     * Marquer une notification comme lue si approprié : à la lecture on marque lu automatiquement,
     * sauf pour les notifications de type "anomalie" tant que la situation n'est pas corrigée.
     */
    markAsReadIfAppropriate(notificationId) {
        const notif = this.notifications.find(n => n.id == notificationId || String(n.id) === String(notificationId));
        if (!notif) return;
        if (notif.type === 'anomalie' && !this._isAnomalieCorrigee()) return;
        this.markAsRead(notificationId);
    }

    /**
     * Marquer une notification comme lue
     */
    markAsRead(notificationId) {
        const notif = this.notifications.find(n => n.id == notificationId || String(n.id) === String(notificationId));
        if (notif) {
            notif.read = true;
            this.saveNotifications();
            this.updateBadge();
        }
    }

    /**
     * Marquer une notification comme non lue
     */
    markAsUnread(notificationId) {
        const notif = this.notifications.find(n => n.id == notificationId || String(n.id) === String(notificationId));
        if (notif) {
            notif.read = false;
            this.saveNotifications();
            this.updateBadge();
            if (typeof refreshCurrentView === 'function') refreshCurrentView();
        }
    }

    /**
     * Dismisser une notification
     */
    dismissNotification(notificationId) {
        const notif = this.notifications.find(n => n.id == notificationId || String(n.id) === String(notificationId));
        if (notif) {
            notif.dismissed = true;
            this.saveNotifications();
            this.updateBadge();
        }
    }

    /**
     * Gérer l'action d'une notification (ID peut être string depuis le DOM)
     */
    handleNotificationAction(notificationId) {
        const id = Number(notificationId) || notificationId;
        const notif = this.notifications.find(n => n.id == id || String(n.id) === String(notificationId));
        if (notif && notif.action) {
            this.markAsReadIfAppropriate(notif.id);
            if (notif.action.view && typeof window.showView === 'function') {
                window.showView(notif.action.view);
            }
        }
    }

    /**
     * Mettre à jour le badge de notifications (uniquement celles de l'utilisateur connecté)
     */
    updateBadge() {
        const unreadCount = this.notifications.filter(n => !n.read && !n.dismissed && this._notificationConcernsCurrentUser(n)).length;
        const badge = document.getElementById('notificationBadge');
        
        if (badge) {
            if (unreadCount > 0) {
                badge.textContent = unreadCount > 99 ? '99+' : unreadCount;
                badge.style.display = 'inline-block';
            } else {
                badge.style.display = 'none';
            }
        }
    }

    /**
     * Vérifier les notifications automatiquement
     */
    checkNotifications() {
        // Vérifier les échéances du calendrier
        if (typeof calendarManager !== 'undefined') {
            const reminders = calendarManager.getActiveReminders();
            reminders.forEach(reminder => {
                // Vérifier si notification déjà créée
                const exists = this.notifications.some(n => 
                    n.type === 'echeance' && 
                    n.metadata.deadlineId === reminder.id &&
                    !n.dismissed
                );
                
                if (!exists) {
                    this.createNotification({
                        type: 'echeance',
                        priority: reminder.daysUntil <= 7 ? 'high' : 'normal',
                        title: `Échéance à venir: ${reminder.label}`,
                        message: `Dans ${reminder.daysUntil} jour(s) - ${new Date(reminder.date).toLocaleDateString('fr-FR')}`,
                        action: {
                            label: 'Voir le calendrier',
                            view: 'calendrier'
                        },
                        metadata: {
                            deadlineId: reminder.id,
                            date: reminder.date,
                            noPush: true
                        }
                    });
                }
            });

            // Les échéances en retard sont gérées par EcheanceRetardNotificationService :
            // notification quotidienne à l'utilisateur et à l'administrateur jusqu'à traitement.
        }

        // Vérifier les anomalies
        if (typeof alerteManager !== 'undefined') {
            const anomalies = alerteManager.detecterAnomalies();
            const obligatoires = anomalies.anomalies.filter(a => a.type === 'obligatoire');
            
            if (obligatoires.length > 0) {
                const exists = this.notifications.some(n => 
                    n.type === 'anomalie' && 
                    n.metadata.checkDate === new Date().toDateString() &&
                    !n.dismissed
                );
                
                if (!exists) {
                    this.createNotification({
                        type: 'anomalie',
                        priority: obligatoires.length > 5 ? 'high' : 'normal',
                        title: `${obligatoires.length} champ(s) obligatoire(s) manquant(s)`,
                        message: `Votre profil est complété à ${anomalies.pourcentage}%`,
                        action: {
                            label: 'Voir les anomalies',
                            view: 'maSocieteModules'
                        },
                        metadata: {
                            checkDate: new Date().toDateString(),
                            count: obligatoires.length
                        }
                    });
                }
            }
        }
    }

    /**
     * Démarrer la vérification automatique (idle + interval pour performance)
     */
    startAutoCheck() {
        if (this.checkInterval) clearInterval(this.checkInterval);
        if (!this.settings.autoCheck || !this.settings.enabled) return;
        const runCheck = () => this.checkNotifications();
        if (typeof window.NotificationService !== 'undefined' && window.NotificationService.whenIdle) {
            window.NotificationService.whenIdle(runCheck);
        } else {
            runCheck();
        }
        const delais = typeof window.getDelaisParametres === 'function' ? window.getDelaisParametres() : {};
        const intervalMs = delais.notificationCheckIntervalMs !== undefined ? delais.notificationCheckIntervalMs : this.settings.checkInterval;
        this.checkInterval = setInterval(runCheck, intervalMs);
    }

    /**
     * Arrêter la vérification automatique
     */
    stopAutoCheck() {
        if (this.checkInterval) {
            clearInterval(this.checkInterval);
            this.checkInterval = null;
        }
    }

    /**
     * Obtenir les notifications non lues (filtrées par utilisateur connecté)
     */
    getUnreadNotifications() {
        return this.notifications.filter(n => !n.read && !n.dismissed && this._notificationConcernsCurrentUser(n));
    }

    /**
     * Ordre de priorité pour le tri (plus petit = plus prioritaire)
     */
    _priorityOrder(priority) {
        const order = { urgent: 0, high: 1, normal: 2, low: 3 };
        return order[priority] ?? 2;
    }

    /**
     * Obtenir les notifications filtrées (avec tri par date ou par priorité)
     * Seules les notifications concernant l'utilisateur connecté sont retournées
     */
    getNotifications(filters = {}) {
        let filtered = this.notifications.filter(n => this._notificationConcernsCurrentUser(n));

        // Filtrer les dismissed
        if (!filters.includeDismissed) {
            filtered = filtered.filter(n => !n.dismissed);
        }

        // Filtrer par type
        if (filters.type) {
            filtered = filtered.filter(n => n.type === filters.type);
        }

        // Filtrer par priorité
        if (filters.priority) {
            filtered = filtered.filter(n => n.priority === filters.priority);
        }

        // Filtrer par lu/non lu
        if (filters.read !== undefined) {
            filtered = filtered.filter(n => n.read === filters.read);
        }

        // Tri : par priorité (urgent d'abord) ou par date (récent d'abord)
        const sortBy = filters.sortBy || 'date';
        const ts = n => new Date(n.timestamp || n.date || 0).getTime();
        if (sortBy === 'priority') {
            filtered.sort((a, b) => {
                const pa = this._priorityOrder(a.priority);
                const pb = this._priorityOrder(b.priority);
                if (pa !== pb) return pa - pb;
                return ts(b) - ts(a);
            });
        } else {
            filtered.sort((a, b) => ts(b) - ts(a));
        }

        // Limite
        if (filters.limit) {
            filtered = filtered.slice(0, filters.limit);
        }

        return filtered;
    }

    /**
     * Formater une date en français
     */
    formatDateFr(dateString) {
        const date = new Date(dateString);
        const now = new Date();
        const diff = now - date;
        const minutes = Math.floor(diff / 60000);
        const hours = Math.floor(diff / 3600000);
        const days = Math.floor(diff / 86400000);

        if (minutes < 1) return 'À l\'instant';
        if (minutes < 60) return `Il y a ${minutes} min`;
        if (hours < 24) return `Il y a ${hours}h`;
        if (days < 7) return `Il y a ${days} jour(s)`;
        
        return date.toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: 'short',
            year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined
        });
    }

    /**
     * Formater date et heure en français (pour l'affichage des notifications)
     */
    formatDateHeureFr(dateString) {
        const date = new Date(dateString);
        const d = date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' });
        const t = date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        return `${d}, ${t}`;
    }

    /**
     * Échapper le HTML
     */
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    /**
     * Lire les filtres depuis le DOM (après rendu)
     */
    getFiltersFromDOM() {
        const type = document.getElementById('notifTypeFilter')?.value || '';
        const priority = document.getElementById('notifPriorityFilter')?.value || '';
        const status = document.getElementById('notifStatusFilter')?.value || 'unread';
        const sortBy = document.getElementById('notifSortBy')?.value || 'date';
        const filters = { includeDismissed: false };
        if (type) filters.type = type;
        if (priority) filters.priority = priority;
        if (status === 'unread') filters.read = false;
        if (status === 'read') filters.read = true;
        filters.sortBy = sortBy;
        return filters;
    }

    /**
     * Générer le HTML de la vue Notifications (avec pagination)
     */
    generateNotificationsViewHTML() {
        this._notifPage = 0;
        const unread = this.getUnreadNotifications();
        const filters = { includeDismissed: false };
        const limit = (this._notifPage + 1) * NOTIF_PAGE_SIZE;
        const allFiltered = this.getNotifications(filters);
        const pageNotifications = this.getNotifications({ ...filters, limit });
        const hasMore = allFiltered.length > pageNotifications.length;
        const isAdmin = this._isAdminOrSuperAdmin();
        const adminActionsHtml = isAdmin ? `
                        <label class="notif-select-all" style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:13px;">
                            <input type="checkbox" id="notifSelectAll" onchange="notificationManager.toggleSelectAll()">
                            <span>Tout sélectionner</span>
                        </label>
                        <button class="btn btn-outline" onclick="notificationManager.markSelectedAsRead()"><span>✓</span> Marquer les sélectionnées comme lues</button>
                        <button class="btn btn-outline" onclick="notificationManager.markAllAsRead()"><span>✓</span> Tout marquer comme lu</button>
        ` : '';

        return `
            <!-- En-tête -->
            <div class="notif-view-header">
                <div class="notif-view-header__inner">
                    <div>
                        <h3 class="notif-view-header__title">🔔 Notifications</h3>
                        <p class="notif-view-header__subtitle">${unread.length} notification(s) non lue(s)</p>
                    </div>
                    <div class="notif-view-header__actions" style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;">
                        ${adminActionsHtml}
                        <button class="btn btn-outline" onclick="notificationManager.showSettings()"><span>⚙️</span> Paramètres</button>
                    </div>
                </div>
            </div>

            <!-- Filtres -->
            <div class="card notif-filters-card">
                <div class="card-body notif-filters-body">
                    <div class="notif-filters-grid">
                        <div>
                            <label class="notif-filters-label">📁 Type</label>
                            <select id="notifTypeFilter" class="form-input" onchange="notificationManager.applyFilters()">
                                <option value="">Tous les types</option>
                                <option value="echeance">Échéances</option>
                                <option value="anomalie">Anomalies</option>
                                <option value="rappel">Rappels</option>
                                <option value="systeme">Système</option>
                                <option value="info">Informations</option>
                                <option value="alerte">Alertes</option>
                                <option value="lien_espace">Liens inter-espaces</option>
                            </select>
                        </div>
                        <div>
                            <label class="notif-filters-label">⚡ Priorité</label>
                            <select id="notifPriorityFilter" class="form-input" onchange="notificationManager.applyFilters()">
                                <option value="">Toutes les priorités</option>
                                <option value="urgent">Urgent</option>
                                <option value="high">Élevée</option>
                                <option value="normal">Normale</option>
                                <option value="low">Basse</option>
                            </select>
                        </div>
                        <div>
                            <label class="notif-filters-label">📊 Statut</label>
                            <select id="notifStatusFilter" class="form-input" onchange="notificationManager.applyFilters()">
                                <option value="unread">Non lues</option>
                                <option value="all">Toutes</option>
                                <option value="read">Lues</option>
                            </select>
                        </div>
                        <div>
                            <label class="notif-filters-label">↕️ Tri</label>
                            <select id="notifSortBy" class="form-input" onchange="notificationManager.applyFilters()">
                                <option value="date">Par date (récent d'abord)</option>
                                <option value="priority">Par priorité (urgent d'abord)</option>
                            </select>
                        </div>
                    </div>
                </div>
            </div>

            <!-- Liste des notifications (pagination) -->
            <div id="notificationsListContainer">
                ${this.generateNotificationsList(pageNotifications, hasMore)}
            </div>
        `;
    }

    /**
     * Générer la liste des notifications (avec bouton Voir plus si pagination)
     */
    generateNotificationsList(notifications, hasMore) {
        if (notifications.length === 0) {
            return `
                <div class="card">
                    <div class="card-body notif-empty-state">
                        <div class="notif-empty-icon">🔔</div>
                        <h3 class="notif-empty-title">Aucune notification</h3>
                        <p class="notif-empty-text">Vous êtes à jour !</p>
                    </div>
                </div>
            `;
        }
        return `
            <div class="notif-list">
                ${notifications.map(notif => this.generateNotificationEntry(notif)).join('')}
                ${hasMore ? '<div class="notif-load-more"><button type="button" class="btn btn-outline" onclick="notificationManager.loadMoreNotifications()">Voir plus</button></div>' : ''}
            </div>
        `;
    }

    /**
     * Charger plus de notifications (pagination)
     */
    loadMoreNotifications() {
        this._notifPage++;
        const filters = this.getFiltersFromDOM();
        const limit = (this._notifPage + 1) * NOTIF_PAGE_SIZE;
        const allFiltered = this.getNotifications(filters);
        const pageNotifications = this.getNotifications({ ...filters, limit });
        const hasMore = allFiltered.length > pageNotifications.length;
        const container = document.getElementById('notificationsListContainer');
        if (container) container.innerHTML = this.generateNotificationsList(pageNotifications, hasMore);
    }

    /**
     * Générer une entrée de notification (classes CSS pour performance)
     */
    generateNotificationEntry(notification) {
        const icons = { 'echeance': '📅', 'anomalie': '⚠️', 'rappel': '🔔', 'systeme': '⚙️', 'info': 'ℹ️', 'alerte': '🚨', 'lien_espace': '🔗' };
        const colorClass = 'notif-entry--' + (notification.priority || 'normal');
        const icon = icons[notification.type] || '🔔';
        const isUnread = !notification.read;
        const clickable = notification.action && notification.action.view;
        const id = notification.id;
        const isAdmin = this._isAdminOrSuperAdmin();
        const checkboxHtml = isAdmin ? `<label onclick="event.stopPropagation();" style="display:flex;align-items:center;cursor:pointer;flex-shrink:0;"><input type="checkbox" class="notif-entry-select" data-notif-id="${id}"></label>` : '';
        const actionBtn = notification.action ? `<button type="button" class="notif-entry__btn" onclick="event.stopPropagation(); notificationManager.handleNotificationAction('${id}')">${notification.action.label || 'Voir'}</button>` : '';
        const readBtn = isUnread ? `<button type="button" class="notif-entry__btn notif-entry__btn--secondary" onclick="event.stopPropagation(); notificationManager.markAsRead('${id}'); if(typeof refreshCurrentView==='function') refreshCurrentView();" title="Marquer comme lue">Marquer comme lue</button>` : '';
        const unreadBtn = !isUnread ? `<button type="button" class="notif-entry__btn notif-entry__btn--secondary" onclick="event.stopPropagation(); notificationManager.markAsUnread('${id}')" title="Marquer comme non lue">Marquer non lue</button>` : '';
        return `
            <div class="notif-entry ${colorClass} ${isUnread ? 'notif-entry--unread' : ''}" data-notif-id="${id}" ${clickable ? `onclick="notificationManager.handleNotificationAction('${id}')"` : ''}>
                ${checkboxHtml}
                <div class="notif-entry__icon">${icon}</div>
                <div class="notif-entry__body">
                    <div class="notif-entry__row">
                        <div>
                            <div class="notif-entry__title">${this.escapeHtml(notification.title)}${isUnread ? ' <span class="notif-entry__dot"></span>' : ''}</div>
                            <div class="notif-entry__message">${this.escapeHtml(notification.message)}</div>
                        </div>
                        <div class="notif-entry__date">${this.formatDateHeureFr(notification.created_at || notification.timestamp || notification.date)}</div>
                    </div>
                    <div class="notif-entry__actions">
                        ${actionBtn}
                        ${readBtn}
                        ${unreadBtn}
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Appliquer les filtres (réinitialise la pagination)
     */
    applyFilters() {
        this._notifPage = 0;
        const filters = this.getFiltersFromDOM();
        const limit = (this._notifPage + 1) * NOTIF_PAGE_SIZE;
        const pageNotifications = this.getNotifications({ ...filters, limit });
        const allFiltered = this.getNotifications(filters);
        const hasMore = allFiltered.length > pageNotifications.length;
        const container = document.getElementById('notificationsListContainer');
        if (container) container.innerHTML = this.generateNotificationsList(pageNotifications, hasMore);
    }

    /**
     * Marquer toutes les notifications comme lues (sauf anomalie non corrigée)
     * Uniquement celles de l'utilisateur connecté. Réservé Admin/Super-Admin.
     */
    markAllAsRead() {
        if (!this._isAdminOrSuperAdmin()) return;
        const anomalieCorrigee = this._isAnomalieCorrigee();
        this.notifications.forEach(n => {
            if (!this._notificationConcernsCurrentUser(n)) return;
            if (!n.read && !n.dismissed) {
                if (n.type === 'anomalie' && !anomalieCorrigee) return;
                n.read = true;
            }
        });
        this.saveNotifications();
        this.updateBadge();
        if (typeof refreshCurrentView === 'function') {
            refreshCurrentView();
        }
    }

    /**
     * Tout sélectionner / Tout désélectionner (Admin/Super-Admin uniquement)
     */
    toggleSelectAll() {
        if (!this._isAdminOrSuperAdmin()) return;
        const cb = document.getElementById('notifSelectAll');
        const checkboxes = document.querySelectorAll('.notif-entry-select');
        const checked = cb && cb.checked;
        checkboxes.forEach(c => { c.checked = !!checked; });
    }

    /**
     * Marquer les notifications sélectionnées comme lues (Admin/Super-Admin uniquement)
     */
    markSelectedAsRead() {
        if (!this._isAdminOrSuperAdmin()) return;
        const checkboxes = document.querySelectorAll('.notif-entry-select:checked');
        const anomalieCorrigee = this._isAnomalieCorrigee();
        let count = 0;
        checkboxes.forEach(c => {
            const id = c.getAttribute('data-notif-id');
            const notif = this.notifications.find(n => String(n.id) === String(id));
            if (notif && !notif.read && !notif.dismissed) {
                if (notif.type === 'anomalie' && !anomalieCorrigee) return;
                notif.read = true;
                count++;
            }
        });
        if (count > 0) {
            this.saveNotifications();
            this.updateBadge();
            if (typeof refreshCurrentView === 'function') refreshCurrentView();
        }
    }

    /**
     * Afficher les paramètres
     */
    showSettings() {
        // TODO: Implémenter modal de paramètres
        if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
            NotificationManager.createNotification({
                message: 'Paramètres de notifications - À implémenter',
                type: 'info',
                duration: 4000
            });
        }
    }

    /**
     * Initialiser les événements de la vue
     */
    initNotificationsViewEvents() {
        // Les événements sont déjà dans le HTML via onclick
        // Démarrer la vérification automatique
        this.startAutoCheck();
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const notificationManager = new NotificationManager();
window.notificationManager = notificationManager;

console.log('✅ NotificationManager prêt');

// ============================================
// BRIDGE FINAXIS v4 — IDs stables + API PostgreSQL
// ============================================
// Ce bridge intercepte createNotification() pour :
//  1. Garantir un ID stable au format `notif_<ts>_<random>` sur chaque notification
//  2. Persister vers l'API PostgreSQL (/api/notifications) en arrière-plan
//  3. Exposer des helpers inter-espaces sur window.FinaxisNotif
// Aucune modification comportementale de l'instance existante.
// ============================================
(function installNotifBridge() {
    // ── Génère un ID stable (même format que notificationService.js) ────────────
    function stableId() {
        return 'notif_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
    }

    // ── Récupère les headers de session depuis localStorage ─────────────────────
    function sessionHeaders() {
        try {
            const userId   = localStorage.getItem('currentUserId') || localStorage.getItem('currentCompteEtablissementId') || '';
            const userType = localStorage.getItem('currentUserType') || 'administrateur';
            if (!userId) return null;
            return {
                'Content-Type': 'application/json',
                'X-FINAXIS-User-Id':   userId,
                'X-FINAXIS-User-Type': userType,
            };
        } catch (_) { return null; }
    }

    function apiBase() {
        if (typeof window.FinaxisApiCircuit !== 'undefined' && window.FinaxisApiCircuit.isOpen()) return null;
        return (typeof window.VITE_API_URL === 'string' && window.VITE_API_URL)
            ? window.VITE_API_URL.replace(/\/$/, '')
            : null;
    }

    // ── Persistence PostgreSQL (fire-and-forget) ───────────────────────────────
    function persistToApi(notif) {
        const base    = apiBase();
        const headers = sessionHeaders();
        if (!base || !headers) return;
        // Mapper les champs legacy → structure API v4
        const payload = {
            type:     notif.type     || 'info',
            category: notif.category || 'general',
            priority: notif.priority || 'normal',
            title:    notif.title    || 'Notification',
            message:  notif.message  || '',
            metadata: notif.metadata || {},
            action_view:  notif.action ? notif.action.view  : null,
            action_label: notif.action ? notif.action.label : null,
            dedup_key: notif.metadata && notif.metadata.deadlineId
                ? 'echeance_' + notif.metadata.deadlineId
                : (notif.metadata && notif.metadata.checkDate
                    ? 'anomalie_' + (notif.metadata.checkDate || '').replace(/\s/g, '_')
                    : null),
        };
        fetch(base + '/api/notifications', {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
        })
            .then(function (res) {
                if (res.ok && window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerSuccess();
            })
            .catch(function (err) {
                if (window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerFailure(err);
            });
    }

    // ── Patch createNotification : garantit un ID stable + persist ─────────────
    var _original_create = notificationManager.createNotification.bind(notificationManager);
    notificationManager.createNotification = function(notification) {
        var result = _original_create(notification);
        if (result && result.id) {
            // Normalise l'ID : remplace les nombres flottants par un format stable
            if (typeof result.id === 'number' || (typeof result.id === 'string' && result.id.indexOf('notif_') !== 0)) {
                var stableKey = stableId();
                // Mise à jour de l'objet dans le tableau
                var idx = this.notifications.indexOf(result);
                if (idx !== -1) {
                    this.notifications[idx].id = stableKey;
                    result = this.notifications[idx];
                    this._debouncedSave();
                }
            }
            // Persistence asynchrone vers PostgreSQL
            persistToApi(result);
        }
        return result;
    };

    // ── Migration des IDs existants (float → stable) ────────────────────────────
    (function migrateLocalIds() {
        try {
            var stored = localStorage.getItem('notifications');
            if (!stored) return;
            var list = JSON.parse(stored);
            if (!Array.isArray(list)) return;
            var changed = false;
            list.forEach(function(n) {
                if (typeof n.id === 'number' || (typeof n.id === 'string' && n.id.indexOf('notif_') !== 0)) {
                    n.id = stableId();
                    changed = true;
                }
                // Assure la présence des champs v4
                if (!n.created_at) { n.created_at = n.timestamp || n.date || new Date().toISOString(); changed = true; }
                if (!n.updated_at) { n.updated_at = n.created_at; changed = true; }
            });
            if (changed) {
                localStorage.setItem('notifications', JSON.stringify(list));
                notificationManager.notifications = list;
                console.log('[FinaxisNotif] Migration IDs stables terminée (' + list.length + ' notifications)');
            }
        } catch (e) {
            console.warn('[FinaxisNotif] Migration IDs:', e);
        }
    })();

    // ── API inter-espaces exposée sur window ────────────────────────────────────
    window.FinaxisNotif = {
        /**
         * Envoie une notification à un autre espace (admin_id ou compte_id cible).
         * La notification apparaîtra dans la vue Notifications de l'espace destinataire.
         */
        sendToEspace: function(opts) {
            var base    = apiBase();
            var headers = sessionHeaders();
            if (!base || !headers) {
                console.warn('[FinaxisNotif] sendToEspace : API non disponible');
                return;
            }
            var payload = {
                type:                  opts.type    || 'lien_espace',
                category:              opts.category || 'general',
                priority:              opts.priority || 'normal',
                title:                 opts.title,
                message:               opts.message  || '',
                destinataire_admin_id:  opts.destinataire_admin_id  || null,
                destinataire_compte_id: opts.destinataire_compte_id || null,
                societe_id:             opts.societe_id || null,
                action_espace_code:     opts.action_espace_code || null,
                action_label:           opts.action_label || "Ouvrir l'espace",
            };
            fetch(base + '/api/notifications', {
                method: 'POST',
                headers: headers,
                body: JSON.stringify(payload),
            }).then(function(r) {
                if (!r.ok) console.warn('[FinaxisNotif] sendToEspace HTTP', r.status);
                else if (window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerSuccess();
            }).catch(function(e) {
                if (window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerFailure(e);
                console.warn('[FinaxisNotif] sendToEspace:', e);
            });
        },

        /**
         * Rafraîchit le badge depuis l'API (si disponible).
         * Singleflight : évite plusieurs fetch parallèles (ERR_CONNECTION_REFUSED en rafale).
         */
        refreshBadge: function() {
            var base    = apiBase();
            var headers = sessionHeaders();
            if (!base || !headers) { notificationManager.updateBadge(); return; }
            if (window.__finaxisLegacyBadgeFetch) return;
            window.__finaxisLegacyBadgeFetch = fetch(base + '/api/notifications/badge', { headers: headers })
                .then(function(r) {
                    if (!r.ok) throw new Error('HTTP ' + r.status);
                    return r.json();
                })
                .then(function(data) {
                    if (window.FinaxisApiCircuit) window.FinaxisApiCircuit.registerSuccess();
                    var badge = document.getElementById('notificationBadge');
                    if (!badge) return;
                    var count = data.unread || 0;
                    badge.textContent = count > 99 ? '99+' : count;
                    badge.style.display = count > 0 ? 'inline-block' : 'none';
                })
                .catch(function(e) {
                    if (window.FinaxisApiCircuit) {
                        window.FinaxisApiCircuit.registerFailure(e);
                        try { window.FinaxisApiCircuit.open(90000); } catch (_) {}
                    }
                    notificationManager.updateBadge();
                })
                .finally(function() {
                    window.__finaxisLegacyBadgeFetch = null;
                });
        },
    };

    // Rafraîchit le badge via API au chargement
    setTimeout(function() { window.FinaxisNotif.refreshBadge(); }, 1500);

    console.log('✅ FinaxisNotif bridge v4 installé (IDs stables + inter-espaces)');
})();



