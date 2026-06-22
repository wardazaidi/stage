#!/usr/bin/env node
/**
 * Création / mise à jour complète de la base PostgreSQL FINAXIS.
 *
 * Usage (racine projet) :
 *   npm run db:init
 *   npm run db:init -- --create-db
 *   DRY_RUN=true npm run db:init
 *
 * Prérequis : PostgreSQL accessible, server/.env avec DATABASE_URL
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import dotenv from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
dotenv.config({ path: join(root, 'server', '.env') });

const DRY_RUN = process.env.DRY_RUN === 'true';
const CREATE_DB = process.argv.includes('--create-db');

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
if (!DATABASE_URL) {
  console.error('❌ DATABASE_URL manquant. Copiez server/.env.example → server/.env');
  process.exit(1);
}

/** Fichiers SQL dans l’ordre d’exécution (sans \\i psql). */
const SQL_FILES = [
  'server/schema.sql',
  'server/migrations/20260324_participation_pk_unique.sql',
  'server/migrations/20260324_trajet_pk_date.sql',
  'server/migrations/20260324_align_ids_associe_vehicule_document.sql',
  'server/migrations/20260324_document_date_unification.sql',
  'server/migrations/20260324_corrections_c1_c4_c5.sql',
  'server/migrations/20260324_fix_document_client_fk_duplicate.sql',
  'server/migrations/20260324_remove_redundances_admin_associe_juridique.sql',
  'server/migrations/20260324_constraints_completeness.sql',
  'server/migrations/20260324_unique_exercice_code_interne.sql',
  'server/migrations/20260531_comptabilite_frais_ged_extension.sql',
];

function parseDbName(url) {
  try {
    const u = new URL(url);
    return u.pathname.replace(/^\//, '') || 'finaxis';
  } catch {
    const m = url.match(/\/([^/?]+)(?:\?|$)/);
    return m ? m[1] : 'finaxis';
  }
}

function adminUrl(url, dbName = 'postgres') {
  const u = new URL(url);
  u.pathname = `/${dbName}`;
  return u.toString();
}

async function runSqlFile(client, relativePath) {
  const full = join(root, relativePath);
  let sql;
  try {
    sql = readFileSync(full, 'utf8');
  } catch (e) {
    console.warn(`⚠ Fichier ignoré (absent) : ${relativePath}`);
    return;
  }
  if (DRY_RUN) {
    console.log(`[DRY] ${relativePath}`);
    return;
  }
  console.log(`▶ ${relativePath}`);
  await client.query(sql);
}

async function createDatabaseIfNeeded() {
  if (!CREATE_DB) return;
  const dbName = parseDbName(DATABASE_URL);
  const admin = new pg.Client({
    connectionString: adminUrl(DATABASE_URL, 'postgres'),
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
  });
  await admin.connect();
  const exists = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
  if (exists.rowCount === 0) {
    if (DRY_RUN) {
      console.log(`[DRY] CREATE DATABASE ${dbName}`);
    } else {
      await admin.query(`CREATE DATABASE "${dbName.replace(/"/g, '')}"`);
      console.log(`✓ Base créée : ${dbName}`);
    }
  } else {
    console.log(`ℹ Base déjà existante : ${dbName}`);
  }
  await admin.end();
}

async function main() {
  console.log('FINAXIS — initialisation base PostgreSQL');
  console.log(DRY_RUN ? '(mode DRY_RUN — aucune écriture)' : '');

  await createDatabaseIfNeeded();

  const client = new pg.Client({
    connectionString: DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
  });

  if (!DRY_RUN) await client.connect();

  try {
    for (const f of SQL_FILES) {
      await runSqlFile(client, f);
    }
    if (!DRY_RUN) {
      const tables = await client.query(`
        SELECT count(*)::int AS n
        FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      `);
      console.log(`\n✓ Schéma appliqué — ${tables.rows[0].n} tables dans public`);
      console.log('\nÉtapes suivantes :');
      console.log('  1. npm run dev:api   (ou npm run dev:pg pour front + API)');
      console.log('  2. node scripts/import-to-postgres.js <export.json>  (données hub)');
      console.log('  3. node scripts/migrate-kv-to-relational.js  (ETL kv → tables)');
    }
  } catch (e) {
    console.error('\n❌ Erreur SQL :', e.message);
    if (e.position) console.error('   position', e.position);
    process.exit(1);
  } finally {
    if (!DRY_RUN) await client.end();
  }
}

main();
