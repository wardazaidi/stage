# Documentation WARDA / FINAXIS — index général

**Produit :** Application de Gestion Administrative & Comptable (code **FINAXIS**, déploiement **WARDA**)  
**Version application :** v25.13 · **Notice Comptabilité :** v25.14 · **Mai 2026**

Ce dossier est la **documentation canonique** du projet. Toute évolution fonctionnelle majeure doit y être reflétée.

---

## Par où commencer ?

| Profil | Document recommandé |
|--------|---------------------|
| Direction / maîtrise d’ouvrage | [CAHIER_DES_CHARGES.md](./CAHIER_DES_CHARGES.md) |
| Utilisateur métier | [CONSEILS_UTILISATION.md](./CONSEILS_UTILISATION.md) puis notices par famille |
| Intégrateur / développeur | [RELATIONS_FONCTIONNELLES.md](./RELATIONS_FONCTIONNELLES.md), [MCD.md](./MCD.md), [RELATIONS_DONNEES.md](./RELATIONS_DONNEES.md), [BASE_DE_DONNEES.md](./BASE_DE_DONNEES.md), [ROADMAP_EVOLUTIONS.md](./ROADMAP_EVOLUTIONS.md) |
| Feuille de route produit | Vue HUB **Évolutions & suggestions** ou [ROADMAP_EVOLUTIONS.md](./ROADMAP_EVOLUTIONS.md) |
| Vue d’ensemble des écrans | [CATALOGUE_MODULES.md](./CATALOGUE_MODULES.md) |

---

## Fichiers racine (`docs/`)

| Fichier | Contenu |
|---------|---------|
| [CAHIER_DES_CHARGES.md](./CAHIER_DES_CHARGES.md) | Cahier des charges hyper détaillé : objectifs, périmètre, acteurs, règles, NFR, recette |
| [CATALOGUE_MODULES.md](./CATALOGUE_MODULES.md) | Liste exhaustive des modules (id, titre, catégorie, version notice) |
| [RELATIONS_FONCTIONNELLES.md](./RELATIONS_FONCTIONNELLES.md) | Liens entre modules, flux de données, dépendances exercice / GED / compta |
| [CONSEILS_UTILISATION.md](./CONSEILS_UTILISATION.md) | Bonnes pratiques, parcours types, pièges à éviter |
| [MCD.md](./MCD.md) | Modèle conceptuel de données |
| [RELATIONS_DONNEES.md](./RELATIONS_DONNEES.md) | Relations logiques et mapping technique |
| [ROADMAP_EVOLUTIONS.md](./ROADMAP_EVOLUTIONS.md) | Évolutions suggérées et à venir par module (NDF, IK, compta…) |
| [BASE_DE_DONNEES.md](./BASE_DE_DONNEES.md) | Création PostgreSQL complète, tables, init, import |
| [README_DOCS.txt](./README_DOCS.txt) | Mode d’emploi rapide de ce dossier |

---

## Notices détaillées par famille (`docs/notices/`)

Chaque notice reprend les modules de la vue **Modules** (HUB), alignés sur `src/config/viewRegistry.js` et `src/data/moduleNoticeVersions.json`.

| Notice | Famille |
|--------|---------|
| [01-espace-synthese.md](./notices/01-espace-synthese.md) | Espace & synthèse |
| [02-donnees-societe.md](./notices/02-donnees-societe.md) | Données société |
| [03-etablissements-participations.md](./notices/03-etablissements-participations.md) | Établissements & participations |
| [04-exercices.md](./notices/04-exercices.md) | Exercices |
| [05-commercial-fiscal.md](./notices/05-commercial-fiscal.md) | Commercial & fiscal étendu |
| [06-documents-echanges.md](./notices/06-documents-echanges.md) | Documents & échanges de fichiers |
| [07-pilotage-echeances.md](./notices/07-pilotage-echeances.md) | Pilotage & échéances |
| [08-outils-controle.md](./notices/08-outils-controle.md) | Outils & contrôle |
| [09-messagerie-acces.md](./notices/09-messagerie-acces.md) | Messagerie, notifications & accès externes |
| [10-historique-sauvegarde.md](./notices/10-historique-sauvegarde.md) | Historique & sauvegarde |
| [11-parametrage-avance.md](./notices/11-parametrage-avance.md) | Paramétrage avancé |
| [12-compte-administration.md](./notices/12-compte-administration.md) | Compte & administration |
| [13-aide-produit.md](./notices/13-aide-produit.md) | Aide produit |

---

## Règles de maintenance

1. **Une source de vérité** : les descriptions courtes du catalogue Modules dans l’app viennent de `viewRegistry.js` ; les versions affichées de `moduleNoticeVersions.json`.
2. **Cohérence** : toute nouvelle vue → entrée dans le catalogue, notice de famille, paragraphe au cahier des charges si périmètre contractuel.
3. **Marque** : utiliser **WARDA** pour le nom de déploiement / communication utilisateur ; **FINAXIS** pour le code produit technique si besoin.

---

*Dernière mise à jour documentation : Mai 2026 — v25.13*
