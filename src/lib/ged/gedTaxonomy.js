/**
 * Arborescence GED :
 * rubriques = plan complet cabinet OEC (dossier permanent + cycles annuels)
 * → modules FINAXIS (+ pièces par cycle) → sous-rubriques.
 */
import {
  VIEW_CONFIG,
  listViewModulesSorted,
} from '../../config/viewRegistry.js';
import {
  GED_CYCLE_MODULES,
  GED_OEC_RUBRIQUE_ORDER,
  GED_OEC_RUBRIQUES,
  LEGACY_UI_RUBRIQUE_TO_OEC,
  gedVirtualDashboardModule,
  isGedVirtualModule,
  oecRubriqueDisplayLabel,
  oecRubriqueForModule,
  oecRubriquesForModule,
} from './gedOecRubriques.js';

const DEFAULT_SOUS_RUBRIQUES = [
  { id: 'general', label: 'Documents généraux' },
  { id: 'justificatifs', label: 'Pièces justificatives' },
  { id: 'correspondance', label: 'Courriers & échanges' },
  { id: 'archives', label: 'Archives' },
];

const MODULE_SOUS_RUBRIQUES = {
  juridique: [
    { id: 'kbis', label: 'Kbis / extrait RCS' },
    { id: 'statuts', label: 'Statuts & pactes' },
    { id: 'pv', label: "Procès-verbaux d'assemblée" },
    { id: 'mandats', label: 'Mandats & pouvoirs' },
    { id: 'correspondance', label: 'Courriers juridiques' },
  ],
  social: [
    { id: 'contrats', label: 'Contrats de travail' },
    { id: 'dsn', label: 'DSN & déclarations sociales' },
    { id: 'urssaf', label: 'URSSAF & organismes' },
    { id: 'justificatifs', label: 'Justificatifs salariés' },
  ],
  fiscal: [
    { id: 'liasse', label: 'Liasse & déclarations' },
    { id: 'tva', label: 'TVA' },
    { id: 'is_ir', label: 'IS / IR / liasse fiscale' },
    { id: 'controles', label: 'Contrôles & réponses' },
    { id: 'options', label: 'Options & rescrits' },
  ],
  comptabiliteGenerale: [
    { id: 'balance', label: 'Balances & états' },
    { id: 'grand_livre', label: 'Grands livres exportés' },
    { id: 'journal', label: 'Journaux & centralisateur' },
    { id: 'pieces', label: 'Pièces comptables diverses' },
    { id: 'inventaire', label: 'Inventaires & cut-off' },
  ],
  associes: [
    { id: 'identite', label: 'Identité associés' },
    { id: 'parts', label: 'Parts & cessions' },
    { id: 'pv', label: 'PV & décisions' },
  ],
  exercices: [
    { id: 'ouverture', label: 'Ouverture / reprise' },
    { id: 'cloture', label: 'Clôture' },
    { id: 'avenants', label: "Avenants d'exercice" },
  ],
  gestionCommerciale: [
    { id: 'devis', label: 'Devis' },
    { id: 'factures', label: 'Factures clients' },
    { id: 'avoirs', label: 'Avoirs' },
    { id: 'contrats', label: 'Contrats commerciaux' },
  ],
  notesDeFrais: [
    { id: 'notes_de_frais', label: 'Notes de frais' },
    { id: 'notes', label: 'Notes de frais validées' },
    { id: 'justificatifs', label: 'Tickets & reçus' },
    { id: 'remboursements', label: 'Remboursements' },
  ],
  fraisKilometriques: [
    { id: 'releves', label: 'Relevés kilométriques' },
    { id: 'documents_mensuels', label: 'Documents mensuels IK' },
    { id: 'vehicules', label: 'Carte grise & assurance' },
  ],
  vehicules: [
    { id: 'carte_grise', label: 'Cartes grises' },
    { id: 'assurance', label: 'Assurances' },
    { id: 'entretien', label: 'Entretien & contrôles' },
  ],
  etablissements: [
    { id: 'siret', label: 'SIRET & établissements' },
    { id: 'baux', label: 'Baux & locaux' },
  ],
  participations: [
    { id: 'participations', label: 'Participations' },
    { id: 'filiales', label: 'Filiales liées' },
  ],
  filiales: [
    { id: 'filiales', label: 'Documents filiales' },
    { id: 'consolidation', label: 'Consolidation' },
  ],
  importExcel: [
    { id: 'imports', label: 'Fichiers importés' },
    { id: 'modeles', label: 'Modèles Excel' },
  ],
  export: [{ id: 'exports', label: 'Exports générés' }],
  sauvegarde: [
    { id: 'sauvegardes', label: 'Sauvegardes' },
    { id: 'restaurations', label: 'Restaurations' },
  ],
  utilisateursMaSociete: [
    { id: 'habilitations', label: 'Habilitations' },
    { id: 'conventions', label: "Conventions d'accès" },
  ],
  documentsGen: [
    { id: 'modeles', label: 'Modèles générés' },
    { id: 'editions', label: 'Éditions PDF' },
  ],
};

export const LEGACY_CATEGORIE_TO_GED = {
  kbis: { rubriqueId: 'juridique', moduleId: 'juridique', sousRubriqueId: 'kbis' },
  statuts: { rubriqueId: 'juridique', moduleId: 'juridique', sousRubriqueId: 'statuts' },
  pv: { rubriqueId: 'juridique', moduleId: 'juridique', sousRubriqueId: 'pv' },
  facture: { rubriqueId: 'ventes', moduleId: 'gestionCommerciale', sousRubriqueId: 'factures' },
  fiscal: { rubriqueId: 'fiscal', moduleId: 'fiscal', sousRubriqueId: 'general' },
  social: { rubriqueId: 'social', moduleId: 'social', sousRubriqueId: 'general' },
  juridique: { rubriqueId: 'juridique', moduleId: 'juridique', sousRubriqueId: 'general' },
  autre: { rubriqueId: 'correspondance', moduleId: 'documents', sousRubriqueId: 'general' },
};

/** Ancienne rubrique `comptabilite` + pièce banque → trésorerie. */
const LEGACY_SOUS_RUBRIQUE_TRESORERIE = new Set([
  'releves_bancaires',
  'rapprochements',
  'effets',
  'concours',
  'caisse',
  'virements',
]);

let _taxonomyCache = null;

function sousRubriquesForModule(moduleId) {
  if (GED_CYCLE_MODULES[moduleId]) {
    return GED_CYCLE_MODULES[moduleId].sousRubriques;
  }
  const cycle = Object.values(GED_CYCLE_MODULES).find((c) => c.moduleId === moduleId);
  if (cycle) return cycle.sousRubriques;
  return MODULE_SOUS_RUBRIQUES[moduleId] || DEFAULT_SOUS_RUBRIQUES;
}

function isLegacyUiRubrique(rubriqueId) {
  return rubriqueId && (LEGACY_UI_RUBRIQUE_TO_OEC[rubriqueId] !== undefined || rubriqueId === 'societe');
}

function pushModule(rub, entry) {
  if (rub.modules.some((m) => m.moduleId === entry.moduleId)) return;
  rub.modules.push(entry);
}

function injectCycleModules(byRubrique) {
  for (const [rubriqueId, cycle] of Object.entries(GED_CYCLE_MODULES)) {
    const rub = byRubrique.get(rubriqueId);
    if (!rub) continue;
    pushModule(rub, {
      id: cycle.moduleId,
      moduleId: cycle.moduleId,
      label: cycle.label,
      icon: cycle.icon,
      path: gedVirtualDashboardModule(cycle.moduleId),
      description: `Dépôt de pièces — cycle ${GED_OEC_RUBRIQUES[rubriqueId]?.label || rubriqueId}`,
      sousRubriques: cycle.sousRubriques,
      isVirtual: true,
    });
  }
}

export function buildGedTaxonomy() {
  if (_taxonomyCache) return _taxonomyCache;

  const byRubrique = new Map();
  for (const id of GED_OEC_RUBRIQUE_ORDER) {
    const def = GED_OEC_RUBRIQUES[id];
    byRubrique.set(id, {
      id,
      code: def.code,
      section: def.section,
      label: def.label,
      displayLabel: oecRubriqueDisplayLabel(id),
      icon: def.icon,
      description: def.description,
      modules: [],
    });
  }

  injectCycleModules(byRubrique);

  for (const mod of listViewModulesSorted()) {
    const rubriqueIds = oecRubriquesForModule(mod.id, mod.category);
    for (const rubriqueId of rubriqueIds) {
      const rub = byRubrique.get(rubriqueId);
      if (!rub) continue;
      pushModule(rub, {
        id: `${rubriqueId}_${mod.id}`,
        moduleId: mod.id,
        label: mod.title,
        icon: mod.icon || '📄',
        path: mod.path || mod.id,
        description: mod.description || '',
        sousRubriques: sousRubriquesForModule(mod.id),
        isVirtual: false,
      });
    }
  }

  _taxonomyCache = GED_OEC_RUBRIQUE_ORDER.map((id) => byRubrique.get(id)).filter(Boolean);
  return _taxonomyCache;
}

export function flattenGedSousRubriques() {
  const rows = [];
  for (const rub of buildGedTaxonomy()) {
    for (const mod of rub.modules) {
      for (const sr of mod.sousRubriques) {
        rows.push({
          rubriqueId: rub.id,
          rubriqueLabel: rub.label,
          rubriqueDisplayLabel: rub.displayLabel,
          moduleId: mod.moduleId,
          moduleLabel: mod.label,
          moduleIcon: mod.icon,
          sousRubriqueId: sr.id,
          sousRubriqueLabel: sr.label,
        });
      }
    }
  }
  return rows;
}

export function findGedLocation(rubriqueId, moduleId, sousRubriqueId) {
  const resolvedRubrique = resolveOecRubriqueId(rubriqueId, moduleId, sousRubriqueId);
  const tax = buildGedTaxonomy();
  const rub = tax.find((r) => r.id === resolvedRubrique);
  const mod = rub?.modules?.find((m) => m.moduleId === moduleId);
  const sr = mod?.sousRubriques?.find((s) => s.id === sousRubriqueId);
  return { rub, mod, sr };
}

export function gedLocationLabel(rubriqueId, moduleId, sousRubriqueId) {
  const { rub, mod, sr } = findGedLocation(rubriqueId, moduleId, sousRubriqueId);
  if (!rub && !mod) return 'Non classé';
  const parts = [rub?.displayLabel || rub?.label, mod?.label, sr?.label].filter(Boolean);
  return parts.join(' › ');
}

function resolveOecRubriqueId(rubriqueId, moduleId, sousRubriqueId = '') {
  if (rubriqueId && GED_OEC_RUBRIQUES[rubriqueId]) return rubriqueId;
  if (isLegacyUiRubrique(rubriqueId)) {
    return oecRubriqueForModule(moduleId, rubriqueId);
  }
  if (
    sousRubriqueId &&
    LEGACY_SOUS_RUBRIQUE_TRESORERIE.has(sousRubriqueId) &&
    rubriqueId === 'comptabilite'
  ) {
    return 'tresorerie';
  }
  if (isGedVirtualModule(moduleId)) {
    return oecRubriqueForModule(moduleId);
  }
  return oecRubriqueForModule(moduleId);
}

export function normalizeGedMeta(meta = {}) {
  const moduleId = meta.moduleId || 'documents';
  let rubriqueId = meta.rubriqueId;
  const sousRubriqueId = meta.sousRubriqueId || 'general';

  rubriqueId = resolveOecRubriqueId(rubriqueId, moduleId, sousRubriqueId);

  if (GED_OEC_RUBRIQUES[rubriqueId]) {
    return { rubriqueId, moduleId, sousRubriqueId };
  }

  const leg = LEGACY_CATEGORIE_TO_GED[meta.categorie];
  if (leg) return { ...leg };

  return {
    rubriqueId: oecRubriqueForModule(moduleId),
    moduleId,
    sousRubriqueId,
  };
}

export function moduleDashboardPath(moduleId) {
  const target = isGedVirtualModule(moduleId) ? gedVirtualDashboardModule(moduleId) : moduleId;
  const cfg = VIEW_CONFIG[target];
  const path = cfg?.path || target;
  return `/dashboard/${path}`;
}

export function clearGedTaxonomyCache() {
  _taxonomyCache = null;
}
