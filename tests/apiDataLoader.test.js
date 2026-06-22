import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as storageKeys from '../src/lib/storageKeys.js';
import {
  FINAXIS_API_SNAPSHOT_KEY,
  readSnapshotIntoCache,
  clearFinaxisApiSnapshot,
} from '../src/lib/apiDataLoader.js';
import { FINAXIS_EVENT } from '../src/lib/finaxisEvents.js';

describe('apiDataLoader — snapshot session', () => {
  beforeEach(() => {
    window.__FINAXIS_API_CACHE__ = {};
    sessionStorage.clear();
  });

  afterEach(() => {
    delete window.__FINAXIS_API_CACHE__;
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('readSnapshotIntoCache retourne false si aucune entrée', () => {
    expect(readSnapshotIntoCache()).toBe(false);
  });

  it('clearFinaxisApiSnapshot supprime la clé sessionStorage', () => {
    sessionStorage.setItem(FINAXIS_API_SNAPSHOT_KEY, '{}');
    clearFinaxisApiSnapshot();
    expect(sessionStorage.getItem(FINAXIS_API_SNAPSHOT_KEY)).toBeNull();
  });

  it('readSnapshotIntoCache hydrate __FINAXIS_API_CACHE__ si userId = session', () => {
    vi.spyOn(storageKeys, 'getSession').mockReturnValue({
      id: 'user-42',
      type: 'administrateur',
    });
    sessionStorage.setItem(
      FINAXIS_API_SNAPSHOT_KEY,
      JSON.stringify({
        userId: 'user-42',
        ts: Date.now(),
        payload: { foo: 'bar', adminAccounts: { x: 1 } },
      })
    );
    expect(readSnapshotIntoCache()).toBe(true);
    expect(window.__FINAXIS_API_CACHE__.foo).toBe('bar');
  });
});

describe('FINAXIS_EVENT (contrat badge / layout)', () => {
  it('DATA_SAVED aligné sur la chaîne historique', () => {
    expect(FINAXIS_EVENT.DATA_SAVED).toBe('finaxis:dataSaved');
  });
});
