import { describe, expect, it } from 'vitest';
import {
  clampYmdToPeriode,
  expandYearTwoDigits,
  formatDateFrCourt,
  maskDateFrInput,
  parseDateSaisieFr,
  ymdNormalize,
} from '../src/lib/comptabilite/saisieDateFr.js';

describe('saisieDateFr', () => {
  it('formatDateFrCourt et ymdNormalize', () => {
    expect(formatDateFrCourt('2025-03-15')).toBe('15/03/2025');
    expect(ymdNormalize('2025-03-15')).toBe('2025-03-15');
    expect(ymdNormalize('31/02/2025')).toBe('');
  });

  it('parseDateSaisieFr — slash et 8 chiffres', () => {
    expect(parseDateSaisieFr('15/03/2025').ymd).toBe('2025-03-15');
    expect(parseDateSaisieFr('15032025').ymd).toBe('2025-03-15');
    expect(parseDateSaisieFr('150325', { defaultYear: 2025 }).ymd).toBe('2025-03-15');
    expect(parseDateSaisieFr('1503', { defaultYear: 2024 }).ymd).toBe('2024-03-15');
  });

  it('parseDateSaisieFr — raccourci j', () => {
    const r = parseDateSaisieFr('j');
    expect(r.ok).toBe(true);
    expect(r.ymd).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('maskDateFrInput insère les séparateurs', () => {
    expect(maskDateFrInput('15032025')).toBe('15/03/2025');
    expect(maskDateFrInput('15')).toBe('15');
  });

  it('clampYmdToPeriode', () => {
    const p = { min: '2025-01-01', max: '2025-12-31' };
    expect(clampYmdToPeriode('2024-06-01', p)).toBe('2025-01-01');
    expect(clampYmdToPeriode('2026-01-01', p)).toBe('2025-12-31');
    expect(clampYmdToPeriode('2025-06-15', p)).toBe('2025-06-15');
  });

  it('expandYearTwoDigits', () => {
    expect(expandYearTwoDigits(25, 2025)).toBe(2025);
    expect(expandYearTwoDigits(99, null)).toBe(1999);
  });
});
