-- Migration: uniformiser la date DOCUMENT
-- - document.date_doc -> document.date
-- Script idempotent pour base existante.

BEGIN;

-- 1) Renommer date_doc -> date si nécessaire
DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'document'
          AND column_name = 'date_doc'
    ) AND NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'document'
          AND column_name = 'date'
    ) THEN
        ALTER TABLE document RENAME COLUMN date_doc TO date;
    END IF;
END $$;

-- 2) Ajouter la colonne date si absente (sécurité)
ALTER TABLE document
    ADD COLUMN IF NOT EXISTS date DATE;

COMMIT;
