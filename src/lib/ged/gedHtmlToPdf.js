/**
 * Conversion HTML → PDF pour archivage GED (pièces générées par les modules).
 * Nécessite un environnement navigateur (DOM).
 */

export const GED_MODULE_ARCHIVE_MIME = 'application/pdf';

/**
 * @param {string} html
 * @returns {Promise<ArrayBuffer>}
 */
export async function htmlToPdfArrayBuffer(html) {
  if (typeof document === 'undefined') {
    throw new Error('Conversion PDF GED : navigateur requis');
  }
  const html2pdf = (await import('html2pdf.js')).default;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('title', 'ged-pdf-render');
  iframe.style.cssText =
    'position:fixed;left:-12000px;top:0;width:210mm;height:297mm;border:0;visibility:hidden';
  document.body.appendChild(iframe);

  const idoc = iframe.contentDocument;
  if (!idoc) {
    iframe.remove();
    throw new Error('Conversion PDF GED : iframe inaccessible');
  }

  idoc.open();
  idoc.write(String(html || ''));
  idoc.close();

  await new Promise((resolve) => {
    if (iframe.contentWindow?.document?.readyState === 'complete') {
      resolve();
      return;
    }
    iframe.onload = () => resolve();
    setTimeout(resolve, 400);
  });

  try {
    const target = idoc.body || idoc.documentElement;
    const buf = await html2pdf()
      .set({
        margin: [10, 10, 10, 10],
        filename: 'document.pdf',
        image: { type: 'jpeg', quality: 0.92 },
        html2canvas: { scale: 2, useCORS: true, logging: false },
        jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
        pagebreak: { mode: ['avoid-all', 'css', 'legacy'] },
      })
      .from(target)
      .outputPdf('arraybuffer');
    return buf;
  } finally {
    iframe.remove();
  }
}

/**
 * Encode une pièce HTML générée par un module pour stockage GED (PDF uniquement).
 * @param {string} html
 */
export async function encodeGedModuleHtmlForArchive(html) {
  const buffer = await htmlToPdfArrayBuffer(html);
  return {
    buffer,
    fileType: GED_MODULE_ARCHIVE_MIME,
  };
}
