/**
 * Feuille de route — évolutions suggérées et à venir par module (NDF, IK, compta prioritaires).
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import roadmapData from '../data/evolutionsRoadmap.json';
import planningJuinJuillet from '../data/evolutionsPlanningJuinJuillet2026.json';
import { VIEW_CONFIG, VIEW_MODULE_CATEGORY_LABELS, getDashboardModuleHref } from '../config/viewRegistry';
import { APP_VERSION } from '../config/appBrand';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';

const PRIORITE_ORDER = { P0: 0, P1: 1, P2: 2, P3: 3 };
const PRIORITE_LABELS = {
  P0: 'Critique',
  P1: 'Important',
  P2: 'Amélioration',
  P3: 'À terme',
};
const PRIORITE_COLORS = {
  P0: { bg: '#fef2f2', border: '#fecaca', text: '#b91c1c' },
  P1: { bg: '#fff7ed', border: '#fed7aa', text: '#c2410c' },
  P2: { bg: '#eff6ff', border: '#bfdbfe', text: '#1d4ed8' },
  P3: { bg: '#f8fafc', border: '#e2e8f0', text: '#475569' },
};
const STATUT_LABELS = {
  manquant: 'À développer',
  partiel: 'Partiel',
  suggere: 'Suggestion UX',
  a_venir: 'Horizon',
  planifie: 'Planifié',
};
const STATUT_COLORS = {
  manquant: '#dc2626',
  partiel: '#d97706',
  suggere: '#2563eb',
  a_venir: '#64748b',
  planifie: '#0d9488',
};

const MOIS_LABELS = {
  '2026-06': 'Juin 2026',
  '2026-07': 'Juillet 2026',
};

function EvolutionCard({ e, moduleTitle, moduleIcon, moduleId }) {
  const pc = PRIORITE_COLORS[e.priorite] || PRIORITE_COLORS.P2;
  const cfg = moduleId ? VIEW_CONFIG[moduleId] : null;
  const title = moduleTitle || cfg?.title || moduleId || '';
  const icon = moduleIcon || cfg?.icon || '📌';
  return (
    <article
      style={{
        padding: '16px 18px',
        borderRadius: 12,
        border: `1px solid ${pc.border}`,
        background: pc.bg,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBottom: 8 }}>
        <span style={{ fontWeight: 800, fontSize: 14, color: '#0f172a', flex: '1 1 200px' }}>{e.titre}</span>
        {e.mois ? (
          <span style={{ fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6, background: '#e0e7ff', color: '#3730a3' }}>
            {MOIS_LABELS[e.mois] || e.mois}
          </span>
        ) : null}
        <span style={{ fontSize: 10, fontWeight: 800, padding: '3px 8px', borderRadius: 6, background: pc.border, color: pc.text }}>
          {e.priorite} — {PRIORITE_LABELS[e.priorite]}
        </span>
        <span style={{ fontSize: 10, fontWeight: 700, color: STATUT_COLORS[e.statut] || '#64748b' }}>
          {STATUT_LABELS[e.statut] || e.statut}
        </span>
      </div>
      {title ? (
        <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8 }}>
          {icon} {title}
          {moduleId ? (
            <Link to={getDashboardModuleHref(moduleId)} style={{ marginLeft: 8, color: '#4338ca', fontWeight: 700 }}>
              Ouvrir →
            </Link>
          ) : null}
        </div>
      ) : null}
      <p style={{ margin: '0 0 10px', fontSize: 13, lineHeight: 1.55, color: '#334155' }}>{e.description}</p>
      {(e.conseils || []).length > 0 ? (
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, color: '#64748b', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Conseils
          </div>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, lineHeight: 1.5, color: '#475569' }}>
            {e.conseils.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}

const chipBase = {
  padding: '8px 14px',
  borderRadius: 999,
  fontWeight: 700,
  fontSize: 12,
  cursor: 'pointer',
  border: '1px solid rgba(15, 23, 42, 0.14)',
  background: '#fff',
  color: '#475569',
};

function countByPriorite(items, p) {
  return items.filter((e) => e.priorite === p).length;
}

export default function EvolutionsRoadmapView() {
  const [search, setSearch] = useState('');
  const [prioriteFilter, setPrioriteFilter] = useState('all');
  const [statutFilter, setStatutFilter] = useState('all');
  const [focusOnly, setFocusOnly] = useState(false);
  const [moisFilter, setMoisFilter] = useState('all');
  const [sectionView, setSectionView] = useState('planning');
  const [expandedModules, setExpandedModules] = useState(() => new Set(['notesDeFrais', 'fraisKilometriques', 'comptabiliteGenerale']));

  const planningItems = planningJuinJuillet.items || [];

  const modulesWithMeta = useMemo(() => {
    return (roadmapData.modules || []).map((m) => {
      const cfg = VIEW_CONFIG[m.id] || {};
      return {
        ...m,
        title: cfg.title || m.id,
        icon: cfg.icon || '📌',
        category: cfg.category || 'autres',
        categoryLabel: VIEW_MODULE_CATEGORY_LABELS[cfg.category] || cfg.category,
        evolutions: m.evolutions || [],
      };
    });
  }, []);

  const allEvolutions = useMemo(() => {
    const out = [];
    for (const m of modulesWithMeta) {
      for (const e of m.evolutions) {
        out.push({ ...e, moduleId: m.id, moduleTitle: m.title, moduleIcon: m.icon, focus: m.focus });
      }
    }
    return out;
  }, [modulesWithMeta]);

  const filteredPlanning = useMemo(() => {
    const q = search.trim().toLowerCase();
    return planningItems.filter((e) => {
      if (moisFilter !== 'all' && e.mois !== moisFilter) return false;
      if (prioriteFilter !== 'all' && e.priorite !== prioriteFilter) return false;
      if (statutFilter !== 'all' && e.statut !== statutFilter) return false;
      if (focusOnly) {
        const focusIds = new Set(['notesDeFrais', 'fraisKilometriques', 'comptabiliteGenerale']);
        if (!focusIds.has(e.moduleId)) return false;
      }
      if (!q) return true;
      const cfg = VIEW_CONFIG[e.moduleId];
      const modTitle = cfg?.title || '';
      return (
        e.titre.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        modTitle.toLowerCase().includes(q) ||
        (e.conseils || []).some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [planningItems, search, moisFilter, prioriteFilter, statutFilter, focusOnly]);

  const stats = useMemo(
    () => ({
      total: allEvolutions.length + planningItems.length,
      planning: planningItems.length,
      planningJuin: planningItems.filter((e) => e.mois === '2026-06').length,
      planningJuillet: planningItems.filter((e) => e.mois === '2026-07').length,
      p0: countByPriorite(allEvolutions, 'P0') + countByPriorite(planningItems, 'P0'),
      p1: countByPriorite(allEvolutions, 'P1') + countByPriorite(planningItems, 'P1'),
      focus: allEvolutions.filter((e) => e.focus).length,
      manquant: allEvolutions.filter((e) => e.statut === 'manquant').length,
    }),
    [allEvolutions, planningItems]
  );

  const filteredModules = useMemo(() => {
    const q = search.trim().toLowerCase();
    return modulesWithMeta
      .map((m) => {
        let evos = m.evolutions;
        if (focusOnly && !m.focus) return { ...m, evolutions: [] };
        if (prioriteFilter !== 'all') evos = evos.filter((e) => e.priorite === prioriteFilter);
        if (statutFilter !== 'all') evos = evos.filter((e) => e.statut === statutFilter);
        if (q) {
          evos = evos.filter(
            (e) =>
              e.titre.toLowerCase().includes(q) ||
              e.description.toLowerCase().includes(q) ||
              (e.conseils || []).some((c) => c.toLowerCase().includes(q)) ||
              m.title.toLowerCase().includes(q)
          );
        }
        return { ...m, evolutions: evos };
      })
      .filter((m) => m.evolutions.length > 0 || (focusOnly && m.focus && !q));
  }, [modulesWithMeta, search, prioriteFilter, statutFilter, focusOnly]);

  const toggleModule = (id) => {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAll = () => setExpandedModules(new Set(filteredModules.map((m) => m.id)));
  const collapseAll = () => setExpandedModules(new Set());

  return (
    <div style={{ padding: '0 4px 32px', maxWidth: 1200, margin: '0 auto' }}>
      <div style={{ borderRadius: 'var(--nv-radius-lg)', overflow: 'hidden', marginBottom: 22, border: '1px solid rgba(99, 102, 241, 0.25)', boxShadow: '0 14px 44px -18px rgba(99, 102, 241, 0.35)' }}>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 20,
            padding: '22px 26px',
            background: 'linear-gradient(125deg, #4338ca 0%, #6366f1 42%, #0ea5e9 100%)',
            color: '#fff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flex: '1 1 260px' }}>
            <div style={{ ...headerIconGradient('#eef2ff', '#c7d2fe'), color: '#4338ca', border: '1px solid rgba(255,255,255,0.65)', fontSize: 28 }}>
              🗺️
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: 24, fontWeight: 800, letterSpacing: '-0.03em' }}>Évolutions & suggestions</h1>
              <p style={{ margin: '8px 0 0', fontSize: 13, opacity: 0.94, lineHeight: 1.55, maxWidth: 640 }}>
                Feuille de route produit v{roadmapData.productVersion || APP_VERSION} — priorités pour une expérience fluide et
                fonctionnelle. Focus : notes de frais, indemnités kilométriques et comptabilité générale.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'flex-end' }}>
            <span style={{ padding: '8px 14px', borderRadius: 12, fontSize: 12, fontWeight: 700, background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}>
              {stats.total} au total
            </span>
            <span style={{ padding: '8px 14px', borderRadius: 12, fontSize: 12, fontWeight: 700, background: 'rgba(224,231,255,0.45)', border: '1px solid rgba(255,255,255,0.35)' }}>
              {stats.planning} juin–juil.
            </span>
            <span style={{ padding: '8px 14px', borderRadius: 12, fontSize: 12, fontWeight: 700, background: 'rgba(254,226,226,0.35)', border: '1px solid rgba(255,255,255,0.35)' }}>
              {stats.p0} critiques (P0)
            </span>
            <span style={{ padding: '8px 14px', borderRadius: 12, fontSize: 12, fontWeight: 700, background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.28)' }}>
              {stats.manquant} à développer
            </span>
          </div>
        </div>
      </div>

      <section style={{ ...NV.card, marginBottom: 18, padding: '20px 22px' }}>
        <h2 style={{ ...NV.sectionTitle, marginTop: 0 }}>Conseils transverses</h2>
        <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))' }}>
          {(roadmapData.conseilsTransverses || []).map((c, i) => (
            <div
              key={i}
              style={{
                padding: '14px 16px',
                borderRadius: 12,
                border: '1px solid var(--nv-border)',
                background: 'linear-gradient(180deg, #f8fafc 0%, #fff 100%)',
              }}
            >
              <div style={{ fontWeight: 800, fontSize: 13, marginBottom: 6, color: '#0f172a' }}>{c.titre}</div>
              <p style={{ margin: 0, fontSize: 12, lineHeight: 1.55, color: '#475569' }}>{c.texte}</p>
            </div>
          ))}
        </div>
        <p style={{ margin: '16px 0 0', fontSize: 12, color: '#64748b' }}>
          Export texte complet : fichier <code style={{ fontSize: 11 }}>docs/ROADMAP_EVOLUTIONS.md</code> dans le dépôt.
          {' · '}
          <Link to={getDashboardModuleHref('maSocieteModules')} style={{ color: '#4338ca', fontWeight: 600 }}>
            Retour au catalogue Modules
          </Link>
        </p>
      </section>

      <div style={{ ...NV.card, marginBottom: 18, padding: '18px 22px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', marginBottom: 12 }}>
          <input
            type="search"
            placeholder="Rechercher une évolution, un conseil…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: '1 1 220px',
              minWidth: 200,
              padding: '10px 14px',
              borderRadius: 10,
              border: '1px solid var(--nv-border)',
              fontSize: 14,
            }}
          />
          {sectionView === 'catalogue' ? (
            <>
              <button type="button" style={chipBase} onClick={expandAll}>
                Tout déplier
              </button>
              <button type="button" style={chipBase} onClick={collapseAll}>
                Tout replier
              </button>
            </>
          ) : null}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          <button
            type="button"
            style={{
              ...chipBase,
              ...(focusOnly ? { background: '#4338ca', color: '#fff', borderColor: '#4338ca' } : {}),
            }}
            onClick={() => setFocusOnly((v) => !v)}
          >
            ★ Focus NDF · IK · Compta
          </button>
          {['all', 'P0', 'P1', 'P2', 'P3'].map((p) => (
            <button
              key={p}
              type="button"
              style={{
                ...chipBase,
                ...(prioriteFilter === p ? { background: '#0f172a', color: '#fff', borderColor: '#0f172a' } : {}),
              }}
              onClick={() => setPrioriteFilter(p)}
            >
              {p === 'all' ? 'Toutes priorités' : p}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {[
            ['all', 'Tous statuts'],
            ['manquant', 'À développer'],
            ['partiel', 'Partiel'],
            ['suggere', 'Suggestion UX'],
            ['a_venir', 'Horizon'],
            ['planifie', 'Planifié'],
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              style={{
                ...chipBase,
                fontSize: 11,
                ...(statutFilter === id ? { background: '#e0e7ff', borderColor: '#a5b4fc', color: '#3730a3' } : {}),
              }}
              onClick={() => setStatutFilter(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <section
        style={{
          ...NV.card,
          marginBottom: 18,
          padding: '20px 22px',
          border: '1px solid rgba(99, 102, 241, 0.3)',
          background: 'linear-gradient(180deg, #f5f3ff 0%, #fff 24px)',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16 }}>
          <div>
            <h2 style={{ ...NV.sectionTitle, marginTop: 0, color: '#4338ca' }}>
              Planning {planningJuinJuillet.periode} — {planningJuinJuillet.versionCible}
            </h2>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#475569', maxWidth: 720 }}>
              50 évolutions et suggestions planifiées : {stats.planningJuin} en juin, {stats.planningJuillet} en juillet.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {[
              ['planning', `Juin–Juillet (${filteredPlanning.length})`],
              ['catalogue', 'Catalogue modules'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                style={{
                  ...chipBase,
                  ...(sectionView === id ? { background: '#4338ca', color: '#fff', borderColor: '#4338ca' } : {}),
                }}
                onClick={() => setSectionView(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {sectionView === 'planning' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {[
                ['all', 'Juin + Juillet'],
                ['2026-06', `Juin (${stats.planningJuin})`],
                ['2026-07', `Juillet (${stats.planningJuillet})`],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  style={{
                    ...chipBase,
                    ...(moisFilter === id ? { background: '#3730a3', color: '#fff', borderColor: '#3730a3' } : {}),
                  }}
                  onClick={() => setMoisFilter(id)}
                >
                  {label}
                </button>
              ))}
            </div>
            {filteredPlanning.length === 0 ? (
              <p style={{ color: '#64748b', fontSize: 13 }}>Aucune évolution planifiée ne correspond aux filtres.</p>
            ) : (
              filteredPlanning.map((e) => (
                <EvolutionCard
                  key={e.id}
                  e={e}
                  moduleId={e.moduleId}
                  moduleTitle={VIEW_CONFIG[e.moduleId]?.title}
                  moduleIcon={VIEW_CONFIG[e.moduleId]?.icon}
                />
              ))
            )}
          </div>
        ) : null}
      </section>

      {sectionView === 'catalogue' && filteredModules.length === 0 ? (
        <div style={{ ...NV.card, padding: 32, textAlign: 'center', color: '#64748b' }}>Aucune évolution ne correspond aux filtres.</div>
      ) : sectionView === 'catalogue' ? (
        filteredModules.map((m) => {
          const open = expandedModules.has(m.id);
          const sorted = [...m.evolutions].sort(
            (a, b) => (PRIORITE_ORDER[a.priorite] ?? 9) - (PRIORITE_ORDER[b.priorite] ?? 9)
          );
          return (
            <section
              key={m.id}
              style={{
                ...NV.card,
                marginBottom: 14,
                border: m.focus ? '1px solid rgba(99, 102, 241, 0.35)' : undefined,
                boxShadow: m.focus ? '0 8px 28px -12px rgba(99, 102, 241, 0.25)' : undefined,
              }}
            >
              <button
                type="button"
                onClick={() => toggleModule(m.id)}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '16px 20px',
                  border: 'none',
                  background: 'transparent',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                  <span style={{ fontSize: 26 }}>{m.icon}</span>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 16, color: '#0f172a' }}>
                      {m.title}
                      {m.focus ? (
                        <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, color: '#4338ca' }}>FOCUS</span>
                      ) : null}
                    </div>
                    <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                      {m.categoryLabel} · {sorted.length} évolution{sorted.length > 1 ? 's' : ''}
                      {countByPriorite(sorted, 'P0') > 0 ? ` · ${countByPriorite(sorted, 'P0')} P0` : ''}
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                  <Link
                    to={getDashboardModuleHref(m.id)}
                    onClick={(e) => e.stopPropagation()}
                    style={{ fontSize: 12, fontWeight: 700, color: '#4338ca', textDecoration: 'none' }}
                  >
                    Ouvrir le module →
                  </Link>
                  <span style={{ fontSize: 18, color: '#94a3b8' }}>{open ? '▼' : '▶'}</span>
                </div>
              </button>
              {open ? (
                <div style={{ padding: '0 20px 20px', display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {sorted.map((e) => (
                    <EvolutionCard key={e.id} e={e} moduleId={m.id} moduleTitle={m.title} moduleIcon={m.icon} />
                  ))}
                </div>
              ) : null}
            </section>
          );
        })
      ) : null}

      <section style={{ ...NV.card, marginTop: 20, padding: '18px 22px', background: '#f8fafc' }}>
        <h2 style={{ ...NV.sectionTitle, marginTop: 0, fontSize: 15 }}>Légende des priorités</h2>
        <ul style={{ margin: 0, paddingLeft: 20, fontSize: 13, lineHeight: 1.65, color: '#475569' }}>
          <li>
            <strong>P0 — Critique :</strong> bloquant pour la chaîne métier complète (ex. NDF sans écriture compta).
          </li>
          <li>
            <strong>P1 — Important :</strong> fort gain de fluidité ou conformité (GED, TVA, validation).
          </li>
          <li>
            <strong>P2 — Amélioration :</strong> confort, automatisation secondaire.
          </li>
          <li>
            <strong>P3 — À terme :</strong> périmètre élargi (stocks, multi-devises, OCR).
          </li>
        </ul>
      </section>
    </div>
  );
}
