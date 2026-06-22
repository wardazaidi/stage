/**
 * Durées cumulées de connexion HUB — aligné sur EspaceSessionBus (esb_cumul / esb_sess).
 * Utilisé par la vue Statistiques ; préfère l’API JS si disponible (session en cours incluse).
 */

function safeNum(v) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/**
 * @param {string} code — code interne société ou `__HUB__` pour le temps sans dossier ouvert
 */
export function readEsbCumulMsFromLocalStorage(code) {
  const c = String(code || '').trim() || '__HUB__';
  try {
    const raw = localStorage.getItem('esb_cumul');
    const obj = raw ? JSON.parse(raw) : {};
    let base = safeNum(obj[c]);
    const sessRaw = localStorage.getItem('esb_sess');
    const sess = sessRaw ? JSON.parse(sessRaw) : {};
    const startIso = sess[c];
    if (startIso) {
      const t = Date.parse(startIso);
      if (!Number.isNaN(t)) {
        const live = Date.now() - t;
        if (live > 0) base += live;
      }
    }
    return base;
  } catch {
    return 0;
  }
}

/**
 * @param {string} code
 * @returns {number} millisecondes cumulées (session active incluse si ESB chargé)
 */
export function getEsbCumulMilliseconds(code) {
  const c = String(code || '').trim() || '__HUB__';
  try {
    if (typeof window !== 'undefined' && typeof window.EspaceSessionBus?.getCumulMs === 'function') {
      return safeNum(window.EspaceSessionBus.getCumulMs(c));
    }
  } catch {
    /* ignore */
  }
  return readEsbCumulMsFromLocalStorage(c);
}

/**
 * Temps écoulé depuis le début de la session **ouverte** (segment courant), sans le cumul déjà persisté.
 * Préfère EspaceSessionBus (mémoire) ; repli sur `esb_sess` en localStorage.
 */
export function getEsbLiveSegmentMs(code) {
  const c = String(code || '').trim() || '__HUB__';
  try {
    if (typeof window !== 'undefined' && typeof window.EspaceSessionBus?.getLiveSegmentMs === 'function') {
      return safeNum(window.EspaceSessionBus.getLiveSegmentMs(c));
    }
  } catch {
    /* ignore */
  }
  try {
    const sessRaw = localStorage.getItem('esb_sess');
    const sess = sessRaw ? JSON.parse(sessRaw) : {};
    const startIso = sess[c];
    if (!startIso) return 0;
    const t = Date.parse(startIso);
    if (Number.isNaN(t)) return 0;
    return Math.max(0, Date.now() - t);
  } catch {
    return 0;
  }
}

/** Chrono type HH:MM:SS (heures non plafonnées). */
export function formatElapsedClock(ms) {
  const totalSec = Math.max(0, Math.floor(safeNum(ms) / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const p2 = (n) => String(n).padStart(2, '0');
  return `${h}:${p2(m)}:${p2(s)}`;
}

/** Affichage lisible (fr) pour les durées de connexion. */
export function formatDurationMsFr(ms) {
  const n = Math.max(0, Math.floor(safeNum(ms)));
  if (n < 60_000) {
    const s = Math.max(1, Math.round(n / 1000));
    return `${s} s`;
  }
  const min = Math.floor(n / 60_000);
  if (min < 120) {
    const sec = Math.floor((n % 60_000) / 1000);
    return sec > 0 ? `${min} min ${sec} s` : `${min} min`;
  }
  const h = Math.floor(min / 60);
  const m = min % 60;
  if (h < 48) return m > 0 ? `${h} h ${m} min` : `${h} h`;
  const d = Math.floor(h / 24);
  const rh = h % 24;
  return rh > 0 ? `${d} j ${rh} h` : `${d} j`;
}

/**
 * @param {object[]} societes — enregistrements société du compte
 * @param {(s: object) => string} readSocCode
 */
export function buildHubSessionDurationModel(societes, readSocCode) {
  const rows = [];
  for (const soc of societes || []) {
    if (!soc || typeof soc !== 'object') continue;
    const code = readSocCode(soc);
    if (!code) continue;
    const cumulMs = getEsbCumulMilliseconds(code);
    rows.push({ codeInterne: code, cumulMs });
  }
  rows.sort((a, b) => b.cumulMs - a.cumulMs);
  const hubMs = getEsbCumulMilliseconds('__HUB__');
  const societesTotalMs = rows.reduce((s, r) => s + r.cumulMs, 0);
  return {
    hubMs,
    societesRows: rows,
    societesTotalMs,
    grandTotalMs: societesTotalMs + hubMs,
  };
}
