import { randomUUID } from 'crypto';

/**
 * Contexte de requête : identifiant stable + journal structuré à la fin de la réponse.
 * — Header entrant `X-Request-Id` (optionnel) ou UUID généré
 * — Réponse : `X-Request-Id` pour corrélation client / support
 * — Ligne JSON : méthode, chemin, statut, durée, utilisateur FINAXIS si présent
 */
export function requestContext({ getUserIdFromHeaders } = {}) {
  return function requestContextMiddleware(req, res, next) {
    const incoming = req.headers['x-request-id'] || req.headers['X-Request-Id'];
    const requestId =
      typeof incoming === 'string' && incoming.trim().length > 0 ? incoming.trim() : randomUUID();
    req.requestId = requestId;
    res.setHeader('X-Request-Id', requestId);

    let userId = null;
    if (typeof getUserIdFromHeaders === 'function') {
      try {
        const raw = getUserIdFromHeaders(req);
        userId = raw != null && String(raw).trim() !== '' ? String(raw).trim() : null;
      } catch (_) {
        userId = null;
      }
    }
    req.finaxisUserId = userId;

    const startedAt = Date.now();
    res.on('finish', () => {
      const durationMs = Date.now() - startedAt;
      const path = (req.originalUrl || req.url || '').split('?')[0] || req.path || '';
      const line = {
        ts: new Date().toISOString(),
        level: 'info',
        msg: 'http_request',
        requestId,
        method: req.method,
        path,
        status: res.statusCode,
        durationMs,
      };
      if (userId) line.userId = userId;
      try {
        console.log(JSON.stringify(line));
      } catch (_) {
        console.log(
          `[${requestId}] ${req.method} ${path} ${res.statusCode} ${durationMs}ms user=${userId || '-'}`
        );
      }
    });

    next();
  };
}
