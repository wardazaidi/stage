import { describe, it, expect } from 'vitest';
import {
  VIEW_CONFIG,
  NATIVE_ROUTE_VIEWS,
  VIEW_PATH_ALIASES,
  normalizeDashboardViewId,
} from '../src/config/viewRegistry.js';
import {
  extractDashboardConstKeys,
  extractViewRouterRegistryKeys,
} from './parseDashboardViewMaps.js';

describe('Alignement registres vues (VIEW_CONFIG ↔ Dashboard ↔ NATIVE_ROUTE_VIEWS ↔ view-router)', () => {
  const staticKeys = new Set(extractDashboardConstKeys('STATIC_VIEWS'));
  const lazyKeys = new Set(extractDashboardConstKeys('LAZY_VIEWS'));
  const dashboardReactKeys = new Set([...staticKeys, ...lazyKeys]);
  const viewRouterKeys = extractViewRouterRegistryKeys();

  it('chaque id NATIVE_ROUTE_VIEWS a un rendu React dans STATIC_VIEWS ou LAZY_VIEWS', () => {
    const missing = NATIVE_ROUTE_VIEWS.filter((id) => !dashboardReactKeys.has(id));
    expect(
      missing,
      `Manquants dans Dashboard.jsx (STATIC ∪ LAZY) : ${missing.join(', ')}`
    ).toEqual([]);
  });

  it('chaque clé LAZY / STATIC existe dans VIEW_CONFIG', () => {
    const viewIds = new Set(Object.keys(VIEW_CONFIG));
    const orphans = [...dashboardReactKeys].filter((k) => !viewIds.has(k));
    expect(
      orphans,
      `Clés Dashboard absentes de VIEW_CONFIG : ${orphans.join(', ')}`
    ).toEqual([]);
  });

  it('VIEW_CONFIG : path canonique aligné sur la clé et reconnu par normalizeDashboardViewId', () => {
    for (const [id, cfg] of Object.entries(VIEW_CONFIG)) {
      const p = cfg?.path;
      expect(p, `VIEW_CONFIG[${id}].path manquant`).toBeTruthy();
      expect(String(p), `VIEW_CONFIG[${id}].path doit égaler l’id pour les routes /dashboard/:id`).toBe(id);
      expect(normalizeDashboardViewId(p)).toBe(id);
    }
  });

  it('alias VIEW_PATH_ALIASES → cible présente dans VIEW_CONFIG', () => {
    for (const [alias, target] of Object.entries(VIEW_PATH_ALIASES)) {
      expect(VIEW_CONFIG[target], `Alias ${alias} → ${target} : cible absente`).toBeTruthy();
      expect(normalizeDashboardViewId(alias)).toBe(target);
    }
  });

  it('vues iframe legacy (legacyIframe) : entrée view-router pour init legacy', () => {
    const legacyIframeIds = Object.keys(VIEW_CONFIG).filter((id) => VIEW_CONFIG[id]?.legacyIframe === true);
    expect(legacyIframeIds.length, 'au moins le profil attendu en hybrid iframe').toBeGreaterThan(0);
    const missingRouter = legacyIframeIds.filter((id) => !viewRouterKeys.has(id));
    expect(
      missingRouter,
      `legacyIframe sans entrée VIEW_REGISTRY : ${missingRouter.join(', ')}`
    ).toEqual([]);
  });

  it('NATIVE_ROUTE_VIEWS déclarées « shell React » couvrent bien VIEW_CONFIG (aucune vue orpheline)', () => {
    const nativeSet = new Set(NATIVE_ROUTE_VIEWS);
    const orphans = Object.keys(VIEW_CONFIG).filter((id) => !nativeSet.has(id));
    expect(
      orphans,
      `VIEW_CONFIG sans NATIVE_ROUTE_VIEWS : ${orphans.join(', ')}`
    ).toEqual([]);
  });
});
