import { describe, it, expect } from 'vitest';
import {
  normalizeDashboardViewId,
  isKnownDashboardModule,
  isDashboardModuleNative,
  DEFAULT_VIEW,
  VIEW_PATH_ALIASES,
} from '../src/config/viewRegistry.js';

describe('normalizeDashboardViewId', () => {
  it('chaîne vide ou invalide → DEFAULT_VIEW', () => {
    expect(normalizeDashboardViewId('')).toBe(DEFAULT_VIEW);
    expect(normalizeDashboardViewId(null)).toBe(DEFAULT_VIEW);
    expect(normalizeDashboardViewId(undefined)).toBe(DEFAULT_VIEW);
    expect(normalizeDashboardViewId('   ')).toBe(DEFAULT_VIEW);
  });

  it('id natif connu reste inchangé', () => {
    expect(normalizeDashboardViewId('juridique')).toBe('juridique');
    expect(normalizeDashboardViewId('notifications')).toBe('notifications');
  });

  it('applique VIEW_PATH_ALIASES', () => {
    for (const [alias, target] of Object.entries(VIEW_PATH_ALIASES)) {
      expect(normalizeDashboardViewId(alias)).toBe(target);
    }
  });

  it('slug inconnu → DEFAULT_VIEW', () => {
    expect(normalizeDashboardViewId('vueInexistante999')).toBe(DEFAULT_VIEW);
  });
});

describe('isKnownDashboardModule', () => {
  it('accepte un module natif et un alias', () => {
    expect(isKnownDashboardModule('fiscal')).toBe(true);
    expect(isKnownDashboardModule('maSociete')).toBe(true);
  });

  it('refuse inconnu', () => {
    expect(isKnownDashboardModule('nope')).toBe(false);
    expect(isKnownDashboardModule('')).toBe(false);
  });
});

describe('isDashboardModuleNative', () => {
  it('juridique est natif (pas iframe legacy)', () => {
    expect(isDashboardModuleNative('juridique')).toBe(true);
  });

  it('profile est dans NATIVE mais iframe legacy → pas « natif UI »', () => {
    expect(isDashboardModuleNative('profile')).toBe(false);
  });
});
