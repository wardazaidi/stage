# Conseils d’utilisation — WARDA / FINAXIS

Guide pratique pour tirer le meilleur parti de l’application au quotidien.

---

## 1. Avant de commencer

### 1.1 Lancement correct

- **Ne pas** ouvrir `index.html` en double-clic (`file://` provoque des erreurs CORS).
- Utiliser : `npm run index` puis **http://localhost:5176/** (ou l’URL de votre environnement).

### 1.2 Ordre de mise en place d’un nouveau dossier

1. **Juridique** + **Fiscal** (identité et régimes).
2. **Exercices** — créer l’exercice courant et le définir comme actif.
3. **Paramètres** — activer les modules utiles (social, GC, etc.).
4. **Plan comptable** — charger / fusionner le PCG (onglet Comptabilité).
5. **Utilisateurs Ma Société** + **Espaces société** si plusieurs collaborateurs.
6. Ensuite : commercial, compta, GED selon le besoin.

---

## 2. Exercice actif : réflexe indispensable

- Vérifiez **toujours** l’exercice affiché en en-tête du HUB avant toute saisie.
- Une facture ou une pièce GED dans le mauvais exercice complique la clôture.
- En fin d’exercice : clôture contrôlée depuis **Exercices**, puis bascule sur l’exercice suivant.

---

## 3. Comptabilité générale

### 3.1 Plan PCG

- Fusionnez le catalogue ANC avant les premières saisies.
- Les **immobilisations** n’acceptent que des comptes **présents dans le plan** (classes 2, 28, 681).
- Choisissez dans la liste déroulante ou saisissez un numéro exact ; un compte inventé sera **refusé** à la sortie du champ.

### 3.2 Immobilisations

| Conseil | Détail |
|---------|--------|
| Saisie fluide | Libellé et fournisseur : enregistrement au blur ; Tab/Entrée pour passer au champ suivant |
| Comptes 28 / 681 | Utilisez **Suggérer 28 / 681** si besoin — pas de remplissage automatique au compte immo |
| Plan global | Consultez **Par année** pour la vision fiscale ; **Par mois** pour le détail |
| Dotations | **Générer dotations du mois → OD** après validation des fiches |
| Erreur compte | Si message « absent du plan PCG », créez le compte dans le plan ou choisissez-en un existant |

### 3.3 Grand livre

- **Dupliquer** : reprendre une écriture en brouillard avec nouvelle date.
- **Extourner** : contre-passation ; vérifiez le journal et la pièce générée.

### 3.4 Rapprochement bancaire

- Pointez le compte **512** ; archivez le relevé en GED lorsque c’est requis par votre procédure.

---

## 4. Gestion commerciale

- Paramétrez l’**émetteur** (depuis juridique) avant d’éditer devis/factures.
- Respectez le **cycle de statuts** : brouillon → transmis → validé pour ne pas bloquer les avoirs.
- Compte **demo@demo.com** : jeu de démo WARDA disponible pour formation (~30 pièces / type).

---

## 5. GED

- Naviguez **Exercice → rubrique OEC** ; ne mélangez pas les exercices.
- L’**objet e-mail** reprend le nom du fichier : renommez les pièces mal libellées avant envoi.
- Utilisez le **filtre rubriques** (complètes / vides) pour le contrôle de complétude.

---

## 6. Notes de frais & frais kilométriques

- **NDF** : une fois « Transmise », la GED est alimentée — vérifiez la rubrique Achats.
- **IK** : validez **mois par mois** ; le document mensuel part en GED.
- Ne confondez pas IK (barème km) et NDF (notes de frais classiques).

---

## 7. Réseau SIRET

- Maintenez **Liens des sociétés** à jour avant d’attribuer des espaces collaborateurs.
- Utilisez la **file de liaison** (`Lier les sociétés`) pour les rattachements manuels sans polluer le tableau principal.

---

## 8. Messagerie

- Aucun e-mail n’est envoyé **depuis les serveurs WARDA** : votre Outlook / Mail / Thunderbird s’ouvre avec le message prérempli.
- Validez l’**envoi réel** dans votre client mail après confirmation dans WARDA.
- Consultez l’onglet **Envois e-mail** pour les identifiants et accès en attente.

---

## 9. Sauvegarde & export

- Exportez régulièrement le dossier en **JSON** (vue Export) avant opérations massives.
- La **Sauvegarde** locale garde un historique limité de snapshots — ne remplace pas une sauvegarde serveur / IT.

---

## 10. Diagnostic & qualité

- Lancez **Diagnostic** après import ou migration.
- **Données incomplètes** : liste des champs bloquants pour exports / liasses.
- **État d’avancement** : suivi mensuel pour piloter les missions (comptable, fiscal…).

---

## 11. Profils et sécurité

- Principe du **moindre privilège** : n’ouvrez que les modules nécessaires par collaborateur.
- **Accès externes** : durée courte, périmètre minimal, révocation après mission.
- Super-admin : réserver aux personnes de confiance (administration globale).

---

## 12. En cas de problème

| Symptôme | Piste |
|----------|--------|
| Page blanche / module bloqué | Vérifier console navigateur ; relancer `npm run index` |
| Compte immo refusé | Vérifier plan PCG ; pas de préfixe seul ambigu |
| GED vide | Vérifier exercice actif et rubrique |
| Données anciennes visibles | Vider cache ou resynchroniser IndexedDB (admin) |
| Version affichée ancienne | Recharger F5 ; version bandeau = `app-brand.js` |

---

## 13. Ressources dans l’application

- **Modules** : notice et version par écran.
- **À propos** : changelog détaillé par version produit.
- **Documentation projet** : dossier `docs/` (ce fichier et notices associées).

---

*Pour le détail module par module, voir `docs/notices/`.*
