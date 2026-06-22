import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../src/lib/finaxisApiCircuit.js', () => ({
  isFinaxisApiCircuitOpen: () => true,
  isLikelyUnreachableApiError: () => false,
  registerFinaxisCircuitFailure: vi.fn(),
  registerFinaxisCircuitSuccess: vi.fn(),
  closeFinaxisApiCircuit: vi.fn(),
  openFinaxisApiCircuit: vi.fn(),
}));

import { syncFinaxisApiStorage } from '../src/lib/apiDataLoader.js';
import * as finaxisEvents from '../src/lib/finaxisEvents.js';

describe('syncFinaxisApiStorage (circuit ouvert)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('émet apiCacheReady source circuit-open et n’appelle pas fetch', async () => {
    const dispatchSpy = vi.spyOn(finaxisEvents, 'dispatchFinaxisApiCacheReady').mockImplementation(() => {});
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('fetch interdit'));

    await syncFinaxisApiStorage('http://127.0.0.1:9');

    expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ source: 'circuit-open' }));
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
