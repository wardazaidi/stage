/**

 * Catalogue PCG — Plan comptable général ANC au 1er janvier 2026.

 * Inclut les sous-comptes officiels (ex. 6231 → 62310000) et les sous-comptes TVA par taux.

 */

import { buildPcg2026CatalogEntries, PCG_2026_VERSION } from './pcgCatalog2026.js';

import { sousComptesPcgPourCatalogue } from './pcgSousComptes.js';



/** @typedef {'actif'|'passif'|'charge'|'produit'|'tresorerie'} PcgType */



/** Version du référentiel plan de comptes intégré. */

export const PCG_CATALOG_VERSION = PCG_2026_VERSION;



/**

 * @param {string} numero

 * @param {string} libelle

 * @param {string} classe

 * @param {PcgType} type

 */

function c(numero, libelle, classe, type) {

  return { numero, libelle, classe, type };

}



function mergeCatalogRows(...groups) {

  const byNumero = new Map();

  for (const rows of groups) {

    for (const row of rows || []) {

      if (!row?.numero) continue;

      byNumero.set(row.numero, row);

    }

  }

  return [...byNumero.values()].sort((a, b) =>

    String(a.numero).localeCompare(String(b.numero), 'fr', { numeric: true }),

  );

}



/** PCG complet ANC 2026 + sous-comptes TVA (445710xx / 445660xx) et ventes (701/704/706/707). */

export const PCG_CATALOG_FULL = mergeCatalogRows(

  buildPcg2026CatalogEntries(),

  sousComptesPcgPourCatalogue().map((row) =>

    c(row.numero, row.libelle, row.classe, row.type),

  ),

);



/** Comptes spécifiques par profil fiscal (ajoutés au catalogue complet). */

export const PCG_PROFILE_EXTRA = {

  BIC: [],

  BNC: [c('604100', 'Achats de prestations BNC', '6', 'charge')],

  BA: [c('602100', 'Achats stockés — produits agricoles', '6', 'charge')],

  RFONC: [c('613100', 'Locations immobilières RFONC', '6', 'charge')],

  Association: [

    c('740100', 'Subventions versées par l’État', '7', 'produit'),

    c('740200', 'Subventions versées par collectivités', '7', 'produit'),

  ],

};



export const PCG_CLASS_LABELS = {

  '1': 'Classe 1 — Comptes de capitaux',

  '2': 'Classe 2 — Comptes d’immobilisations',

  '3': 'Classe 3 — Comptes de stocks',

  '4': 'Classe 4 — Comptes de tiers',

  '5': 'Classe 5 — Comptes financiers',

  '6': 'Classe 6 — Comptes de charges',

  '7': 'Classe 7 — Comptes de produits',

};



export const PCG_TYPE_LABELS = {

  actif: 'Actif',

  passif: 'Passif',

  charge: 'Charge',

  produit: 'Produit',

  tresorerie: 'Trésorerie',

};


