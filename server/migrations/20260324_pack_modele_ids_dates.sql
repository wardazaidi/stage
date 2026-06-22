-- Pack complet de migration (IDs techniques + dates métier)
-- Exécution via psql, depuis la racine projet.
--
-- Ordre d'exécution (dépendances respectées) :
--   1. participation   — PK technique + contrainte UNIQUE métier
--   2. trajet          — PK technique + date NOT NULL
--   3. align_ids       — PK associe/vehicule/document renommées + FKs réalignées
--   4. document_date   — unification date_doc -> date
--   5. corrections_c1_c4_c5 — ETABLISSEMENT PK, DOCUMENT polymorphe, audit 1NF
--   6. fix_fk_client   — suppression FK doublon document.client_id
--   7. redondances     — suppression colonnes obsolètes admin/associe/juridique
--   8. completeness    — contraintes intégrité + attributs manquants
--   9. unique_codes    — UNIQUE(exercice_id, code_interne) associe + vehicule

\echo '==> 1/9 participation : PK + UNIQUE composite'
\i server/migrations/20260324_participation_pk_unique.sql

\echo '==> 2/9 trajet : PK + date NOT NULL'
\i server/migrations/20260324_trajet_pk_date.sql

\echo '==> 3/9 alignement IDs associe/vehicule/document'
\i server/migrations/20260324_align_ids_associe_vehicule_document.sql

\echo '==> 4/9 document : date_doc -> date'
\i server/migrations/20260324_document_date_unification.sql

\echo '==> 5/9 corrections C1 C4 C5'
\i server/migrations/20260324_corrections_c1_c4_c5.sql

\echo '==> 6/9 suppression FK doublon document.client_id'
\i server/migrations/20260324_fix_document_client_fk_duplicate.sql

\echo '==> 7/9 suppression redondances admin/associe/juridique'
\i server/migrations/20260324_remove_redundances_admin_associe_juridique.sql

\echo '==> 8/9 contraintes integrite et attributs manquants'
\i server/migrations/20260324_constraints_completeness.sql

\echo '==> 9/9 UNIQUE(exercice_id, code_interne) sur associe et vehicule'
\i server/migrations/20260324_unique_exercice_code_interne.sql

\echo '==> Pack de migration termine avec succes'
