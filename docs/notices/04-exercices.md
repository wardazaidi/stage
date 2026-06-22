# Notice — Exercices

---

## Exercices (`exercices`)

**Version notice :** v25.01 · **Vue fusionnée unique**

### Rôle

Gestion du cycle de vie des exercices comptables : création, métadonnées, clôture, bascule de l’exercice actif, inventaire des données.

### Onglets intégrés

| Onglet | Ancienne vue | Contenu |
|--------|--------------|---------|
| Liste | — | Exercices du dossier, exercice actif |
| Actions | `exerciceActions` | Clôture, enchaînements |
| Complétion | `exerciceCompletionIncomplete` | Indicateurs incomplets |
| Données | `gestionDonneesExercices` | Inventaire par exercice |

### Liens

→ **Tous** les modules datés (GED, compta, GC, NDF, IK)  
→ Comparaison (N vs N-1)

### Conseils

1. Créez l’exercice N avant toute saisie métier.  
2. Vérifiez l’exercice actif en en-tête HUB après chaque connexion.  
3. À la clôture : contrôlez Complétion et Diagnostic avant verrouillage.

### Règles

- Un seul exercice **actif** à la fois par session utilisateur.
- Les URL historiques (`exerciceActions`, etc.) redirigent vers Exercices.
