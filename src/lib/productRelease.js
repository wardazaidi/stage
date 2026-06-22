/**
 * Versions produit globales (aboutChangelog) et par module (moduleNoticeVersions).
 * La notice d’un module n’affiche une nouvelle version que si son entrée est mise à jour.
 */
import aboutReleases from '../data/aboutChangelog.json';
import moduleNoticeVersions from '../data/moduleNoticeVersions.json';
import { APP_VERSION } from '../config/appBrand';
import { normalizeDashboardViewId } from '../config/viewRegistry';

function normalizeRelease(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const version = String(entry.version || '').trim();
  if (!version || version.startsWith('_')) return null;
  return {
    version,
    date: String(entry.date || '').trim(),
    status: String(entry.status || '').trim(),
  };
}

export function getCurrentProductRelease() {
  const list = Array.isArray(aboutReleases) ? aboutReleases : [];
  const current = normalizeRelease(list[0]);
  if (current) return { ...current, status: current.status || String(list[0]?.status || '').trim() };
  return {
    version: String(APP_VERSION || '').trim() || '—',
    date: '',
    status: '',
  };
}

/**
 * Version documentée pour la notice d’un module (indépendante du bandeau HUB).
 * Ne change que lorsque l’entrée correspondante est modifiée dans moduleNoticeVersions.json.
 */
export function getModuleNoticeRelease(viewId) {
  const canonical = normalizeDashboardViewId(viewId);
  const map = moduleNoticeVersions && typeof moduleNoticeVersions === 'object' ? moduleNoticeVersions : {};
  const specific = normalizeRelease(map[canonical]);
  if (specific) return specific;
  const fallback = normalizeRelease(map._default);
  if (fallback) return fallback;
  return getCurrentProductRelease();
}

/** Libellé court : « v25.01 · Mai 2026 » */
export function formatNoticeVersionLabel(release) {
  if (!release) return '';
  const v = release.version || APP_VERSION;
  const d = release.date;
  if (v && d) return `v${v} · ${d}`;
  if (v) return `v${v}`;
  return '';
}
