/**
 * Vue « À propos » native React — présentation produit et historique des versions.
 * Données : src/data/aboutChangelog.json (aligné sur generateAboutSection legacy).
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import aboutReleases from '../data/aboutChangelog.json';
import { APP_LONG_NAME, APP_VERSION } from '../config/appBrand';
import { getDashboardModuleHref } from '../config/viewRegistry';
import { NV, headerIconGradient } from '../theme/nativeViewStyles';

function splitFeatureTitle(title) {
  const t = String(title || '').trim();
  const idx = t.indexOf(' ');
  if (idx <= 0) return { icon: '📌', label: t };
  return { icon: t.slice(0, idx), label: t.slice(idx + 1).trim() };
}

const S = {
  ...NV,
  heroIcon: headerIconGradient('#4f46e5', '#7c3aed'),
  heroWrap: {
    borderRadius: 'var(--nv-radius-lg)',
    overflow: 'hidden',
    border: '1px solid rgba(99, 102, 241, 0.25)',
    boxShadow: '0 12px 40px -12px rgba(79, 70, 229, 0.35)',
    marginBottom: 22,
  },
  heroBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 18,
    padding: '26px 28px',
    background: 'linear-gradient(135deg, #4f46e5 0%, #7c3aed 45%, #6366f1 100%)',
    color: '#fff',
  },
  heroMeta: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 12,
    fontSize: 13,
    opacity: 0.95,
  },
  badge: {
    background: 'rgba(255,255,255,0.22)',
    padding: '8px 14px',
    borderRadius: 12,
    fontWeight: 800,
    fontSize: 14,
  },
  badgeCurrent: {
    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    padding: '5px 11px',
    borderRadius: 999,
    fontSize: 11,
    fontWeight: 700,
  },
  tabs: {
    display: 'flex',
    gap: 8,
    flexWrap: 'wrap',
    marginBottom: 18,
  },
  tab: (active) => ({
    padding: '11px 18px',
    borderRadius: 12,
    border: active ? '2px solid var(--nv-accent-strong, #0d9488)' : '1px solid var(--nv-border-strong)',
    background: active ? 'rgba(13, 148, 136, 0.08)' : 'var(--nv-card-bg, #fff)',
    color: active ? 'var(--nv-ink, #0f172a)' : 'var(--nv-muted)',
    fontWeight: 700,
    fontSize: 13,
    cursor: 'pointer',
  }),
  prose: {
    fontSize: 14,
    lineHeight: 1.65,
    color: 'var(--nv-ink-soft, #334155)',
    margin: 0,
  },
  panelBox: {
    ...NV.card,
    padding: '20px 22px',
    marginBottom: 18,
  },
  versionCard: (isLatest) => ({
    borderRadius: 14,
    padding: 20,
    border: `2px solid ${isLatest ? 'var(--primary-color, #6366f1)' : 'var(--nv-border)'}`,
    background: isLatest
      ? 'linear-gradient(135deg, rgba(99, 102, 241, 0.06) 0%, rgba(139, 92, 246, 0.05) 100%)'
      : 'var(--nv-card-bg, #fff)',
    marginBottom: 18,
  }),
  featureCard: {
    padding: 16,
    borderRadius: 12,
    background: 'var(--nv-panel-bg, rgba(15,23,42,.03))',
    borderLeft: '4px solid var(--primary-color, #6366f1)',
    marginBottom: 14,
  },
  noteBox: {
    ...NV.card,
    padding: '18px 20px',
    background: 'var(--nv-panel-bg, rgba(15,23,42,.04))',
    border: '1px solid var(--nv-border)',
  },
  actions: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 16,
  },
  linkBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    padding: '10px 16px',
    borderRadius: 12,
    fontWeight: 600,
    fontSize: 13,
    textDecoration: 'none',
    border: '1px solid var(--nv-border-strong)',
    background: 'var(--nv-card-bg)',
    color: 'var(--nv-ink-soft)',
  },
};

export default function AboutView() {
  const [tab, setTab] = useState('presentation');

  const releases = useMemo(() => (Array.isArray(aboutReleases) ? aboutReleases : []), []);
  const current = releases[0] || { version: APP_VERSION, date: '', status: '', features: [] };
  const appName =
    APP_LONG_NAME ||
    (typeof globalThis !== 'undefined' && globalThis.__APP_BRAND__?.APP_LONG_NAME) ||
    'FINAXIS';

  const presentationText = useMemo(() => {
    const v = current.version || APP_VERSION;
    return (
      <>
        Cette application centralise les données juridiques, fiscales, sociales et comptables de votre structure.
        La version <strong>v{v}</strong>
        {current.date ? (
          <>
            {' '}
            ({current.date}) est la <strong>version courante</strong>
          </>
        ) : (
          <> est la <strong>version courante</strong></>
        )}
        : les améliorations décrites pour cette ligne dans l’historique sont <strong>toutes livrées</strong>{' '}
        dans le produit (layout unifié, champs à onglets, audit, performances, thèmes, imports, workflow).
        Chaque module s’affiche dans la <strong>zone centrale du HUB</strong>, sur <strong>toute la hauteur utile</strong>{' '}
        sous l’en-tête et la barre latérale de navigation, avec défilement lorsque le contenu est long.
        Les rubriques <strong>Juridique</strong>, <strong>Social</strong> et <strong>Fiscal</strong> sont des vues
        dédiées (depuis <strong>Modules</strong> ou la navigation), avec sauvegarde automatique.
        Le périmètre <strong>établissements & réseau</strong> couvre <strong>Siège & établissements</strong> (liste des unités avec aide à la saisie <strong>SIRET</strong> 14 chiffres : <strong>SIREN</strong> + <strong>NIC</strong>) et{' '}
        <strong>Liens des sociétés</strong> (réseau des sociétés à part entière, filtres, participations / filiales depuis un tableau unique, liaisons <strong>SIRET</strong> avec assistant et rattachements automatiques au siège lorsque le <strong>même SIREN</strong> que le référent dossier est reconnu — juridique et profil société étant harmonisés pour ce référent).
        Les vues principales utilisent un <strong>layout unifié</strong> (hero, barre d’actions, contenu) dans une{' '}
        interface globalement <strong>claire</strong> (thème moderne).
        La <strong>Gestion des champs</strong> est une page à onglets avec auto-sauvegarde.
        Les formulaires suivent une convention visuelle unifiée : le <strong>vert</strong> signale un champ complété ou
        valide, le <strong>rouge</strong> un champ vide ou à compléter (historique, React et champs{' '}
        <code style={{ fontSize: '0.92em' }}>required</code> dans les vues natives).
        Profil, société, exercices, associés, établissements &amp; liens réseau, calendrier fiscal, calculatrice,
        export et import Excel restent regroupés dans une interface unique et évolutive.
      </>
    );
  }, [current.date, current.version]);

  return (
    <div className="native-view-modern" style={S.page}>
      <div style={S.heroWrap}>
        <div style={S.heroBar}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
            <div style={S.heroIcon}>ℹ️</div>
            <div>
              <h2 style={{ margin: '0 0 6px', fontSize: 22, fontWeight: 800 }}>À propos &amp; mises à jour</h2>
              <p style={{ margin: 0, fontSize: 14, opacity: 0.94 }}>{appName}</p>
            </div>
          </div>
          <div style={S.heroMeta}>
            <span style={S.badge}>v{current.version || APP_VERSION}</span>
            {(current.date || current.status) && (
              <span>
                {[current.date, current.status].filter(Boolean).join(' • ')}
              </span>
            )}
          </div>
        </div>
      </div>

      <div style={S.tabs} role="tablist" aria-label="Sections À propos">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'presentation'}
          style={S.tab(tab === 'presentation')}
          onClick={() => setTab('presentation')}
        >
          Présentation
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'history'}
          style={S.tab(tab === 'history')}
          onClick={() => setTab('history')}
        >
          Historique des versions
        </button>
      </div>

      {tab === 'presentation' && (
        <div style={S.panelBox} role="tabpanel">
          <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <span style={{ fontSize: 28, lineHeight: 1 }} aria-hidden>📋</span>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 8, color: 'var(--nv-ink)' }}>
                Présentation
              </div>
              <p style={S.prose}>{presentationText}</p>
              <div style={S.actions}>
                <Link to={getDashboardModuleHref('parametres')} style={S.linkBtn}>
                  ⚙️ Paramètres
                </Link>
                <Link to={getDashboardModuleHref('diagnostic')} style={S.linkBtn}>
                  🔍 Diagnostic
                </Link>
                <Link to={getDashboardModuleHref('maSocieteModules')} style={S.linkBtn}>
                  🧩 Modules
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div role="tabpanel">
          <h3 style={{ margin: '0 0 16px', fontSize: 17, fontWeight: 700, color: 'var(--primary-color, #6366f1)' }}>
            📦 Historique des versions et fonctionnalités
          </h3>

          {releases.map((rel, index) => {
            const isLatest = index === 0;
            return (
              <article key={rel.version} style={S.versionCard(isLatest)}>
                <header style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
                    <span style={{ fontSize: 20, fontWeight: 800, color: 'var(--primary-color)' }}>
                      v{rel.version}
                    </span>
                    {isLatest && <span style={S.badgeCurrent}>ACTUELLE</span>}
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--nv-muted)' }}>
                    {[rel.date, rel.status].filter(Boolean).join(' • ')}
                  </div>
                </header>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 0 }}>
                  {(rel.features || []).map((feature, fi) => {
                    const { icon, label } = splitFeatureTitle(feature.title);
                    return (
                      <div key={fi} style={S.featureCard}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                          <span style={{ fontSize: 22, flexShrink: 0 }} aria-hidden>{icon}</span>
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontWeight: 600, fontSize: 15, color: 'var(--nv-ink)', marginBottom: 4 }}>
                              {label}
                            </div>
                            <p style={{ margin: '0 0 10px', fontSize: 13, color: 'var(--nv-muted)', lineHeight: 1.5 }}>
                              {feature.description}
                            </p>
                            <ul
                              style={{
                                margin: 0,
                                paddingLeft: 18,
                                fontSize: 12,
                                color: 'var(--nv-muted)',
                                lineHeight: 1.75,
                              }}
                            >
                              {(feature.details || []).map((line, li) => (
                                <li key={li}>{line}</li>
                              ))}
                            </ul>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            );
          })}

          <div style={S.noteBox}>
            <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              <span style={{ fontSize: 24 }} aria-hidden>💡</span>
              <div>
                <div style={{ fontWeight: 600, fontSize: 14, marginBottom: 8, color: 'var(--nv-ink)' }}>
                  Note importante
                </div>
                <p style={{ ...S.prose, margin: 0 }}>
                  L’historique ci-dessus indique ce qui est inclus dans chaque version ; la{' '}
                  <strong>v{current.version || APP_VERSION}</strong> correspond à l’état actuel de l’application.
                  Les notices détaillées par module sont dans la vue <strong>Modules</strong> (infobulle sur chaque carte),
                  y compris la chaîne Documents hub — Export, Import Excel et Imports en attente — en interface React.
                  Les prochaines fonctionnalités apparaîtront ici sous un nouveau numéro de version ; les mises à jour déployées le reflètent dès publication.
                  La marque affichée (nom produit, etc.) peut être personnalisée via le stockage local <code>__finaxis_brand_v1__</code> ; le{' '}
                  <strong>numéro de version</strong> affiché suit en revanche toujours le build en cours et est resynchronisé dans ce stockage si une valeur obsolète y était enregistrée.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
