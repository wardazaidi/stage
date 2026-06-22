/**
 * Saisie de dates au format français (JJ/MM/AAAA) pour la chaîne achats.
 * Stockage interne : YYYY-MM-DD.
 */

/** Aujourd'hui en YYYY-MM-DD (fuseau local). */
export function todayYmdLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Normalise une date exercice / ISO vers YYYY-MM-DD ou ''. */
export function ymdFromExerciceDateField(v) {
  if (v == null) return '';
  if (typeof v === 'number' && Number.isFinite(v)) {
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return '';
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const s = String(v).trim();
  if (!s) return '';
  const prefix = s.split('T')[0];
  if (/^\d{4}-\d{2}-\d{2}$/.test(prefix) && isValidYmd(prefix)) return prefix;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const out = `${y}-${m}-${day}`;
  return isValidYmd(out) ? out : '';
}

export function isValidYmd(ymd) {
  const parts = String(ymd || '').split('-');
  if (parts.length !== 3) return false;
  const y = parseInt(parts[0], 10);
  const mo = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  if (!Number.isFinite(y) || !Number.isFinite(mo) || !Number.isFinite(d)) return false;
  const dt = new Date(y, mo, d);
  return dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d;
}

/** Affichage JJ/MM/AAAA depuis YYYY-MM-DD. */
export function formatDateFrCourt(ymd) {
  const iso = ymdNormalize(ymd);
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

const MOIS_CIVIL_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

/** Libellé mois civil depuis YYYY-MM (ex. « mai 2025 »). */
export function formatMoisCivilFr(ym) {
  const parts = String(ym || '').trim().split('-');
  if (parts.length !== 2) return String(ym || '');
  const y = parts[0];
  const mo = parseInt(parts[1], 10);
  if (!Number.isFinite(mo) || mo < 1 || mo > 12) return String(ym || '');
  return `${MOIS_CIVIL_FR[mo - 1]} ${y}`;
}

export function ymdNormalize(v) {
  const s = String(v ?? '').trim().split('T')[0];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
  return isValidYmd(s) ? s : '';
}

export function clampYmdToPeriode(ymd, periode) {
  if (!ymd || !periode?.min || !periode?.max) return ymd;
  if (ymd < periode.min) return periode.min;
  if (ymd > periode.max) return periode.max;
  return ymd;
}

/**
 * Année sur 2 chiffres : 00–69 → 2000–2069, 70–99 → 1970–1999.
 * Si defaultYear fourni et yy ambigu, privilégie le siècle de defaultYear.
 */
export function expandYearTwoDigits(yy, defaultYear) {
  if (yy >= 100) return yy;
  if (defaultYear != null && Number.isFinite(defaultYear)) {
    const century = Math.floor(defaultYear / 100) * 100;
    const candidate = century + yy;
    if (Math.abs(candidate - defaultYear) <= 50) return candidate;
  }
  return yy >= 70 ? 1900 + yy : 2000 + yy;
}

function buildYmdResult(y, m, d) {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) {
    return { ok: false, error: 'Date invalide' };
  }
  const mm = String(m).padStart(2, '0');
  const dd = String(d).padStart(2, '0');
  const ymd = `${y}-${mm}-${dd}`;
  if (!isValidYmd(ymd)) return { ok: false, error: 'Date invalide' };
  return { ok: true, ymd };
}

/**
 * Parse une saisie FR : JJ/MM/AAAA, JJMMYY, 8 chiffres, « j » = aujourd'hui, ISO.
 * @param {string} raw
 * @param {{ defaultYear?: number }} [opts]
 */
export function parseDateSaisieFr(raw, opts = {}) {
  const t = String(raw ?? '').trim().toLowerCase();
  if (!t) return { ok: false, empty: true };
  if (t === 'j' || t === 'a' || t === 'auj' || t === "aujourd'hui" || t === 'today') {
    return { ok: true, ymd: todayYmdLocal() };
  }

  const iso = ymdNormalize(t);
  if (iso) return { ok: true, ymd: iso };

  const defaultYear =
    opts.defaultYear != null && Number.isFinite(opts.defaultYear)
      ? opts.defaultYear
      : new Date().getFullYear();

  const slashMatch = t.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/);
  if (slashMatch) {
    const dd = parseInt(slashMatch[1], 10);
    const mm = parseInt(slashMatch[2], 10);
    const yPart = slashMatch[3];
    const yyyy = yPart
      ? expandYearTwoDigits(parseInt(yPart, 10), defaultYear)
      : defaultYear;
    return buildYmdResult(yyyy, mm, dd);
  }

  const digits = t.replace(/\D/g, '');
  if (digits.length === 8) {
    const dd = parseInt(digits.slice(0, 2), 10);
    const mm = parseInt(digits.slice(2, 4), 10);
    const yyyy = parseInt(digits.slice(4, 8), 10);
    return buildYmdResult(yyyy, mm, dd);
  }
  if (digits.length === 6) {
    const dd = parseInt(digits.slice(0, 2), 10);
    const mm = parseInt(digits.slice(2, 4), 10);
    const yy = parseInt(digits.slice(4, 6), 10);
    return buildYmdResult(expandYearTwoDigits(yy, defaultYear), mm, dd);
  }
  if (digits.length === 4) {
    const dd = parseInt(digits.slice(0, 2), 10);
    const mm = parseInt(digits.slice(2, 4), 10);
    return buildYmdResult(defaultYear, mm, dd);
  }

  return { ok: false, error: 'Date invalide (JJ/MM/AAAA)' };
}

/** Masque de saisie : insère les / pendant la frappe numérique. */
export function maskDateFrInput(raw) {
  const d = String(raw ?? '').replace(/[^\d/.\-]/g, '');
  if (/[/.-]/.test(d)) return d;
  const digits = d.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}
