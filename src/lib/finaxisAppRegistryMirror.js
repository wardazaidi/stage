/**
 * Miroir mémoire du registre IndexedDB (espaces société) pour exposer `platformWorkspaces`
 * de façon synchrone via `getAdminAccounts()` après `warmFinaxisAppRegistry()`.
 */

let workspacesMirror = [];
let workspacesMirrorReady = false;

export function setWorkspacesMirror(list) {
  workspacesMirror = Array.isArray(list) ? list.map((x) => (x && typeof x === 'object' ? x : null)).filter(Boolean) : [];
  workspacesMirrorReady = true;
}

/** @returns {object[] | null} null = pas encore hydraté depuis IndexedDB */
export function getWorkspacesMirror() {
  return workspacesMirrorReady ? workspacesMirror : null;
}

export function resetWorkspacesMirror() {
  workspacesMirror = [];
  workspacesMirrorReady = false;
}
