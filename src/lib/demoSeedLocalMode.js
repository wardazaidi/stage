/**
 * Pendant un seed démo : stockage local uniquement (pas de sync POST /api/storage).
 */
import { closeFinaxisApiCircuit, openFinaxisApiCircuit } from './finaxisApiCircuit';

const DEMO_SEED_CIRCUIT_MS = 5 * 60 * 1000;

export function beginDemoSeedLocalMode() {
  if (typeof window === 'undefined') return;
  window.__FINAXIS_DEMO_SEED_IN_PROGRESS__ = true;
  window.__FINAXIS_API_SYNC_PENDING__ = true;
  openFinaxisApiCircuit(DEMO_SEED_CIRCUIT_MS);
}

export function endDemoSeedLocalMode() {
  if (typeof window === 'undefined') return;
  window.__FINAXIS_DEMO_SEED_IN_PROGRESS__ = false;
  window.__FINAXIS_API_SYNC_PENDING__ = false;
  closeFinaxisApiCircuit();
}

if (typeof window !== 'undefined') {
  window.__finaxisBeginDemoSeedLocalMode = beginDemoSeedLocalMode;
  window.__finaxisEndDemoSeedLocalMode = endDemoSeedLocalMode;
}
