-- Migration: formaliser PARTICIPATION
-- - participation_id = PK technique (surrogate key)
-- - UNIQUE métier composite (societe_mere, societe_fille, date_debut)
-- Script idempotent pour base existante.

BEGIN;

-- 1) Harmoniser la PK technique: id -> participation_id
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'participation'
          AND column_name = 'id'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'participation'
          AND column_name = 'participation_id'
    ) THEN
        ALTER TABLE participation RENAME COLUMN id TO participation_id;
    END IF;
END $$;

-- 2) Ajouter les colonnes si absentes
ALTER TABLE participation
    ADD COLUMN IF NOT EXISTS participation_id TEXT,
    ADD COLUMN IF NOT EXISTS societe_mere TEXT,
    ADD COLUMN IF NOT EXISTS societe_fille TEXT,
    ADD COLUMN IF NOT EXISTS date_debut DATE;

-- 3) Backfill des données existantes
UPDATE participation
SET participation_id = COALESCE(
    participation_id,
    'part_' || substr(md5(random()::text || clock_timestamp()::text), 1, 24)
)
WHERE participation_id IS NULL OR btrim(participation_id) = '';

UPDATE participation
SET societe_mere = COALESCE(NULLIF(btrim(societe_mere), ''), 'MERE_' || left(participation_id, 16))
WHERE societe_mere IS NULL OR btrim(societe_mere) = '';

UPDATE participation
SET societe_fille = COALESCE(
    NULLIF(btrim(societe_fille), ''),
    NULLIF(btrim(societe), ''),
    'FILLE_' || left(participation_id, 16)
)
WHERE societe_fille IS NULL OR btrim(societe_fille) = '';

UPDATE participation
SET date_debut = COALESCE(date_debut, DATE '1900-01-01')
WHERE date_debut IS NULL;

-- 4) Dédupliquer pour permettre UNIQUE(societe_mere, societe_fille, date_debut)
WITH ranked AS (
    SELECT
        ctid,
        row_number() OVER (
            PARTITION BY societe_mere, societe_fille, date_debut
            ORDER BY participation_id
        ) AS rn
    FROM participation
)
UPDATE participation p
SET date_debut = p.date_debut + ((ranked.rn - 1)::int)
FROM ranked
WHERE p.ctid = ranked.ctid
  AND ranked.rn > 1;

-- 5) Contraintes NOT NULL
ALTER TABLE participation
    ALTER COLUMN participation_id SET NOT NULL,
    ALTER COLUMN societe_mere SET NOT NULL,
    ALTER COLUMN societe_fille SET NOT NULL,
    ALTER COLUMN date_debut SET NOT NULL;

-- 6) Garantir la PK sur participation_id
DO $$
DECLARE
    pk_name text;
BEGIN
    SELECT tc.constraint_name
    INTO pk_name
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema = 'public'
      AND tc.table_name = 'participation'
      AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;

    IF pk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE participation DROP CONSTRAINT %I', pk_name);
    END IF;

    ALTER TABLE participation
        ADD CONSTRAINT participation_pkey PRIMARY KEY (participation_id);
END $$;

-- 7) Contrainte d'unicité métier composite
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'participation'
          AND constraint_name = 'uq_participation_societes_date'
    ) THEN
        ALTER TABLE participation
            ADD CONSTRAINT uq_participation_societes_date
            UNIQUE (societe_mere, societe_fille, date_debut);
    END IF;
END $$;

COMMIT;
