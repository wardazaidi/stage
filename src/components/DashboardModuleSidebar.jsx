/**

 * Barre verticale des modules — navigation React Router par familles métier.

 */

import { useEffect, useMemo, useState } from 'react';

import { NavLink } from 'react-router-dom';

import { useAuth } from '../contexts/useAuth';

import {

  groupViewModulesByCategory,

  listViewModulesSorted,

  getDashboardModuleNotice,

  getDashboardModuleHref,

  applyModuleCustomOrder,

} from '../config/viewRegistry';

import { getAdministrateurRecord, canAccessGestionComptesHub, filterDashboardModulesForLiensSiretAccess } from '../lib/adminAccountsHub';

import { canAccessUtilisateursMaSocieteHub } from '../lib/utilisateursMaSocieteHub';

import { canAccessWorkspaceAssignmentHub } from '../lib/workspaceAssignmentHub';

import { FINAXIS_EVENT } from '../lib/finaxisEvents.js';
import {
  formatViewCountBadge,
  shouldShowViewCountBadge,
} from '../lib/hubViewContentCounts.js';
import { useHubViewContentCounts } from '../hooks/useHubViewContentCounts.js';



/** Masqués de la barre modules (accès direct URL / grille si besoin). */
const HIDDEN_NON_ESSENTIAL_MODULES = new Set(['profile']);



function normalizeSearch(s) {

  if (s == null) return '';

  return String(s)

    .normalize('NFD')

    .replace(/[\u0300-\u036f]/g, '')

    .toLowerCase()

    .replace(/\s+/g, ' ')

    .trim();

}



export default function DashboardModuleSidebar() {

  const { user, currentSociete } = useAuth();
  const viewCounts = useHubViewContentCounts(user, currentSociete);

  const [query, setQuery] = useState('');

  const [hiddenFromRegistry, setHiddenFromRegistry] = useState([]);

  const [moduleOrderIds, setModuleOrderIds] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const { readModulesRegistryPrefs } = await import('../lib/finaxisModulesRegistryPrefs.js');
        const p = await readModulesRegistryPrefs();
        if (!cancelled) {
          setHiddenFromRegistry(p.hiddenModuleIds);
          setModuleOrderIds(p.moduleOrderIds || []);
        }
      } catch {
        if (!cancelled) {
          setHiddenFromRegistry([]);
          setModuleOrderIds([]);
        }
      }
    };
    load();
    const onSaved = () => {
      load();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
    }
    return () => {
      cancelled = true;
      if (typeof window !== 'undefined') {
        window.removeEventListener(FINAXIS_EVENT.DATA_SAVED, onSaved);
      }
    };
  }, []);

  const hiddenModulesSet = useMemo(
    () => new Set([...HIDDEN_NON_ESSENTIAL_MODULES, ...hiddenFromRegistry]),
    [hiddenFromRegistry]
  );

  const canOpenAdministration =

    user?.type === 'administrateur' && (user?.role === 'admin' || user?.role === 'super-admin');



  const canOpenUtilisateursMaSociete = useMemo(() => {

    if (!user?.id) return false;

    const actor = getAdministrateurRecord(user.id);

    return canAccessUtilisateursMaSocieteHub(user, actor);

  }, [user]);



  const canOpenGestionComptes = useMemo(() => canAccessGestionComptesHub(user), [user]);

  const canOpenWorkspaceAssignment = useMemo(() => canAccessWorkspaceAssignmentHub(user), [user]);



  const groups = useMemo(() => {

    const q = normalizeSearch(query);

    const baseSorted = listViewModulesSorted();

    const ordered = applyModuleCustomOrder(baseSorted, moduleOrderIds);

    const roleFiltered = filterDashboardModulesForLiensSiretAccess(ordered, user);

    const filtered = roleFiltered.filter((row) => {

      if (hiddenModulesSet.has(row.id)) return false;

      if (row.path === 'administration' && !canOpenAdministration) return false;

      if (row.id === 'gestionComptes' && !canOpenGestionComptes) return false;

      if (row.id === 'workspaceAssignment' && !canOpenWorkspaceAssignment) return false;

      if (row.id === 'utilisateursMaSociete' && !canOpenUtilisateursMaSociete) return false;

      if (!q) return true;

      const notice = getDashboardModuleNotice(row.id, row);

      const hay = normalizeSearch(`${row.title} ${row.path} ${notice}`);

      return hay.includes(q);

    });

    return groupViewModulesByCategory(filtered).map((g) => ({

      ...g,

      modules: g.modules.map((m) => ({

        ...m,

        href: getDashboardModuleHref(m.id),

        notice: getDashboardModuleNotice(m.id, m),

      })),

    }));

  }, [canOpenAdministration, canOpenGestionComptes, canOpenWorkspaceAssignment, canOpenUtilisateursMaSociete, query, hiddenModulesSet, moduleOrderIds, user]);



  const flatCount = groups.reduce((n, g) => n + g.modules.length, 0);



  return (

    <aside className="dashboard-module-sidebar" aria-label="Liste des modules">

      <div className="dashboard-module-sidebar__brand">

        <span className="dashboard-module-sidebar__brand-icon" aria-hidden>🧭</span>

        <span className="dashboard-module-sidebar__brand-text">Navigation</span>

      </div>

      <label className="dashboard-module-sidebar__search-label sr-only" htmlFor="dash-module-search">

        Filtrer les modules

      </label>

      <div className="dashboard-module-sidebar__search-wrap">

        <span className="dashboard-module-sidebar__search-icon" aria-hidden>🔍</span>

        <input

          id="dash-module-search"

          type="search"

          className="dashboard-module-sidebar__search"

          placeholder="Filtrer…"

          value={query}

          onChange={(e) => setQuery(e.target.value)}

          autoComplete="off"

        />

      </div>

      <nav className="dashboard-module-sidebar__nav" aria-label="Navigation des modules">

        {groups.map((group) => (

          <div key={group.category} className="dashboard-module-sidebar__group">

            <div className="dashboard-module-sidebar__group-label">{group.label}</div>

            {group.modules.map((item) => {
              const rawCount = viewCounts[item.id];
              const showBadge = shouldShowViewCountBadge(item.id, rawCount);
              const badgeLabel = showBadge ? formatViewCountBadge(rawCount) : '';
              const titleBase = item.notice ? `${item.title} — ${item.notice}` : item.title;
              const titleFull = showBadge ? `${titleBase} (${rawCount} élément${rawCount > 1 ? 's' : ''})` : titleBase;

              return (
                <NavLink
                  key={item.id}
                  to={item.href}
                  end
                  className={({ isActive }) =>
                    `dashboard-module-sidebar__link${isActive ? ' dashboard-module-sidebar__link--active' : ''}`
                  }
                  title={titleFull}
                  aria-label={
                    showBadge
                      ? `${item.title}, ${rawCount} élément${rawCount > 1 ? 's' : ''}${item.notice ? ` : ${item.notice}` : ''}`
                      : item.notice
                        ? `${item.title} : ${item.notice}`
                        : item.title
                  }
                >
                  <span className="dashboard-module-sidebar__emoji" aria-hidden>
                    {item.icon}
                  </span>
                  <span className="dashboard-module-sidebar__label">{item.title}</span>
                  {showBadge ? (
                    <span className="dashboard-module-sidebar__count" aria-hidden>
                      {badgeLabel}
                    </span>
                  ) : null}
                </NavLink>
              );
            })}

          </div>

        ))}

      </nav>

      {flatCount === 0 && (

        <p className="dashboard-module-sidebar__empty">Aucun module ne correspond au filtre.</p>

      )}

    </aside>

  );

}


