/**
 * Vue « Modules » — catalogue par familles : filtres, métriques et cartes actionnables.
 */
import { useCallback, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  groupViewModulesByCategory,
  listViewModulesSorted,
  getDashboardModuleHref,
  getDashboardModuleDescription,
  getDashboardModuleNotice,
  isDashboardModuleNative,
  VIEW_MODULE_CATEGORY_LABELS,
} from '../config/viewRegistry';
import { APP_VERSION } from '../config/appBrand';
import { formatNoticeVersionLabel, getModuleNoticeRelease } from '../lib/productRelease';
import { useAuth } from '../contexts/useAuth';
import { filterDashboardModulesForLiensSiretAccess } from '../lib/adminAccountsHub';
import { toast } from '../lib/toastService';
import { NV, headerIconGradient, btnPrimaryGradient } from '../theme/nativeViewStyles';

const chipBase = {
  padding: '9px 16px',
  borderRadius: 999,
  fontWeight: 700,
  fontSize: 12,
  cursor: 'pointer',
  border: '1px solid rgba(15, 23, 42, 0.14)',
  background: '#fff',
  color: '#475569',
};

const S = {
  heroWrap: {
    borderRadius: 'var(--nv-radius-lg)',
    overflow: 'hidden',
    marginBottom: 22,
    border: '1px solid rgba(13, 148, 136, 0.22)',
    boxShadow: '0 14px 44px -18px rgba(13, 148, 136, 0.35)',
  },
  heroBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 20,
    padding: '22px 26px',
    background: 'linear-gradient(125deg, #0f766e 0%, #0d9488 42%, #0ea5e9 100%)',
    color: '#fff',
  },
  heroLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: 18,
    flex: '1 1 260px',
    minWidth: 0,
  },
  heroIconBox: {
    ...headerIconGradient('#ecfdf5', '#99f6e4'),
    color: '#0f766e',
    border: '1px solid rgba(255,255,255,0.65)',
  },
  heroTitle: {
    margin: 0,
    fontSize: 24,
    fontWeight: 800,
    letterSpacing: '-0.03em',
    lineHeight: 1.15,
  },
  heroSub: {
    margin: '8px 0 0',
    fontSize: 13,
    opacity: 0.94,
    lineHeight: 1.55,
    maxWidth: 620,
  },
  statsRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  statPill: {
    padding: '8px 14px',
    borderRadius: 12,
    fontSize: 12,
    fontWeight: 700,
    background: 'rgba(255,255,255,0.18)',
    border: '1px solid rgba(255,255,255,0.28)',
    whiteSpace: 'nowrap',
  },
  toolbar: {
    ...NV.card,
    marginBottom: 18,
    padding: '18px 22px',
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
  },
  toolbarRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 12,
    alignItems: 'center',
  },
  chipRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  searchRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'stretch',
    width: '100%',
  },
  searchInput: {
    ...NV.input,
    flex: '1 1 220px',
    minWidth: 0,
    maxWidth: '100%',
  },
  clearBtn: {
    padding: '11px 16px',
    borderRadius: 12,
    fontWeight: 700,
    fontSize: 13,
    cursor: 'pointer',
    border: '1px solid rgba(15, 23, 42, 0.12)',
    background: '#f8fafc',
    color: '#475569',
  },
  section: {
    marginBottom: 32,
  },
  sectionHead: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  sectionTitle: {
    margin: 0,
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: 'var(--nv-field-title, #1d4ed8)',
  },
  sectionBadge: {
    fontSize: 11,
    fontWeight: 800,
    padding: '4px 10px',
    borderRadius: 999,
    background: 'rgba(13, 148, 136, 0.12)',
    border: '1px solid rgba(13, 148, 136, 0.28)',
    color: '#0f766e',
  },
  sectionRule: {
    flex: '1 1 120px',
    height: 2,
    borderRadius: 99,
    background: 'linear-gradient(90deg, rgba(13,148,136,.35), transparent)',
    minWidth: 48,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 300px), 1fr))',
    gap: 16,
  },
  card: {
    ...NV.card,
    marginBottom: 0,
    padding: '20px 22px',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    minHeight: 0,
  },
  cardTitle: {
    margin: 0,
    fontSize: 17,
    fontWeight: 800,
    color: '#0f172a',
    lineHeight: 1.25,
    display: 'flex',
    alignItems: 'flex-start',
    gap: 10,
  },
  meta: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  tag: {
    fontSize: 11,
    fontWeight: 700,
    borderRadius: 999,
    padding: '3px 10px',
    background: 'rgba(15,23,42,.06)',
    border: '1px solid rgba(15,23,42,.12)',
    color: '#334155',
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
  },
  tagNative: {
    fontSize: 11,
    fontWeight: 700,
    borderRadius: 999,
    padding: '3px 10px',
    background: 'linear-gradient(135deg, rgba(13,148,136,.14), rgba(14,165,233,.12))',
    border: '1px solid rgba(13,148,136,.35)',
    color: '#0f766e',
  },
  desc: {
    margin: 0,
    color: '#334155',
    lineHeight: 1.58,
    fontSize: 13,
  },
  noticeFiche: {
    margin: 0,
    padding: '12px 14px',
    borderRadius: 12,
    background: 'linear-gradient(180deg, rgba(241, 245, 249, 0.9) 0%, rgba(248, 250, 252, 0.65) 100%)',
    border: '1px solid rgba(15, 23, 42, 0.08)',
    flex: 1,
    minHeight: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  noticeFicheHead: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  noticeFicheLabel: {
    fontSize: 10,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.07em',
    color: '#64748b',
  },
  noticeFicheVersion: {
    fontSize: 11,
    fontWeight: 700,
    color: '#0f766e',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
  },
  noticeFicheText: {
    margin: 0,
    fontSize: 12,
    lineHeight: 1.55,
    color: '#475569',
    maxHeight: 120,
    overflowY: 'auto',
  },
  cardActions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    alignItems: 'center',
    marginTop: 4,
    paddingTop: 12,
    borderTop: '1px solid rgba(15, 23, 42, 0.06)',
  },
  copyBtn: {
    padding: '10px 14px',
    borderRadius: 12,
    fontWeight: 700,
    fontSize: 12,
    cursor: 'pointer',
    border: '1px solid rgba(15, 23, 42, 0.12)',
    background: '#fff',
    color: '#475569',
  },
  openBtn: {
    ...btnPrimaryGradient('#0d9488', '#0891b2'),
    textDecoration: 'none',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '11px 18px',
    borderRadius: 12,
    fontSize: 13,
    fontWeight: 700,
  },
  emptyBox: {
    ...NV.card,
    textAlign: 'center',
    padding: '36px 28px',
    maxWidth: 480,
    margin: '0 auto',
  },
};

function normalizeSearch(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function CatalogCard({ module }) {
  const desc =
    getDashboardModuleDescription(module.id, module)
    || `Parcourir les écrans « ${module.title} » dans le cadre du dossier courant.`;
  const native = isDashboardModuleNative(module.id);
  const href = getDashboardModuleHref(module.id);
  const notice = getDashboardModuleNotice(module.id, module);
  const moduleRelease = getModuleNoticeRelease(module.id);
  const versionLabel = formatNoticeVersionLabel(moduleRelease);
  const noticeTitle = versionLabel
    ? `${notice}\n\nNotice documentée : ${versionLabel} (dernière mise à jour de cette vue)`
    : notice;

  const copyLink = useCallback(() => {
    const path = typeof window !== 'undefined' ? `${window.location.origin}${href}` : href;
    if (!navigator.clipboard?.writeText) {
      toast.warn('Copie du lien non disponible sur ce navigateur.');
      return;
    }
    navigator.clipboard.writeText(path).then(
      () => toast.success('Lien du module copié.'),
      () => toast.warn('Impossible de copier dans le presse-papiers.'),
    );
  }, [href]);

  return (
    <article className="modules-catalog-card" style={S.card} title={noticeTitle}>
      <h3 style={S.cardTitle}>
        <span aria-hidden style={{ fontSize: 22, lineHeight: 1 }}>
          {module.icon}
        </span>
        <span style={{ minWidth: 0 }}>{module.title}</span>
      </h3>
      <div style={S.meta}>
        <span style={native ? S.tagNative : S.tag}>{native ? 'React natif' : 'Cadre dossier'}</span>
        <span style={S.tag} title="Segment d’URL">
          /{module.path}
        </span>
      </div>
      <p style={S.desc}>{desc}</p>
      <div style={S.noticeFiche} aria-label={`Notice du module ${module.title}`}>
        <div style={S.noticeFicheHead}>
          <span style={S.noticeFicheLabel}>Notice</span>
          {versionLabel ? (
            <span style={S.noticeFicheVersion} title="Dernière version ayant modifié la notice de ce module">
              {versionLabel}
            </span>
          ) : null}
        </div>
        <p style={S.noticeFicheText}>{notice}</p>
      </div>
      <div style={S.cardActions}>
        <Link to={href} style={S.openBtn}>
          Ouvrir →
        </Link>
        <button type="button" style={S.copyBtn} onClick={copyLink}>
          Copier le lien
        </button>
      </div>
    </article>
  );
}

export default function ModulesNoticesView() {
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [renduFilter, setRenduFilter] = useState('all');
  const catalogStats = useMemo(() => {
    const rows = filterDashboardModulesForLiensSiretAccess(listViewModulesSorted(), user);
    const native = rows.filter((r) => isDashboardModuleNative(r.id)).length;
    const families = groupViewModulesByCategory(rows).length;
    return { total: rows.length, native, legacy: rows.length - native, families };
  }, [user]);

  const grouped = useMemo(() => {
    const q = normalizeSearch(query);
    let rows = filterDashboardModulesForLiensSiretAccess(listViewModulesSorted(), user).map((row) => ({
      ...row,
      hay: normalizeSearch(
        `${row.title} ${row.path} ${row.id} ${getDashboardModuleNotice(row.id, row)} ${VIEW_MODULE_CATEGORY_LABELS[row.category] || ''} ${getDashboardModuleDescription(row.id, row)}`,
      ),
    }));
    if (renduFilter === 'native') rows = rows.filter((r) => isDashboardModuleNative(r.id));
    else if (renduFilter === 'legacy') rows = rows.filter((r) => !isDashboardModuleNative(r.id));
    const filtered = q ? rows.filter((r) => r.hay.includes(q)) : rows;
    return groupViewModulesByCategory(filtered);
  }, [query, renduFilter, user]);

  const matchedCount = useMemo(
    () => grouped.reduce((n, g) => n + g.modules.length, 0),
    [grouped],
  );

  const resetFilters = () => {
    setQuery('');
    setRenduFilter('all');
  };

  const filterActive = query.trim() !== '' || renduFilter !== 'all';

  return (
    <div className="native-view-modern modules-catalog-view" style={NV.page}>
      <div style={S.heroWrap}>
        <div style={S.heroBar}>
          <div style={S.heroLeft}>
            <div style={S.heroIconBox} aria-hidden>
              🧩
            </div>
            <div style={{ minWidth: 0 }}>
              <h2 style={S.heroTitle}>Tous les modules du dossier</h2>
              <p style={S.heroSub}>
                Panorama par famille : filtrez par moteur d’affichage, recherchez par mot-clé, ouvrez ou copiez le lien
                direct. Chaque module occupe la zone centrale du HUB sous l’en-tête et la navigation latérale. La famille
                Documents regroupe notamment Export, Import Excel et Imports en attente (vues React hub : modèles .xlsx,
                files d’attente, extractions).                 Dans les écrans de saisie, le vert indique un champ complété ou valide, le
                rouge un champ vide ou à compléter.                 La <strong>version affichée sur chaque notice</strong> est propre au module : elle ne change que lorsque
                la vue a été mise à jour (fichier <code style={{ fontSize: '0.92em' }}>moduleNoticeVersions.json</code>
                ). Le bandeau HUB reflète la version produit courante (<strong>v{APP_VERSION}</strong>). Jalons récents :{' '}
                <strong>GED</strong> hub documents (v25.08, objet e-mail), <strong>Messagerie</strong> (v25.09),{' '}
                <strong>notes de frais</strong> et <strong>indemnités km</strong> GED Achats (v25.03),{' '}
                <strong>gestion commerciale</strong> GED Ventes (v25.08), <strong>comptabilité</strong> (v25.07).
              </p>
            </div>
          </div>
          <div style={S.statsRow} aria-label="Indicateurs du catalogue">
            <span style={S.statPill}>{catalogStats.total} modules</span>
            <span style={S.statPill}>{catalogStats.native} React</span>
            <span style={S.statPill}>{catalogStats.legacy} dossier</span>
            <span style={S.statPill}>{catalogStats.families} familles</span>
            <Link to={getDashboardModuleHref('evolutionsRoadmap')} style={{ ...S.statPill, textDecoration: 'none', color: '#fff' }}>
              🗺️ Évolutions
            </Link>
          </div>
        </div>
      </div>

      <div style={S.toolbar}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12, alignItems: 'flex-end' }}>
          <label htmlFor="modules-catalog-search" style={{ ...NV.label, marginBottom: 0 }}>
            Recherche & filtres
          </label>
          {filterActive && (
            <button type="button" style={S.clearBtn} onClick={resetFilters}>
              Réinitialiser
            </button>
          )}
        </div>

        <div style={S.chipRow} role="group" aria-label="Filtrer par rendu">
          {[
            { id: 'all', label: 'Tous les modules' },
            { id: 'native', label: 'React natif' },
            { id: 'legacy', label: 'Cadre dossier' },
          ].map((c) => (
            <button
              key={c.id}
              type="button"
              className={`modules-catalog-chip${renduFilter === c.id ? ' modules-catalog-chip--active' : ''}`}
              style={chipBase}
              aria-pressed={renduFilter === c.id}
              onClick={() => setRenduFilter(c.id)}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div style={S.searchRow}>
          <input
            id="modules-catalog-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ex. fiscal, sauvegarde, workflow, exercice…"
            style={S.searchInput}
            autoComplete="off"
          />
          {query.trim() !== '' && (
            <button type="button" style={S.clearBtn} onClick={() => setQuery('')}>
              Effacer la recherche
            </button>
          )}
        </div>

        <p style={{ ...NV.hint, margin: 0 }}>
          {filterActive ? (
            <>
              <strong>{matchedCount}</strong> résultat{matchedCount > 1 ? 's' : ''} dans{' '}
              <strong>{grouped.length}</strong> famille{grouped.length > 1 ? 's' : ''}.
            </>
          ) : (
            <>
              Catalogue complet : <strong>{catalogStats.total}</strong> entrées,{' '}
              <strong>{catalogStats.families}</strong> familles — chaque carte affiche sa notice et{' '}
              <strong>sa</strong> version documentée (ex. Comptabilité v25.14, GED v25.08, Messagerie v25.09, produit v25.13).
            </>
          )}
        </p>
      </div>

      {grouped.length === 0 && (
        <div style={S.emptyBox}>
          <div style={{ fontSize: 40, marginBottom: 12 }} aria-hidden>
            🔎
          </div>
          <p style={{ margin: '0 0 8px', fontWeight: 800, fontSize: 17, color: '#0f172a' }}>Aucun résultat</p>
          <p style={{ ...NV.hint, margin: '0 0 18px', fontSize: 14 }}>
            Ajustez la recherche ou les filtres « React » / « Cadre dossier » pour élargir la liste.
          </p>
          <button type="button" style={{ ...S.openBtn, border: 'none', cursor: 'pointer' }} onClick={resetFilters}>
            Tout réafficher
          </button>
        </div>
      )}

      {grouped.map((group) => (
        <section key={group.category} style={S.section} aria-labelledby={`mod-grp-${group.category}`}>
          <div style={S.sectionHead}>
            <h3 id={`mod-grp-${group.category}`} style={S.sectionTitle}>
              {group.label}
            </h3>
            <span style={S.sectionBadge}>{group.modules.length}</span>
            <div style={S.sectionRule} aria-hidden />
          </div>
          <div style={S.grid}>
            {group.modules.map((module) => (
              <CatalogCard key={module.id} module={module} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
