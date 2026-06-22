import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../src/lib/storageKeys.js', () => ({
  setSocieteSession: vi.fn(),
  clearSocieteSession: vi.fn(),
  updateAdminSocieteCourante: vi.fn(),
  getAdminAccounts: vi.fn(),
}));

import {
  setSocieteSession,
  clearSocieteSession,
  updateAdminSocieteCourante,
  getAdminAccounts,
} from '../src/lib/storageKeys.js';
import {
  findSocieteFromSession,
  hubConnexion,
  hubDeconnexion,
  hubSwitch,
  flushESB,
} from '../src/lib/hubManager.js';

describe('hubManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.window.EspaceSessionBus = {
      connexion: vi.fn(),
      deconnexion: vi.fn(),
      accumulateCumul: vi.fn(),
      sessionStart: vi.fn(),
      flush: vi.fn(),
    };
  });

  afterEach(() => {
    delete globalThis.window.EspaceSessionBus;
  });

  describe('findSocieteFromSession', () => {
    it('retourne null si admin ou code manquant', () => {
      getAdminAccounts.mockReturnValue({ administrateurs: [] });
      expect(findSocieteFromSession('a1', 'SOC')).toBeNull();
      expect(findSocieteFromSession('', 'SOC')).toBeNull();
      expect(findSocieteFromSession('a1', '')).toBeNull();
    });

    it('trouve la société par codeInterne', () => {
      getAdminAccounts.mockReturnValue({
        administrateurs: [
          {
            id: 'admin1',
            societes: [{ codeInterne: 'ABC', raisonSociale: 'Test SARL' }],
          },
        ],
      });
      const s = findSocieteFromSession('admin1', 'ABC');
      expect(s?.codeInterne).toBe('ABC');
      expect(s?.raisonSociale).toBe('Test SARL');
    });

    it('accepte code_interne alternatif', () => {
      getAdminAccounts.mockReturnValue({
        administrateurs: [
          {
            id: 'admin1',
            societes: [{ code_interne: 'XYZ' }],
          },
        ],
      });
      expect(findSocieteFromSession('admin1', 'XYZ')?.code_interne).toBe('XYZ');
    });
  });

  describe('hubConnexion / hubDeconnexion / hubSwitch', () => {
    it('hubConnexion : session + admin + ESB + flush', () => {
      hubConnexion('adm', { codeInterne: 'S1', raisonSociale: 'ACME' });
      expect(setSocieteSession).toHaveBeenCalledWith('S1');
      expect(updateAdminSocieteCourante).toHaveBeenCalledWith('adm', 'S1');
      expect(window.EspaceSessionBus.connexion).toHaveBeenCalledWith('S1', { raisonSociale: 'ACME' });
      expect(window.EspaceSessionBus.flush).toHaveBeenCalled();
    });

    it('hubDeconnexion : ESB + clear + admin null', () => {
      hubDeconnexion('adm', { codeInterne: 'S1' });
      expect(window.EspaceSessionBus.deconnexion).toHaveBeenCalled();
      expect(clearSocieteSession).toHaveBeenCalled();
      expect(updateAdminSocieteCourante).toHaveBeenCalledWith('adm', null);
    });

    it('hubSwitch : déconnexion ancienne puis connexion nouvelle', () => {
      hubSwitch('adm', { codeInterne: 'A' }, { codeInterne: 'B', raisonSociale: 'B SA' });
      expect(window.EspaceSessionBus.deconnexion).toHaveBeenCalledWith('A', expect.any(Object));
      expect(setSocieteSession).toHaveBeenCalledWith('B');
    });

    it('flushESB n’explose pas si ESB absent', () => {
      delete globalThis.window.EspaceSessionBus;
      expect(() => flushESB()).not.toThrow();
    });
  });
});
