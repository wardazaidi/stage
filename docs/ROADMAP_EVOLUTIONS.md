# Feuille de route — évolutions & suggestions WARDA / FINAXIS

**Version document :** 1.0 · **Application :** v25.13 · **Mai 2026**

Ce document liste, **pour chaque module du HUB**, les évolutions suggérées ou à venir pour une utilisation **fluide et pleinement fonctionnelle**. La vue interactive **Évolutions & suggestions** (`/dashboard/evolutionsRoadmap`) reprend les priorités P0–P3 et les conseils ; le détail ci-dessous est la référence complète.

**Légende priorités :**

| Priorité | Signification |
|----------|----------------|
| **P0** | Bloquant pour la chaîne métier (ex. NDF sans compta) |
| **P1** | Fort gain fluidité / conformité |
| **P2** | Confort, automatisation secondaire |
| **P3** | Horizon / périmètre élargi |

**Légende statuts :** *Manquant* · *Partiel* (existe mais incomplet) · *Suggestion UX* · *Horizon*

---

## Conseils transverses (tous modules)

1. **Exercice actif** : toujours vérifier l’exercice en en-tête avant NDF, IK, GED ou compta.
2. **Chaîne GED → brouillard → comptabilisation** : archiver aux étapes métier, puis comptabiliser, puis contrôler au Diagnostic.
3. **Plan PCG** : fusion catalogue ANC + comptes mouvementés ; prérequis immobilisations et TVA.
4. **Sauvegarde JSON** avant import massif ou changement de paramètres.
5. **Droits** : accorder NDF, IK et Compta séparément dans Utilisateurs Ma Société.

---

## 1. Espace & synthèse

### Modules (`maSocieteModules`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Badge évolutions par carte | Planifié | Nombre d’items P0/P1 renvoyant vers la feuille de route |
| Filtre « modules incomplets » | Suggestion | Croiser avec Données incomplètes |
| Liens notices Markdown | Partiel | Ouvrir `docs/notices/` depuis la carte |

### Tableau de bord (`dashboardAnalytics`) — P1

| Évolution | Statut | Description |
|-----------|--------|-------------|
| KPI NDF / IK / compta | Manquant | Encours brouillard, mois IK non validés, rapprochements ouverts |
| Actions rapides | Suggestion | Boutons vers modules filtrés |
| Graphiques trésorerie | Horizon | Courbe 512 sur 12 mois |

---

## 2. Données société

### Juridique (`juridique`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Préremplissage INSEE / SIRENE | Horizon | API entreprise pour SIRET |
| Lien GED juridique | Suggestion | Dépôt statuts, K-bis depuis la fiche |
| Cohérence siège ↔ établissements | Partiel | Alerte si adresse divergente |

### Social (`social`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Export DSN préparatoire | Horizon | Structure données paie |
| Lien effectif ↔ compta 64x | À venir | OD paie automatiques |
| Tableau de bord social | Suggestion | Effectifs, masse salariale N/N-1 |

### Fiscal (`fiscal`) — P1

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Alimentation auto compta TVA | Manquant | Régime / assiette → onglet Contrôle TVA |
| Options → échéances calendrier | Partiel | Sync Taxes & impôts |
| Simulation IS / IR | Suggestion | Calculatrice enrichie |

### Associés (`associes`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Registre mouvements parts | Manquant | Historique cessions |
| Lien 456 / comptes courants | À venir | Pont compta |
| Export registre légal | Suggestion | PDF associés |

### Véhicules (`vehicules`) — P1

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Sync temps réel IK | Partiel | Rafraîchir listes sans rechargement |
| Alerte fin de leasing | Suggestion | Date fin contrat |
| Carte grise en GED | Manquant | Pièce jointe par véhicule |

### Comptabilité générale (`comptabiliteGenerale`) — **FOCUS P0**

Voir aussi la vue interactive (section la plus détaillée).

| Évolution | P | Statut | Description & conseils |
|-----------|---|--------|------------------------|
| Pont NDF / IK → Achats | P0 | Manquant | Génération lignes brouillard ; badge origine ; idempotent |
| Pont GC → Ventes | P0 | Partiel | Facture comptabilisée → saisieVentes + écriture VTE |
| Export FEC | P0 | Manquant | Norme DGFiP ; contrôle préalable Diagnostic |
| À-nouveaux N/N-1 | P0 | Manquant | Journal AN ; preview avant validation |
| Clôture comptable | P0 | Manquant | Contrôles + verrou écritures + lien exercice clôturé |
| Bilan & compte de résultat | P1 | Manquant | PDF ; comparatif N-1 |
| Préparation TVA CA3 | P1 | Manquant | Extension Contrôle TVA |
| Import relevé bancaire | P1 | Manquant | CSV/OFX → rapprochement assisté |
| Pièces jointes écritures | P1 | Manquant | Lien GED ↔ ecritureId |
| Fluidité saisie Ventes | P1 | Partiel | Aligner sur ergonomie Achats |
| Sortie immobilisation | P1 | Partiel | Assistant cession + plus/moins-value |
| Lettrage assisté | P2 | Suggestion | Propositions 401/411 |
| Analytique | P2 | Manquant | Axes établissement / projet |
| Validation 4 yeux OD | P2 | Manquant | Workflow + seuils |
| Périodiques : calendrier | P2 | Suggestion | Génération mois en masse |
| Emprunts frais/assurance | P2 | Partiel | Écritures échéances complètes |
| Paie → OD | P2 | À venir | Import bulletins |
| Budget | P3 | À venir | Prévision vs réalisé |
| Stocks | P3 | À venir | Comptes 3xx |
| Multi-devises | P3 | À venir | Cours et écarts |

**Déjà en place (à préserver) :** plan PCG, immos PCG strict, plan amort. par année, périodiques, emprunts, lettrage, grand livre dupliquer/extourner, rapprochement 512, balance, import journal.

---

## 3. Réseau établissements

### Établissements (`etablissements`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Carte géographique | Horizon | Visualisation sites |
| Export annuaire | Suggestion | CSV / PDF |
| Lien analytique compta | À venir | Section par établissement |

### Participations / Filiales — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Schéma organigramme | Suggestion | Graphique participations |
| Consolidation | Horizon | Périmètre groupe |
| Alertes seuils 10 / 50 % | Suggestion | Contrôle détention |

### État d’avancement (`etatAvancementFiches`) — P1

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Lien coches ↔ Diagnostic | Manquant | Auto-cocher si données complètes |
| Rappel mensuel | Suggestion | Notification messagerie |
| Export FEC dans catalogue | Partiel | Item liste déjà prévu — implémenter |

### Liens / Lier SIRET — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Validation SIRENE | Horizon | Contrôle existence SIRET |
| Journal liaisons | Suggestion | Audit qui a lié quand |
| Undo liaison | Manquant | Annuler dernière liaison en masse |

---

## 4. Exercices

### Exercices (`exercices`) — P0

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Check-list clôture | Manquant | NDF, IK, compta, GED avant statut clôturé |
| Assistant à-nouveaux | Manquant | Enchaînement N → N+1 |
| Inventaire données exportable | Suggestion | PDF inventaire par exercice |

---

## 5. Commercial & fiscal étendu

### Gestion commerciale (`gestionCommerciale`) — P0

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Comptabilisation native | Partiel | Finaliser lien ventes + avoirs |
| Relances impayés | Manquant | Mailto + suivi 411 |
| Stock / disponibilité | Horizon | Si articles stockés |
| Signature électronique devis | Horizon | Tiers |

### Taxes & impôts (`taxesImpots`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Sync fiscal → échéances | Partiel | Une source de vérité |
| Rappels paiement | Suggestion | Messagerie |
| Montants payés ↔ compta | À venir | Rapprochement 44x |

### Frais kilométriques (`fraisKilometriques`) — **FOCUS P0**

| Évolution | P | Statut | Description |
|-----------|---|--------|-------------|
| Écriture compta mensuelle | P0 | Manquant | Validation mois → ligne achat 625 / 421 |
| Véhicule parc ↔ IK | P0 | Partiel | CV, type, immat sans ressaisie |
| Barème BOFIP auto | P1 | Suggestion | Mise à jour annuelle |
| Plafond km annuel | P1 | Manquant | Alertes barème |
| Import trajets CSV | P1 | Manquant | Modèle Excel |
| Workflow RH renforcé | P1 | Partiel | Audit déclôture |
| Anti-doublon NDF | P1 | Suggestion | Transport même mois |
| Distance assistée | P2 | À venir | API carto optionnelle |
| Consolidation multi-salariés | P2 | Manquant | Vue entreprise + écriture |
| Historique N/N-1 | P2 | Suggestion | Par véhicule |

### Notes de frais (`notesDeFrais`) — **FOCUS P0**

| Évolution | P | Statut | Description |
|-----------|---|--------|-------------|
| Génération achats compta | P0 | Manquant | Validation / remboursement → brouillard |
| Comptabilisation 1 clic | P0 | Manquant | Depuis NDF vers écriture |
| Justificatifs par ligne | P1 | Manquant | GED ligne à ligne |
| Workflow approbation | P1 | Manquant | Soumis → Approuvé → Validé |
| TVA par ligne | P1 | Partiel | Contrôle TTC = HT + TVA |
| Anti-doublon IK | P1 | Suggestion | |
| Saisie mobile | P1 | Suggestion | Photo + ligne rapide |
| Multi-notes salarié/mois | P2 | Manquant | Option paramètre |
| Remboursement partiel | P2 | Manquant | Lignes refusées |
| Pack expert-comptable | P2 | Suggestion | ZIP PDF + CSV + GED |
| OCR facture | P3 | À venir | Préremplissage |

**Déjà en place :** cycle Brouillon → Validée → Transmise, GED à transmission, export CSV, modalités bancaires, lien IK.

---

## 6. Documents & échanges

### GED (`documents`) — P0

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Lien GED ↔ écriture | Manquant | Bidirectionnel |
| Versioning document | Suggestion | Historique révisions |
| Recherche OCR | À venir | Full-text PDF |

### Génération documents (`documentsGen`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Plus de modèles métier | Suggestion | Courriers types |
| Variables compta | À venir | Balance, bilan dans fusion |

### Export / Import Excel / Imports en attente — P1

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Modèles NDF et IK | Manquant | Import → file attente |
| Export FEC | Manquant | Depuis Export ou Compta |
| Prévisualisation diff import | Suggestion | Avant confirmation |

---

## 7. Pilotage

### Statistiques, Calendriers, Workflow — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| KPI croisés modules | Manquant | Dashboard unifié |
| Workflow types NDF/IK/clôture | Partiel | Modèles prêts |
| Sync calendrier ↔ Taxes | Partiel | Une échéance, une source |
| Notifications échéance | Suggestion | J-7, J-1 |

---

## 8. Outils & contrôle

### Diagnostic (`diagnostic`) — P0

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Contrôles NDF/IK/compta | Manquant | GED manquante, balance, hors plan |
| Bouton « Corriger » | Suggestion | Deep link module |
| Score complétude | Suggestion | % dossier prêt clôture |

### Données incomplètes — P1

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Alignement champs NDF/IK | Partiel | Champs obligatoires harmonisés |
| Priorisation P0 | Suggestion | Trier par bloquant |

### Calculatrice / Comparaison / Connexions — P3

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Comparaison compta N/N-1 | Suggestion | Balance côte à côte |
| Simulateur IK dans calculatrice | Suggestion | Test barème |

---

## 9. Messagerie & accès

### Messagerie / Accès externes — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Notifications évolutions produit | Suggestion | Nouveautés version |
| Accès externe compta lecture | Partiel | Périmètre écritures |
| Rappels validation NDF | À venir | Pour approbateurs |

---

## 10. Historique & sauvegarde

### Sauvegarde / Historiques — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Sauvegarde planifiée | Suggestion | Rappel mensuel |
| Restauration sélective compta | À venir | Un exercice seulement |
| Audit : lier modification ↔ utilisateur | Partiel | Renforcer finaxis_audit |

---

## 11. Paramétrage

### Paramètres / Délais / Champs — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Paramètres pont NDF/compta | Manquant | Comptes par catégorie NDF |
| Paramètres IK/compta | Manquant | Compte 625, compte liaison |
| Règles champs NDF obligatoires | Suggestion | fieldsConfiguration |

---

## 12. Compte & administration

### Utilisateurs / Espaces — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Profil « comptable » prédéfini | Suggestion | Droits bundle |
| Journal attribution espaces | Partiel | Audit SIRET |

---

## 13. Aide produit

### Évolutions & suggestions (`evolutionsRoadmap`) — P2

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Export PDF feuille de route | Suggestion | Pour MOA |
| Synchronisation auto avec changelog | Planifié | aboutChangelog.json |
| Vote / priorisation utilisateur | Horizon | Feedback |

### À propos (`about`) — P3

| Évolution | Statut | Description |
|-----------|--------|-------------|
| Lien direct feuille de route | Partiel | Bouton vers evolutionsRoadmap |
| Roadmap visuelle timeline | Suggestion | Par version |

---

## Planning Juin – Juillet 2026 (50 évolutions)

**Versions cibles :** v25.14 – v25.15 · **Source interactive :** `src/data/evolutionsPlanningJuinJuillet2026.json` · **Vue HUB :** onglet *Juin–Juillet* dans Évolutions & suggestions.

### Juin 2026 (25)

| # | Id | Module | Priorité | Titre |
|---|-----|--------|----------|-------|
| 1 | j06-01 | Notes de frais | P0 | Pont NDF → brouillard Achats (v1) |
| 2 | j06-02 | Frais kilométriques | P0 | Pont IK → brouillard Achats (v1) |
| 3 | j06-03 | Comptabilité | P0 | ETL comptabilité → PostgreSQL |
| 4 | j06-04 | Comptabilité | P0 | Export FEC — première version |
| 5 | j06-05 | Diagnostic | P0 | Diagnostic croisé NDF / IK / compta (v2) |
| 6 | j06-06 | GED | P1 | GED ↔ écriture — lien simple |
| 7 | j06-07 | Gestion commerciale | P0 | Facture comptabilisée → saisie Ventes |
| 8 | j06-08 | Workflow | P1 | Modèle workflow « Validation NDF » |
| 9 | j06-09 | Tableau de bord | P1 | KPI frais & compta |
| 10 | j06-10 | Comptabilité | P1 | Import relevé bancaire CSV (bêta) |
| 11 | j06-11 | Exercices | P0 | Check-list clôture exercice |
| 12 | j06-12 | Comptabilité | P0 | À-nouveaux — assistant (bêta) |
| 13 | j06-13 | Comptabilité | P1 | Saisie Ventes — ergonomie alignée Achats |
| 14 | j06-14 | Notes de frais | P1 | Justificatif par ligne → GED |
| 15 | j06-15 | Frais kilométriques | P1 | Import trajets CSV |
| 16 | j06-16 | Frais kilométriques | P1 | Barème kilométrique 2026 intégré |
| 17 | j06-17 | Messagerie | P2 | Rappels automatiques NDF en attente |
| 18 | j06-18 | Notes de frais | P1 | Saisie mobile — ligne rapide |
| 19 | j06-19 | Paramètres | P1 | Mapping NDF → comptes PCG |
| 20 | j06-20 | Comptabilité | P2 | Rapprochement — suggestions de pointage |
| 21 | j06-21 | Comptabilité | P2 | Lettrage — propositions 401/411 |
| 22 | j06-22 | Comptabilité | P1 | Bilan PDF (bêta) |
| 23 | j06-23 | Comptabilité | P1 | API lecture compta PostgreSQL |
| 24 | j06-24 | Modules | P2 | Badge feuille de route sur cartes |
| 25 | j06-25 | Notes de frais | P1 | Tests automatisés pont NDF ↔ compta |

### Juillet 2026 (25)

| # | Id | Module | Priorité | Titre |
|---|-----|--------|----------|-------|
| 26 | j07-01 | Comptabilité | P0 | Export FEC — conformité renforcée |
| 27 | j07-02 | Comptabilité | P0 | Clôture comptable — verrouillage écritures |
| 28 | j07-03 | Comptabilité | P1 | Préparation déclaration TVA (CA3) |
| 29 | j07-04 | Notes de frais | P2 | OCR facture — préremplissage (bêta) |
| 30 | j07-05 | Notes de frais | P2 | Multi-notes par salarié et par mois |
| 31 | j07-06 | Frais kilométriques | P2 | Distance assistée (adresses) |
| 32 | j07-07 | GED | P2 | Recherche GED full-text |
| 33 | j07-08 | Comptabilité | P2 | Analytique par établissement (v1) |
| 34 | j07-09 | Comptabilité | P2 | Emprunts — écritures assurance et frais |
| 35 | j07-10 | Comptabilité | P1 | Immos — assistant sortie d’actif |
| 36 | j07-11 | Comptabilité | P2 | Périodiques — calendrier et génération masse |
| 37 | j07-12 | Gestion commerciale | P1 | Relances clients et encaissement |
| 38 | j07-13 | Frais kilométriques | P1 | Workflow déclôture IK intégré |
| 39 | j07-14 | Notes de frais | P1 | ETL PostgreSQL NDF complet |
| 40 | j07-15 | GED | P1 | Sync GED serveur ↔ IndexedDB |
| 41 | j07-16 | Espaces société | P1 | API registre espaces |
| 42 | j07-17 | Notes de frais | P2 | Pack export expert-comptable |
| 43 | j07-18 | Comptabilité | P2 | Validation à quatre yeux (OD) |
| 44 | j07-19 | Calendrier fiscal | P2 | Sync Taxes & impôts |
| 45 | j07-20 | Statistiques | P2 | Statistiques compta multi-exercices |
| 46 | j07-21 | Import Excel | P1 | Import journal compta v2 |
| 47 | j07-22 | Historique modifications | P2 | Audit des écritures comptabilisées |
| 48 | j07-23 | À propos | P1 | Release produit v25.14 |
| 49 | j07-24 | Comptabilité | P1 | Grand livre — pagination serveur |
| 50 | j07-25 | Évolutions | P2 | Documentation interactive in-app |

Chaque entrée inclut description détaillée et conseils dans le fichier JSON et dans la vue HUB.

---

## Synthèse des 10 chantiers prioritaires (ordre recommandé)

1. **Pont NDF → brouillard Achats → comptabilisation** (P0)
2. **Pont IK → brouillard Achats** (P0)
3. **Pont GC → brouillard Ventes** (P0)
4. **Export FEC** (P0)
5. **À-nouveaux + clôture comptable** (P0)
6. **Check-list clôture exercice** (P0)
7. **Diagnostic croisé NDF/IK/compta** (P0)
8. **GED ↔ écritures** (P0)
9. **Workflow approbation NDF** (P1)
10. **Import relevé bancaire + bilan** (P1)

---

## Documents liés

| Fichier | Rôle |
|---------|------|
| [INDEX_DOCUMENTATION.md](./INDEX_DOCUMENTATION.md) | Index documentation |
| [CAHIER_DES_CHARGES.md](./CAHIER_DES_CHARGES.md) | Exigences |
| [RELATIONS_FONCTIONNELLES.md](./RELATIONS_FONCTIONNELLES.md) | Flux inter-modules |
| [MCD.md](./MCD.md) | Modèle de données |
| `src/data/evolutionsRoadmap.json` | Catalogue modules (vue interactive) |
| `src/data/evolutionsPlanningJuinJuillet2026.json` | 50 évolutions juin–juillet 2026 |

---

*WARDA / FINAXIS — Feuille de route v1.1*
