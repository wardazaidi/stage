-- Micro-fix: supprimer la FK redondante sur document.client_id
-- On conserve la contrainte canonique `document_client_id_fkey`.

BEGIN;

ALTER TABLE document
    DROP CONSTRAINT IF EXISTS fk_document_client;

COMMIT;
