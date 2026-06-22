/**
 * Point d’entrée du « shell » applicatif : pont legacy, constantes partagées.
 * Le contenu métier React reste dans `src/pages` et `src/components`.
 */

export {
  LEGACY_HUB_NAV_MESSAGE_TYPE,
  postFinaxisNavToLegacyIframe,
} from './legacyBridge.js';
