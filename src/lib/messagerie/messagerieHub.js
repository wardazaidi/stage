/**
 * Messagerie HUB — file d’envoi locale (confirmation avant ouverture du client mail).
 */
import { dispatchMessagerieChanged } from '../finaxisEvents.js';
import { getSession } from '../storageKeys.js';

const STORAGE_KEY = 'finaxis_messagerie_v1';
const MAX_MESSAGES = 400;
const RETENTION_DAYS = 120;

export const MESSAGERIE_STATUS = {
  PENDING: 'pending_confirmation',
  SENT: 'sent',
  CANCELLED: 'cancelled',
};

export const MESSAGERIE_KIND_LABELS = {
  credentials: 'Identifiants & mot de passe',
  identifiants: 'Identifiants de connexion',
  compte_cree: 'Création de compte',
  acces: 'Accès & habilitations',
  workspace: 'Espaces société',
  module: 'Message module',
  general: 'Général',
};

function newMessageId() {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function readAll() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
  } catch {
    return [];
  }
}

function writeAll(list) {
  const now = Date.now();
  const cutoff = now - RETENTION_DAYS * 86400_000;
  const pruned = (list || [])
    .filter((m) => new Date(m.created_at || 0).getTime() > cutoff)
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    .slice(0, MAX_MESSAGES);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
  dispatchMessagerieChanged({ pending: countPending(pruned) });
  return pruned;
}

export function countPending(list = readAll()) {
  return list.filter((m) => m.status === MESSAGERIE_STATUS.PENDING).length;
}

export function listMessagerieMessages(filters = {}) {
  let rows = readAll();
  if (filters.status) rows = rows.filter((m) => m.status === filters.status);
  if (filters.kind) rows = rows.filter((m) => m.kind === filters.kind);
  if (filters.moduleId) rows = rows.filter((m) => m.moduleId === filters.moduleId);
  return rows;
}

/**
 * @param {object} payload
 * @returns {object|null}
 */
export function enqueueMessagerieMessage(payload) {
  const session = getSession();
  const actorId = session?.id ? String(session.id) : '';
  const now = new Date().toISOString();
  const msg = {
    id: newMessageId(),
    status: MESSAGERIE_STATUS.PENDING,
    channel: 'email',
    kind: payload.kind || 'general',
    moduleId: payload.moduleId || 'general',
    moduleLabel: payload.moduleLabel || 'Application',
    to: String(payload.to || '').trim(),
    toUserId: payload.toUserId ? String(payload.toUserId) : '',
    toLabel: String(payload.toLabel || '').trim(),
    subject: String(payload.subject || '').trim(),
    body: String(payload.body || '').trim(),
    sensitive: Boolean(payload.sensitive),
    societeId: payload.societeId || null,
    societeLabel: payload.societeLabel || null,
    notificationId: payload.notificationId || null,
    metadata: payload.metadata || {},
    created_at: now,
    created_by: actorId,
    confirmed_at: null,
    sent_at: null,
  };
  if (!msg.subject || !msg.body) return null;
  const all = readAll();
  if (payload.dedupKey) {
    const dup = all.find(
      (m) =>
        m.status === MESSAGERIE_STATUS.PENDING &&
        m.dedupKey === payload.dedupKey,
    );
    if (dup) {
      Object.assign(dup, {
        ...msg,
        id: dup.id,
        created_at: dup.created_at,
      });
      writeAll(all);
      return dup;
    }
    msg.dedupKey = payload.dedupKey;
  }
  all.unshift(msg);
  writeAll(all);
  return msg;
}

export function getMessagerieMessage(id) {
  return readAll().find((m) => m.id === id) || null;
}

export function updateMessagerieMessage(id, patch) {
  const all = readAll();
  const i = all.findIndex((m) => m.id === id);
  if (i < 0) return null;
  all[i] = { ...all[i], ...patch };
  writeAll(all);
  return all[i];
}

export function markMessagerieSent(id) {
  const now = new Date().toISOString();
  return updateMessagerieMessage(id, {
    status: MESSAGERIE_STATUS.SENT,
    confirmed_at: now,
    sent_at: now,
  });
}

export function cancelMessagerieMessage(id) {
  return updateMessagerieMessage(id, { status: MESSAGERIE_STATUS.CANCELLED });
}
