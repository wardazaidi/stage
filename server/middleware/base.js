import cors from 'cors';
import express from 'express';

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || '300', 10);
const _rateLimitMap = new Map();

function rateLimit(req, res, next) {
  const ip = req.ip || req.headers['x-forwarded-for'] || 'unknown';
  const now = Date.now();
  let entry = _rateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    _rateLimitMap.set(ip, entry);
  }
  entry.count++;
  if (entry.count > RATE_LIMIT_MAX) {
    return res.status(429).json({ error: 'Trop de requêtes — réessayez dans une minute.' });
  }
  next();
}

setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of _rateLimitMap) {
    if (now > entry.resetAt) _rateLimitMap.delete(ip);
  }
}, RATE_LIMIT_WINDOW_MS);

function requestTimeout(req, res, next) {
  const timer = setTimeout(() => {
    if (!res.headersSent) res.status(503).json({ error: 'Délai dépassé — réessayez.' });
  }, 30_000);
  res.on('finish', () => clearTimeout(timer));
  next();
}

/**
 * @param {import('express').Express} app
 * @param {{ IS_PROD: boolean; ALLOWED_ORIGINS: string[] }} opts
 */
export function applyBaseMiddleware(app, { IS_PROD, ALLOWED_ORIGINS }) {
  app.use(
    cors({
      origin: IS_PROD
        ? (origin, cb) => {
            if (!origin || ALLOWED_ORIGINS.includes(origin)) return cb(null, true);
            cb(new Error(`CORS: origine non autorisée (${origin})`));
          }
        : true,
      credentials: true,
    })
  );
  const jsonLimit = process.env.STORAGE_JSON_LIMIT || '50mb';
  app.use(express.json({ limit: jsonLimit }));
  app.use(rateLimit);
  app.use(requestTimeout);
}
