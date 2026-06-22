import { useEffect, useRef, useState } from 'react';
import HubModal, { HubModalBtn } from '../HubModal.jsx';
import { getFileArrayBuffer } from '../../lib/documentIndexedDb.js';
import {
  gedPreviewKind,
  resolveGedDocumentMime,
} from '../../lib/ged/gedDocumentPreview.js';

const frameStyle = {
  width: '100%',
  minHeight: 'min(70vh, 720px)',
  height: 'min(70vh, 720px)',
  border: '1px solid var(--nv-border, rgba(15,23,42,.12))',
  borderRadius: 12,
  background: '#fff',
};

/**
 * Prévisualisation intégrée d’un document GED (PDF, image, HTML, texte).
 */
export default function GedDocumentPreviewModal({ open, meta, onClose, onDownload }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState(null);
  const objectUrlRef = useRef(null);

  const revokeObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  useEffect(() => {
    if (!open || !meta?.id) {
      revokeObjectUrl();
      setPreview(null);
      setError('');
      return undefined;
    }

    let cancelled = false;

    (async () => {
      setLoading(true);
      setError('');
      setPreview(null);
      try {
        const buf = await getFileArrayBuffer(meta.id);
        if (!buf) throw new Error('Fichier introuvable');
        if (cancelled) return;

        const mime = resolveGedDocumentMime(meta);
        const kind = gedPreviewKind(mime);

        if (kind === 'text') {
          const text = new TextDecoder('utf-8').decode(buf);
          setPreview({ kind, mime, text });
          return;
        }

        if (kind === 'unsupported') {
          setPreview({ kind, mime });
          return;
        }

        revokeObjectUrl();
        const url = URL.createObjectURL(new Blob([buf], { type: mime }));
        objectUrlRef.current = url;
        setPreview({ kind, mime, url });
      } catch (e) {
        if (!cancelled) setError(e?.message || 'Impossible de charger le document');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      revokeObjectUrl();
    };
  }, [open, meta?.id, meta?.fileType, meta?.fileName, meta?.name]);

  const title = meta?.name || meta?.fileName || 'Document';
  const subtitle = [meta?.fileName, meta?.fileType].filter(Boolean).join(' · ');

  const body = (() => {
    if (loading) {
      return <p style={{ margin: 0, textAlign: 'center', padding: '48px 16px' }}>Chargement…</p>;
    }
    if (error) {
      return (
        <p style={{ margin: 0, textAlign: 'center', color: '#b91c1c', padding: '24px 16px' }}>
          {error}
        </p>
      );
    }
    if (!preview) return null;

    if (preview.kind === 'unsupported') {
      return (
        <div style={{ textAlign: 'center', padding: '24px 12px' }}>
          <p style={{ margin: '0 0 12px' }}>
            Ce format ({preview.mime || 'inconnu'}) ne peut pas être affiché dans le navigateur.
          </p>
          <p style={{ margin: 0, fontSize: 13, color: 'var(--nv-muted)' }}>
            Formats prévisualisables : PDF, images, HTML et fichiers texte.
          </p>
        </div>
      );
    }

    if (preview.kind === 'image') {
      return (
        <div style={{ textAlign: 'center', overflow: 'auto', maxHeight: 'min(75vh, 800px)' }}>
          <img
            src={preview.url}
            alt={title}
            style={{
              maxWidth: '100%',
              maxHeight: 'min(72vh, 760px)',
              objectFit: 'contain',
              borderRadius: 8,
            }}
          />
        </div>
      );
    }

    if (preview.kind === 'text') {
      return (
        <pre
          style={{
            margin: 0,
            padding: 14,
            fontSize: 12,
            lineHeight: 1.5,
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
            background: 'rgba(15,23,42,.04)',
            borderRadius: 12,
            border: '1px solid rgba(15,23,42,.08)',
            maxHeight: 'min(70vh, 720px)',
            overflow: 'auto',
            textAlign: 'left',
          }}
        >
          {preview.text}
        </pre>
      );
    }

    if (preview.kind === 'html' || preview.kind === 'pdf') {
      return (
        <iframe
          title={title}
          src={preview.url}
          sandbox={preview.kind === 'html' ? 'allow-same-origin' : undefined}
          style={frameStyle}
        />
      );
    }

    return null;
  })();

  return (
    <HubModal
      open={open}
      title={title}
      icon="👁️"
      onEscape={onClose}
      panelMaxWidth={1080}
      bodyAlign="left"
      scrollBody
      bodyScrollMaxHeight="none"
      footerLayout="row"
      body={
        <div>
          {subtitle ? (
            <p style={{ margin: '0 0 14px', fontSize: 12, color: 'var(--nv-muted)' }}>{subtitle}</p>
          ) : null}
          {body}
        </div>
      }
      footer={
        <>
          <HubModalBtn variant="ghost" block={false} onClick={onClose}>
            Fermer
          </HubModalBtn>
          {onDownload ? (
            <HubModalBtn block={false} onClick={() => onDownload(meta?.id)}>
              Télécharger
            </HubModalBtn>
          ) : null}
        </>
      }
    />
  );
}
