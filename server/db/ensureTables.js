/**
 * Création des tables utilitaires (KV, notifications, accès externes) si absentes.
 */
export async function ensureTables(pool) {
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS kv_store (
        key   TEXT PRIMARY KEY,
        value JSONB NOT NULL DEFAULT '{}',
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS notification (
        id                      TEXT PRIMARY KEY,
        created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        destinataire_admin_id   TEXT,
        destinataire_compte_id  TEXT,
        source_admin_id         TEXT,
        source_compte_id        TEXT,
        societe_id              TEXT,
        exercice_id             TEXT,
        entity_type             TEXT,
        entity_id               TEXT,
        type                    TEXT NOT NULL DEFAULT 'info',
        category                TEXT NOT NULL DEFAULT 'general',
        priority                TEXT NOT NULL DEFAULT 'normal',
        title                   TEXT NOT NULL,
        message                 TEXT NOT NULL DEFAULT '',
        metadata                JSONB NOT NULL DEFAULT '{}',
        action_view             TEXT,
        action_label            TEXT,
        action_url              TEXT,
        action_espace_code      TEXT,
        action_admin_id         TEXT,
        read                    BOOLEAN NOT NULL DEFAULT false,
        dismissed               BOOLEAN NOT NULL DEFAULT false,
        expires_at              TIMESTAMPTZ,
        dedup_key               TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_notif_admin   ON notification (destinataire_admin_id,  created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_notif_compte  ON notification (destinataire_compte_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_notif_type    ON notification (type);
      CREATE INDEX IF NOT EXISTS idx_notif_read    ON notification (read, dismissed);
      CREATE INDEX IF NOT EXISTS idx_notif_expires ON notification (expires_at) WHERE expires_at IS NOT NULL;
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS acces_externe (
        id                  TEXT PRIMARY KEY,
        created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        societe_code        TEXT NOT NULL,
        societe_siret       TEXT,
        societe_nom         TEXT,
        grantor_admin_id    TEXT NOT NULL,
        email               TEXT NOT NULL,
        nom                 TEXT,
        prenom              TEXT,
        niveau              TEXT NOT NULL DEFAULT 'consultation'
          CHECK (niveau IN ('consultation','modification')),
        token               TEXT NOT NULL UNIQUE,
        statut              TEXT NOT NULL DEFAULT 'actif'
          CHECK (statut IN ('actif','suspendu','expire')),
        expires_at          TIMESTAMPTZ,
        derniere_connexion  TIMESTAMPTZ,
        note                TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_acces_ext_societe ON acces_externe (societe_code, grantor_admin_id);
      CREATE INDEX IF NOT EXISTS idx_acces_ext_token   ON acces_externe (token);
      CREATE INDEX IF NOT EXISTS idx_acces_ext_email   ON acces_externe (email);
    `);
    console.log('Tables kv_store + notification + acces_externe prêtes.');
  } catch (e) {
    console.error('Impossible de créer les tables:', e.message);
  }
}
