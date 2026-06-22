import { useEffect, useMemo, useState } from 'react';
import HubModal, { HubModalBtn } from '../HubModal.jsx';
import {
  buildNotificationsEmailBody,
  transmitNotificationsByEmail,
} from '../../lib/notificationEmailTransmit.js';
import { toast } from '../../lib/toastService.js';

export default function NotificationEmailTransmitModal({
  open,
  notifications = [],
  defaultTo = '',
  defaultSubject = '',
  senderName = '',
  onClose,
  onSuccess,
}) {
  const [to, setTo] = useState(defaultTo);
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTo(defaultTo);
    setSubject(defaultSubject);
    setMessage('');
  }, [open, defaultTo, defaultSubject]);

  const bodyPreview = useMemo(
    () =>
      buildNotificationsEmailBody({
        notifications,
        intro: message.trim(),
        senderName,
      }),
    [notifications, message, senderName],
  );

  const handleSend = async () => {
    if (!notifications.length) {
      toast.error('Aucune notification sélectionnée.');
      return;
    }
    setSending(true);
    try {
      const { method } = await transmitNotificationsByEmail({
        to: to.trim(),
        subject: subject.trim() || 'Notifications FINAXIS',
        body: bodyPreview,
        notifications,
      });
      if (method === 'share') {
        toast.success('Partage lancé — choisissez votre messagerie (Outlook, Mail, etc.).');
      } else {
        toast.success(
          to.trim()
            ? 'Messagerie ouverte — le message est prérempli.'
            : 'Messagerie ouverte — choisissez le destinataire dans votre client mail.',
        );
      }
      onSuccess?.();
      onClose?.();
    } catch (e) {
      if (e?.name === 'AbortError') return;
      toast.error(e?.message || 'Transmission impossible');
    } finally {
      setSending(false);
    }
  };

  return (
    <HubModal
      open={open}
      icon="✉️"
      title="Transmettre par e-mail"
      onEscape={onClose}
      panelMaxWidth={560}
      bodyAlign="left"
      scrollBody
      bodyScrollMaxHeight="min(58vh, 460px)"
      footerLayout="row"
      body={
        <div style={{ display: 'grid', gap: 14 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--nv-muted)', lineHeight: 1.55 }}>
            Envoi via <strong>votre messagerie sécurisée</strong> (Outlook, Thunderbird, Mail, etc.) :
            aucun serveur d&apos;envoi WARDA — le client mail de votre poste est utilisé.
          </p>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Destinataire
            </span>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="destinataire@exemple.fr"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--nv-border)',
                font: 'inherit',
              }}
              autoComplete="email"
            />
          </label>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Objet
            </span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--nv-border)',
                font: 'inherit',
              }}
            />
          </label>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Message d&apos;introduction
            </span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="Bonjour, veuillez trouver ci-dessous le détail des notifications…"
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid var(--nv-border)',
                font: 'inherit',
                resize: 'vertical',
              }}
            />
          </label>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
              Aperçu ({notifications.length})
            </div>
            <pre
              style={{
                margin: 0,
                padding: 12,
                fontSize: 11,
                lineHeight: 1.45,
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-word',
                background: 'rgba(15,23,42,.04)',
                borderRadius: 10,
                maxHeight: 200,
                overflow: 'auto',
              }}
            >
              {bodyPreview}
            </pre>
          </div>
        </div>
      }
      footer={
        <>
          <HubModalBtn variant="ghost" block={false} onClick={onClose} disabled={sending}>
            Annuler
          </HubModalBtn>
          <HubModalBtn block={false} onClick={handleSend} disabled={sending || !notifications.length}>
            {sending ? 'Ouverture…' : 'Ouvrir ma messagerie'}
          </HubModalBtn>
        </>
      }
    />
  );
}
