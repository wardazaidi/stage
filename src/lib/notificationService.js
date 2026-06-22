/**
 * notificationService — Couche client REST pour les notifications FINAXIS.
 *
 * Toutes les opérations sont isolées par espace (X-FINAXIS-User-Id + X-FINAXIS-User-Type).
 * Fonctionne en mode localStorage-only si VITE_API_URL n'est pas défini.
 *
 * IDs :
 *   - Mode API  : généré côté serveur (`notif_<ts>_<random>`)
 *   - Mode local: généré ici avec le même format pour cohérence
 *
 * ─── API REST ────────────────────────────────────────────────────────────────
 *   GET    /api/notifications           — liste filtrée
 *   GET    /api/notifications/badge     — compte non-lus rapide
 *   POST   /api/notifications           — créer
 *   PATCH  /api/notifications/:id       — lire / dismiss
 *   POST   /api/notifications/mark-all-read
 *   DELETE /api/notifications/:id       — supprimer une
 *   DELETE /api/notifications           — supprimer en lot
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { getSession } from './storageKeys';
import {
  isFinaxisApiCircuitOpen,
  registerFinaxisCircuitFailure,
  registerFinaxisCircuitSuccess,
  openFinaxisApiCircuit,
} from './finaxisApiCircuit';

/* ── Constantes ─────────────────────────────────────────────────────────────── */
const LOCAL_KEY      = 'finaxis_notifications_v4';
const SETTINGS_KEY   = 'finaxis_notif_settings';
const MAX_LOCAL      = 300;
const RETENTION_DAYS = 90;

/* ── Génération d'ID stable ──────────────────────────────────────────────────── */
export function newNotifId() {
  return `notif_${Date.now()}_${Math.random().toString(36).slice(2, 11)}`;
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
      const now = Date.now();
      const cutoff = now - RETENTION_DAYS * 86400_000;
      const pruned = list
        .filter(n => new Date(n.created_at || 0).getTime() > cutoff)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, MAX_LOCAL);
      localStorage.setItem(LOCAL_KEY, JSON.stringify(pruned));
      return pruned;
    } catch { return list; }
  },

  _session() {
    const s = getSession();
    return s?.id || null;
  },

  _mine(list) {
    const uid = this._session();
    return list.filter(n => n.destinataire_admin_id === uid || n.destinataire_compte_id === uid);
  },

  list(filters = {}) {
    let rows = this._mine(this._all());
    if (!filters.includeDismissed) rows = rows.filter(n => !n.dismissed);
    if (filters.type)     rows = rows.filter(n => n.type === filters.type);
    if (filters.priority) rows = rows.filter(n => n.priority === filters.priority);
    if (filters.read !== undefined) rows = rows.filter(n => n.read === filters.read);
    rows = rows.filter(n => !n.expires_at || new Date(n.expires_at) > new Date());
    if (filters.sortBy === 'priority') {
      const ord = { urgent: 0, high: 1, normal: 2, low: 3 };
      rows.sort((a, b) => (ord[a.priority] ?? 2) - (ord[b.priority] ?? 2) || new Date(b.created_at) - new Date(a.created_at));
    } else {
      rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
    }
    if (filters.limit) rows = rows.slice(0, filters.limit);
    const unread = this._mine(this._all()).filter(n => !n.read && !n.dismissed).length;
    return { notifications: rows, unread };
  },

  create(payload) {
    const session = getSession();
    const uid = session?.id;
    if (!uid) return null;
    const isCompte = session.type === 'compteEtablissement';
    const all = this._all();
    // Déduplication
    if (payload.dedup_key) {
      const existing = all.find(n =>
        (n.destinataire_admin_id === uid || n.destinataire_compte_id === uid) &&
        n.dedup_key === payload.dedup_key && !n.dismissed
      );
      if (existing) {
        existing.title    = payload.title;
        existing.message  = payload.message || existing.message;
        existing.priority = payload.priority || existing.priority;
        existing.read     = false;
        existing.updated_at = new Date().toISOString();
        this._save(all);
        return existing;
      }
    }
    const rawDestCompte =
      payload.destinataire_compte_id != null ? String(payload.destinataire_compte_id).trim() : '';
    const rawDestAdmin =
      payload.destinataire_admin_id != null ? String(payload.destinataire_admin_id).trim() : '';
    let destinataire_admin_id = null;
    let destinataire_compte_id = null;
    if (rawDestCompte) {
      destinataire_compte_id = rawDestCompte;
    } else if (rawDestAdmin) {
      destinataire_admin_id = rawDestAdmin;
    } else if (isCompte) {
      destinataire_compte_id = uid;
    } else {
      destinataire_admin_id = uid;
    }
    const notif = {
      id: newNotifId(),
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      destinataire_admin_id,
      destinataire_compte_id,
      source_admin_id:        isCompte ? null : uid,
      source_compte_id:       isCompte ? uid  : null,
      societe_id:     payload.societe_id  || null,
      exercice_id:    payload.exercice_id || null,
      entity_type:    payload.entity_type || null,
      entity_id:      payload.entity_id   || null,
      type:           payload.type        || 'info',
      category:       payload.category    || 'general',
      priority:       payload.priority    || 'normal',
      title:          payload.title,
      message:        payload.message     || '',
      metadata:       payload.metadata    || {},
      action_view:    payload.action_view || null,
      action_label:   payload.action_label || null,
      action_url:     payload.action_url  || null,
      action_espace_code: payload.action_espace_code || null,
      action_admin_id:    payload.action_admin_id    || null,
      read:           false,
      dismissed:      false,
      expires_at:     payload.expires_at  || null,
      dedup_key:      payload.dedup_key   || null,
    };
    all.unshift(notif);
    this._save(all);
    return notif;
  },

  patch(id, { read, dismissed }) {
    const all = this._all();
    const n = all.find(x => x.id === id);
    if (!n) return false;
    if (read       !== undefined) n.read       = !!read;
    if (dismissed  !== undefined) n.dismissed  = !!dismissed;
    n.updated_at = new Date().toISOString();
    this._save(all);
    return true;
  },

  markAllRead() {
    const uid = getSession()?.id;
    const all = this._all();
    let count = 0;
    all.forEach(n => {
      if ((n.destinataire_admin_id === uid || n.destinataire_compte_id === uid) && !n.read && !n.dismissed) {
        n.read = true; n.updated_at = new Date().toISOString(); count++;
      }
    });
    this._save(all);
    return count;
  },

  remove(id) {
    const uid = getSession()?.id;
    const all = this._all();
    const idx = all.findIndex(n => n.id === id && (n.destinataire_admin_id === uid || n.destinataire_compte_id === uid));
    if (idx === -1) return false;
    all.splice(idx, 1);
    this._save(all);
    return true;
  },

  removeMany(mode = 'dismissed') {
    const uid = getSession()?.id;
    const all = this._all();
    const before = all.length;
    const filtered = all.filter(n => {
      const mine = n.destinataire_admin_id === uid || n.destinataire_compte_id === uid;
      if (!mine) return true;
      if (mode === 'all')      return false;
      if (mode === 'read')     return !n.read;
      if (mode === 'dismissed') return !n.dismissed;
      return true;
    });
    this._save(filtered);
    return before - filtered.length;
  },

  badge() {
    const uid = getSession()?.id;
    const all = this._all();
    return all.filter(n =>
      (n.destinataire_admin_id === uid || n.destinataire_compte_id === uid) &&
      !n.read && !n.dismissed &&
      (!n.expires_at || new Date(n.expires_at) > new Date())
    ).length;
  },
};

/* ── API publique ─────────────────────────────────────────────────────────────── */

/**
 * Récupère les notifications de l'espace courant.
 * @param {Object} filters — { type, priority, read, includeDismissed, limit, offset, sortBy }
 * @returns {Promise<{notifications: Array, unread: number}>}
 */
function fallbackNotificationsOnApiFailure(filters, err) {
  if (err) {
    registerFinaxisCircuitFailure(err);
    try {
      openFinaxisApiCircuit(90_000);
    } catch (_) {}
  }
  return LOCAL.list(filters);
}

export async function fetchNotifications(filters = {}) {
  const url = apiUrl('/api/notifications');
  if (!url) return LOCAL.list(filters);
  try {
    const params = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => { if (v !== undefined) params.set(k, String(v)); });
    const res = await fetch(`${url}?${params}`, { headers: authHeaders() });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    registerFinaxisCircuitSuccess();
    return await res.json();
  } catch (err) {
    return fallbackNotificationsOnApiFailure(filters, err);
  }
}

/** Une seule requête badge à la fois (évite la rafale ERR_CONNECTION_REFUSED avant ouverture du circuit). */
let badgeCountFlight = null;

/**
 * Compte non-lus pour le badge header (fast path).
 * @returns {Promise<number>}
 */
export async function fetchBadgeCount() {
  const url = apiUrl('/api/notifications/badge');
  if (!url) return LOCAL.badge();
  badgeCountFlight ??= (async () => {
    try {
      const res = await fetch(url, { headers: authHeaders() });
      if (!res.ok) return LOCAL.badge();
      registerFinaxisCircuitSuccess();
      const data = await res.json();
      return data.unread ?? 0;
    } catch (err) {
      registerFinaxisCircuitFailure(err || new TypeError('Failed to fetch'));
      try {
        openFinaxisApiCircuit(90_000);
      } catch (_) {}
      return LOCAL.badge();
    } finally {
      badgeCountFlight = null;
    }
  })();
  return badgeCountFlight;
}

/**
 * Crée une notification.
 * @param {Object} payload — { type, category, priority, title, message, metadata, ... }
 * @returns {Promise<{id: string}|null>}
 */
async function afterNotificationCreated(payload, created) {
  try {
    const { tryEnqueueMessagerieFromNotification } = await import(
      './messagerie/messagerieModuleBridge.js'
    );
    const msg = tryEnqueueMessagerieFromNotification(payload, created);
    if (msg && typeof window !== 'undefined') {
      const { toast } = await import('./toastService.js');
      toast.info(
        'Message ajouté à la Messagerie — confirmez l’envoi par votre client mail.',
        5000,
      );
    }
  } catch {
    /* messagerie optionnelle */
  }
}

export async function createNotification(payload) {
  const url = apiUrl('/api/notifications');
  if (!url) {
    const n = LOCAL.create(payload);
    const created = n ? { id: n.id } : null;
    if (created) void afterNotificationCreated(payload, created);
    return created;
  }
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    // Synchroniser localement pour offline-first
    LOCAL.create({ ...payload, id: data.id });
    void afterNotificationCreated(payload, data);
    return data;
  } catch {
    const n = LOCAL.create(payload);
    const created = n ? { id: n.id } : null;
    if (created) void afterNotificationCreated(payload, created);
    return created;
  }
}

/**
 * Marque une notification comme lue ou rejetée.
 * @param {string} id
 * @param {{ read?: boolean, dismissed?: boolean }} patch
 */
export async function patchNotification(id, patch) {
  LOCAL.patch(id, patch); // optimistic local
  const url = apiUrl(`/api/notifications/${id}`);
  if (!url) return;
  try {
    await fetch(url, { method: 'PATCH', headers: authHeaders(), body: JSON.stringify(patch) });
  } catch { /* local déjà mis à jour */ }
}

/** Marque toutes comme lues. */
export async function markAllRead() {
  LOCAL.markAllRead();
  const url = apiUrl('/api/notifications/mark-all-read');
  if (!url) return;
  try {
    await fetch(url, { method: 'POST', headers: authHeaders() });
  } catch {}
}

/** Supprime une notification. */
export async function deleteNotification(id) {
  LOCAL.remove(id);
  const url = apiUrl(`/api/notifications/${id}`);
  if (!url) return;
  try {
    await fetch(url, { method: 'DELETE', headers: authHeaders() });
  } catch {}
}

/**
 * Supprime en lot.
 * @param {'read'|'dismissed'|'all'} mode
 */
export async function deleteMany(mode = 'dismissed') {
  LOCAL.removeMany(mode);
  const url = apiUrl('/api/notifications');
  if (!url) return;
  try {
    await fetch(url, { method: 'DELETE', headers: authHeaders(), body: JSON.stringify({ mode }) });
  } catch {}
}

/* ── Paramètres de notification ─────────────────────────────────────────────── */
const DEFAULT_SETTINGS = {
  enabled: true,
  categories: { echeance: true, anomalie: true, rappel: true, systeme: true, info: true, alerte: true, lien_espace: true },
  autoCheck: true,
  /** Aligné sur le rafraîchissement du badge HUB (~60 s) ; borné dans NotificationsView (30 s — 10 min). */
  checkIntervalMs: 60 * 1000,
  /** Destinataire par défaut pour « Transmettre par e-mail » (messagerie locale). */
  defaultMailTo: '',
  /** Après création inter-espace : ouvrir la messagerie de l'utilisateur. */
  openMailOnInterSend: true,
};

export function loadNotifSettings() {
  try {
    const s = localStorage.getItem(SETTINGS_KEY);
    return s ? { ...DEFAULT_SETTINGS, ...JSON.parse(s) } : { ...DEFAULT_SETTINGS };
  } catch { return { ...DEFAULT_SETTINGS }; }
}

export function saveNotifSettings(settings) {
  try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); } catch {}
}

/* ── Helpers de création rapide ──────────────────────────────────────────────── */

/** Notification de type "anomalie" avec déduplication par date du jour */
export function notifyAnomalie({ title, message, count, societe_id, exercice_id }) {
  const dedup_key = `anomalie_${societe_id || ''}_${exercice_id || ''}_${new Date().toDateString()}`;
  return createNotification({
    type: 'anomalie', priority: count > 5 ? 'high' : 'normal',
    title, message, dedup_key,
    societe_id, exercice_id,
    metadata: { count },
    action_view: 'maSocieteModules', action_label: 'Voir les anomalies',
  });
}

/** Notification de type "echeance" avec déduplication par ID d'échéance */
export function notifyEcheance({ title, message, deadlineId, daysUntil, date, societe_id }) {
  return createNotification({
    type: 'echeance',
    priority: daysUntil <= 3 ? 'urgent' : daysUntil <= 7 ? 'high' : 'normal',
    title, message,
    dedup_key: `echeance_${deadlineId}`,
    societe_id,
    metadata: { deadlineId, date, daysUntil },
    action_view: 'calendrier', action_label: 'Voir le calendrier',
  });
}

/** Notification inter-espace (admin → compte établissement ou inverse) */
export function notifyInterEspace({ title, message, destinataire_admin_id, destinataire_compte_id, action_espace_code, societe_id }) {
  return createNotification({
    type: 'lien_espace', priority: 'normal',
    title, message,
    destinataire_admin_id, destinataire_compte_id,
    action_espace_code, societe_id,
    action_label: 'Ouvrir l\'espace',
  });
}
