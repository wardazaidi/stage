-- Migration: uniformiser les PK techniques
-- - associe.id -> associe.associe_id
-- - vehicule.id -> vehicule.vehicule_id
-- - document.id -> document.document_id
-- + aligner les FKs vers associe(associe_id)
-- Script idempotent pour base existante.

BEGIN;

-- 1) Renommer les colonnes PK existantes si nécessaire
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'associe' AND column_name = 'id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'associe' AND column_name = 'associe_id'
    ) THEN
        ALTER TABLE associe RENAME COLUMN id TO associe_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'vehicule' AND column_name = 'id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'vehicule' AND column_name = 'vehicule_id'
    ) THEN
        ALTER TABLE vehicule RENAME COLUMN id TO vehicule_id;
    END IF;

    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'document' AND column_name = 'id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'document' AND column_name = 'document_id'
    ) THEN
        ALTER TABLE document RENAME COLUMN id TO document_id;
    END IF;
END $$;

-- 2) Ajouter les colonnes si absentes
ALTER TABLE associe ADD COLUMN IF NOT EXISTS associe_id TEXT;
ALTER TABLE vehicule ADD COLUMN IF NOT EXISTS vehicule_id TEXT;
ALTER TABLE document ADD COLUMN IF NOT EXISTS document_id TEXT;

-- 3) Backfill des PK manquantes
UPDATE associe
SET associe_id = COALESCE(
    associe_id,
    'asc_' || substr(md5(random()::text || clock_timestamp()::text), 1, 24)
)
WHERE associe_id IS NULL OR btrim(associe_id) = '';

UPDATE vehicule
SET vehicule_id = COALESCE(
    vehicule_id,
    'veh_' || substr(md5(random()::text || clock_timestamp()::text), 1, 24)
)
WHERE vehicule_id IS NULL OR btrim(vehicule_id) = '';

UPDATE document
SET document_id = COALESCE(
    document_id,
    'doc_' || substr(md5(random()::text || clock_timestamp()::text), 1, 24)
)
WHERE document_id IS NULL OR btrim(document_id) = '';

-- 4) Colonnes PK en NOT NULL
ALTER TABLE associe ALTER COLUMN associe_id SET NOT NULL;
ALTER TABLE vehicule ALTER COLUMN vehicule_id SET NOT NULL;
ALTER TABLE document ALTER COLUMN document_id SET NOT NULL;

-- 5) Reposer les PK sur les nouvelles colonnes
DO $$
DECLARE
    pk_name text;
    pk_col text;
BEGIN
    -- associe
    SELECT kcu.column_name INTO pk_col
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
     AND tc.table_name = kcu.table_name
    WHERE tc.table_schema = 'public' AND tc.table_name = 'associe' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;
    SELECT tc.constraint_name INTO pk_name
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema = 'public' AND tc.table_name = 'associe' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;
    IF pk_col IS DISTINCT FROM 'associe_id' AND pk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE associe DROP CONSTRAINT %I', pk_name);
        ALTER TABLE associe ADD CONSTRAINT associe_pkey PRIMARY KEY (associe_id);
    ELSIF pk_name IS NULL THEN
        ALTER TABLE associe ADD CONSTRAINT associe_pkey PRIMARY KEY (associe_id);
    END IF;

    -- vehicule
    SELECT kcu.column_name INTO pk_col
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
     AND tc.table_name = kcu.table_name
    WHERE tc.table_schema = 'public' AND tc.table_name = 'vehicule' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;
    SELECT tc.constraint_name INTO pk_name
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema = 'public' AND tc.table_name = 'vehicule' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;
    IF pk_col IS DISTINCT FROM 'vehicule_id' AND pk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE vehicule DROP CONSTRAINT %I', pk_name);
        ALTER TABLE vehicule ADD CONSTRAINT vehicule_pkey PRIMARY KEY (vehicule_id);
    ELSIF pk_name IS NULL THEN
        ALTER TABLE vehicule ADD CONSTRAINT vehicule_pkey PRIMARY KEY (vehicule_id);
    END IF;

    -- document
    SELECT kcu.column_name INTO pk_col
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
     AND tc.table_name = kcu.table_name
    WHERE tc.table_schema = 'public' AND tc.table_name = 'document' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;
    SELECT tc.constraint_name INTO pk_name
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema = 'public' AND tc.table_name = 'document' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;
    IF pk_col IS DISTINCT FROM 'document_id' AND pk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE document DROP CONSTRAINT %I', pk_name);
        ALTER TABLE document ADD CONSTRAINT document_pkey PRIMARY KEY (document_id);
    ELSIF pk_name IS NULL THEN
        ALTER TABLE document ADD CONSTRAINT document_pkey PRIMARY KEY (document_id);
    END IF;
END $$;

-- 6) Reposer explicitement les FKs vers associe(associe_id)
ALTER TABLE vehicule
    DROP CONSTRAINT IF EXISTS vehicule_proprietaire_associe_id_fkey,
    ADD CONSTRAINT vehicule_proprietaire_associe_id_fkey
        FOREIGN KEY (proprietaire_associe_id) REFERENCES associe(associe_id) ON DELETE SET NULL;

ALTER TABLE document
    DROP CONSTRAINT IF EXISTS document_associe_id_fkey,
    ADD CONSTRAINT document_associe_id_fkey
        FOREIGN KEY (associe_id) REFERENCES associe(associe_id) ON DELETE CASCADE;

COMMIT;
