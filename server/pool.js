import pg from 'pg';
import { DATABASE_URL } from './config.js';

const { Pool } = pg;

export function createPool() {
  const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : false,
    statement_timeout: 30_000,
    max: parseInt(process.env.DB_POOL_MAX || '100', 10),
    min: parseInt(process.env.DB_POOL_MIN || '5', 10),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    allowExitOnIdle: false,
  });
  pool.on('error', (err) => {
    console.error('PG pool error:', err.message);
  });
  return pool;
}
