/**
 * ============================================
 * ✅ WORKFLOW MANAGER - VERSION 2.0.0
 * Système d'approbation et validation avec rôles
 * ============================================
 */

class WorkflowManager {
    constructor() {
        this.version = '2.0.0';
        this.workflows = this.loadWorkflows();
        this.roles = this.getDefaultRoles();
        console.log('✅ WorkflowManager initialisé');
    }

    /**
     * Obtenir les rôles par défaut
     */
    getDefaultRoles() {
        return {
            'super-admin': {
                name: 'Super-Administrateur',
                permissions: ['*'], // Tous les droits
                canApprove: true,
                canEdit: true,
                canView: true
            },
            'admin': {
                name: 'Administrateur',
                permissions: ['view', 'edit', 'approve'],
                canApprove: true,
                canEdit: true,
                canView: true
            },
            'editor': {
                name: 'Éditeur',
                permissions: ['view', 'edit'],
                canApprove: false,
                canEdit: true,
                canView: true
            },
            'viewer': {
                name: 'Lecteur',
                permissions: ['view'],
                canApprove: false,
                canEdit: false,
                canView: true
            }
        };
    }

    /**
     * Charger les workflows depuis localStorage
     */
    loadWorkflows() {
        try {
            const stored = localStorage.getItem('workflows');
            return stored ? JSON.parse(stored) : [];
        } catch (error) {
            console.error('❌ Erreur chargement workflows:', error);
            return [];
        }
    }

    /**
     * Sauvegarder les workflows
     */
    saveWorkflows() {
        try {
            localStorage.setItem('workflows', JSON.stringify(this.workflows));
        } catch (error) {
            console.error('❌ Erreur sauvegarde workflows:', error);
        }
    }

    /**
     * Obtenir le rôle d'un utilisateur
     */
    getUserRole(userId) {
        const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                            (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                            (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
        
        if (!currentAdmin) return 'viewer';
        
        // Pour l'instant, on utilise le rôle du compte
        if (currentAdmin.role === 'super-admin') return 'super-admin';
        if (currentAdmin.role === 'admin') return 'admin';
        if (currentAdmin.isSuperAdmin && currentAdmin.isSuperAdmin()) return 'super-admin';
        return 'editor';
    }

    /**
     * Vérifier les permissions
     */
    hasPermission(userId, permission) {
        const role = this.getUserRole(userId);
        const roleData = this.roles[role];
        
        if (!roleData) return false;
        if (roleData.permissions.includes('*')) return true;
        return roleData.permissions.includes(permission);
    }

    /**
     * Créer une demande d'approbation
     */
    createApprovalRequest(type, entityId, changes, description = '') {
        const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                            (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                            (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
        
        if (!currentAdmin) {
            throw new Error('Utilisateur non connecté');
        }

        const request = {
            id: 'workflow_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11),
            type: type, // 'field', 'exercise', 'associe', 'document', etc.
            entityId: entityId,
            changes: changes, // { field: 'raisonSociale', oldValue: '...', newValue: '...' }
            description: description,
            status: 'pending', // 'pending', 'approved', 'rejected'
            createdBy: currentAdmin.username || currentAdmin.id,
            createdAt: new Date().toISOString(),
            approvedBy: null,
            approvedAt: null,
            rejectedBy: null,
            rejectedAt: null,
            rejectionReason: null
        };

        this.workflows.push(request);
        this.saveWorkflows();

        // Créer une notification
        if (typeof notificationManager !== 'undefined') {
            notificationManager.createNotification({
                type: 'system',
                priority: 'normale',
                title: 'Demande d\'approbation',
                message: `Une demande d'approbation a été créée : ${description || type}`,
                action: {
                    type: 'view',
                    target: 'workflow',
                    params: { requestId: request.id }
                }
            });
        }

        console.log('✅ Demande d\'approbation créée:', request);
        return request;
    }

    /**
     * Approuver une demande
     */
    approveRequest(requestId, userId) {
        const request = this.workflows.find(w => w.id === requestId);
        if (!request) {
            throw new Error('Demande non trouvée');
        }

        if (request.status !== 'pending') {
            throw new Error('Cette demande a déjà été traitée');
        }

        if (!this.hasPermission(userId, 'approve')) {
            throw new Error('Vous n\'avez pas les permissions pour approuver');
        }

        const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                            (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                            (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);

        // Double validation : empêcher l'auto-approbation pour les opérations sensibles
        if (request.type === 'sensitive_op') {
            const by = (currentAdmin?.username || currentAdmin?.id || userId || '').toString();
            const createdBy = (request.createdBy || '').toString();
            if (by && createdBy && by === createdBy) {
                throw new Error('Double validation requise : le demandeur ne peut pas approuver sa propre demande');
            }
        }

        request.status = 'approved';
        request.approvedBy = currentAdmin?.username || currentAdmin?.id || userId;
        request.approvedAt = new Date().toISOString();

        // Appliquer les changements
        this.applyChanges(request);

        this.saveWorkflows();

        // Notification
        if (typeof notificationManager !== 'undefined') {
            notificationManager.createNotification({
                type: 'system',
                priority: 'normale',
                title: 'Demande approuvée',
                message: `La demande "${request.description || request.type}" a été approuvée`,
                action: {
                    type: 'view',
                    target: 'workflow',
                    params: { requestId: request.id }
                }
            });
        }

        console.log('✅ Demande approuvée:', request);
        return request;
    }

    /**
     * Rejeter une demande
     */
    rejectRequest(requestId, userId, reason = '') {
        const request = this.workflows.find(w => w.id === requestId);
        if (!request) {
            throw new Error('Demande non trouvée');
        }

        if (request.status !== 'pending') {
            throw new Error('Cette demande a déjà été traitée');
        }

        if (!this.hasPermission(userId, 'approve')) {
            throw new Error('Vous n\'avez pas les permissions pour rejeter');
        }

        const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                            (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                            (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);

        request.status = 'rejected';
        request.rejectedBy = currentAdmin?.username || currentAdmin?.id || userId;
        request.rejectedAt = new Date().toISOString();
        request.rejectionReason = reason;

        this.saveWorkflows();

        // Notification
        if (typeof notificationManager !== 'undefined') {
            notificationManager.createNotification({
                type: 'system',
                priority: 'normale',
                title: 'Demande rejetée',
                message: `La demande "${request.description || request.type}" a été rejetée${reason ? ' : ' + reason : ''}`,
                action: {
                    type: 'view',
                    target: 'workflow',
                    params: { requestId: request.id }
                }
            });
        }

        console.log('❌ Demande rejetée:', request);
        return request;
    }

    /**
     * Appliquer les changements d'une demande approuvée
     */
    applyChanges(request) {
        console.log('🔄 Application des changements:', request);

        // Opérations sensibles (suppression/clôture) : appliquer automatiquement après approbation
        if (request && request.type === 'sensitive_op' && request.changes && typeof request.changes === 'object') {
            try {
                const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                                    (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                                    (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
                const adminId = currentAdmin?.id || request.meta?.adminId || null;
                const op = request.changes.op;
                const exerciceId = request.changes.exerciceId || request.entityId;

                if (!adminId || !exerciceId || typeof dataManager === 'undefined') return;

                if (op === 'cloturer_exercice' && typeof dataManager.cloturerExercice === 'function') {
                    dataManager.cloturerExercice(adminId, exerciceId);
                } else if (op === 'supprimer_exercice' && typeof dataManager.supprimerExercice === 'function') {
                    dataManager.supprimerExercice(adminId, exerciceId);
                }

                // Rafraîchir l'UI si disponible
                if (typeof window.refreshCompanyData === 'function') window.refreshCompanyData();
                if (typeof window.refreshCurrentView === 'function') window.refreshCurrentView();
            } catch (e) {
                console.warn('Workflow applyChanges sensitive_op:', e);
            }
            return;
        }
    }

    /**
     * Obtenir les demandes en attente
     */
    getPendingRequests() {
        return this.workflows.filter(w => w.status === 'pending');
    }

    /**
     * Obtenir l'historique des validations
     */
    getValidationHistory(filters = {}) {
        let history = [...this.workflows].reverse();

        if (filters.status) {
            history = history.filter(h => h.status === filters.status);
        }

        if (filters.type) {
            history = history.filter(h => h.type === filters.type);
        }

        if (filters.user) {
            history = history.filter(h => h.createdBy === filters.user);
        }

        if (filters.startDate) {
            const start = new Date(filters.startDate).setHours(0, 0, 0, 0);
            history = history.filter(h => new Date(h.createdAt).getTime() >= start);
        }

        if (filters.endDate) {
            const end = new Date(filters.endDate).setHours(23, 59, 59, 999);
            history = history.filter(h => new Date(h.createdAt).getTime() <= end);
        }

        return history;
    }

    /**
     * Générer le HTML de la vue Workflow
     */
    generateWorkflowViewHTML() {
        const pendingRequests = this.getPendingRequests();
        const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                            (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                            (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
        const userRole = this.getUserRole(currentAdmin?.id);
        const canApprove = this.roles[userRole]?.canApprove || false;

        return `
            <!-- En-tête -->
            <div style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.1) 0%, rgba(139, 92, 246, 0.1) 100%); padding: 24px; border-radius: 16px; margin-bottom: 32px; border: 2px solid rgba(99, 102, 241, 0.2);">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 16px;">
                    <div>
                        <h3 style="margin: 0 0 8px 0; font-size: 24px; font-weight: 700; color: var(--primary-color);">
                            ✅ Workflow & Validation
                        </h3>
                        <p style="margin: 0; font-size: 14px; color: var(--text-secondary);">
                            Gestion des approbations et validations avec système de rôles
                        </p>
                    </div>
                    <div style="display: flex; align-items: center; gap: 12px; padding: 12px; background: var(--bg-light); border-radius: 8px;">
                        <span style="font-weight: 600; color: var(--text-primary);">Rôle :</span>
                        <span style="padding: 4px 12px; background: var(--primary-color); color: white; border-radius: 6px; font-size: 12px; font-weight: 600;">
                            ${this.roles[userRole]?.name || userRole}
                        </span>
                    </div>
                </div>
            </div>

            <!-- Statistiques -->
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; margin-bottom: 32px;">
                <div class="card" style="border-top: 4px solid #f59e0b;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">En attente</div>
                        <div style="font-size: 32px; font-weight: 700; color: #f59e0b;">${pendingRequests.length}</div>
                    </div>
                </div>
                <div class="card" style="border-top: 4px solid #10b981;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Approuvées</div>
                        <div style="font-size: 32px; font-weight: 700; color: #10b981;">${this.workflows.filter(w => w.status === 'approved').length}</div>
                    </div>
                </div>
                <div class="card" style="border-top: 4px solid #ef4444;">
                    <div class="card-body" style="padding: 20px;">
                        <div style="font-size: 11px; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px;">Rejetées</div>
                        <div style="font-size: 32px; font-weight: 700; color: #ef4444;">${this.workflows.filter(w => w.status === 'rejected').length}</div>
                    </div>
                </div>
            </div>

            <!-- Demandes en attente -->
            ${pendingRequests.length > 0 ? `
                <div class="card" style="margin-bottom: 32px; border-top: 4px solid #f59e0b;">
                    <div class="card-header" style="background: linear-gradient(135deg, rgba(245, 158, 11, 0.05) 0%, rgba(217, 119, 6, 0.05) 100%);">
                        <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                            <span>⏳</span>
                            <span>Demandes en Attente d'Approbation (${pendingRequests.length})</span>
                        </h4>
                    </div>
                    <div class="card-body" style="padding: 0;">
                        ${pendingRequests.map(request => this.generateRequestCard(request, canApprove)).join('')}
                    </div>
                </div>
            ` : ''}

            <!-- Historique -->
            <div class="card" style="border-top: 4px solid var(--primary-color);">
                <div class="card-header" style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.05) 0%, rgba(139, 92, 246, 0.05) 100%);">
                    <h4 style="display: flex; align-items: center; gap: 12px; margin: 0; font-size: 18px; font-weight: 700;">
                        <span>📜</span>
                        <span>Historique des Validations</span>
                    </h4>
                </div>
                <div class="card-body" style="padding: 24px;">
                    ${this.generateHistoryTable()}
                </div>
            </div>
        `;
    }

    /**
     * Générer une carte de demande
     */
    generateRequestCard(request, canApprove) {
        return `
            <div style="padding: 20px; border-bottom: 1px solid var(--border-color);">
                <div style="display: flex; justify-content: space-between; align-items: start; flex-wrap: wrap; gap: 16px;">
                    <div style="flex: 1;">
                        <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 8px;">
                            <span style="padding: 6px 12px; background: #fef3c7; color: #d97706; border-radius: 6px; font-size: 12px; font-weight: 600;">
                                ${this.getTypeLabel(request.type)}
                            </span>
                            <span style="font-weight: 700; color: var(--text-primary);">${request.description || request.type}</span>
                        </div>
                        <div style="font-size: 12px; color: var(--text-secondary); margin-bottom: 8px;">
                            Créée par <strong>${request.createdBy}</strong> le ${new Date(request.createdAt).toLocaleString('fr-FR')}
                        </div>
                        ${request.changes ? `
                            <div style="background: var(--bg-light); padding: 12px; border-radius: 8px; font-size: 12px;">
                                <div style="font-weight: 600; margin-bottom: 4px;">Changements :</div>
                                ${Object.entries(request.changes).map(([key, value]) => `
                                    <div style="margin-top: 4px;">
                                        <span style="color: #ef4444;">${key}</span> : 
                                        <span style="color: var(--text-secondary);">${typeof value === 'object' ? JSON.stringify(value) : value}</span>
                                    </div>
                                `).join('')}
                            </div>
                        ` : ''}
                    </div>
                    ${canApprove ? `
                        <div style="display: flex; gap: 8px; flex-shrink: 0;">
                            <button class="btn btn-success btn-sm" onclick="workflowManager.approveRequestConfirm('${request.id}')">
                                ✅ Approuver
                            </button>
                            <button class="btn btn-danger btn-sm" onclick="workflowManager.rejectRequestConfirm('${request.id}')">
                                ❌ Rejeter
                            </button>
                        </div>
                    ` : ''}
                </div>
            </div>
        `;
    }

    /**
     * Générer le tableau d'historique
     */
    generateHistoryTable() {
        const history = this.getValidationHistory();
        
        if (history.length === 0) {
            return '<p style="text-align: center; color: var(--text-secondary); padding: 40px;">Aucun historique</p>';
        }

        return `
            <div style="overflow-x: auto;">
                <table style="width: 100%; border-collapse: collapse; min-width: 800px;">
                    <thead>
                        <tr style="background: linear-gradient(135deg, rgba(99, 102, 241, 0.05) 0%, rgba(139, 92, 246, 0.05) 100%); border-bottom: 2px solid var(--border-color);">
                            <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 12px; text-transform: uppercase;">Date</th>
                            <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 12px; text-transform: uppercase;">Type</th>
                            <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 12px; text-transform: uppercase;">Description</th>
                            <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 12px; text-transform: uppercase;">Créé par</th>
                            <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 12px; text-transform: uppercase;">Statut</th>
                            <th style="padding: 12px; text-align: left; font-weight: 600; font-size: 12px; text-transform: uppercase;">Traité par</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${history.map(item => `
                            <tr style="border-bottom: 1px solid var(--border-color);">
                                <td style="padding: 12px; font-size: 12px; color: var(--text-secondary);">
                                    ${new Date(item.createdAt).toLocaleDateString('fr-FR')}
                                </td>
                                <td style="padding: 12px; font-size: 12px;">
                                    <span style="padding: 4px 8px; background: var(--bg-light); border-radius: 4px;">
                                        ${this.getTypeLabel(item.type)}
                                    </span>
                                </td>
                                <td style="padding: 12px; font-size: 12px; color: var(--text-primary);">
                                    ${item.description || item.type}
                                </td>
                                <td style="padding: 12px; font-size: 12px; color: var(--text-secondary);">
                                    ${item.createdBy}
                                </td>
                                <td style="padding: 12px; font-size: 12px;">
                                    ${this.getStatusBadge(item.status)}
                                </td>
                                <td style="padding: 12px; font-size: 12px; color: var(--text-secondary);">
                                    ${item.approvedBy || item.rejectedBy || '-'}
                                </td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    /**
     * Obtenir le label d'un type
     */
    getTypeLabel(type) {
        const labels = {
            'field': 'Champ',
            'exercise': 'Exercice',
            'associe': 'Associé',
            'document': 'Document',
            'societe': 'Société'
        };
        return labels[type] || type;
    }

    /**
     * Obtenir le badge de statut
     */
    getStatusBadge(status) {
        const badges = {
            'pending': '<span style="padding: 4px 8px; background: #fef3c7; color: #d97706; border-radius: 4px; font-size: 11px; font-weight: 600;">⏳ En attente</span>',
            'approved': '<span style="padding: 4px 8px; background: #d1fae5; color: #059669; border-radius: 4px; font-size: 11px; font-weight: 600;">✅ Approuvé</span>',
            'rejected': '<span style="padding: 4px 8px; background: #fee2e2; color: #dc2626; border-radius: 4px; font-size: 11px; font-weight: 600;">❌ Rejeté</span>'
        };
        return badges[status] || status;
    }

    /**
     * Confirmer l'approbation
     */
    approveRequestConfirm(requestId) {
        const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                            (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                            (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
        
        if (confirm('Êtes-vous sûr de vouloir approuver cette demande ?')) {
            try {
                this.approveRequest(requestId, currentAdmin?.id);
                // Rafraîchir la vue
                const container = document.getElementById('workflowView');
                if (container) {
                    container.innerHTML = this.generateWorkflowViewHTML();
                    this.initWorkflowViewEvents();
                    this.updateBadge();
                }
            } catch (error) {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: `❌ Erreur : ${error.message}`,
                        type: 'error',
                        duration: 5000
                    });
                }
            }
        }
    }

    /**
     * Confirmer le rejet
     */
    rejectRequestConfirm(requestId) {
        const reason = prompt('Raison du rejet (optionnel) :');
        if (reason !== null) {
            const currentAdmin = (typeof window.currentAdmin !== 'undefined' ? window.currentAdmin : null) ||
                                (typeof currentAdmin !== 'undefined' ? currentAdmin : null) ||
                                (typeof dataManager !== 'undefined' ? dataManager.getCurrentAdministrateur() : null);
            
            try {
                this.rejectRequest(requestId, currentAdmin?.id, reason);
                // Rafraîchir la vue
                const container = document.getElementById('workflowView');
                if (container) {
                    container.innerHTML = this.generateWorkflowViewHTML();
                    this.initWorkflowViewEvents();
                    this.updateBadge();
                }
            } catch (error) {
                if (typeof NotificationManager !== 'undefined' && NotificationManager.createNotification) {
                    NotificationManager.createNotification({
                        message: `❌ Erreur : ${error.message}`,
                        type: 'error',
                        duration: 5000
                    });
                }
            }
        }
    }

    /**
     * Initialiser les événements
     */
    initWorkflowViewEvents() {
        // Les événements sont déjà dans le HTML via onclick
    }
}

// ============================================
// INSTANCE GLOBALE
// ============================================

const workflowManager = new WorkflowManager();
window.workflowManager = workflowManager;

console.log('✅ WorkflowManager prêt');


