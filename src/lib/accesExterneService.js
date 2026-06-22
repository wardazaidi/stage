/**
 * accesExterneService — Gestion des accès externes à un espace société.
 *
 * Un accès externe permet à un administrateur (le "grantor") de donner
 * à un utilisateur externe (identifié par email) un accès :
 *   - "consultation" : lecture seule
 *   - "modification" : lecture + écriture complète
 *
 * L'accès est matérialisé par un token unique intégré dans un lien partageable.
 * Fonctionne en mode localStorage-only si VITE_API_URL n'est pas défini.
 *
 * API REST :
 *   GET    /api/acces-externes?societe_code=xxx  — liste pour une société
 *   POST   /api/acces-externes                   — créer
 *   PATCH  /api/acces-externes/:id               — modifier
 *   DELETE /api/acces-externes/:id               — révoquer
 *   GET    /api/acces-externes/token/:token       — valider un token (public)
 */

import { getSession } from './storageKeys';
import { isFinaxisApiCircuitOpen } from './finaxisApiCircuit';

/* ── Constantes ─────────────────────────────────────────────────────────────── */
const LOCAL_KEY = 'finaxis_acces_externes_v1';
const MAX_LOCAL = 500;

/* ── Générateurs d'ID / token ────────────────────────────────────────────────── */
function newAccExtId() {
  return `accext_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
}

/** Token 48 chars alphanumériques — suffisamment aléatoire pour un usage production */
function newToken() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let t = '';
  for (let i = 0; i < 48; i++) {
    t += chars[Math.floor(Math.random() * chars.length)];
  }
  return t;
}

/* ── Headers d'authentification ──────────────────────────────────────────────── */
function authHeaders() {
  const session = getSession();
  if (!session?.id) return { 'Content-Type': 'application/json' };
  return {
    'Content-Type': 'application/json',
    'X-FINAXIS-User-Id':   session.id,
    'X-FINAXIS-User-Type': session.type || 'administrateur',
  };
}

function apiUrl(path) {
  const base = window.VITE_API_URL || '';
  if (!base || isFinaxisApiCircuitOpen()) return null;
  return `${base.replace(/\/$/, '')}${path}`;
}

/* ── Mode localStorage (fallback sans API) ───────────────────────────────────── */
const LOCAL = {
  _all() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '[]'); } catch { return []; }
  },
  _save(list) {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(list.slice(0, MAX_LOCAL)));
    } catch { /* quota */ }
    return list;
  },
  _grantorId() { return getSession()?.id || null; },

  list(societeCode) {
    const grantorId = this._grantorId();
    if (!grantorId) return [];
    return this._all().filter(
      a => a.societe_code === societeCode && a.grantor_admin_id === grantorId
    );
  },

  create(payload) {
    const grantorId = this._grantorId();
    if (!grantorId || !payload.email || !payload.societe_code) return null;
    const all = this._all();
    const item = {
      id:                 payload.id     || newAccExtId(),
      created_at:         payload.created_at || new Date().toISOString(),
      updated_at:         new Date().toISOString(),
      societe_code:       payload.societe_code,
      societe_siret:      payload.societe_siret || null,
      societe_nom:        payload.societe_nom   || null,
      grantor_admin_id:   grantorId,
      email:              (payload.email || '').toLowerCase().trim(),
      nom:                payload.nom    || null,
      prenom:             payload.prenom || null,
      niveau:             payload.niveau || 'consultation',
      token:              payload.token  || newToken(),
      statut:             'actif',
      expires_at:         payload.expires_at || null,
      derniere_connexion: null,
      note:               payload.note || null,
    };
    all.unshift(item);
    this._save(all);
    return item;
  },

  patch(id, fields) {
    const all = this._all();
    const item = all.find(a => a.id === id);
    if (!item) return false;
    Object.assign(item, fields, { updated_at: new Date().toISOString() });
    this._save(all);
    return true;
  },

  remove(id) {
    const all = this._all();
    const idx = all.findIndex(a => a.id === id);
    if (idx === -1) return false;
    all.splice(idx, 1);
    this._save(all);
    return true;
  },

  validateToken(token) {
    const now = new Date();
    return this._all().find(a =>
      a.token === token &&
      a.statut === 'actif' &&
      (!a.expires_at || new Date(a.expires_at) > now)
    ) || null;
  },
};

/* ── API publique ─────────────────────────────────────────────────────────────── */

/**
 * Récupère tous les accès externes pour une société (par code_interne).
 * @param {string} societeCode — code_interne de la société
 * @returns {Promise<Array>}
 */
export async function fetchAccesExternes(societeCode) {
  const url = apiUrl('/api/acces-externes');
  if (!url) return LOCAL.list(societeCode);
  try {
    const res = await fetch(
      `${url}?societe_code=${encodeURIComponent(societeCode)}`,
      { headers: authHeaders() }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch {
    return LOCAL.list(societeCode);
  }
}

/**
 * Crée un accès externe.
 * @param {Object} payload — { societe_code, societe_siret, societe_nom, email, nom, prenom, niveau, expires_at, note }
 * @returns {Promise<Object|null>} — l'enregistrement créé (avec token)
 */
export async function createAccesExterne(payload) {
  const url = apiUrl('/api/acces-externes');
  if (!url) return LOCAL.create(payload);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    // Synchroniser localement (offline-first)
    LOCAL.create({ ...payload, id: data.id, token: data.token, created_at: data.created_at });
    return data;
  } catch {
    return LOCAL.create(payload);
  }
}

/**
 * Modifie un accès (niveau, statut, expiration, coordonnées, note).
 * @param {string} id
 * @param {Object} fields — sous-ensemble de { niveau, statut, expires_at, nom, prenom, email, note }
 */
export async function patchAccesExterne(id, fields) {
  LOCAL.patch(id, fields); // mise à jour optimiste
  const url = apiUrl(`/api/acces-externes/${id}`);
  if (!url) return;
  try {
    await fetch(url, {
      method: 'PATCH',
      headers: authHeaders(),
      body: JSON.stringify(fields),
    });
  } catch { /* local déjà mis à jour */ }
}

/**
 * Révoque (supprime) un accès externe.
 * @param {string} id
 */
export async function deleteAccesExterne(id) {
  LOCAL.remove(id);
  const url = apiUrl(`/api/acces-externes/${id}`);
  if (!url) return;
  try {
    await fetch(url, { method: 'DELETE', headers: authHeaders() });
  } catch {}
}

/**
 * Valide un token d'accès (endpoint public — pas d'auth requise).
 * Retourne l'objet accès si valide, null sinon.
 * @param {string} token
 * @returns {Promise<Object|null>}
 */
export async function validateToken(token) {
  const url = apiUrl(`/api/acces-externes/token/${encodeURIComponent(token)}`);
  if (!url) return LOCAL.validateToken(token);
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return LOCAL.validateToken(token);
  }
}

/**
 * Construit le lien d'accès partageable à partir d'un token.
 * @param {string} token
 * @returns {string}
 */
export function buildAccessLink(token) {
  const base = (window.VITE_APP_URL || window.location.origin).replace(/\/$/, '');
  return `${base}/acces?token=${token}`;
}
