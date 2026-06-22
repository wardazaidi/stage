-- Corrections finales:
-- C1: ETABLISSEMENT -> etablissement_id PK + FK alignée
-- C4: DOCUMENT polymorphe -> (entite_type, entite_id) + contraintes
-- C5: 1NF -> extractions relationnelles (audit détaillé, mois km verrouillés)
-- Script idempotent pour base existante.

BEGIN;

-- =========================================================
-- C1 - ETABLISSEMENT
-- =========================================================
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'etablissement' AND column_name = 'id'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'etablissement' AND column_name = 'etablissement_id'
    ) THEN
        ALTER TABLE etablissement RENAME COLUMN id TO etablissement_id;
    END IF;
END $$;

ALTER TABLE etablissement ADD COLUMN IF NOT EXISTS etablissement_id TEXT;

UPDATE etablissement
SET etablissement_id = COALESCE(
    etablissement_id,
    'etb_' || substr(md5(random()::text || clock_timestamp()::text), 1, 24)
)
WHERE etablissement_id IS NULL OR btrim(etablissement_id) = '';

ALTER TABLE etablissement ALTER COLUMN etablissement_id SET NOT NULL;

DO $$
DECLARE
    pk_name text;
    pk_col text;
BEGIN
    SELECT kcu.column_name INTO pk_col
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
     AND tc.table_name = kcu.table_name
    WHERE tc.table_schema = 'public' AND tc.table_name = 'etablissement' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;

    SELECT tc.constraint_name INTO pk_name
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema = 'public' AND tc.table_name = 'etablissement' AND tc.constraint_type = 'PRIMARY KEY'
    LIMIT 1;
    IF pk_col IS DISTINCT FROM 'etablissement_id' AND pk_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE etablissement DROP CONSTRAINT %I', pk_name);
        ALTER TABLE etablissement ADD CONSTRAINT etablissement_pkey PRIMARY KEY (etablissement_id);
    ELSIF pk_name IS NULL THEN
        ALTER TABLE etablissement ADD CONSTRAINT etablissement_pkey PRIMARY KEY (etablissement_id);
    END IF;
END $$;

ALTER TABLE compte_etablissement
    DROP CONSTRAINT IF EXISTS compte_etablissement_etablissement_id_fkey,
    ADD CONSTRAINT compte_etablissement_etablissement_id_fkey
        FOREIGN KEY (etablissement_id) REFERENCES etablissement(etablissement_id) ON DELETE SET NULL;

-- =========================================================
-- C4 - DOCUMENT POLYMORPHE
-- =========================================================
ALTER TABLE document
    ADD COLUMN IF NOT EXISTS entite_id TEXT,
    ADD COLUMN IF NOT EXISTS juridique_id TEXT;

-- Best-effort: mapper exercice_id -> juridique_id si l'ancien modèle existe
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'document' AND column_name = 'exercice_id'
    ) THEN
        UPDATE document d
        SET juridique_id = j.id
        FROM exercice e
        JOIN juridique j ON j.exercice_id = e.id
        WHERE d.juridique_id IS NULL
          AND d.exercice_id = e.id;
    END IF;
END $$;

-- Harmoniser entite_type et entite_id
UPDATE document
SET entite_type = CASE
    WHEN associe_id IS NOT NULL THEN 'ASSOCIE'
    WHEN client_id IS NOT NULL THEN 'CLIENT'
    ELSE 'JURIDIQUE'
END
WHERE entite_type IS NULL
   OR entite_type NOT IN ('JURIDIQUE', 'ASSOCIE', 'CLIENT');

UPDATE document
SET entite_id = COALESCE(
    entite_id,
    CASE
        WHEN entite_type = 'ASSOCIE' THEN associe_id
        WHEN entite_type = 'CLIENT' THEN client_id
        WHEN entite_type = 'JURIDIQUE' THEN juridique_id
        ELSE NULL
    END,
    'legacy_' || document_id
)
WHERE entite_id IS NULL OR btrim(entite_id) = '';

ALTER TABLE document
    ALTER COLUMN entite_type SET NOT NULL,
    ALTER COLUMN entite_id SET NOT NULL;

-- FK manquantes (idempotent via bloc)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema = 'public' AND table_name = 'document'
          AND constraint_name = 'document_juridique_id_fkey'
    ) THEN
        ALTER TABLE document
            ADD CONSTRAINT document_juridique_id_fkey
                FOREIGN KEY (juridique_id) REFERENCES juridique(id) ON DELETE CASCADE;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema = 'public' AND table_name = 'document'
          AND constraint_name = 'document_client_id_fkey'
    ) THEN
        ALTER TABLE document
            ADD CONSTRAINT document_client_id_fkey
                FOREIGN KEY (client_id) REFERENCES client(id) ON DELETE CASCADE;
    END IF;
END $$;

ALTER TABLE document DROP CONSTRAINT IF EXISTS chk_document_polymorphisme;
ALTER TABLE document
    ADD CONSTRAINT chk_document_polymorphisme
    CHECK (
        (entite_type = 'JURIDIQUE' AND juridique_id IS NOT NULL AND associe_id IS NULL AND client_id IS NULL AND entite_id = juridique_id) OR
        (entite_type = 'ASSOCIE' AND associe_id IS NOT NULL AND juridique_id IS NULL AND client_id IS NULL AND entite_id = associe_id) OR
        (entite_type = 'CLIENT' AND client_id IS NOT NULL AND juridique_id IS NULL AND associe_id IS NULL AND entite_id = client_id)
    ) NOT VALID;

-- Colonnes/index legacy
DROP INDEX IF EXISTS idx_document_exercice;
CREATE INDEX IF NOT EXISTS idx_document_entite ON document(entite_type, entite_id);
CREATE INDEX IF NOT EXISTS idx_document_juridique ON document(juridique_id);
CREATE INDEX IF NOT EXISTS idx_document_client ON document(client_id);

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'document' AND column_name = 'exercice_id'
    ) THEN
        ALTER TABLE document DROP COLUMN exercice_id;
    END IF;
END $$;

-- =========================================================
-- C5 - 1NF (extractions dédiées)
-- =========================================================
CREATE TABLE IF NOT EXISTS evenement_audit_valeur (
    id TEXT PRIMARY KEY,
    evenement_id TEXT NOT NULL REFERENCES evenement_audit(id) ON DELETE CASCADE,
    champ TEXT NOT NULL,
    ancienne_valeur TEXT,
    nouvelle_valeur TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_valeur_evenement ON evenement_audit_valeur(evenement_id);
CREATE INDEX IF NOT EXISTS idx_audit_valeur_champ ON evenement_audit_valeur(champ);

CREATE TABLE IF NOT EXISTS frais_km_mois_verrouille (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    mois DATE NOT NULL,
    date_verrouillage TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exercice_id, mois)
);

CREATE INDEX IF NOT EXISTS idx_frais_km_verrouille_exercice ON frais_km_mois_verrouille(exercice_id);
CREATE INDEX IF NOT EXISTS idx_frais_km_verrouille_mois ON frais_km_mois_verrouille(mois);

-- Migration best-effort de l'audit JSONB -> lignes atomiques
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'evenement_audit' AND column_name = 'ancienne_valeur'
    ) OR EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = 'evenement_audit' AND column_name = 'nouvelle_valeur'
    ) THEN
        INSERT INTO evenement_audit_valeur (id, evenement_id, champ, ancienne_valeur, nouvelle_valeur)
        SELECT
            md5(e.id || '|' || coalesce(o.champ, n.champ)) AS id,
            e.id AS evenement_id,
            coalesce(o.champ, n.champ) AS champ,
            o.val AS ancienne_valeur,
            n.val AS nouvelle_valeur
        FROM evenement_audit e
        LEFT JOIN LATERAL (
            SELECT key AS champ, value AS val
            FROM jsonb_each_text(
                CASE
                    WHEN to_regclass('public.evenement_audit') IS NOT NULL
                    THEN COALESCE(e.ancienne_valeur, '{}'::jsonb)
                    ELSE '{}'::jsonb
                END
            )
        ) o ON true
        FULL JOIN LATERAL (
            SELECT key AS champ, value AS val
            FROM jsonb_each_text(
                CASE
                    WHEN to_regclass('public.evenement_audit') IS NOT NULL
                    THEN COALESCE(e.nouvelle_valeur, '{}'::jsonb)
                    ELSE '{}'::jsonb
                END
            )
        ) n ON n.champ = o.champ
        WHERE coalesce(o.champ, n.champ) IS NOT NULL
        ON CONFLICT (id) DO NOTHING;

        ALTER TABLE evenement_audit DROP COLUMN IF EXISTS ancienne_valeur;
        ALTER TABLE evenement_audit DROP COLUMN IF EXISTS nouvelle_valeur;
    END IF;
END $$;

COMMIT;
