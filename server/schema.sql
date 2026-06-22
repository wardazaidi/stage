-- ============================================
-- Schéma PostgreSQL - WARDA / FINAXIS
-- Tables relationnelles avec PK et FK
-- Aligné sur le MCD (docs/MCD.md)
-- Extension compta / NDF / GED : migrations/20260531_comptabilite_frais_ged_extension.sql
-- Init complète : npm run db:init (voir docs/BASE_DE_DONNEES.md)
-- ============================================
--
-- TOUT EST GÉRÉ VIA DES TABLES
-- Chaque entité métier est une table. Les vues UI (Dossier Permanent,
-- Gestion commerciale, Associés, Établissements, Participations, Véhicules,
-- Frais kilométriques) lisent/écrivent ces tables (via JSON/localStorage
-- en mode actuel, ou via requêtes SQL après migration).
--
-- Tables : administrateur, dirigeant, societe, admin_societe, exercice,
-- juridique, social, fiscal, associe, vehicule, etablissement, participation,
-- document, trajet, client, compte_etablissement, evenement_audit, kv_store
-- Vues SQL : voir section VUES (ci-dessous)
--
-- ============================================

-- Extensions optionnelles
-- CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- 1. ADMINISTRATEUR
-- ============================================
CREATE TABLE IF NOT EXISTS administrateur (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    societe_courante_id TEXT,
    created_by_id TEXT REFERENCES administrateur(id),
    date_creation TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    derniere_connexion TIMESTAMPTZ,
    custom_titles JSONB DEFAULT '{}',
    permissions JSONB DEFAULT '[]',
    active BOOLEAN NOT NULL DEFAULT true
);

CREATE INDEX idx_administrateur_username ON administrateur(username);
CREATE INDEX idx_administrateur_created_by ON administrateur(created_by_id);

-- ============================================
-- 2. DIRIGEANT (1:1 avec ADMINISTRATEUR)
-- ============================================
CREATE TABLE IF NOT EXISTS dirigeant (
    id TEXT PRIMARY KEY,
    administrateur_id TEXT NOT NULL UNIQUE REFERENCES administrateur(id) ON DELETE CASCADE,
    titre TEXT,
    nom TEXT,
    prenom TEXT,
    email TEXT,
    telephone TEXT,
    adresse TEXT,
    code_postal TEXT,
    ville TEXT,
    est_associe BOOLEAN DEFAULT false,
    date_debut_mandat DATE,
    date_fin_mandat DATE,
    CONSTRAINT chk_dirigeant_periode_mandat
        CHECK (date_fin_mandat IS NULL OR date_debut_mandat IS NULL OR date_fin_mandat >= date_debut_mandat)
);

CREATE INDEX idx_dirigeant_administrateur ON dirigeant(administrateur_id);

-- ============================================
-- 3. SOCIÉTÉ
-- ============================================
CREATE TABLE IF NOT EXISTS societe (
    id TEXT PRIMARY KEY,
    raison_sociale TEXT,
    siret TEXT UNIQUE,
    siren TEXT,
    code_interne TEXT NOT NULL UNIQUE,
    statut_societe TEXT NOT NULL DEFAULT 'active',
    date_radiation DATE,
    exercice_actif_id TEXT,
    parametres JSONB DEFAULT '{"gestionSalaries":"Non","etablissementsSecondaires":"Non","filialesParticipations":"Non"}',
    CONSTRAINT chk_societe_statut
        CHECK (statut_societe IN ('active', 'radiee', 'suspendue', 'en_sommeil')),
    CONSTRAINT chk_societe_radiation
        CHECK ((statut_societe = 'radiee' AND date_radiation IS NOT NULL) OR (statut_societe <> 'radiee'))
);

CREATE INDEX idx_societe_code_interne ON societe(code_interne);
CREATE INDEX idx_societe_siret ON societe(siret);

-- ============================================
-- 4. ADMIN_SOCIETE (N:N Administrateur ↔ Société)
-- ============================================
CREATE TABLE IF NOT EXISTS admin_societe (
    id TEXT PRIMARY KEY,
    administrateur_id TEXT NOT NULL REFERENCES administrateur(id) ON DELETE CASCADE,
    societe_id TEXT NOT NULL REFERENCES societe(id) ON DELETE CASCADE,
    type_acces TEXT DEFAULT 'proprietaire',
    date_attribution TIMESTAMPTZ DEFAULT NOW(),
    attribue_par_id TEXT REFERENCES administrateur(id),
    UNIQUE(administrateur_id, societe_id)
);

CREATE INDEX idx_admin_societe_admin ON admin_societe(administrateur_id);
CREATE INDEX idx_admin_societe_societe ON admin_societe(societe_id);
CREATE INDEX idx_admin_societe_attribue_par ON admin_societe(attribue_par_id);

-- ============================================
-- 5. EXERCICE
-- ============================================
CREATE TABLE IF NOT EXISTS exercice (
    id TEXT PRIMARY KEY,
    societe_id TEXT NOT NULL REFERENCES societe(id) ON DELETE CASCADE,
    date_debut DATE NOT NULL,
    date_fin DATE NOT NULL,
    code_exercice TEXT NOT NULL,
    statut TEXT NOT NULL DEFAULT 'ouvert',
    date_creation TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_exercice_societe ON exercice(societe_id);
CREATE UNIQUE INDEX idx_exercice_societe_code ON exercice(societe_id, code_exercice);
ALTER TABLE exercice
    ADD CONSTRAINT chk_exercice_dates
    CHECK (date_fin >= date_debut);
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE exercice
    ADD CONSTRAINT ex_exercice_no_overlap
    EXCLUDE USING gist (
        societe_id WITH =,
        daterange(date_debut, date_fin, '[]') WITH &&
    );

-- FK différée pour exercice_actif_id (societe -> exercice)
ALTER TABLE societe
    ADD CONSTRAINT fk_societe_exercice_actif
    FOREIGN KEY (exercice_actif_id) REFERENCES exercice(id)
    ON DELETE SET NULL
    DEFERRABLE INITIALLY DEFERRED;

-- ============================================
-- 6. JURIDIQUE (1:1 avec EXERCICE)
-- ============================================
CREATE TABLE IF NOT EXISTS juridique (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL UNIQUE REFERENCES exercice(id) ON DELETE CASCADE,
    raison_sociale TEXT,
    forme_juridique TEXT,
    capital_social NUMERIC(15,2) DEFAULT 0,
    siret TEXT,
    adresse TEXT,
    code_postal TEXT,
    ville TEXT,
    date_creation DATE,
    numero_rcs TEXT,
    objet_social TEXT,
    duree_societe INTEGER DEFAULT 99,
    date_cloture DATE,
    date_fin_societe DATE,
    gestion_salaries TEXT,
    nombre_associes INTEGER DEFAULT 0,
    enable_associes BOOLEAN DEFAULT false,
    nombre_etablissements INTEGER DEFAULT 0,
    enable_etablissements BOOLEAN DEFAULT false,
    nombre_participations INTEGER DEFAULT 0,
    enable_participations BOOLEAN DEFAULT false,
    champs_personnalises JSONB DEFAULT '{}'
);

CREATE UNIQUE INDEX idx_juridique_exercice ON juridique(exercice_id);

-- ============================================
-- 7. SOCIAL (1:1 avec EXERCICE)
-- ============================================
CREATE TABLE IF NOT EXISTS social (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL UNIQUE REFERENCES exercice(id) ON DELETE CASCADE,
    numero_urssaf TEXT,
    numero_siret TEXT,
    code_naf TEXT,
    libelle_naf TEXT,
    convention_collective TEXT,
    code_idcc TEXT,
    date_application_convention DATE,
    nombre_salaries INTEGER DEFAULT 0,
    nombre_cdi INTEGER DEFAULT 0,
    nombre_cdd INTEGER DEFAULT 0,
    nombre_temps_plein INTEGER DEFAULT 0,
    nombre_temps_partiel INTEGER DEFAULT 0,
    nombre_apprentis INTEGER DEFAULT 0,
    nombre_stagiaires INTEGER DEFAULT 0,
    effectif_moyen INTEGER DEFAULT 0,
    masse_salariale_annuelle NUMERIC(15,2) DEFAULT 0,
    salaire_moyen_brut NUMERIC(15,2) DEFAULT 0,
    charges_sociales NUMERIC(15,2) DEFAULT 0,
    taux_charges NUMERIC(5,2) DEFAULT 0,
    caisse_retraite TEXT,
    numero_caisse_retraite TEXT,
    caisse_prevoyance TEXT,
    numero_prevoyance TEXT,
    mutuelle_sante TEXT,
    numero_mutuelle TEXT,
    medecine_du_travail TEXT,
    numero_medecine_travail TEXT,
    comite_entreprise TEXT,
    delegues_syndicaux TEXT,
    comite_societe_economique TEXT,
    nombre_representants INTEGER DEFAULT 0,
    budget_formation NUMERIC(15,2) DEFAULT 0,
    nombre_heures_formation INTEGER DEFAULT 0,
    opco TEXT,
    numero_opco TEXT,
    document_unique_evaluation TEXT,
    date_derniere_duer DATE,
    taux_accident_travail NUMERIC(5,2) DEFAULT 0,
    nombre_accidents_travail INTEGER DEFAULT 0,
    numero_risque_professionnel TEXT,
    contrats_aides TEXT,
    type_contrats_aides TEXT,
    aides_emploi TEXT,
    credit_impot_apprentissage NUMERIC(15,2) DEFAULT 0,
    duree_travail_hebdo INTEGER DEFAULT 35,
    heures_supplementaires INTEGER DEFAULT 0,
    jours_feries INTEGER DEFAULT 0,
    jours_conges_payes INTEGER DEFAULT 25,
    jours_rtt INTEGER DEFAULT 0,
    inspection_travail TEXT,
    adresse_inspection TEXT,
    date_dernier_controle DATE,
    observations_controle TEXT,
    total_cotisations_patronales NUMERIC(15,2) DEFAULT 0,
    total_cotisations_salariales NUMERIC(15,2) DEFAULT 0,
    date_declaration_dsn DATE,
    periodicite_declaration TEXT,
    commentaires_social TEXT,
    observations_social TEXT,
    particularites TEXT,
    champs_personnalises JSONB DEFAULT '{}'
);

CREATE UNIQUE INDEX idx_social_exercice ON social(exercice_id);

-- ============================================
-- 8. FISCAL (1:1 avec EXERCICE)
-- ============================================
CREATE TABLE IF NOT EXISTS fiscal (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL UNIQUE REFERENCES exercice(id) ON DELETE CASCADE,
    numero_tva TEXT,
    regime_fiscal TEXT,
    type_impot TEXT,
    categorie_revenu TEXT,
    regime_tva TEXT,
    jour_depot_tva TEXT,
    centre_impots TEXT,
    commentaire_fiscal TEXT,
    observations_fiscal TEXT,
    champs_personnalises JSONB DEFAULT '{}'
);

CREATE UNIQUE INDEX idx_fiscal_exercice ON fiscal(exercice_id);

-- ============================================
-- 9. ASSOCIÉ (1:n avec EXERCICE, via JURIDIQUE)
-- ============================================
CREATE TABLE IF NOT EXISTS associe (
    associe_id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    code_interne TEXT NOT NULL,
    titre TEXT,
    nom TEXT,
    prenom TEXT,
    email TEXT,
    telephone TEXT,
    date_naissance DATE,
    lieu_naissance TEXT,
    nationalite TEXT,
    type_piece_identite TEXT,
    numero_piece_identite TEXT,
    expiration_piece_identite DATE,
    regime_matrimonial TEXT,
    conjoint_nom TEXT,
    conjoint_prenom TEXT,
    adresse TEXT,
    code_postal TEXT,
    ville TEXT,
    date_entree DATE,
    date_sortie DATE,
    etat_civil TEXT,
    nombre_parts INTEGER DEFAULT 0,
    montant_parts NUMERIC(15,2) DEFAULT 0,
    pourcentage_capital NUMERIC(5,2) DEFAULT 0,
    pourcentage_droits_vote NUMERIC(5,2) DEFAULT 0,
    valeur_totale_parts NUMERIC(15,2) DEFAULT 0,
    type_associe TEXT DEFAULT 'physique',
    societe_denomination TEXT,
    societe_forme TEXT,
    societe_siren TEXT,
    societe_siret TEXT,
    societe_adresse TEXT,
    societe_code_postal TEXT,
    societe_ville TEXT,
    representant_nom TEXT,
    representant_prenom TEXT,
    representant_fonction TEXT,
    associe_liens JSONB DEFAULT '[]',
    associe_lie BOOLEAN DEFAULT false,
    renseigner_id_conjoint BOOLEAN DEFAULT true
);

CREATE INDEX idx_associe_exercice ON associe(exercice_id);
CREATE UNIQUE INDEX idx_associe_exercice_code_interne ON associe(exercice_id, code_interne);

-- ============================================
-- 10. VÉHICULE (1:n JURIDIQUE, FK vers ASSOCIÉ)
-- ============================================
CREATE TABLE IF NOT EXISTS vehicule (
    vehicule_id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    code_interne TEXT NOT NULL,
    proprietaire_associe_id TEXT REFERENCES associe(associe_id) ON DELETE SET NULL,
    est_proprietaire_dirigeant BOOLEAN NOT NULL DEFAULT false,
    immatriculation TEXT,
    marque TEXT,
    modele TEXT,
    type_vehicule TEXT,
    energie_vehicule TEXT,
    date_achat_vehicule DATE,
    kilometrage_vehicule INTEGER DEFAULT 0,
    proprietaire_vehicule TEXT,
    usage_pro_pourcent INTEGER DEFAULT 0,
    puissance_fiscale_cv INTEGER DEFAULT 0,
    date_debut_remboursement_frais_km DATE,
    CONSTRAINT chk_vehicule_owner_xor
        CHECK (
            (proprietaire_associe_id IS NOT NULL AND est_proprietaire_dirigeant = false) OR
            (proprietaire_associe_id IS NULL AND est_proprietaire_dirigeant = true)
        )
);

CREATE INDEX idx_vehicule_exercice ON vehicule(exercice_id);
CREATE INDEX idx_vehicule_proprietaire ON vehicule(proprietaire_associe_id);
CREATE UNIQUE INDEX idx_vehicule_exercice_code_interne ON vehicule(exercice_id, code_interne);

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

CREATE INDEX IF NOT EXISTS idx_juridique_vehicule_utilisateur ON juridique(vehicule_utilisateur_id);

-- ============================================
-- 11. ÉTABLISSEMENT (1:n JURIDIQUE)
-- ============================================
CREATE TABLE IF NOT EXISTS etablissement (
    etablissement_id TEXT PRIMARY KEY,
    code_interne TEXT NOT NULL UNIQUE,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    denomination TEXT,
    siret TEXT,
    adresse TEXT,
    code_postal TEXT,
    ville TEXT,
    activite TEXT,
    nombre_salaries INTEGER DEFAULT 0
);

CREATE INDEX idx_etablissement_exercice ON etablissement(exercice_id);
-- Note : code_interne est déjà UNIQUE via la contrainte inline de la colonne (pas d'index séparé nécessaire).

-- ============================================
-- 12. PARTICIPATION (1:n JURIDIQUE)
-- ============================================
CREATE TABLE IF NOT EXISTS participation (
    participation_id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    societe_mere TEXT NOT NULL,
    societe_fille TEXT NOT NULL,
    date_debut DATE NOT NULL,
    societe TEXT,
    forme TEXT,
    siren TEXT,
    siret TEXT,
    pourcentage_capital NUMERIC(5,2) DEFAULT 0,
    pourcentage_vote NUMERIC(5,2) DEFAULT 0,
    role TEXT,
    CONSTRAINT uq_participation_societes_date
        UNIQUE (societe_mere, societe_fille, date_debut)
);

CREATE INDEX idx_participation_exercice ON participation(exercice_id);
ALTER TABLE participation
    ADD CONSTRAINT chk_participation_capital_0_100
    CHECK (pourcentage_capital >= 0 AND pourcentage_capital <= 100);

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

-- ============================================
-- 13. DOCUMENT (lié à EXERCICE ou ASSOCIÉ ou CLIENT)
-- ============================================
CREATE TABLE IF NOT EXISTS document (
    document_id TEXT PRIMARY KEY,
    code_interne TEXT NOT NULL,
    entite_type TEXT NOT NULL,
    entite_id TEXT NOT NULL,
    juridique_id TEXT REFERENCES juridique(id) ON DELETE CASCADE,
    associe_id TEXT REFERENCES associe(associe_id) ON DELETE CASCADE,
    client_id TEXT,
    nom TEXT,
    type_doc TEXT,
    date DATE,
    file_name TEXT,
    file_size INTEGER DEFAULT 0,
    url TEXT,
    CONSTRAINT chk_document_polymorphisme
        CHECK (
            (entite_type = 'JURIDIQUE' AND juridique_id IS NOT NULL AND associe_id IS NULL AND client_id IS NULL AND entite_id = juridique_id) OR
            (entite_type = 'ASSOCIE' AND associe_id IS NOT NULL AND juridique_id IS NULL AND client_id IS NULL AND entite_id = associe_id) OR
            (entite_type = 'CLIENT' AND client_id IS NOT NULL AND juridique_id IS NULL AND associe_id IS NULL AND entite_id = client_id)
        )
);

CREATE INDEX idx_document_entite ON document(entite_type, entite_id);
CREATE INDEX idx_document_juridique ON document(juridique_id);
CREATE INDEX idx_document_associe ON document(associe_id);
CREATE INDEX idx_document_client ON document(client_id);
CREATE INDEX idx_document_code ON document(code_interne);

-- ============================================
-- 14. TRAJET (frais kilométriques)
-- ============================================
CREATE TABLE IF NOT EXISTS trajet (
    trajet_id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    heure TEXT,
    adresse_depart TEXT,
    adresse_arrivee TEXT,
    distance_km NUMERIC(10,2) DEFAULT 0,
    type_deplacement TEXT,
    peage NUMERIC(10,2) DEFAULT 0,
    parking NUMERIC(10,2) DEFAULT 0,
    note TEXT,
    ref_type TEXT,
    ref_index INTEGER
);

CREATE INDEX idx_trajet_exercice ON trajet(exercice_id);
CREATE INDEX idx_trajet_date ON trajet(exercice_id, date);

-- ============================================
-- 15. CLIENT
-- ============================================
CREATE TABLE IF NOT EXISTS client (
    id TEXT PRIMARY KEY,
    societe_id TEXT NOT NULL REFERENCES societe(id) ON DELETE CASCADE,
    code_interne TEXT NOT NULL,
    nom TEXT,
    type_client TEXT,
    denomination TEXT,
    forme TEXT,
    siren TEXT,
    siret TEXT,
    rcs TEXT,
    contact TEXT,
    email TEXT,
    telephone TEXT,
    adresse TEXT,
    code_postal TEXT,
    ville TEXT,
    tva TEXT,
    remise NUMERIC(5,2) DEFAULT 0,
    notes TEXT
);

CREATE INDEX idx_client_societe ON client(societe_id);
CREATE INDEX idx_client_code ON client(code_interne);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.table_constraints
        WHERE table_schema = 'public'
          AND table_name = 'document'
          AND constraint_name = 'fk_document_client'
    ) THEN
        ALTER TABLE document
            ADD CONSTRAINT fk_document_client
            FOREIGN KEY (client_id) REFERENCES client(id) ON DELETE CASCADE;
    END IF;
END $$;

-- ============================================
-- 16. COMPTE_ÉTABLISSEMENT
-- ============================================
CREATE TABLE IF NOT EXISTS compte_etablissement (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    nom TEXT,
    prenom TEXT,
    email TEXT,
    etablissement_id TEXT REFERENCES etablissement(etablissement_id) ON DELETE SET NULL,
    societe_id TEXT NOT NULL REFERENCES societe(id) ON DELETE CASCADE,
    exercice_id TEXT REFERENCES exercice(id) ON DELETE SET NULL,
    date_creation TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    derniere_connexion TIMESTAMPTZ,
    active BOOLEAN NOT NULL DEFAULT true,
    espace_personnel JSONB DEFAULT '{}'
);

CREATE INDEX idx_compte_etab_societe ON compte_etablissement(societe_id);
CREATE INDEX idx_compte_etab_exercice ON compte_etablissement(exercice_id);

-- ============================================
-- 17. ÉVÉNEMENT_AUDIT
-- ============================================
CREATE TABLE IF NOT EXISTS evenement_audit (
    id TEXT PRIMARY KEY,
    date_event TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    administrateur_id TEXT REFERENCES administrateur(id) ON DELETE SET NULL,
    societe_id TEXT REFERENCES societe(id) ON DELETE SET NULL,
    exercice_id TEXT REFERENCES exercice(id) ON DELETE SET NULL,
    entity TEXT NOT NULL,
    action TEXT NOT NULL
);

CREATE INDEX idx_audit_admin ON evenement_audit(administrateur_id);
CREATE INDEX idx_audit_societe ON evenement_audit(societe_id);
CREATE INDEX idx_audit_date ON evenement_audit(date_event);

CREATE TABLE IF NOT EXISTS evenement_audit_valeur (
    id TEXT PRIMARY KEY,
    evenement_id TEXT NOT NULL REFERENCES evenement_audit(id) ON DELETE CASCADE,
    champ TEXT NOT NULL,
    ancienne_valeur TEXT,
    nouvelle_valeur TEXT
);

CREATE INDEX idx_audit_valeur_evenement ON evenement_audit_valeur(evenement_id);
CREATE INDEX idx_audit_valeur_champ ON evenement_audit_valeur(champ);

CREATE TABLE IF NOT EXISTS frais_km_mois_verrouille (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    mois DATE NOT NULL,
    date_verrouillage TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exercice_id, mois)
);

CREATE INDEX idx_frais_km_verrouille_exercice ON frais_km_mois_verrouille(exercice_id);
CREATE INDEX idx_frais_km_verrouille_mois ON frais_km_mois_verrouille(mois);

-- ============================================
-- 18. NOTIFICATION (espace personnel isolé + liens inter-espaces)
-- ============================================
-- Chaque notification appartient à un espace (administrateur_id OU compte_etablissement_id).
-- Les notifications peuvent lier deux espaces différents (ex: admin → établissement).
-- Clé de déduplication : dedup_key (UNIQUE par destinataire + clé métier).
-- ============================================
CREATE TABLE IF NOT EXISTS notification (
    -- Identité
    id                      TEXT PRIMARY KEY,          -- nanoid stable côté serveur
    created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Espace destinataire (exactement l'un des deux)
    destinataire_admin_id   TEXT REFERENCES administrateur(id) ON DELETE CASCADE,
    destinataire_compte_id  TEXT REFERENCES compte_etablissement(id) ON DELETE CASCADE,

    -- Espace source (émetteur — peut être différent du destinataire)
    source_admin_id         TEXT REFERENCES administrateur(id) ON DELETE SET NULL,
    source_compte_id        TEXT REFERENCES compte_etablissement(id) ON DELETE SET NULL,

    -- Contexte métier (optionnel — permet de relier à une entité précise)
    societe_id              TEXT REFERENCES societe(id) ON DELETE SET NULL,
    exercice_id             TEXT REFERENCES exercice(id) ON DELETE SET NULL,
    entity_type             TEXT,  -- 'juridique'|'social'|'fiscal'|'associe'|'vehicule'|'trajet'|'client'|'document'
    entity_id               TEXT,  -- PK de l'entité concernée

    -- Contenu
    type                    TEXT NOT NULL DEFAULT 'info',
    -- 'info'|'echeance'|'anomalie'|'rappel'|'systeme'|'alerte'|'lien_espace'
    category                TEXT NOT NULL DEFAULT 'general',
    priority                TEXT NOT NULL DEFAULT 'normal',
    -- 'low'|'normal'|'high'|'urgent'
    title                   TEXT NOT NULL,
    message                 TEXT NOT NULL DEFAULT '',
    metadata                JSONB NOT NULL DEFAULT '{}',
    -- ex: { deadlineId, checkDate, count, fromEspace, durationMs, ... }

    -- Action cliquable (lien vers vue ou espace)
    action_view             TEXT,   -- nom de vue legacy (ex: 'calendrier')
    action_label            TEXT,
    action_url              TEXT,   -- lien externe ou deep-link inter-espace
    action_espace_code      TEXT,   -- code société cible si lien inter-espace
    action_admin_id         TEXT,   -- admin cible si lien inter-espace

    -- État
    read                    BOOLEAN NOT NULL DEFAULT false,
    dismissed               BOOLEAN NOT NULL DEFAULT false,
    expires_at              TIMESTAMPTZ,  -- NULL = permanente

    -- Déduplication (évite les doublons pour anomalies/échéances)
    dedup_key               TEXT,
    -- NULL ou valeur unique par couple (destinataire + clé métier)

    CONSTRAINT chk_notif_destinataire
        CHECK (
            (destinataire_admin_id IS NOT NULL AND destinataire_compte_id IS NULL)
         OR (destinataire_admin_id IS NULL     AND destinataire_compte_id IS NOT NULL)
        ),
    CONSTRAINT chk_notif_priority
        CHECK (priority IN ('low','normal','high','urgent')),
    CONSTRAINT chk_notif_type
        CHECK (type IN ('info','echeance','anomalie','rappel','systeme','alerte','lien_espace'))
);

-- Déduplication : une seule notification active par (destinataire_admin_id + dedup_key)
CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_dedup_admin
    ON notification (destinataire_admin_id, dedup_key)
    WHERE dedup_key IS NOT NULL AND dismissed = false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_notif_dedup_compte
    ON notification (destinataire_compte_id, dedup_key)
    WHERE dedup_key IS NOT NULL AND dismissed = false;

CREATE INDEX IF NOT EXISTS idx_notif_admin       ON notification (destinataire_admin_id,  created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_compte      ON notification (destinataire_compte_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notif_societe     ON notification (societe_id);
CREATE INDEX IF NOT EXISTS idx_notif_exercice    ON notification (exercice_id);
CREATE INDEX IF NOT EXISTS idx_notif_type        ON notification (type);
CREATE INDEX IF NOT EXISTS idx_notif_read        ON notification (read, dismissed);
CREATE INDEX IF NOT EXISTS idx_notif_expires     ON notification (expires_at) WHERE expires_at IS NOT NULL;

-- Mise à jour automatique de updated_at
CREATE OR REPLACE FUNCTION fn_notif_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;
CREATE OR REPLACE TRIGGER trg_notif_updated_at
    BEFORE UPDATE ON notification
    FOR EACH ROW EXECUTE FUNCTION fn_notif_updated_at();

COMMENT ON TABLE notification IS 'Notifications par espace personnel (admin ou compte établissement) avec liens inter-espaces';
COMMENT ON COLUMN notification.dedup_key IS 'Clé de déduplication métier — une seule notif active par destinataire + clé';
COMMENT ON COLUMN notification.action_espace_code IS 'Code société cible pour navigation inter-espace depuis la notification';

-- ============================================
-- 19. ACCÈS EXTERNE (partage d'espace par SIRET)
-- ============================================
-- Permet à un administrateur d'accorder à un utilisateur externe (via email)
-- un accès consultation ou modification à l'espace d'une société identifiée
-- par son code_interne (SIRET). L'accès est matérialisé par un token unique
-- partageable sous forme de lien.
-- ============================================
CREATE TABLE IF NOT EXISTS acces_externe (
    id                  TEXT PRIMARY KEY,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    -- Société concernée (identifiée par code_interne)
    societe_code        TEXT NOT NULL,    -- code_interne de la société
    societe_siret       TEXT,             -- SIRET (copie pour affichage rapide)
    societe_nom         TEXT,             -- raison_sociale (copie pour affichage rapide)

    -- Admin qui accorde l'accès
    grantor_admin_id    TEXT NOT NULL,

    -- Utilisateur externe destinataire
    email               TEXT NOT NULL,
    nom                 TEXT,
    prenom              TEXT,

    -- Niveau d'accès
    niveau              TEXT NOT NULL DEFAULT 'consultation',
    -- 'consultation' = lecture seule | 'modification' = lecture + écriture

    -- Token d'accès sécurisé (48 chars hex)
    token               TEXT NOT NULL UNIQUE,

    -- Cycle de vie
    statut              TEXT NOT NULL DEFAULT 'actif',
    -- 'actif' | 'suspendu' | 'expire'
    expires_at          TIMESTAMPTZ,          -- NULL = pas d'expiration
    derniere_connexion  TIMESTAMPTZ,          -- mis à jour à chaque validation de token
    note                TEXT,                  -- commentaire interne de l'administrateur

    CONSTRAINT chk_acces_niveau CHECK (niveau IN ('consultation', 'modification')),
    CONSTRAINT chk_acces_statut CHECK (statut IN ('actif', 'suspendu', 'expire'))
);

CREATE INDEX IF NOT EXISTS idx_acces_ext_societe  ON acces_externe (societe_code, grantor_admin_id);
CREATE INDEX IF NOT EXISTS idx_acces_ext_grantor  ON acces_externe (grantor_admin_id);
CREATE INDEX IF NOT EXISTS idx_acces_ext_token    ON acces_externe (token);
CREATE INDEX IF NOT EXISTS idx_acces_ext_email    ON acces_externe (email);
CREATE INDEX IF NOT EXISTS idx_acces_ext_statut   ON acces_externe (statut) WHERE statut = 'actif';

-- Trigger updated_at
CREATE OR REPLACE FUNCTION fn_acces_externe_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$;
CREATE OR REPLACE TRIGGER trg_acces_externe_updated_at
    BEFORE UPDATE ON acces_externe
    FOR EACH ROW EXECUTE FUNCTION fn_acces_externe_updated_at();

COMMENT ON TABLE acces_externe IS 'Accès externes à un espace société — partage par email + token';
COMMENT ON COLUMN acces_externe.niveau IS 'consultation = lecture seule | modification = lecture + écriture complète';
COMMENT ON COLUMN acces_externe.token IS 'Token hex 48 chars — partagé sous forme de lien avec l'utilisateur externe';

-- ============================================
-- 20. KV_STORE (stockage clé-valeur legacy)
-- ============================================
CREATE TABLE IF NOT EXISTS kv_store (
    key TEXT PRIMARY KEY,
    value JSONB NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kv_store_updated_at ON kv_store (updated_at);

-- ============================================
-- CONTRAINTES ET COMMENTAIRES
-- ============================================
COMMENT ON TABLE administrateur IS 'Comptes administrateur et utilisateurs Ma Société';
COMMENT ON TABLE dirigeant IS 'Informations dirigeant (1:1 administrateur)';
COMMENT ON TABLE societe IS 'Sociétés gérées par les administrateurs';
COMMENT ON TABLE admin_societe IS 'Table de liaison N:N Administrateur ↔ Société';
COMMENT ON TABLE exercice IS 'Exercices comptables par société';
COMMENT ON TABLE juridique IS 'Données juridiques (1:1 exercice) — Vue Dossier Permanent';
COMMENT ON TABLE social IS 'Données sociales (1:1 exercice) — Vue Dossier Permanent';
COMMENT ON TABLE fiscal IS 'Données fiscales (1:1 exercice) — Vue Dossier Permanent';
COMMENT ON TABLE associe IS 'Associés par exercice — Vue Associés';
COMMENT ON TABLE vehicule IS 'Véhicules (dirigeant ou associés) — Vue Véhicules';
COMMENT ON TABLE etablissement IS 'Établissements — Vue Établissements';
COMMENT ON TABLE participation IS 'Participations / filiales — Vue Participations';
COMMENT ON TABLE document IS 'Documents et pièces jointes';
COMMENT ON TABLE trajet IS 'Trajets et frais kilométriques — Vue Frais km';
COMMENT ON TABLE client IS 'Clients — Vue Gestion commerciale';
COMMENT ON TABLE compte_etablissement IS 'Comptes établissement';
COMMENT ON TABLE evenement_audit IS 'Journal des modifications (audit)';
COMMENT ON TABLE evenement_audit_valeur IS 'Détails atomiques des changements audit (1 ligne = 1 champ)';
COMMENT ON TABLE frais_km_mois_verrouille IS 'Mois de frais km verrouillés par exercice';

-- ============================================
-- VUES SQL (correspondance vues UI ↔ tables)
-- ============================================
-- Chaque vue UI lit/écrit une ou plusieurs tables. Les vues SQL ci-dessous
-- matérialisent les jointures pour requêtes après migration PostgreSQL.

-- Vue Dossier Permanent = juridique + social + fiscal (par exercice)
CREATE OR REPLACE VIEW vue_dossier_permanent AS
SELECT
    e.id AS exercice_id,
    e.societe_id,
    e.code_exercice,
    e.date_debut,
    e.date_fin,
    e.statut,
    j.id AS juridique_id,
    j.raison_sociale, j.forme_juridique, j.capital_social, j.siret, j.adresse, j.code_postal, j.ville,
    j.date_creation AS juridique_date_creation, j.numero_rcs, j.objet_social, j.duree_societe, j.date_cloture, j.gestion_salaries,
    s.id AS social_id,
    s.numero_urssaf, s.numero_siret AS social_numero_siret, s.code_naf, s.libelle_naf,
    s.convention_collective, s.code_idcc, s.nombre_salaries, s.masse_salariale_annuelle,
    f.id AS fiscal_id,
    f.numero_tva, f.regime_fiscal, f.type_impot, f.categorie_revenu, f.regime_tva, f.centre_impots
FROM exercice e
JOIN juridique j ON j.exercice_id = e.id
JOIN social s ON s.exercice_id = e.id
JOIN fiscal f ON f.exercice_id = e.id;

COMMENT ON VIEW vue_dossier_permanent IS 'Vue UI Dossier Permanent : juridique + social + fiscal par exercice';

-- Vue Gestion commerciale = table client
CREATE OR REPLACE VIEW vue_gestion_commerciale AS
SELECT c.*, s.raison_sociale AS societe_raison_sociale
FROM client c
JOIN societe s ON s.id = c.societe_id;

COMMENT ON VIEW vue_gestion_commerciale IS 'Vue UI Gestion commerciale : clients par société';

-- Vue Associés = table associe
CREATE OR REPLACE VIEW vue_associes AS
SELECT a.*, e.code_exercice, e.societe_id
FROM associe a
JOIN exercice e ON e.id = a.exercice_id;

COMMENT ON VIEW vue_associes IS 'Vue UI Associés : associés par exercice';

-- Vue Établissements = table etablissement
CREATE OR REPLACE VIEW vue_etablissements AS
SELECT et.*, e.code_exercice, e.societe_id
FROM etablissement et
JOIN exercice e ON e.id = et.exercice_id;

COMMENT ON VIEW vue_etablissements IS 'Vue UI Établissements : établissements par exercice';

-- Vue Participations (filiales) = table participation
CREATE OR REPLACE VIEW vue_participations AS
SELECT p.*, e.code_exercice, e.societe_id
FROM participation p
JOIN exercice e ON e.id = p.exercice_id;

COMMENT ON VIEW vue_participations IS 'Vue UI Participations / Filiales : participations par exercice';

-- Vue Véhicules = table vehicule
DROP VIEW IF EXISTS vue_vehicules;
CREATE OR REPLACE VIEW vue_vehicules AS
SELECT v.*, e.code_exercice, e.societe_id, a.nom AS associe_nom, a.prenom AS associe_prenom
FROM vehicule v
JOIN exercice e ON e.id = v.exercice_id
LEFT JOIN associe a ON a.associe_id = v.proprietaire_associe_id;

COMMENT ON VIEW vue_vehicules IS 'Vue UI Véhicules : véhicules par exercice (dirigeant ou associé)';

-- Vue Frais kilométriques = table trajet
CREATE OR REPLACE VIEW vue_frais_kilometriques AS
SELECT t.*, e.code_exercice, e.societe_id
FROM trajet t
JOIN exercice e ON e.id = t.exercice_id;

COMMENT ON VIEW vue_frais_kilometriques IS 'Vue UI Frais kilométriques : trajets par exercice';

-- ============================================
-- MCD recommandé §10 — Référentiel commercial (ref étabs, rôles, fiche client, devis / facture / avoir)
-- Voir docs/MCD.md. Tables distinctes de `etablissement` (dossier juridique / exercice).
-- ============================================
ALTER TABLE societe ADD COLUMN IF NOT EXISTS siren TEXT;

CREATE TABLE IF NOT EXISTS ref_etablissement (
    id TEXT PRIMARY KEY,
    societe_id TEXT NOT NULL REFERENCES societe(id) ON DELETE CASCADE,
    siret TEXT,
    nic TEXT,
    nom_etablissement TEXT,
    type_etablissement TEXT,
    adresse TEXT,
    code_postal TEXT,
    ville TEXT,
    pays TEXT DEFAULT 'FR',
    date_ouverture DATE,
    date_fermeture DATE,
    actif BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS idx_ref_etab_societe ON ref_etablissement(societe_id);
CREATE INDEX IF NOT EXISTS idx_ref_etab_siret ON ref_etablissement(siret);

CREATE TABLE IF NOT EXISTS ref_role (
    id TEXT PRIMARY KEY,
    code_role TEXT NOT NULL UNIQUE,
    libelle_role TEXT,
    description TEXT,
    actif BOOLEAN NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS ref_etablissement_role (
    id TEXT PRIMARY KEY,
    etablissement_id TEXT NOT NULL REFERENCES ref_etablissement(id) ON DELETE CASCADE,
    role_id TEXT NOT NULL REFERENCES ref_role(id) ON DELETE CASCADE,
    date_debut DATE,
    date_fin DATE,
    actif BOOLEAN NOT NULL DEFAULT true,
    commentaire TEXT
);
CREATE INDEX IF NOT EXISTS idx_ref_etab_role_etab ON ref_etablissement_role(etablissement_id);
CREATE INDEX IF NOT EXISTS idx_ref_etab_role_role ON ref_etablissement_role(role_id);

CREATE TABLE IF NOT EXISTS fiche_client (
    id TEXT PRIMARY KEY,
    etablissement_id TEXT NOT NULL UNIQUE REFERENCES ref_etablissement(id) ON DELETE CASCADE,
    code_client TEXT,
    date_creation TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    statut_client TEXT,
    mode_reglement TEXT,
    delai_reglement INTEGER,
    plafond_credit NUMERIC(15,2),
    encours_autorise NUMERIC(15,2),
    email_facturation TEXT,
    telephone_facturation TEXT,
    actif BOOLEAN NOT NULL DEFAULT true
);
CREATE INDEX IF NOT EXISTS idx_fiche_client_code ON fiche_client(code_client);

CREATE TABLE IF NOT EXISTS gc_devis (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES fiche_client(id) ON DELETE CASCADE,
    numero_devis TEXT,
    date_devis DATE,
    date_validite DATE,
    statut_devis TEXT,
    montant_ht NUMERIC(15,2),
    montant_tva NUMERIC(15,2),
    montant_ttc NUMERIC(15,2),
    commentaire TEXT
);
ALTER TABLE gc_devis ADD COLUMN IF NOT EXISTS exercice_code TEXT;
ALTER TABLE gc_devis ADD COLUMN IF NOT EXISTS payload_json JSONB DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_gc_devis_client ON gc_devis(client_id);
CREATE INDEX IF NOT EXISTS idx_gc_devis_exercice ON gc_devis(exercice_code);

CREATE TABLE IF NOT EXISTS gc_facture (
    id TEXT PRIMARY KEY,
    client_id TEXT NOT NULL REFERENCES fiche_client(id) ON DELETE CASCADE,
    devis_id TEXT REFERENCES gc_devis(id) ON DELETE SET NULL,
    numero_facture TEXT,
    date_facture DATE,
    date_echeance DATE,
    statut_facture TEXT,
    montant_ht NUMERIC(15,2),
    montant_tva NUMERIC(15,2),
    montant_ttc NUMERIC(15,2),
    solde_restant NUMERIC(15,2)
);
ALTER TABLE gc_facture ADD COLUMN IF NOT EXISTS exercice_code TEXT;
ALTER TABLE gc_facture ADD COLUMN IF NOT EXISTS payload_json JSONB DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_gc_facture_client ON gc_facture(client_id);
CREATE INDEX IF NOT EXISTS idx_gc_facture_devis ON gc_facture(devis_id);
CREATE INDEX IF NOT EXISTS idx_gc_facture_exercice ON gc_facture(exercice_code);

CREATE TABLE IF NOT EXISTS gc_avoir (
    id TEXT PRIMARY KEY,
    facture_id TEXT NOT NULL REFERENCES gc_facture(id) ON DELETE CASCADE,
    numero_avoir TEXT,
    date_avoir DATE,
    motif_avoir TEXT,
    montant_ht NUMERIC(15,2),
    montant_tva NUMERIC(15,2),
    montant_ttc NUMERIC(15,2)
);
ALTER TABLE gc_avoir ADD COLUMN IF NOT EXISTS exercice_code TEXT;
ALTER TABLE gc_avoir ADD COLUMN IF NOT EXISTS type_avoir TEXT;
ALTER TABLE gc_avoir ADD COLUMN IF NOT EXISTS payload_json JSONB DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_gc_avoir_facture ON gc_avoir(facture_id);
CREATE INDEX IF NOT EXISTS idx_gc_avoir_exercice ON gc_avoir(exercice_code);

CREATE TABLE IF NOT EXISTS gc_exercice_snapshot (
    societe_id TEXT NOT NULL,
    exercice_code TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT gc_exercice_snapshot_pkey PRIMARY KEY (societe_id, exercice_code)
);
ALTER TABLE gc_exercice_snapshot
  DROP CONSTRAINT IF EXISTS gc_exercice_snapshot_societe_id_fkey;
ALTER TABLE gc_exercice_snapshot
  ADD CONSTRAINT gc_exercice_snapshot_societe_id_fkey
  FOREIGN KEY (societe_id) REFERENCES societe(id) ON DELETE CASCADE;
