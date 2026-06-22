import { describe, expect, it } from 'vitest';
import { formatNoticeVersionLabel, getModuleNoticeRelease } from '../src/lib/productRelease.js';

describe('moduleNoticeVersions', () => {
  it('retourne la version spécifique du module', () => {
    const r = getModuleNoticeRelease('juridique');
    expect(r.version).toBe('25.01');
    expect(r.date).toBe('Mai 2026');
  });

  it('gestion commerciale a une notice dédiée au jalon ventes / GED', () => {
    const r = getModuleNoticeRelease('gestionCommerciale');
    expect(r.version).toBe('25.08');
    expect(r.version).not.toBe('25.01');
  });

  it('GED documents en v25.08 (objet e-mail)', () => {
    const r = getModuleNoticeRelease('documents');
    expect(r.version).toBe('25.08');
  });

  it('messagerie (notifications fusionnées) en v25.09', () => {
    const r = getModuleNoticeRelease('messagerie');
    expect(r.version).toBe('25.09');
  });

  it('comptabilité générale en v25.14 (immobilisations PCG, plan par année)', () => {
    const r = getModuleNoticeRelease('comptabiliteGenerale');
    expect(r.version).toBe('25.14');
  });

  it('alias notifications → messagerie pour la notice', () => {
    const r = getModuleNoticeRelease('notifications');
    expect(r.version).toBe('25.09');
  });

  it('formate le libellé notice', () => {
    expect(formatNoticeVersionLabel({ version: '25.01', date: 'Mai 2026' })).toBe('v25.01 · Mai 2026');
  });
});
