/**
 * Pont HUB React ↔ tableau de bord legacy (`dashboard.html` en iframe).
 *
 * Cible d’architecture (migration progressive) :
 * - Shell React : routes, auth, layout — `src/`
 * - Contenu métier encore servi par le legacy : `js/` + `dashboard.html`
 * - Ce module centralise le contrat de navigation (postMessage) pour pouvoir
 *   remplacer le legacy module par module sans disperser les chaînes magiques.
 */

/** Type de message `postMessage` reçu par `dashboard.js` (listener dédié). */
export const LEGACY_HUB_NAV_MESSAGE_TYPE = 'FINAXIS_NAV';

/**
 * @param {{ current: HTMLIFrameElement | null } | HTMLIFrameElement | null} iframe
 * @param {string} view - id de vue canonique (ex. `export`, `maSocieteModules`)
 */
export function postFinaxisNavToLegacyIframe(iframe, view) {
  const el = iframe && typeof iframe === 'object' && 'current' in iframe ? iframe.current : iframe;
  if (!el?.contentWindow) return;
  const payload = { type: LEGACY_HUB_NAV_MESSAGE_TYPE, view: String(view || '').trim() };
  try {
    el.contentWindow.postMessage(payload, '*');
  } catch (_) {}
}
