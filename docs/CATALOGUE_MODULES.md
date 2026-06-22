# Catalogue des modules WARDA / FINAXIS

Référence alignée sur `src/config/viewRegistry.js` et les versions de `src/data/moduleNoticeVersions.json`.

**Légende :**  
- **Route** : segment d’URL sous `/dashboard/…`  
- **Natif** : vue React (sans iframe legacy)  
- **Masqué menu** : accessible par URL ou lien, absent de la barre latérale principale  

---

## 1. Espace & synthèse

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `maSocieteModules` | Modules | `maSocieteModules` | v25.13 | Oui |
| `dashboardAnalytics` | Tableau de bord | `dashboardAnalytics` | v20.00 | Oui |

---

## 2. Données société

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `juridique` | Juridique | `juridique` | v25.01 | Oui |
| `social` | Social | `social` | v25.01 | Oui |
| `fiscal` | Fiscal | `fiscal` | v25.01 | Oui |
| `associes` | Associés | `associes` | v25.01 | Oui |
| `vehicules` | Véhicules | `vehicules` | v25.01 | Oui |
| `comptabiliteGenerale` | Comptabilité générale | `comptabiliteGenerale` | **v25.14** | Oui |

---

## 3. Établissements & participations

| Id | Titre | Route | Notice | Natif | Menu |
|----|-------|-------|--------|-------|------|
| `etablissements` | Établissements | `etablissements` | v25.01 | Oui | Oui |
| `participations` | Participations | `participations` | v25.01 | Oui | Masqué |
| `filiales` | Filiales | `filiales` | v25.01 | Oui | Masqué |
| `etatAvancementFiches` | État d'avancement | `etatAvancementFiches` | v25.01 | Oui | Oui |
| `liensEtablissements` | Liens des sociétés | `liensEtablissements` | v24.00 | Oui | Oui |
| `lierSiret` | Lier les sociétés (SIRET) | `lierSiret` | v24.00 | Oui | Oui |
| `lierEtablissementSociete` | Lier établissement | `lierEtablissementSociete` | v24.00 | Oui | Redirection |

---

## 4. Exercices

| Id | Titre | Route | Notice | Natif | Menu |
|----|-------|-------|--------|-------|------|
| `exercices` | Exercices | `exercices` | v25.01 | Oui | Oui |
| `exerciceActions` | Actions sur l'exercice | `exerciceActions` | v23.00 | Oui | Fusionné |
| `exerciceCompletionIncomplete` | Exercice incomplet | `exerciceCompletionIncomplete` | v23.00 | Oui | Fusionné |
| `gestionDonneesExercices` | Données exercices | `gestionDonneesExercices` | v23.00 | Oui | Fusionné |

---

## 5. Commercial & fiscal étendu

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `gestionCommerciale` | Gestion commerciale | `gestionCommerciale` | v25.08 | Oui |
| `taxesImpots` | Taxes & impôts | `taxesImpots` | v20.50 | Oui |
| `fraisKilometriques` | Frais kilométriques | `fraisKilometriques` | v25.03 | Oui |
| `notesDeFrais` | Notes de frais | `notesDeFrais` | v25.03 | Oui |

---

## 6. Documents & échanges

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `documents` | GED — Documents | `documents` | v25.08 | Oui |
| `documentsGen` | Génération de documents | `documentsGen` | v25.01 | Oui |
| `export` | Export | `export` | v20.50 | Oui |
| `importExcel` | Import Excel | `importExcel` | v25.03 | Oui |
| `importsEnAttente` | Imports en attente | `importsEnAttente` | v20.50 | Oui |

---

## 7. Pilotage & échéances

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `statistiques` | Statistiques | `statistiques` | v20.00 | Oui |
| `calendrier` | Calendrier fiscal | `calendrier` | v20.00 | Oui |
| `calendrierTaches` | Tâches & échéances | `calendrierTaches` | v20.00 | Oui |
| `workflow` | Workflow | `workflow` | v20.00 | Oui |

---

## 8. Outils & contrôle

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `diagnostic` | Diagnostic | `diagnostic` | v20.00 | Oui |
| `donneesIncompletes` | Données incomplètes | `donneesIncompletes` | v20.00 | Oui |
| `calculatrice` | Calculatrice | `calculatrice` | v20.00 | Oui |
| `comparaison` | Comparaison | `comparaison` | v20.00 | Oui |
| `connexionsHistorique` | Historique des connexions | `connexionsHistorique` | v20.00 | Oui |

---

## 9. Messagerie & accès

| Id | Titre | Route | Notice | Natif | Menu |
|----|-------|-------|--------|-------|------|
| `messagerie` | Messagerie | `messagerie` | v25.09 | Oui | Oui |
| `notifications` | Notifications | `notifications` | v25.09 | Oui | Alias → Messagerie |
| `accesExterne` | Accès externes | `accesExterne` | v25.09 | Oui | Oui |

---

## 10. Historique & sauvegarde

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `sauvegarde` | Sauvegarde | `sauvegarde` | v20.00 | Oui |
| `historique` | Historique | `historique` | v20.00 | Oui |
| `historiqueModifications` | Historique des modifications | `historiqueModifications` | v20.00 | Oui |

---

## 11. Paramétrage avancé

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `parametres` | Paramètres | `parametres` | v23.00 | Oui |
| `delaisParametres` | Délais & paramètres | `delaisParametres` | v25.01 | Oui |
| `customTitles` | Titres personnalisés | `customTitles` | v25.01 | Oui |
| `fieldsConfiguration` | Configuration des champs | `fieldsConfiguration` | v25.01 | Oui |
| `gestionChamps` | Gestion des champs | `gestionChamps` | v25.01 | Oui |

---

## 12. Compte & administration

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `profile` | Mon profil | `profile` | v20.00 | Legacy iframe |
| `utilisateursMaSociete` | Utilisateurs Ma Société | `utilisateursMaSociete` | v25.09 | Oui |
| `gestionComptes` | Gestion des comptes | `gestionComptes` | v20.00 | Oui |
| `workspaceAssignment` | Espaces société | `workspaceAssignment` | v25.00 | Oui |
| `administration` | Administration | `administration` | v20.00 | Oui |

---

## 13. Aide produit

| Id | Titre | Route | Notice | Natif |
|----|-------|-------|--------|-------|
| `about` | À propos | `about` | v25.13 | Oui |

---

## Total

**52 entrées** de registre (dont alias et vues fusionnées). **~45 écrans** utilisables distincts pour l’utilisateur final.

Pour le détail fonctionnel de chaque module, voir les notices dans `docs/notices/`.
