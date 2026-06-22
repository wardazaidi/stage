/**
 * ============================================
 * 📅 CALENDAR MANAGER - VERSION 2.0.0
 * Calendrier fiscal avec échéances et rappels
 * ============================================
 */

class CalendarManager {
    constructor() {
        this.version = '2.0.0';
        this.currentView = 'month'; // 'month' ou 'year'
        this.currentDate = new Date();
        this.reminders = this.loadReminders();
        this._montantSaveTimer = null;
        this.init();
        console.log('✅ CalendarManager initialisé');
    }

    /**
     * Initialisation
     */
    init() {
        // Reconstruire les rappels si nécessaire
        this.updateReminders();
    }

    /**
     * Charger les rappels depuis localStorage
     */
    loadReminders() {
        try {
            const stored = localStorage.getItem('calendarReminders');
            return stored ? JSON.parse(stored) : [];
        } catch (error) {
            console.error('❌ Erreur chargement rappels:', error);
            return [];
        }
    }

    /**
     * Sauvegarder les rappels dans localStorage
     */
    saveReminders() {
        try {
            const today = new Date();
            const threeMonthsFromNow = new Date();
            threeMonthsFromNow.setMonth(threeMonthsFromNow.getMonth() + 3);
            
            // Ne garder que les rappels des 3 prochains mois (les plus importants)
            let remindersToSave = this.reminders.filter(r => {
                const reminderDate = new Date(r.date);
                return reminderDate >= today && reminderDate <= threeMonthsFromNow;
            });
            
            // Limiter à 50 rappels maximum
            if (remindersToSave.length > 50) {
                remindersToSave = remindersToSave
                    .sort((a, b) => new Date(a.date) - new Date(b.date))
                    .slice(0, 50);
            }
            
            // Simplifier la structure pour réduire la taille (ne garder que l'essentiel)
            const simplifiedReminders = remindersToSave.map(r => ({
                type: r.type,
                label: r.label,
                date: r.date instanceof Date ? r.date.toISOString() : r.date,
                category: r.category,
                daysUntil: r.daysUntil,
                isUpcoming: r.isUpcoming,
                isOverdue: r.isOverdue
            }));
            
            localStorage.setItem('calendarReminders', JSON.stringify(simplifiedReminders));
            // Garder tous les rappels en mémoire, mais seulement les simplifiés en localStorage
        } catch (error) {
            if (error.name === 'QuotaExceededError') {
                console.warn('⚠️ Quota localStorage dépassé pour les rappels. Tentative de nettoyage agressif...');
                
                // Nettoyage agressif : seulement les 30 prochains jours, max 20 rappels
                const oneMonthFromNow = new Date();
                oneMonthFromNow.setMonth(oneMonthFromNow.getMonth() + 1);
                
                let minimalReminders = this.reminders
                    .filter(r => {
                        const reminderDate = new Date(r.date);
                        return reminderDate >= today && reminderDate <= oneMonthFromNow;
                    })
                    .sort((a, b) => new Date(a.date) - new Date(b.date))
                    .slice(0, 20)
                    .map(r => ({
                        type: r.type,
                        label: r.label,
                        date: r.date instanceof Date ? r.date.toISOString() : r.date,
                        category: r.category
                    }));
                
                try {
                    localStorage.setItem('calendarReminders', JSON.stringify(minimalReminders));
                    console.log('✅ Rappels nettoyés et sauvegardés (20 rappels max)');
                } catch (retryError) {
                    console.warn('⚠️ Impossible de sauvegarder les rappels. Mode mémoire uniquement.');
                    // Supprimer complètement la clé pour libérer de l'espace
                    try {
                        localStorage.removeItem('calendarReminders');
                    } catch (e) {
                        // Ignorer l'erreur de suppression
                    }
                    // Les rappels restent en mémoire mais ne seront pas persistés
                }
            } else {
                console.error('❌ Erreur sauvegarde rappels:', error);
            }
        }
    }

    /**
     * Obtenir les données fiscales de l'exercice actif
     */
    getFiscalData() {
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (!currentAdmin) return null;
        const societe = typeof currentAdmin.getSocieteCourante === 'function'
            ? currentAdmin.getSocieteCourante()
            : currentAdmin.societe;
        if (!societe) return null;

        const exercice = societe.getExerciceActif();
        if (!exercice || !exercice.fiscal) return null;

        return exercice.fiscal;
    }

    /**
     * Calculer les dates de déclaration TVA selon le régime
     */
    calculateTVADates(regimeTVA, year, month = null) {
        const dates = [];

        if (!regimeTVA) return dates;

        // Normaliser le régime TVA
        const regimeNormalized = regimeTVA ? regimeTVA.toLowerCase() : '';
        
        if (regimeNormalized.includes('mensuel') || regimeNormalized === 'réel mensuel') {
            // Déclaration mensuelle : le 24 du mois suivant
            for (let m = 1; m <= 12; m++) {
                const dateDeclaration = new Date(year, m, 24); // Mois suivant, jour 24
                dates.push({
                    type: 'TVA',
                    label: `Déclaration TVA mensuelle ${this.getMonthName(m)}`,
                    date: dateDeclaration,
                    category: 'fiscal',
                    regime: 'mensuel'
                });
            }
        } else if (regimeNormalized.includes('trimestriel') || regimeNormalized === 'réel trimestriel') {
            // Déclaration trimestrielle : le 24 du mois suivant chaque trimestre
            const trimestres = [
                { mois: 4, label: 'T1' },   // Avril (mois suivant Q1)
                { mois: 7, label: 'T2' },   // Juillet (mois suivant Q2)
                { mois: 10, label: 'T3' },  // Octobre (mois suivant Q3)
                { mois: 1, label: 'T4', annee: year + 1 } // Janvier année suivante
            ];
            trimestres.forEach(t => {
                const dateDeclaration = new Date(t.annee || year, t.mois - 1, 24);
                dates.push({
                    type: 'TVA',
                    label: `Déclaration TVA trimestrielle ${t.label}`,
                    date: dateDeclaration,
                    category: 'fiscal',
                    regime: 'trimestriel'
                });
            });
        } else if (regimeNormalized.includes('annuel') || regimeNormalized.includes('exercice') || regimeNormalized === 'réel par exercice') {
            // Déclaration annuelle : le 24 avril de l'année suivante
            const dateDeclaration = new Date(year + 1, 3, 24); // Avril année suivante
            dates.push({
                type: 'TVA',
                label: `Déclaration TVA annuelle ${year}`,
                date: dateDeclaration,
                category: 'fiscal',
                regime: 'annuel'
            });
        }

        return dates;
    }

    /**
     * Obtenir le nom du mois
     */
    getMonthName(month) {
        const months = [
            'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
            'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
        ];
        return months[month - 1] || '';
    }

    /**
     * Calculer les dates URSSAF selon la convention
     */
    calculateURSSAFDates(year) {
        const dates = [];
        // Déclarations URSSAF : généralement le 5 de chaque mois
        for (let m = 1; m <= 12; m++) {
            const dateDeclaration = new Date(year, m - 1, 5);
            dates.push({
                type: 'URSSAF',
                label: `Déclaration URSSAF ${this.getMonthName(m)}`,
                date: dateDeclaration,
                category: 'social',
                regime: 'mensuel'
            });
        }
        return dates;
    }

    /**
     * Obtenir toutes les échéances pour une période
     */
    getDeadlines(startDate, endDate) {
        const deadlines = [];
        const fiscal = this.getFiscalData();
        
        if (!fiscal) return deadlines;

        // Dates TVA : prises en compte via Taxes et Impôts (getTaxesImpotsDeadlines) — pas de doublon avec calculateTVADates

        // Dates URSSAF
        const startYear = startDate.getFullYear();
        const endYear = endDate.getFullYear();
        for (let year = startYear; year <= endYear; year++) {
            const urssafDates = this.calculateURSSAFDates(year);
            deadlines.push(...urssafDates);
        }

        // Dates de clôture d'exercice
        const currentAdmin = dataManager.getCurrentAdministrateur();
        if (currentAdmin && currentAdmin.societe && currentAdmin.societe.exercices) {
            currentAdmin.societe.exercices.forEach(exercice => {
                if (exercice.dateFin) {
                    const dateFin = new Date(exercice.dateFin);
                    if (dateFin >= startDate && dateFin <= endDate) {
                        deadlines.push({
                            type: 'EXERCICE',
                            label: `Clôture exercice ${exercice.codeExercice || 'N/A'}`,
                            date: dateFin,
                            category: 'exercice',
                            exerciceId: exercice.id
                        });
                    }
                }
            });
        }

        // Échéances Taxes et Impôts (Fiscal, Social, Juridique) — paramétrables
        if (typeof window.getTaxesImpotsDeadlines === 'function') {
            try {
                const taxesDeadlines = window.getTaxesImpotsDeadlines(startDate, endDate);
                deadlines.push(...taxesDeadlines);
            } catch (e) {
                console.warn('Calendrier: erreur échéances Taxes et Impôts', e);
            }
        }

        // Filtrer par période
        return deadlines.filter(d => {
            const deadlineDate = new Date(d.date);
            return deadlineDate >= startDate && deadlineDate <= endDate;
        }).sort((a, b) => new Date(a.date) - new Date(b.date));
    }

    /**
     * Mettre à jour les rappels
     */
    updateReminders() {
        const fiscal = this.getFiscalData();
        if (!fiscal) {
            this.reminders = [];
            return;
        }

        const today = new Date();
        // Inclure les 3 derniers mois (échéances en retard) et les 3 prochains mois
        const threeMonthsAgo = new Date();
        threeMonthsAgo.setMonth(threeMonthsAgo.getMonth() - 3);
        const threeMonthsFromNow = new Date();
        threeMonthsFromNow.setMonth(threeMonthsFromNow.getMonth() + 3);
        const deadlines = this.getDeadlines(threeMonthsAgo, threeMonthsFromNow);

        // Créer des rappels pour les échéances à venir
        this.reminders = deadlines.map(deadline => {
            const deadlineDate = new Date(deadline.date);
            const daysUntil = Math.ceil((deadlineDate - today) / (1000 * 60 * 60 * 24));

            return {
                ...deadline,
                daysUntil: daysUntil,
                isUpcoming: daysUntil >= 0 && daysUntil <= 30,
                isOverdue: daysUntil < 0,
                reminderDays: [7, 15, 30] // Rappels à 7, 15 et 30 jours
            };
        });

        this.saveReminders();
    }

    /**
     * Obtenir les rappels actifs (dans les 30 prochains jours)
     */
    getActiveReminders() {
        return this.reminders.filter(r => r.isUpcoming && !r.isOverdue);
    }

    /**
     * Obtenir les échéances en retard
     */
    getOverdueDeadlines() {
        return this.reminders.filter(r => r.isOverdue);
    }

    /**
     * Formater une date en français
     */
    formatDateFr(date) {
        if (!date) return '';
        const d = new Date(date);
        return d.toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric'
        });
    }

    /** Clé unique pour une échéance (exercice + date + label + type + category) */
    getEcheanceKey(label, dateStr, type, category) {
        const admin = typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null;
        const ex = admin?.societe?.getExerciceActif?.();
        const codeEx = ex && ex.codeExercice ? ex.codeExercice : 'default';
        const d = (dateStr || '').toString().substring(0, 10);
        return codeEx + '|' + d + '|' + (label || '') + '|' + (type || '') + '|' + (category || '');
    }

    /** Charger les statuts des échéances */
    loadEcheanceStatuts() {
        try {
            const stored = localStorage.getItem('calendarEcheanceStatuts');
            return stored ? JSON.parse(stored) : {};
        } catch (e) {
            return {};
        }
    }

    /** Sauvegarder les statuts */
    saveEcheanceStatuts(data) {
        try {
            localStorage.setItem('calendarEcheanceStatuts', JSON.stringify(data));
        } catch (e) {}
    }

    /** Obtenir le statut d'une échéance */
    getEcheanceStatut(label, dateStr, type, category) {
        const data = this.loadEcheanceStatuts();
        const key = this.getEcheanceKey(label, dateStr, type, category);
        return data[key] || null;
    }

    /** Enregistrer le statut d'une échéance */
    setEcheanceStatut(label, dateStr, type, category, statut, montantPaye) {
        const data = this.loadEcheanceStatuts();
        const key = this.getEcheanceKey(label, dateStr, type, category);
        const current = data[key] || {};
        const num = montantPaye != null && montantPaye !== '' && !isNaN(parseFloat(montantPaye)) ? parseFloat(montantPaye) : (current.montantPaye != null ? current.montantPaye : null);
        data[key] = {
            statut: statut != null ? statut : (current.statut || null),
            montantPaye: num,
            dateTraitement: new Date().toISOString()
        };
        this.saveEcheanceStatuts(data);
    }

    /**
     * Générer le HTML de la vue Calendrier (grille mensuelle + légende uniquement)
     */
    generateCalendarViewHTML() {
        this.currentView = 'month';
        this.updateReminders();
        return this.generateCalendarHTML({ section: 'calendar' });
    }

    /**
     * Générer le HTML de la vue Tâches (à venir / en retard)
     */
    generateCalendarTasksViewHTML() {
        this.currentView = 'month';
        this.updateReminders();
        return this.generateCalendarHTML({ section: 'tasks' });
    }

    /**
     * Met à jour le contenu calendrier / listes dans les zones déjà injectées par ViewLayout.
     */
    patchCalendarViewsContent() {
        const patch = (containerId, layoutId, section) => {
            const root = document.getElementById(containerId);
            if (!root) return;
            const html = this.generateCalendarHTML({ section });
            const zone = root.querySelector('.view-content-' + layoutId);
            if (zone) zone.innerHTML = html;
            else if (typeof window.ViewLayout !== 'undefined' && window.ViewLayout.injectViewLayout) {
                window.ViewLayout.injectViewLayout(root, layoutId, html);
            } else {
                root.innerHTML = html;
            }
        };
        patch('calendrierView', 'calendrier', 'calendar');
        patch('calendrierTachesView', 'calendrierTaches', 'tasks');
    }

    /**
     * Rafraîchir la vue calendrier après mise à jour des statuts d'échéances
     */
    refreshCalendarView() {
        this.patchCalendarViewsContent();
        this.initCalendarViewEvents();
        const modal = document.getElementById('calendarModal');
        if (modal && modal.offsetParent !== null) {
            const body = modal.querySelector('.modal-body');
            if (body) {
                body.innerHTML = '';
                const wrap = document.createElement('div');
                wrap.innerHTML = this.generateCalendarHTML({ section: 'full' });
                body.appendChild(wrap.firstElementChild || wrap);
                this.initCalendarRailTabs(modal);
            }
        }
    }

    /**
     * Afficher le détail d'une échéance (clic sur liste ou badge calendrier)
     */
    showDeadlineDetail(label, dateStr, type, category) {
        const self = this;
        const dateFormatted = dateStr ? this.formatDateFr(new Date(dateStr)) : '';
        const categoryLabel = { fiscal: 'Fiscal', social: 'Social', exercice: 'Exercice', juridique: 'Juridique' }[category] || category || '';
        const stat = this.getEcheanceStatut(label, dateStr, type, category);
        const statutLabel = stat && stat.statut === 'fait' ? 'Fait' : (stat && stat.statut === 'en_retard' ? 'En retard à traiter' : '');
        const montantVal = stat && stat.montantPaye != null ? stat.montantPaye : '';
        const existing = document.getElementById('cal-fiscal__detail-overlay');
        if (existing) existing.remove();
        const overlay = document.createElement('div');
        overlay.id = 'cal-fiscal__detail-overlay';
        overlay.className = 'cal-fiscal__detail-overlay';
        overlay.innerHTML = `
            <div class="cal-fiscal__detail-card" role="dialog" aria-label="Détail de l'échéance">
                <div class="cal-fiscal__detail-header">
                    <span class="cal-fiscal__detail-icon">${this.getCategoryIcon(category)}</span>
                    <h4 class="cal-fiscal__detail-title">Détail de l'échéance</h4>
                    <button type="button" class="cal-fiscal__detail-close" aria-label="Fermer">&times;</button>
                </div>
                <div class="cal-fiscal__detail-body">
                    <p class="cal-fiscal__detail-label">${(label || '').replace(/</g, '&lt;')}</p>
                    <p class="cal-fiscal__detail-meta"><strong>Date :</strong> ${dateFormatted}</p>
                    ${type ? `<p class="cal-fiscal__detail-meta"><strong>Type :</strong> ${(type || '').replace(/</g, '&lt;')}</p>` : ''}
                    ${categoryLabel ? `<p class="cal-fiscal__detail-meta"><strong>Catégorie :</strong> ${categoryLabel}</p>` : ''}
                    ${statutLabel ? `<p class="cal-fiscal__detail-meta"><strong>Statut :</strong> <span class="cal-fiscal__statut-badge cal-fiscal__statut--${stat.statut}">${statutLabel}</span></p>` : ''}
                    ${stat && stat.montantPaye != null ? `<p class="cal-fiscal__detail-meta"><strong>Montant payé :</strong> ${Number(stat.montantPaye).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €</p>` : ''}
                    <div class="cal-fiscal__detail-actions" style="margin-top: 1rem; display: flex; flex-wrap: wrap; gap: 0.5rem;">
                        <button type="button" class="cal-fiscal__btn-statut cal-fiscal__btn--fait">Marquer comme fait</button>
                        <button type="button" class="cal-fiscal__btn-statut cal-fiscal__btn--retard">En retard à traiter</button>
                    </div>
                    <div class="cal-fiscal__detail-montant" style="margin-top: 0.75rem;">
                        <label for="cal-fiscal__montant-input"><strong>Montant payé :</strong></label>
                        <input type="number" id="cal-fiscal__montant-input" step="0.01" min="0" placeholder="0.00" value="${montantVal}" style="margin-left: 0.5rem; width: 120px;" />
                        <small style="margin-left: 0.5rem; color: var(--text-secondary);">Sauvegarde automatique</small>
                    </div>
                </div>
            </div>
        `;
        const saveMontant = () => {
            const inp = overlay.querySelector('#cal-fiscal__montant-input');
            const val = inp ? inp.value : '';
            const num = val !== '' ? parseFloat(val) : null;
            self.setEcheanceStatut(label, dateStr, type, category, stat && stat.statut ? stat.statut : null, num);
            self.refreshCalendarView();
        };
        const montantInput = overlay.querySelector('#cal-fiscal__montant-input');
        if (montantInput) {
            montantInput.addEventListener('input', () => {
                if (this._montantSaveTimer) clearTimeout(this._montantSaveTimer);
                this._montantSaveTimer = setTimeout(() => {
                    saveMontant();
                }, 400);
            });
            montantInput.addEventListener('blur', () => {
                if (this._montantSaveTimer) clearTimeout(this._montantSaveTimer);
                saveMontant();
            });
        }
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay || e.target.closest('.cal-fiscal__detail-close')) {
                overlay.remove();
                return;
            }
            if (e.target.closest('.cal-fiscal__btn--fait')) {
                self.setEcheanceStatut(label, dateStr, type, category, 'fait', null);
                overlay.remove();
                self.refreshCalendarView();
                return;
            }
            if (e.target.closest('.cal-fiscal__btn--retard')) {
                self.setEcheanceStatut(label, dateStr, type, category, 'en_retard', null);
                overlay.remove();
                self.refreshCalendarView();
                return;
            }
        });
        document.body.appendChild(overlay);
    }

    /**
     * Initialiser les événements des vues Calendrier et Tâches (délégation sur le conteneur racine)
     */
    initCalendarViewEvents() {
        this.updateSidebarBadge();
        ['calendrierView', 'calendrierTachesView'].forEach((rootId) => {
            const container = document.getElementById(rootId);
            if (!container) return;
            this.initCalendarRailTabs(container);
            if (container.dataset.calDelegationBound === '1') return;
            container.dataset.calDelegationBound = '1';
            container.addEventListener('click', (e) => {
                const item = e.target.closest('.cal-fiscal__item--clickable');
                if (item && item.dataset.label !== undefined) {
                    e.preventDefault();
                    this.showDeadlineDetail(item.dataset.label, item.dataset.date, item.dataset.type, item.dataset.category);
                    return;
                }
                const badge = e.target.closest('.cal-fiscal__badge--clickable');
                if (badge && badge.dataset.label !== undefined) {
                    e.preventDefault();
                    this.showDeadlineDetail(badge.dataset.label, badge.dataset.date, badge.dataset.type, badge.dataset.category);
                }
            });
            container.addEventListener('keydown', (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return;
                const item = e.target.closest('.cal-fiscal__item--clickable');
                if (item && item.dataset.label !== undefined) {
                    e.preventDefault();
                    this.showDeadlineDetail(item.dataset.label, item.dataset.date, item.dataset.type, item.dataset.category);
                    return;
                }
                const badge = e.target.closest('.cal-fiscal__badge--clickable');
                if (badge && badge.dataset.label !== undefined) {
                    e.preventDefault();
                    this.showDeadlineDetail(badge.dataset.label, badge.dataset.date, badge.dataset.type, badge.dataset.category);
                }
            });
        });
    }

    /**
     * Onglets « À venir » / « En retard » dans la colonne latérale du calendrier
     */
    initCalendarRailTabs(container) {
        const rail = container.querySelector('.cal-fiscal__rail');
        if (!rail) return;
        const tabButtons = () => [...rail.querySelectorAll('[data-cal-rail-tab][role="tab"]')];
        const activate = (name) => {
            const key = name === 'overdue' ? 'overdue' : 'upcoming';
            rail.querySelectorAll('[data-cal-rail-tab]').forEach((btn) => {
                const on = btn.getAttribute('data-cal-rail-tab') === key;
                btn.classList.toggle('cal-fiscal__rail-tab--active', on);
                btn.setAttribute('aria-selected', on ? 'true' : 'false');
                btn.setAttribute('tabindex', on ? '0' : '-1');
            });
            rail.querySelectorAll('[data-cal-rail-panel]').forEach((panel) => {
                const on = panel.getAttribute('data-cal-rail-panel') === key;
                panel.toggleAttribute('hidden', !on);
                panel.classList.toggle('cal-fiscal__rail-panel--active', on);
            });
        };
        rail.querySelectorAll('[data-cal-rail-tab]').forEach((btn) => {
            btn.addEventListener('click', () => activate(btn.getAttribute('data-cal-rail-tab')));
        });
        const tablist = rail.querySelector('[role="tablist"]');
        if (tablist) {
            tablist.addEventListener('keydown', (e) => {
                const tab = e.target.closest('[role="tab"]');
                if (!tab || !rail.contains(tab)) return;
                const list = tabButtons();
                const i = list.indexOf(tab);
                if (i < 0) return;
                let next = -1;
                if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % list.length;
                else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + list.length) % list.length;
                else if (e.key === 'Home') next = 0;
                else if (e.key === 'End') next = list.length - 1;
                else return;
                e.preventDefault();
                const target = list[next];
                target.focus();
                activate(target.getAttribute('data-cal-rail-tab'));
            });
        }
    }

    /**
     * Mettre à jour le badge dans la sidebar
     */
    updateSidebarBadge() {
        const badge = this.getRemindersBadge();
        const sidebarBadge = document.getElementById('calendarBadgeSidebar');
        if (sidebarBadge && badge) {
            sidebarBadge.innerHTML = badge.count || '0';
            sidebarBadge.style.display = 'inline-block';
        } else if (sidebarBadge) {
            sidebarBadge.style.display = 'none';
        }
    }

    /**
     * Afficher le modal du calendrier
     */
    showCalendarModal(view = 'month') {
        this.currentView = view;
        this.updateReminders();

        const modalHtml = `
            <div class="modal-overlay" id="calendarModal" onclick="closeModal('calendarModal')">
                <div class="modal" style="max-width: 900px; max-height: 90vh;" onclick="event.stopPropagation()">
                    <div class="modal-header">
                        <h3>📅 Calendrier Fiscal & Échéances</h3>
                        <button class="modal-close" onclick="closeModal('calendarModal')">×</button>
                    </div>
                    <div class="modal-body" style="padding: 24px;">
                        ${this.generateCalendarHTML({ section: 'full' })}
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
        const modalEl = document.getElementById('calendarModal');
        if (modalEl) {
            this.initCalendarRailTabs(modalEl);
            modalEl.addEventListener('click', (e) => {
                const item = e.target.closest('.cal-fiscal__item--clickable');
                if (item && item.dataset.label !== undefined) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.showDeadlineDetail(item.dataset.label, item.dataset.date, item.dataset.type, item.dataset.category);
                    return;
                }
                const badge = e.target.closest('.cal-fiscal__badge--clickable');
                if (badge && badge.dataset.label !== undefined) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.showDeadlineDetail(badge.dataset.label, badge.dataset.date, badge.dataset.type, badge.dataset.category);
                }
            });
        }
    }

    /**
     * Générer le HTML du calendrier fiscal.
     * @param {{ section?: 'full'|'calendar'|'tasks' }} [options] - full : grille + listes ; calendar : grille + légende ; tasks : listes uniquement
     */
    generateCalendarHTML(options) {
        const section = options && options.section === 'calendar' ? 'calendar' : options && options.section === 'tasks' ? 'tasks' : 'full';
        const currentMonth = this.currentDate.getMonth();
        const currentYear = this.currentDate.getFullYear();
        const firstDayMonth = new Date(currentYear, currentMonth, 1);
        const lastDayMonth = new Date(currentYear, currentMonth + 1, 0);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const deadlinesForMonth = this.getDeadlines(firstDayMonth, lastDayMonth);
        const inMonth = deadlinesForMonth.map(d => {
            const dDate = new Date(d.date);
            const daysUntil = Math.ceil((dDate - today) / (1000 * 60 * 60 * 24));
            return { ...d, daysUntil };
        });
        /** Prochaines échéances : même fenêtre que les rappels (3 mois), pas limitées au mois affiché dans la grille */
        const horizonEndUpcoming = new Date(today);
        horizonEndUpcoming.setMonth(horizonEndUpcoming.getMonth() + 3);
        const upcomingRaw = this.getDeadlines(today, horizonEndUpcoming).filter((d) => new Date(d.date) >= today);
        const activeReminders = upcomingRaw
            .map((d) => {
                const dDate = new Date(d.date);
                const daysUntil = Math.ceil((dDate - today) / (1000 * 60 * 60 * 24));
                return { ...d, daysUntil };
            })
            .sort((a, b) => new Date(a.date) - new Date(b.date));
        const overdue = inMonth.filter(r => new Date(r.date) < today).sort((a, b) => new Date(b.date) - new Date(a.date));
        const moisLabel = this.getMonthName(currentMonth + 1) + ' ' + currentYear;
        const hasRailData = activeReminders.length > 0 || overdue.length > 0;
        const showRailSection = section === 'tasks' || (section === 'full' && hasRailData);
        const showGridLegend = section === 'full' || section === 'calendar';
        const defaultRailTab = (activeReminders.length === 0 && overdue.length > 0) ? 'overdue' : 'upcoming';
        const upcomingHint = section === 'tasks'
            ? `Prochains 3 mois · mois de référence pour « En retard » : ${moisLabel}`
            : `Prochains 3 mois · grille&nbsp;: ${moisLabel}`;
        const overdueHint = section === 'tasks'
            ? `Retards sur les échéances du mois ${moisLabel}`
            : `Mois affiché dans la grille&nbsp;: ${moisLabel}`;
        this._calendarRailUidSeq = (this._calendarRailUidSeq || 0) + 1;
        const railUid = `cal-rail-${this._calendarRailUidSeq}`;
        const railTabUpcoming = `${railUid}-tab-upcoming`;
        const railTabOverdue = `${railUid}-tab-overdue`;
        const railPanelUpcoming = `${railUid}-panel-upcoming`;
        const railPanelOverdue = `${railUid}-panel-overdue`;

        const upcomingRowsHtml = activeReminders.map((reminder, idx) => {
            const num = idx + 1;
            const dateStr = reminder.date instanceof Date ? reminder.date.toISOString() : reminder.date;
            const labelEsc = (reminder.label || '').replace(/"/g, '&quot;');
            const stat = this.getEcheanceStatut(reminder.label, dateStr, reminder.type, reminder.category);
            const statutBadge = stat && stat.statut ? `<span class="cal-fiscal__statut-badge cal-fiscal__statut--${stat.statut}">${stat.statut === 'fait' ? 'Fait' : 'En retard à traiter'}</span>` : '';
            const montantBadge = stat && stat.montantPaye != null ? `<span class="cal-fiscal__montant-badge">${Number(stat.montantPaye).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €</span>` : '';
            const du = reminder.daysUntil;
            const relLabel = du <= 0 ? 'Aujourd&apos;hui' : du === 1 ? 'Demain' : `Dans ${du} jours`;
            return `
                                <div class="cal-fiscal__item cal-fiscal__item--clickable" style="border-left-color: ${this.getCategoryColor(reminder.category)};" title="${reminder.label} - ${this.formatDateFr(reminder.date)}" data-label="${labelEsc}" data-date="${dateStr}" data-type="${(reminder.type || '').replace(/"/g, '&quot;')}" data-category="${reminder.category || ''}" role="button" tabindex="0">
                                    <div class="cal-fiscal__item-main">
                                        <div class="cal-fiscal__item-label"><span class="cal-fiscal__item-num">${num}.</span> ${reminder.label} ${statutBadge} ${montantBadge}</div>
                                        <div class="cal-fiscal__item-meta">${this.formatDateFr(reminder.date)} · ${relLabel}</div>
                                    </div>
                                    <span class="cal-fiscal__item-icon" aria-hidden="true">${this.getCategoryIcon(reminder.category)}</span>
                                </div>`;
        }).join('');

        const overdueRowsHtml = overdue.map((reminder, idx) => {
            const num = idx + 1;
            const dateStr = reminder.date instanceof Date ? reminder.date.toISOString() : reminder.date;
            const labelEsc = (reminder.label || '').replace(/"/g, '&quot;');
            const stat = this.getEcheanceStatut(reminder.label, dateStr, reminder.type, reminder.category);
            const statutBadge = stat && stat.statut ? `<span class="cal-fiscal__statut-badge cal-fiscal__statut--${stat.statut}">${stat.statut === 'fait' ? 'Fait' : 'En retard à traiter'}</span>` : '';
            const montantBadge = stat && stat.montantPaye != null ? `<span class="cal-fiscal__montant-badge">${Number(stat.montantPaye).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €</span>` : '';
            return `
                                <div class="cal-fiscal__item cal-fiscal__item--clickable" style="border-left-color: #ef4444;" title="${reminder.label} - ${this.formatDateFr(reminder.date)}" data-label="${labelEsc}" data-date="${dateStr}" data-type="${(reminder.type || '').replace(/"/g, '&quot;')}" data-category="${reminder.category || ''}" role="button" tabindex="0">
                                    <div class="cal-fiscal__item-main">
                                        <div class="cal-fiscal__item-label"><span class="cal-fiscal__item-num">${num}.</span> ${reminder.label} ${statutBadge} ${montantBadge}</div>
                                        <div class="cal-fiscal__item-meta cal-fiscal__item-meta--overdue">${this.formatDateFr(reminder.date)} · Retard ${Math.abs(reminder.daysUntil)} jour${Math.abs(reminder.daysUntil) > 1 ? 's' : ''}</div>
                                    </div>
                                    <span class="cal-fiscal__item-icon" aria-hidden="true">${this.getCategoryIcon(reminder.category)}</span>
                                </div>`;
        }).join('');

        const headerHtml = section === 'tasks'
            ? `
                <header class="cal-fiscal__header">
                    <div class="cal-fiscal__header-inner">
                        <div class="cal-fiscal__header-text">
                            <p class="cal-fiscal__eyebrow">Tâches</p>
                            <h2 class="cal-fiscal__title">
                                <span class="cal-fiscal__title-icon" aria-hidden="true">🔔</span>
                                À venir &amp; en retard
                            </h2>
                            <p class="cal-fiscal__tagline">Échéances sur trois mois et retards du mois affiché · changez le mois pour actualiser la liste « En retard »</p>
                        </div>
                        <div class="cal-fiscal__nav cal-fiscal__nav--hero">
                            <button type="button" class="cal-fiscal__nav-btn" onclick="calendarManager.navigateMonth(-1)">← Mois précédent</button>
                            <button type="button" class="cal-fiscal__nav-btn cal-fiscal__nav-btn--today" onclick="calendarManager.navigateMonth(0)">Aujourd&apos;hui</button>
                            <button type="button" class="cal-fiscal__nav-btn" onclick="calendarManager.navigateMonth(1)">Mois suivant →</button>
                        </div>
                    </div>
                </header>`
            : `
                <header class="cal-fiscal__header">
                    <div class="cal-fiscal__header-inner">
                        <div class="cal-fiscal__header-text">
                            <p class="cal-fiscal__eyebrow">Planification</p>
                            <h2 class="cal-fiscal__title">
                                <span class="cal-fiscal__title-icon" aria-hidden="true">📅</span>
                                Calendrier fiscal &amp; échéances
                            </h2>
                            <p class="cal-fiscal__tagline">Échéances TVA, URSSAF, jalons exercice et juridiques · trajets kilométriques par jour</p>
                        </div>
                        <div class="cal-fiscal__nav cal-fiscal__nav--hero">
                            <button type="button" class="cal-fiscal__nav-btn" onclick="calendarManager.navigateMonth(-1)">← Mois précédent</button>
                            <button type="button" class="cal-fiscal__nav-btn cal-fiscal__nav-btn--today" onclick="calendarManager.navigateMonth(0)">Aujourd&apos;hui</button>
                            <button type="button" class="cal-fiscal__nav-btn" onclick="calendarManager.navigateMonth(1)">Mois suivant →</button>
                        </div>
                    </div>
                </header>`;

        let html = `
            <div class="cal-fiscal cal-fiscal--section-${section}">
                ${headerHtml}

                <div class="cal-fiscal__body">
                <div class="cal-fiscal__main-col">
                ${showRailSection ? `
                <section class="cal-fiscal__rail cal-fiscal__rail--top" aria-label="Échéances à venir et en retard">
                    <div class="cal-fiscal__rail-shell cal-fiscal__rail-shell--match-calendar">
                        <div class="cal-fiscal__rail-head">
                            <span class="cal-fiscal__rail-head-eyebrow">Listes</span>
                            <h3 class="cal-fiscal__rail-head-title">À venir &amp; en retard</h3>
                        </div>
                        <div class="cal-fiscal__rail-tab-row">
                            <div class="cal-fiscal__rail-tabs" role="tablist" aria-label="Filtrer les échéances">
                                <button type="button" class="cal-fiscal__rail-tab${defaultRailTab === 'upcoming' ? ' cal-fiscal__rail-tab--active' : ''}" role="tab" aria-selected="${defaultRailTab === 'upcoming' ? 'true' : 'false'}" aria-controls="${railPanelUpcoming}" id="${railTabUpcoming}" data-cal-rail-tab="upcoming" tabindex="${defaultRailTab === 'upcoming' ? '0' : '-1'}">
                                    <span class="cal-fiscal__rail-tab-icon" aria-hidden="true">🔔</span>
                                    À venir
                                    <span class="cal-fiscal__rail-tab-count">${activeReminders.length}</span>
                                </button>
                                <button type="button" class="cal-fiscal__rail-tab${defaultRailTab === 'overdue' ? ' cal-fiscal__rail-tab--active' : ''}" role="tab" aria-selected="${defaultRailTab === 'overdue' ? 'true' : 'false'}" aria-controls="${railPanelOverdue}" id="${railTabOverdue}" data-cal-rail-tab="overdue" tabindex="${defaultRailTab === 'overdue' ? '0' : '-1'}">
                                    <span class="cal-fiscal__rail-tab-icon" aria-hidden="true">⚠️</span>
                                    En retard
                                    <span class="cal-fiscal__rail-tab-count cal-fiscal__rail-tab-count--danger">${overdue.length}</span>
                                </button>
                            </div>
                        </div>
                        <div class="cal-fiscal__rail-panels">
                            <div class="cal-fiscal__rail-panel${defaultRailTab === 'upcoming' ? ' cal-fiscal__rail-panel--active' : ''}" role="tabpanel" id="${railPanelUpcoming}" aria-labelledby="${railTabUpcoming}" data-cal-rail-panel="upcoming"${defaultRailTab !== 'upcoming' ? ' hidden' : ''}>
                                <p class="cal-fiscal__rail-hint">${upcomingHint}</p>
                                ${activeReminders.length > 0
        ? `<div class="cal-fiscal__section-list cal-fiscal__section-list--rail-below">${upcomingRowsHtml}</div>`
        : `<p class="cal-fiscal__rail-empty">Aucune échéance à venir sur cette fenêtre.</p>`}
                            </div>
                            <div class="cal-fiscal__rail-panel${defaultRailTab === 'overdue' ? ' cal-fiscal__rail-panel--active' : ''}" role="tabpanel" id="${railPanelOverdue}" aria-labelledby="${railTabOverdue}" data-cal-rail-panel="overdue"${defaultRailTab !== 'overdue' ? ' hidden' : ''}>
                                <p class="cal-fiscal__rail-hint cal-fiscal__rail-hint--overdue">${overdueHint}</p>
                                ${overdue.length > 0
        ? `<div class="cal-fiscal__section-list cal-fiscal__section-list--rail-below">${overdueRowsHtml}</div>`
        : `<p class="cal-fiscal__rail-empty">Aucune échéance en retard pour ce mois.</p>`}
                            </div>
                        </div>
                    </div>
                </section>
                ` : ''}

                ${showGridLegend ? `
                <!-- Calendrier mensuel -->
                <div class="cal-fiscal__grid-wrap">
                    <div class="cal-fiscal__grid-header">
                        <div class="cal-fiscal__month-block">
                            <span class="cal-fiscal__month-eyebrow">Grille mensuelle</span>
                            <h3 class="cal-fiscal__month-label">${this.getMonthName(currentMonth + 1)} ${currentYear}</h3>
                        </div>
                        <div class="cal-fiscal__nav cal-fiscal__nav--surface">
                            <button type="button" class="cal-fiscal__nav-btn cal-fiscal__nav-btn--surface" onclick="calendarManager.navigateMonth(-1)">←</button>
                            <button type="button" class="cal-fiscal__nav-btn cal-fiscal__nav-btn--surface cal-fiscal__nav-btn--today-surface" onclick="calendarManager.navigateMonth(0)">Ce mois-ci</button>
                            <button type="button" class="cal-fiscal__nav-btn cal-fiscal__nav-btn--surface" onclick="calendarManager.navigateMonth(1)">→</button>
                        </div>
                    </div>
                    ${this.generateMonthCalendar(currentYear, currentMonth)}
                </div>

                <!-- Légende -->
                <div class="cal-fiscal__legend">
                    <h4 class="cal-fiscal__legend-title">
                        <span aria-hidden="true">📋</span>
                        Légende des catégories
                    </h4>
                    <div class="cal-fiscal__legend-grid">
                        <div class="cal-fiscal__legend-item">
                            <div class="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--fiscal">💰</div>
                            <span class="cal-fiscal__legend-item-label">Fiscal (TVA)</span>
                        </div>
                        <div class="cal-fiscal__legend-item">
                            <div class="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--social">👷</div>
                            <span class="cal-fiscal__legend-item-label">Social (URSSAF)</span>
                        </div>
                        <div class="cal-fiscal__legend-item">
                            <div class="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--exercice">📊</div>
                            <span class="cal-fiscal__legend-item-label">Exercice</span>
                        </div>
                        <div class="cal-fiscal__legend-item">
                            <div class="cal-fiscal__legend-item-icon cal-fiscal__legend-item-icon--juridique">⚖️</div>
                            <span class="cal-fiscal__legend-item-label">Juridique</span>
                        </div>
                    </div>
                </div>
                ` : ''}
                </div>
                </div>
            </div>
        `;

        return html;
    }

    /**
     * Jours du mois ayant au moins un trajet (frais km) enregistré
     * @returns {Set<number>} numéros de jour (1-31)
     */
    getTrajetsDaysForMonth(year, month) {
        const days = new Set();
        if (typeof dataManager === 'undefined') return days;
        const admin = dataManager.getCurrentAdministrateur();
        const exercice = admin?.societe?.getExerciceActif?.();
        const parDate = exercice?.juridique?.trajetsParDate;
        if (!parDate || typeof parDate !== 'object') return days;
        const monthStr = String(month + 1).padStart(2, '0');
        Object.keys(parDate).forEach(dateStr => {
            const [y, m, d] = (dateStr || '').split('-');
            if (y === String(year) && m === monthStr && d) {
                const entries = parDate[dateStr];
                const hasTrajets = Array.isArray(entries) && entries.some(e => Array.isArray(e.trajets) && e.trajets.length > 0);
                if (hasTrajets) days.add(parseInt(d, 10));
            }
        });
        return days;
    }

    /**
     * Générer le calendrier mensuel
     */
    generateMonthCalendar(year, month) {
        const firstDay = new Date(year, month, 1);
        const lastDay = new Date(year, month + 1, 0);
        const startDate = new Date(year, month, 1);
        const endDate = new Date(year, month + 1, 0);
        const deadlines = this.getDeadlines(startDate, endDate);
        const trajetsDays = this.getTrajetsDaysForMonth(year, month);

        // Créer un map des deadlines par jour
        const deadlinesByDay = {};
        deadlines.forEach(d => {
            const day = new Date(d.date).getDate();
            if (!deadlinesByDay[day]) {
                deadlinesByDay[day] = [];
            }
            deadlinesByDay[day].push(d);
        });

        const daysInMonth = lastDay.getDate();
        const startingDayOfWeek = firstDay.getDay();
        const daysOfWeek = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam'];

        let html = `
            <div class="cal-fiscal__table-scroll">
            <table class="cal-fiscal__table">
                <thead>
                    <tr>
                        ${daysOfWeek.map((day, i) => `<th scope="col" class="${i === 0 || i === 6 ? 'cal-fiscal__th--weekend' : ''}">${day}</th>`).join('')}
                    </tr>
                </thead>
                <tbody>
        `;

        let currentDay = 1;
        for (let week = 0; week < 6; week++) {
            html += '<tr>';
            for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek++) {
                if (week === 0 && dayOfWeek < startingDayOfWeek) {
                    html += '<td class="cal-fiscal__day cal-fiscal__day--empty"></td>';
                } else if (currentDay > daysInMonth) {
                    html += '<td class="cal-fiscal__day cal-fiscal__day--empty"></td>';
                } else {
                    const dayDeadlines = deadlinesByDay[currentDay] || [];
                    const isToday = currentDay === new Date().getDate() && 
                                   month === new Date().getMonth() && 
                                   year === new Date().getFullYear();
                    const todayClass = isToday ? ' cal-fiscal__day--today' : '';
                    const hasTrajets = trajetsDays.has(currentDay);
                    const dateStrTrajets = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(currentDay).padStart(2, '0');

                    const badgesHtml = dayDeadlines.map(d => {
                        const dateStr = d.date instanceof Date ? d.date.toISOString() : d.date;
                        const labelEsc = (d.label || '').replace(/"/g, '&quot;');
                        return `<div class="cal-fiscal__badge cal-fiscal__badge--clickable" style="background: ${this.getCategoryColor(d.category)};" title="${d.label} - ${this.formatDateFr(d.date)}" data-label="${labelEsc}" data-date="${dateStr}" data-type="${(d.type || '').replace(/"/g, '&quot;')}" data-category="${d.category || ''}" role="button" tabindex="0">${d.type}</div>`;
                    }).join('');
                    const trajetBadgeHtml = hasTrajets ? `<a href="#" class="cal-fiscal__badge cal-fiscal__badge--trajets" style="background: rgba(13, 148, 136, 0.25); color: #0f766e;" title="Voir / modifier les trajets du jour" data-date="${dateStrTrajets}" onclick="event.preventDefault();event.stopPropagation();if(typeof openTrajetsDuJourFromCalendar==='function')openTrajetsDuJourFromCalendar('${dateStrTrajets}');">🛣️ Trajets</a>` : '';
                    const weekendClass = (dayOfWeek === 0 || dayOfWeek === 6) ? ' cal-fiscal__day--weekend' : '';
                    html += `
                        <td class="cal-fiscal__day${todayClass}${weekendClass}">
                            <div class="cal-fiscal__day-num">${currentDay}</div>
                            ${trajetBadgeHtml}
                            ${badgesHtml}
                        </td>
                    `;
                    currentDay++;
                }
            }
            html += '</tr>';
            if (currentDay > daysInMonth) break;
        }

        html += `
                </tbody>
            </table>
            </div>
        `;

        return html;
    }

    /**
     * Naviguer vers un autre mois
     */
    navigateMonth(direction) {
        if (direction === 0) {
            this.currentDate = new Date();
        } else {
            this.currentDate = new Date(this.currentDate.getFullYear(), this.currentDate.getMonth() + direction, 1);
        }
        
        // Recharger le modal ou la vue
        const modal = document.getElementById('calendarModal');
        if (modal) {
            modal.remove();
            this.showCalendarModal();
        } else {
            this.patchCalendarViewsContent();
            this.initCalendarViewEvents();
            setTimeout(() => {
                this.renderCalendar();
            }, 300);
        }
    }

    /**
     * Rendre le calendrier (pour la vue)
     */
    renderCalendar() {
        // Le calendrier est déjà rendu dans generateCalendarHTML
        // Cette fonction est là pour compatibilité si besoin d'ajouter du JavaScript supplémentaire
        this.updateSidebarBadge();
    }

    /**
     * Obtenir la couleur d'une catégorie
     */
    getCategoryColor(category) {
        const colors = {
            fiscal: '#3b82f6',
            social: '#10b981',
            exercice: '#8b5cf6',
            juridique: '#0ea5e9'
        };
        return colors[category] || '#6b7280';
    }

    /**
     * Obtenir l'icône d'une catégorie
     */
    getCategoryIcon(category) {
        const icons = {
            fiscal: '💰',
            social: '👷',
            exercice: '📊',
            juridique: '⚖️'
        };
        return icons[category] || '📅';
    }

    /**
     * Obtenir le badge de rappels pour le header
     */
    getRemindersBadge() {
        this.updateReminders();
        const active = this.getActiveReminders();
        const overdue = this.getOverdueDeadlines();
        const total = active.length + overdue.length;
        
        if (total === 0) return null;
        
        return {
            count: total,
            hasOverdue: overdue.length > 0,
            html: overdue.length > 0 
                ? `<span class="badge" style="background: #ef4444;">${total}</span>`
                : `<span class="badge" style="background: #3b82f6;">${total}</span>`
        };
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const calendarManager = new CalendarManager();
window.calendarManager = calendarManager;

// ============================================
// INITIALISATION VUE CALENDRIER (appelée par loadViewData)
// ============================================

/**
 * Initialiser la vue Calendrier Fiscal.
 * Appelée par dashboard.js lors du chargement de la vue 'calendrier'.
 */
function initCalendrierView() {
    console.log('📅 Initialisation vue Calendrier...');

    const container = document.getElementById('calendrierView');
    if (!container) return;

    if (typeof calendarManager === 'undefined') {
        if (typeof window.ViewLayout !== 'undefined' && window.ViewLayout.injectViewLayout) {
            window.ViewLayout.injectViewLayout(container, 'calendrier', '<div class="card"><div class="card-body"><p>Module calendrier non disponible</p></div></div>');
        } else {
            container.innerHTML = '<div class="card"><div class="card-body"><p>Module calendrier non disponible</p></div></div>';
        }
        return;
    }

    var contentHTML = calendarManager.generateCalendarViewHTML();
    if (typeof window.ViewLayout !== 'undefined' && window.ViewLayout.injectViewLayout) {
        window.ViewLayout.injectViewLayout(container, 'calendrier', contentHTML);
    } else {
        container.innerHTML = contentHTML;
    }
    calendarManager.initCalendarViewEvents();
    setTimeout(function() {
        calendarManager.renderCalendar();
    }, 300);
}

window.initCalendrierView = initCalendrierView;

/**
 * Initialiser la vue Tâches (échéances à venir / en retard).
 */
function initCalendrierTachesView() {
    console.log('🔔 Initialisation vue Tâches & échéances...');

    const container = document.getElementById('calendrierTachesView');
    if (!container) return;

    if (typeof calendarManager === 'undefined') {
        if (typeof window.ViewLayout !== 'undefined' && window.ViewLayout.injectViewLayout) {
            window.ViewLayout.injectViewLayout(container, 'calendrierTaches', '<div class="card"><div class="card-body"><p>Module indisponible</p></div></div>');
        } else {
            container.innerHTML = '<div class="card"><div class="card-body"><p>Module indisponible</p></div></div>';
        }
        return;
    }

    var contentHTML = calendarManager.generateCalendarTasksViewHTML();
    if (typeof window.ViewLayout !== 'undefined' && window.ViewLayout.injectViewLayout) {
        window.ViewLayout.injectViewLayout(container, 'calendrierTaches', contentHTML);
    } else {
        container.innerHTML = contentHTML;
    }
    calendarManager.initCalendarViewEvents();
}

window.initCalendrierTachesView = initCalendrierTachesView;

console.log('✅ CalendarManager prêt');

