/**
 * toastService — émetteur singleton de notifications transientes.
 * Aucune dépendance React : importable partout (contexts, handlers, utils).
 *
 * Usage :
 *   import { toast } from '../lib/toastService';
 *   toast.success('Connexion réussie');
 *   toast.error('Identifiants incorrects', 6000);
 */

let _emit = null;

/** @internal — appelé une seule fois par HubToastContainer au montage */
export function _registerToastEmitter(fn) {
  _emit = fn;
}

function emit(type, msg, duration) {
  if (typeof _emit === 'function') {
    _emit({ id: Date.now() + Math.random(), type, msg, duration });
  }
}

export const toast = {
  /** Notification verte — succès */
  success: (msg, duration = 4000) => emit('success', msg, duration),
  /** Notification rouge — erreur */
  error:   (msg, duration = 5500) => emit('error',   msg, duration),
  /** Notification ambre — avertissement */
  warn:    (msg, duration = 5000) => emit('warn',    msg, duration),
  /** Notification bleue — information */
  info:    (msg, duration = 4000) => emit('info',    msg, duration),
};
