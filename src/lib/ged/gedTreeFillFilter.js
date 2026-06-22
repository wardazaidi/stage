/**
 * Filtre arborescence GED : rubriques / modules / sous-rubriques complètes ou vides.
 */

export function gedCountKey(rubriqueId, moduleId, sousRubriqueId) {
  if (sousRubriqueId) {
    return `${rubriqueId || ''}|${moduleId || ''}|${sousRubriqueId}`;
  }
  if (moduleId) return `${rubriqueId || ''}|${moduleId}`;
  return rubriqueId || '';
}

/**
 * @param {'all'|'filled'|'empty'} mode
 * @param {Map<string, number>} counts
 */
export function filterGedTaxonomyByFill(taxonomy, counts, mode = 'all') {
  if (!Array.isArray(taxonomy) || mode === 'all') return taxonomy;

  const ok = (n) => (mode === 'filled' ? n > 0 : n === 0);

  return taxonomy
    .map((rub) => {
      const modules = (rub.modules || [])
        .map((mod) => {
          const modKey = gedCountKey(rub.id, mod.moduleId, '');
          const sousFiltered = (mod.sousRubriques || []).filter((sr) => {
            const c = counts.get(gedCountKey(rub.id, mod.moduleId, sr.id)) || 0;
            return ok(c);
          });
          if (sousFiltered.length) return { ...mod, sousRubriques: sousFiltered };
          const modCount = counts.get(modKey) || 0;
          return ok(modCount) ? { ...mod, sousRubriques: [] } : null;
        })
        .filter(Boolean);

      if (modules.length) return { ...rub, modules };
      const rubCount = counts.get(rub.id) || 0;
      return ok(rubCount) ? { ...rub, modules: [] } : null;
    })
    .filter(Boolean);
}
