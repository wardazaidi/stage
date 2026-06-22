/**
 * Bornes calendaires des exercices pour la vue Informations juridiques :
 * toute date complète (sauf date de création) doit tomber dans au moins un exercice.
 */

/** Extrait YYYY-MM-DD au début d'une chaîne ; null si invalide. */
export function parseIsoDateOnlyYmd(str) {
  const m = String(str || '')
    .trim()
    .split('T')[0]
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const test = new Date(y, mo - 1, d);
  if (test.getFullYear() !== y || test.getMonth() !== mo - 1 || test.getDate() !== d) return null;
  return { y, mo, d };
}

/** Entier AAAAMMJJ pour comparaisons inclusives. */
function ymdToNum(ymd) {
  if (!ymd) return null;
  return ymd.y * 10000 + ymd.mo * 100 + ymd.d;
}

/**
 * @param {Array<{ dateDebut?: string, dateFin?: string }>} exercices
 * @returns {{ intervals: Array<{ start: object, end: object }>, clotureMmDd: Set<string> }}
 */
export function buildBoundsFromExercices(exercices) {
  const intervals = [];
  const clotureMmDd = new Set();
  if (!Array.isArray(exercices)) return { intervals, clotureMmDd };

  for (const ex of exercices) {
    const s = parseIsoDateOnlyYmd(ex?.dateDebut);
    const e = parseIsoDateOnlyYmd(ex?.dateFin);
    if (s && e) {
      intervals.push({ start: s, end: e });
      const keyEnd = `${String(e.d).padStart(2, '0')}/${String(e.mo).padStart(2, '0')}`;
      clotureMmDd.add(keyEnd);
      const keyStart = `${String(s.d).padStart(2, '0')}/${String(s.mo).padStart(2, '0')}`;
      clotureMmDd.add(keyStart);
    }
  }
  return { intervals, clotureMmDd };
}

/**
 * @param {{ y: number, mo: number, d: number }} ymd
 * @param {Array<{ start: object, end: object }>} intervals
 */
export function isYmdWithinAnyInterval(ymd, intervals) {
  if (!ymd || !intervals?.length) return false;
  const n = ymdToNum(ymd);
  if (n == null) return false;
  for (const { start, end } of intervals) {
    const a = ymdToNum(start);
    const b = ymdToNum(end);
    if (a != null && b != null && n >= a && n <= b) return true;
  }
  return false;
}

/** true si la chaîne est une date YYYY-MM-DD valide et incluse dans au moins un exercice (intervalles non vides). */
export function isIsoDateAllowedForExercices(isoStr, intervals) {
  const ymd = parseIsoDateOnlyYmd(isoStr);
  if (!ymd) return false;
  if (!intervals?.length) return true;
  return isYmdWithinAnyInterval(ymd, intervals);
}

/**
 * Date de clôture JJ/MM : autorisée si ce jour/mois correspond au début ou à la fin
 * d’au moins un exercice (données stockées).
 */
export function isDateClotureJjMmAllowed(jjmmStr, clotureMmDdSet) {
  const t = String(jjmmStr || '').trim();
  if (!t) return true;
  const m = t.match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!m) return false;
  const jj = String(parseInt(m[1], 10)).padStart(2, '0');
  const mm = String(parseInt(m[2], 10)).padStart(2, '0');
  const key = `${jj}/${mm}`;
  if (!clotureMmDdSet || clotureMmDdSet.size === 0) return true;
  return clotureMmDdSet.has(key);
}
