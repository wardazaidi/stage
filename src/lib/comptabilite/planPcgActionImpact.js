/**
 * Prévisualisation des impacts avant actions sur le plan PCG / comptabilité.
 */
import { PCG_CATALOG_FULL, PCG_CATALOG_VERSION } from './pcgCatalog.js';
import {
  alignComptabiliteNumerosComptes,
  buildPlanComptableForCategorie,
  ensureComptesMouvementesDansPlan,
  formatNumeroComptePcg,
  LONGUEUR_NUMERO_COMPTE_PCG,
  mergePlanWithCatalog,
  normalizeNumeroCompte,
  numerosCompteEgaux,
  rebuildPlanPcgPreservingMouvementes,
} from './pcgDefaults.js';
import { buildComptesMouvementesSet, compteEstMouvemente } from './comptabiliteAuxiliaires.js';
import {
  ecritureEstJournalAn,
  ecritureEstLettree,
  filtrerEcrituresSupprimables,
} from './comptabiliteEngine.js';
import { mergeMissingCodesTvaDefault } from './tvaDefaults.js';

const SAMPLE_MAX = 14;

function sampleList(items, max = SAMPLE_MAX) {
  const list = items || [];
  return {
    items: list.slice(0, max),
    total: list.length,
    truncated: list.length > max,
  };
}

function compteRow(c) {
  return {
    numero: formatNumeroComptePcg(c?.numero) || String(c?.numero || '').trim(),
    libelle: String(c?.libelle || '').trim() || '—',
    classe: String(c?.classe || ''),
    custom: Boolean(c?.custom),
  };
}

function findInPlan(plan, numero) {
  return (plan || []).find((c) => c.actif !== false && numerosCompteEgaux(c.numero, numero)) || null;
}

function collectNumerosMouvements(compta) {
  const nums = new Set();
  for (const ec of compta?.ecritures || []) {
    for (const ln of ec.lignes || []) {
      const n = normalizeNumeroCompte(ln.compteNumero);
      if (n) nums.add(n);
    }
  }
  return nums;
}

function lignesEcrituresImpactees(compta, numerosCibles) {
  const cibles = numerosCibles instanceof Set ? numerosCibles : new Set(numerosCibles);
  if (!cibles.size) return { nbLignes: 0, nbEcritures: 0, comptes: [] };
  const ecritureIds = new Set();
  let nbLignes = 0;
  const comptes = new Set();
  for (const ec of compta?.ecritures || []) {
    for (const ln of ec.lignes || []) {
      const n = normalizeNumeroCompte(ln.compteNumero);
      const hit = [...cibles].some((c) => numerosCompteEgaux(c, n));
      if (!hit) continue;
      nbLignes += 1;
      ecritureIds.add(ec.id);
      comptes.add(formatNumeroComptePcg(n) || n);
    }
  }
  return {
    nbLignes,
    nbEcritures: ecritureIds.size,
    comptes: [...comptes].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })),
  };
}

function diffEcrituresApresAlign(before, after) {
  const changesEc = [];
  let lignesEcritures = 0;
  for (const ec of after.ecritures || []) {
    const ecB = (before.ecritures || []).find((e) => e.id === ec.id);
    if (!ecB) continue;
    (ec.lignes || []).forEach((ln, idx) => {
      const lnB = (ecB.lignes || [])[idx];
      if (!lnB) return;
      if (normalizeNumeroCompte(ln.compteNumero) !== normalizeNumeroCompte(lnB.compteNumero)) {
        lignesEcritures += 1;
        changesEc.push({
          piece: ec.piece || ec.libelle || ec.id,
          avant: lnB.compteNumero,
          apres: ln.compteNumero,
        });
      }
    });
  }
  return { lignesEcritures, changesEc };
}

/**
 * Fusion catalogue PCG avec le plan existant.
 * @param {object} [mouvementesSociete] — { numeros: Set, planRows?: object[] } (tous exercices)
 */
export function previewMergePlanPcg(compta, categorieRevenu = 'BIC', mouvementesSociete = null) {
  const cat = String(categorieRevenu || 'BIC').trim() || 'BIC';
  const current = (compta?.planComptable || []).filter((c) => c.actif !== false);
  let merged = mergePlanWithCatalog(compta?.planComptable || [], cat);
  if (mouvementesSociete?.numeros?.size) {
    merged = ensureComptesMouvementesDansPlan(merged, cat, mouvementesSociete);
  }

  const ajouts = [];
  const misAJour = [];
  const numerosRealignes = [];

  for (const row of merged) {
    const prev = findInPlan(current, row.numero);
    if (!prev) {
      ajouts.push(compteRow(row));
      continue;
    }
    const prevNum = formatNumeroComptePcg(prev.numero);
    const nextNum = formatNumeroComptePcg(row.numero);
    if (prevNum !== nextNum && /^\d+$/.test(prevNum)) {
      numerosRealignes.push({ avant: prevNum, apres: nextNum, libelle: row.libelle });
    }
    const libelleChange =
      String(prev.libelle || '').trim() !== String(row.libelle || '').trim() &&
      !prev.custom;
    if (libelleChange) {
      misAJour.push({
        numero: nextNum,
        libelleAvant: prev.libelle,
        libelleApres: row.libelle,
      });
    }
  }

  const personnalises = current.filter((c) => c.custom).map(compteRow);
  const codesAvantSet = new Set((compta?.codesTva || []).map((c) => String(c.code || '').trim()));
  const codesApres = mergeMissingCodesTvaDefault(compta?.codesTva || []);
  const codesTvaAjoutes = codesApres.filter(
    (c) => c.actif !== false && !codesAvantSet.has(String(c.code || '').trim()),
  ).length;

  const draft = JSON.parse(JSON.stringify(compta || {}));
  draft.planComptable = merged;
  draft.codesTva = codesApres;
  const { compta: afterAlign, changed: alignChanged } = alignComptabiliteNumerosComptes(draft);
  const { lignesEcritures, changesEc } = diffEcrituresApresAlign(compta, afterAlign);

  const hasChanges =
    ajouts.length > 0 ||
    misAJour.length > 0 ||
    numerosRealignes.length > 0 ||
    codesTvaAjoutes > 0 ||
    lignesEcritures > 0 ||
    alignChanged;

  const { nbLignes, nbEcritures, comptes } = lignesEcrituresImpactees(
    compta,
    numerosRealignes.map((r) => r.avant),
  );

  return {
    kind: 'merge-pcg',
    title: 'Fusionner le catalogue PCG',
    icon: '🔀',
    categorie: cat,
    requireOui: true,
    hasChanges,
    zonesImpactees: [
      'Plan comptable PCG',
      'Codes TVA',
      'Paramètres par défaut',
      'Journal',
      'Grand livre',
      'Balance',
      'Contrôle TVA',
    ],
    stats: {
      planActuel: current.length,
      planApres: merged.length,
      comptesAjoutes: ajouts.length,
      libellesCatalogue: misAJour.length,
      comptesPersonnalises: personnalises.length,
      numerosRealignes: numerosRealignes.length,
      codesTvaAjoutes,
      lignesEcritures,
      formatCaracteres: LONGUEUR_NUMERO_COMPTE_PCG,
    },
    samples: {
      ajouts: sampleList(ajouts),
      misAJour: sampleList(misAJour),
      personnalises: sampleList(personnalises),
      numerosRealignes: sampleList(numerosRealignes),
      ecrituresComptes: sampleList(comptes),
      ecrituresLignes: sampleList(changesEc),
    },
    ecritures: { nbLignes: lignesEcritures || nbLignes, nbEcritures },
    warnings: [
      ...(hasChanges
        ? [
            'À la confirmation : fusion du catalogue, alignement des numéros sur 8 caractères, mise à jour des écritures concernées.',
          ]
        : ['Le plan est déjà aligné sur le catalogue — aucune modification prévue.']),
      ...(personnalises.length
        ? [`${personnalises.length} compte(s) personnalisé(s) seront conservés.`]
        : []),
    ],
    safe: true,
  };
}

/**
 * Rechargement complet du plan PCG (remplace le plan, conserve les comptes mouvementés).
 * @param {object} [mouvementesSociete] — { numeros: Set, planRows?: object[] } (tous exercices)
 */
export function previewReloadPlanPcg(compta, categorieRevenu = 'BIC', mouvementesSociete = null) {
  const cat = String(categorieRevenu || 'BIC').trim() || 'BIC';
  const current = (compta?.planComptable || []).filter((c) => c.actif !== false);
  const catalogueSeul = buildPlanComptableForCategorie(cat);
  const mouvementes = mouvementesSociete?.numeros?.size
    ? mouvementesSociete
    : { numeros: collectNumerosMouvements(compta), planRows: current };
  const nouveau = rebuildPlanPcgPreservingMouvementes(cat, mouvementes);

  const disparus = [];
  for (const c of current) {
    if (!findInPlan(nouveau, c.numero)) disparus.push(compteRow(c));
  }

  const conservesMouvementes = [];
  for (const c of current) {
    if (findInPlan(catalogueSeul, c.numero)) continue;
    if (!findInPlan(nouveau, c.numero)) continue;
    const moved = [...mouvementes.numeros].some((m) => numerosCompteEgaux(m, c.numero));
    if (moved) conservesMouvementes.push(compteRow(c));
  }

  const mouvements = mouvementes.numeros instanceof Set ? mouvementes.numeros : new Set(mouvementes.numeros || []);
  const disparusMouvementes = disparus.filter((d) =>
    [...mouvements].some((m) => numerosCompteEgaux(m, d.numero)),
  );
  const impactEc = lignesEcrituresImpactees(
    compta,
    disparusMouvementes.map((d) => d.numero),
  );

  return {
    kind: 'reload-pcg',
    title: 'Recharger le plan PCG complet',
    icon: '📥',
    categorie: cat,
    stats: {
      catalogue: PCG_CATALOG_FULL.length,
      planActuel: current.length,
      planApres: nouveau.length,
      comptesRetires: disparus.length,
      comptesPersonnalisesRetires: disparus.filter((d) => d.custom).length,
      comptesMouvementesConserves: conservesMouvementes.length,
      comptesMouvementesRetires: disparusMouvementes.length,
      ecritures: compta?.ecritures?.length || 0,
      codesTva: (compta?.codesTva || []).filter((t) => t.actif !== false).length,
      formatCaracteres: LONGUEUR_NUMERO_COMPTE_PCG,
    },
    samples: {
      disparus: sampleList(disparus),
      conservesMouvementes: sampleList(conservesMouvementes),
      disparusMouvementes: sampleList(disparusMouvementes),
      ecrituresComptes: sampleList(impactEc.comptes),
    },
    ecritures: impactEc,
    warnings: [
      'Le plan actuel sera remplacé par le catalogue développé : les comptes personnalisés absents du catalogue disparaîtront.',
      ...(conservesMouvementes.length
        ? [
            `${conservesMouvementes.length} compte(s) mouvementé(s) (exercice courant ou passé) seront conservés dans le plan.`,
          ]
        : []),
      ...(disparusMouvementes.length
        ? [
            `${disparusMouvementes.length} compte(s) encore utilisé(s) dans des écritures ne pourront pas être retirés.`,
          ]
        : []),
      'Les paramètres par défaut (charge, produit, 401, 411, 512) seront réinitialisés selon la catégorie de revenu.',
    ],
    safe: disparusMouvementes.length === 0,
  };
}

/** Normalisation des numéros à 8 caractères. */
export function previewAlignNumerosPcg(compta) {
  const before = JSON.parse(JSON.stringify(compta || {}));
  const { compta: after, changed } = alignComptabiliteNumerosComptes(before);

  const planChanges = [];
  for (const c of after.planComptable || []) {
    const prev = findInPlan(before.planComptable, c.numero);
    if (!prev) continue;
    const a = formatNumeroComptePcg(prev.numero);
    const b = formatNumeroComptePcg(c.numero);
    if (a !== b) planChanges.push({ avant: a, apres: b, libelle: c.libelle });
  }

  let lignesEcritures = 0;
  const changesEc = [];
  for (const ec of after.ecritures || []) {
    const ecB = (before.ecritures || []).find((e) => e.id === ec.id);
    if (!ecB) continue;
    (ec.lignes || []).forEach((ln, idx) => {
      const lnB = (ecB.lignes || [])[idx];
      if (!lnB) return;
      if (normalizeNumeroCompte(ln.compteNumero) !== normalizeNumeroCompte(lnB.compteNumero)) {
        lignesEcritures += 1;
        changesEc.push({
          piece: ec.piece || ec.id,
          avant: lnB.compteNumero,
          apres: ln.compteNumero,
        });
      }
    });
  }

  const paramChanges = [];
  const keys = [
    'compteChargeDefault',
    'compteProduitDefault',
    'compteFournisseur',
    'compteClient',
    'compteBanque',
  ];
  for (const k of keys) {
    const a = before.parametres?.[k];
    const b = after.parametres?.[k];
    if (a && b && a !== b) paramChanges.push({ cle: k, avant: a, apres: b });
  }

  const tvaChanges = [];
  for (const c of after.codesTva || []) {
    const p = (before.codesTva || []).find((x) => x.id === c.id);
    if (!p) continue;
    if (p.compteTvaCollectee !== c.compteTvaCollectee) {
      tvaChanges.push({
        code: c.code,
        champ: 'collectée',
        avant: p.compteTvaCollectee,
        apres: c.compteTvaCollectee,
      });
    }
    if (p.compteTvaDeductible !== c.compteTvaDeductible) {
      tvaChanges.push({
        code: c.code,
        champ: 'déductible',
        avant: p.compteTvaDeductible,
        apres: c.compteTvaDeductible,
      });
    }
  }

  return {
    kind: 'align-numeros',
    title: `Normaliser les numéros (${LONGUEUR_NUMERO_COMPTE_PCG} caractères)`,
    icon: '🔢',
    changed,
    stats: {
      planChanges: planChanges.length,
      lignesEcritures,
      parametres: paramChanges.length,
      codesTva: tvaChanges.length,
      formatCaracteres: LONGUEUR_NUMERO_COMPTE_PCG,
    },
    samples: {
      planChanges: sampleList(planChanges),
      ecritures: sampleList(changesEc),
      parametres: sampleList(paramChanges),
      tva: sampleList(tvaChanges),
    },
    warnings: changed
      ? ['Journal, grand livre, balance et contrôle TVA utiliseront les numéros normalisés.']
      : [],
    safe: true,
  };
}

export function previewSupprimerEcritures(compta, ecritureIds, exerciceCode = '') {
  const { ids: supprimables, nbAn, nbLettrees, nbIntrouvable } = filtrerEcrituresSupprimables(
    compta,
    ecritureIds,
  );
  const idSet = new Set(supprimables);
  const ecritures = (compta?.ecritures || []).filter((e) => e?.id && idSet.has(e.id));
  const achatsLiees = (compta?.saisieAchats || []).filter(
    (l) => l?.ecritureId && idSet.has(l.ecritureId),
  ).length;
  const saisiesLiees = (compta?.saisieEcritures || []).filter(
    (s) => s?.ecritureId && idSet.has(s.ecritureId),
  ).length;
  const journaux = new Set(ecritures.map((e) => e.journalCode || e.journalId)).size;

  const items = ecritures.map((ec) => {
    const j = (compta?.journaux || []).find((x) => x?.id === ec.journalId);
    const jl = ec.journalCode || j?.code || '—';
    const piece =
      String(ec.piece || '').trim() && ec.piece !== 'SANS-PIECE'
        ? String(ec.piece).trim()
        : '—';
    return `${jl} · ${String(ec.date || '').slice(0, 10)} · ${piece} · ${(ec.libelle || '—').slice(0, 48)}`;
  });

  return {
    kind: 'supprimer-ecritures',
    title:
      ecritures.length === 1
        ? 'Supprimer 1 écriture'
        : `Supprimer ${ecritures.length} écriture(s)`,
    icon: '🗑️',
    exercice: exerciceCode,
    stats: {
      ecritures: ecritures.length,
      achatsReouverts: achatsLiees,
      saisiesReouvertes: saisiesLiees,
      journaux,
      demandees: (ecritureIds || []).length,
      nbAnExclues: nbAn,
      nbLettreesExclues: nbLettrees,
    },
    samples: sampleList(items),
    warnings: [
      'Action irréversible.',
      ...(nbAn > 0
        ? [
            nbAn === 1
              ? '1 écriture du journal AN (à-nouveaux) ne sera pas supprimée (interdit).'
              : `${nbAn} écriture(s) du journal AN ne seront pas supprimées (interdit).`,
          ]
        : []),
      ...(nbLettrees > 0
        ? [
            nbLettrees === 1
              ? '1 écriture lettrée ne sera pas supprimée (retirez le lettrage d’abord).'
              : `${nbLettrees} écriture(s) lettrées ne seront pas supprimées (retirez le lettrage d’abord).`,
          ]
        : []),
      ...(nbIntrouvable > 0
        ? [`${nbIntrouvable} identifiant(s) sans écriture correspondante seront ignorés.`]
        : []),
      ...(achatsLiees > 0
        ? [`${achatsLiees} ligne(s) achat repasseront en brouillon.`]
        : []),
      ...(saisiesLiees > 0
        ? [`${saisiesLiees} écriture(s) en saisie repasseront en brouillon.`]
        : []),
    ],
    safe: false,
    danger: true,
    requireOui: ecritures.length > 0,
    blocked: ecritures.length === 0,
  };
}

export function previewViderEcritures(compta, exerciceCode = '') {
  const jMap = new Map((compta?.journaux || []).filter((j) => j?.id).map((j) => [j.id, j]));
  const toutes = compta?.ecritures || [];
  const supprimables = toutes.filter(
    (ec) => !ecritureEstJournalAn(ec, jMap) && !ecritureEstLettree(ec),
  );
  const nbAn = toutes.filter((ec) => ecritureEstJournalAn(ec, jMap)).length;
  const nbLettrees = toutes.filter(
    (ec) => !ecritureEstJournalAn(ec, jMap) && ecritureEstLettree(ec),
  ).length;
  const idSet = new Set(supprimables.map((e) => e.id));
  const achatsLiees = (compta?.saisieAchats || []).filter(
    (l) => l?.ecritureId && idSet.has(l.ecritureId),
  ).length;
  const journaux = new Set(supprimables.map((e) => e.journalCode || e.journalId)).size;

  return {
    kind: 'vider-ecritures',
    title: 'Supprimer toutes les écritures',
    icon: '⚠️',
    exercice: exerciceCode,
    stats: {
      ecritures: supprimables.length,
      achatsReouverts: achatsLiees,
      journaux,
      nbAnConservees: nbAn,
      nbLettreesConservees: nbLettrees,
    },
    warnings: [
      'Les écritures non AN et non lettrées seront supprimées.',
      'Action irréversible.',
      ...(nbAn > 0
        ? [
            nbAn === 1
              ? '1 écriture du journal AN (à-nouveaux) sera conservée (suppression interdite).'
              : `${nbAn} écriture(s) du journal AN seront conservées (suppression interdite).`,
          ]
        : []),
      ...(nbLettrees > 0
        ? [
            nbLettrees === 1
              ? '1 écriture lettrée sera conservée (suppression interdite).'
              : `${nbLettrees} écriture(s) lettrées seront conservées (suppression interdite).`,
          ]
        : []),
      ...(achatsLiees > 0
        ? [`${achatsLiees} ligne(s) achat repasseront en brouillon.`]
        : []),
    ],
    safe: false,
    danger: true,
    blocked: supprimables.length === 0 && nbAn + nbLettrees > 0,
  };
}

export function previewDeletePlanCompte(compta, compte, mouvementsEtendus) {
  const numero = formatNumeroComptePcg(compte?.numero) || String(compte?.numero || '');
  const moved = buildComptesMouvementesSet(compta, mouvementsEtendus);
  const mouvemente = compteEstMouvemente(compta, numero, moved);
  return {
    kind: 'delete-plan',
    title: 'Supprimer un compte du plan',
    icon: '🗑️',
    stats: { numero, libelle: compte?.libelle || '—' },
    warnings: mouvemente
      ? ['Ce compte est mouvementé : suppression impossible.']
      : ['Le compte sera retiré du plan PCG uniquement (aucune écriture ne le référence).'],
    safe: !mouvemente,
    blocked: mouvemente,
  };
}

export function previewDeleteAuxiliaire(compta, numero, mouvementsEtendus) {
  const moved = buildComptesMouvementesSet(compta, mouvementsEtendus);
  const mouvemente = compteEstMouvemente(compta, numero, moved);
  return {
    kind: 'delete-aux',
    title: 'Supprimer un compte auxiliaire',
    icon: '🗑️',
    stats: { numero },
    warnings: mouvemente
      ? ['Compte présent dans des écritures : suppression impossible.']
      : ['Retrait du plan et de la liste des tiers.'],
    safe: !mouvemente,
    blocked: mouvemente,
  };
}

export function previewPurgeAuxiliaires(compta, mouvementsEtendus) {
  const aux = compta?.auxiliairesTiers || {};
  const moved = buildComptesMouvementesSet(compta, mouvementsEtendus);
  const toRemoveF = [];
  const toRemoveC = [];
  for (const e of aux.fournisseurs?.entries || []) {
    const numero = String(e.numero || '').trim();
    if (!numero || compteEstMouvemente(compta, numero, moved)) continue;
    toRemoveF.push({ numero, libelle: e.libelle || numero });
  }
  for (const e of aux.clients?.entries || []) {
    const numero = String(e.numero || '').trim();
    if (!numero || compteEstMouvemente(compta, numero, moved)) continue;
    toRemoveC.push({ numero, libelle: e.libelle || numero });
  }
  const keptF =
    (aux.fournisseurs?.entries?.length || 0) -
    toRemoveF.length;
  const keptC =
    (aux.clients?.entries?.length || 0) -
    toRemoveC.length;

  return {
    kind: 'purge-aux',
    title: 'Purger les auxiliaires non mouvementés',
    icon: '🧹',
    stats: {
      fournisseursRetires: toRemoveF.length,
      clientsRetires: toRemoveC.length,
      fournisseursConserves: keptF,
      clientsConserves: keptC,
    },
    samples: {
      fournisseurs: sampleList(toRemoveF),
      clients: sampleList(toRemoveC),
    },
    warnings: [
      'L’import automatique clients / NDF / GC sera désactivé pour cet exercice.',
      'Les lignes achat liées aux auxiliaires supprimés perdront leur rattachement fournisseur.',
    ],
    safe: toRemoveF.length + toRemoveC.length > 0,
  };
}
