# Base de données PostgreSQL — WARDA / FINAXIS

**Version document :** 1.0 · **Application :** v25.13 · **Mai 2026

Guide de **création complète** de la base PostgreSQL alignée sur le [MCD](./MCD.md) et les [relations de données](./RELATIONS_DONNEES.md).

---

## 1) Deux modes de persistance

| Mode | Stockage | Usage |
|------|----------|--------|
| **HUB seul (navigateur)** | `localStorage` (`adminAccounts`) + **IndexedDB** (GED, espaces) | `npm run index` — pas de PostgreSQL requis |
| **HUB + API** | PostgreSQL + `kv_store` (miroir JSON) + tables relationnelles | `npm run dev:pg` |

La base PostgreSQL est **optionnelle** pour le frontend seul, mais **nécessaire** pour l’API, la multi-session serveur et l’ETL relationnel (FEC, reporting, sauvegardes centralisées).

---

## 2) Prérequis

- **PostgreSQL** 14+ (local ou cloud)
- **Node.js** 18+ (scripts d’init)
- Compte avec droit `CREATE DATABASE` (si `--create-db`)

---

## 3) Configuration

```bash
# À la racine du projet
copy server\.env.example server\.env
```

Éditer `server/.env` :

```env
DATABASE_URL=postgresql://postgres:VOTRE_MOT_DE_PASSE@localhost:5432/finaxis
DATABASE_SSL=false
PORT=3001
```

| Variable | Rôle |
|----------|------|
| `DATABASE_URL` | Connexion base `finaxis` |
| `DATABASE_SSL` | `true` pour hébergement cloud |
| `PORT` | API Express (défaut 3001) |

---

## 4) Création complète en une commande

```bash
npm run db:init -- --create-db
```

Sans créer la base (déjà créée manuellement) :

```bash
npm run db:init
```

Simulation (affiche les fichiers sans exécuter) :

```bash
set DRY_RUN=true
npm run db:init
```

### Ordre d’application SQL

1. `server/schema.sql` — socle (admin, société, exercice, juridique, social, fiscal, associés, véhicules, établissements, participations, documents, trajets, clients, audit, notifications, accès externes, GC, kv_store)
2. Migrations `20260324_*` — corrections IDs, dates, contraintes
3. `server/migrations/20260531_comptabilite_frais_ged_extension.sql` — **compta, NDF, IK, GED, espaces, imports**

---

## 5) Création manuelle (psql)

```bash
psql -U postgres -c "CREATE DATABASE finaxis ENCODING 'UTF8';"
psql -U postgres -d finaxis -f server/schema.sql
psql -U postgres -d finaxis -f server/migrations/20260324_participation_pk_unique.sql
# … autres migrations 20260324_* dans l’ordre du script init-database.mjs
psql -U postgres -d finaxis -f server/migrations/20260531_comptabilite_frais_ged_extension.sql
```

---

## 6) Inventaire des tables (après init complète)

### 6.1 Cœur & exercice

| Table | Rôle |
|-------|------|
| `administrateur` | Comptes utilisateurs |
| `dirigeant` | Profil dirigeant 1:1 admin |
| `societe` | Dossiers société |
| `admin_societe` | Liaison N:N admin ↔ société |
| `exercice` | Périodes comptables |
| `juridique`, `social`, `fiscal` | Blocs 1:1 exercice |

### 6.2 Réseau & associés

| Table | Rôle |
|-------|------|
| `associe`, `vehicule`, `etablissement`, `participation` | Réseau dossier |
| `document` | Pièces (polymorphe juridique/associé/client) |
| `client` | Clients (legacy société) |

### 6.3 Frais & déplacements

| Table | Rôle |
|-------|------|
| `trajet` | Indemnités kilométriques (lignes trajet) |
| `frais_km_mois_verrouille` | Mois IK payés / verrouillés |
| `ik_parametrage` | Comptes charge / liaison, barème |
| `ik_demande_decloture` | Demandes déclôture mois IK |
| `note_de_frais` | Document NDF par exercice |
| `note_de_frais_ligne` | Lignes de dépenses |
| `ndf_categorie_compte` | Mapping catégorie → compte PCG |

### 6.4 Comptabilité générale (extension 2026)

| Table | Rôle |
|-------|------|
| `comptabilite_exercice` | En-tête + `payload_json` (transition hub) |
| `plan_compte`, `code_tva`, `journal_compta` | Référentiels |
| `saisie_achat`, `saisie_vente`, `saisie_ecriture` | Brouillards |
| `ecriture`, `ecriture_ligne` | Pièces comptabilisées |
| `saisie_periodique` | Charges récurrentes |
| `fiche_immobilisation`, `dotation_immo` | Immos |
| `fiche_emprunt`, `echeance_emprunt` | Emprunts |
| `rapprochement_bancaire` | Rapprochement 512 |

### 6.5 Gestion commerciale

| Table | Rôle |
|-------|------|
| `gc_exercice_snapshot` | Snapshot JSON par exercice (aligné localStorage) |
| `gc_devis`, `gc_facture`, `gc_avoir` | Cycle commercial relationnel |
| `ref_etablissement`, `fiche_client`, … | Référentiel commercial étendu |

### 6.6 GED & espaces

| Table | Rôle |
|-------|------|
| `ged_document` | Métadonnées pièces |
| `ged_fichier` | Binaire (BYTEA) ou URL externe |
| `platform_workspace` | Registre espaces SIRET |
| `admin_workspace_link` | Attribution collaborateurs |

### 6.7 Système

| Table | Rôle |
|-------|------|
| `kv_store` | Miroir JSON (`adminAccounts`, audit, …) |
| `notification`, `acces_externe` | Messagerie & partages |
| `evenement_audit`, `evenement_audit_valeur` | Audit |
| `etat_avancement_suivi` | Coches mensuelles |
| `import_en_attente` | Files Excel |
| `compte_etablissement` | Accès établissement |

### 6.8 Vues SQL utiles

- `vue_dossier_permanent`, `vue_associes`, `vue_vehicules`, `vue_frais_kilometriques`
- `vue_comptabilite_exercice`, `vue_note_de_frais`
- `vue_gestion_commerciale`, `vue_etablissements`, `vue_participations`

---

## 7) Correspondance MCD ↔ tables

| Entité MCD | Table(s) PostgreSQL |
|------------|---------------------|
| Administrateur | `administrateur`, `dirigeant` |
| Société / Exercice | `societe`, `exercice` |
| Comptabilité | `comptabilite_exercice` + tables filles |
| Fiche immo / emprunt | `fiche_immobilisation`, `fiche_emprunt`, … |
| Note de frais | `note_de_frais`, `note_de_frais_ligne` |
| Trajet IK | `trajet`, `frais_km_mois_verrouille` |
| Document GED | `ged_document`, `ged_fichier` |
| GC | `gc_*`, `gc_exercice_snapshot` |
| Espace société | `platform_workspace` |

**IndexedDB navigateur** (hors PostgreSQL) : `DocumentManagerDB`, `FinaxisAppRegistry` — voir [RELATIONS_DONNEES.md](./RELATIONS_DONNEES.md).

---

## 8) Charger les données existantes

### 8.1 Export depuis le navigateur

Vue **Export** → JSON du dossier (`adminAccounts`, etc.).

### 8.2 Import API (kv_store)

```bash
npm run dev:api
node scripts/import-to-postgres.js chemin/export.json http://localhost:3001
```

### 8.3 ETL vers tables relationnelles

```bash
node scripts/migrate-kv-to-relational.js
```

Idempotent (`ON CONFLICT`). Compléter ensuite la synchro **comptabilité** / **NDF** (évolution API prévue — voir [ROADMAP_EVOLUTIONS.md](./ROADMAP_EVOLUTIONS.md)).

---

## 9) Démarrer la stack complète

```bash
npm run dev:pg
```

- Frontend : http://localhost:5176/
- API : http://localhost:3001/
- Test : `GET http://localhost:3001/api/health` → `{ "ok": true, "db": "postgres" }`

---

## 10) Maintenance

| Action | Commande |
|--------|----------|
| Réappliquer le schéma (idempotent) | `npm run db:init` |
| Sauvegarde | `pg_dump -U postgres finaxis > backup_finaxis.sql` |
| Restauration | `psql -U postgres -d finaxis < backup_finaxis.sql` |

---

## 11) Évolutions prévues (schéma)

Aligné sur la feuille de route produit :

- ETL complet `exercice.comptabilite` → tables normalisées (sans seulement `payload_json`)
- ETL `hubNotesDeFrais` → `note_de_frais` + lignes
- Tables **FEC** export / **clôture** exercice
- Sync bidirectionnelle GED `ged_document` ↔ IndexedDB

Détail : [ROADMAP_EVOLUTIONS.md](./ROADMAP_EVOLUTIONS.md) et vue **Évolutions & suggestions**.

---

## 12) Dépannage

| Problème | Solution |
|----------|----------|
| `DATABASE_URL est absent` | Créer `server/.env` |
| `database "finaxis" does not exist` | `npm run db:init -- --create-db` |
| `extension btree_gist` | Installer contrib PostgreSQL ou commenter contrainte overlap exercice dans `schema.sql` |
| API sans données | Importer JSON puis `migrate-kv-to-relational.js` |
| Front seul sans API | Normal : données dans localStorage uniquement |

---

*WARDA / FINAXIS — Base de données v1.0*
