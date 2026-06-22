/**
 * Registre des vues du dashboard (aligné sur les ids legacy : showView / dashboard.html).
 * Chaque entrée : titre, icône, segment d’URL, description fonctionnelle, catégorie et ordre d’affichage.
 */

/** Ordre des familles de modules dans la barre latérale et la vue « Modules ». */
export const VIEW_MODULE_CATEGORY_ORDER = [
  'espace',
  'societe',
  'reseau',
  'exercices',
  'commercial',
  'documents',
  'pilotage',
  'outils',
  'messagerie',
  'historique-sauvegarde',
  'parametrage',
  'admin-compte',
  'aide',
];

/** Libellés français des catégories. */
export const VIEW_MODULE_CATEGORY_LABELS = {
  espace: 'Espace & synthèse',
  societe: 'Données société',
  reseau: 'Établissements & participations',
  exercices: 'Exercices',
  commercial: 'Commercial & fiscal étendu',
  documents: 'Documents & échanges de fichiers',
  pilotage: 'Pilotage & échéances',
  outils: 'Outils & contrôle',
  messagerie: 'Messagerie, notifications & accès externes',
  'historique-sauvegarde': 'Historique & sauvegarde',
  parametrage: 'Paramétrage avancé',
  'admin-compte': 'Compte & administration',
  aide: 'Aide produit',
};

export const VIEW_CONFIG = {
  maSocieteModules: {
    title: 'Modules',
    icon: '🧩',
    path: 'maSocieteModules',
    category: 'espace',
    order: 1,
    description:
      'Catalogue des vues du dossier : notice et version par module (moduleNoticeVersions.json). Jalons récents : Comptabilité générale v25.14 (immobilisations PCG, plan par année), GED Documents v25.08, Messagerie v25.09, gestion commerciale v25.08. Version produit v25.13. Zone centrale pleine hauteur du HUB ; repères champs : vert = valide, rouge = à compléter.',
  },
  dashboardAnalytics: {
    title: 'Tableau de bord',
    icon: '📈',
    path: 'dashboardAnalytics',
    category: 'espace',
    order: 2,
    description:
      'Synthèse visuelle : indicateurs clés, tendances et priorités pour suivre la santé du dossier et les actions à mener.',
  },
  statistiques: {
    title: 'Statistiques',
    icon: '📉',
    path: 'statistiques',
    category: 'pilotage',
    order: 59,
    description:
      'Indicateurs agrégés : évolution par exercice (établissements réseau, factures, devis, articles, avoirs) pour la société HUB courante ; répartitions forme juridique, type d’imposition et états de factures sur l’ensemble des sociétés du compte.',
  },
  juridique: {
    title: 'Juridique',
    icon: '⚖️',
    path: 'juridique',
    category: 'societe',
    order: 10,
    description:
      'Identité légale de la société : forme, capital, SIRET/RNA, siège, durée et autres références juridiques du dossier. Sauvegarde automatique (pastille d’état, délai dans Délais & paramètres).',
  },
  social: {
    title: 'Social',
    icon: '👷',
    path: 'social',
    category: 'societe',
    order: 11,
    description:
      'Données RH et sociales : effectifs, rémunérations, cotisations et obligations déclaratives liées au personnel. Sauvegarde automatique lorsque la gestion des salariés est activée.',
  },
  fiscal: {
    title: 'Fiscal',
    icon: '💰',
    path: 'fiscal',
    category: 'societe',
    order: 12,
    description:
      'Cadre fiscal du dossier : régimes d’imposition, TVA, IS/IR, échéances et montants utiles aux déclarations. Sauvegarde automatique à la saisie.',
  },
  comptabiliteGenerale: {
    title: 'Comptabilité générale',
    icon: '📒',
    path: 'comptabiliteGenerale',
    category: 'commercial',
    order: 38,
    description:
      'Plan PCG ANC 2026, journal, lettrage, grand livre (dupliquer/extourner), rapprochement 512, balance, saisie achats/ventes/OD/trésorerie, brouillard Périodiques / Immobilisations / Emprunts (immo : comptes 2/28/681 strictement PCG, plan global par année, registre + fiche), import journal, export CSV.',
  },
  associes: {
    title: 'Associés',
    icon: '👥',
    path: 'associes',
    category: 'societe',
    order: 13,
    description:
      'Actionnaires ou associés : parts, mandats, coordonnées et éléments de représentation. Sauvegarde automatique (liste et fiche en édition).',
  },
  vehicules: {
    title: 'Véhicules',
    icon: '🚗',
    path: 'vehicules',
    category: 'societe',
    order: 14,
    description:
      'Parc automobile et trajets : immatriculations, usage professionnel, frais et contrôles administratifs. Sauvegarde automatique du parc.',
  },
  etablissements: {
    title: 'Établissements',
    icon: '🏢',
    path: 'etablissements',
    category: 'reseau',
    order: 19,
    description:
      'Siège et établissements secondaires (vue native), onglets Participations et Filiales natifs. Sauvegarde automatique des tableaux. Liaisons SIRET dans Liens des sociétés.',
  },
  participations: {
    title: 'Participations',
    icon: '📌',
    path: 'participations',
    category: 'reseau',
    order: 20,
    sidebarHidden: true,
    description:
      'Participations hors filiales : société, forme, SIREN/SIRET, pourcentages capital et vote, rôle — vue native hub. Sauvegarde automatique. Filiales au rôle « filiale » : onglet Filiales.',
  },
  filiales: {
    title: 'Filiales',
    icon: '🏛️',
    path: 'filiales',
    category: 'reseau',
    order: 21,
    sidebarHidden: true,
    description:
      'Filiales (participations au rôle filiale) — tableau hub natif, sauvegarde automatique, également sous Établissements.',
  },
  etatAvancementFiches: {
    title: "État d'avancement",
    icon: '✅',
    path: 'etatAvancementFiches',
    category: 'reseau',
    order: 21.5,
    description:
      'Suivi par entité (siège, participations, filiales) : fiches sociale, comptable, fiscale et juridique — tableau mensuel Jan–Déc (catalogue v4), coches par mois. Sauvegarde automatique.',
  },
  liensEtablissements: {
    title: 'Liens des sociétés',
    icon: '🔗',
    path: 'liensEtablissements',
    category: 'reseau',
    order: 22,
    description:
      'Réseau des sociétés à part entière : tableau unique (siège, établissements, participations orphelines) ; filtres et recherche. Les lignes mises en file pour une liaison manuelle SIRET disparaissent d’ici et ne sont visibles que dans « Lier les sociétés » jusqu’à la finalisation. Automatisation : mise en file de tout le visible éligible + ouverture de « Lier », et retrait en masse du visible ; bandeau dédié. Déliage en masse du lien vers le SIRET siège sur les lignes concernées (aperçu du périmètre filtre/recherche). Rattachement auto siège pour secondaires même SIREN ; participation/filiale selon règles fiscales.',
  },
  lierSiret: {
    title: 'Lier les sociétés (SIRET)',
    icon: '🔗',
    path: 'lierSiret',
    category: 'reseau',
    order: 23,
    description:
      'Liste des sociétés en attente de liaison (retirées du tableau « Liens des sociétés » le temps de la file) ; assistant SIRET avec numéro déjà présent dans le dossier. Automatisation : liaison en masse de toutes les lignes en file vers le SIRET siège (confirmation), retrait en masse du visible de la file, déliage en masse du lien siège sur les fiches concernées ; évitement de conflit avec l’assistant ouvert. Après succès d’une liaison, les lignes concernées quittent la file et retrouvent la vue Liens.',
  },
  lierEtablissementSociete: {
    title: 'Lier établissement (redirection)',
    icon: '🔗',
    path: 'lierEtablissementSociete',
    category: 'reseau',
    order: 24,
    sidebarHidden: true,
    description:
      'Redirige vers la vue Lier les sociétés — assistant de liaison SIRET (URL historique conservée).',
  },
  exercices: {
    title: 'Exercices',
    icon: '📊',
    path: 'exercices',
    category: 'exercices',
    order: 30,
    description:
      'Vue unique : liste des périodes, actions (clôture, enchaînements), inventaire des données par exercice. Édition des métadonnées d’un exercice : sauvegarde automatique (sans confirmation).',
  },
  exerciceActions: {
    title: 'Actions sur l’exercice',
    icon: '📊',
    path: 'exerciceActions',
    category: 'exercices',
    order: 31,
    sidebarHidden: true,
    description:
      'Fusionné dans Exercices (onglet Actions). URL historique redirigée.',
  },
  exerciceCompletionIncomplete: {
    title: 'Exercice incomplet',
    icon: '⚠️',
    path: 'exerciceCompletionIncomplete',
    category: 'exercices',
    order: 32,
    sidebarHidden: true,
    description:
      'Fusionné dans Exercices (onglet Complétion). URL historique redirigée.',
  },
  gestionDonneesExercices: {
    title: 'Données exercices',
    icon: '📊',
    path: 'gestionDonneesExercices',
    category: 'exercices',
    order: 33,
    sidebarHidden: true,
    description:
      'Fusionné dans Exercices (onglet Données). URL historique redirigée.',
  },
  gestionCommerciale: {
    title: 'Gestion commerciale',
    icon: '📦',
    path: 'gestionCommerciale',
    category: 'commercial',
    order: 40,
    description:
      'Vue native React : articles, devis (Brouillon → Transmis → Validé), factures (Brouillon → Validée → Envoyée), cycle acompte/solde, avoirs total/partiel (statuts Émis / Comptabilisé). Archivage GED Ventes à la transmission, l’envoi et l’émission ; aperçu HTML enrichi (émetteur, client, TVA, IBAN). Paramètres exercice (BC, règlement). Jeu démo intégré au compte DEMO. Clients hors siège — Siège & établissements.',
  },
  taxesImpots: {
    title: 'Taxes & impôts',
    icon: '📄',
    path: 'taxesImpots',
    category: 'commercial',
    order: 41,
    description:
      'Suivi des impôts et taxes récurrents : bases, échéanciers et états de versement pour anticiper les obligations.',
  },
  fraisKilometriques: {
    title: 'Frais kilométriques',
    icon: '🛣️',
    path: 'fraisKilometriques',
    category: 'commercial',
    order: 42,
    description:
      'Barème et saisie des indemnités kilométriques : validation mensuelle, document type facture par mois civil, archivage GED (Achats › Frais kilométriques › Documents mensuels IK) à la validation. Aperçu imprimable, badge GED. Hors IK : Notes de frais.',
  },
  notesDeFrais: {
    title: 'Notes de frais',
    icon: '🧾',
    path: 'notesDeFrais',
    category: 'commercial',
    order: 43,
    description:
      'Document unique par exercice (Brouillon → Validée → Envoyée) : lignes de dépenses, cycle de remboursement, export CSV. À la transmission, archivage GED obligatoire (Achats › Notes de frais). Modalités bancaires en sauvegarde auto. IK : Frais kilométriques.',
  },
  documents: {
    title: 'GED — Documents',
    icon: '🗂️',
    path: 'documents',
    category: 'documents',
    order: 50,
    description:
      'GED par code exercice et plan OEC. Pièces générées par les modules archivées en PDF. Filtre rubriques, sélection multiple, e-mail (objet = nom de fichier). Prévisualisation PDF, images, HTML, texte.',
  },
  documentsGen: {
    title: 'Génération de documents',
    icon: '📑',
    path: 'documentsGen',
    category: 'documents',
    order: 51,
    description:
      'Production de courriers et modèles métier : aperçu, variables de fusion. Éditeur de modèle : sauvegarde automatique.',
  },
  export: {
    title: 'Export',
    icon: '📤',
    path: 'export',
    legacyIframe: false,
    category: 'documents',
    order: 52,
    description:
      'Vue React : export JSON du dossier courant, export agrégé super-admin, liste des comptes en CSV ou JSON ; boutons vers PDF / Excel multi-feuilles si le gestionnaire legacy exportManager est disponible dans la session.',
  },
  importExcel: {
    title: 'Import Excel',
    icon: '📥',
    path: 'importExcel',
    legacyIframe: false,
    category: 'documents',
    order: 53,
    description:
      'Vue React : téléchargement de modèles .xlsx (SheetJS), import sociétés, associés ou journal compta ; import journal sans modification du plan PCG ; files d’attente hub ; validation dans Imports en attente ; lien vers Export pour les extractions.',
  },
  importsEnAttente: {
    title: 'Imports en attente',
    icon: '⏳',
    path: 'importsEnAttente',
    legacyIframe: false,
    category: 'documents',
    order: 54,
    description:
      'Vue React : tableau des lots issus d’Excel (associés, établissements, participations, utilisateurs sans compte, etc.) ; lecture hub, suppression de ligne ou confirmation vers les vues métier correspondantes.',
  },
  calendrier: {
    title: 'Calendrier fiscal',
    icon: '📅',
    path: 'calendrier',
    category: 'pilotage',
    order: 60,
    description:
      'Vision mensuelle des obligations TVA, sociales et fiscales avec jalons calculés pour le dossier courant.',
  },
  calendrierTaches: {
    title: 'Tâches & échéances',
    icon: '🔔',
    path: 'calendrierTaches',
    category: 'pilotage',
    order: 61,
    description:
      'Listes des actions à venir ou en retard : synthèse opérationnelle complémentaire au calendrier mural.',
  },
  workflow: {
    title: 'Workflow',
    icon: '📋',
    path: 'workflow',
    category: 'pilotage',
    order: 62,
    description:
      'Demandes d’approbation et validations métier : circuit, états et traçabilité des décisions.',
  },
  diagnostic: {
    title: 'Diagnostic',
    icon: '🔍',
    path: 'diagnostic',
    category: 'outils',
    order: 70,
    description:
      'Contrôles automatiques d’intégrité : anomalies, incohérences et pistes de correction rapide sur le dossier.',
  },
  donneesIncompletes: {
    title: 'Données incomplètes',
    icon: '⚠️',
    path: 'donneesIncompletes',
    category: 'outils',
    order: 71,
    description:
      'Recensement ciblé des champs vides ou insuffisants pour débloquer complétude et exports.',
  },
  calculatrice: {
    title: 'Calculatrice',
    icon: '🧮',
    path: 'calculatrice',
    category: 'outils',
    order: 72,
    description:
      'Mini simulateurs TVA, IS/IR et charges pour tester des montants sans modifier les données du dossier.',
  },
  comparaison: {
    title: 'Comparaison',
    icon: '🔄',
    path: 'comparaison',
    category: 'outils',
    order: 73,
    description:
      'Analyse N vs N-1 sur juridique, social, fiscal ou associés pour suivre l’évolution entre deux exercices.',
  },
  connexionsHistorique: {
    title: 'Historique des connexions',
    icon: '🔌',
    path: 'connexionsHistorique',
    category: 'outils',
    order: 74,
    description:
      'Journal technique des connexions et sessions : audit léger pour la supervision des accès au dossier.',
  },
  messagerie: {
    title: 'Messagerie',
    icon: '✉️',
    path: 'messagerie',
    category: 'messagerie',
    order: 79,
    description:
      'Centre unifié : notifications in-app (priorités, lecture, inter-espaces) et envois e-mail à confirmer (identifiants, mots de passe, accès). Transmission via votre messagerie sécurisée — aucun serveur d’envoi WARDA.',
  },
  notifications: {
    title: 'Notifications',
    icon: '🔔',
    path: 'notifications',
    category: 'messagerie',
    order: 80,
    sidebarHidden: true,
    description:
      'Alias vers Messagerie (onglet Notifications). Conservé pour les liens et notifications métier existants.',
  },
  accesExterne: {
    title: 'Accès externes',
    icon: '🔐',
    path: 'accesExterne',
    category: 'messagerie',
    order: 81,
    description:
      'Partages contrôlés avec des tiers : jetons, durées et périmètre. Modification d’un accès existant : sauvegarde automatique ; création : bouton « Accorder l’accès ».',
  },
  sauvegarde: {
    title: 'Sauvegarde',
    icon: '💾',
    path: 'sauvegarde',
    category: 'historique-sauvegarde',
    order: 90,
    description:
      'Points de restauration locaux : export/import JSON et gestion d’un historique limité de snapshots.',
  },
  historique: {
    title: 'Historique',
    icon: '🕐',
    path: 'historique',
    category: 'historique-sauvegarde',
    order: 91,
    description:
      'Journal local des changements de champs (modificationHistory), comme history-manager.js : filtres et recherche sur les anciennes / nouvelles valeurs.',
  },
  historiqueModifications: {
    title: 'Historique des modifications',
    icon: '📜',
    path: 'historiqueModifications',
    category: 'historique-sauvegarde',
    order: 92,
    description:
      'Journal d’audit métier (finaxis_audit) : connexions, comptes, sociétés, exercices — distinct du journal champ à champ « Historique ».',
  },
  parametres: {
    title: 'Paramètres',
    icon: '⚙️',
    path: 'parametres',
    category: 'parametrage',
    order: 100,
    description:
      'Centre de pilotage du dossier : RH (activation vue sociale), menus structure (associés, établissements, participations), modules titres/champs/À propos, premiers numéros gestion commerciale par exercice et accès rapides (liens SIRET, diagnostic, sauvegarde…). Thème couleurs et stockage fichier restent sur la vue legacy dashboard.html.',
  },
  delaisParametres: {
    title: 'Délais & paramètres',
    icon: '⏱️',
    path: 'delaisParametres',
    category: 'parametrage',
    order: 101,
    description:
      'Temporisations applicatives : toasts, délai de sauvegarde automatique (auto-save), notifications — réservé aux profils habilités ; enregistrement immédiat à chaque changement.',
  },
  customTitles: {
    title: 'Titres personnalisés',
    icon: '✏️',
    path: 'customTitles',
    category: 'parametrage',
    order: 102,
    description:
      'Renommage des libellés de modules pour votre compte. Sauvegarde automatique de la grille (sans bouton par ligne).',
  },
  fieldsConfiguration: {
    title: 'Configuration des champs',
    icon: '📋',
    path: 'fieldsConfiguration',
    category: 'parametrage',
    order: 103,
    description:
      'Règles de saisie fines : visibilité, ordre et niveau d’exigence par champ (super-admin). Édition JSON : sauvegarde automatique.',
  },
  gestionChamps: {
    title: 'Gestion des champs',
    icon: '📝',
    path: 'gestionChamps',
    category: 'parametrage',
    order: 104,
    description:
      'Dictionnaire technique des champs : métadonnées, liaisons aux vues et maintenance du référentiel.',
  },
  profile: {
    title: 'Mon profil',
    icon: '👤',
    path: 'profile',
    legacyIframe: true,
    category: 'admin-compte',
    order: 110,
    description:
      'Identité personnelle, coordonnées, sécurité du compte et synthèse de vos habilitations.',
  },
  utilisateursMaSociete: {
    title: 'Utilisateurs Ma Société',
    icon: '👥',
    path: 'utilisateursMaSociete',
    category: 'admin-compte',
    order: 111,
    description:
      'Vue React native : création et gestion des collaborateurs rattachés au dirigeant de la société courante, droits par module, statuts de compte. Compte démo `demo@demo.com` : six collaborateurs visibles après seed ; réparation automatique du rattachement (`createdBy`) et resynchronisation IndexedDB. Rafraîchissement de la liste à l’ouverture de la vue.',
  },
  gestionComptes: {
    title: 'Gestion des comptes',
    icon: '👤',
    path: 'gestionComptes',
    category: 'admin-compte',
    order: 112,
    description:
      'Console étendue sur les comptes utilisateurs : statuts, réinitialisations et opérations de supervision.',
  },
  workspaceAssignment: {
    title: 'Espaces société',
    icon: '🗂️',
    path: 'workspaceAssignment',
    category: 'admin-compte',
    order: 113,
    description:
      'Registre des espaces société (IndexedDB `FinaxisAppRegistry` → `platformWorkspaces`). Onglet Attribution : cases à cocher par collaborateur pour lier ou retirer les SIRET du dossier ; indicateur si aucun SIRET. Onglet Dupliquer portefeuille : copie des `linkedWorkspaceIds` d’un compte source vers une cible (listes filtrables, blocage si portefeuilles identiques). Notifications in-app aux personnes concernées. Super-admin : registre complet, création, export JSON. Migration depuis localStorage ou ancienne base `FinaxisPlatformWorkspaces`.',
  },
  administration: {
    title: 'Administration',
    icon: '🔧',
    path: 'administration',
    category: 'admin-compte',
    order: 114,
    description:
      'Espace réservé aux super-administrateurs pour les actions sensibles et la maintenance globale.',
  },
  evolutionsRoadmap: {
    title: 'Évolutions & suggestions',
    icon: '🗺️',
    path: 'evolutionsRoadmap',
    category: 'aide',
    order: 119,
    description:
      'Feuille de route produit : évolutions à venir et suggestions par module (priorités P0–P3, conseils). Focus notes de frais, indemnités kilométriques et comptabilité générale (ponts compta, FEC, clôture). Filtres, recherche, lien vers chaque module.',
  },
  about: {
    title: 'À propos',
    icon: 'ℹ️',
    path: 'about',
    category: 'aide',
    order: 120,
    description:
      'Présentation produit, version v25.13 dans le bandeau HUB et changelog détaillé. Jalon courant : immobilisations (saisie PCG, plan global par année). Jalons récents : périodiques/emprunts brouillard (v25.12), grand livre dupliquer/extourner (v25.11). Notices par module dans la vue Modules ; feuille de route dans Évolutions & suggestions.',
  },
};

/** Vues rendues en React natif (pas d’iframe legacy pour ces routes). */
export const NATIVE_ROUTE_VIEWS = [
  'messagerie',
  'accesExterne',
  'historiqueModifications',
  'associes',
  'juridique',
  'social',
  'fiscal',
  'comptabiliteGenerale',
  'maSocieteModules',
  'evolutionsRoadmap',
  'about',
  'dashboardAnalytics',
  'statistiques',
  'vehicules',
  'etablissements',
  'participations',
  'filiales',
  'etatAvancementFiches',
  'liensEtablissements',
  'lierSiret',
  'lierEtablissementSociete',
  'exercices',
  'exerciceActions',
  'exerciceCompletionIncomplete',
  'gestionDonneesExercices',
  'gestionCommerciale',
  'taxesImpots',
  'fraisKilometriques',
  'notesDeFrais',
  'documents',
  'documentsGen',
  'workflow',
  'calendrier',
  'calendrierTaches',
  'diagnostic',
  'donneesIncompletes',
  'calculatrice',
  'comparaison',
  'connexionsHistorique',
  'historique',
  'sauvegarde',
  'parametres',
  'delaisParametres',
  'customTitles',
  'fieldsConfiguration',
  'gestionChamps',
  'administration',
  'gestionComptes',
  'workspaceAssignment',
  'export',
  'importExcel',
  'importsEnAttente',
  /** Profil et vues legacy : iframe si `legacyIframe: true` dans VIEW_CONFIG. */
  'profile',
  'utilisateursMaSociete',
];

/** Alias d’URL / showView → id de route canonique */
export const VIEW_PATH_ALIASES = {
  maSociete: 'maSocieteModules',
  dossierPermanent: 'maSocieteModules',
  dossierParametres: 'parametres',
  dossierAssociesVehicules: 'associes',
  dossierOutilsAnalyse: 'workflow',
  /** Ancienne entrée menu « Annuaire sociétés » → même module que Établissements. */
  annuaireSocietes: 'etablissements',
  /** Fusion notifications → Messagerie (onglet inbox). */
  notifications: 'messagerie',
};

export const DEFAULT_VIEW = 'maSocieteModules';

const VIEW_ID_SET = new Set(Object.keys(VIEW_CONFIG));

const NATIVE_ROUTE_SET = new Set(NATIVE_ROUTE_VIEWS);

/**
 * Indique si un module est rendu en React natif (hors iframe `dashboard.html`).
 * Les routes avec `legacyIframe: true` restent pilotées par le shell React mais
 * affichent encore le legacy dans une iframe — elles ne sont pas « natives » au sens UI.
 */
export function isDashboardModuleNative(viewKey) {
  const canonical = normalizeDashboardViewId(viewKey);
  if (!NATIVE_ROUTE_SET.has(canonical)) return false;
  const cfg = VIEW_CONFIG[canonical];
  if (cfg?.legacyIframe) return false;
  return true;
}

/**
 * Liste des modules triés par catégorie puis ordre (pour sidebar et catalogue).
 */
export function listViewModulesSorted() {
  return Object.entries(VIEW_CONFIG)
    .map(([id, cfg]) => ({ id, ...cfg }))
    .filter((row) => !row.sidebarHidden)
    .sort((a, b) => {
      const ia = VIEW_MODULE_CATEGORY_ORDER.indexOf(a.category);
      const ib = VIEW_MODULE_CATEGORY_ORDER.indexOf(b.category);
      const ca = ia === -1 ? 999 : ia;
      const cb = ib === -1 ? 999 : ib;
      if (ca !== cb) return ca - cb;
      return (a.order ?? 0) - (b.order ?? 0);
    });
}

/**
 * Applique un ordre personnalisé (ids) sur une liste déjà triée par défaut : ids d’abord, puis le reste inchangé.
 * @param {{ id: string }[]} sortedRows
 * @param {string[]} orderIds
 */
export function applyModuleCustomOrder(sortedRows, orderIds) {
  if (!Array.isArray(sortedRows) || !sortedRows.length) return sortedRows || [];
  if (!Array.isArray(orderIds) || !orderIds.length) return sortedRows;
  const byId = new Map(sortedRows.map((r) => [r.id, r]));
  const seen = new Set();
  const out = [];
  for (const id of orderIds) {
    const row = byId.get(id);
    if (row) {
      out.push(row);
      seen.add(id);
    }
  }
  for (const row of sortedRows) {
    if (!seen.has(row.id)) out.push(row);
  }
  return out;
}

/**
 * Regroupe les lignes { id, ...cfg } par catégorie dans l’ordre métier défini.
 */
export function groupViewModulesByCategory(rows) {
  const list = rows || listViewModulesSorted();
  const map = new Map();
  for (const row of list) {
    const c = row.category || 'autres';
    if (!map.has(c)) map.set(c, []);
    map.get(c).push(row);
  }
  return VIEW_MODULE_CATEGORY_ORDER.filter((k) => map.has(k)).map((k) => ({
    category: k,
    label: VIEW_MODULE_CATEGORY_LABELS[k] || k,
    modules: map.get(k),
  }));
}

/**
 * Indique si un id de module est connu du routeur React (iframe ou vue native).
 */
export function isKnownDashboardModule(viewId) {
  const raw = String(viewId || '').trim();
  if (!raw) return false;
  const v = VIEW_PATH_ALIASES[raw] || raw;
  if (NATIVE_ROUTE_VIEWS.includes(v)) return true;
  return VIEW_ID_SET.has(v);
}

/**
 * Id de module canonique pour l’URL /dashboard/:id (fallback DEFAULT_VIEW si inconnu).
 */
export function normalizeDashboardViewId(viewId) {
  const raw = String(viewId || '').trim();
  if (!raw) return DEFAULT_VIEW;
  const v = VIEW_PATH_ALIASES[raw] || raw;
  if (NATIVE_ROUTE_VIEWS.includes(v)) return v;
  if (VIEW_ID_SET.has(v)) return v;
  return DEFAULT_VIEW;
}

/**
 * Chemin absolu React Router pour ouvrir un module depuis la barre verticale ou l’équivalent.
 */
export function getDashboardModuleHref(viewKey, query = null) {
  const canonical = normalizeDashboardViewId(viewKey);
  const cfg = VIEW_CONFIG[canonical];
  const segment = cfg?.path ?? canonical;
  let path = `/dashboard/${encodeURIComponent(segment)}`;
  if (query && typeof query === 'object') {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (v != null && String(v).trim() !== '') sp.set(k, String(v));
    }
    const qs = sp.toString();
    if (qs) path += `?${qs}`;
  }
  return path;
}

/**
 * Texte fonctionnel court (catalogue Modules, cartes UI) — sans la phrase technique HUB / React·iframe.
 */
export function getDashboardModuleDescription(viewId, config = VIEW_CONFIG[viewId]) {
  if (!config) return '';
  return String(config.description || '').trim();
}

/**
 * Notice détaillée d'un module/vue.
 */
export function getDashboardModuleNotice(viewId, config = VIEW_CONFIG[viewId]) {
  if (!config) return '';
  const explicit = String(config.description || '').trim();
  const title = String(config.title || viewId || 'Module').trim();
  const path = String(config.path || viewId || '').trim();
  const base =
    explicit ||
    `Accès à la vue ${title}${path ? ` (route /dashboard/${path})` : ''}.`;
  const canonical = normalizeDashboardViewId(viewId);
  const layoutNote =
    ' Affichage pleine zone centrale du HUB (toute la hauteur utile sous l’en-tête et la barre modules), défilement vertical si le contenu dépasse.';
  const tech = isDashboardModuleNative(canonical)
    ? ' Rendu natif React.'
    : ' Rendu via le cadre dossier historique intégré (iframe).';
  return `${base}${layoutNote}${tech}`;
}
