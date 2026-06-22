# Relations fonctionnelles entre modules — WARDA / FINAXIS

Ce document décrit **comment les modules s’alimentent mutuellement**, les **dépendances** et les **flux de données** principaux.

---

## 1. Schéma global

```mermaid
flowchart TB
  subgraph entree [Entrée]
    LOGIN[Connexion]
    SEL[Sélection société]
  end

  subgraph noyau [Noyau dossier]
    EX[Exercice actif]
    JUR[Juridique / Fiscal]
    PCG[Plan comptable PCG]
  end

  subgraph metier [Métier]
    GC[Gestion commerciale]
    COMPTA[Comptabilité générale]
    GED[GED Documents]
    IK[Frais km]
    NDF[Notes de frais]
  end

  subgraph pilotage [Pilotage]
    CAL[Calendrier fiscal]
    DIAG[Diagnostic]
    MSG[Messagerie]
  end

  LOGIN --> SEL --> EX
  EX --> GC
  EX --> COMPTA
  EX --> GED
  JUR --> GC
  PCG --> COMPTA
  GC -->|PDF pièces| GED
  NDF -->|transmission| GED
  IK -->|validation mensuelle| GED
  COMPTA -->|écritures| GED
  COMPTA -->|rapprochement| GED
  GC -.->|clients| COMPTA
  COMPTA --> CAL
  DIAG --> EX
  MSG --> UTIL[Utilisateurs / Accès externes]
```

---

## 2. Dépendances structurantes

| Dépendance | Modules concernés | Conséquence si manquant |
|------------|-------------------|-------------------------|
| Société active | Tous | Pas d’accès HUB |
| Exercice actif | GED, compta, GC, NDF, IK | Dates et arborescence incorrectes |
| Plan PCG | Compta, immos, saisie achats/ventes | Comptes refusés ou invalides |
| Juridique (émetteur) | GC, documents générés | En-têtes pièces incomplets |
| Droits module | Chaque vue | Menu masqué ou lecture seule |

---

## 3. Chaînes métier détaillées

### 3.1 Cycle commercial → GED

```
Articles → Devis → Facture → (Acompte / Solde) → Avoir
                    ↓
            Archivage GED Ventes (transmission / envoi / émission)
```

- **Module source :** `gestionCommerciale`
- **Module cible :** `documents` (rubriques Ventes)
- **Déclencheurs :** changement de statut (ex. Transmis, Envoyée, Émis)

### 3.2 Notes de frais & IK → GED Achats

```
Notes de frais (Validée → Transmise) → GED Achats / Notes de frais
Frais km (mois validé) → GED Achats / IK / Documents mensuels
```

### 3.3 Comptabilité — brouillard → comptabilisé

```
Saisie ACH / VTE / OD / Trésorerie
  → Brouillon écriture
  → Comptabilisé
  → Grand livre / Balance / Contrôle TVA
```

**Sous-flux immobilisations :**

```
Fiche immo (2/28/681) → Génération acquisition → Brouillard ACH
                     → Génération dotations mois → Brouillard OD
Plan global (année/mois) ← calcul plan par fiche
Écarts module ↔ compta ← soldes comptabilisés
```

**Sous-flux périodiques :**

```
Contrat périodique (charge 6) → Génération → Lignes achats brouillard
```

**Sous-flux emprunts :**

```
Fiche emprunt → Tableau → Déblocage / Échéances → Écritures
```

### 3.4 Import / export

```
importExcel → importsEnAttente → validation → vues métier (associés, journal…)
export ← données hub (JSON, CSV, Excel si legacy dispo)
```

### 3.5 Réseau SIRET

```
etablissements / participations / filiales
  ↔ liensEtablissements (vue réseau)
  ↔ lierSiret (file de liaison)
  → workspaceAssignment (attribution collaborateurs par SIRET)
```

### 3.6 Utilisateurs & notifications

```
utilisateursMaSociete / workspaceAssignment
  → messagerie (notifications in-app)
  → accesExterne (jetons tiers)
  → E-mail à confirmer (identifiants, accès) — client mail utilisateur
```

---

## 4. Matrice « qui lit qui »

| Producteur ↓ / Consommateur → | GED | Compta | GC | Fiscal | Exercices |
|------------------------------|-----|--------|-----|--------|-----------|
| Gestion commerciale | ✓ archive | — | — | — | ✓ filtre |
| Comptabilité | ✓ rappro. | — | — | TVA | ✓ |
| Notes de frais / IK | ✓ | — | — | — | ✓ |
| Juridique | ✓ en-têtes | — | ✓ émetteur | ✓ | — |
| Import Excel | — | ✓ journal | ✓ | — | — |

---

## 5. Synchronisation React / legacy

- Le **shell React** (`DashboardLayout`) charge certaines vues en **iframe** legacy.
- Événements `postMessage` : changement de vue, exercice, société.
- **Priorité :** les vues listées dans `NATIVE_ROUTE_VIEWS` (`viewRegistry.js`) ne dépendent pas de l’iframe.

---

## 6. Stockage et sources de vérité

| Donnée | Stockage principal |
|--------|-------------------|
| Dossier société / exercices | Hub IndexedDB + API |
| Comptabilité exercice | Objet `compta` lié à l’exercice |
| GED | IndexedDB documents + métadonnées |
| Registre espaces | `FinaxisAppRegistry` |
| Notifications | API + repli localStorage |

---

## 7. Points d’intégration à ne pas casser

1. Changer l’**exercice actif** doit rafraîchir GED, compta et listes commerciales.
2. Un compte **hors plan PCG** ne doit pas être enregistré en immobilisation.
3. La **suppression** d’une fiche immo avec dotations OD doit rester bloquée.
4. Les **archivages GED** ne doivent pas dupliquer des fichiers sans nom valide (`no_name` interdit).

---

*Voir aussi [CONSEILS_UTILISATION.md](./CONSEILS_UTILISATION.md) pour les parcours utilisateur recommandés.*
