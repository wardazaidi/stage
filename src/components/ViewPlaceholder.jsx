import { VIEW_CONFIG } from '../config/viewRegistry';

/**
 * Composant placeholder pour une vue du dashboard.
 * Affiche le titre et une zone de contenu à migrer progressivement.
 */
export default function ViewPlaceholder({ viewId }) {
  const config = VIEW_CONFIG[viewId] || { title: viewId || 'Vue', icon: '📄' };
  const title = config.title || viewId;
  const icon = config.icon || '📄';

  return (
    <div className="view-placeholder" data-view={viewId}>
      <div className="view-placeholder-hero" style={{
        background: 'linear-gradient(118deg, #0c162c 0%, #0f3d38 55%, #0d9488 100%)',
        padding: '30px 34px',
        borderRadius: 20,
        marginBottom: 24,
        color: 'white',
        border: '1px solid rgba(255,255,255,.14)',
        boxShadow: '0 16px 48px -16px rgba(13, 148, 136, 0.35), inset 0 1px 0 rgba(255,255,255,.12)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 48 }}>{icon}</div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2 style={{ margin: '0 0 6px', fontSize: 26, fontWeight: 700 }}>{title}</h2>
            <p style={{ margin: 0, fontSize: 15, opacity: 0.95 }}>
              Vue migrée en React. Le contenu détaillé sera connecté progressivement aux modules existants.
            </p>
          </div>
        </div>
      </div>
      <div className="card" style={{ padding: 24, borderRadius: 16 }}>
        <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
          Cette section correspond à la vue <strong>{viewId}</strong>. Vous pouvez remplacer ce composant par le vrai contenu (ex. logique de <code>init{viewId.charAt(0).toUpperCase() + viewId.slice(1)}View</code>) au fil de la migration.
        </p>
      </div>
    </div>
  );
}
