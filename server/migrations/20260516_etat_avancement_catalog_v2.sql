-- Référence catalogue « État d'avancement » v3 (cabinet d'expertise comptable).
-- Persistance applicative : localStorage (finaxis_etat_avancement_fiches_v1).
-- Migrations : src/lib/migrateEtatAvancementDoc.js (v1→v2 IDs + fiscal, v2→v3 suivi hebdomadaire).
-- Échéances : src/lib/etatAvancementEcheances.js
--
-- Sections : social, comptable, fiscal, juridique.
-- Saisie : coches par semaine ISO (ex. 2026-W20) selon échéance mensuelle / trimestrielle / annuelle / hebdo.

-- Exemple de table de référence si synchronisation serveur ultérieure :
-- CREATE TABLE IF NOT EXISTS etat_avancement_catalog_item (
--   id TEXT PRIMARY KEY,
--   section TEXT NOT NULL CHECK (section IN ('social', 'comptable', 'fiscal', 'juridique')),
--   label TEXT NOT NULL,
--   sort_order INT NOT NULL DEFAULT 0,
--   catalog_version INT NOT NULL DEFAULT 2
-- );

-- Aucune modification de schéma requise tant que la persistance reste côté client (localStorage).
