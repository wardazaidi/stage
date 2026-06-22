export async function assertAdminOwnsSociete(pool, adminId, societeId) {
  const { rows } = await pool.query(
    'SELECT 1 FROM admin_societe WHERE administrateur_id = $1 AND societe_id = $2 LIMIT 1',
    [adminId, societeId]
  );
  return rows.length > 0;
}
