/**
 * API impérative pour dialogues modernes (HubModal).
 * Interdit d'utiliser window.prompt / window.confirm / window.alert dans l'UI.
 */

/** @type {{ confirm?: Function, prompt?: Function, alert?: Function } | null} */
let bridge = null;

export function registerHubDialog(api) {
  bridge = api;
}

export function unregisterHubDialog() {
  bridge = null;
}

function requireBridge(method) {
  if (!bridge?.[method]) {
    throw new Error(
      `hubDialog.${method} indisponible — montez HubDialogProvider (main.jsx).`,
    );
  }
  return bridge[method];
}

/**
 * @param {{
 *   title?: string,
 *   body?: import('react').ReactNode,
 *   icon?: string,
 *   danger?: boolean,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 * }} opts
 * @returns {Promise<boolean>}
 */
export function hubConfirm(opts = {}) {
  return requireBridge('confirm')(opts);
}

/**
 * @param {{
 *   title?: string,
 *   body?: import('react').ReactNode,
 *   icon?: string,
 *   placeholder?: string,
 *   defaultValue?: string,
 *   inputType?: 'text' | 'password',
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   required?: boolean,
 * }} opts
 * @returns {Promise<string|null>}
 */
export function hubPrompt(opts = {}) {
  return requireBridge('prompt')(opts);
}

/**
 * @param {{
 *   title?: string,
 *   body?: import('react').ReactNode,
 *   icon?: string,
 *   okLabel?: string,
 * }} opts
 * @returns {Promise<void>}
 */
export function hubAlert(opts = {}) {
  return requireBridge('alert')(opts);
}
