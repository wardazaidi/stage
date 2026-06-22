/**
 * Valeur affichée dans le header HUB (raison sociale, ex. « FZN CONSEILS »).
 * Mise à jour centralement depuis AuthProvider (`applyAndBroadcastHubHeader`).
 */

/** Payload aligné sur `DashboardLayout` / legacy `#headerSocieteNom`. */
function buildLegacyIframeHeaderPayload(societe) {
  if (!societe) {
    return {
      type: 'FINAXIS_HUB_HEADER_SOCIETE',
      raisonSociale: null,
      codeInterne: null,
      formeJuridique: null,
    };
  }
  const raisonSociale = String(
    societe.raisonSociale ?? societe.raison_sociale ?? ''
  ).trim() || null;
  const codeInterne = String(
    societe.codeInterne
      ?? societe.code_interne
      ?? societe.societeCodeInterne
      ?? societe.societe_code_interne
      ?? ''
  ).trim() || null;
  const formeJuridique = String(
    societe.formeJuridique ?? societe.forme_juridique ?? ''
  ).trim() || null;
  return {
    type: 'FINAXIS_HUB_HEADER_SOCIETE',
    raisonSociale,
    codeInterne,
    formeJuridique,
  };
}

/**
 * Envoie la raison sociale (et méta) au dashboard legacy dans l’iframe HUB.
 */
export function broadcastHubSocieteToLegacyIframe(societe) {
  if (typeof document === 'undefined') return;
  try {
    const iframe = document.querySelector('iframe[title="Tableau de bord"]');
    const payload = buildLegacyIframeHeaderPayload(societe || null);
    if (iframe?.contentWindow) {
      iframe.contentWindow.postMessage(payload, '*');
    }
  } catch (_) {}
}

/**
 * Fenêtre globale + attribut DOM + iframe legacy — une seule source d’appel après changement de société HUB.
 */
export function applyAndBroadcastHubHeader(societe) {
  applyFinaxisHubHeaderSocieteFromReact(societe);
  broadcastHubSocieteToLegacyIframe(societe);
}

export function getFinaxisHubHeaderRaisonSociale() {
  try {
    return String(window.__FINAXIS_HEADER_RAISON_SOCIALE__ ?? '').trim();
  } catch {
    return '';
  }
}

/** Objet léger { raisonSociale, codeInterne, formeJuridique, secteurActivite } ou absent. */
export function getFinaxisHubHeaderSocieteSnapshot() {
  try {
    const x = window.__FINAXIS_HEADER_SOCIETE__;
    if (!x || typeof x !== 'object') return null;
    return {
      raisonSociale: String(x.raisonSociale || '').trim(),
      codeInterne: String(x.codeInterne || '').trim(),
      formeJuridique: String(x.formeJuridique || '').trim(),
      secteurActivite: String(x.secteurActivite || '').trim(),
    };
  } catch {
    return null;
  }
}

/**
 * Aligne window + attribut data-finaxis-hub-raison-sociale sur document.documentElement.
 * @param {object|null|undefined} societe - currentSociete React ou null si déconnecté
 */
export function applyFinaxisHubHeaderSocieteFromReact(societe) {
  if (typeof window === 'undefined') return;
  if (!societe) {
    try {
      delete window.__FINAXIS_HEADER_SOCIETE__;
      window.__FINAXIS_HEADER_RAISON_SOCIALE__ = '';
    } catch (_) {}
    try {
      document.documentElement.removeAttribute('data-finaxis-hub-raison-sociale');
    } catch (_) {}
    return;
  }
  const raisonSociale = String(
    societe.raisonSociale ?? societe.raison_sociale ?? ''
  ).trim();
  const codeInterne = String(
    societe.codeInterne
      ?? societe.code_interne
      ?? societe.societeCodeInterne
      ?? societe.societe_code_interne
      ?? ''
  ).trim();
  const formeJuridique = String(
    societe.formeJuridique ?? societe.forme_juridique ?? ''
  ).trim();
  const secteurActivite = String(
    societe.secteurActivite ?? societe.secteur_activite ?? ''
  ).trim();
  try {
    window.__FINAXIS_HEADER_RAISON_SOCIALE__ = raisonSociale;
    window.__FINAXIS_HEADER_SOCIETE__ = {
      raisonSociale,
      codeInterne,
      formeJuridique,
      secteurActivite,
    };
  } catch (_) {}
  try {
    if (raisonSociale) {
      document.documentElement.setAttribute('data-finaxis-hub-raison-sociale', raisonSociale);
    } else {
      document.documentElement.removeAttribute('data-finaxis-hub-raison-sociale');
    }
  } catch (_) {}
}
