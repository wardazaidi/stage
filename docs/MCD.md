# MCD (Modèle conceptuel de données) — WARDA / FINAXIS

**Version document :** 2.0 · **Application :** v25.13 · **Mai 2026**

## 1) Objet du modèle

Ce MCD décrit les **entités métier**, leurs **attributs majeurs**, les **cardinalités** et les **règles d’intégrité** de la plateforme WARDA (code produit FINAXIS).

Il sert de référence pour :

- la conception des écrans (`viewRegistry.js`) ;
- les contrôles de cohérence (Diagnostic, Données incomplètes) ;
- la persistance hub (IndexedDB, `adminAccounts`, API) ;
- les évolutions comptables (immobilisations, emprunts, périodiques).

---

## 2) Périmètre et contexte

| Contexte | Description |
|----------|-------------|
| **Unité racine** | Compte administrateur (`Administrateur`) portant N sociétés |
| **Unité métier** | `Societe` identifiée par `codeInterne` (souvent = SIRET normalisé) |
| **Unité temporelle** | `Exercice` (période comptable) avec `exerciceActifId` sur la société |
| **Données par exercice** | Blocs `juridique`, `social`, `fiscal`, `comptabilite`, GED, GC, NDF, IK… |

---

## 3) Entités cœur — identité & accès

### 3.1 Utilisateur (`Administrateur` / collaborateurs)

**Rôle :** acteur authentifié de la plateforme.

| Attribut | Description |
|----------|-------------|
| `id` | Identifiant unique |
| `email` | Connexion (unicité logique) |
| `role` | `super-admin`, `admin`, `user` |
| `type` | Administrateur, compte établissement, etc. |
| `nom`, `prenom`, `telephone` | Identité |
| `active` / statut | Compte actif ou non |
| `permissions[]` | Droits par module (vue) |
| `droitsAccesSociete[]` | `{ societeCodeInterne, typeAcces }` |
| `societes[]` | Sociétés rattachées (propriétaire ou délégué) |
| `societeCouranteCodeInterne` | Société active en session |
| `createdBy`, `dateCreation`, `derniereConnexion` | Traçabilité |

**Contraintes :**

- Un utilisateur inactif ne ouvre pas de session fonctionnelle.
- Le périmètre société est filtré par `droitsAccesSociete` et **Espaces société** (`linkedWorkspaceIds`).

### 3.2 Compte établissement (`CompteEtablissement`)

**Rôle :** accès restreint à un ou plusieurs SIRET (établissement).

Attributs : `id`, `email`, `siretAutorises[]`, rattachement à un `administrateurId`.

### 3.3 Société (`Societe`)

**Rôle :** dossier client / entité légale portant exercices et modules.

| Attribut | Description |
|----------|-------------|
| `id` | Technique |
| `codeInterne` | Clé métier hub (souvent SIRET) |
| `raisonSociale`, `siret`, `formeJuridique`, `secteurActivite` | Identité |
| `exercices[]` | Liste des exercices |
| `exerciceActifId` | Exercice courant |
| `parametres` | Options société (RH, menus, numérotation GC…) |
| `clients[]` | Clients GC au niveau société (legacy) |

**Contraintes :**

- `codeInterne` unique dans le périmètre du compte admin.
- **Société active** obligatoire pour le HUB dashboard.

### 3.4 Exercice (`Exercice`)

**Rôle :** période de référence (dates, statut, blocs métier).

| Attribut | Description |
|----------|-------------|
| `id` | Technique |
| `codeExercice` | Libellé métier (ex. EX2026) |
| `dateDebut`, `dateFin` | Bornes inclusives |
| `statut` | `en_cours`, `cloture`, etc. |
| `juridique`, `social`, `fiscal` | Objets embarqués |
| `comptabilite` | Objet **Comptabilite** (voir § 4) |

**Contraintes :**

- 1 exercice → 1 société.
- 1 seul `exerciceActifId` par société à un instant T (session).

### 3.5 Espace société (`PlatformWorkspace`)

**Rôle :** registre des espaces (SIRET) et attribution aux collaborateurs.

| Attribut | Description |
|----------|-------------|
| `workspaceId` / code | Identifiant espace |
| `linkedWorkspaceIds` | Sur le compte utilisateur |
| Métadonnées SIRET | Lien vers société du dossier |

**Stockage :** IndexedDB `FinaxisAppRegistry` → `platformWorkspaces`.

---

## 4) Entité agrégat — Comptabilité (`Comptabilite`)

Objet **embarqué** dans `Exercice.comptabilite` (`emptyComptabilite()`, version 4).

### 4.1 Référentiels

| Entité logique | Stockage | Description |
|----------------|----------|-------------|
| **PlanCompte** | `planComptable[]` | N° PCG, libellé, classe, actif, code TVA |
| **CodeTva** | `codesTva[]` | Taux et comptes TVA |
| **Journal** | `journaux[]` | AN, ACH, VTE, BQ, CAI, OD |
| **ParametresCompta** | `parametres` | Comptes par défaut, catégorie revenu, régime TVA |

**Contrainte immobilisations :** les comptes 2 / 28 / 681 saisis doivent **exister** dans `planComptable` (référentiel PCG fusionné).

### 4.2 Brouillard & écritures

| Entité logique | Stockage | Cycle de vie |
|----------------|----------|----------------|
| **LigneAchat** | `saisieAchats[]` | Brouillard → brouillon → comptabilisé |
| **LigneVente** | `saisieVentes[]` | Idem |
| **SaisieEcriture** | `saisieEcritures[]` | OD, dotations, extournes — idem |
| **Ecriture** | `ecritures[]` | Pièces comptabilisées (journaux, lignes, lettrage) |

**Statuts communs :** `brouillard` → `brouillon` → `comptabilise` (+ lien `ecritureId`).

### 4.3 Saisies périodiques

**Entité :** `SaisiePeriodique` → `saisiePeriodiques[]`

| Attribut | Description |
|----------|-------------|
| `id`, `typeId` | loyer, assurance, abonnement… |
| `periodicite` | mensuel, trimestriel, annuel… |
| `dateDebut`, `dateFin` | Période de génération |
| `compteCharge` | Classe 6 (plan PCG) |
| `montantTtc`, `fournisseur`, `libelle` | Charge récurrente |
| `actif` | Contrat actif ou suspendu |

**Relation :** génération de **LigneAchat** en brouillard (ACH).

### 4.4 Immobilisations

**Entité :** `FicheImmobilisation` → `immobilisations[]`

| Attribut | Description |
|----------|-------------|
| `id`, `numeroInterne`, `libelle` | Identification |
| `typeId` | `incorporelle`, `corporelle`, `financiere` (déduit du compte 2…) |
| `compteImmo`, `compteAmort`, `compteDotation` | Comptes PCG |
| `dateAcquisition`, `dateMiseEnService` | Une seule date en UI (doublon interne) |
| `valeurOrigine`, `valeurResiduelle` | Base amortissable |
| `dureeMois`, `modeAmort` | Linéaire / dégressif |
| `decomposer`, `decomposerTva` | Prorata 1er mois, ventilation TVA |
| `fournisseur`, `pieceFacture` | Acquisition |
| `statut` | `brouillard`, `actif`, `sorti` |
| `saisieAcquisitionId`, `ecritureAcquisitionId` | Lien écriture acquisition |
| `dotations[]` | Sous-entité **DotationImmo** |

**Sous-entité DotationImmo :**

| Attribut | Description |
|----------|-------------|
| `periodeYm` | Mois |
| `montant` | Dotation du mois |
| `statut` | `prevu`, `brouillon`, `comptabilise` |
| `saisieEcritureId`, `ecritureId` | Lien OD mensuelle |

**Contraintes :**

- Comptes 2/28/681 **uniquement** depuis le plan PCG.
- Suppression fiche interdite si dotation OD déjà comptabilisée.

### 4.5 Emprunts

**Entité :** `FicheEmprunt` → `emprunts[]`

| Attribut | Description |
|----------|-------------|
| `id`, `libelle`, `organisme` | Crédit |
| `typeId` | Crédit bancaire, obligataire, participatif… |
| `montantEmprunte`, `tauxAnnuel`, `dureeMois` | Conditions |
| `modeRemboursement`, `periodicite` | Tableau d’amortissement |
| `compteEmprunt`, `compteInterets`, `compteBanque` | Comptes 16x / 66x / 512 |
| `dateDeblocage`, `datePremiereEcheance` | Calendrier |
| `statut`, `saisieDeblocageId` | Déblocage → écriture |
| `echeances[]` | Sous-entité **EcheanceEmprunt** |

**Sous-entité EcheanceEmprunt :** `periodeYm`, capital, intérêts, assurance, `saisieEcritureId`, statut.

### 4.6 Rapprochement bancaire

**Entité :** `RapprochementBancaire` → `rapprochementsBancaires[]`

Compte 512, période mensuelle, pointage mouvements, archivage GED du relevé.

---

## 5) Gestion commerciale (par exercice)

Stockage hub : clé `gestionCommerciale` par `codeExercice` (snapshot exercice).

| Entité | Description |
|--------|-------------|
| **Article** | Catalogue produits/services |
| **Devis** | Statuts Brouillon → Transmis → Validé |
| **Facture** | Acompte / solde, statuts jusqu’à Envoyée |
| **Avoir** | Total / partiel, Émis / Comptabilisé |
| **ParametresGC** | Numérotation, IBAN, bon de commande |

**Relation GED :** archivage PDF rubrique **Ventes** aux changements de statut.

---

## 6) GED — documents

**Entité :** `DocumentGed` (IndexedDB, hors objet `adminAccounts` JSON)

| Attribut | Description |
|----------|-------------|
| `id` | Technique |
| `exerciceCode` / contexte | Rattachement exercice |
| `rubrique` / plan OEC | Arborescence |
| `name`, `fileName` | Nom affiché et fichier |
| `fileType` | MIME (souvent PDF module) |
| `blob` / stockage binaire | Contenu |

**Contraintes :** pas de `no_name` ; objet e-mail = nom de fichier.

---

## 7) Frais & notes (par exercice)

| Module | Entité principale | GED |
|--------|-------------------|-----|
| Notes de frais | Document NDF unique + lignes | Achats › NDF (à transmission) |
| Frais kilométriques | Mois validés, barème | Achats › IK |

---

## 8) Réseau & pilotage

| Entité | Stockage | Description |
|--------|----------|-------------|
| **Etablissement** | Hub / exercice | Siège et secondaires |
| **Participation** / **Filiale** | Tableaux réseau | % capital, rôle |
| **LienSiret** | File de liaison | Assistant rattachement |
| **EtatAvancementFiche** | `finaxis_etat_avancement_fiches_v1` | Coches mensuelles par entité |
| **ImportEnAttente** | Lots Excel | Validation différée |

---

## 9) Messagerie & accès

### 9.1 Notification

| Attribut | Description |
|----------|-------------|
| `id`, `type`, `priorite` | Classification |
| `title`, `message` | Contenu |
| `read`, `dismissed` | Suivi |
| `action_view`, `action_espace_code` | Navigation |

### 9.2 Envoi e-mail (file locale)

File d’attentes **à confirmer** (identifiants, accès) — pas d’entité SMTP serveur WARDA.

### 9.3 Accès externe

| Attribut | Description |
|----------|-------------|
| `societe_code`, `email` | Cible |
| `niveau` | consultation / modification |
| `statut` | actif, suspendu, expiré |
| `token`, `expires_at` | Sécurité |

---

## 10) Cardinalités conceptuelles

```
Administrateur 1 ──< N Societe
Societe        1 ──< N Exercice
Exercice       1 ──< 1 Comptabilite (objet embarqué)
Comptabilite   1 ──< N FicheImmobilisation
Comptabilite   1 ──< N FicheEmprunt
Comptabilite   1 ──< N SaisiePeriodique
Comptabilite   1 ──< N SaisieEcriture ──< 0..1 Ecriture
Exercice       1 ──< N DocumentGed (logique)
Exercice       1 ──< 1 Bundle GestionCommerciale (stockage dédié)
Administrateur 1 ──< N Notification
Societe        1 ──< N AccesExterne
Administrateur N ──< N PlatformWorkspace (attribution)
```

---

## 11) Règles d’intégrité globales

1. Pas d’accès HUB sans **société active**.
2. Pas de saisie datée sans **exercice actif** cohérent.
3. **Plan PCG** requis avant comptes immo / écritures structurées.
4. **GED** : exercice du document = exercice actif lors du dépôt.
5. Les **écritures comptabilisées** ne sont pas supprimées sans décomptabilisation (modules achats/OD).
6. **Lettrage** : codes LET par compte (classes 1–4).

---

## 12) Vues logiques (MCD simplifié)

```mermaid
erDiagram
    Administrateur ||--o{ Societe : possede
    Societe ||--o{ Exercice : contient
    Exercice ||--|| Comptabilite : embarque
    Comptabilite ||--o{ FicheImmobilisation : immos
    Comptabilite ||--o{ FicheEmprunt : emprunts
    Comptabilite ||--o{ SaisiePeriodique : periodiques
    Comptabilite ||--o{ SaisieEcriture : brouillard_OD
    Comptabilite ||--o{ Ecriture : comptabilise
    Exercice ||--o{ DocumentGed : ged
    Societe ||--o{ AccesExterne : partage
    Administrateur ||--o{ Notification : recoit
```

---

## 13) Mapping applicatif

| Concept | Implémentation |
|---------|----------------|
| Société / exercice | `storageHubExercice.js`, `adminAccounts` |
| Comptabilité | `storageHubComptabilite.js` → `exercice.comptabilite` |
| Immobilisations | `saisieImmobilisations.js` |
| Emprunts | `saisieEmprunts.js` |
| Périodiques | `saisiePeriodiques.js` |
| Moteur écritures | `comptabiliteEngine.js` |
| Plan PCG | `pcgDefaults.js`, `planComptableImmoListes.js` |
| GED | `documentIndexedDb.js`, `src/lib/ged/*` |
| GC | `gestionCommerciale*.js`, clé `gestionCommerciale` |
| Vues | `src/config/viewRegistry.js` |

---

## 14) Évolution du modèle

Toute évolution doit être synchronisée avec :

- `docs/CAHIER_DES_CHARGES.md`
- `docs/RELATIONS_DONNEES.md`
- `docs/RELATIONS_FONCTIONNELLES.md`
- Tests moteur (`tests/saisieImmobilisations.test.js`, etc.)

---

*WARDA / FINAXIS — MCD v2.0*
