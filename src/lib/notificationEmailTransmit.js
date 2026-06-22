/**
 * Transmission des notifications via la messagerie de l'utilisateur (mailto / partage natif).
 * Aucun envoi SMTP serveur — le client mail sécurisé de l'utilisateur est utilisé.
 */

const TYPE_LABELS = {
  echeance: 'Échéance',
  anomalie: 'Anomalie',
  rappel: 'Rappel',
  systeme: 'Système',
  info: 'Information',
  alerte: 'Alerte',
  lien_espace: 'Inter-espace',
};

const PRIORITY_LABELS = {
  urgent: 'Urgent',
  high: 'Élevée',
  normal: 'Normale',
  low: 'Basse',
};

function formatFullDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** @param {object} notif */
export function formatNotificationBlock(notif) {
  const lines = [
    `— ${notif.title || 'Sans titre'} —`,
    notif.message ? String(notif.message).trim() : '',
    `Type : ${TYPE_LABELS[notif.type] || notif.type || '—'}`,
    `Priorité : ${PRIORITY_LABELS[notif.priority] || notif.priority || '—'}`,
    `Date : ${formatFullDate(notif.created_at || notif.timestamp)}`,
  ];
  if (notif.societe_nom) lines.push(`Société : ${notif.societe_nom}`);
  if (notif.exercice_code) lines.push(`Exercice : ${notif.exercice_code}`);
  if (notif.action_espace_code) lines.push(`Espace cible : ${notif.action_espace_code}`);
  if (notif.action_label) lines.push(`Action : ${notif.action_label}`);
  if (notif.id) lines.push(`Réf. notification : ${notif.id}`);
  return lines.filter(Boolean).join('\n');
}

/**
 * @param {{ notifications: object[], intro?: string, senderName?: string, appName?: string }} opts
 */
export function buildNotificationsEmailBody({
  notifications = [],
  intro = '',
  senderName = '',
  appName = 'FINAXIS / WARDA',
}) {
  const head = [
    intro.trim(),
    senderName ? `Expéditeur (application) : ${senderName}` : '',
    `Application : ${appName}`,
    '',
    `${notifications.length} notification${notifications.length > 1 ? 's' : ''} :`,
    '',
  ].filter(Boolean);

  const blocks = notifications.map((n, i) => `${i + 1}.\n${formatNotificationBlock(n)}`);
  return [...head, ...blocks, '', '—', 'Message généré depuis le centre de notifications.'].join('\n');
}

function openMailto({ to, subject, body }) {
  const params = new URLSearchParams();
  if (subject) params.set('subject', subject);
  if (body) params.set('body', body);
  const dest = String(to || '').trim();
  const href = dest
    ? `mailto:${encodeURIComponent(dest)}?${params.toString()}`
    : `mailto:?${params.toString()}`;
  window.location.href = href;
}

async function downloadTextAttachment(text, fileName) {
  const file = new File([text], fileName, { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/**
 * @param {{ to?: string, subject: string, body: string, notifications?: object[] }} opts
 * @returns {Promise<{ method: 'share'|'mailto' }>}
 */
export async function transmitNotificationsByEmail({ to = '', subject, body, notifications = [] }) {
  const text = String(body || '').trim();
  if (!text) throw new Error('Corps du message vide');

  const subj = String(subject || 'Notifications').trim();
  const shortIntro =
    notifications.length === 1
      ? notifications[0]?.title
      : `${notifications.length} notifications`;

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    const file =
      text.length > 1200
        ? new File([text], 'notifications_finaxis.txt', { type: 'text/plain;charset=utf-8' })
        : null;
    const sharePayload = file
      ? { files: [file], title: subj, text: shortIntro || subj }
      : { title: subj, text };
    if (!file || typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] })) {
      try {
        await navigator.share(sharePayload);
        return { method: 'share' };
      } catch (e) {
        if (e?.name === 'AbortError') throw e;
      }
    }
  }

  if (text.length > 1600) {
    await downloadTextAttachment(text, 'notifications_finaxis.txt');
    openMailto({
      to,
      subject: subj,
      body: `${shortIntro || 'Notifications'}\n\nLe détail est dans le fichier notifications_finaxis.txt (téléchargé).`,
    });
    return { method: 'mailto' };
  }

  openMailto({ to, subject: subj, body: text });
  return { method: 'mailto' };
}
