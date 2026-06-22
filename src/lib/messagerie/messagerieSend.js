/**
 * Confirmation et envoi messagerie → client mail de l'utilisateur.
 */
import { transmitNotificationsByEmail } from '../notificationEmailTransmit.js';
import {
  getMessagerieMessage,
  markMessagerieSent,
  MESSAGERIE_STATUS,
} from './messagerieHub.js';

function messageAsNotification(msg) {
  return {
    id: msg.id,
    title: msg.subject,
    message: msg.body,
    type: 'systeme',
    priority: msg.sensitive ? 'high' : 'normal',
    created_at: msg.created_at,
  };
}

/**
 * @param {string} messageId
 * @param {{ to?: string }} [opts]
 */
export async function confirmAndSendMessagerieMessage(messageId, opts = {}) {
  const msg = getMessagerieMessage(messageId);
  if (!msg) throw new Error('Message introuvable');
  if (msg.status !== MESSAGERIE_STATUS.PENDING) {
    throw new Error('Ce message a déjà été traité');
  }
  const to = String(opts.to ?? msg.to ?? '').trim();
  const result = await transmitNotificationsByEmail({
    to,
    subject: msg.subject,
    body: msg.body,
    notifications: [messageAsNotification(msg)],
  });
  markMessagerieSent(messageId);
  return { ...result, messageId };
}

export async function confirmAndSendMessagerieMany(messageIds, opts = {}) {
  const ids = [...new Set((messageIds || []).map(String))].filter(Boolean);
  const messages = ids.map(getMessagerieMessage).filter(Boolean);
  const pending = messages.filter((m) => m.status === MESSAGERIE_STATUS.PENDING);
  if (!pending.length) throw new Error('Aucun message en attente de confirmation');

  const body = pending
    .map((m, i) => `${i + 1}. ${m.subject}\n\n${m.body}`)
    .join('\n\n────────────\n\n');
  const subject =
    pending.length === 1
      ? pending[0].subject
      : `FINAXIS — ${pending.length} messages`;

  const result = await transmitNotificationsByEmail({
    to: String(opts.to || pending[0]?.to || '').trim(),
    subject,
    body,
    notifications: pending.map(messageAsNotification),
  });

  for (const m of pending) {
    markMessagerieSent(m.id);
  }
  return { ...result, count: pending.length };
}
