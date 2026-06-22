import { describe, expect, it } from 'vitest';
import {
  buildGedFallbackBaseName,
  buildGedEmailDefaultSubject,
  ensureGedDocumentNames,
  resolveGedFileName,
  resolveGedSubjectLabel,
  sanitizeGedEmailSubject,
} from '../src/lib/ged/gedDocumentNames.js';

describe('gedDocumentNames', () => {
  it('corrige no_name et ajoute extension html', () => {
    const out = resolveGedFileName({
      id: 42,
      name: 'no_name',
      fileType: 'text/html;charset=utf-8',
      tags: ['type:ndf', 'numero:NDF-EX25', 'exercice:EX25'],
      rubriqueId: 'achats',
      moduleId: 'notesDeFrais',
      sousRubriqueId: 'notes_de_frais',
      codeExercice: 'EX25',
    });
    expect(out).not.toMatch(/no_name/i);
    expect(out.endsWith('.html')).toBe(true);
    expect(out).toContain('NDF');
  });

  it('ensureGedDocumentNames remplit name et fileName', () => {
    const out = ensureGedDocumentNames({
      id: 7,
      fileType: 'application/pdf',
      tags: ['type:facture', 'numero:FC-001', 'exercice:EX24'],
    });
    expect(out.fileName).toMatch(/\.pdf$/i);
    expect(out.name).toBeTruthy();
    expect(out.name).not.toBe('no_name');
  });

  it('resolveGedSubjectLabel retire caractères interdits', () => {
    const label = resolveGedSubjectLabel({
      id: 9,
      name: 'Facture: client/A*?',
      fileType: 'application/pdf',
      tags: ['type:facture', 'numero:FC-001'],
    });
    expect(label).not.toMatch(/[/\\?%*:|"<>]/);
    expect(label).toContain('Facture');
  });

  it('buildGedEmailDefaultSubject utilise le nom du document', () => {
    const subj = buildGedEmailDefaultSubject([
      {
        id: 1,
        name: 'no_name',
        fileType: 'application/pdf',
        tags: ['type:ndf', 'numero:NDF-2025-01'],
        rubriqueId: 'achats',
        moduleId: 'notesDeFrais',
        sousRubriqueId: 'notes_de_frais',
      },
    ]);
    expect(subj).not.toMatch(/no_name/i);
    expect(subj).toMatch(/NDF/i);
  });

  it('sanitizeGedEmailSubject nettoie l’objet saisi', () => {
    expect(sanitizeGedEmailSubject('Pièce: test|demo')).toBe('Pièce test demo');
    expect(sanitizeGedEmailSubject('Pièce: test|demo')).not.toMatch(/[:|]/);
  });

  it('buildGedFallbackBaseName utilise tags et emplacement', () => {
    const base = buildGedFallbackBaseName({
      id: 3,
      tags: ['type:ik', 'mois:2025-03', 'exercice:EX25'],
      rubriqueId: 'achats',
      moduleId: 'fraisKilometriques',
      sousRubriqueId: 'documents_mensuels',
    });
    expect(base).toContain('ik');
    expect(base).toContain('2025-03');
  });
});
