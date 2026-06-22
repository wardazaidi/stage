# Notice — Données société

---

## Module : Juridique (`juridique`)

**Version notice :** v25.01 · **Sauvegarde :** automatique

### Rôle

Identité légale de la société : forme, capital, SIRET/RNA, siège, durée de vie, objet social.

### Fonctionnalités clés

- Fiche société complète avec pastille d’état de sauvegarde.
- Alimentation des en-têtes **gestion commerciale** et documents générés.

### Liens

→ Gestion commerciale (émetteur) · → Documents générés · → Liens SIRET

### Conseils

Renseignez le SIRET tôt ; vérifiez la cohérence avec **Liens des sociétés**.

---

## Module : Social (`social`)

**Version notice :** v25.01

### Rôle

Données RH : effectifs, rémunérations, cotisations (si module activé dans Paramètres).

### Liens

→ Fiscal · → État d’avancement (fiche sociale)

### Conseils

Activez le module dans **Paramètres** si vous gérez des salariés.

---

## Module : Fiscal (`fiscal`)

**Version notice :** v25.01

### Rôle

Régimes d’imposition, TVA, IS/IR, options et éléments pour les déclarations.

### Liens

→ Comptabilité (TVA, contrôle) · → Calendrier fiscal

### Conseils

Alignez le régime TVA avec les codes TVA en comptabilité.

---

## Module : Associés (`associes`)

**Version notice :** v25.01

### Rôle

Actionnaires / associés : parts, mandats, coordonnées.

### Liens

→ Juridique · → Import Excel (associés)

### Conseils

Utilisez l’import Excel pour les listes longues, puis validez dans **Imports en attente**.

---

## Module : Véhicules (`vehicules`)

**Version notice :** v25.01

### Rôle

Parc automobile, usage professionnel, lien avec les **frais kilométriques**.

### Liens

→ Frais kilométriques

### Conseils

Un véhicule par ligne ; immatriculation unique.

---

## Module : Comptabilité générale (`comptabiliteGenerale`)

**Version notice :** v25.14 · **Vue centrale du dossier comptable**

### Rôle

Plan PCG ANC 2026, saisie, brouillard, lettrage, grand livre, rapprochement, balance, modules **Périodiques**, **Immobilisations**, **Emprunts**.

### Fonctionnalités détaillées

| Zone | Description |
|------|-------------|
| Plan comptable | Fusion catalogue, comptes personnalisés, sous-comptes TVA |
| Brouillard | Achats, Ventes, OD, Trésorerie, Périodiques, Immos, Emprunts |
| Immobilisations | Registre + fiche ; comptes 2/28/681 **strictement PCG** ; plan global année/mois ; écarts |
| Grand livre | Dupliquer, extourner, lettrage classe 4 |
| Rapprochement | Compte 512, archivage GED |
| Export | CSV, import journal |

### Liens

→ GED · → Fiscal · → Gestion commerciale (tiers) · → Export / Import

### Conseils

Voir [CONSEILS_UTILISATION.md](../CONSEILS_UTILISATION.md) § Comptabilité et immobilisations.

**Immobilisations :** ne pas saisir de compte hors plan ; utiliser **Suggérer 28 / 681** ; générer dotations mensuelles vers OD.
