-- Migration : contraintes UNIQUE(exercice_id, code_interne) sur associe et vehicule
-- + suppression de l'index redondant sur etablissement.code_interne
--
-- Contexte :
--   - associe.code_interne est utilisé par la logique JS pour lier les véhicules aux associés
--     via vehicule.proprietaire_associe_code_interne. Sans contrainte UNIQUE dans le scope
--     d'un exercice, deux associés du même exercice pourraient partager un code_interne,
--     créant des ambiguïtés de liaison.
--   - vehicule.code_interne est généré côté JS (50 chars aléatoires) et supposé unique
--     au sein d'un exercice ; la contrainte SQL l'enforce.
--   - etablissement.code_interne avait déjà une contrainte UNIQUE inline sur la colonne
--     ET un index UNIQUE séparé (redondant). L'index redondant est supprimé.
--
-- Script idempotent (IF NOT EXISTS / IF EXISTS).

BEGIN;

-- =========================================================
-- 1) ASSOCIE : remplacer l'index simple par un index UNIQUE composite
-- =========================================================
DROP INDEX IF EXISTS idx_associe_code_interne;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND tablename  = 'associe'
          AND indexname  = 'idx_associe_exercice_code_interne'
    ) THEN
        CREATE UNIQUE INDEX idx_associe_exercice_code_interne
            ON associe(exercice_id, code_interne);
    END IF;
END $$;

-- =========================================================
-- 2) VEHICULE : ajouter l'index UNIQUE composite
-- =========================================================
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_indexes
        WHERE schemaname = 'public'
          AND tablename  = 'vehicule'
          AND indexname  = 'idx_vehicule_exercice_code_interne'
    ) THEN
        CREATE UNIQUE INDEX idx_vehicule_exercice_code_interne
            ON vehicule(exercice_id, code_interne);
    END IF;
END $$;

-- =========================================================
-- 3) ETABLISSEMENT : supprimer l'index UNIQUE redondant
--    (la contrainte UNIQUE inline sur code_interne suffit)
-- =========================================================
DROP INDEX IF EXISTS idx_etablissement_code_interne;

COMMIT;
