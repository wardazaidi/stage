-- Migration: formaliser TRAJET
-- - trajet_id = PK technique (surrogate key)
-- - date = DATE NOT NULL (indispensable pour les calculs mensuels de remboursement km)
-- Script idempotent pour base existante.

BEGIN;

-- 1) Harmoniser la PK technique: id -> trajet_id
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'trajet'
          AND column_name = 'id'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'trajet'
          AND column_name = 'trajet_id'
    ) THEN
        ALTER TABLE trajet RENAME COLUMN id TO trajet_id;
    END IF;
END $$;

-- 2) Harmoniser la date métier: date_trajet -> date
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'trajet'
          AND column_name = 'date_trajet'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'trajet'
          AND column_name = 'date'
    ) THEN
        ALTER TABLE trajet RENAME COLUMN date_trajet TO date;
    END IF;
END $$;

-- 3) Ajouter les colonnes si absentes
ALTER TABLE trajet
    ADD COLUMN IF NOT EXISTS trajet_id TEXT,
    ADD COLUMN IF NOT EXISTS date DATE;

-- 4) Backfill sécurisé
UPDATE trajet
SET trajet_id = COALESCE(
    trajet_id,
    'trj_' || substr(md5(random()::text || clock_timestamp()::text), 1, 24)
)
WHERE trajet_id IS NULL OR btrim(trajet_id) = '';

-- Date par défaut neutre si absente (permet d'ajouter NOT NULL)
UPDATE trajet
SET date = COALESCE(date, DATE '1900-01-01')
WHERE date IS NULL;

-- 5) Contraintes NOT NULL
ALTER TABLE trajet
    ALTER COLUMN trajet_id SET NOT NULL,
    ALTER COLUMN date SET NOT NULL;

-- 6) Garantir la PK sur trajet_id
DO $$
DECLARE
    pk_name text;
BEGIN
    SELECT tc.constraint_name
    INTO pk_name
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'trajet'
      AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;

    IF pk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE trajet DROP CONSTRAINT %I', pk_name);
    END IF;

    ALTER TABLE trajet
        ADD CONSTRAINT trajet_pkey PRIMARY KEY (trajet_id);
END $$;

-- 7) Recréer l'index de date sur la bonne colonne
DROP INDEX IF EXISTS idx_trajet_date;
CREATE INDEX idx_trajet_date ON trajet(exercice_id, date);

COMMIT;
