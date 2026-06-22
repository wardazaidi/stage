import { describe, expect, it } from 'vitest';
import {
  gedPreviewKind,
  gedPreviewKindFromMeta,
  resolveGedDocumentMime,
} from '../src/lib/ged/gedDocumentPreview.js';

describe('gedDocumentPreview', () => {
  it('resolveGedDocumentMime depuis fileType ou extension', () => {
    expect(resolveGedDocumentMime({ fileType: 'text/html;charset=utf-8' })).toBe('text/html');
    expect(resolveGedDocumentMime({ fileName: 'facture.pdf' })).toBe('application/pdf');
  });

  it('gedPreviewKind', () => {
    expect(gedPreviewKind('application/pdf')).toBe('pdf');
    expect(gedPreviewKind('image/png')).toBe('image');
    expect(gedPreviewKind('text/html')).toBe('html');
    expect(gedPreviewKind('text/plain')).toBe('text');
    expect(gedPreviewKind('application/vnd.ms-excel')).toBe('unsupported');
  });

  it('gedPreviewKindFromMeta pour archives HTML GED', () => {
    expect(
      gedPreviewKindFromMeta({
        fileType: 'text/html;charset=utf-8',
        fileName: 'Note_de_frais_NDF-EX25.html',
      }),
    ).toBe('html');
  });
});
