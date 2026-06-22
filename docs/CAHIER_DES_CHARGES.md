# Cahier des charges — WARDA / FINAXIS

**Version document :** 1.1 · **Application :** v25.13 · **Mai 2026  
**Code produit :** FINAXIS · **Déploiement / communication :** WARDA

---

## 1. Contexte et finalité

### 1.1 Présentation

WARDA (application **FINAXIS**) est une plateforme web de **gestion administrative et comptable multi-sociétés**. Elle s’adresse aux dirigeants, collaborateurs comptables et administrateurs qui pilotent un ou plusieurs dossiers société (SIRET), par **exercice comptable**.

### 1.2 Finalité

- **Centraliser** juridique, social, fiscal, commercial, comptabilité, GED et pilotage dans un **HUB unique**.
- **Réduire** les ressaisies et les erreurs grâce à des contrôles, un plan PCG intégré et des liens entre modules.
- **Déléguer** proprement (utilisateurs internes, espaces société, accès externes).
- **Assurer la traçabilité** (historiques, audit, notifications).

### 1.3 Périmètre géographique et réglementaire

- Droit et référentiels **français** : PCG ANC 2026, TVA, liasses, barème IK.
- Pas d’internationalisation complète dans la version actuelle.

---

## 2. Objectifs métier

| Objectif | Indicateur de succès |
|----------|----------------------|
| Gain de temps administratif | Saisie auto, imports Excel, génération d’écritures |
| Qualité des données | Diagnostic, données incomplètes, coches état d’avancement |
| Conformité comptable | Plan PCG, immobilisations, rapprochement bancaire |
| Collaboration | Messagerie, droits par module, accès externes |
| Continuité | Sauvegardes locales, export JSON |

---

## 3. Acteurs et profils

| Profil | Droits typiques |
|--------|-----------------|
| **Super-administrateur** | Tous dossiers, administration globale, registre espaces |
| **Administrateur société** | Utilisateurs Ma Société, paramètres, modules |
| **Collaborateur** | Modules accordés (lecture / écriture) |
| **Compte établissement** | Périmètre SIRET restreint |
| **Accès externe** | Consultation ou modification limitée, jeton temporaire |

---

## 4. Architecture fonctionnelle globale

### 4.1 Entrée application

1. **Connexion** (`/login`) — email / mot de passe.
2. **Sélection société** (`/select-company`) — société active obligatoire.
3. **HUB** (`/dashboard/*`) — navigation par modules.

### 4.2 Concepts transverses

| Concept | Rôle |
|---------|------|
| **Société (hub)** | Conteneur : juridique, exercices, modules |
| **Exercice actif** | Filtre dates, GED, compta, commercial |
| **Plan comptable PCG** | Référentiel des comptes (fusion catalogue + personnalisations) |
| **GED** | Arborescence par exercice et plan OEC |
| **Brouillard compta** | Achats, ventes, OD, trésorerie, périodiques, immos, emprunts |

### 4.3 Stack technique (contraintes)

- Frontend : **React + Vite** (`index.html`, `npm run index` → http://localhost:5176/).
- Coexistence **vues natives React** et **legacy** (iframe + `postMessage`).
- Persistance : **IndexedDB** hub, API Node/PostgreSQL selon déploiement.
- Marque : `js/core/app-brand.js` → `__APP_BRAND__`.

---

## 5. Périmètre fonctionnel par domaine

### 5.1 Espace & synthèse

- **Modules** : catalogue, notices, versions, repères champs (vert / rouge).
- **Tableau de bord** : KPI et priorités dossier.

### 5.2 Données société

- **Juridique** : identité légale, capital, SIRET, siège.
- **Social** : effectifs, masse salariale (si module activé).
- **Fiscal** : régimes TVA, IS/IR, options.
- **Associés** : parts, mandats.
- **Véhicules** : parc, lien IK.
- **Comptabilité générale** (détail § 5.7).

### 5.3 Réseau établissements

- **Établissements / participations / filiales** : tableaux natifs, sauvegarde auto.
- **Liens des sociétés** : vue réseau, filtres, file de liaison SIRET.
- **Lier les sociétés** : assistant SIRET, automatisations masse.
- **État d’avancement** : suivi mensuel fiches sociale / comptable / fiscale / juridique.

### 5.4 Exercices

- Création, clôture, bascule exercice actif.
- Onglets : liste, actions, complétion, inventaire données.
- Tous les modules « par exercice » dépendent de l’exercice sélectionné en en-tête HUB.

### 5.5 Gestion commerciale

- Articles, devis, factures, avoirs ; statuts et cycle acompte/solde.
- Archivage **GED Ventes** aux étapes clés.
- Jeu démo WARDA (~30 pièces / type) sur compte DEMO.

### 5.6 Frais & notes

- **Frais kilométriques** : barème, validation mensuelle, GED Achats.
- **Notes de frais** : document unique par exercice, GED obligatoire à la transmission.

### 5.7 Comptabilité générale (notice v25.14)

#### 5.7.1 Plan et paramètres

- Plan PCG ANC 2026, fusion catalogue, comptes mouvementés.
- Journaux : AN, ACH, VTE, BQ, CAI, OD.
- Codes TVA, auxiliaires tiers.

#### 5.7.2 Saisie et brouillard

| Onglet | Fonction |
|--------|----------|
| Achats | Factures fournisseurs, TVA, comptabilisation |
| Ventes | Factures clients |
| OD | Opérations diverses, dotations |
| Trésorerie | Mouvements banque / caisse |
| **Périodiques** | Charges récurrentes → génération lignes achats |
| **Immobilisations** | Fiches 2/28/681, plan amort., écarts |
| **Emprunts** | Tableau amortissement, comptes 16x |

#### 5.7.3 Immobilisations (spécifications détaillées)

- Interface **registre + fiche** (master-detail).
- **Une date** acquisition = mise en service.
- Comptes **2, 28, 681** : saisie **uniquement** depuis le plan PCG (refus hors plan au blur et à l’enregistrement).
- Bouton **Suggérer 28 / 681** à la demande (pas de préremplissage auto).
- **Plan d’amortissement global** : vue par **année** ou par **mois**, sous-totaux annuels.
- Génération acquisition → brouillard ACH ; dotations mensuelles → brouillard OD.
- Suppression fiche si pas de dotation OD comptabilisée.

#### 5.7.4 Contrôles et états

- Grand livre : **dupliquer / extourner** écriture.
- Lettrage manuel et automatique (classes 1–4).
- Rapprochement bancaire 512, archivage GED.
- Balance, export CSV, import journal.

### 5.8 GED & échanges

- Arborescence **exercice → plan OEC**.
- Prévisualisation PDF / image / HTML / texte.
- E-mail : objet = nom de fichier ; pas de serveur d’envoi WARDA.
- Export / import Excel ; file **Imports en attente**.

### 5.9 Pilotage

- Calendrier fiscal, tâches, workflow validations.
- Statistiques multi-sociétés (profil autorisé).

### 5.10 Messagerie & accès

- Notifications in-app + file d’envois e-mail à confirmer (mailto / partage natif).
- Accès externes : jetons, périmètre, durée.

### 5.11 Administration

- Utilisateurs Ma Société, espaces société (attribution SIRET).
- Gestion des comptes (super-admin), audit connexions.

---

## 6. Relations entre modules (résumé)

Voir [RELATIONS_FONCTIONNELLES.md](./RELATIONS_FONCTIONNELLES.md).

Chaînes principales :

1. **Commercial → GED Ventes** (devis/factures/avoirs).
2. **Achats / NDF / IK → GED Achats**.
3. **Compta brouillard → Écritures comptabilisées → Grand livre / Balance**.
4. **Immos / Emprunts / Périodiques → Brouillard → OD ou ACH**.
5. **Exercice actif → filtre toutes les vues métier**.

---

## 7. Exigences non fonctionnelles

### 7.1 Ergonomie

- Interface moderne (tokens `theme-modern.css`).
- Sauvegarde automatique sur la plupart des vues natives (délai réglable).
- Repères visuels : champs valides / à compléter.

### 7.2 Performance

- Build production `vite build`.
- Listes paginées sur grands volumes (grand livre).

### 7.3 Sécurité

- Contrôle d’accès par rôle et module.
- Pas d’envoi SMTP intégré (e-mail côté client).
- Validation des saisies (comptes PCG, montants, dates).

### 7.4 Maintenabilité

- Registre central `viewRegistry.js`.
- Documentation `docs/` tenue à jour.
- Tests Vitest sur moteurs critiques (ex. `saisieImmobilisations`).

---

## 8. Règles de gestion

1. Une **société active** est requise pour le HUB.
2. Un **exercice actif** est requis pour les opérations datées.
3. Les **droits module** priment sur la simple visibilité menu.
4. Les comptes d’**immobilisation** doivent exister dans le **plan PCG**.
5. La **GED** est obligatoire aux étapes configurées (NDF transmission, etc.).
6. Les actions destructives (reset, suppression fiche immo avec OD) sont **confirmées** ou **bloquées**.

---

## 9. Livrables documentation

| Livrable | Emplacement |
|----------|-------------|
| Cahier des charges | `docs/CAHIER_DES_CHARGES.md` |
| Catalogue modules | `docs/CATALOGUE_MODULES.md` |
| Relations fonctionnelles | `docs/RELATIONS_FONCTIONNELLES.md` |
| Conseils d’utilisation | `docs/CONSEILS_UTILISATION.md` |
| Notices par famille | `docs/notices/*.md` |
| MCD / relations données | `docs/MCD.md`, `docs/RELATIONS_DONNEES.md` |

---

## 10. Critères d’acceptation globaux

- [ ] Parcours connexion → société → module sans erreur bloquante.
- [ ] Bascule exercice reflétée sur compta, GED, commercial.
- [ ] Immobilisation : refus compte hors PCG, plan global annuel OK.
- [ ] Export JSON dossier et import journal opérationnels.
- [ ] Messagerie : envoi e-mail via client local sans serveur WARDA.
- [ ] Build `npm run build` réussi.

---

## 11. Hors périmètre (version actuelle)

- Application mobile native.
- Multi-devises / multi-langues.
- Paie complète / DSN.
- Envoi e-mail serveur SMTP intégré.

---

## 12. Évolutions prévues (indicatif)

- Extension progressive du natif React (réduction iframe legacy).
- Tableaux de bord décisionnels enrichis.
- Tests E2E et non-régression visuelle industrialisés.

---

*Document de référence — à faire évoluer avec chaque jalon produit (voir vue À propos et `aboutChangelog.json`).*
