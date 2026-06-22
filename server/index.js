/**
 * API backend FINAXIS — point d’entrée.
 * Routes : `routes/storageRoutes.js`, `routes/businessRoutes.js`.
 */
import 'dotenv/config';
import express from 'express';
import { PORT, IS_PROD, ALLOWED_ORIGINS, requireDatabaseUrl } from './config.js';
import { createPool } from './pool.js';
import { applyBaseMiddleware } from './middleware/base.js';
import { requestContext } from './middleware/requestContext.js';
import { createApiError } from './utils/apiError.js';
import { getUserIdFromHeaders } from './utils/headers.js';
import {
  KV_GLOBAL_KEYS,
  KV_SESSION_KEYS,
  KV_MIGRATION_FLAG_PREFIX,
  KV_NAMESPACE_MIGRATION_VERSION,
  isGlobalKvKey,
  namespacedKvKey,
  migrationFlagKey,
} from './kv/storageNamespace.js';
import { assertAdminOwnsSociete as assertAdminOwnsSocieteQuery } from './services/societeAccess.js';
import { registerStorageRoutes } from './routes/storageRoutes.js';
import { registerBusinessRoutes } from './routes/businessRoutes.js';
import { ensureTables } from './db/ensureTables.js';

requireDatabaseUrl();

const pool = createPool();
const app = express();
const apiError = createApiError(IS_PROD);

applyBaseMiddleware(app, { IS_PROD, ALLOWED_ORIGINS });
app.use(requestContext({ getUserIdFromHeaders }));

registerStorageRoutes(app, {
  pool,
  apiError,
  getUserIdFromHeaders,
  KV_GLOBAL_KEYS,
  KV_SESSION_KEYS,
  KV_MIGRATION_FLAG_PREFIX,
  KV_NAMESPACE_MIGRATION_VERSION,
  isGlobalKvKey,
  namespacedKvKey,
  migrationFlagKey,
});

registerBusinessRoutes(app, {
  pool,
  apiError,
  IS_PROD,
  getUserIdFromHeaders,
  assertAdminOwnsSociete: (adminId, societeId) =>
    assertAdminOwnsSocieteQuery(pool, adminId, societeId),
});

ensureTables(pool)
  .then(() => {
    app.listen(PORT, () => {
      console.log(`API FINAXIS écoute sur http://localhost:${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Démarrage impossible:', err);
    process.exit(1);
  });
