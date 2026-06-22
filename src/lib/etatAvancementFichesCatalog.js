/**
 * Catalogue v4 — tâches cabinet EC (IDs stables + échéances + saisie mensuelle).
 */

import { enrichCatalogWithEcheance } from './etatAvancementEcheances.js';

export const ETAT_AVANCEMENT_CATALOG_VERSION = 4;

/** @param {string} prefix @param {string} label */
export function labelToStableId(prefix, label) {
  const slug = String(label || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 72);
  return `${prefix}_${slug || 'ligne'}`;
}

/** @param {string} prefix @param {readonly string[]} labels */
export function catalogItems(prefix, labels) {
  const seen = new Set();
  return labels.map((label) => {
    let id = labelToStableId(prefix, label);
    if (seen.has(id)) {
      let n = 2;
      while (seen.has(`${id}_${n}`)) n += 1;
      id = `${id}_${n}`;
    }
    seen.add(id);
    return { id, label };
  });
}

/** Libellés v1 (index social_000 …) — pour migration des coches existantes. */
export const LEGACY_V1_SOCIAL_LABELS = [
  'Réception Données Paie',
  'Envoi Courrier Relance Documents',
  'Saisie Bulletins de Paie Mensuel',
  'Envoi Bulletins de Paie aux clients Mensuel',
  'Duplicata Bulletin de Paie',
  'Bulletin Refait',
  'Classement Mensuel',
  'Saisie bulletins dans Compta Mensuel',
  'Traitement Charges sociales DUCS URSSAF Mensuel',
  'Traitement Charges sociales DUCS URSSAF Trimestriel',
  'Traitement Charges sociales DUCS URSSAF Annuel',
  'Traitement Charges sociales DUCS RETRAITE Mensuel',
  'Traitement Charges sociales DUCS RETRAITE Trimestriel',
  'Traitement Charges sociales DUCS RETRAITE Annuel',
  'Traitement Charges sociales DUCS PREVOYANCE Mensuel',
  'Traitement Charges sociales DUCS PREVOYANCE Trimestriel',
  'Traitement Charges sociales DUCS PREVOYANCE Annuel',
  'Envoi Charges Sociales aux clients',
  'Paiement Charges Sociales',
  'Réponse du client',
  'Traitement DSN',
  'Envoi DSN',
  'Traitement Dossier Mutuelle',
  'Traitement Dossier Prévoyance',
  'Traitement Taxe sur les Salaires Mensuel',
  'Traitement Taxe sur les Salaires Trimestriel',
  'Traitement Taxe sur les Salaires Annuel',
  'Attestation Emploi',
  'Certificat de travail',
  'Solde de tout compte',
  'Attestation Pole Emploi',
  'Chancellerie Diverses',
  'MAJ Régistre du Personnel',
  'Archivage Dossier Annuel',
  'Restitution documents aux clients',
  'Contrôle URSSAF',
  'Contrôle CAISSE DE RETRAITE',
  'Contrôle CAISSE PREVOYANCE',
];

export const LEGACY_V1_COMPTABLE_LABELS = [
  'Réception pièces clients',
  'Classement pièces',
  'Saisie Achats',
  'Saisie Ventes',
  'Saisie Banque',
  'Saisie Opérations Diverses',
  'Rapprochement Bancaire effectués',
  'Lettrage des comptes',
  'Révision des comptes',
  'Envoi Courrier Relance Documents',
  'Réponse du client',
  'Traitement et MAJ Dossiers',
  'Archivage documents',
  'Contrôle Fiscal',
  'Chancellerie Diverses',
  'Restitution documents aux clients',
  'Saisie écriture des comptes',
  'Saisie données fiscales',
];

export const LEGACY_V1_JURIDIQUE_LABELS = [
  'Saisie Information Associés',
  'Saisie Données Comptables',
  'Traitement AGO',
  'Traitement AGE',
  'Envoi Dossier signature client',
  'Retour Dossier après signature',
  'Envoi Dossier greffe du Tribunal',
  'Chancellerie diverses',
  'Dossier de Constitution de Société',
  'Dossier de Modification de Société',
  'Dossier de Radiation de Société',
  'Tâche accueil physique',
  'Tâche téléphonique',
  'Secrétariat',
  'Gestion du courrier',
  'Organisation des rdv et déplacements',
  'Gestion des agendas',
  'Suivi et classement de dossiers',
  'Préparation des plaidoiries',
  'Préparation des dossiers clients',
  'Secrétariat juridique',
];

/** Social / paie — cabinet EC */
export const SOCIAL_LABELS_V2 = [
  ...LEGACY_V1_SOCIAL_LABELS,
  'DPAE — déclaration préalable à l\'embauche',
  'Affiliation salarié (URSSAF, retraite, prévoyance)',
  'Radiation salarié — organismes',
  'DSN événementielle (embauche, fin de contrat, suspension)',
  'Visite médicale — convocation / suivi',
  'DUERP — document unique (évaluation des risques)',
  'BDESE — base données économiques, sociales et environnementales',
  'Entretiens professionnels — campagne annuelle',
  'Index égalité femmes-hommes (déclaration)',
  'Bilan social (préparation / dépôt si seuil)',
  'Déclaration formation professionnelle (OPCO)',
  'Taxe d\'apprentissage / contribution formation',
  'Registre unique du personnel — tenue et MAJ',
  'Absences AT/MP — déclaration et suivi',
  'Élections CSE / mandats (si applicable)',
  'Accords d\'entreprise — dépôt TéléAccords',
  'Télétravail — accord ou charte',
  'Contrôle médecine du travail',
  'Solde de repos / compteur (suivi)',
  'Attestation fiscale salaire (IFU salariés)',
];

/** Comptabilité générale — cabinet EC */
export const COMPTABLE_LABELS_V2 = [
  ...LEGACY_V1_COMPTABLE_LABELS,
  'Situation intermédiaire / reporting mensuel client',
  'Tableau de bord client — envoi soldes',
  'Cut-off clôture (charges et produits)',
  'Inventaire physique / stocks',
  'Provisions et dépréciations',
  'Écritures d\'inventaire',
  'Amortissements et dérogatoires',
  'Écritures de clôture (CCA, PCA, FNP, FAE)',
  'À-nouveaux / réouverture exercice',
  'Export FEC et contrôle administrable',
  'Paramétrage plan comptable et auxiliaires',
  'Rapprochement tiers clients et fournisseurs',
  'Pointage TVA déductible / collectée',
  'Immobilisations — entrées, sorties, cessions',
  'Crédit-bail / leasing — suivi comptable',
  'Notes de synthèse / dossier de travail',
  'Plaquette — comptes annuels (préparation)',
  'Facturation électronique — réception et archivage',
  'Conformité dématérialisation des factures',
  'Contrôle marge / seuils dirigeant (si applicable)',
];

/** Fiscal — spécifique cabinet EC (nouvelle fiche v2) */
export const FISCAL_LABELS_V2 = [
  'Déclaration TVA — régime réel (CA3) mensuelle ou trimestrielle',
  'Déclaration TVA — CA12 et acomptes (si applicable)',
  'DEB / DES / EMEBI — échanges intracommunautaires',
  'Déclaration de résultat IS (formulaire 2065)',
  'Liasse fiscale et EDI-TDFC',
  'Acomptes IS — calcul et télépaiement',
  'CVAE — déclaration et paiement',
  'CFE — cotisation foncière des entreprises',
  'IFU 2561 — revenus de capitaux mobiliers',
  'IFU 2562 — honoraires et autres revenus',
  'Déclaration 2777 — prélèvement 12,8 % sur dividendes',
  'Taxe sur les véhicules de société (TVS)',
  'Taxe sur les salaires (cadre déclaratif fiscal)',
  'Crédit d\'impôt recherche / innovation — dossier',
  'Crédit d\'impôt apprentissage / formation',
  'Rescrit fiscal / demande d\'accord préalable',
  'Contrôle fiscal — préparation et réponses',
  'Option régime IS / IR — suivi et arbitrage',
  'Intégration fiscale / groupe IS (si applicable)',
  'Prix de transfert — documentation (si seuil)',
  'Retenues à la source — déclaration et paiement',
  'Déclarations locales / taxes additionnelles',
  'TVA sur encaissements — option et suivi',
  'Franchise en base TVA — contrôle seuils',
];

/** Juridique / formalités — cabinet EC */
export const JURIDIQUE_LABELS_V2 = [
  ...LEGACY_V1_JURIDIQUE_LABELS,
  'Registre des bénéficiaires effectifs (RBE)',
  'Dépôt des comptes annuels au greffe',
  'Publication annonce légale (JAL / BODACC)',
  'Rapport de gestion — préparation et dépôt',
  'Tableau des conventions réglementées',
  'Registre des décisions (tenue)',
  'Lettre de mission expert-comptable — renouvellement',
  'LCB-FT — identification client (KYC)',
  'Archivage légal 10 ans (comptable et social)',
  'Pouvoirs et délégations — mise à jour',
  'Cession de parts / agrément associés',
  'Pacte d\'associés — suivi',
  'Statuts mis à jour post-AGO',
  'Transformation de forme sociale',
  'Fusion / scission — formalités',
  'Coordination commissaire aux comptes',
  'RGPD — registre des traitements / DPA',
  'Mise en demeure / contentieux (suivi)',
];

export const ETAT_AVANCEMENT_SECTION_KEYS = ['social', 'comptable', 'fiscal', 'juridique'];

export const ETAT_AVANCEMENT_SOCIAL_ITEMS = enrichCatalogWithEcheance(
  catalogItems('social', SOCIAL_LABELS_V2)
);
export const ETAT_AVANCEMENT_COMPTABLE_ITEMS = enrichCatalogWithEcheance(
  catalogItems('comptable', COMPTABLE_LABELS_V2)
);
export const ETAT_AVANCEMENT_FISCAL_ITEMS = enrichCatalogWithEcheance(
  catalogItems('fiscal', FISCAL_LABELS_V2)
);
export const ETAT_AVANCEMENT_JURIDIQUE_ITEMS = enrichCatalogWithEcheance(
  catalogItems('juridique', JURIDIQUE_LABELS_V2)
);
