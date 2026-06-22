export function createApiError(IS_PROD) {
  return function apiError(res, err, status = 500) {
    console.error(err);
    const msg = IS_PROD ? 'Erreur serveur interne.' : (err?.message || String(err));
    res.status(status).json({ error: msg });
  };
}
