import { describe, it, expect, beforeEach } from 'vitest';
import { authenticate } from '../src/lib/storageKeys.js';

describe('authenticate (chemins critiques)', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('refuse email ou mot de passe manquant', () => {
    expect(authenticate('', 'x')).toMatchObject({ success: false, error: 'Email et mot de passe requis' });
    expect(authenticate('a@b.com', '')).toMatchObject({ success: false, error: 'Email et mot de passe requis' });
  });

  it('refuse email trop court', () => {
    expect(authenticate('a@b', 'secret')).toMatchObject({ success: false, error: 'Email invalide' });
  });

  it('refuse mauvais mot de passe (super-admin par défaut créé à la volée)', () => {
    const r = authenticate('superadmin@demba.com', 'mauvais');
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/Identifiants incorrects/i);
  });

  it('accepte le super-admin par défaut avec le bon mot de passe', () => {
    const r = authenticate('superadmin@demba.com', 'SuperAdmin2024!');
    expect(r.success).toBe(true);
    expect(r.user?.type).toBe('administrateur');
    expect(r.user?.role).toBe('super-admin');
  });
});
