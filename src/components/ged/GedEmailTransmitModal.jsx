import { useEffect, useMemo, useState } from 'react';
import HubModal, { HubModalBtn } from '../HubModal.jsx';
import { formatFileSize } from '../../lib/documentIndexedDb.js';
import { gedLocationLabel, normalizeGedMeta } from '../../lib/ged/gedTaxonomy.js';
import { buildGedEmailBody, transmitGedDocumentsByEmail } from '../../lib/ged/gedEmailTransmit.js';
import {
  buildGedEmailDefaultSubject,
  sanitizeGedEmailSubject,
} from '../../lib/ged/gedDocumentNames.js';
import { toast } from '../../lib/toastService.js';

export default function GedEmailTransmitModal({
  open,
  documents = [],
  defaultSubject = '',
  onClose,
  onSuccess,
}) {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState(defaultSubject);
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (open) setSubject(defaultSubject);
  }, [open, defaultSubject]);

  const locationLines = useMemo(
    () =>
      documents.map((d) => {
        const g = normalizeGedMeta(d);
        return gedLocationLabel(g.rubriqueId, g.moduleId, g.sousRubriqueId);
      }),
    [documents],
  );

  const bodyPreview = useMemo(
    () =>
      buildGedEmailBody({
        documents,
        locationLines,
        intro: message.trim(),
      }),
    [documents, locationLines, message],
  );

  const handleSend = async () => {
    if (!documents.length) {
      toast.error('Sélectionnez au moins un document.');
      return;
    }
    setSending(true);
    try {
      const { method, filesCount, errors = [] } = await transmitGedDocumentsByEmail({
        to: to.trim(),
        subject: sanitizeGedEmailSubject(
          subject.trim() || defaultSubject || buildGedEmailDefaultSubject(documents),
        ),
        body: bodyPreview,
        documents,
      });
      if (errors.length && filesCount > 0) {
        toast.success(
          `${filesCount} fichier(s) transmis. ${errors.length} ignoré(s) (vide ou absent).`,
        );
      } else if (errors.length) {
        toast.error(errors[0] || 'Aucun fichier transmissible');
        return;
      } else if (method === 'share') {
        toast.success('Partage lancé — choisissez votre application mail.');
      } else {
        toast.success(
          to.trim()
            ? 'Client mail ouvert — joignez les fichiers téléchargés.'
            : 'Fichiers téléchargés — complétez votre e-mail dans le client mail.',
        );
      }
      onSuccess?.();
      onClose?.();
    } catch (e) {
      if (e?.name === 'AbortError') return;
      toast.error(e?.message || 'Envoi impossible');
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
      bodyScrollMaxHeight="min(60vh, 480px)"
      footerLayout="row"
      body={
        <div style={{ display: 'grid', gap: 14 }}>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--nv-muted)' }}>
            {documents.length} document{documents.length > 1 ? 's' : ''} sélectionné
            {documents.length > 1 ? 's' : ''}. Partage natif si disponible, sinon
            ouverture du client mail et téléchargement des pièces à joindre.
          </p>
          <label>
            <span style={{ fontSize: 12, fontWeight: 700, display: 'block', marginBottom: 4 }}>
              Destinataire
            </span>
            <input
              type="email"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              placeholder="comptable@exemple.fr"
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
              Message
            </span>
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={3}
              placeholder="Bonjour, veuillez trouver ci-joint les pièces GED…"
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
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6 }}>Pièces</div>
            <ul
              style={{
                margin: 0,
                padding: '10px 14px',
                fontSize: 12,
                lineHeight: 1.5,
                background: 'rgba(15,23,42,.04)',
                borderRadius: 10,
                maxHeight: 160,
                overflowY: 'auto',
              }}
            >
              {documents.map((d) => (
                <li key={d.id} style={{ marginBottom: 6 }}>
                  <strong>{d.name || d.fileName}</strong>
                  <span style={{ color: 'var(--nv-muted)' }}>
                    {' '}
                    · {formatFileSize(d.fileSize)}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      }
      footer={
        <>
          <HubModalBtn variant="ghost" block={false} onClick={onClose} disabled={sending}>
            Annuler
          </HubModalBtn>
          <HubModalBtn block={false} onClick={handleSend} disabled={sending || !documents.length}>
            {sending ? 'Envoi…' : 'Transmettre'}
          </HubModalBtn>
        </>
      }
    />
  );
}
