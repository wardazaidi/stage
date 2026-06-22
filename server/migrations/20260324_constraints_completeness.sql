-- Renforcement du modèle : contraintes intégrité + attributs manquants
-- - statut/date radiation SOCIETE
-- - dates de mandat DIRIGEANT
-- - XOR propriétaire VEHICULE
-- - somme PARTICIPATION.pourcentage_capital <= 100
-- - non-chevauchement EXERCICE par SOCIETE

BEGIN;

-- DIRIGEANT : historique mandat
ALTER TABLE dirigeant
    ADD COLUMN IF NOT EXISTS date_debut_mandat DATE,
    ADD COLUMN IF NOT EXISTS date_fin_mandat DATE;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema='public' AND table_name='dirigeant'
          AND constraint_name='chk_dirigeant_periode_mandat'
    ) THEN
        ALTER TABLE dirigeant
            ADD CONSTRAINT chk_dirigeant_periode_mandat
            CHECK (date_fin_mandat IS NULL OR date_debut_mandat IS NULL OR date_fin_mandat >= date_debut_mandat);
    END IF;
END $$;

-- SOCIETE : statut / radiation
ALTER TABLE societe
    ADD COLUMN IF NOT EXISTS statut_societe TEXT,
    ADD COLUMN IF NOT EXISTS date_radiation DATE;

UPDATE societe
SET statut_societe = COALESCE(NULLIF(statut_societe, ''), 'active')
WHERE statut_societe IS NULL OR btrim(statut_societe) = '';

ALTER TABLE societe
    ALTER COLUMN statut_societe SET NOT NULL,
    ALTER COLUMN statut_societe SET DEFAULT 'active';

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema='public' AND table_name='societe'
          AND constraint_name='chk_societe_statut'
    ) THEN
        ALTER TABLE societe
            ADD CONSTRAINT chk_societe_statut
            CHECK (statut_societe IN ('active', 'radiee', 'suspendue', 'en_sommeil'));
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema='public' AND table_name='societe'
          AND constraint_name='chk_societe_radiation'
    ) THEN
        ALTER TABLE societe
            ADD CONSTRAINT chk_societe_radiation
            CHECK ((statut_societe = 'radiee' AND date_radiation IS NOT NULL) OR (statut_societe <> 'radiee'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_admin_societe_attribue_par ON admin_societe(attribue_par_id);

-- EXERCICE : dates cohérentes + exclusion de chevauchement
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema='public' AND table_name='exercice'
          AND constraint_name='chk_exercice_dates'
    ) THEN
        ALTER TABLE exercice
            ADD CONSTRAINT chk_exercice_dates CHECK (date_fin >= date_debut);
    END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname='public'
          AND t.relname='exercice'
          AND c.conname='ex_exercice_no_overlap'
    ) THEN
        ALTER TABLE exercice
            ADD CONSTRAINT ex_exercice_no_overlap
            EXCLUDE USING gist (
                societe_id WITH =,
                daterange(date_debut, date_fin, '[]') WITH &&
            );
    END IF;
END $$;

-- VEHICULE : XOR propriétaire associé/dirigeant
ALTER TABLE vehicule
    ADD COLUMN IF NOT EXISTS est_proprietaire_dirigeant BOOLEAN;

UPDATE vehicule
SET est_proprietaire_dirigeant = COALESCE(est_proprietaire_dirigeant, proprietaire_associe_id IS NULL);

ALTER TABLE vehicule
    ALTER COLUMN est_proprietaire_dirigeant SET NOT NULL,
    ALTER COLUMN est_proprietaire_dirigeant SET DEFAULT false;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema='public' AND table_name='vehicule'
          AND constraint_name='chk_vehicule_owner_xor'
    ) THEN
        ALTER TABLE vehicule
            ADD CONSTRAINT chk_vehicule_owner_xor
            CHECK (
                (proprietaire_associe_id IS NOT NULL AND est_proprietaire_dirigeant = false) OR
                (proprietaire_associe_id IS NULL AND est_proprietaire_dirigeant = true)
            );
    END IF;
END $$;

-- PARTICIPATION : bornes + somme <= 100
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.table_constraints
        WHERE table_schema='public' AND table_name='participation'
          AND constraint_name='chk_participation_capital_0_100'
    ) THEN
        ALTER TABLE participation
            ADD CONSTRAINT chk_participation_capital_0_100
            CHECK (pourcentage_capital >= 0 AND pourcentage_capital <= 100);
    END IF;
END $$;

CREATE OR REPLACE FUNCTION fn_check_participation_capital_total()
RETURNS trigger AS $$
DECLARE
    v_total NUMERIC(7,2);
BEGIN
    SELECT COALESCE(SUM(pourcentage_capital), 0)
    INTO v_total
    FROM participation
    WHERE exercice_id = NEW.exercice_id
      AND societe_mere = NEW.societe_mere
      AND participation_id <> COALESCE(NEW.participation_id, '');

    v_total := v_total + COALESCE(NEW.pourcentage_capital, 0);
    IF v_total > 100 THEN
        RAISE EXCEPTION 'Somme pourcentage_capital > 100%% pour exercice_id=% et societe_mere=% (total=%)',
            NEW.exercice_id, NEW.societe_mere, v_total;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_check_participation_capital_total ON participation;
CREATE TRIGGER trg_check_participation_capital_total
BEFORE INSERT OR UPDATE ON participation
FOR EACH ROW
EXECUTE FUNCTION fn_check_participation_capital_total();

COMMIT;
