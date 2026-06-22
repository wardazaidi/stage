export const PORT = parseInt(process.env.PORT || '3001', 10);
export const IS_PROD = process.env.NODE_ENV === 'production';

export const DATABASE_URL = (process.env.DATABASE_URL || '').trim();

export const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ||
  'http://localhost:5176,http://127.0.0.1:5176,http://localhost:3000')
  .split(',')
  .map((s) => s.trim());

export function requireDatabaseUrl() {
  if (!DATABASE_URL) {
    console.error(
      '[FINAXIS API] DATABASE_URL est absent. Créez server/.env à partir de server/.env.example (connexion PostgreSQL).'
    );
    process.exit(1);
  }
}
