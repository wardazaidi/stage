export function registerStorageRoutes(app, {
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
}) {
/** GET /api/storage - Retourne toutes les clés (pour hydratation frontend) */
app.get('/api/storage', async (req, res) => {
  try {
    const userId = getUserIdFromHeaders(req);
    const legacySql = 'SELECT key, value FROM kv_store WHERE key NOT LIKE $1';
    const legacyLikePrefix = 'user:%';

    const userSql = 'SELECT key, value FROM kv_store WHERE key LIKE $1';
    const userLikePrefix = userId ? `user:${userId}:%` : null;

    const [legacyRes, userRes] = await Promise.all([
      pool.query(legacySql, [legacyLikePrefix]),
      userLikePrefix ? pool.query(userSql, [userLikePrefix]) : Promise.resolve({ rows: [] })
    ]);

    const data = {};

    // 1) legacy global (partagé)
    for (const row of legacyRes.rows) {
      if (row.key && row.key.startsWith(KV_MIGRATION_FLAG_PREFIX)) continue;
      data[row.key] = row.value;
    }

    // 2) namespace user (prioritaire si collision)
    if (userId) {
      const prefix = `user:${userId}:`;
      for (const row of userRes.rows) {
        const strippedKey = row.key.startsWith(prefix) ? row.key.slice(prefix.length) : row.key;
        data[strippedKey] = row.value;
      }
    }
    res.json(data);
  } catch (err) {
    apiError(res, err);
  }
});

/** POST /api/storage/migrate-namespace - migre les clés legacy vers le namespace utilisateur */
app.post('/api/storage/migrate-namespace', async (req, res) => {
  try {
    const userId = getUserIdFromHeaders(req);
    if (!userId) {
      return res.status(401).json({ error: 'X-FINAXIS-User-Id header requis' });
    }

    const flagKey = migrationFlagKey(userId);
    const { rows: existingFlagRows } = await pool.query('SELECT 1 FROM kv_store WHERE key = $1', [flagKey]);
    if (existingFlagRows.length > 0) {
      return res.json({ success: true, skipped: true, version: KV_NAMESPACE_MIGRATION_VERSION });
    }

    const globalKeysArr = Array.from(new Set([...KV_GLOBAL_KEYS, ...KV_SESSION_KEYS]));
    const legacyCopySql = `
      INSERT INTO kv_store (key, value, updated_at)
      SELECT
        ('user:' || $1::text || ':' || key) AS key,
        value,
        NOW() AS updated_at
      FROM kv_store
      WHERE key NOT LIKE $2
        AND key <> ALL($3::text[])
        AND key NOT LIKE $4
      ON CONFLICT (key) DO UPDATE
        SET value = EXCLUDED.value, updated_at = NOW()
    `;

    // - $2 = 'user:%' => ignore les clés déjà namespacées
    // - $3 = globalKeys => ne pas migrer les clés globales
    // - $4 = '__ns_migration_done__:%' => ignorer les drapeaux internes éventuels
    const legacyLikePrefix = 'user:%';
    const internalFlagLikePrefix = `${KV_MIGRATION_FLAG_PREFIX}%`;

    const result = await pool.query(legacyCopySql, [
      userId,
      legacyLikePrefix,
      globalKeysArr,
      internalFlagLikePrefix
    ]);

    await pool.query(
      `INSERT INTO kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = NOW()`,
      [
        flagKey,
        JSON.stringify({
          version: KV_NAMESPACE_MIGRATION_VERSION,
          doneAt: new Date().toISOString()
        })
      ]
    );

    res.json({
      success: true,
      skipped: false,
      migratedKeys: result.rowCount || 0,
      version: KV_NAMESPACE_MIGRATION_VERSION
    });
  } catch (err) {
    apiError(res, err);
  }
});

/** GET /api/storage/:key - Retourne une clé */
app.get('/api/storage/:key', async (req, res) => {
  try {
    const { key } = req.params;
    const userId = getUserIdFromHeaders(req);

    // Clés globales : toujours en legacy
    if (isGlobalKvKey(key) || !userId) {
      const { rows } = await pool.query('SELECT value FROM kv_store WHERE key = $1', [key]);
      if (rows.length === 0) return res.status(404).json({ error: 'Key not found' });
      res.json(rows[0].value);
      return;
    }

    // Clés user : try namespaced d'abord, fallback legacy
    const nsKey = namespacedKvKey(userId, key);
    const nsRes = await pool.query('SELECT value FROM kv_store WHERE key = $1', [nsKey]);
    if (nsRes.rows.length > 0) {
      res.json(nsRes.rows[0].value);
      return;
    }

    const legacyRes = await pool.query('SELECT value FROM kv_store WHERE key = $1', [key]);
    if (legacyRes.rows.length === 0) return res.status(404).json({ error: 'Key not found' });
    res.json(legacyRes.rows[0].value);
  } catch (err) {
    apiError(res, err);
  }
});

/** POST /api/storage - Enregistre une clé (body: { key, value }) */
app.post('/api/storage', async (req, res) => {
  try {
    const { key, value } = req.body;
    if (!key) return res.status(400).json({ error: 'key is required' });

    const userId = getUserIdFromHeaders(req);
    const payload = value !== undefined ? value : null;

    const targetKey = (!isGlobalKvKey(key) && userId)
      ? namespacedKvKey(userId, key)
      : key;

    await pool.query(
      `INSERT INTO kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = NOW()`,
      [targetKey, JSON.stringify(payload)]
    );
    res.json({ success: true, key: targetKey });
  } catch (err) {
    apiError(res, err);
  }
});

/** POST /api/storage/bulk - Enregistre plusieurs clés (body: { items: [{ key, value }] }) */
app.post('/api/storage/bulk', async (req, res) => {
  const { items } = req.body;
  if (!Array.isArray(items)) return res.status(400).json({ error: 'items array is required' });

  const userId = getUserIdFromHeaders(req);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let count = 0;
    for (const { key, value } of items) {
      if (!key) continue;
      const payload = value !== undefined ? value : null;
      const targetKey = (!isGlobalKvKey(key) && userId)
        ? namespacedKvKey(userId, key)
        : key;
      await client.query(
        `INSERT INTO kv_store (key, value, updated_at) VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (key) DO UPDATE SET value = $2::jsonb, updated_at = NOW()`,
        [targetKey, JSON.stringify(payload)]
      );
      count++;
    }
    await client.query('COMMIT');
    res.json({ success: true, count });
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    apiError(res, err);
  } finally {
    client.release();
  }
});

}
