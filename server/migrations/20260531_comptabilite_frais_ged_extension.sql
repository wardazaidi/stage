-- =============================================================================
-- WARDA / FINAXIS — Extension schéma v2 (MCD 2026)
-- Comptabilité, notes de frais, GED, espaces société, état d'avancement
-- Idempotent : CREATE TABLE IF NOT EXISTS / ADD COLUMN IF NOT EXISTS
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. COMPTABILITÉ — en-tête par exercice (agrégat + snapshot JSON transition)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS comptabilite_exercice (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL UNIQUE REFERENCES exercice(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 4,
    parametres JSONB NOT NULL DEFAULT '{}',
    journal_achats_id TEXT,
    journal_ventes_id TEXT,
    auxiliaires_tiers JSONB,
  -- Snapshot complet (aligné exercice.comptabilite hub) le temps de la migration API
    payload_json JSONB NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_compta_exercice ON comptabilite_exercice(exercice_id);

-- Plan comptable PCG
CREATE TABLE IF NOT EXISTS plan_compte (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    numero TEXT NOT NULL,
    libelle TEXT,
    classe INTEGER,
    type_compte TEXT,
    actif BOOLEAN NOT NULL DEFAULT true,
    code_tva TEXT,
    UNIQUE (comptabilite_id, numero)
);
CREATE INDEX IF NOT EXISTS idx_plan_compte_compta ON plan_compte(comptabilite_id);
CREATE INDEX IF NOT EXISTS idx_plan_compte_numero ON plan_compte(numero);

CREATE TABLE IF NOT EXISTS code_tva (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    libelle TEXT,
    taux NUMERIC(8,4),
    compte_collecte TEXT,
    compte_deductible TEXT,
    actif BOOLEAN NOT NULL DEFAULT true,
    UNIQUE (comptabilite_id, code)
);

CREATE TABLE IF NOT EXISTS journal_compta (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    code TEXT NOT NULL,
    libelle TEXT,
    actif BOOLEAN NOT NULL DEFAULT true,
    UNIQUE (comptabilite_id, code)
);

-- Brouillards
CREATE TABLE IF NOT EXISTS saisie_achat (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    statut TEXT NOT NULL DEFAULT 'brouillard',
    date_piece DATE,
    fournisseur TEXT,
    libelle TEXT,
    numero_facture TEXT,
    montant_ht NUMERIC(15,2),
    montant_tva NUMERIC(15,2),
    montant_ttc NUMERIC(15,2),
    compte_charge TEXT,
    compte_fournisseur TEXT,
    code_tva TEXT,
    ecriture_id TEXT,
    origine_module TEXT,
    origine_id TEXT,
    payload_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saisie_achat_compta ON saisie_achat(comptabilite_id);
CREATE INDEX IF NOT EXISTS idx_saisie_achat_statut ON saisie_achat(statut);
CREATE INDEX IF NOT EXISTS idx_saisie_achat_origine ON saisie_achat(origine_module, origine_id);

CREATE TABLE IF NOT EXISTS saisie_vente (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    statut TEXT NOT NULL DEFAULT 'brouillard',
    date_piece DATE,
    client TEXT,
    libelle TEXT,
    numero_facture TEXT,
    montant_ht NUMERIC(15,2),
    montant_tva NUMERIC(15,2),
    montant_ttc NUMERIC(15,2),
    compte_produit TEXT,
    compte_client TEXT,
    code_tva TEXT,
    ecriture_id TEXT,
    origine_module TEXT,
    origine_id TEXT,
    payload_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saisie_vente_compta ON saisie_vente(comptabilite_id);

CREATE TABLE IF NOT EXISTS saisie_ecriture (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    statut TEXT NOT NULL DEFAULT 'brouillard',
    journal_code TEXT,
    date_piece DATE,
    libelle TEXT,
    piece_ref TEXT,
    ecriture_id TEXT,
    origine_module TEXT,
    origine_id TEXT,
    lignes JSONB NOT NULL DEFAULT '[]',
    payload_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_saisie_ecriture_compta ON saisie_ecriture(comptabilite_id);

-- Écritures comptabilisées
CREATE TABLE IF NOT EXISTS ecriture (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    journal_code TEXT NOT NULL,
    date_piece DATE NOT NULL,
    libelle TEXT,
    piece_ref TEXT,
    numero_piece TEXT,
    lettrage TEXT,
    verrouillee BOOLEAN NOT NULL DEFAULT false,
    payload_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ecriture_compta ON ecriture(comptabilite_id);
CREATE INDEX IF NOT EXISTS idx_ecriture_date ON ecriture(date_piece);
CREATE INDEX IF NOT EXISTS idx_ecriture_journal ON ecriture(journal_code);

CREATE TABLE IF NOT EXISTS ecriture_ligne (
    id TEXT PRIMARY KEY,
    ecriture_id TEXT NOT NULL REFERENCES ecriture(id) ON DELETE CASCADE,
    compte_numero TEXT NOT NULL,
    libelle TEXT,
    debit NUMERIC(15,2) NOT NULL DEFAULT 0,
    credit NUMERIC(15,2) NOT NULL DEFAULT 0,
    lettrage TEXT,
    ordre INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_ecriture_ligne_ecriture ON ecriture_ligne(ecriture_id);
CREATE INDEX IF NOT EXISTS idx_ecriture_ligne_compte ON ecriture_ligne(compte_numero);

ALTER TABLE saisie_achat
    DROP CONSTRAINT IF EXISTS fk_saisie_achat_ecriture;
ALTER TABLE saisie_achat
    ADD CONSTRAINT fk_saisie_achat_ecriture
    FOREIGN KEY (ecriture_id) REFERENCES ecriture(id) ON DELETE SET NULL;

ALTER TABLE saisie_vente
    DROP CONSTRAINT IF EXISTS fk_saisie_vente_ecriture;
ALTER TABLE saisie_vente
    ADD CONSTRAINT fk_saisie_vente_ecriture
    FOREIGN KEY (ecriture_id) REFERENCES ecriture(id) ON DELETE SET NULL;

ALTER TABLE saisie_ecriture
    DROP CONSTRAINT IF EXISTS fk_saisie_ecriture_ecriture;
ALTER TABLE saisie_ecriture
    ADD CONSTRAINT fk_saisie_ecriture_ecriture
    FOREIGN KEY (ecriture_id) REFERENCES ecriture(id) ON DELETE SET NULL;

-- Saisies périodiques
CREATE TABLE IF NOT EXISTS saisie_periodique (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    type_id TEXT,
    periodicite TEXT,
    jour_du_mois INTEGER,
    date_debut DATE,
    date_fin DATE,
    compte_charge TEXT,
    libelle TEXT,
    fournisseur TEXT,
    montant_ttc NUMERIC(15,2),
    actif BOOLEAN NOT NULL DEFAULT true,
    payload_json JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_saisie_periodique_compta ON saisie_periodique(comptabilite_id);

-- Immobilisations
CREATE TABLE IF NOT EXISTS fiche_immobilisation (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    numero_interne TEXT,
    libelle TEXT,
    type_id TEXT,
    compte_immo TEXT,
    compte_amort TEXT,
    compte_dotation TEXT,
    date_acquisition DATE,
    valeur_origine NUMERIC(15,2),
    valeur_residuelle NUMERIC(15,2),
    duree_mois INTEGER,
    mode_amort TEXT,
    statut TEXT NOT NULL DEFAULT 'brouillard',
    saisie_acquisition_id TEXT,
    ecriture_acquisition_id TEXT,
    payload_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fiche_immo_compta ON fiche_immobilisation(comptabilite_id);

CREATE TABLE IF NOT EXISTS dotation_immo (
    id TEXT PRIMARY KEY,
    fiche_immobilisation_id TEXT NOT NULL REFERENCES fiche_immobilisation(id) ON DELETE CASCADE,
    periode_ym TEXT NOT NULL,
    montant NUMERIC(15,2),
    statut TEXT NOT NULL DEFAULT 'prevu',
    saisie_ecriture_id TEXT,
    ecriture_id TEXT,
    UNIQUE (fiche_immobilisation_id, periode_ym)
);

-- Emprunts
CREATE TABLE IF NOT EXISTS fiche_emprunt (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    libelle TEXT,
    organisme TEXT,
    type_id TEXT,
    montant_emprunte NUMERIC(15,2),
    taux_annuel NUMERIC(8,4),
    duree_mois INTEGER,
    compte_emprunt TEXT,
    compte_interets TEXT,
    compte_banque TEXT,
    statut TEXT NOT NULL DEFAULT 'brouillard',
    saisie_deblocage_id TEXT,
    ecriture_deblocage_id TEXT,
    payload_json JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fiche_emprunt_compta ON fiche_emprunt(comptabilite_id);

CREATE TABLE IF NOT EXISTS echeance_emprunt (
    id TEXT PRIMARY KEY,
    fiche_emprunt_id TEXT NOT NULL REFERENCES fiche_emprunt(id) ON DELETE CASCADE,
    numero INTEGER,
    periode_ym TEXT,
    capital NUMERIC(15,2),
    interets NUMERIC(15,2),
    assurance NUMERIC(15,2),
    statut TEXT NOT NULL DEFAULT 'prevu',
    saisie_ecriture_id TEXT,
    ecriture_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_echeance_emprunt_fiche ON echeance_emprunt(fiche_emprunt_id);

-- Rapprochement bancaire
CREATE TABLE IF NOT EXISTS rapprochement_bancaire (
    id TEXT PRIMARY KEY,
    comptabilite_id TEXT NOT NULL REFERENCES comptabilite_exercice(id) ON DELETE CASCADE,
    compte_banque TEXT NOT NULL,
    periode_ym TEXT NOT NULL,
    solde_compta NUMERIC(15,2),
    solde_releve NUMERIC(15,2),
    statut TEXT,
    ged_document_id TEXT,
    payload_json JSONB NOT NULL DEFAULT '{}',
    UNIQUE (comptabilite_id, compte_banque, periode_ym)
);

-- ---------------------------------------------------------------------------
-- 2. NOTES DE FRAIS (document par exercice)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS note_de_frais (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL UNIQUE REFERENCES exercice(id) ON DELETE CASCADE,
    statut TEXT NOT NULL DEFAULT 'brouillon',
    salarie_nom TEXT,
    salarie_email TEXT,
    coordonnees_bancaires JSONB DEFAULT '{}',
    cycle_commercial JSONB DEFAULT '{}',
    total_ht NUMERIC(15,2) DEFAULT 0,
    total_ttc NUMERIC(15,2) DEFAULT 0,
    ged_document_id TEXT,
    payload_json JSONB NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ndf_exercice ON note_de_frais(exercice_id);

CREATE TABLE IF NOT EXISTS note_de_frais_ligne (
    id TEXT PRIMARY KEY,
    note_de_frais_id TEXT NOT NULL REFERENCES note_de_frais(id) ON DELETE CASCADE,
    date_depense DATE,
    categorie_id TEXT,
    libelle TEXT,
    fournisseur TEXT,
    montant_ht NUMERIC(15,2),
    montant_tva NUMERIC(15,2),
    montant_ttc NUMERIC(15,2),
    compte_charge_suggere TEXT,
    saisie_achat_id TEXT,
    ged_document_id TEXT,
    ordre INTEGER NOT NULL DEFAULT 0,
    payload_json JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_ndf_ligne_note ON note_de_frais_ligne(note_de_frais_id);

ALTER TABLE note_de_frais_ligne
    DROP CONSTRAINT IF EXISTS fk_ndf_ligne_saisie_achat;
ALTER TABLE note_de_frais_ligne
    ADD CONSTRAINT fk_ndf_ligne_saisie_achat
    FOREIGN KEY (saisie_achat_id) REFERENCES saisie_achat(id) ON DELETE SET NULL;

-- Paramétrage catégories NDF → compte PCG
CREATE TABLE IF NOT EXISTS ndf_categorie_compte (
    id TEXT PRIMARY KEY,
    societe_id TEXT NOT NULL REFERENCES societe(id) ON DELETE CASCADE,
    categorie_id TEXT NOT NULL,
    compte_charge TEXT NOT NULL,
    libelle TEXT,
    UNIQUE (societe_id, categorie_id)
);

-- ---------------------------------------------------------------------------
-- 3. FRAIS KILOMÉTRIQUES — extension trajet
-- ---------------------------------------------------------------------------
ALTER TABLE trajet ADD COLUMN IF NOT EXISTS vehicule_id TEXT REFERENCES vehicule(vehicule_id) ON DELETE SET NULL;
ALTER TABLE trajet ADD COLUMN IF NOT EXISTS salarie_admin_id TEXT;
ALTER TABLE trajet ADD COLUMN IF NOT EXISTS indemnite_calculee NUMERIC(15,2);
ALTER TABLE trajet ADD COLUMN IF NOT EXISTS mois_ym TEXT;
ALTER TABLE trajet ADD COLUMN IF NOT EXISTS valide BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS ik_parametrage (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL UNIQUE REFERENCES exercice(id) ON DELETE CASCADE,
    compte_charge TEXT DEFAULT '625100',
    compte_liaison TEXT DEFAULT '421000',
    barème_version TEXT,
    regles JSONB NOT NULL DEFAULT '{}',
    payload_json JSONB NOT NULL DEFAULT '{}',
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ik_demande_decloture (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    mois_ym TEXT NOT NULL,
    motif TEXT NOT NULL,
    demandeur_admin_id TEXT,
    statut TEXT NOT NULL DEFAULT 'en_attente',
    traite_par_admin_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    traite_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_ik_decloture_exercice ON ik_demande_decloture(exercice_id);

-- ---------------------------------------------------------------------------
-- 4. GED — métadonnées serveur (binaires : table ged_fichier)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS ged_document (
    id TEXT PRIMARY KEY,
    exercice_id TEXT REFERENCES exercice(id) ON DELETE CASCADE,
    societe_id TEXT REFERENCES societe(id) ON DELETE CASCADE,
    rubrique_id TEXT,
    sous_rubrique_id TEXT,
    name TEXT NOT NULL,
    file_name TEXT,
    file_type TEXT,
    file_size INTEGER DEFAULT 0,
    exercice_code TEXT,
    module_source TEXT,
    entite_liee_type TEXT,
    entite_liee_id TEXT,
    ecriture_id TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ged_doc_exercice ON ged_document(exercice_id);
CREATE INDEX IF NOT EXISTS idx_ged_doc_rubrique ON ged_document(rubrique_id, sous_rubrique_id);
CREATE INDEX IF NOT EXISTS idx_ged_doc_entite ON ged_document(entite_liee_type, entite_liee_id);

CREATE TABLE IF NOT EXISTS ged_fichier (
    document_id TEXT PRIMARY KEY REFERENCES ged_document(id) ON DELETE CASCADE,
    contenu BYTEA,
    stockage_externe_url TEXT,
    checksum_sha256 TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- 5. ESPACES SOCIÉTÉ (registre serveur — miroir IndexedDB)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS platform_workspace (
    workspace_id TEXT PRIMARY KEY,
    siret TEXT,
    code_interne TEXT,
    raison_sociale TEXT,
    metadata JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_platform_workspace_siret ON platform_workspace(siret);
CREATE INDEX IF NOT EXISTS idx_platform_workspace_code ON platform_workspace(code_interne);

CREATE TABLE IF NOT EXISTS admin_workspace_link (
    administrateur_id TEXT NOT NULL REFERENCES administrateur(id) ON DELETE CASCADE,
    workspace_id TEXT NOT NULL REFERENCES platform_workspace(workspace_id) ON DELETE CASCADE,
    attribue_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (administrateur_id, workspace_id)
);

-- ---------------------------------------------------------------------------
-- 6. ÉTAT D'AVANCEMENT & IMPORTS
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS etat_avancement_suivi (
    id TEXT PRIMARY KEY,
    exercice_id TEXT NOT NULL REFERENCES exercice(id) ON DELETE CASCADE,
    entite_code TEXT NOT NULL,
    section TEXT NOT NULL CHECK (section IN ('social', 'comptable', 'fiscal', 'juridique')),
    catalog_item_id TEXT NOT NULL,
    periode_key TEXT NOT NULL,
    coche BOOLEAN NOT NULL DEFAULT false,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (exercice_id, entite_code, catalog_item_id, periode_key)
);
CREATE INDEX IF NOT EXISTS idx_etat_avancement_exercice ON etat_avancement_suivi(exercice_id);

CREATE TABLE IF NOT EXISTS import_en_attente (
    id TEXT PRIMARY KEY,
    administrateur_id TEXT REFERENCES administrateur(id) ON DELETE CASCADE,
    societe_id TEXT REFERENCES societe(id) ON DELETE CASCADE,
    type_import TEXT NOT NULL,
    statut TEXT NOT NULL DEFAULT 'en_attente',
    payload JSONB NOT NULL DEFAULT '{}',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_import_attente_admin ON import_en_attente(administrateur_id);

-- ---------------------------------------------------------------------------
-- 7. KV — clés applicatives connues
-- ---------------------------------------------------------------------------
COMMENT ON TABLE kv_store IS 'Stockage clé-valeur : adminAccounts, finaxis_audit, gestionCommerciale (transition)';

-- ---------------------------------------------------------------------------
-- 8. VUES SQL
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW vue_comptabilite_exercice AS
SELECT
    ce.*,
    e.code_exercice,
    e.societe_id,
    e.date_debut,
    e.date_fin
FROM comptabilite_exercice ce
JOIN exercice e ON e.id = ce.exercice_id;

CREATE OR REPLACE VIEW vue_note_de_frais AS
SELECT
    n.*,
    e.code_exercice,
    e.societe_id
FROM note_de_frais n
JOIN exercice e ON e.id = n.exercice_id;

COMMENT ON TABLE comptabilite_exercice IS 'Comptabilité générale v4 par exercice (MCD §4)';
COMMENT ON TABLE note_de_frais IS 'Document unique notes de frais par exercice';
COMMENT ON TABLE ged_document IS 'GED — métadonnées ; binaire dans ged_fichier';
COMMENT ON TABLE platform_workspace IS 'Registre espaces société (SIRET)';

COMMIT;
