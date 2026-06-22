-- Corrections de redondances
-- 1) ADMINISTRATEUR.societes (si présent) supprimé au profit de admin_societe
-- 2) ASSOCIE.utilise_vehicule supprimé (lien porté par vehicule.proprietaire_associe_id)
-- 3) JURIDIQUE.vehiculeUtilisateur remplacé par juridique.vehicule_utilisateur_id (FK nommée)

BEGIN;

-- La vue vue_associes dépend de la structure d'associe.
DROP VIEW IF EXISTS vue_associes;

-- 1) ADMINISTRATEUR.societes (legacy JSON) -> suppression
ALTER TABLE administrateur
    DROP COLUMN IF EXISTS societes;

-- 2) ASSOCIE.utilise_vehicule -> suppression
ALTER TABLE associe
    DROP COLUMN IF EXISTS utilise_vehicule;

-- 3) JURIDIQUE.vehiculeUtilisateur -> juridique.vehicule_utilisateur_id
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'juridique'
          AND column_name = 'vehiculeutilisateur'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'juridique'
          AND column_name = 'vehicule_utilisateur_id'
    ) THEN
        ALTER TABLE juridique RENAME COLUMN vehiculeutilisateur TO vehicule_utilisateur_id;
    END IF;
END $$;

ALTER TABLE juridique
    ADD COLUMN IF NOT EXISTS vehicule_utilisateur_id TEXT;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'juridique'
          AND constraint_name = 'fk_juridique_vehicule_utilisateur'
    ) THEN
        ALTER TABLE juridique
            ADD CONSTRAINT fk_juridique_vehicule_utilisateur
            FOREIGN KEY (vehicule_utilisateur_id) REFERENCES vehicule(vehicule_id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_juridique_vehicule_utilisateur
    ON juridique(vehicule_utilisateur_id);

CREATE OR REPLACE VIEW vue_associes AS
SELECT a.*, e.code_exercice, e.societe_id
FROM associe a
JOIN exercice e ON e.id = a.exercice_id;

COMMIT;
