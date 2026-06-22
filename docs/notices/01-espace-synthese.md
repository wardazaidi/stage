# Notice — Espace & synthèse

---

## Module : Modules (`maSocieteModules`)

| | |
|---|---|
| **Version notice** | v25.13 |
| **Route** | `/dashboard/maSocieteModules` |
| **Technologie** | React natif |

### Rôle

Catalogue de toutes les vues du dossier : point d’entrée pour découvrir les fonctionnalités, lire la **notice** et la **version** documentée de chaque module.

### Fonctionnalités

- Grille ou liste des modules par **famille** (société, commercial, documents…).
- Repères visuels sur les champs : **vert** = valide, **rouge** = à compléter (selon contexte).
- Zone centrale pleine hauteur du HUB.

### Liens avec d’autres modules

- Chaque carte renvoie vers la vue correspondante.
- Versions lues depuis `moduleNoticeVersions.json`.

### Conseils

- Commencez ici lors d’une prise en main.
- Comparez la version notice avec **À propos** (version produit globale).

---

## Module : Tableau de bord (`dashboardAnalytics`)

| | |
|---|---|
| **Version notice** | v20.00 |
| **Route** | `/dashboard/dashboardAnalytics` |

### Rôle

Synthèse visuelle : indicateurs, tendances et priorités pour le dossier société courant.

### Fonctionnalités

- KPIs agrégés (selon données disponibles).
- Vue d’ensemble avant d’entrer dans le détail métier.

### Liens

- Alimenté par les données des modules saisis (commercial, exercices, etc.).
- Complète **Statistiques** (vue plus analytique multi-sociétés).

### Conseils

- Consultez-le en début de semaine pour prioriser les actions.
- Si vide : compléter juridique, exercices et premières saisies.
