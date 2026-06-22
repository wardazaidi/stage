/**
 * Données workflow — aligné sur js/managers/workflow-manager.js (clé localStorage `workflows`).
 */

export const WORKFLOW_STORAGE_KEY = 'workflows';

const ROLE_META = {
  'super-admin': { name: 'Super-Administrateur', canApprove: true },
  admin: { name: 'Administrateur', canApprove: true },
  editor: { name: 'Éditeur', canApprove: false },
  viewer: { name: 'Lecteur', canApprove: false },
};

export function loadWorkflows() {
  try {
    const stored = localStorage.getItem(WORKFLOW_STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
}

export function saveWorkflows(list) {
  try {
    localStorage.setItem(WORKFLOW_STORAGE_KEY, JSON.stringify(list));
  } catch (e) {
    console.error('workflowLocal.saveWorkflows', e);
  }
}

export function actorId(user) {
  if (!user || typeof user !== 'object') return '';
  return String(user.email || user.username || user.id || '').trim();
}

export function getWorkflowRole(user) {
  if (!user) return 'viewer';
  if (user.role === 'super-admin') return 'super-admin';
  if (user.role === 'admin') return 'admin';
  return 'editor';
}

export function workflowRoleDisplayName(user) {
  const role = getWorkflowRole(user);
  return ROLE_META[role]?.name || role;
}

export function workflowCanApprove(user) {
  const role = getWorkflowRole(user);
  return ROLE_META[role]?.canApprove === true;
}

export function getWorkflowTypeLabel(type) {
  const labels = {
    field: 'Champ',
    exercise: 'Exercice',
    associe: 'Associé',
    document: 'Document',
    societe: 'Société',
    sensitive_op: 'Opération sensible',
  };
  return labels[type] || String(type || '—');
}

/** Après approbation : même logique que WorkflowManager.applyChanges (legacy). */
export function workflowApplyApprovedChanges(request) {
  if (!request || request.type !== 'sensitive_op' || !request.changes || typeof request.changes !== 'object') {
    return;
  }
  const dm = typeof window !== 'undefined' ? window.dataManager : null;
  if (!dm || typeof dm.getCurrentAdministrateur !== 'function') return;
  try {
    const currentAdmin = dm.getCurrentAdministrateur();
    const adminId = currentAdmin?.id || request.meta?.adminId || null;
    const op = request.changes.op;
    const exerciceId = request.changes.exerciceId || request.entityId;
    if (!adminId || !exerciceId) return;
    if (op === 'cloturer_exercice' && typeof dm.cloturerExercice === 'function') {
      dm.cloturerExercice(adminId, exerciceId);
    } else if (op === 'supprimer_exercice' && typeof dm.supprimerExercice === 'function') {
      dm.supprimerExercice(adminId, exerciceId);
    }
    if (typeof window.refreshCompanyData === 'function') window.refreshCompanyData();
    if (typeof window.refreshCurrentView === 'function') window.refreshCurrentView();
  } catch (e) {
    console.warn('workflowApplyApprovedChanges', e);
  }
}

/**
 * @returns {{ ok: true, next: object[] } | { ok: false, error: string }}
 */
export function workflowApprove(workflows, requestId, user) {
  const list = Array.isArray(workflows) ? workflows : [];
  const request = list.find((w) => w.id === requestId);
  if (!request) return { ok: false, error: 'Demande non trouvée' };
  if (request.status !== 'pending') return { ok: false, error: 'Cette demande a déjà été traitée' };
  if (!workflowCanApprove(user)) return { ok: false, error: 'Vous n’avez pas les permissions pour approuver' };

  const by = actorId(user);
  const createdBy = String(request.createdBy || '');
  if (request.type === 'sensitive_op' && by && createdBy && by === createdBy) {
    return {
      ok: false,
      error: 'Double validation requise : le demandeur ne peut pas approuver sa propre demande',
    };
  }

  const next = list.map((w) => {
    if (w.id !== requestId) return w;
    return {
      ...w,
      status: 'approved',
      approvedBy: by || String(user?.id || ''),
      approvedAt: new Date().toISOString(),
    };
  });

  const approved = next.find((w) => w.id === requestId);
  workflowApplyApprovedChanges(approved);
  saveWorkflows(next);
  return { ok: true, next };
}

/**
 * @returns {{ ok: true, next: object[] } | { ok: false, error: string }}
 */
export function workflowReject(workflows, requestId, user, reason = '') {
  const list = Array.isArray(workflows) ? workflows : [];
  const request = list.find((w) => w.id === requestId);
  if (!request) return { ok: false, error: 'Demande non trouvée' };
  if (request.status !== 'pending') return { ok: false, error: 'Cette demande a déjà été traitée' };
  if (!workflowCanApprove(user)) return { ok: false, error: 'Vous n’avez pas les permissions pour rejeter' };

  const by = actorId(user);
  const next = list.map((w) => {
    if (w.id !== requestId) return w;
    return {
      ...w,
      status: 'rejected',
      rejectedBy: by || String(user?.id || ''),
      rejectedAt: new Date().toISOString(),
      rejectionReason: reason || null,
    };
  });
  saveWorkflows(next);
  return { ok: true, next };
}

export function sortWorkflowHistory(workflows) {
  return [...(Array.isArray(workflows) ? workflows : [])].reverse();
}
