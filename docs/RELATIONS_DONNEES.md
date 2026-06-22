# Relations de données — WARDA / FINAXIS

**Version document :** 2.0 · **Application :** v25.13 · **Mai 2026**

Ce document complète le [MCD](./MCD.md) par le **mapping technique** : chemins JSON, clés de stockage, événements UI, et liens inter-modules. Pour les flux métier, voir [RELATIONS_FONCTIONNELLES.md](./RELATIONS_FONCTIONNELLES.md).

---

## 1) Arborescence de persistance

```
localStorage / session
├── adminAccounts          ← hub principal (JSON)
│   └── administrateurs[]
│       └── societes[]
│           ├── codeInterne, exerciceActifId, parametres…
│           └── exercices[]
│               ├── id, codeExercice, dateDebut, dateFin, statut
│               ├── juridique { … hubNotesDeFrais, associes… }
│               ├── social, fiscal
│               └── comptabilite { … }    ← agrégat compta (v4)
├── gestionCommerciale     ← snapshot GC par codeExercice
├── currentUserId, currentSocieteCode, …
└── finaxis_etat_avancement_fiches_v1

IndexedDB
├── DocumentManagerDB
│   ├── documents          ← métadonnées GED
│   └── files              ← binaires (blob)
└── FinaxisAppRegistry
    └── platformWorkspaces ← espaces société (SIRET)
```

**Clés session courantes** (`storageConstants.js`) : `currentUserId`, `currentSocieteCode`, `currentCompteEtablissementId`, `lastView`.

---

## 2) Relations cœur (logiques)

| Relation | Cardinalité | Règle |
|----------|-------------|-------|
| Administrateur → Société | 1 — N | Via `societes[]` et `droitsAccesSociete[]` |
| Société → Exercice | 1 — N | `exercices[]` ; un seul `exerciceActifId` |
| Exercice → Comptabilité | 1 — 1 | Objet embarqué `comptabilite` |
| Exercice → GED | 1 — N | Filtre `exerciceCode` sur documents |
| Exercice → GC | 1 — 0..1 | Bloc `gestionCommerciale[codeExercice]` |
| Utilisateur → Notification | 1 — N | Messagerie / alertes |
| Société → Accès externe | 1 — N | Partage consultation / modification |
| Utilisateur ↔ Espace société | N — N | `linkedWorkspaceIds` ↔ `platformWorkspaces` |

**Cohérence session :**

- HUB dashboard : **société active** (`currentSocieteCode`) obligatoire.
- Vues métier : **exercice actif** (`exerciceActifId`) pour dates, GED, compta, GC.

---

## 3) Agrégat `comptabilite` — chemins JSON

Racine : `adminAccounts → administrateur → societe → exercice.comptabilite`

Schéma initial : `emptyComptabilite()` (`comptabiliteTypes.js`, `COMPTABILITE_VERSION = 4`).

| Chemin JSON | Entité logique | Module / fichier |
|-------------|----------------|------------------|
| `planComptable[]` | Compte PCG | `pcgDefaults.js`, hub `storageHubComptabilite.js` |
| `codesTva[]` | Codes TVA | `comptabiliteEngine.js` |
| `journaux[]` | Journaux | Idem |
| `parametres` | Paramètres défaut | Comptes 401/411/512, régime TVA |
| `saisieAchats[]` | Brouillard achats | Achats, NDF, périodiques |
| `saisieVentes[]` | Brouillard ventes | Ventes, GC |
| `saisieEcritures[]` | OD / brouillard manuel | OD, immos, emprunts |
| `ecritures[]` | Pièces comptabilisées | Journaux, balance, lettrage |
| `saisiePeriodiques[]` | Contrats récurrents | `saisiePeriodiques.js` → `saisieAchats` |
| `immobilisations[]` | Fiches immo | `saisieImmobilisations.js` |
| `immobilisations[].dotations[]` | Dotations mensuelles | Lien `saisieEcritureId` / `ecritureId` |
| `emprunts[]` | Fiches crédit | `saisieEmprunts.js` |
| `emprunts[].echeances[]` | Échéances tableau | Idem |
| `rapprochementsBancaires[]` | Rapprochement 512 | Archivage GED relevé |

**Persistance :** `readComptabiliteHub` / `writeComptabiliteHub` (`storageHubComptabilite.js`) → `setStored('adminAccounts', …)` puis `dispatchFinaxisDataSavedEvent()`.

---

## 4) Liens inter-entités comptables

### 4.1 Cycle brouillard → écriture

```
saisieAchats | saisieVentes | saisieEcritures
    statut: brouillard → brouillon → comptabilise
    ecritureId ──────────────► ecritures[].id
```

Constantes : `SAISIE_ACHAT_STATUT` / `SAISIE_ECRITURE_STATUT` (`comptabiliteEngine.js`).

### 4.2 Immobilisations

| Lien | Champ source | Cible |
|------|--------------|-------|
| Acquisition | `saisieAcquisitionId`, `ecritureAcquisitionId` | `saisieEcritures` / `ecritures` |
| Dotation mensuelle | `dotations[].saisieEcritureId` | OD journal OD |
| Comptes | `compteImmo`, `compteAmort`, `compteDotation` | Doivent exister dans `planComptable` |

Validation : `validerPatchComptesImmoPcg`, `referentielPlanImmo` (`planComptableImmoListes.js`).

### 4.3 Emprunts

| Lien | Champ | Cible |
|------|-------|-------|
| Déblocage | `saisieDeblocageId`, `ecritureDeblocageId` | Écriture initiale 16x / 512 |
| Échéance | `echeances[].saisieEcritureId` | Remboursement + intérêts |

### 4.4 Saisies périodiques

| Étape | Détail |
|-------|--------|
| Contrat | `saisiePeriodiques[]` (type, periodicite, compteCharge) |
| Génération | Lignes dans `saisieAchats[]` (journal ACH, statut brouillard) |

### 4.5 Auxiliaires tiers

Sources fusionnées dans `gatherAuxiliairesTierSources` :

- `societe.clients[]`
- Établissements (`readExerciceEtablissementsHub`)
- Fournisseurs NDF (`exercice.juridique.hubNotesDeFrais`)
- Dénominations clients GC (`readGcClientDenominations`)

---

## 5) Gestion commerciale

**Clé :** `localStorage.gestionCommerciale`  
**Structure :** `{ [codeExercice]: { articles, devis, factures, avoirs, parametres } }`

| Relation | Détail |
|----------|--------|
| GC → Compta | Facture comptabilisée → `saisieVentes` / `ecritures` (modules ventes) |
| GC → GED | PDF archivés rubrique **Ventes** (changements de statut) |
| GC → Auxiliaires | `clientDenomination` alimente les libellés tiers compta |

Fichiers : `src/lib/gestionCommerciale*.js`, démo `exerciceHasGcWardaDemo`.

---

## 6) GED (IndexedDB)

**Base :** `DocumentManagerDB` (`documentIndexedDb.js`)

| Store | Contenu |
|-------|---------|
| `documents` | Métadonnées (nom, exercice, rubrique OEC, MIME) |
| `files` | Contenu binaire |

**Relations :**

| Module source | Sync GED | Fichier |
|---------------|----------|---------|
| Notes de frais | À transmission « Envoyée » | `gedAchatsFraisGed.js` |
| IK | Mois validé | Idem |
| Achats / modules | HTML → PDF | `gedHtmlToPdf.js` |
| Rapprochement | Relevé mensuel | Compta + GED |

**Contrainte :** `exerciceCode` du document = exercice actif au dépôt.

---

## 7) Espaces société

| Élément | Stockage |
|---------|----------|
| Registre espaces | IndexedDB `FinaxisAppRegistry.platformWorkspaces` |
| Attribution utilisateur | `linkedWorkspaceIds` sur compte |
| API | `storagePlatformWorkspaces.js` |

Lien logique : `workspaceId` / SIRET ↔ `societe.codeInterne`.

---

## 8) Messagerie, notifications, e-mail

| Donnée | Emplacement | Événement |
|--------|-------------|-----------|
| Notifications | Hub / messagerie | `FINAXIS_EVENT.MESSAGERIE_CHANGED` |
| File e-mail | Locale (à confirmer) | — |
| Navigation depuis notif | `action_view`, `action_espace_code` | `postMessage` `FINAXIS_NAV` |

Événements globaux (`finaxisEvents.js`) :

- `finaxis:dataSaved` — après `setStored` / sauvegarde hub
- `finaxis:messagerieChanged` — inbox modifiée
- `finaxis:apiCacheReady` — cache API prêt

---

## 9) Pont React ↔ legacy (iframe)

Messages `postMessage` (origine `*`, iframe dashboard legacy) :

| Type | Sens | Effet |
|------|------|-------|
| `FINAXIS_VIEW_CHANGED` | Legacy → React | Change la vue active |
| `FINAXIS_EXERCICE_CHANGED` | Legacy → React | Rafraîchit exercice |
| `FINAXIS_SET_EXERCICE_ACTIF` | React → Legacy | Bascule exercice dans iframe |
| `FINAXIS_SOCIETE_SWITCHED` | Legacy → React | Société courante |
| `FINAXIS_CHANGE_SOCIETE` | Legacy → React | Demande changement société |
| `FINAXIS_LOGOUT` | Legacy → React | Déconnexion |
| `FINAXIS_NAV` | Parent → iframe | Navigation ciblée |

**Routage React :** `src/config/viewRegistry.js`, shell `src/pages/Dashboard.jsx`, layout `src/components/DashboardLayout.jsx`.

**Routage legacy :** `js/dashboard/view-router.js`.

---

## 10) Vues ↔ entités (extrait)

Aligné sur [CATALOGUE_MODULES.md](./CATALOGUE_MODULES.md).

| Vue (`viewRegistry`) | Entités lues / écrites | Persistance |
|----------------------|------------------------|-------------|
| `administration` | Utilisateur, Société, Exercice | `adminAccounts` |
| `exercices` | Exercice, `exerciceActifId` | Hub exercice |
| `compta-plan` | `planComptable`, `codesTva` | `comptabilite` |
| `compta-saisie-achats` | `saisieAchats` | Idem |
| `compta-saisie-ventes` | `saisieVentes` | Idem |
| `compta-saisie-od` | `saisieEcritures` | Idem |
| `compta-immobilisations` | `immobilisations` | `saisieImmobilisations.js` |
| `compta-emprunts` | `emprunts` | `saisieEmprunts.js` |
| `compta-periodiques` | `saisiePeriodiques` | `saisiePeriodiques.js` |
| `compta-journaux` | `ecritures`, `journaux` | `comptabiliteEngine.js` |
| `compta-rapprochement` | `rapprochementsBancaires` | + GED |
| `ged` | `DocumentGed` | IndexedDB |
| `gestion-commerciale` | GC bundle | `gestionCommerciale` |
| `notes-de-frais` | NDF dans `juridique` | Hub + GED |
| `frais-kilometriques` | IK dans `juridique` | Hub + GED |
| `messagerie` | Notifications | Hub + événements |
| `espaces-societe` | `platformWorkspaces` | IndexedDB |

---

## 11) Diagramme — flux compta ↔ GED ↔ GC

```mermaid
flowchart LR
  subgraph hub [adminAccounts]
    EX[Exercice]
    CPT[comptabilite]
    JUR[juridique]
  end
  subgraph ls [localStorage]
    GC[gestionCommerciale]
  end
  subgraph idb [IndexedDB]
    GED[DocumentManagerDB]
    PW[platformWorkspaces]
  end
  EX --> CPT
  EX --> JUR
  GC -->|clientDenomination| CPT
  CPT -->|saisieVentes| GC
  JUR -->|NDF fournisseurs| CPT
  CPT -->|archivage PDF| GED
  GC -->|facture PDF| GED
  JUR -->|NDF / IK| GED
```

---

## 12) Règles de cohérence (résumé technique)

1. Toute écriture dans `ecritures[]` possède des lignes avec `compteNumero` présent dans `planComptable` (ou créé via moteur).
2. Immobilisations : patch comptes rejeté si hors référentiel PCG (`compteExisteDansReferentielImmo`).
3. Suppression fiche immo interdite si dotation `comptabilise`.
4. `dispatchFinaxisDataSavedEvent()` après persistance hub pour rafraîchir React (header, listes, diagnostic).
5. Plan comptable société : fusion multi-exercices des comptes mouvementés (`collectComptesMouvementesSocieteHub`).

---

## 13) API serveur (optionnel)

En mode `npm run dev:pg` :

- Le hub peut être synchronisé via API ; le cache local émet `finaxis:apiCacheReady`.
- La source de vérité offline reste `adminAccounts` + IndexedDB tant que non migré.

---

## 14) Documents liés

| Document | Rôle |
|----------|------|
| [MCD.md](./MCD.md) | Entités, attributs, cardinalités |
| [RELATIONS_FONCTIONNELLES.md](./RELATIONS_FONCTIONNELLES.md) | Parcours utilisateur inter-modules |
| [CAHIER_DES_CHARGES.md](./CAHIER_DES_CHARGES.md) | Exigences métier |
| [INDEX_DOCUMENTATION.md](./INDEX_DOCUMENTATION.md) | Index global |

---

*WARDA / FINAXIS — Relations de données v2.0*
