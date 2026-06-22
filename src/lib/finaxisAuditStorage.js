/** Aligné sur dataManager.js FINAXIS_AUDIT_KEY */
export const FINAXIS_AUDIT_KEY = 'finaxis_audit';

export function loadAuditEventsRaw() {
  try {
    const raw = localStorage.getItem(FINAXIS_AUDIT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
