/**
 * Circuit « API FINAXIS injoignable » — implémentation unique ; exposé aussi sur
 * `window.FinaxisApiCircuit` depuis `src/main.jsx` pour l’iframe legacy (`dashboard.html`).
 */
export const FINAXIS_API_CIRCUIT_LS_KEY = '__finaxis_api_circuit_until__';

const DEFAULT_COOLDOWN_MS = 90_000;

export function isLikelyUnreachableApiError(err) {
  if (!err) return false;
  const name = err.name || '';
  const msg = String(err.message || err);
  if (name === 'AbortError') return true;
  if (name === 'TypeError' && /failed to fetch|fetch/i.test(msg)) return true;
  return /NetworkError|Failed to fetch|ECONNREFUSED|Network request failed|load failed|aborted/i.test(msg);
}

export function isFinaxisApiCircuitOpen() {
  try {
    const raw = localStorage.getItem(FINAXIS_API_CIRCUIT_LS_KEY);
    if (!raw) return false;
    const until = parseInt(raw, 10);
    if (!Number.isFinite(until)) {
      localStorage.removeItem(FINAXIS_API_CIRCUIT_LS_KEY);
      return false;
    }
    if (Date.now() >= until) {
      localStorage.removeItem(FINAXIS_API_CIRCUIT_LS_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function openFinaxisApiCircuit(ms = DEFAULT_COOLDOWN_MS) {
  try {
    const until = Date.now() + ms;
    const cur = parseInt(localStorage.getItem(FINAXIS_API_CIRCUIT_LS_KEY) || '0', 10);
    const keep = Number.isFinite(cur) ? Math.max(until, cur) : until;
    localStorage.setItem(FINAXIS_API_CIRCUIT_LS_KEY, String(keep));
  } catch (_) {}
}

export function closeFinaxisApiCircuit() {
  try {
    localStorage.removeItem(FINAXIS_API_CIRCUIT_LS_KEY);
  } catch (_) {}
}

export function registerFinaxisCircuitFailure(err) {
  if (isLikelyUnreachableApiError(err)) openFinaxisApiCircuit();
}

export function registerFinaxisCircuitSuccess() {
  closeFinaxisApiCircuit();
}
