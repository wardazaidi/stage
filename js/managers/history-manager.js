/**
 * ============================================
 * 📜 HISTORY MANAGER - VERSION 2.0.0
 * Système de traçabilité complète des modifications
 * ============================================
 */

class HistoryManager {
    constructor() {
        this.version = '2.0.0';
        this.history = this.loadHistory();
        this.maxHistorySize = 1000; // Limite d'entrées
        console.log('✅ HistoryManager initialisé');
    }

    /**
     * Charger l'historique depuis localStorage
     */
    loadHistory() {
        try {
            const stored = localStorage.getItem('modificationHistory');
            return stored ? JSON.parse(stored) : [];
        } catch (error) {
            console.error('❌ Erreur chargement historique:', error);
            return [];
        }
    }

    /**
     * Sauvegarder l'historique dans localStorage
     */
    saveHistory() {
        try {
            // Limiter la taille de l'historique
            if (this.history.length > this.maxHistorySize) {
                this.history = this.history.slice(-this.maxHistorySize);
            }
            localStorage.setItem('modificationHistory', JSON.stringify(this.history));
        } catch (error) {
            console.error('❌ Erreur sauvegarde historique:', error);
        }
    }

    /**
     * Enregistrer une modification
     */
    recordChange(change) {
        const currentAdmin = typeof currentAdmin !== 'undefined' ? currentAdmin : 
                            (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
        
        const entry = {
            id: Date.now() + Math.random(),
            timestamp: new Date().toISOString(),
            user: currentAdmin ? currentAdmin.dirigeant.getNomComplet() : 'Système',
            username: currentAdmin ? currentAdmin.username : 'system',
            type: change.type || 'unknown', // 'field', 'exercise', 'document', 'settings', etc.
            category: change.category || 'general', // 'juridique', 'social', 'fiscal', 'associes', etc.
            action: change.action || 'update', // 'create', 'update', 'delete', 'modify'
            field: change.field || null, // Nom du champ modifié
            path: change.path || null, // Chemin complet (ex: 'exercice.juridique.raisonSociale')
            oldValue: change.oldValue !== undefined ? this.sanitizeValue(change.oldValue) : null,
            newValue: change.newValue !== undefined ? this.sanitizeValue(change.newValue) : null,
            exerciceId: change.exerciceId || null,
            exerciceCode: change.exerciceCode || null,
            description: change.description || this.generateDescription(change),
            metadata: change.metadata || {}
        };

        this.history.unshift(entry); // Ajouter au début
        this.saveHistory();

        console.log('📜 Modification enregistrée:', entry.description);
        return entry;
    }

    /**
     * Nettoyer une valeur pour l'historique (éviter les objets trop volumineux)
     */
    sanitizeValue(value) {
        if (value === null || value === undefined) return null;
        if (typeof value === 'string' && value.length > 500) {
            return value.substring(0, 500) + '... (tronqué)';
        }
        if (typeof value === 'object') {
            try {
                const str = JSON.stringify(value);
                if (str.length > 500) {
                    return JSON.stringify(value).substring(0, 500) + '... (tronqué)';
                }
                return value;
            } catch (e) {
                return '[Objet complexe]';
            }
        }
        return value;
    }

    /**
     * Générer une description automatique
     */
    generateDescription(change) {
        const categoryLabels = {
            'juridique': 'Informations Juridiques',
            'social': 'Informations Sociales',
            'fiscal': 'Informations Fiscales',
            'associes': 'Associés',
            'exercice': 'Exercice',
            'document': 'Document',
            'settings': 'Paramètres',
            'profile': 'Profil'
        };

        const actionLabels = {
            'create': 'Création',
            'update': 'Modification',
            'delete': 'Suppression',
            'modify': 'Modification'
        };

        const category = categoryLabels[change.category] || change.category || 'Général';
        const action = actionLabels[change.action] || change.action || 'Modification';
        const field = change.field ? ` du champ "${change.field}"` : '';

        if (change.exerciceCode) {
            return `${action}${field} dans ${category} (${change.exerciceCode})`;
        }
        return `${action}${field} dans ${category}`;
    }

    /**
     * Obtenir l'historique filtré
     */
    getHistory(filters = {}) {
        let filtered = [...this.history];

        // Filtre par type
        if (filters.type) {
            filtered = filtered.filter(h => h.type === filters.type);
        }

        // Filtre par catégorie
        if (filters.category) {
            filtered = filtered.filter(h => h.category === filters.category);
        }

        // Filtre par utilisateur
        if (filters.username) {
            filtered = filtered.filter(h => h.username === filters.username);
        }

        // Filtre par exercice
        if (filters.exerciceId) {
            filtered = filtered.filter(h => h.exerciceId === filters.exerciceId);
        }

        // Filtre par date
        if (filters.startDate) {
            const start = new Date(filters.startDate);
            filtered = filtered.filter(h => new Date(h.timestamp) >= start);
        }
        if (filters.endDate) {
            const end = new Date(filters.endDate);
            end.setHours(23, 59, 59, 999);
            filtered = filtered.filter(h => new Date(h.timestamp) <= end);
        }

        // Filtre par recherche textuelle
        if (filters.search) {
            const searchLower = filters.search.toLowerCase();
            filtered = filtered.filter(h => 
                (h.description && h.description.toLowerCase().includes(searchLower)) ||
                (h.field && h.field.toLowerCase().includes(searchLower)) ||
                (h.path && h.path.toLowerCase().includes(searchLower))
            );
        }

        // Limite de résultats
        if (filters.limit) {
            filtered = filtered.slice(0, filters.limit);
        }

        return filtered;
    }

    /**
     * Obtenir les statistiques de l'historique
     */
    getStats() {
        const stats = {
            total: this.history.length,
            byCategory: {},
            byUser: {},
            byType: {},
            recent: this.history.slice(0, 10).length,
            today: 0,
            thisWeek: 0,
            thisMonth: 0
        };

        const now = new Date();
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const weekAgo = new Date(today);
        weekAgo.setDate(weekAgo.getDate() - 7);
        const monthAgo = new Date(today);
        monthAgo.setMonth(monthAgo.getMonth() - 1);

        this.history.forEach(entry => {
            const date = new Date(entry.timestamp);

            // Par catégorie
            stats.byCategory[entry.category] = (stats.byCategory[entry.category] || 0) + 1;

            // Par utilisateur
            stats.byUser[entry.username] = (stats.byUser[entry.username] || 0) + 1;

            // Par type
            stats.byType[entry.type] = (stats.byType[entry.type] || 0) + 1;

            // Par période
            if (date >= today) stats.today++;
            if (date >= weekAgo) stats.thisWeek++;
            if (date >= monthAgo) stats.thisMonth++;
        });

        return stats;
    }

    /**
     * Formater une date en français
     */
    formatDateFr(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('fr-FR', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    /**
     * Générer le HTML de la vue Historique
     */
    generateHistoryViewHTML() {
        const stats = this.getStats();
        const recentHistory = this.getHistory({ limit: 50 });

        return `
            <!-- En-tête -->
            <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); padding: 24px; border-radius: 16px; margin-bottom: 32px; border: 2px solid rgba(99, 102, 241, 0.2);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h3 style="margin: 0 0 8px 0; font-size: 24px; font-weight: 700; color: var(--primary-color);">
                            📜 Historique des Modifications
                        </h3>
                        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">
                            Traçabilité complète de toutes les modifications apportées au système
                        </p>
                    </div>
                    <button class="btn btn-outline" onclick="historyManager.clearHistory()" style="display: flex; align-items: center; gap: 8px;">
                        <span>🗑️</span>
                        <span>Vider l'historique</span>
                    </button>
                </div>
            </div>

            <!-- Statistiques -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 32px;">
                <div class="card" style="border-top: 4px solid #6366f1;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Total</div>
                        <div style="font-size: 32px; font-weight: 700; color: var(--primary-color);">${stats.total}</div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">modifications</div>
                    </div>
                </div>
                <div class="card" style="border-top: 4px solid #10b981;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Aujourd'hui</div>
                        <div style="font-size: 32px; font-weight: 700; color: #10b981;">${stats.today}</div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">modifications</div>
                    </div>
                </div>
                <div class="card" style="border-top: 4px solid #f59e0b;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Cette semaine</div>
                        <div style="font-size: 32px; font-weight: 700; color: #f59e0b;">${stats.thisWeek}</div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">modifications</div>
                    </div>
                </div>
                <div class="card" style="border-top: 4px solid #3b82f6;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Ce mois</div>
                        <div style="font-size: 32px; font-weight: 700; color: #3b82f6;">${stats.thisMonth}</div>
                        <div style="font-size: 11px; color: var(--text-secondary); margin-top: 4px;">modifications</div>
                    </div>
                </div>
            </div>

            <!-- Filtres -->
            <div class="card" style="margin-bottom: 24px; border-top: 4px solid var(--primary-color);">
                <div class="card-body" style="padding: 20px;">
                    <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px;">
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                🔍 Recherche
                            </label>
                            <input type="text" id="historySearch" class="form-input" placeholder="Description, champ, chemin..." oninput="historyManager.applyFilters()" style="width: 100%;">
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                📁 Catégorie
                            </label>
                            <select id="historyCategory" class="form-input" onchange="historyManager.applyFilters()" style="width: 100%;">
                                <option value="">Toutes les catégories</option>
                                <option value="juridique">Juridique</option>
                                <option value="social">Social</option>
                                <option value="fiscal">Fiscal</option>
                                <option value="associes">Associés</option>
                                <option value="exercice">Exercice</option>
                                <option value="document">Document</option>
                                <option value="settings">Paramètres</option>
                                <option value="profile">Profil</option>
                            </select>
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                👤 Utilisateur
                            </label>
                            <select id="historyUser" class="form-input" onchange="historyManager.applyFilters()" style="width: 100%;">
                                <option value="">Tous les utilisateurs</option>
                                ${Object.keys(stats.byUser).map(user => `<option value="${user}">${user}</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                📅 Date début
                            </label>
                            <input type="date" id="historyStartDate" class="form-input" onchange="historyManager.applyFilters()" style="width: 100%;">
                        </div>
                        <div>
                            <label style="display: block; margin-bottom: 8px; font-weight: 600; font-size: 13px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px;">
                                📅 Date fin
                            </label>
                            <input type="date" id="historyEndDate" class="form-input" onchange="historyManager.applyFilters()" style="width: 100%;">
                        </div>
                    </div>
                </div>
            </div>

            <!-- Liste de l'historique -->
            <div id="historyListContainer">
                ${this.generateHistoryList(recentHistory)}
            </div>
        `;
    }

    /**
     * Générer la liste de l'historique
     */
    generateHistoryList(history) {
        if (history.length === 0) {
            return `
                <div class="card">
                    <div class="card-body" style="text-align: center; padding: 60px 20px;">
                        <div style="font-size: 64px; margin-bottom: 20px;">📜</div>
                        <h3 style="color: var(--text-primary); margin-bottom: 12px;">Aucune modification</h3>
                        <p style="color: var(--text-secondary);">Aucune modification n'a été enregistrée pour le moment.</p>
                    </div>
                </div>
            `;
        }

        return `
            <div class="card" style="border-top: 4px solid var(--primary-color);">
                <div class="card-body" style="padding: 0;">
                    <div style="max-height: 600px; overflow-y: auto;">
                        ${history.map(entry => this.generateHistoryEntry(entry)).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Générer une entrée d'historique
     */
    generateHistoryEntry(entry) {
        const categoryIcons = {
            'juridique': '⚖️',
            'social': '👷',
            'fiscal': '💰',
            'associes': '👥',
            'exercice': '📊',
            'document': '📂',
            'settings': '⚙️',
            'profile': '👤'
        };

        const actionColors = {
            'create': '#10b981',
            'update': '#3b82f6',
            'delete': '#ef4444',
            'modify': '#f59e0b'
        };

        const icon = categoryIcons[entry.category] || '📝';
        const color = actionColors[entry.action] || '#6b7280';

        return `
            <div style="padding: 16px; border-bottom: 1px solid var(--border-color); transition: background 0.2s ease;" onmouseover="this.style.background='var(--bg-light)'" onmouseout="this.style.background='transparent'">
                <div style="display: flex; gap: 16px; align-items: start;">
                    <div style="width: 40px; height: 40px; background: linear-gradient(135deg, ${color}20 0%, ${color}10 100%); border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 20px; flex-shrink: 0; border: 2px solid ${color}40;">
                        ${icon}
                    </div>
                    <div style="flex: 1; min-width: 0;">
                        <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 8px; flex-wrap: wrap; gap: 8px;">
                            <div>
                                <div style="font-weight: 700; color: var(--text-primary); font-size: 15px; margin-bottom: 4px;">
                                    ${entry.description}
                                </div>
                                ${entry.field ? `
                                    <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">
                                        📍 Champ: <span style="font-weight: 600;">${entry.field}</span>
                                        ${entry.path ? ` (${entry.path})` : ''}
                                    </div>
                                ` : ''}
                                ${entry.exerciceCode ? `
                                    <div style="font-size: 12px; color: var(--text-secondary);">
                                        📊 Exercice: <span style="font-weight: 600;">${entry.exerciceCode}</span>
                                    </div>
                                ` : ''}
                            </div>
                            <div style="text-align: right; flex-shrink: 0;">
                                <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 4px;">
                                    ${this.formatDateFr(entry.timestamp)}
                                </div>
                                <div style="font-size: 11px; color: var(--text-secondary);">
                                    👤 ${entry.user}
                                </div>
                            </div>
                        </div>
                        ${entry.oldValue !== null || entry.newValue !== null ? `
                            <div style="margin-top: 12px; padding: 12px; background: var(--bg-light); border-radius: 8px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; font-size: 12px;">
                                ${entry.oldValue !== null ? `
                                    <div>
                                        <div style="font-weight: 600; color: #ef4444; margin-bottom: 4px;">Ancienne valeur:</div>
                                        <div style="color: var(--text-secondary); word-break: break-word;">${this.formatValue(entry.oldValue)}</div>
                                    </div>
                                ` : ''}
                                ${entry.newValue !== null ? `
                                    <div>
                                        <div style="font-weight: 600; color: #10b981; margin-bottom: 4px;">Nouvelle valeur:</div>
                                        <div style="color: var(--text-secondary); word-break: break-word;">${this.formatValue(entry.newValue)}</div>
                                    </div>
                                ` : ''}
                            </div>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;
    }

    /**
     * Formater une valeur pour l'affichage
     */
    formatValue(value) {
        if (value === null || value === undefined) return '<em style="opacity: 0.5;">Vide</em>';
        if (typeof value === 'string') return this.escapeHtml(value);
        if (typeof value === 'object') {
            try {
                return '<code style="background: var(--bg-light); padding: 2px 6px; border-radius: 4px; font-size: 11px;">' + 
                       this.escapeHtml(JSON.stringify(value, null, 2).substring(0, 200)) + 
                       (JSON.stringify(value).length > 200 ? '...' : '') + '</code>';
            } catch (e) {
                return '<em style="opacity: 0.5;">[Objet complexe]</em>';
            }
        }
        return String(value);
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
     * Appliquer les filtres
     */
    applyFilters() {
        const search = document.getElementById('historySearch')?.value || '';
        const category = document.getElementById('historyCategory')?.value || '';
        const username = document.getElementById('historyUser')?.value || '';
        const startDate = document.getElementById('historyStartDate')?.value || '';
        const endDate = document.getElementById('historyEndDate')?.value || '';

        const filters = {};
        if (search) filters.search = search;
        if (category) filters.category = category;
        if (username) filters.username = username;
        if (startDate) filters.startDate = startDate;
        if (endDate) filters.endDate = endDate;

        const filtered = this.getHistory(filters);
        const container = document.getElementById('historyListContainer');
        if (container) {
            container.innerHTML = this.generateHistoryList(filtered);
        }
    }

    /**
     * Initialiser les événements de la vue
     */
    initHistoryViewEvents() {
        // Les événements sont déjà dans le HTML via onclick
    }

    /**
     * Vider l'historique
     */
    clearHistory() {
        if (confirm('Êtes-vous sûr de vouloir vider tout l\'historique ? Cette action est irréversible.')) {
            this.history = [];
            this.saveHistory();
            if (typeof refreshCurrentView === 'function') {
                refreshCurrentView();
            } else {
                location.reload();
            }
        }
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const historyManager = new HistoryManager();
window.historyManager = historyManager;

console.log('✅ HistoryManager prêt');



